import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.min.js';

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...extra });
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };

// Спільні геометрії й матеріали: дронів та уламків багато, ресурси одні.
export const build = {
  time: { value: 0 },
  shell: std(0xfff6ee),
  redMat: std(0xee3d2b),
  dark: std(0x1c0f0d, { roughness: 0.25 }),
  flash: new THREE.MeshBasicMaterial({ color: 0xffd21f }),
  boltGeo: new THREE.IcosahedronGeometry(0.1, 0),
  boltMat: new THREE.MeshBasicMaterial({ color: 0xffd21f }),
  shardGeo: new THREE.TetrahedronGeometry(0.06),
  tracerGeo: new THREE.BoxGeometry(0.018, 0.018, 1),
  tracerMat: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  shadowGeo: new THREE.CircleGeometry(0.24, 24),
  shadowMat: new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.28, depthWrite: false }),
};

const geo = {
  body: new THREE.SphereGeometry(0.2, 32, 24).scale(1, 0.88, 1),
  band: new THREE.TorusGeometry(0.192, 0.022, 12, 40).rotateX(Math.PI / 2),
  socket: new THREE.SphereGeometry(0.125, 28, 20),
  iris: new THREE.SphereGeometry(0.07, 24, 16),
  glint: new THREE.SphereGeometry(0.018, 10, 8),
  lid: new THREE.SphereGeometry(0.138, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
  arm: new THREE.BoxGeometry(0.16, 0.03, 0.05),
  rotor: new THREE.TorusGeometry(0.095, 0.018, 10, 32).rotateX(Math.PI / 2),
  blade: new THREE.BoxGeometry(0.16, 0.008, 0.026),
  horn: new THREE.ConeGeometry(0.03, 0.12, 14),
};
const calmEye = new THREE.Color(0x1b3fd6), angryEye = new THREE.Color(0xff2a12);

export function makeDrone() {
  const g = new THREE.Group();
  const iris = new THREE.MeshBasicMaterial({ color: calmEye });
  const body = mesh(geo.body, build.shell);
  const eye = mesh(geo.iris, iris, 0, 0.015, 0.215);
  const lid = mesh(geo.lid, build.redMat, 0, 0.02, 0.115);
  g.add(body, mesh(geo.band, build.redMat, 0, -0.05, 0), mesh(geo.socket, build.dark, 0, 0.015, 0.115), eye, lid,
    mesh(geo.glint, build.shell, 0.028, 0.045, 0.28));
  const blades = [];
  for (const s of [-1, 1]) {
    const blade = mesh(geo.blade, build.dark, s * 0.36, 0.06, 0);
    const horn = mesh(geo.horn, build.redMat, s * 0.1, 0.2, 0);
    horn.rotation.z = -s * 0.4;
    blades.push(blade);
    g.add(mesh(geo.arm, build.redMat, s * 0.24, 0.05, 0), mesh(geo.rotor, build.shell, s * 0.36, 0.06, 0), blade, horn);
  }
  g.userData.pose = (t, charge, flash) => {
    blades.forEach((b, i) => { b.rotation.y = t * 22 * (i ? -1 : 1); });
    body.material = flash ? build.flash : build.shell;
    iris.color.copy(calmEye).lerp(angryEye, Math.min(charge * 3, 1));
    eye.scale.setScalar(1 + charge * 0.55);
    lid.rotation.x = -0.25 - charge * 0.6;
  };
  g.userData.pose(0, 0, false);
  return g;
}

const portalMat = new THREE.ShaderMaterial({
  uniforms: { time: build.time }, transparent: true, side: THREE.DoubleSide,
  vertexShader: 'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform float time;varying vec2 p;
  void main(){
    float r=length(p),a=atan(p.y,p.x);
    float edge=.9+.035*sin(a*7.+time*3.)+.025*sin(a*11.-time*4.);
    if(r>edge)discard;
    float swirl=sin(a*3.+r*13.-time*5.);
    vec3 c=mix(vec3(.02,.05,.3),vec3(.1,.27,.92),smoothstep(-.3,.7,swirl)*r);
    c=mix(c,vec3(1.),smoothstep(edge-.075,edge-.05,r));
    gl_FragColor=vec4(c,1.);
  }`,
});
const portalGeo = new THREE.PlaneGeometry(1.1, 1.1);
export const makePortal = () => new THREE.Mesh(portalGeo, portalMat);

export function makeBlaster() {
  const g = new THREE.Group(), blue = std(0x1b3fd6), yellow = std(0xffd21f);
  const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  const barrel = mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.2, 18).rotateX(Math.PI / 2), yellow, 0, 0.012, -0.2);
  g.add(box(0.07, 0.07, 0.24, blue, 0, 0, 0), box(0.03, 0.025, 0.17, build.shell, 0, 0.045, -0.01),
    box(0.085, 0.03, 0.09, build.redMat, 0, -0.005, 0.04), barrel, box(0.012, 0.022, 0.012, build.redMat, 0, 0.066, -0.08));
  g.userData.kick = 0;
  g.userData.pose = dt => {
    const k = g.userData.kick = Math.max(0, g.userData.kick - dt * 7);
    g.rotation.x = k * 0.22;
    barrel.position.z = -0.2 + k * 0.05;
  };
  return g;
}

// Намальована кімната для гри без камери.
export function makeRoom(floor) {
  const g = new THREE.Group(), S = 8, H = 2.9;
  const flat = (w, h, color, x, y, z, ry = 0, rx = 0) => {
    const m = mesh(new THREE.PlaneGeometry(w, h), std(color, { roughness: 1 }), x, y, z);
    m.rotation.set(rx, ry, 0);
    g.add(m);
  };
  const box = (w, h, d, color, x, y, z) => g.add(mesh(new THREE.BoxGeometry(w, h, d), std(color, { roughness: 0.9 }), x, floor + y, z));
  const mid = floor + H / 2;
  flat(S, S, 0xc98d5e, 0, floor, 0, 0, -Math.PI / 2);
  const ceiling = mesh(new THREE.PlaneGeometry(S, S), new THREE.MeshBasicMaterial({ color: 0xb8553f }), 0, floor + H, 0);
  ceiling.rotation.x = Math.PI / 2;
  g.add(ceiling);
  flat(S, H, 0xf6b79b, 0, mid, -S / 2);
  flat(S, H, 0xf6b79b, 0, mid, S / 2, Math.PI);
  flat(S, H, 0xf2a488, -S / 2, mid, 0, Math.PI / 2);
  flat(S, H, 0xf2a488, S / 2, mid, 0, -Math.PI / 2);
  flat(3.4, 2.4, 0x3158c9, 0, floor + 0.005, -1.6, 0, -Math.PI / 2);
  flat(2.9, 1.9, 0xf7e2cf, 0, floor + 0.01, -1.6, 0, -Math.PI / 2);
  box(2.2, 0.42, 0.85, 0x2b4fc4, -1.5, 0.21, -3.45);
  box(2.2, 0.5, 0.25, 0x3b62dd, -1.5, 0.62, -3.78);
  for (const x of [-2.6, -0.4]) box(0.22, 0.62, 0.85, 0x3b62dd, x, 0.31, -3.45);
  box(0.9, 1.9, 0.4, 0x9c5f3c, 3, 0.95, -3.75);
  for (const [y, c] of [[0.45, 0xee3d2b], [0.95, 0xfff3e6], [1.45, 0xffd21f]]) box(0.74, 0.3, 0.05, c, 3, y, -3.54);
  box(0.06, 1.3, 1.6, 0xffffff, -3.98, 1.65, -0.6);
  box(0.07, 1.14, 1.44, 0xaee0f5, -3.97, 1.65, -0.6);
  box(0.08, 1.14, 0.06, 0xffffff, -3.96, 1.65, -0.6);
  box(0.07, 2.1, 0.95, 0xfff3e6, 3.97, 1.05, 0.6);
  box(1.6, 0.06, 0.8, 0x9c5f3c, 0.8, 0.74, 3.1);
  for (const x of [0.1, 1.5]) box(0.06, 0.74, 0.7, 0x7c4729, x, 0.37, 3.1);
  return g;
}
