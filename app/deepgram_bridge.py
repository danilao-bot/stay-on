import asyncio
import base64
import json
from typing import Awaitable, Callable
import websockets
from app.config import settings

DEEPGRAM_WS_URL = (
    "wss://api.deepgram.com/v1/listen"
    "?encoding=mulaw&sample_rate=8000&channels=1&model=nova-2"
    "&punctuate=true&interim_results=true&endpointing=300&utterance_end_ms=1000"
    "&keywords=AnyDesk:2&keywords=TeamViewer:2&keywords=Zelle:2&keywords=Venmo:2"
    "&keywords=Bitcoin:2&keywords=OTP:2&keywords=Treasury:2&keywords=PayPal:2"
)


class DeepgramStreamer:
    """Bridges Twilio Media Streams mulaw 8kHz audio to Deepgram Live STT."""

    def __init__(self, on_transcript: Callable[[str], Awaitable[None]]) -> None:
        self._on_transcript = on_transcript
        self._ws: websockets.WebSocketClientProtocol | None = None
        self._recv_task: asyncio.Task[None] | None = None

    async def connect(self) -> bool:
        """Open Deepgram WebSocket connection when DEEPGRAM_API_KEY is configured."""
        if not settings.deepgram_api_key:
            return False
        headers = {"Authorization": f"Token {settings.deepgram_api_key}"}
        self._ws = await websockets.connect(DEEPGRAM_WS_URL, additional_headers=headers)
        self._recv_task = asyncio.create_task(self._receive_loop())
        return True

    async def send_mulaw_base64(self, payload_b64: str) -> None:
        """Decode base64 audio/x-mulaw 8kHz from Twilio Media Streams and forward to Deepgram."""
        if self._ws is None or not payload_b64:
            return
        audio_bytes = base64.b64decode(payload_b64)
        await self._ws.send(audio_bytes)

    async def _receive_loop(self) -> None:
        """Listen for Deepgram transcription results and emit finalized utterances."""
        if self._ws is None:
            return
        try:
            async for raw in self._ws:
                data = json.loads(raw)
                if data.get("type") != "Results" or not data.get("is_final"):
                    continue
                alts = data.get("channel", {}).get("alternatives", [])
                transcript = alts[0].get("transcript", "").strip() if alts else ""
                if transcript:
                    await self._on_transcript(transcript)
        except Exception:
            return

    async def close(self) -> None:
        """Close Deepgram stream gracefully."""
        if self._ws is not None:
            try:
                await self._ws.send(json.dumps({"type": "CloseStream"}))
                await self._ws.close()
            except Exception:
                pass
            self._ws = None
        if self._recv_task is not None:
            self._recv_task.cancel()
            self._recv_task = None


DeepgramStreamBridge = DeepgramStreamer
