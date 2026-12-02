export type AmbientNoiseId = "rain" | "library" | "brown" | "wind";

export interface AmbientNoisePreset {
  id: AmbientNoiseId;
  label: string;
  desc: string;
}

export const AMBIENT_NOISE_PRESETS: AmbientNoisePreset[] = [
  { id: "rain", label: "柔和雨声", desc: "细腻粉红噪与柔和滤雨滴感" },
  { id: "library", label: "图书馆", desc: "均匀环境粉红底噪屏蔽杂音" },
  { id: "brown", label: "温暖棕噪", desc: "低频沉稳，适合数学推导" },
  { id: "wind", label: "山林微风", desc: "带通轻风与缓慢起伏呼吸感" },
];

interface NoiseEngineState {
  ctx: AudioContext | null;
  source: AudioBufferSourceNode | null;
  gain: GainNode | null;
  lfo: OscillatorNode | null;
  playing: boolean;
  preset: AmbientNoiseId;
  volume: number;
}

const engine: NoiseEngineState = {
  ctx: null,
  source: null,
  gain: null,
  lfo: null,
  playing: false,
  preset: "rain",
  volume: 0.35,
};

function createNoiseBuffer(
  ctx: AudioContext,
  preset: AmbientNoiseId,
): AudioBuffer {
  const durationSec = 4;
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  if (preset === "brown") {
    let lastOut = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = Math.max(-1, Math.min(1, lastOut * 3.2));
    }
    return buffer;
  }

  // Paul Kellet 粉红噪声算法，适合雨声 / 图书馆 / 轻风底噪
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.153852;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
    const extraDrop =
      preset === "rain" && Math.random() < 0.002 ? (Math.random() - 0.5) * 0.18 : 0;
    data[i] = Math.max(-1, Math.min(1, pink + extraDrop));
  }
  return buffer;
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function teardownNodes(): void {
  try {
    engine.source?.stop();
  } catch {
    // 忽略已停止状态
  }
  try {
    engine.lfo?.stop();
  } catch {
    // 忽略已停止状态
  }
  engine.source?.disconnect();
  engine.lfo?.disconnect();
  engine.gain?.disconnect();
  engine.source = null;
  engine.lfo = null;
  engine.gain = null;
  engine.playing = false;
}

export function getAmbientState(): {
  playing: boolean;
  preset: AmbientNoiseId;
  volume: number;
  supported: boolean;
} {
  return {
    playing: engine.playing,
    preset: engine.preset,
    volume: engine.volume,
    supported: getAudioContextCtor() !== null,
  };
}

export function startAmbientNoise(
  preset: AmbientNoiseId,
  volume = engine.volume,
): { ok: boolean; reason?: string } {
  const Ctor = getAudioContextCtor();
  if (!Ctor) {
    engine.preset = preset;
    engine.volume = volume;
    engine.playing = false;
    return {
      ok: false,
      reason: "当前运行环境不支持 Web Audio 合成音频",
    };
  }

  try {
    teardownNodes();
    if (!engine.ctx || engine.ctx.state === "closed") {
      engine.ctx = new Ctor();
    }
    const ctx = engine.ctx;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const buffer = createNoiseBuffer(ctx, preset);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    if (preset === "rain") {
      filter.type = "bandpass";
      filter.frequency.value = 950;
      filter.Q.value = 0.55;
    } else if (preset === "library") {
      filter.type = "lowpass";
      filter.frequency.value = 1400;
    } else if (preset === "brown") {
      filter.type = "lowpass";
      filter.frequency.value = 520;
    } else {
      filter.type = "bandpass";
      filter.frequency.value = 620;
      filter.Q.value = 1.1;
    }

    const gain = ctx.createGain();
    const safeVol = Math.max(0, Math.min(1, volume));
    gain.gain.setValueAtTime(safeVol * 0.45, ctx.currentTime);

    if (preset === "wind" || preset === "rain") {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = "sine";
      lfo.frequency.value = preset === "wind" ? 0.14 : 0.22;
      lfoGain.gain.value = preset === "wind" ? 180 : 110;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      engine.lfo = lfo;
    }

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();

    engine.source = source;
    engine.gain = gain;
    engine.playing = true;
    engine.preset = preset;
    engine.volume = safeVol;
    return { ok: true };
  } catch (err) {
    teardownNodes();
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "音频初始化受限",
    };
  }
}

export function stopAmbientNoise(): void {
  teardownNodes();
}

export function setAmbientVolume(volume: number): void {
  const safeVol = Math.max(0, Math.min(1, volume));
  engine.volume = safeVol;
  if (engine.ctx && engine.gain) {
    try {
      engine.gain.gain.setValueAtTime(safeVol * 0.45, engine.ctx.currentTime);
    } catch {
      // 忽略上下文已关闭
    }
  }
}
