# StayOn — Calm Phone Call Protection

**A real-time three-way call guardian built on Twilio that joins suspicious phone calls silently, texts calm no-shame context, and hands the line to an AI decoy on `*9` (or one tap) to stall scammers and capture fraud evidence.**

- **Hackathon:** Twilio Voice AI Hackathon (Track 1 — The Voice AI Agent)
- **Live Demo (No Login):** [stayon-ttky.onrender.com](https://stayon-ttky.onrender.com)
- **Architecture:** [![Architecture diagram](https://gitdiagram.com/diagram-badge.svg)](https://gitdiagram.com/danilao-bot/stay-on?utm_source=readme&utm_medium=badge)
- **Deploy:** One-file [render.yaml](render.yaml) Blueprint
- **License:** [MIT](LICENSE)

---

## Inspiration

In 2024, Americans over 60 reported **$4.89 billion** in fraud losses to the FBI—a 43% jump in a single year. Traditional bank fraud checks fail on live phone scams because the caller isn't hacking an account; they are *rushing, frightening, and isolating* the victim until they read out a 6-digit code or send money themselves.

When someone is panicking on a live call, they don't need a scolding popup—they need a calm voice beside them saying: *"Slow down. You don't have to act right now."* **StayOn** brings that guardian onto any standard mobile phone call with zero app install.

---

## How StayOn Works (4 Simple Stages)

1. **Join silently (`Add Call → Merge`):** StayOn joins your live call muted inside a **Twilio Conference** (`LS_<CallSid>`). The caller hears nothing.
2. **Listen & transcribe live:** Twilio streams the caller's audio to **Deepgram Nova-2** for real-time speech-to-text, while StayOn checks every phrase through a two-layer safety gate (`max(rule_floor, llm_risk)`).
3. **Calm, no-shame SMS check:** On the first high-risk trigger (idempotent—never spams), StayOn texts you the exact warning words heard and one clear action: press **`*9`** or tap the button on your screen.
4. **Hand off to the AI decoy:** StayOn unmutes its **ConversationRelay** decoy, mutes your line so you can hang up safely, stalls the caller with natural barge-in, and saves phone numbers, reference IDs, links, and payment methods into **Saved Call Notes**.

---

## How We Built It

| What happens | Twilio / AI / Security Primitive |
| :--- | :--- |
| Victim merges StayOn into live call | TwiML `<Dial><Conference participantLabel="victim">` + `<Start><Stream track="inbound_track">` |
| Live speech-to-text | Twilio Media Streams (`mulaw` 8kHz) → **Deepgram Nova-2** Live WebSocket (`endpointing=300` + FBI/FTC keyword boosting) |
| Dual-layer risk classification | Deterministic regex floor + **OpenRouter** (`google/gemini-3.8-flash`, `3.7-flash`) / **Gemini** fallback |
| Private ear-to-phone & SMS alert | Twilio Conference `announceUrl` whisper (victim-only) + Programmable SMS (idempotent) |
| AI decoy with barge-in & DTMF | Two-leg Conference bridge + `<Connect><ConversationRelay interruptible="true" preemptible="true" dtmfDetection="true">` (`/ws/decoy`) |
| Atomic `*9` / web swap | `POST /dtmf/swap` (queues cleanly if `decoy` leg is still joining) → Twilio Conference Participants API |
| Security & abuse protection | `X-Twilio-Signature`, `X-StayOn-Signature` HMAC-SHA256, per-IP rate limiting (`429`), provider hourly budget caps, CSP/frame headers, and prompt-injection delimiters |
| Data minimization & deletion | `DELETE /sessions/{room}` + zero tracking cookies |

---

## Voice Scam Lab (48 FBI IC3 / FTC-Modeled Cases)

We built a reproducible 48-case benchmark in [lab/cases_48.json](lab/cases_48.json) and [lab/run_benchmark.py](lab/run_benchmark.py):
- **28 scam scenarios** mapped across public **FBI IC3** and **FTC** categories (Bank/OTP Harvesting, Grandparent Emergency, Gov Impersonation/Warrant, Tech Support/AnyDesk & TeamViewer, Courier Cash Pickup, Gift Card/Tax, Crypto Pig Butchering, Utility Shutoff, Rental Deposit, Treasury Safe Account).
- **20 hard everyday lookalikes** (bank callback-only notice, pharmacy refill, plumber estimate, family birthday secret, school nurse, piano teacher Venmo) to measure false alarms.
- *Note: All 48 cases are synthetic benchmarks modeled on public FBI IC3 and FTC scam descriptions.*

| Mode | Scam Recall | False Alarms | Median Latency |
| :--- | :--- | :--- | :--- |
| **Rules Alone** (Offline Safety Floor) | **24 / 28 (85.7%)** | **0 / 20 (0.0%)** | **0.000s** |
| **Rules + OpenRouter/Gemini** (Fallback verified) | **24 / 28 (85.7%)** offline · +LLM lift with key | **0 / 20 (0.0%)** | **0.000s** offline |

---

## Challenges We Ran Into

1. **`<Connect><ConversationRelay>` blocks `<Dial><Conference>` in a single TwiML:** Solved with a **two-leg Conference bridge** (`/voice/decoy-twiml` pre-staged muted in the conference, paired with `/voice/decoy-relay-twiml` running `<Connect><ConversationRelay>`), plus queued swap execution if `*9` arrives before the decoy leg finishes joining.
2. **LLMs can be talked down by confident scammers:** Solved architecturally with `final_risk = max(rule_risk, llm_risk)` and `<untrusted_caller_transcript>` prompt-injection boundaries—so AI can raise caution, never lower it.
3. **Model availability & token budgets:** Switched to live OpenRouter models (`google/gemini-3.8-flash` / `3.7-flash`) with `reasoning: {"effort": "minimal"}` so decoy replies and JSON verdicts never truncate.

---

## Quickstart & Judge Mode

```bash
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

- **Live Dashboard & Judge Mode:** Open `http://localhost:8000/` (or [stayon-ttky.onrender.com](https://stayon-ttky.onrender.com)), click **Watch a Live Demo** or pick any of the 48 calls in **Sample Calls (48)**.
- **Local Offline Replay Mode:** Set `ENV=dev` and stream `transcript_chunk` events to `WS /ws/monitor` to test STT → `max(rule_floor, llm_risk)` → calm SMS → IOC extraction with zero Twilio credits.
- **Run Unit & Integration Tests (`25 passed`):**
  ```bash
  python -m pytest -q
  ```
- **Run the 48-Case Voice Scam Lab:**
  ```bash
  python -m lab.run_benchmark
  ```

---

## License

Licensed under the [MIT License](LICENSE). *(Built on the LineShield three-way call guardian architecture.)*
