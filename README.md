# StayOn — Real-Time Telephony Fraud Guardian

**A real-time three-way call guardian built on Twilio that joins suspicious phone calls silently, texts calm no-shame context, and swaps in a ConversationRelay AI decoy on `*9` (or one tap) to stall scammers and extract fraud intelligence.**

- **Hackathon:** Twilio Voice AI Hackathon (Track 1 — Voice AI Agent)
- **Deploy:** One-file [render.yaml](render.yaml) Blueprint
- **License:** [MIT](LICENSE)

---

## Inspiration

In 2024, Americans over 60 reported **$4.89 billion** in fraud losses to the FBI—a 43% jump in a single year. When someone is pressured on a live phone call into reading a 6-digit OTP, buying gift cards, or installing AnyDesk, traditional bank fraud checks fail because the victim is making the action *themselves*, frightened and rushed into secrecy.

When someone is panicking, they don't need a scolding popup—they need a calm guardian beside them saying: *"Slow down. You don't have to act right now."* **StayOn** brings that guardian directly onto any standard mobile or GSM call with zero app install.

---

## What StayOn Does

1. **Merge silently (`Add Call → Merge`):** StayOn joins the call inside a **Twilio Conference** (`LS_<CallSid>`) and forks inbound audio to `/ws/monitor`. The scammer hears nothing.
2. **Real-time social-engineering detection:** Audio streams to **Deepgram Nova-2** and passes through a dual-layer `max(rule_floor, llm_risk)` safety gate watching for OTP harvesting, urgency coercion, secrecy demands, remote access, and payment redirection.
3. **Calm, no-shame SMS alert:** On the first `high` risk verdict (idempotent—never spams), StayOn texts the quoted warning sign and a single action: press **`*9`** or tap the link to deploy the decoy.
4. **Atomic AI decoy swap:** StayOn unmutes its pre-staged **ConversationRelay** decoy (`muted=false`), mutes the victim's line (`muted=true`) so they can hang up safely, stalls the scammer with natural barge-in, and extracts Indicators of Compromise (IOCs) into a post-call **Scam Intelligence Card**.

---

## How We Built It (Twilio & AI Primitives)

| What happens | Twilio / AI Primitive |
| :--- | :--- |
| Victim merges StayOn into live call | TwiML `<Dial><Conference>` (`LS_<CallSid>`) + `<Start><Stream track="inbound_track">` |
| Live speech-to-text | Media Streams (`mulaw` 8kHz) → **Deepgram Nova-2** Live WebSocket (`/ws/monitor`) |
| Dual-layer risk classification | Deterministic regex floor + **Gemini** JSON mode (`max(rule_floor, llm_risk)`) |
| Calm alert & post-call IOC card | Twilio Programmable SMS (idempotent per session) |
| AI decoy with barge-in & DTMF | Two-leg Conference bridge + `<Connect><ConversationRelay interruptible="true" preemptible="true" dtmfDetection="true">` (`/ws/decoy`) |
| Atomic `*9` / web swap | `POST /dtmf/swap` → Twilio Conference Participants REST API (`muted=false` / `muted=true`) |
| Webhook & link security | `X-Twilio-Signature` validation (`RequestValidator`) + `X-StayOn-Signature` HMAC-SHA256 |

---

## Safety Floor & Forward-Only State Machine

```text
MONITORING ──► ALERTED ──► DECOY_ACTIVE ──► COMPLETED
     │             │              │
     └─────────────┴──────────────┴──► COMPLETED (on conference-end)
```

* **Unbendable safety floor:** `final_risk = max(rule_risk, llm_risk)` where `low < medium < high`. Gemini can raise caution, never lower it below deterministic rules. If Gemini is unavailable or rate-limited, the rule floor still protects the caller.
* **Forward-only state & idempotency:** Once a session transitions forward or sends its calm SMS alert, duplicate chunks or double-taps cannot regress state or spam the victim.

---

## Voice Scam Lab (48 FBI IC3 / FTC-Modeled Cases)

We built a reproducible 48-case benchmark in [lab/cases_48.json](lab/cases_48.json) and [lab/run_benchmark.py](lab/run_benchmark.py):
* **28 scam scenarios** mapped across public **FBI IC3** and **FTC** categories (Bank/OTP Harvesting, Grandparent Emergency, Gov Impersonation/Warrant, Tech Support/AnyDesk & TeamViewer, Courier Cash Pickup, Gift Card/Tax, Crypto Pig Butchering, Utility Shutoff, Rental Deposit, Treasury Safe Account).
* **20 hard legitimate lookalikes** (bank callback-only fraud alert, pharmacy refill, plumber estimate, family birthday secret, school nurse, piano teacher Venmo) to measure false alarms.
* *Note: All 48 cases are synthetic benchmarks modeled on public FBI IC3 and FTC scam descriptions.*

### Measured Baseline (`python -m lab.run_benchmark`)

| Mode | Scam Recall | False Alarms | Median Latency | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Rules Alone** | **24 / 28 (85.7%)** | **0 / 20 (0.0%)** | **0.000s** | Offline deterministic floor |
| **Rules + Gemini** (no API key fallback) | **24 / 28 (85.7%)** | **0 / 20 (0.0%)** | **0.000s** | Graceful fail-safe; add `GEMINI_API_KEY` for subtle social-engineering lift |

---

## Challenges We Ran Into

1. **`<Connect><ConversationRelay>` blocks `<Dial><Conference>` in a single TwiML:** We solved this with a **two-leg Conference bridge** (`/voice/decoy-twiml` pre-staged `muted=true` in the conference, paired with `/voice/decoy-relay-twiml` running `<Connect><ConversationRelay>`).
2. **LLMs can be talked down by confident scammers:** Solved architecturally with `max(rule_floor, llm_risk)` instead of relying on prompt wording alone.
3. **Calm, accessible UX under stress:** Replaced technical jargon with plain, no-shame language, `18px+` readable typography, `48px` touch targets, and `aria-live="polite"` status banners on the live dashboard.

---

## Quickstart & Judge Mode

```bash
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

* **1-Screen Live Dashboard & Judge Mode:** Open `http://localhost:8000/` (no login required), pick any of the 48 FBI/FTC scenarios, click **Simulate Call**, inspect the live state machine and IOC Intelligence Card, and click **Deploy Decoy (`*9`)**.
* **Local Offline Replay Mode:** Set `ENV=dev` and stream `transcript_chunk` events to `WS /ws/monitor` (or use Judge Mode) to verify STT → `max(rule_floor, llm_risk)` → calm SMS → IOC extraction with zero Twilio credits.
* **Run Unit & Integration Tests:**
  ```bash
  python -m pytest -q
  ```
* **Run the 48-Case Voice Scam Lab:**
  ```bash
  python -m lab.run_benchmark
  ```

---

## License

Licensed under the [MIT License](LICENSE). *(Built on the LineShield three-way call guardian architecture.)*
