// 特效：金色光束（屏幕最小宽度保证细而不糊）、冲击波球壳、碎块、点火光柱、巨型光圈（曼陀罗外环）
import * as THREE from 'three';
import { rng } from './util.js';

// ---------- 光束 ----------
// beams: [{a:Vector3, b:Vector3, t0, dur, w, I, decay, hold}]
export function buildBeams(list, { maxPx = 1.4 } = {}) {
  const n = list.length; const pos = new Float32Array(n * 4 * 3), A = new Float32Array(n * 4 * 3), Bb = new Float32Array(n * 4 * 3), Pm = new Float32Array(n * 4 * 4), Q = new Float32Array(n * 4 * 2);
  const idx = [];
  list.forEach((L, i) => {
    for (let k = 0; k < 4; k++) {
      const j = i * 4 + k;
      A.set([L.a.x, L.a.y, L.a.z], j * 3); Bb.set([L.b.x, L.b.y, L.b.z], j * 3);
      Pm.set([L.t0, L.dur, L.w, L.I], j * 4);
      Q.set([k < 2 ? 0 : 1, k % 2 ? 1 : -1], j * 2);
    }
    const o = i * 4; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  });
  const extra = new Float32Array(n * 4 * 2); list.forEach((L, i) => { for (let k = 0; k < 4; k++) extra.set([L.decay ?? 0.8, L.hold ?? 0.2], (i * 4 + k) * 2); });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aA', new THREE.BufferAttribute(A, 3)); g.setAttribute('aB', new THREE.BufferAttribute(Bb, 3));
  g.setAttribute('aP', new THREE.BufferAttribute(Pm, 4)); g.setAttribute('aQ', new THREE.BufferAttribute(Q, 2)); g.setAttribute('aE', new THREE.BufferAttribute(extra, 2));
  g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, pxK: { value: 0.001 }, gain: { value: 1 }, minPx: { value: maxPx }, dbg: { value: 0 }, uNear: { value: 0.001 } },
    vertexShader: `attribute vec3 aA, aB; attribute vec4 aP; attribute vec2 aQ, aE; uniform float uTime, pxK, minPx, dbg, uNear;
      varying float vX; varying float vI; varying float vHead; varying float vAlong;
      void main(){
        float t0 = aP.x, dur = aP.y, w = aP.z, I = aP.w;
        float h = clamp((uTime - t0)/dur, 0.0, 1.0);
        float age = uTime - t0 - dur;
        float tail = clamp((uTime - t0 - dur - aE.y)/(dur*0.6), 0.0, 1.0) * step(9.0, aE.x); // decay>=9 时尾巴跟着走（一闪而过）
        vec3 P0 = mix(aA, aB, tail), P1 = mix(aA, aB, h);
        // 先在视空间把线段裁到镜头前方，再按该处深度定宽度（避免端点在镜头后面时拉成大板子）
        vec3 A = (modelViewMatrix * vec4(P0, 1.0)).xyz, Bv = (modelViewMatrix * vec4(P1, 1.0)).xyz;
        float eps = uNear * 6.0;
        if (A.z > -eps && Bv.z > -eps) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vX = 0.0; vI = 0.0; vHead = 0.0; vAlong = 0.0; return; }
        if (A.z > -eps) A = mix(A, Bv, (A.z + eps) / (A.z - Bv.z));
        if (Bv.z > -eps) Bv = mix(Bv, A, (Bv.z + eps) / (Bv.z - A.z));
        vec4 mv = vec4(mix(A, Bv, aQ.x), 1.0);
        vec3 dir = normalize(Bv - A + 1e-7);
        vec3 sv = cross(dir, vec3(0.0, 0.0, 1.0));
        if (dot(sv, sv) < 1e-8) sv = cross(dir, vec3(0.0, 1.0, 0.0));
        vec3 side = normalize(sv);
        float px = max(-mv.z, 1e-5) * pxK;           // 该深度一个像素的世界长度
        float ww = clamp(w, px*minPx, px*5.0);
        float thin = w / max(ww, 1e-9); thin = min(thin, 1.0);
        // 正对镜头的光束在屏幕上只剩一个点，会变成虚光斑：按屏幕长度淡出
        vec4 cA = projectionMatrix * vec4(A, 1.0), cB = projectionMatrix * vec4(Bv, 1.0);
        float sl = length(cA.xy / cA.w - cB.xy / cB.w);
        thin *= smoothstep(0.03, 0.15, sl);
        mv.xyz += side * aQ.y * ww * 3.0;
        gl_Position = projectionMatrix * mv;
        if (dbg > 0.5) gl_Position = vec4(aQ.x*0.5 - 0.25 + aA.x*0.0, aQ.y*0.02 + aB.z*0.01 - 0.2, 0.5, 1.0);
        vX = aQ.y * 3.0; vAlong = aQ.x; vHead = h;
        float fade = age < aE.y ? 1.0 : exp(-(age - aE.y) * min(aE.x, 8.0));
        vI = I * thin * (uTime >= t0 ? 1.0 : 0.0) * fade;
      }`,
    fragmentShader: `uniform float gain, dbg; varying float vX; varying float vI; varying float vHead; varying float vAlong;
      void main(){
        float core = exp(-vX*vX*2.2);
        float halo = exp(-vX*vX*0.35)*0.25;
        float head = 1.0 + 2.0*smoothstep(0.85, 1.0, vAlong)*(1.0 - step(1.0, vHead));
        vec3 c = mix(vec3(1.0,0.62,0.24), vec3(1.0,0.93,0.80), core) * (core*1.6 + halo) * vI * head * gain;
        gl_FragColor = vec4(c, 1.0);
        if (dbg > 0.5) gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0) + vec4(isnan(vI) ? 0.0 : 0.0, vI > 0.0 ? 1.0 : 0.0, 0.0, 0.0);
      }`,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 5;
  mesh.onBeforeRender = (r, s, cam) => { const rt = r.getRenderTarget(); mat.uniforms.uNear.value = cam.near; mat.uniforms.pxK.value = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) / (rt ? rt.height : 1080); };
  return { mesh, mat };
}

// ---------- 冲击波：极薄的球壳，只在掠射处亮成一道细圈 ----------
export function buildShock() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { I: { value: 0 }, camPos: { value: new THREE.Vector3() } },
    vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float I; uniform vec3 camPos; varying vec3 vN; varying vec3 vW;
      void main(){ vec3 V = normalize(camPos - vW); float mu = abs(dot(normalize(vN), V));
        float rim = exp(-mu*mu*260.0) + 0.3*exp(-mu*mu*40.0);
        gl_FragColor = vec4(vec3(1.0,0.80,0.52)*rim*I, 1.0); }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 96), mat); m.frustumCulled = false; m.renderOrder = 4;
  return { mesh: m, mat };
}

// ---------- 碎块：扁平的岩壳碎片，平面着色，内侧断面带一点熔金 ----------
export function buildDebris(rockMat, n = 46, seed = 7) {
  const R = rng(seed); const geos = [];
  for (let k = 0; k < 7; k++) {
    let g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    const sc = new THREE.Vector3(0.7 + R() * 0.7, 0.5 + R() * 0.5, 0.16 + R() * 0.14);
    const planes = []; for (let j = 0; j < 6; j++) { const nn = new THREE.Vector3(R() * 2 - 1, R() * 2 - 1, (R() * 2 - 1) * 0.3).normalize(); planes.push([nn, 0.35 + R() * 0.3]); }
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i).multiply(sc);
      for (const [nn, d] of planes) { const s = v.dot(nn); if (s > d) v.addScaledVector(nn, d - s); }
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals();
    // 每个面：朝 -z 的面是内侧断面（熔金），侧面是冷断面
    const nA = g.attributes.normal, hot = new Float32Array(nA.count);
    for (let i = 0; i < nA.count; i += 3) { const nz = nA.getZ(i); const h = nz < -0.6 ? 1 : 0; hot[i] = hot[i + 1] = hot[i + 2] = h; }
    g.setAttribute('hot', new THREE.BufferAttribute(hot, 1));
    geos.push(g);
  }
  const U = { hotI: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.17, 0.17, 0.18), roughness: 0.82, flatShading: true });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float hot; varying float vHot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHot = hot;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHot; uniform float hotI;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vHot * vec3(1.0,0.56,0.18) * hotI; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05,0.055,0.065), (1.0-vHot)*0.0);');
  };
  const meshes = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geos[i % geos.length], mat); m.castShadow = false; m.receiveShadow = false;
    m.userData = { seed: R(), s2: R(), s3: R(), spin: new THREE.Vector3(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1).normalize(), w: 1 + R() * 3 };
    meshes.push(m);
  }
  return { meshes, mat, U };
}

// ---------- 点火光柱：从莲蓬口冲出的柔边光柱（无烟，只是光）----------
export function buildPillar() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { I: { value: 0 }, len: { value: 1 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = -mv.xyz; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform float I; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ float mu = abs(dot(normalize(vN), normalize(vV)));
        float body = smoothstep(0.35, 0.75, mu); float along = smoothstep(0.0, 0.08, vUv.y) * pow(1.0 - vUv.y, 1.6);
        gl_FragColor = vec4(mix(vec3(1.0,0.6,0.22), vec3(1.0,0.92,0.78), body) * body * along * I, 1.0); }`,
  });
  const g = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true); g.translate(0, 0.5, 0); g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 4;
  return { mesh: m, mat };
}

// ---------- 巨型光圈：一圈圈机械外环，展开后比地球还大 ----------
export function buildHalo(Mats) {
  const TAU = Math.PI * 2;
  const rings = [];
  const radii = [1.35, 1.8, 2.4, 3.2, 4.3, 5.8, 7.0, 8.6, 10.6, 13.0];
  radii.forEach((r, i) => {
    const w = r * (0.055 + 0.01 * (i % 2)), segs = 12 + i * 6, gap = 0.012 + 0.004 * (i % 3);
    const sh = []; // 分段弧，带倒角
    const g = new THREE.Group();
    const shapes = [];
    for (let k = 0; k < segs; k++) {
      const a0 = k / segs * TAU + gap, a1 = (k + 1) / segs * TAU - gap; const s = new THREE.Shape(); const pts = [];
      const N = Math.max(6, Math.ceil(48 / segs * 6));
      for (let j = 0; j <= N; j++) { const a = a0 + (a1 - a0) * j / N; pts.push(new THREE.Vector2((r + w / 2) * Math.cos(a), (r + w / 2) * Math.sin(a))); }
      // 内沿做成齿
      for (let j = N; j >= 0; j--) { const a = a0 + (a1 - a0) * j / N; const rr = r - w / 2 - ((j % 2) ? w * 0.18 : 0); pts.push(new THREE.Vector2(rr * Math.cos(a), rr * Math.sin(a))); }
      s.setFromPoints(pts); shapes.push(s);
    }
    if (i % 2 === 0) { // 偶数圈：整圈带齿的环 + 镂空孔
      const sh2 = new THREE.Shape(); const pts = []; const nT = 60 + i * 24;
      for (let k = 0; k < nT; k++) for (const [f, R0] of [[0, r + w / 2], [0.2, r + w / 2], [0.32, r + w / 2 + w * 0.22], [0.68, r + w / 2 + w * 0.22], [0.8, r + w / 2]]) { const a = (k + f) / nT * TAU; pts.push(new THREE.Vector2(R0 * Math.cos(a), R0 * Math.sin(a))); }
      sh2.setFromPoints(pts); const hole = []; for (let k = 0; k < 256; k++) { const a = -k / 256 * TAU; hole.push(new THREE.Vector2((r - w / 2) * Math.cos(a), (r - w / 2) * Math.sin(a))); } sh2.holes.push(new THREE.Path(hole));
      shapes.length = 0; shapes.push(sh2);
    }
    const geo = new THREE.ExtrudeGeometry(shapes, { depth: w * 0.25, bevelEnabled: true, bevelThickness: w * 0.06, bevelSize: w * 0.06, bevelOffset: -w * 0.06, bevelSegments: 2, curveSegments: 4 });
    geo.translate(0, 0, -w * 0.3); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, [Mats.goldRadial, Mats.goldPolish]); g.add(mesh);
    const lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.65, 0.3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const line = new THREE.Mesh(new THREE.RingGeometry(r - w * 0.04, r + w * 0.04, 512), lm); line.position.z = 0.002 * r; g.add(line);
    g.userData = { r, lm, dir: i % 2 ? 1 : -1 };
    rings.push(g);
  });
  // 外环之间的辐条（曼陀罗的放射骨架）
  const spokes = new THREE.Group();
  const sm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.62, 0.26), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  return { rings, spokes, sm };
}
