// AudioWorklet: converts the microphone stream to 16 kHz, 16-bit PCM chunks for Gemini Live.
class MicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.buffer = [];
    this.pos = 0;
  }
  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;
    // Simple decimation resampler from the device rate to 16 kHz.
    for (; this.pos < input.length; this.pos += this.ratio) {
      const s = Math.max(-1, Math.min(1, input[Math.floor(this.pos)]));
      this.buffer.push(s < 0 ? s * 0x8000 : s * 0x7fff);
    }
    this.pos -= input.length;
    // Send roughly every 64 ms (1024 samples at 16 kHz).
    if (this.buffer.length >= 1024) {
      const pcm = new Int16Array(this.buffer);
      let sum = 0;
      for (let i = 0; i < pcm.length; i++) sum += Math.abs(pcm[i]);
      this.port.postMessage({ pcm: pcm.buffer, level: sum / pcm.length / 32768 }, [pcm.buffer]);
      this.buffer = [];
    }
    return true;
  }
}
registerProcessor("mic-processor", MicProcessor);
