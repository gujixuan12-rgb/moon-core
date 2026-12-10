// 曼陀罗机芯：底板（珍珠纹）、五圈套环（齿圈 / 舷窗 / 红宝石轴承 / 镂空 / 表盘）、莲蓬柱、
// 竖井隧道（肋环 + 夹缝齿轮）、核心室（浑天仪 + 月核）
import * as THREE from 'three';
import { anisoMap, perlageNormal } from './tex.js';
import { rng } from './util.js';

const TAU = Math.PI * 2;
export const MECH = { plateZ: -0.24, podR: 0.33, podTop0: 0.80, shaftR: 0.115, coreZ: -0.47 };

// ---------- 材质 ----------
export function makeMaterials() {
  const radial = anisoMap('radial'), circ = anisoMap('circ');
  for (const t of [radial, circ]) { t.repeat.set(0.5, 0.5); t.offset.set(0.5, 0.5); }
  const gold = (o = {}) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(1.0, 0.70, 0.30), metalness: 1, roughness: 0.3, ...o });
  const perl = perlageNormal(384); perl.repeat.set(9, 9);
  const M = {
    goldRadial: gold({ roughness: 0.34, anisotropy: 0.85, anisotropyMap: radial }),
    goldCirc: gold({ roughness: 0.3, anisotropy: 0.85, anisotropyMap: circ }),
    goldPolish: gold({ roughness: 0.14, color: new THREE.Color(1.0, 0.75, 0.38), side: THREE.DoubleSide }),
    goldDark: gold({ roughness: 0.42, color: new THREE.Color(0.85, 0.58, 0.26) }),
    plate: gold({ roughness: 0.36, normalMap: perl, normalScale: new THREE.Vector2(0.55, 0.55), color: new THREE.Color(0.95, 0.68, 0.33) }),
    blued: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.22, 0.42, 1.0), metalness: 1, roughness: 0.3, envMapIntensity: 1.6, emissive: new THREE.Color(0.03, 0.09, 0.30), emissiveIntensity: 1.0, side: THREE.DoubleSide, iridescence: 0.55, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 260, iridescenceThicknessMaximum: 420 }),
    steel: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.86, 0.88, 0.92), metalness: 1, roughness: 0.1, side: THREE.DoubleSide }),
    ruby: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.55, 0.008, 0.03), metalness: 0, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, ior: 1.77, specularIntensity: 1, emissive: new THREE.Color(0.9, 0.02, 0.06), emissiveIntensity: 0.12, sheen: 0, side: THREE.DoubleSide }),
  };
  return M;
}

// 舷窗玻璃：深色玻璃 + 内部暖光（亮度按环控制）
function glassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { glow: { value: 0.0 }, tint: { value: new THREE.Color(1.0, 0.52, 0.16) } },
    vertexShader: `varying vec2 vP; varying vec3 vN; varying vec3 vV;
      void main(){ vP = position.xy; vec4 mv = modelViewMatrix * vec4(position,1.);
        #ifdef USE_INSTANCING
          mv = modelViewMatrix * instanceMatrix * vec4(position,1.);
          vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        #else
          vN = normalize(normalMatrix * normal);
        #endif
        vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float glow; uniform vec3 tint; varying vec2 vP; varying vec3 vN; varying vec3 vV;
      void main(){
        float r = length(vP);                    // 单位圆
        float fres = pow(1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0), 3.0);
        vec3 hot = mix(tint, vec3(1.0,0.85,0.6), smoothstep(1.5, 4.0, glow)*smoothstep(0.8,0.0,r));
        vec3 inside = hot * glow * (0.35 + 0.65*smoothstep(0.95, 0.0, r));
        vec3 c = inside + vec3(0.02,0.025,0.035) + fres*vec3(0.25,0.22,0.18);
        // 一道干净的弧形反光
        float arc = smoothstep(0.035, 0.0, abs(length(vP - vec2(0.22,0.22)) - 0.62)) * smoothstep(0.2, 0.9, vP.y - vP.x*0.2 + 0.3);
        c += vec3(0.6,0.62,0.66) * arc * 0.35;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

// ---------- 形状 ----------
// 环形轮廓：可在外沿/内沿加梯形齿
function ringShape(rIn, rOut, { tOut = 0, hOut = 0.012, tIn = 0, hIn = 0.01, seg = 360, holes = [] } = {}) {
  const sh = new THREE.Shape();
  const edge = (r, nT, h, outward) => {
    const pts = [];
    if (!nT) { for (let i = 0; i < seg; i++) { const a = i / seg * TAU; pts.push(new THREE.Vector2(r * Math.cos(a), r * Math.sin(a))); } return pts; }
    const per = TAU / nT;
    for (let k = 0; k < nT; k++) {
      const a0 = k * per; const rr = r, rt = outward ? r + h : r - h;
      const prof = [[0.0, rr], [0.18, rr], [0.32, rt], [0.68, rt], [0.82, rr]];
      for (const [f, R] of prof) { const a = a0 + f * per; pts.push(new THREE.Vector2(R * Math.cos(a), R * Math.sin(a))); }
    }
    return pts;
  };
  const outer = edge(rOut, tOut, hOut, true);
  sh.setFromPoints(outer);
  const inner = edge(rIn, tIn, hIn, false).reverse();
  sh.holes.push(new THREE.Path(inner));
  for (const h of holes) {
    for (let k = 0; k < h.n; k++) {
      const a = (k + (h.off || 0)) / h.n * TAU, cx = h.r * Math.cos(a), cy = h.r * Math.sin(a);
      const p = new THREE.Path();
      if (h.arch) { // 拱形窗：两条同心弧 + 圆角
        const w = h.w / 2 / h.r, r0 = h.r - h.h / 2, r1 = h.r + h.h / 2; const pts = [];
        for (let i = 0; i <= 16; i++) { const t = a - w + 2 * w * i / 16; pts.push(new THREE.Vector2(r1 * Math.cos(t), r1 * Math.sin(t))); }
        for (let i = 0; i <= 16; i++) { const t = a + w - 2 * w * i / 16; pts.push(new THREE.Vector2(r0 * Math.cos(t), r0 * Math.sin(t))); }
        p.setFromPoints(pts.reverse());
      } else { const pts = []; for (let i = 0; i < 40; i++) { const t = -i / 40 * TAU; pts.push(new THREE.Vector2(cx + h.size * Math.cos(t), cy + h.size * Math.sin(t))); } p.setFromPoints(pts); }
      sh.holes.push(p);
    }
  }
  return sh;
}
function extrude(shape, depth, bev) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, -depth - bev); // 顶面在 z=0
  g.computeVertexNormals();
  return g;
}
function lathe(profile, seg = 48) { return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), seg).rotateX(Math.PI / 2); }

// 实例化工具：沿圆周放 n 个
function ringInstances(geo, mat, n, r, z, { off = 0, scale = 1, rotZ = 0 } = {}) {
  const im = new THREE.InstancedMesh(geo, mat, n); const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(scale, scale, scale);
  for (let k = 0; k < n; k++) { const a = (k + off) / n * TAU; q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a + rotZ); m.compose(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), z), q, s); im.setMatrixAt(k, m); }
  im.castShadow = true; im.receiveShadow = true; return im;
}

// ---------- 部件几何（单位尺寸，实例时缩放）----------
function partGeos() {
  // 舷窗框：厚实的圆角框（单位半径 1）
  const bezel = lathe([[0.78, 0.0], [0.80, 0.16], [0.86, 0.24], [1.0, 0.26], [1.12, 0.22], [1.2, 0.12], [1.22, 0.0]], 48);
  const glass = new THREE.CircleGeometry(0.8, 40); glass.translate(0, 0, 0.06);
  const bolt = lathe([[0, 0.12], [0.07, 0.11], [0.1, 0.06], [0.1, 0]], 12);
  // 宝石轴承：金托 + 红宝石环 + 钢轴
  const chaton = lathe([[0.55, 0], [0.62, 0.1], [0.66, 0.2], [0.62, 0.26], [0.5, 0.24], [0.46, 0.2]], 40);
  const jewel = lathe([[0.16, 0.18], [0.24, 0.27], [0.36, 0.32], [0.46, 0.27], [0.5, 0.2], [0.46, 0.16]], 40);
  const pivot = lathe([[0, 0.36], [0.06, 0.35], [0.11, 0.3], [0.13, 0.18]], 20);
  // 烤蓝螺丝：带一字槽的圆顶
  const slot = 0.16; const s1 = new THREE.Shape(), s2 = new THREE.Shape();
  const half = (sh, sgn) => { const pts = []; for (let i = 0; i <= 24; i++) { const a = -Math.PI / 2 + i / 24 * Math.PI; const x = Math.cos(a), y = Math.sin(a); pts.push(new THREE.Vector2(sgn * Math.max(slot / 2, x), y)); } if (sgn < 0) pts.reverse(); sh.setFromPoints(sgn > 0 ? pts : pts.map(p => new THREE.Vector2(-Math.abs(p.x) , p.y))); };
  { const pts = []; for (let i = 0; i <= 24; i++) { const a = -Math.PI / 2 + i / 24 * Math.PI; pts.push(new THREE.Vector2(Math.max(slot / 2, Math.cos(a)), Math.sin(a))); } s1.setFromPoints(pts); }
  { const pts = []; for (let i = 0; i <= 24; i++) { const a = Math.PI / 2 + i / 24 * Math.PI; pts.push(new THREE.Vector2(Math.min(-slot / 2, Math.cos(a)), Math.sin(a))); } s2.setFromPoints(pts); }
  const screw = new THREE.ExtrudeGeometry([s1, s2], { depth: 0.18, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelOffset: -0.1, bevelSegments: 3, curveSegments: 6 });
  screw.computeVertexNormals();
  const tick = new THREE.BoxGeometry(1, 0.18, 0.06);
  return { bezel, glass, bolt, chaton, jewel, pivot, screw, tick };
}

// 齿轮：带辐条孔
function gearGeo(r, nT, depth, { spokes = 5, hub = 0.25, bev = 0.002 } = {}) {
  const h = Math.min(0.012, r * 0.09);
  const sh = ringShape(r * 0.16, r - h * 0.5, { tOut: nT, hOut: h, seg: 120 });
  for (let k = 0; k < spokes; k++) {
    const a0 = k / spokes * TAU, a1 = (k + 1) / spokes * TAU; const pts = []; const r0 = r * (hub + 0.08), r1 = r * 0.74, w = 0.22 / spokes * TAU * 0.5;
    for (let i = 0; i <= 12; i++) { const t = a0 + w + (a1 - a0 - 2 * w) * i / 12; pts.push(new THREE.Vector2(r1 * Math.cos(t), r1 * Math.sin(t))); }
    for (let i = 0; i <= 12; i++) { const t = a1 - w * 1.4 - (a1 - a0 - 2.8 * w) * i / 12; pts.push(new THREE.Vector2(r0 * Math.cos(t), r0 * Math.sin(t))); }
    sh.holes.push(new THREE.Path(pts.reverse()));
  }
  return extrude(sh, depth, bev);
}

// ---------- 组装 ----------
export function buildMech(scene) {
  const M = makeMaterials(); const P = partGeos();
  const root = new THREE.Group();
  const glassMats = []; const tracks = [];
  const ringsSpec = [
    { name: 'bezel', rIn: 0.845, rOut: 0.932, z: -0.155, d: 0.022, tOut: 180, hOut: 0.008, mat: M.goldRadial },
    { name: 'ports', rIn: 0.722, rOut: 0.826, z: -0.103, d: 0.026, holes: [{ r: 0.774, n: 20, size: 0.030 }], mat: M.goldCirc },
    { name: 'jewels', rIn: 0.602, rOut: 0.702, z: -0.050, d: 0.024, tIn: 120, hIn: 0.008, mat: M.goldRadial },
    { name: 'spoked', rIn: 0.492, rOut: 0.582, z: 0.004, d: 0.024, tOut: 96, hOut: 0.009, holes: [{ r: 0.537, n: 12, arch: true, w: 0.11, h: 0.05 }], mat: M.goldCirc },
    { name: 'dial', rIn: 0.392, rOut: 0.472, z: 0.056, d: 0.022, holes: [{ r: 0.432, n: 12, size: 0.018, off: 0.5 }], mat: M.goldRadial },
  ];
  const rings = [];
  for (const [ri, s] of ringsSpec.entries()) {
    const g = new THREE.Group(); g.position.z = s.z;
    const geo = extrude(ringShape(s.rIn, s.rOut, { tOut: s.tOut, hOut: s.hOut, tIn: s.tIn, hIn: s.hIn, holes: s.holes || [] }), s.d, 0.0025);
    const mesh = new THREE.Mesh(geo, [s.mat, M.goldPolish]); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
    // 发光细槽：两条
    const trM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.62, 0.25) });
    for (const f of [0.18, 0.82]) {
      const rr = s.rIn + (s.rOut - s.rIn) * f; const tr = new THREE.Mesh(new THREE.RingGeometry(rr - 0.0016, rr + 0.0016, 256), trM); tr.position.z = 0.0004; g.add(tr);
    }
    tracks.push(trM);
    const glassM = glassMaterial(); glassMats.push(glassM);
    if (s.name === 'bezel') {
      g.add(ringInstances(P.screw, M.blued, 18, 0.889, 0.0, { scale: 0.014 }));
      const tk = ringInstances(P.tick, new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.7, 0.35) }), 120, 0.866, 0.0003, { scale: 0.012 }); tk.castShadow = false; g.add(tk); tracks.push(tk.material);
    }
    if (s.name === 'ports') {
      const r = 0.774, n = 20, sc = 0.030;
      g.add(ringInstances(P.bezel, M.goldPolish, n, r, 0, { scale: sc }));
      const gl = ringInstances(P.glass, glassM, n, r, -0.01, { scale: sc }); gl.castShadow = false; g.add(gl);
      // 每个舷窗 8 颗螺栓
      const nb = n * 8, im = new THREE.InstancedMesh(P.bolt, M.steel, nb); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
      for (let k = 0; k < n; k++) for (let j = 0; j < 8; j++) { const a = k / n * TAU, b = j / 8 * TAU; const c = new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), 0); const p = c.clone().add(new THREE.Vector3(Math.cos(b), Math.sin(b), 0).multiplyScalar(sc * 1.08)); p.z = sc * 0.24; m4.compose(p, q, new THREE.Vector3(1, 1, 1).multiplyScalar(sc * 0.55)); im.setMatrixAt(k * 8 + j, m4); }
      g.add(im);
    }
    if (s.name === 'jewels') {
      const r = 0.652, n = 24, sc = 0.03;
      g.add(ringInstances(P.chaton, M.goldPolish, n, r, 0, { scale: sc }), ringInstances(P.jewel, M.ruby, n, r, 0, { scale: sc }), ringInstances(P.pivot, M.steel, n, r, 0, { scale: sc }));
      g.add(ringInstances(P.screw, M.blued, 12, 0.623, 0, { scale: 0.011, off: 0.5 }));
    }
    if (s.name === 'spoked') {
      g.add(ringInstances(P.screw, M.blued, 12, 0.537, 0, { scale: 0.012, off: 0.5 }));
    }
    if (s.name === 'dial') {
      const r = 0.432, n = 12, sc = 0.018;
      g.add(ringInstances(P.bezel, M.goldPolish, n, r, 0, { scale: sc, off: 0.5 }));
      const gl = ringInstances(P.glass, glassM, n, r, -0.008, { scale: sc, off: 0.5 }); gl.castShadow = false; g.add(gl);
      g.add(ringInstances(P.chaton, M.goldPolish, 12, 0.432, 0, { scale: 0.02 }), ringInstances(P.jewel, M.ruby, 12, 0.432, 0, { scale: 0.02 }), ringInstances(P.pivot, M.steel, 12, 0.432, 0, { scale: 0.02 }));
    }
    root.add(g); rings.push(g);
  }
  // 底板
  const plate = new THREE.Mesh(extrude(ringShape(0.13, 0.925, { seg: 360 }), 0.03, 0.003), [M.plate, M.goldPolish]);
  plate.position.z = MECH.plateZ; plate.receiveShadow = true; root.add(plate);
  // 底板上的齿轮组（从缝隙和镂空窗里看得到）
  const gears = [];
  const R = rng(42);
  const gearSpots = [];
  for (let k = 0; k < 12; k++) gearSpots.push({ r: 0.537, a: k / 12 * TAU, gr: 0.045, z: MECH.plateZ + 0.012, n: 22 });
  for (let k = 0; k < 18; k++) gearSpots.push({ r: 0.712, a: (k + 0.5) / 18 * TAU, gr: 0.03, z: MECH.plateZ + 0.01, n: 16 });
  for (let k = 0; k < 24; k++) gearSpots.push({ r: 0.836, a: (k + 0.3) / 24 * TAU, gr: 0.022, z: MECH.plateZ + 0.008, n: 12 });
  for (let k = 0; k < 16; k++) gearSpots.push({ r: 0.43, a: (k + 0.5) / 16 * TAU, gr: 0.05, z: MECH.plateZ + 0.012, n: 24 });
  const gcache = {};
  for (const [i, s] of gearSpots.entries()) {
    const key = s.gr + '_' + s.n; gcache[key] ||= gearGeo(s.gr, s.n, 0.008, { spokes: 5 });
    const m = new THREE.Mesh(gcache[key], i % 3 === 0 ? M.goldPolish : M.goldCirc); m.position.set(s.r * Math.cos(s.a), s.r * Math.sin(s.a), s.z); m.castShadow = m.receiveShadow = true;
    m.userData = { dir: i % 2 ? 1 : -1, sp: 0.6 / s.gr };
    root.add(m); gears.push(m);
  }
  // 莲蓬柱：顶部接星形顶盖
  const pod = new THREE.Group(); root.add(pod);
  const podR = MECH.podR;
  const colG = new THREE.CylinderGeometry(podR, podR * 1.02, 1.0, 96, 1, true).rotateX(Math.PI / 2); // 沿 z
  const fluteN = perlageNormal(256);
  const col = new THREE.Mesh(new THREE.LatheGeometry([[podR - 0.016, 0.2], [podR - 0.016, 0.49], [podR + 0.004, 0.50], [podR + 0.004, 0.60], [podR - 0.012, 0.61], [podR - 0.012, 0.69], [podR, 0.70], [podR, 0.808], [podR, 0.89], [podR - 0.012, 0.905], [MECH.shaftR + 0.01, 0.905]].map(([x, y]) => new THREE.Vector2(x, y)), 128).rotateX(Math.PI / 2), M.goldCirc);
  col.castShadow = col.receiveShadow = true; pod.add(col);
  // 柱身一圈舷窗 + 一圈宝石
  const podPorts = new THREE.Group(); pod.add(podPorts);
  { const n = 16, sc = 0.026, r = podR + 0.004;
    const pb = new THREE.InstancedMesh(P.bezel, M.goldPolish, n), pg = new THREE.InstancedMesh(P.glass, glassMaterial(), n); glassMats.push(pg.material);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let k = 0; k < n; k++) { const a = k / n * TAU; q.setFromEuler(new THREE.Euler(0, Math.PI / 2, a, 'ZYX')); m4.compose(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), 0.55), q, new THREE.Vector3(sc, sc, sc)); pb.setMatrixAt(k, m4); m4.compose(new THREE.Vector3((r - 0.01) * Math.cos(a), (r - 0.01) * Math.sin(a), 0.55), q, new THREE.Vector3(sc, sc, sc)); pg.setMatrixAt(k, m4); }
    pb.castShadow = true; podPorts.add(pb, pg);
    const n2 = 32, jr = podR - 0.008; const cj = new THREE.InstancedMesh(P.jewel, M.ruby, n2), cc = new THREE.InstancedMesh(P.chaton, M.goldPolish, n2);
    for (let k = 0; k < n2; k++) { const a = (k + 0.5) / n2 * TAU; q.setFromEuler(new THREE.Euler(0, Math.PI / 2, a, 'ZYX')); m4.compose(new THREE.Vector3(jr * Math.cos(a), jr * Math.sin(a), 0.655), q, new THREE.Vector3(0.016, 0.016, 0.016)); cj.setMatrixAt(k, m4); cc.setMatrixAt(k, m4); }
    podPorts.add(cj, cc);
  }
  // 莲蓬顶上的两圈小环（曼陀罗一直延续到中心）
  const podRings = [];
  { const A = new THREE.Group(); A.position.z = 0.93;
    const ga = extrude(ringShape(0.128, 0.205, { tIn: 48, hIn: 0.008, tOut: 0, seg: 240, holes: [{ r: 0.172, n: 10, size: 0.014, off: 0.5 }] }), 0.02, 0.002);
    const ma = new THREE.Mesh(ga, [M.goldRadial, M.goldPolish]); ma.castShadow = ma.receiveShadow = true; A.add(ma);
    A.add(ringInstances(P.bezel, M.goldPolish, 10, 0.172, 0, { scale: 0.014, off: 0.5 }));
    const gl = ringInstances(P.glass, glassMaterial(), 10, 0.172, -0.006, { scale: 0.014, off: 0.5 }); gl.castShadow = false; A.add(gl); glassMats.push(gl.material);
    A.add(ringInstances(P.screw, M.blued, 10, 0.172, 0, { scale: 0.0045 }));
    const B = new THREE.Group(); B.position.z = 0.918;
    const gb = extrude(ringShape(0.214, 0.318, { tOut: 72, hOut: 0.007, seg: 240 }), 0.018, 0.002);
    const mb = new THREE.Mesh(gb, [M.goldCirc, M.goldPolish]); mb.castShadow = mb.receiveShadow = true; B.add(mb);
    B.add(ringInstances(P.chaton, M.goldPolish, 16, 0.266, 0, { scale: 0.016 }), ringInstances(P.jewel, M.ruby, 16, 0.266, 0, { scale: 0.016 }), ringInstances(P.pivot, M.steel, 16, 0.266, 0, { scale: 0.016 }));
    const trM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.62, 0.25) }); const tr = new THREE.Mesh(new THREE.RingGeometry(0.2385, 0.2415, 200), trM); tr.position.z = 0.0004; B.add(tr); tracks.push(trM);
    pod.add(A, B); podRings.push(A, B);
  }
  // 竖井（柱内到核心室）：内壁 + 肋环
  const shaft = new THREE.Group(); root.add(shaft);
  const sR = MECH.shaftR;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(sR + 0.03, sR + 0.03, 1.2, 64, 1, true).rotateX(Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.13, 0.15, 0.19), metalness: 1, roughness: 0.42, side: THREE.BackSide }));
  wall.scale.z = (0.30 - (MECH.coreZ + 0.2)) / 1.2; wall.position.z = (0.30 + MECH.coreZ + 0.2) / 2; shaft.add(wall);
  const ribs = [];
  const ribGeo = extrude(ringShape(sR, sR + 0.03, { tIn: 36, hIn: 0.012, seg: 180 }), 0.012, 0.0015);
  const ribGeo2 = extrude(ringShape(sR + 0.004, sR + 0.03, { holes: [{ r: sR + 0.017, n: 12, size: 0.006 }], seg: 180 }), 0.008, 0.0012);
  for (let k = 0; k < 22; k++) {
    const z = 0.29 - k * 0.042; if (z < MECH.coreZ + 0.215) break;
    const m = new THREE.Mesh(k % 2 ? ribGeo : ribGeo2, [k % 2 ? M.goldRadial : M.goldCirc, M.goldPolish]); m.position.z = z; m.castShadow = m.receiveShadow = true; m.userData.dir = k % 2 ? 1 : -1;
    shaft.add(m); ribs.push(m);
  }
  // 夹缝齿轮：两只大齿轮（轴沿 x），在竖井中心咬合
  const squeeze = [];
  { const gr = 0.14, n = 28, dep = 0.12; const gg = gearGeo(gr, n, dep, { spokes: 6 });
    for (const sgn of [1, -1]) { const g = new THREE.Group(); g.position.set(0, sgn * (gr + 0.012), -0.10); g.rotation.y = Math.PI / 2; const m = new THREE.Mesh(gg, [M.goldCirc, M.goldPolish]); m.position.z = dep / 2; m.castShadow = m.receiveShadow = true; g.add(m); g.userData = { sgn, n, gr }; shaft.add(g); squeeze.push(g); }
  }
  // 核心室：浑天仪 + 月核
  const core = new THREE.Group(); core.position.z = MECH.coreZ; root.add(core);
  const chamber = new THREE.Mesh(new THREE.SphereGeometry(0.22, 96, 48), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.12, 0.14, 0.18), metalness: 1, roughness: 0.4, side: THREE.BackSide }));
  core.add(chamber);
  // 核心室内壁：一圈圈纬线肋环 + 舷窗带
  for (let k = -3; k <= 3; k++) {
    const lat = k * 0.36; const rr = 0.215 * Math.cos(lat), zz = 0.215 * Math.sin(lat);
    if (rr < 0.06) continue;
    const gR = extrude(ringShape(rr - 0.012, rr, { seg: 200, tIn: k % 2 ? 0 : 60, hIn: 0.004 }), 0.006, 0.001);
    const m = new THREE.Mesh(gR, [k % 2 ? M.goldCirc : M.goldRadial, M.goldPolish]); m.position.z = zz + 0.003; m.receiveShadow = true; core.add(m);
  }
  { const n = 14, sc = 0.016; const pb = new THREE.InstancedMesh(P.bezel, M.goldPolish, n), pg = new THREE.InstancedMesh(P.glass, glassMaterial(), n); glassMats.push(pg.material);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let k = 0; k < n; k++) { const a = k / n * TAU; q.setFromEuler(new THREE.Euler(0, -Math.PI / 2, a, 'ZYX')); const r = 0.212; m4.compose(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), 0.0), q, new THREE.Vector3(sc, sc, sc)); pb.setMatrixAt(k, m4); pg.setMatrixAt(k, m4); }
    core.add(pb, pg); }
  const armi = [];
  const armSpec = [[0.168, 0.011], [0.15, 0.010], [0.132, 0.009], [0.114, 0.008], [0.096, 0.007]];
  for (const [i, [r, w]] of armSpec.entries()) {
    const g = new THREE.Group();
    const geo = extrude(ringShape(r - w, r, { seg: 200, tOut: i % 2 ? 0 : 72, hOut: 0.004 }), w * 0.9, 0.0012); geo.translate(0, 0, w * 0.45);
    const m = new THREE.Mesh(geo, [i % 2 ? M.goldRadial : M.goldCirc, M.goldPolish]); m.castShadow = m.receiveShadow = true; g.add(m);
    // 环上的宝石刻度
    g.add(ringInstances(P.jewel, M.ruby, 12, r - w * 0.5, w * 0.5, { scale: w * 0.9 }));
    core.add(g); armi.push(g);
  }
  const coreMat = new THREE.ShaderMaterial({
    uniforms: { I: { value: 0.3 }, uTime: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = -mv.xyz; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform float I, uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ float mu = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        vec3 n = normalize(vP);
        float bands = 0.75 + 0.25*smoothstep(0.2, 0.8, sin(asin(n.z)*26.0 + uTime*2.0)*0.5+0.5);
        float seams = smoothstep(0.96, 1.0, abs(sin(atan(n.y, n.x)*6.0)));
        vec3 c = mix(vec3(1.0,0.42,0.10), vec3(1.0,0.93,0.80), pow(mu, 2.2)) * I * (bands + seams*0.8) * (0.55 + 0.45*pow(mu, 0.6));
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const coreBall = new THREE.Mesh(new THREE.SphereGeometry(0.024, 64, 32), coreMat); core.add(coreBall);
  return { root, M, rings, podRings, plate, gears, pod, shaft, ribs, squeeze, core, armi, coreMat, glassMats, tracks };
}
