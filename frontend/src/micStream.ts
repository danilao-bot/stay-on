function linearToMulaw(sample: number): number {
  const MULAW_MAX = 0x1fff;
  const BIAS = 0x84;
  let s = Math.max(-1, Math.min(1, sample));
  let pcm = Math.round(s * 32767);
  const sign = pcm < 0 ? 0x80 : 0;
  if (pcm < 0) pcm = -pcm;
  if (pcm > MULAW_MAX) pcm = MULAW_MAX;
  pcm += BIAS;

  let exponent = 7;
  for (let expMask = 0x4000; (pcm & expMask) === 0 && exponent > 0; exponent--, expMask >>= 1) {}
  const mantissa = (pcm >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

function downsampleTo8k(input: Float32Array, inputRate: number): Uint8Array {
  const ratio = inputRate / 8000;
  const outLen = Math.floor(input.length / ratio);
  const out = new Uint8Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const idx = Math.floor(i * ratio);
    out[i] = linearToMulaw(input[idx]);
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export interface MicSessionHandle {
  stop: () => void;
}

export async function startLiveMicStream(
  room: string,
  onError: (msg: string) => void
): Promise<MicSessionHandle> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${window.location.host}/ws/monitor`);

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(2048, 1, 1);

  ws.onopen = () => {
    ws.send(JSON.stringify({ event: "start", start: { customParameters: { room } } }));
  };

  ws.onerror = () => {
    onError("Could not connect live audio stream.");
  };

  processor.onaudioprocess = (ev) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    const pcm = ev.inputBuffer.getChannelData(0);
    const mulaw = downsampleTo8k(pcm, ctx.sampleRate);
    ws.send(JSON.stringify({ event: "media", media: { payload: bytesToBase64(mulaw) } }));
  };

  source.connect(processor);
  processor.connect(ctx.destination);

  return {
    stop: () => {
      try {
        processor.disconnect();
        source.disconnect();
        ctx.close();
        stream.getTracks().forEach((t) => t.stop());
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ event: "stop" }));
          ws.close();
        }
      } catch {
        // ignore cleanup errors
      }
    },
  };
}
