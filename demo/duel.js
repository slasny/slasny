// Влучання по людині: MediaPipe Pose шукає тіло, а приціл завжди в центрі кадру.
const at = f => new URL('vendor/' + f, import.meta.url).href;
const FILES = { loader: ['vision_wasm_internal.js', 204284], wasm: ['vision_wasm_internal.wasm', 9574032], model: ['pose_landmarker_lite.bin', 5777746] };
let landmarker;

export async function loadPose(progress) {
  if (landmarker) return;
  const total = Object.values(FILES).reduce((s, f) => s + f[1], 0);
  let got = 0;
  const load = async ([name]) => {
    const res = await fetch(at(name));
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    const reader = res.body.getReader(), parts = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      progress(Math.min((got += value.length) / total, 1));
    }
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  };
  const [{ PoseLandmarker }, , , model] = await Promise.all([import(at('vision_bundle.mjs')), load(FILES.loader), load(FILES.wasm), load(FILES.model)]);
  landmarker = await PoseLandmarker.createFromOptions(
    { wasmLoaderPath: at(FILES.loader[0]), wasmBinaryPath: at(FILES.wasm[0]) },
    { baseOptions: { modelAssetBuffer: model, delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1 },
  );
}

let stamp = 0;
export function detect(video, now) {
  const t = performance.now();
  stamp = Math.max(stamp + 1, now);
  const found = landmarker.detectForVideo(video, stamp).landmarks[0];
  const w = video.videoWidth, h = video.videoHeight;
  return { w, h, ms: performance.now() - t, points: found?.map(p => ({ x: p.x * w, y: p.y * h, v: p.visibility })) };
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const LIMBS = [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];

function shapes(p) {
  const shoulders = mid(p[11], p[12]), hips = mid(p[23], p[24]);
  const size = Math.max(dist(p[11], p[12]), dist(shoulders, hips) * 0.6);
  return {
    head: { c: mid(p[7], p[8]), r: size * 0.36 },
    torso: [p[11], p[12], p[24], p[23]],
    pad: size * 0.14,
    limbs: LIMBS.filter(([a, b]) => p[a].v > 0.5 && p[b].v > 0.5).map(([a, b]) => [p[a], p[b]]),
  };
}

function toSegment(c, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(c.x - a.x - t * dx, c.y - a.y - t * dy);
}
function inside(c, poly) {
  let ok = false;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    if (a.y > c.y !== b.y > c.y && c.x < (b.x - a.x) * (c.y - a.y) / (b.y - a.y) + a.x) ok = !ok;
  });
  return ok;
}

export function zoneAt(pose) {
  if (!pose?.points) return null;
  const s = shapes(pose.points), c = { x: pose.w / 2, y: pose.h / 2 };
  if (dist(c, s.head.c) < s.head.r) return 'Голова';
  if (inside(c, s.torso) || s.torso.some((a, i) => toSegment(c, a, s.torso[(i + 1) % 4]) < s.pad)) return 'Тулуб';
  if (s.limbs.some(([a, b]) => toSegment(c, a, b) < s.pad)) return 'Рука або нога';
  return null;
}

export function drawPose(canvas, video, pose) {
  const w = canvas.width = innerWidth, h = canvas.height = innerHeight, g = canvas.getContext('2d');
  if (!pose.points) return;
  const k = Math.max(w / pose.w, h / pose.h), s = shapes(pose.points);
  g.setTransform(k, 0, 0, k, (w - pose.w * k) / 2, (h - pose.h * k) / 2);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = g.fillStyle = '#ffd21f';
  g.globalAlpha = 0.55;
  g.lineWidth = s.pad * 2;
  g.beginPath();
  s.limbs.forEach(([a, b]) => { g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); });
  g.stroke();
  g.beginPath();
  s.torso.forEach(a => g.lineTo(a.x, a.y));
  g.closePath();
  g.fill();
  g.stroke();
  g.beginPath();
  g.arc(s.head.c.x, s.head.c.y, s.head.r, 0, 7);
  g.fill();
}
