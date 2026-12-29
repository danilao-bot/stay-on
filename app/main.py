import asyncio
from contextlib import asynccontextmanager
import hashlib
import hmac
import json
import uuid
from pathlib import Path
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
import httpx
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from twilio.request_validator import RequestValidator
from twilio.twiml.voice_response import Connect, ConversationRelay, Dial, Start, Stream, VoiceResponse

from app.config import settings
from app.decoy_agent import generate_decoy_reply
from app.deepgram_bridge import DeepgramStreamer
from app.ioc_extractor import extract_iocs
from app.models import CallState, JudgeSimulateRequest
from app.rate_limit import rate_limiter
from app.risk_engine import evaluate_risk
from app.store import SessionRepository, SessionStore
from app.twilio_client import build_calm_alert_sms, build_summary_sms, get_twilio_client, send_sms

@asynccontextmanager
async def _lifespan(_app: FastAPI):
    """Run an optional in-app self-pinger every 10 minutes when deployed on a public host."""
    stop_event = asyncio.Event()

    async def _self_ping_loop() -> None:
        while not stop_event.is_set():
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=600)
                break
            except asyncio.TimeoutError:
                pass
            if settings.public_host and settings.public_host != "localhost:8000":
                try:
                    async with httpx.AsyncClient(timeout=10.0) as client:
                        await client.get(f"https://{settings.public_host}/health")
                except Exception:
                    pass

    task = asyncio.create_task(_self_ping_loop()) if settings.public_host != "localhost:8000" else None
    try:
        yield
    finally:
        stop_event.set()
        if task is not None:
            task.cancel()


app = FastAPI(title="StayOn Control Plane", version="0.6.0", lifespan=_lifespan)
store: SessionRepository = SessionStore(settings.sqlite_path)
STATIC_DIR = Path(__file__).parent / "static"
ASSETS_DIR = STATIC_DIR / "assets"
ASSETS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/assets", StaticFiles(directory=ASSETS_DIR), name="assets")
CASES_PATH = Path(__file__).resolve().parent.parent / "lab" / "cases_48.json"


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    """Apply rate limits to mutation/API endpoints and attach hardened security headers."""
    path = request.url.path
    if request.method == "POST" and path.startswith(("/judge/", "/dtmf/", "/voice/")):
        client_ip = request.client.host if request.client else "unknown"
        allowed, retry_after = rate_limiter.allow_request(f"ip:{client_ip}:{path}", max_requests=60, window_seconds=60)
        if not allowed:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Please slow down."},
                headers={"Retry-After": str(retry_after)},
            )

    response = await call_next(request)
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "frame-ancestors 'none'; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com; "
        "img-src 'self' data:; "
        "connect-src 'self' wss:"
    )
    return response


class JudgeDecoyTurnRequest(BaseModel):
    """Payload to simulate a scammer utterance against the active decoy."""

    room: str
    scammer_line: str = (
        "Send a Wire transfer for reference TX-8841 or call +1-555-0194 from Treasury right now."
    )


class JudgeRoomRequest(BaseModel):
    """Payload targeting a specific room."""

    room: str


def _verify_hmac(raw_body: bytes, sig: str | None) -> bool:
    """Verify mandatory X-StayOn-Signature HMAC-SHA256 header."""
    if not settings.webhook_hmac_secret or not sig:
        return False
    expected = hmac.new(settings.webhook_hmac_secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, sig)


def _require_twilio_signature(request: Request, form_params: dict[str, str]) -> None:
    """Enforce X-Twilio-Signature when TWILIO_AUTH_TOKEN is configured (unless ENV=dev)."""
    if not settings.enforce_twilio_signature:
        return
    if not settings.twilio_auth_token:
        raise HTTPException(status_code=500, detail="TWILIO_AUTH_TOKEN not configured")
    sig = request.headers.get("X-Twilio-Signature", "")
    validator = RequestValidator(settings.twilio_auth_token)
    if not validator.validate(str(request.url), form_params, sig):
        raise HTTPException(status_code=403, detail="Invalid Twilio signature")


def _execute_conference_swap(room: str, sess: dict) -> None:
    """Atomically unmute decoy and mute victim in Twilio Conference by CallSid/label."""
    client = get_twilio_client()
    if client is not None:
        decoy_target = sess.get("decoy_sid") or "decoy"
        victim_target = sess.get("victim_call_sid") or "victim"
        client.conferences(room).participants(decoy_target).update(muted=False)
        client.conferences(room).participants(victim_target).update(muted=True)
    store.set_pending_swap(room, False)
    if sess.get("victim_phone"):
        send_sms(
            sess["victim_phone"],
            "StayOn decoy is now live. You can safely hang up—we'll text your summary when it ends.",
        )


def _activate_decoy(room: str) -> tuple[bool, str, bool]:
    """Transition to DECOY_ACTIVE and either execute swap immediately or queue until decoy joins."""
    ok, state = store.transition(room, CallState.DECOY_ACTIVE)
    if not ok:
        return False, state, False

    sess = store.get(room) or {}
    client = get_twilio_client()
    if client is not None and not sess.get("decoy_joined"):
        store.set_pending_swap(room, True)
        return True, state, True

    _execute_conference_swap(room, sess)
    return True, state, False


@app.get("/")
def dashboard() -> FileResponse:
    """Serve the 1-screen Live Guardian & Judge Mode dashboard."""
    return FileResponse(STATIC_DIR / "index.html", headers={"Cache-Control": "no-store"})


@app.get("/favicon.svg")
def favicon() -> FileResponse:
    """Serve the StayOn SVG favicon."""
    return FileResponse(STATIC_DIR / "favicon.svg", media_type="image/svg+xml")


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness check endpoint."""
    return {"status": "ok", "service": "StayOn"}


@app.get("/health/providers")
async def health_providers(probe: bool = False) -> dict[str, bool | str | int | None]:
    """Report which external providers are configured (booleans only, never secrets)."""
    info: dict[str, bool | str | int | None] = {
        "openrouter_configured": bool(settings.openrouter_api_key),
        "gemini_configured": bool(settings.gemini_api_key),
        "deepgram_configured": bool(settings.deepgram_api_key),
        "twilio_configured": bool(
            settings.twilio_account_sid and settings.twilio_auth_token and settings.twilio_from_number
        ),
        "public_host": settings.public_host,
    }
    if probe and settings.openrouter_api_key:
        import httpx

        async with httpx.AsyncClient(timeout=8.0) as client:
            r = await client.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.openrouter_api_key}"},
                json={
                    "model": settings.openrouter_models[0],
                    "messages": [{"role": "user", "content": "hi"}],
                    "max_tokens": 5,
                },
            )
            info["openrouter_probe_status"] = r.status_code
            if r.status_code != 200:
                info["openrouter_probe_error"] = r.text[:200]
    return info


@app.get("/judge/scenarios")
def list_judge_scenarios() -> list[dict]:
    """Return the 48-case Voice Scam Lab scenarios for Judge Mode."""
    return json.loads(CASES_PATH.read_text(encoding="utf-8"))


@app.post("/judge/simulate-scam")
async def judge_simulate_scam(req: JudgeSimulateRequest) -> dict:
    """Launch a fresh Judge Mode outbound call or local scenario simulation."""
    existing = store.get(f"LS_JUDGE_{req.scenario_id}")
    suffix = uuid.uuid4().hex[:4].upper() if existing and existing["state"] != CallState.MONITORING.value else ""
    room = f"LS_JUDGE_{req.scenario_id}_{suffix}" if suffix else f"LS_JUDGE_{req.scenario_id}"
    store.create_or_get(room=room, victim_phone=req.to_phone, victim_call_sid=room)

    client = get_twilio_client()
    call_sid = None
    if client is not None and settings.public_host != "localhost:8000" and settings.twilio_from_number:
        call = client.calls.create(
            to=req.to_phone,
            from_=settings.twilio_from_number,
            url=f"https://{settings.public_host}/voice/merge?scenario={req.scenario_id}",
        )
        call_sid = call.sid

    return {"status": "queued", "room": room, "call_sid": call_sid, "scenario_id": req.scenario_id}


@app.post("/judge/advance-call")
async def judge_advance_call(req: JudgeRoomRequest) -> dict:
    """Deliver the scenario's caller speech into an active MONITORING session."""
    sess = store.get(req.room)
    if not sess:
        raise HTTPException(status_code=404, detail="Unknown room")
    parts = req.room.split("_")
    scenario_id = parts[2] if len(parts) >= 3 else "S01"
    cases = json.loads(CASES_PATH.read_text(encoding="utf-8"))
    match = next((c for c in cases if c["id"] == scenario_id), None)
    if match and not sess.get("transcript"):
        await _process_transcript_chunk(req.room, [], match["transcript"])
    updated = store.get(req.room) or sess
    return {"status": "ok", "room": req.room, "state": updated["state"]}


@app.post("/judge/decoy-turn")
async def judge_decoy_turn(req: JudgeDecoyTurnRequest) -> dict:
    """Simulate a scammer speaking while the AI decoy is active, extracting IOCs live."""
    sess = store.get(req.room)
    if not sess:
        raise HTTPException(status_code=404, detail="Unknown room")
    if sess["state"] != CallState.DECOY_ACTIVE.value:
        raise HTTPException(status_code=409, detail="Decoy is not active for this room")

    line = req.scammer_line.strip()
    store.append_transcript(req.room, "scammer", line)
    iocs = store.merge_iocs(req.room, extract_iocs(line))
    reply = await generate_decoy_reply(sess.get("transcript", []), line)
    store.append_transcript(req.room, "decoy", reply)
    return {"status": "ok", "room": req.room, "reply": reply, "iocs": iocs}


@app.post("/judge/deploy-decoy")
def judge_deploy_decoy(req: JudgeRoomRequest) -> dict:
    """Deploy the AI decoy for a Judge Mode (LS_JUDGE_*) room without exposing HMAC secrets to browser JS."""
    if not req.room.startswith("LS_JUDGE_"):
        raise HTTPException(status_code=403, detail="Only Judge Mode rooms may use /judge/deploy-decoy")
    if not store.get(req.room):
        raise HTTPException(status_code=404, detail="Unknown room")
    ok, state, queued = _activate_decoy(req.room)
    if not ok:
        return {"status": "rejected", "state": state}
    return {"status": "decoy_active", "room": req.room, "state": state, "pending_swap": queued}


@app.post("/judge/end-call")
def judge_end_call(req: JudgeRoomRequest) -> dict:
    """End a Judge Mode session and transition it to COMPLETED."""
    sess = store.get(req.room)
    if not sess:
        raise HTTPException(status_code=404, detail="Unknown room")
    ok, state = store.transition(req.room, CallState.COMPLETED)
    if not ok:
        return {"status": "rejected", "state": state}
    updated = store.get(req.room) or sess
    if updated.get("victim_phone"):
        send_sms(updated["victim_phone"], build_summary_sms(updated))
    return {"status": "completed", "room": req.room, "state": state}


@app.get("/sessions")
def list_sessions(limit: int = 20) -> list[dict]:
    """List recent guardian sessions for the live ledger."""
    return store.list_sessions(limit=limit)


@app.get("/sessions/{room}")
def get_session(room: str) -> dict:
    """Return full session snapshot including state, risk, IOCs, and transcript."""
    sess = store.get(room)
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    return sess


@app.delete("/sessions/{room}")
def delete_session(room: str) -> dict[str, str]:
    """Allow users to permanently delete a call session and its transcript/IOCs."""
    deleted = store.delete(room)
    if not deleted:
        raise HTTPException(status_code=404, detail="Session not found")
    return {"status": "deleted", "room": room}


@app.post("/voice/merge")
async def voice_merge(request: Request) -> Response:
    """Join victim call into a Twilio Conference, stream audio to /ws/monitor, and stage decoy."""
    form = await request.form()
    _require_twilio_signature(request, {k: str(v) for k, v in form.items()})
    caller = str(form.get("From", ""))
    call_sid = str(form.get("CallSid", "SIMULATED"))
    room = f"LS_{call_sid}"

    store.create_or_get(room=room, victim_phone=caller, victim_call_sid=call_sid)

    client = get_twilio_client()
    if client is not None and settings.public_host != "localhost:8000" and settings.twilio_from_number:
        decoy_call = client.calls.create(
            to=settings.twilio_from_number,
            from_=settings.twilio_from_number,
            url=f"https://{settings.public_host}/voice/decoy-twiml?room={room}",
        )
        store.set_legs(room, decoy_sid=decoy_call.sid)

    vr = VoiceResponse()
    start = Start()
    stream = Stream(url=f"wss://{settings.public_host}/ws/monitor", track="inbound_track")
    stream.parameter(name="room", value=room)
    start.append(stream)
    vr.append(start)

    dial = Dial()
    dial.conference(
        room,
        participant_label="victim",
        start_conference_on_enter=True,
        end_conference_on_exit=False,
        status_callback=f"https://{settings.public_host}/webhooks/conference?room={room}",
        status_callback_event="start end join leave",
    )
    vr.append(dial)
    return Response(content=str(vr), media_type="application/xml")


@app.post("/voice/monitor-twiml")
async def monitor_twiml(request: Request, room: str) -> Response:
    """TwiML for dedicated muted monitor leg with explicit participant_label='monitor'."""
    form = await request.form()
    _require_twilio_signature(request, {k: str(v) for k, v in form.items()})
    vr = VoiceResponse()
    start = Start()
    stream = Stream(url=f"wss://{settings.public_host}/ws/monitor", track="inbound_track")
    stream.parameter(name="room", value=room)
    start.append(stream)
    vr.append(start)

    dial = Dial()
    dial.conference(
        room,
        participant_label="monitor",
        muted=True,
        start_conference_on_enter=False,
        end_conference_on_exit=False,
    )
    vr.append(dial)
    return Response(content=str(vr), media_type="application/xml")


@app.post("/voice/decoy-twiml")
async def decoy_twiml(request: Request, room: str) -> Response:
    """TwiML for the pre-staged conference leg of the two-leg decoy bridge (starts muted)."""
    form = await request.form()
    _require_twilio_signature(request, {k: str(v) for k, v in form.items()})
    vr = VoiceResponse()
    dial = Dial()
    dial.conference(
        room,
        participant_label="decoy",
        muted=True,
        start_conference_on_enter=False,
        end_conference_on_exit=False,
    )
    vr.append(dial)
    return Response(content=str(vr), media_type="application/xml")


@app.post("/voice/decoy-relay-twiml")
async def decoy_relay_twiml(request: Request, room: str) -> Response:
    """TwiML for the paired ConversationRelay leg that streams AI decoy speech & barge-in."""
    form = await request.form()
    _require_twilio_signature(request, {k: str(v) for k, v in form.items()})
    vr = VoiceResponse()
    connect = Connect()
    relay = ConversationRelay(
        url=f"wss://{settings.public_host}/ws/decoy",
        interruptible=True,
        preemptible=True,
        dtmf_detection=True,
    )
    relay.parameter(name="room", value=room)
    connect.append(relay)
    vr.append(connect)
    return Response(content=str(vr), media_type="application/xml")


@app.post("/voice/whisper-twiml")
async def whisper_twiml(request: Request, tactic: str = "high_pressure") -> Response:
    """Private audio whisper played ONLY to the victim leg (scammer hears nothing)."""
    form = await request.form()
    _require_twilio_signature(request, {k: str(v) for k, v in form.items()})
    spoken_tactic = tactic.replace("_", " ")
    vr = VoiceResponse()
    vr.say(
        f"This is StayOn. We noticed {spoken_tactic}. "
        "Slow down, you do not have to act right now. "
        "Press star 9 on your keypad to let me take over.",
        voice="Polly.Joanna-Neural",
    )
    return Response(content=str(vr), media_type="application/xml")


@app.post("/dtmf/swap")
async def dtmf_swap(request: Request) -> dict:
    """Trigger atomic decoy handoff via *9 DTMF or sms_web dashboard/SMS link."""
    raw = await request.body()
    sig = request.headers.get("X-StayOn-Signature")
    room = request.query_params.get("room")
    digits = ""
    trigger = ""

    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        if settings.webhook_hmac_secret and not _verify_hmac(raw, sig):
            raise HTTPException(status_code=401, detail="Invalid or missing signature")
        body = json.loads(raw or "{}")
        room = room or body.get("room")
        digits = str(body.get("digits", ""))
        trigger = str(body.get("trigger", ""))
    else:
        form = await request.form()
        _require_twilio_signature(request, {k: str(v) for k, v in form.items()})
        room = room or str(form.get("room", ""))
        digits = str(form.get("Digits", ""))
        trigger = str(form.get("trigger", ""))

    if digits not in {"*9", "9"} and trigger != "sms_web":
        return {"status": "ignored", "digits": digits}
    if not room or not store.get(room):
        raise HTTPException(status_code=404, detail="Unknown room")

    ok, state, queued = _activate_decoy(room)
    if not ok:
        return {"status": "rejected", "state": state}
    if queued:
        return {"status": "swap_queued", "room": room, "state": state, "pending_swap": True}
    return {"status": "decoy_active", "room": room, "state": state, "pending_swap": False}


@app.post("/webhooks/conference")
async def conference_webhook(request: Request) -> dict:
    """Handle Twilio Conference lifecycle events, participant join/leave, and pending swaps."""
    form = await request.form()
    _require_twilio_signature(request, {k: str(v) for k, v in form.items()})
    room = request.query_params.get("room") or str(form.get("FriendlyName", ""))
    event = str(form.get("StatusCallbackEvent", ""))
    label = str(form.get("ParticipantLabel", "")).lower()
    call_sid = str(form.get("CallSid", ""))

    sess = store.get(room)
    if not sess:
        return {"status": "ignored", "room": room}

    if event == "participant-join" and label:
        store.set_participant_joined(room, label, True, call_sid=call_sid or None)
        updated = store.get(room) or sess
        if label == "decoy" and updated.get("pending_swap"):
            _execute_conference_swap(room, updated)
    elif event == "participant-leave" and label:
        store.set_participant_joined(room, label, False)
    elif event == "conference-end":
        store.transition(room, CallState.COMPLETED)
        updated = store.get(room) or sess
        if updated.get("victim_phone"):
            send_sms(updated["victim_phone"], build_summary_sms(updated))

    return {"status": "recorded", "room": room, "event": event}


async def _process_transcript_chunk(room: str, rolling_transcript: list[str], text: str) -> None:
    """Persist transcript, extract IOCs, run dual-layer risk gate, and send idempotent calm SMS."""
    cleaned = text.strip()
    if not cleaned:
        return
    rolling_transcript.append(cleaned)
    store.append_transcript(room, "caller", cleaned)
    store.merge_iocs(room, extract_iocs(cleaned))

    verdict = await evaluate_risk(" ".join(rolling_transcript[-6:]))
    store.update_risk(room, verdict.final_risk, verdict.tactic, verdict.quoted_evidence)

    if verdict.final_risk == "high":
        first_alert = store.mark_alerted_if_needed(
            room, verdict.final_risk, verdict.tactic, verdict.quoted_evidence
        )
        sess = store.get(room) or {}
        if first_alert:
            client = get_twilio_client()
            if client is not None and settings.public_host != "localhost:8000":
                victim_target = sess.get("victim_call_sid") or "victim"
                try:
                    client.conferences(room).participants(victim_target).update(
                        announce_url=f"https://{settings.public_host}/voice/whisper-twiml?tactic={verdict.tactic}"
                    )
                except Exception:
                    pass
            if sess.get("victim_phone"):
                send_sms(
                    sess["victim_phone"],
                    build_calm_alert_sms(room, verdict.tactic, verdict.quoted_evidence),
                )


@app.websocket("/ws/monitor")
async def ws_monitor(ws: WebSocket) -> None:
    """Receive Twilio Media Streams frames (connected/start/media/stop) or transcript_chunk."""
    await ws.accept()
    room = "LS_UNKNOWN"
    rolling_transcript: list[str] = []

    async def on_deepgram_text(text: str) -> None:
        await _process_transcript_chunk(room, rolling_transcript, text)

    streamer = DeepgramStreamer(on_transcript=on_deepgram_text)
    try:
        while True:
            raw = await ws.receive_text()
            msg = json.loads(raw)
            event = msg.get("event")
            if event == "connected":
                continue
            elif event == "start":
                params = msg.get("start", {}).get("customParameters", {})
                room = params.get("room", room)
                store.create_or_get(room=room)
                await streamer.connect()
            elif event == "media":
                payload = msg.get("media", {}).get("payload", "")
                await streamer.send_mulaw_base64(payload)
            elif event == "transcript_chunk":
                await _process_transcript_chunk(room, rolling_transcript, str(msg.get("text", "")))
            elif event == "stop":
                break
    except WebSocketDisconnect:
        return
    finally:
        await streamer.close()


@app.websocket("/ws/decoy")
async def ws_decoy(ws: WebSocket) -> None:
    """ConversationRelay WebSocket handler for dynamic Gemini decoy + IOC extraction."""
    await ws.accept()
    room = "LS_UNKNOWN"
    try:
        while True:
            raw = await ws.receive_text()
            msg = json.loads(raw)
            msg_type = msg.get("type")
            if msg_type == "setup":
                room = msg.get("customParameters", {}).get("room", room)
                store.create_or_get(room=room)
            elif msg_type == "prompt":
                voice_prompt = str(msg.get("voicePrompt", "")).strip()
                if not voice_prompt:
                    continue
                store.append_transcript(room, "scammer", voice_prompt)
                store.merge_iocs(room, extract_iocs(voice_prompt))
                sess = store.get(room) or {}
                reply = await generate_decoy_reply(sess.get("transcript", []), voice_prompt)
                store.append_transcript(room, "decoy", reply)
                await ws.send_text(json.dumps({"type": "text", "token": reply, "last": True}))
            elif msg_type == "interrupt":
                store.append_transcript(room, "system", "[scammer interrupted decoy]")
            elif msg_type == "dtmf" and str(msg.get("digit", "")) in {"9", "*9"}:
                _activate_decoy(room)
            elif msg_type == "stop":
                store.transition(room, CallState.COMPLETED)
                break
    except WebSocketDisconnect:
        return
