// 镜头机：焦点 F、距离 d（对数插值）、tilt（离 +Z 花轴的夹角）、spin（绕花轴方位）、视场 fov、滚转 roll、注视偏移 look
// 相机 up 指向花轴 +Z 一侧（tilt=0 时也连续）
// 每个通道各自用单调三次插值（不过冲、不来回）；F 用向心 Catmull-Rom 走空间曲线
import * as THREE from 'three';
import { monotone } from './util.js';

export class Rig {
  constructor(keys) { this.set(keys); }
  set(keys) {
    this.keys = keys;
    const ts = keys.map(k => k.t);
    const ch = name => monotone(ts, keys.map(k => k[name]));
    this.fd = monotone(ts, keys.map(k => Math.log(k.d)));
    this.ftilt = ch('tilt'); this.fspin = ch('spin'); this.ffov = ch('fov'); this.froll = ch('roll');
    // 焦点：分段，用“段内进度”的单调插值，再在段内做 Catmull-Rom
    this.ts = ts; this.F = keys.map(k => new THREE.Vector3(...k.F));
    this.L = keys.map(k => new THREE.Vector3(...(k.look || [0, 0, 0])));
    // 段内进度曲线：用累计弧长参数的单调插值，让焦点在关键帧处速度连续
    const u = keys.map((k, i) => i); this.fu = monotone(ts, u);
  }
  _vec(arr, t) {
    const u = this.fu(t), n = arr.length; const i = Math.min(n - 2, Math.max(0, Math.floor(u))); const s = u - i;
    const p0 = arr[Math.max(0, i - 1)], p1 = arr[i], p2 = arr[i + 1], p3 = arr[Math.min(n - 1, i + 2)];
    const out = new THREE.Vector3();
    for (const c of ['x', 'y', 'z']) {
      // 均匀 Catmull-Rom，端点用复制
      const a = p0[c], b = p1[c], cc = p2[c], d = p3[c];
      const s2 = s * s, s3 = s2 * s;
      out[c] = 0.5 * ((2 * b) + (-a + cc) * s + (2 * a - 5 * b + 4 * cc - d) * s2 + (-a + 3 * b - 3 * cc + d) * s3);
    }
    return out;
  }
  eval(t, cam) {
    const F = this._vec(this.F, t), L = this._vec(this.L, t);
    const d = Math.exp(this.fd(t)), ti = this.ftilt(t), sp = this.fspin(t);
    const dir = new THREE.Vector3(Math.sin(ti) * Math.cos(sp), Math.sin(ti) * Math.sin(sp), Math.cos(ti));
    const pos = F.clone().addScaledVector(dir, d);
    cam.position.copy(pos);
    cam.fov = this.ffov(t);
    const up = new THREE.Vector3(-Math.cos(ti) * Math.cos(sp), -Math.cos(ti) * Math.sin(sp), Math.sin(ti));
    cam.up.copy(up);
    cam.lookAt(F.clone().add(L));
    cam.rotateZ(this.froll(t));
    cam.updateProjectionMatrix();
    return { F, d, pos };
  }
}

// ---------- 显式路径：位置 p、注视点 l、上方向 up 各走 Catmull-Rom；fov、roll 单调插值 ----------
export class Path {
  constructor(keys) {
    this.keys = keys; const ts = keys.map(k => k.t);
    this.fu = monotone(ts, keys.map((k, i) => i));
    this.P = keys.map(k => new THREE.Vector3(...k.p)); this.Lk = keys.map(k => new THREE.Vector3(...k.l));
    this.U = keys.map(k => new THREE.Vector3(...(k.up || [0, 1, 0])).normalize());
    this.ffov = monotone(ts, keys.map(k => k.fov)); this.froll = monotone(ts, keys.map(k => (k.roll || 0)));
  }
  _cr(arr, u) {
    const n = arr.length; const i = Math.min(n - 2, Math.max(0, Math.floor(u))); const s = Math.min(1, Math.max(0, u - i));
    const p0 = arr[Math.max(0, i - 1)], p1 = arr[i], p2 = arr[i + 1], p3 = arr[Math.min(n - 1, i + 2)];
    const s2 = s * s, s3 = s2 * s; const o = new THREE.Vector3();
    for (const c of ['x', 'y', 'z']) o[c] = 0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * s + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * s2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * s3);
    return o;
  }
  state(t) {
    const u = this.fu(t);
    const pos = this._cr(this.P, u), look = this._cr(this.Lk, u), up = this._cr(this.U, u).normalize();
    const m = new THREE.Matrix4().lookAt(pos, look, up); const q = new THREE.Quaternion().setFromRotationMatrix(m);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.froll(t)));
    return { pos, quat: q, fov: this.ffov(t) };
  }
}

// Rig 的状态版（不直接写相机）
Rig.prototype.state = function (t) {
  const tmp = new THREE.PerspectiveCamera(); this.eval(t, tmp);
  return { pos: tmp.position.clone(), quat: tmp.quaternion.clone(), fov: tmp.fov };
};

// 导演：多个镜头源按时间交叠融合（位置线性、朝向球面插值），保证一镜到底不断线
export class Director {
  constructor(segs) { this.segs = segs; } // [{a, b, src}]，相邻段在 [下段.a, 上段.b] 内融合
  apply(t, cam) {
    const act = this.segs.filter(s => t >= s.a && t <= s.b);
    let st = act[0].src.state(t);
    if (act.length > 1) {
      const s1 = act[1]; const o0 = act[0];
      const w = (t - s1.a) / Math.max(1e-6, o0.b - s1.a); const k = w * w * (3 - 2 * w);
      const st2 = s1.src.state(t);
      st = { pos: st.pos.clone().lerp(st2.pos, k), quat: st.quat.clone().slerp(st2.quat, k), fov: st.fov + (st2.fov - st.fov) * k };
    }
    cam.position.copy(st.pos); cam.quaternion.copy(st.quat); cam.fov = st.fov; cam.updateProjectionMatrix();
    return st;
  }
}
