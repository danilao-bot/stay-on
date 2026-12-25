import json
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import Response
from twilio.twiml.voice_response import Dial, Start, Stream, VoiceResponse

from app.config import settings
from app.deepgram_bridge import DeepgramStreamBridge
from app.ioc_extractor import extract_iocs
from app.models import CallState
from app.risk_engine import evaluate_risk
from app.store import SessionStore
from app.twilio_client import build_calm_alert_sms, build_summary_sms, send_sms

app = FastAPI(title="StayOn Control Plane", version="0.2.0")
store = SessionStore(settings.sqlite_path)


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness check endpoint."""
    return {"status": "ok", "service": "StayOn"}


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


@app.post("/voice/merge")
async def voice_merge(request: Request) -> Response:
    """Join victim call into a Twilio Conference and fork inbound audio to /ws/monitor."""
    form = await request.form()
    caller = str(form.get("From", ""))
    call_sid = str(form.get("CallSid", "SIMULATED"))
    room = f"LS_{call_sid}"

    store.create_or_get(room=room, victim_phone=caller, victim_call_sid=call_sid)

    vr = VoiceResponse()
    start = Start()
    stream = Stream(url=f"wss://{settings.public_host}/ws/monitor", track="inbound_track")
    stream.parameter(name="room", value=room)
    start.append(stream)
    vr.append(start)

    dial = Dial()
    dial.conference(
        room,
        start_conference_on_enter=True,
        end_conference_on_exit=False,
        status_callback=f"https://{settings.public_host}/webhooks/conference?room={room}",
        status_callback_event="start end join leave",
    )
    vr.append(dial)
    return Response(content=str(vr), media_type="application/xml")


@app.post("/webhooks/conference")
async def conference_webhook(request: Request) -> dict:
    """Handle Twilio Conference lifecycle events and send post-call IOC summary."""
    form = await request.form()
    room = request.query_params.get("room") or str(form.get("FriendlyName", ""))
    event = str(form.get("StatusCallbackEvent", ""))
    sess = store.get(room)
    if not sess:
        return {"status": "ignored", "room": room}

    if event == "conference-end":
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
        if first_alert and sess.get("victim_phone"):
            send_sms(
                sess["victim_phone"],
                build_calm_alert_sms(room, verdict.tactic, verdict.quoted_evidence),
            )


@app.websocket("/ws/monitor")
async def ws_monitor(ws: WebSocket) -> None:
    """Receive Twilio Media Streams frames (or direct transcript_chunk test frames)."""
    await ws.accept()
    room = "LS_UNKNOWN"
    rolling_transcript: list[str] = []

    async def on_deepgram_text(text: str) -> None:
        await _process_transcript_chunk(room, rolling_transcript, text)

    bridge = DeepgramStreamBridge(on_transcript=on_deepgram_text)
    try:
        while True:
            raw = await ws.receive_text()
            msg = json.loads(raw)
            event = msg.get("event")
            if event == "start":
                params = msg.get("start", {}).get("customParameters", {})
                room = params.get("room", room)
                store.create_or_get(room=room)
                await bridge.connect()
            elif event == "media":
                payload = msg.get("media", {}).get("payload", "")
                await bridge.send_mulaw_base64(payload)
            elif event == "transcript_chunk":
                await _process_transcript_chunk(room, rolling_transcript, str(msg.get("text", "")))
            elif event == "stop":
                break
    except WebSocketDisconnect:
        return
    finally:
        await bridge.close()
