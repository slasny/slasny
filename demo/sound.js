let ctx;
export function unlockAudio() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume();
}

function tone(type, from, to, length, volume, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay, osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length);
}

export const sound = {
  shot: () => tone('square', 900, 160, 0.12, 0.12),
  hit: () => tone('triangle', 500, 900, 0.09, 0.3),
  pop: () => tone('sine', 700, 1500, 0.1, 0.25),
  boom: () => { tone('sawtooth', 260, 40, 0.35, 0.25); tone('square', 120, 30, 0.4, 0.15); },
  hurt: () => tone('sawtooth', 180, 60, 0.3, 0.3),
  portal: () => tone('sine', 120, 480, 0.6, 0.18),
  charge: () => tone('triangle', 300, 1100, 0.85, 0.1),
  bolt: () => tone('sine', 1000, 300, 0.25, 0.18),
  reload: () => { tone('square', 200, 260, 0.05, 0.1, 0.3); tone('square', 320, 420, 0.05, 0.1, 0.95); },
};
