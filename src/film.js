// 《月核》主时间线：一镜到底，画面只由时间 t 决定
import * as THREE from 'three';
import { Post } from './lib/post.js';
import { makeSky } from './lib/sky.js';
import { makeEnv } from './lib/env.js';
import { buildMoon, poseMoon, MOON } from './lib/moon.js';
import { buildEarth, EARTH } from './lib/earth.js';
import { buildMech, MECH } from './lib/mech.js';
import { Rig, Path, Director } from './lib/rig.js';
import { buildBeams, buildShock, buildDebris, buildPillar, buildHalo } from './lib/fx.js';
import { B, clamp, ramp, sram, smooth, smoother, easeInOut, easeOut, easeIn, pulse, lerp, rng } from './lib/util.js';

const Q = new URLSearchParams(location.search);
const W = +(Q.get('w') || 1920), H = +(Q.get('h') || 1080);
const FPS = +(Q.get('fps') || 60);
const DUR = 47.2;
const D2R = Math.PI / 180;

const post = new Post(W, H, { samples: +(Q.get('msaa') || 4) });
const renderer = post.renderer;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, W / H, 0.0005, 2000);
scene.add(camera);

// ---- 光 ----
const SUN_MOON = (Q.get('sun') ? new THREE.Vector3(...Q.get('sun').split(',').map(Number)) : new THREE.Vector3(0.80, 0.22, 0.56)).normalize();
const sun = new THREE.DirectionalLight(0xfff6ea, 5.0);
sun.position.copy(SUN_MOON).multiplyScalar(10); sun.target.position.set(0, 0, 0);
sun.castShadow = !Q.get('noshadow'); sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 0.1, far: 20 });
sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.004; sun.shadow.radius = 2;
scene.add(sun, sun.target);
const earthshine = new THREE.DirectionalLight(0x9fb8ff, 0.035); earthshine.position.set(0, -0.1, 1); scene.add(earthshine);
const coreLight = new THREE.PointLight(0xffb45a, 0, 0, 2); coreLight.position.set(0, 0, MECH.coreZ); scene.add(coreLight);
const podLight = new THREE.PointLight(0xffc070, 0, 0, 2); podLight.position.set(0, 0, 0.85); scene.add(podLight);
const amb = new THREE.HemisphereLight(0x2a3550, 0x1a1208, 0.015); scene.add(amb);
const lamp = new THREE.PointLight(0xffe2b8, 0, 0, 2); camera.add(lamp); lamp.position.set(0, 0.01, 0);

// ---- 物件 ----
const sky = makeSky(); scene.add(sky);
const env = makeEnv(renderer, SUN_MOON);
scene.environment = env;
const M = buildMoon(renderer, env); scene.add(M.group);
const X = buildMech(); M.group.add(X.root);
const E = buildEarth(); scene.add(E.group);
E.U.sunDir.value.set(0.05, 0.42, -1).normalize();

// ---- 时间线常量（视频秒）----
const T = {
  crack: B(0),            // 第一声 808：纹路烧白、咔
  ignite: B(8),           // 第二声 808：核心点火
  drop: B(16),            // 落鼓：冲进隧道
  fire: B(24),            // 月核开火
  groove: B(30),          // 满编律动
  end: 47.13,
};

// ---- 镜头关键帧 ----
const K = [];
const key = (t, F, d, tilt, spin, fov, roll, look) => K.push({ t, F, d, tilt: tilt * D2R, spin: spin * D2R, fov, roll: roll * D2R, look });
key(0.00, [0, 0, 0], 54, 10.4, 90, 4.3, 180, [0, -0.15, 0]);
key(T.crack, [0, 0, 0], 50, 10.9, 90, 4.5, 180, [0, -0.1, 0]);
key(1.80, [0, 0, 0], 30, 12.0, 92, 7.0, 184);
key(2.40, [0, 0, 0], 13, 12.5, 98, 14, 196);
key(3.70, [0, 0, 0.1], 3.6, 9, 120, 36, 245);
key(4.75, [0, 0, 0.1], 1.3, 30, 165, 50, 320);
key(6.10, [-0.344, -0.491, -0.06], 0.30, 58, 235, 56, 360);
key(7.00, [0, 0, 0.1], 1.95, 0.6, 286, 46, 360);
key(T.ignite, [0, 0, 0.1], 1.75, 0.3, 300, 46, 392);
key(10.4, [0, 0, 0.1], 1.25, 28, 340, 52, 380);
key(11.9, [0, 0, 0.12], 0.80, 80, 420, 60, 384);
key(13.6, [0, 0, 0.20], 2.4, 52, 470, 44, 388);
key(15.4, [0, 0, 0.36], 0.55, 20, 520, 58, 392);
key(16.7, [0, 0, 0.36], 0.14, 3, 545, 72, 394);
key(T.drop, [0, 0, 0.30], 0.07, 1, 550, 76, 396);
key(18.20, [0, 0, 0.02], 0.05, 0.6, 575, 82, 398);
key(19.05, [0, 0, -0.125], 0.025, 0.2, 590, 84, 400);
key(19.90, [0, 0, -0.30], 0.05, 3, 600, 80, 420);
key(20.70, [0, 0, MECH.coreZ], 0.20, 22, 625, 62, 440);
key(22.40, [0, 0, MECH.coreZ], 0.20, 100, 690, 50, 470);
key(23.60, [0, 0, MECH.coreZ], 0.20, 150, 730, 30, 490);
key(T.fire, [0, 0, MECH.coreZ], 0.20, 176, 760, 56, 500);
key(25.6, [0, 0, MECH.coreZ], 0.20, 177, 770, 56, 505);
const rig = new Rig(K);

// ---- 动画 ----
const P = {}; // 每帧状态
function moonState(t) {
  const c = T.crack;
  M.U.uTime.value = t;
  camera.updateMatrixWorld(); M.U.sunV.value.copy(SUN_MOON).transformDirection(camera.matrixWorldInverse); M.U.sunW.value.copy(SUN_MOON);
  const pre = 0.9 + 1.3 * smooth(t / c);
  M.U.veinI.value = t < c ? pre : pre * Math.exp(-(t - c) * 4.0);
  M.U.veinBurn.value = 70 * pulse(t, c, 3.2, 0.03);
  const crack = easeOut(ramp(t, c, c + 0.3), 3);
  M.U.molten.value = 10 * crack * (1 - sram(t, c + 0.45, c + 1.4));
  M.U.moltenRise.value = easeOut(ramp(t, c + 0.04, c + 0.9), 2);
  const open = i => { const order = (i * 5) % MOON.NP; const t0 = c + 0.22 + order * 0.075; return easeInOut(ramp(t, t0, t0 + 2.5), 2.2); };
  const inner = i => { const t0 = c + 1.1 + ((i * 7) % MOON.NP) * 0.05; return easeInOut(ramp(t, t0, t0 + 1.9), 2.0); };
  const capSink = easeInOut(ramp(t, c + 1.25, c + 2.9), 2.2);
  const capOpen = easeInOut(ramp(t, c + 2.75, c + 3.9), 2.4);
  poseMoon(M, crack, open, inner, capSink, capOpen);
  X.pod.position.z = M.cap.position.z;
  M.UI.moltenRib.value = 7 * crack * (0.5 + 0.5 * Math.exp(-(t - c) * 0.4));
  P.capOpen = capOpen;
}

// 机芯：慢转 → 三下咔嗒（每下一圈圈点亮）→ 点火后加速旋转
const CLICKS = [B(6), B(6.5), B(7)];
function mechState(t) {
  const n = X.rings.length;
  const ig = T.ignite;
  const spin = u => u <= 0 ? 0 : u < 1.6 ? u * u / 3.2 : (u - 0.8); // 点火后从静止匀加速再匀速（弧度/单位）
  X.rings.forEach((g, i) => {
    const dir = i % 2 ? 1 : -1;
    let a = 0.035 * t * dir;                                       // 慢转
    CLICKS.forEach((tc, k) => { a += dir * (Math.PI / 6) * easeOut(ramp(t, tc, tc + 0.16), 4); });
    a += dir * (0.55 + 0.12 * i) * spin(t - ig);
    g.rotation.z = a;
  });
  X.podRings.forEach((g, i) => { const dir = i ? -1 : 1; let a = 0.05 * t * dir; CLICKS.forEach(tc => { a += dir * (Math.PI / 10) * easeOut(ramp(t, tc, tc + 0.13), 4); }); g.rotation.z = a + dir * 1.4 * spin(t - ig); });
  X.gears.forEach(g => { g.rotation.z = g.userData.dir * (0.05 * t + 0.6 * spin(t - ig)) * g.userData.sp * 0.05; });
  X.ribs.forEach((r, k) => { r.rotation.z = r.userData.dir * (0.2 * t + 1.6 * spin(t - ig)); });
  // 一圈圈点亮：外 → 内；点火时一道光波从中心扫到外圈
  const litK = k => sram(t, CLICKS[k] - 0.02, CLICKS[k] + 0.22);
  const ringK = i => i < 2 ? 0 : i < 4 ? 1 : 2;
  const igF = sram(t, ig, ig + 0.5);
  X.rings.forEach((g, i) => {
    const k = ringK(i);
    const wave = pulse(t, ig + 0.06 * (n - 1 - i), 3.0, 0.03);          // 中心 → 外
    const L = 0.35 + 2.2 * litK(k) + 1.6 * pulse(t, CLICKS[k], 5) + 1.8 * igF + 5 * wave;
    X.tracks[i === 0 ? 0 : i + 1].color.setRGB(1.0 * L, 0.62 * L, 0.26 * L);
    if (i === 0) X.tracks[1].color.setRGB(0.9 * L, 0.6 * L, 0.28 * L);
    X.glassMats[i].uniforms.glow.value = 0.12 + 1.1 * litK(k) + 1.0 * igF + 3 * wave;
  });
  for (let j = n; j < X.glassMats.length; j++) X.glassMats[j].uniforms.glow.value = 0.15 + 1.2 * litK(2) + 1.4 * igF + 3 * pulse(t, ig, 3);
  for (let j = n + 1; j < X.tracks.length; j++) { const L = 0.35 + 2.2 * litK(2) + 1.8 * igF + 5 * pulse(t, ig, 3); X.tracks[j].color.setRGB(L, 0.62 * L, 0.26 * L); }
  // 核心
  const charge = sram(t, T.fire - 2.2, T.fire);
  const coreI = 0.8 + 0.8 * sram(t, CLICKS[2], ig) + 5 * pulse(t, ig, 2.0, 0.02) + 1.2 * igF + 3 * charge * charge + 5 * pulse(t, T.fire, 3.0, 0.02);
  X.coreMat.uniforms.I.value = coreI; X.coreMat.uniforms.uTime.value = t;
  coreLight.intensity = 0.007 * coreI;
  podLight.intensity = 0.12 * litK(2) + 0.5 * igF + 1.2 * pulse(t, ig, 2.2, 0.04) + 1.5 * pulse(t, T.fire, 2.5, 0.03);
  P.igF = igF;
  X.armi.forEach((g, i) => { const w = (0.3 + 0.25 * i) * (1 + 3 * sram(t, ig, ig + 2)); g.rotation.set(t * w * 0.7 + i, t * w * 0.45 * (i % 2 ? 1 : -1), t * w * 0.2); });
  X.squeeze.forEach(g => { g.position.y = g.userData.sgn * (g.userData.gr + 0.012 + 0.22 * sram(t, T.fire - 1.6, T.fire - 0.4)); g.children[0].rotation.z = g.userData.sgn * (t * 0.6 + 2 * spin(t - ig)) + (g.userData.sgn > 0 ? Math.PI / g.userData.n : 0); });
}

// ================= 地球段 =================
const EC = EARTH.pos, ER = EARTH.R;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// 夜面（朝月一侧，-Z）上沿 +X 方向的大圆路线：角度 α
const H0 = V3(-0.30, 0.16, -1).normalize();
const AX = new THREE.Vector3().crossVectors(H0, V3(1, 0, 0)).normalize(); // 绕此轴旋转使 H0 向 +X 走
const surf = (al, side = 0) => { const q = new THREE.Quaternion().setFromAxisAngle(AX, al); const d = H0.clone().applyQuaternion(q); if (side) { const sd = new THREE.Vector3().crossVectors(AX, d).cross(d).normalize(); d.addScaledVector(AX, side).normalize(); } return d; };
const onE = (d, h = 0) => EC.clone().addScaledVector(d, ER + h);
// 金光落点：第一束随开火的主光束落下，之后每个底鼓一束
const HITS = [{ t: B(26), d: surf(0.02) }];
const hitPlan = [[0.30, 0.10], [0.42, -0.14], [0.58, 0.05], [0.70, 0.18], [0.84, -0.10], [0.98, 0.08], [1.10, -0.16], [1.24, 0.12]];
hitPlan.forEach(([al, sd], i) => HITS.push({ t: B(27 + i), d: surf(al, sd) }));
HITS.forEach((h, i) => E.U.hits.value[i].set(h.d.x, h.d.y, h.d.z, h.t));
const FLOWER = V3(0, 0, 0.45);

// ---- 光束清单 ----
const beams = [];
{
  const R = rng(2024);
  // 开火：机芯各处一齐射向地球方向（扇形覆盖地球及其周围）
  for (let i = 0; i < 56; i++) {
    const r = Math.sqrt(R()) * 0.9, ang = R() * Math.PI * 2;
    const a = V3(r * Math.cos(ang), r * Math.sin(ang), 0.15 + 0.25 * (1 - r));
    const tgt = EC.clone().add(V3((R() * 2 - 1) * 9, (R() * 2 - 1) * 7, (R() * 2 - 1) * 2));
    const dir = tgt.sub(a).normalize(); const b = a.clone().addScaledVector(dir, 45 + R() * 30);
    beams.push({ a, b, t0: T.fire + 0.18 + R() * 0.25, dur: 0.55 + R() * 0.35, w: 0.0010 + R() * 0.0015, I: 2.2 + R() * 2.5, decay: 5.0, hold: 0.05 });
  }
  // 核心室内：四面八方的短光线
  for (let i = 0; i < 70; i++) {
    const d = V3(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1).normalize(); const a = V3(0, 0, MECH.coreZ).addScaledVector(d, 0.06);
    beams.push({ a, b: a.clone().addScaledVector(d, 0.17), t0: T.fire + R() * 0.05, dur: 0.07, w: 0.0012, I: 12, decay: 4, hold: 0.12 });
  }
  // 主光束：从月核沿竖井冲出，落在第一落点
  beams.push({ a: V3(0, 0, MECH.coreZ), b: onE(HITS[0].d), t0: T.fire, dur: HITS[0].t - T.fire, w: 0.004, I: 10, decay: 0.35, hold: 1.5 });
  // 曼陀罗骨架：外环之间的放射辐条，随外环一步步长出去
  const HR = [1.35, 1.8, 2.4, 3.2, 4.3, 5.8, 7.0, 8.6, 10.6, 13.0];
  for (let k = 0; k < HR.length - 1; k++) for (let j = 0; j < 24; j++) {
    if (k % 2 === 1 && j % 2) continue; const ang = (j + 0.5 * (k % 2)) / 24 * Math.PI * 2, ang2 = ang;
    const a = V3(HR[k] * Math.cos(ang), HR[k] * Math.sin(ang), -0.12), b = V3(HR[k + 1] * Math.cos(ang2), HR[k + 1] * Math.sin(ang2), -0.12);
    beams.push({ a, b, t0: B(39 + Math.floor((k + 1) / 2)) + 0.12, dur: 0.3, w: 0.002 * HR[k + 1], I: 1.6, decay: 0.0, hold: 99 });
  }
  // 每个底鼓一束
  for (let i = 1; i < HITS.length; i++) {
    const a = FLOWER.clone().add(V3((R() - 0.5) * 0.2, (R() - 0.5) * 0.2, 0));
    beams.push({ a, b: onE(HITS[i].d), t0: HITS[i].t - 0.30, dur: 0.30, w: 0.0045, I: 10, decay: 0.3, hold: 1.2 });
  }
}
const BM = buildBeams(beams); scene.add(BM.mesh); BM.mat.uniforms.gain.value = +(Q.get('bg') || 1); BM.mat.uniforms.dbg.value = +(Q.get('bdbg') || 0);

// ---- 冲击波、碎块、光柱、外环 ----
const SH = buildShock(); scene.add(SH.mesh);
const DB = buildDebris(M.rock); DB.meshes.forEach(m => scene.add(m));
const PL = buildPillar(); PL.mesh.position.set(0, 0, 0.36); scene.add(PL.mesh);
const HA = buildHalo(X.M); HA.rings.forEach(g => { g.position.z = -0.12; M.group.add(g); });

// ---- 镜头段 B：开火 → 沿竖井冲出 → 飞向地球 → 贴夜面追光 ----
const stA = rig.state(T.fire);
const hitPos = onE(HITS[0].d);
const camAt = (al, h, side = 0) => onE(surf(al, side), h);
const fwd = al => onE(surf(al + 0.22), 0.0);
const nrm = al => surf(al);
const tng = al => new THREE.Vector3().crossVectors(AX, surf(al)).normalize();
const ahead = (al, h, k = 0.2) => onE(surf(al + k), h).toArray();
const pathB = new Path([
  { t: T.fire, p: stA.pos.toArray(), l: [0, 0, 0.5], up: [1, 0, 0], fov: 70 },
  { t: 25.22, p: [0.07, 0.0, MECH.coreZ - 0.02], l: [0, 0, 1.5], up: [1, 0, 0], fov: 74 },
  { t: 25.38, p: [0.03, 0, -0.30], l: [0, 0, 1.5], up: [1, 0, 0], fov: 78 },
  { t: 25.62, p: [0.0, 0, 0.1], l: [0, 0, 3], up: [1, 0, 0], fov: 80 },
  { t: 25.95, p: [0.02, 0.0, 0.9], l: [0, 0, 8], up: [0.9, 0.3, 0], fov: 70 },
  { t: 26.40, p: [0.3, 0.5, 7.0], l: hitPos.toArray(), up: [0.6, 0.8, 0], fov: 50 },
  { t: B(26) - 0.25, p: camAt(-0.02, 1.7).toArray(), l: onE(surf(0.02)).toArray(), up: tng(0).toArray(), fov: 52 },
  { t: B(27.3), p: camAt(0.06, 1.35).toArray(), l: onE(surf(0.09)).toArray(), up: tng(0.06).toArray(), fov: 56 },
  { t: B(28.8), p: camAt(0.24, 0.42).toArray(), l: ahead(0.24, 0.0, 0.26), up: nrm(0.24).clone().lerp(tng(0.24), 0.35).normalize().toArray(), fov: 58, roll: 0.25 },
  { t: B(30.5), p: camAt(0.46, 0.17).toArray(), l: ahead(0.46, 0.02, 0.2), up: nrm(0.46).toArray(), fov: 60, roll: 0.0 },
  { t: B(32.3), p: camAt(0.64, 0.75).toArray(), l: ahead(0.64, 0.0, 0.28), up: nrm(0.64).toArray(), fov: 56, roll: -0.12 },
  { t: B(34.2), p: camAt(0.95, 0.28).toArray(), l: ahead(0.95, 0.0, 0.2), up: nrm(0.95).toArray(), fov: 58, roll: 0.0 },
  { t: B(35), p: camAt(1.05, 0.24).toArray(), l: fwd(1.16).toArray(), up: nrm(1.05).toArray(), fov: 58 },
]);
// ---- 镜头段 C：甩镜回头 → 莲花正对地球如灯塔 ----
// 仰望月亮：月亮在画面上部，地平线在下部
// below：注视方向比月亮低多少度（月亮在画面上方，地平线留在下方）
const lookUp = (al, h, below) => { const C = camAt(al, h), n = surf(al); const m = V3(0, 0, 0.2).sub(C).normalize(); const me = Math.asin(m.dot(n)); const dip = Math.acos(ER / (ER + h)); const el = (me - dip) / 2; const hz = m.clone().addScaledVector(n, -m.dot(n)).normalize(); const L = hz.multiplyScalar(Math.cos(el)).addScaledVector(n, Math.sin(el)); return C.clone().add(L).toArray(); };
const pathC = new Path([
  { t: B(34.6), p: camAt(1.02, 0.235).toArray(), l: fwd(1.12).toArray(), up: nrm(1.02).toArray(), fov: 58 },
  { t: B(35), p: camAt(1.05, 0.24).toArray(), l: fwd(1.16).toArray(), up: nrm(1.05).toArray(), fov: 58 },
  { t: B(35) + 0.45, p: camAt(1.10, 0.27).toArray(), l: lookUp(1.10, 0.27, 0), up: nrm(1.07).toArray(), fov: 66 },
  { t: B(36.6), p: camAt(1.20, 0.40).toArray(), l: lookUp(1.20, 0.40, 0), up: nrm(1.20).toArray(), fov: 68 },
  { t: B(38) - 0.05, p: camAt(1.30, 0.56).toArray(), l: lookUp(1.30, 0.56, 0), up: nrm(1.30).toArray(), fov: 64 },
  { t: B(38), p: camAt(1.31, 0.57).toArray(), l: lookUp(1.31, 0.57, 0), up: nrm(1.31).toArray(), fov: 64 },
]);
// ---- 镜头段 D：砸回月核 → 光圈一步步打开 → 倒飞擦过地球 → 地球在前、曼陀罗在后 ----
const pathD = new Path([
  { t: B(38) - 0.3, p: camAt(1.30, 0.54).toArray(), l: lookUp(1.30, 0.54, 0), up: nrm(1.30).toArray(), fov: 64 },
  { t: B(38), p: camAt(1.31, 0.57).toArray(), l: lookUp(1.31, 0.57, 0), up: nrm(1.31).toArray(), fov: 64 },
  { t: B(38) + 0.18, p: camAt(1.31, 2.2).toArray(), l: [0, 0, 0.2], up: nrm(1.31).toArray(), fov: 40 },
  { t: B(38) + 0.38, p: [0.4, 0.15, 7.0], l: [0, 0, 0], up: [0, 1, 0], fov: 46 },
  { t: B(38) + 0.62, p: [0.05, 0.02, 2.1], l: [0, 0, 0], up: [0, 1, 0], fov: 50 },
  { t: B(39.2), p: [0.0, 0.0, 2.9], l: [0, 0, 0], up: [0, 1, 0], fov: 50, roll: 0.15 },
  { t: B(40.5), p: [0.0, 0.0, 6.5], l: [0, 0, 0], up: [0, 1, 0], fov: 52, roll: 0.35 },
  { t: B(42), p: [0.8, 0.3, 14.5], l: [0, 0, 0], up: [0, 1, 0], fov: 50, roll: 0.5 },
  { t: B(42.8), p: [2.6, 1.0, 16.0], l: [0, 0, 0], up: [0, 1, 0], fov: 46, roll: 0.58 },
  { t: 44.55, p: [4.75, 1.75, 24.6], l: [0, 0, 0], up: [0, 1, 0], fov: 40, roll: 0.63 },
  { t: 45.35, p: [2.4, 0.9, 40], l: [0, 0, 0], up: [0, 1, 0], fov: 24, roll: 0.67 },
  { t: T.end, p: [0.2, 0.08, 118], l: [0, 0, 0], up: [0, 1, 0], fov: 15.5, roll: 0.7 },
]);
const director = new Director([
  { a: 0, b: T.fire + 0.06, src: rig },
  { a: T.fire, b: B(35) + 0.02, src: pathB },
  { a: B(34.85), b: B(38) + 0.02, src: pathC },
  { a: B(37.98), b: T.end + 1, src: pathD },
]);

// 碎块轨迹：从缝里迸出，算好在 2.3–3.8 秒擦过镜头
{
  const R = rng(77);
  DB.meshes.forEach((m, i) => {
    const u = m.userData; const phi = (Math.floor(R() * 12) + 0.5) / 12 * Math.PI * 2 + (R() - 0.5) * 0.05; const th = 0.25 + R() * 1.1;
    u.p0 = V3(Math.sin(th) * Math.cos(phi), Math.sin(th) * Math.sin(phi), Math.cos(th)).multiplyScalar(1.0);
    const tc = 2.2 + (i / DB.meshes.length) * 1.6 + R() * 0.1; const cs = rig.state(tc);
    const camF = V3(0, 0, -1).applyQuaternion(cs.quat), camU = V3(0, 1, 0).applyQuaternion(cs.quat), camR = V3(1, 0, 0).applyQuaternion(cs.quat);
    const dd = (i < 10 ? 0.08 + R() * 0.25 : 0.3 + R() * 1.4) * cs.pos.length() * 0.12;
    const ang = R() * Math.PI * 2;
    const tgt = cs.pos.clone().addScaledVector(camR, Math.cos(ang) * dd).addScaledVector(camU, Math.sin(ang) * dd).addScaledVector(camF, -0.2 * dd);
    u.tc = tc; u.v = tgt.sub(u.p0).divideScalar(tc - T.crack - 0.1);
    u.size = (i < 6 ? 0.03 + R() * 0.04 : 0.01 + R() * 0.03);
  });
}

function fxState(t) {
  BM.mat.uniforms.uTime.value = t;
  // 冲击波
  const c = T.crack;
  const u = t - c - 0.05;
  SH.mesh.visible = u > 0 && u < 3.2;
  if (SH.mesh.visible) { SH.mesh.scale.setScalar(1.02 + u * 2.6 + u * u * 0.4); SH.mat.uniforms.I.value = 2.2 * Math.exp(-u * 0.9); SH.mat.uniforms.camPos.value.copy(camera.position); }
  // 碎块
  DB.meshes.forEach(m => {
    const d = m.userData; const tt = t - c - 0.1;
    m.visible = tt > 0 && t < d.tc + 1.0;
    if (!m.visible) return;
    m.position.copy(d.p0).addScaledVector(d.v, tt);
    m.scale.setScalar(d.size * Math.min(1, tt * 6));
    m.quaternion.setFromAxisAngle(d.spin, tt * d.w);
  });
  DB.U.hotI.value = 4 * Math.exp(-Math.max(0, t - c) * 1.2);
  // 点火光柱
  const ig = T.ignite;
  PL.mesh.visible = t > ig - 0.05 && t < T.fire + 0.12;
  PL.mat.uniforms.I.value = 6 * pulse(t, ig, 1.2, 0.05) + 1.2 * sram(t, ig, ig + 0.4) * (1 - sram(t, T.drop + 0.5, T.drop + 1.5)) ;
  PL.mesh.scale.set(0.085 + 0.05 * pulse(t, ig, 2), 0.085 + 0.05 * pulse(t, ig, 2), 3.0 * easeOut(ramp(t, ig - 0.02, ig + 0.35), 3));
  // 外环：四步打开，每步两圈
  HA.rings.forEach((g, i) => {
    const step = Math.floor(i / 2); const t0 = B(39 + step) - 0.04;
    const o = easeOut(ramp(t, t0, t0 + 0.42), 4);
    g.visible = o > 0.001;
    g.scale.setScalar(0.25 + 0.75 * o);
    g.rotation.z = g.userData.dir * (0.6 * (1 - o) + 0.05 * (t - t0));
    const L = 0.9 + 6 * pulse(t, t0 + 0.38, 2.2) + 1.6 * sram(t, 44.5, 46.5);
    g.userData.lm.color.setRGB(L, 0.66 * L, 0.3 * L);
  });
}

function earthState(t) {
  E.U.uTime.value = t;
  E.U.camPosW.value.copy(camera.position);
  // 太阳方向：开场在地球背后（细亮晨昏弧）；地球段让朝月一面是夜；结尾让朝镜头一面是夜
  const s0 = V3(0, -0.15, -0.99).normalize(), s1 = V3(0.15, 0.1, 1).normalize(), s2 = V3(0.0, 0.18, -1).normalize();
  const k1 = sram(t, 18, 20), k2 = sram(t, B(38), B(38) + 0.5);
  const sd = s0.clone().lerp(s1, k1).lerp(s2, k2).normalize();
  E.U.sunDir.value.copy(sd);
  E.U.sunI.value = 1.0 - 0.75 * k2;
  E.U.baseCity.value = 0.1 + 0.9 * sram(t, B(40), B(43));
  E.U.goldDir.value.set(0, 0, -1);
  E.U.goldI.value = 0.12 * sram(t, B(26), B(28)) + 3.2 * sram(t, B(41), 45.5);
}

// 大卡点的冲击抖动：衰减很快的小幅转动
const SHAKES = [[T.crack, 0.006], [T.ignite, 0.004], [T.drop, 0.005], [T.fire, 0.007], [B(26), 0.003], [B(38) + 0.55, 0.004], [B(39), 0.002], [B(40), 0.002], [B(41), 0.002]];
function shake(t) {
  let x = 0, y = 0;
  for (const [t0, a] of SHAKES) { const u = t - t0; if (u < 0 || u > 0.6) continue; const e = Math.exp(-u * 9) * a; x += Math.sin(u * 71 + t0) * e; y += Math.sin(u * 53 + t0 * 3) * e; }
  return [x, y];
}
function seek(t) {
  director.apply(t, camera);
  { const [sx, sy] = shake(t); camera.rotateX(sx); camera.rotateY(sy); }
  camera.near = t > T.fire + 1.2 ? 0.003 : 0.0004; camera.far = 4000; camera.updateProjectionMatrix();
  moonState(t);
  mechState(t);
  fxState(t);
  earthState(t);
  lamp.intensity = 0.0025 * sram(t, T.drop - 0.5, T.drop + 0.3) * (1 - sram(t, T.fire + 0.6, T.fire + 1.0));
  sun.intensity = lerp(6.5, 1.6, sram(t, 1.7, 3.2)) * (1 - 0.5 * sram(t, T.drop, T.drop + 1));
  post.params.exposure.value = 1.0;
  post.bloomThresh = 1.4; post.params.bloomK.value = 0.45;
  post.params.flash.value = 0.0;
  post.params.fade.value = 1 - sram(t, 45.6, T.end);
  post.render(scene, camera);
}

sky.aimThrough(new THREE.Vector3(0.55, 0.35, -1), new THREE.Vector3(-0.08, -0.06, -1));
window.FILM = { fps: FPS, duration: DUR, seek, T };
window.DBG = { sun, M, earthshine, amb, coreLight, podLight, BM, beams, rig, pathB, pathC, pathD, surf, camAt, lookUp, camera, E, scene, THREE, renderer };
seek(0);
window.READY = true;
