/** Все звуки синтезируются на лету через WebAudio — без аудиофайлов. */

import { DEFAULT_SETTINGS, soundLevel, type Settings, type SoundChannel } from "./settings";

let settings = DEFAULT_SETTINGS;
const outputs = new Map<SoundChannel, GainNode>();

export function applyMix(next: Settings) {
  settings = next;
  for (const [channel, node] of outputs) {
    const level = soundLevel(next, channel);
    const now = node.context.currentTime;
    if (level === 0) {
      node.gain.cancelScheduledValues(0);
      node.gain.value = 0;
    } else {
      node.gain.setTargetAtTime(level, now, 0.008);
    }
  }
}

function output(channel: SoundChannel) {
  const volume = soundLevel(settings, channel);
  if (!volume || typeof AudioContext === "undefined") return;
  const a = audio();
  let node = outputs.get(channel);
  if (!node) {
    node = a.createGain();
    node.gain.value = volume;
    node.connect(a.destination);
    outputs.set(channel, node);
  }
  return node;
}

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function burst(out: AudioNode, at: number, dur: number, from: number, to: number, gain: number, q = 0.8) {
  const a = audio();
  const src = a.createBufferSource();
  src.buffer = noise;
  const f = a.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = q;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(to, at + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), at + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(out);
  src.start(at, Math.random() * 2);
  src.stop(at + dur + 0.02);
}

type DrawingTool = "highlight" | "underline" | "pen" | "pencil" | "eraser" | "note";

// Частота трения, резонанс, громкость и низкий призвук касания.
const strokes: Record<DrawingTool, [number, number, number, number]> = {
  highlight: [1040, 0.75, 0.11, 490],
  underline: [1850, 1.5, 0.074, 870],
  pencil: [3450, 1.05, 0.072, 1200],
  pen: [2370, 2.2, 0.08, 1560],
  eraser: [620, 0.58, 0.16, 340],
  note: [1330, 0.82, 0.08, 550],
};

export function toolTouch(tool: DrawingTool) {
  const out = output(tool);
  if (!out) return;
  const t = audio().currentTime;
  const [freq, q, gain, base] = strokes[tool];
  burst(out, t, 0.048, base * 1.8, base * 0.52, 0.17, 1.45);
  burst(out, t + 0.008, 0.075, freq, freq * 1.35, gain, q);
}

/** Один источник на жест. При остановке руки затихает даже без pointerup. */
export function beginStroke(tool: DrawingTool) {
  const out = output(tool);
  if (!out) return;
  toolTouch(tool);
  const a = audio();
  const [freq, q, gain] = strokes[tool];
  const source = a.createBufferSource();
  source.buffer = noise;
  source.loop = true;
  const filter = a.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = q;
  filter.frequency.value = freq;
  const level = a.createGain();
  level.gain.value = 0;
  source.connect(filter).connect(level).connect(out);
  source.start(0, Math.random());
  let last = a.currentTime;
  return {
    move(distance: number, pressure: number) {
      const now = a.currentTime;
      const speed = Math.min(1, distance / Math.max(4, (now - last) * 680));
      last = now;
      const intensity = (0.26 + Math.sqrt(speed)) * (0.55 + pressure * 0.8);
      filter.frequency.setTargetAtTime(freq * (0.72 + 0.55 * speed + 0.12 * Math.random()), now, 0.018);
      level.gain.cancelScheduledValues(now);
      level.gain.setTargetAtTime(gain * intensity, now, 0.009);
      level.gain.setTargetAtTime(0, now + 0.036, 0.023);
    },
    stop() {
      const t = a.currentTime;
      level.gain.cancelScheduledValues(t);
      level.gain.setTargetAtTime(0, t, 0.008);
      source.stop(t + 0.05);
      source.onended = () => { source.disconnect(); filter.disconnect(); level.disconnect(); };
    },
  };
}

export function playFlip(volume = 1) {
  const out = output("flip");
  if (!out) return;
  const t = audio().currentTime;
  const pitch = 0.92 + Math.random() * 0.16;
  burst(out, t, 0.13, 2700 * pitch, 6100 * pitch, 0.075 * volume, 0.55);
  burst(out, t + 0.045, 0.36, 850 * pitch, 2450 * pitch, 0.14 * volume, 0.65);
  for (let i = 0; i < 4; i++) {
    burst(out, t + 0.06 + i * 0.043 + Math.random() * 0.025, 0.046, 3700, 5500, 0.046 * volume);
  }
}

export function playSettle(volume = 1) {
  const out = output("flip");
  if (!out) return;
  const t = audio().currentTime;
  burst(out, t, 0.085, 2700, 1100, 0.075 * volume, 0.55);
  burst(out, t, 0.17, 600 + Math.random() * 150, 210, 0.22 * volume);
}

export function playThud() {
  const out = output("open");
  if (!out) return;
  const t = audio().currentTime;
  burst(out, t, 0.3, 260, 80, 0.7, 1.2);
}

export function startAmbience(kind: "rain" | "fire") {
  const out = output(kind);
  if (!out) return;
  const a = audio();
  const master = a.createGain();
  master.connect(out);

  const src = a.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const f = a.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = kind === "rain" ? 2400 : 320;
  const g = a.createGain();
  g.gain.value = kind === "rain" ? 0.09 : 0.2;
  src.connect(f).connect(g).connect(master);
  src.start();

  const timer = window.setInterval(() => {
    if (a.state !== "running") return;
    const n = kind === "rain" ? 6 : Math.random() < 0.55 ? 1 + Math.floor(Math.random() * 3) : 0;
    for (let i = 0; i < n; i++) {
      const at = a.currentTime + Math.random() * 0.2;
      if (kind === "rain") burst(master, at, 0.025, 3000 + Math.random() * 3000, 2500, 0.08 * Math.random(), 4);
      else burst(master, at, 0.018, 1400 + Math.random() * 2600, 900, 0.5 * Math.random(), 2);
    }
  }, 200);

  return () => {
    clearInterval(timer);
    src.stop();
    master.disconnect();
  };
}
