// 月球：烘焙月表（立方体贴图：高度/反照率），12 片岩石花瓣（锯齿断面、亮倒角、金色内面），12 片金色内瓣，底座岩碗
import * as THREE from 'three';
import { NOISE } from './sky.js';
import { rng } from './util.js';

export const MOON = { T: 0.048, thetaH: THREE.MathUtils.degToRad(100), NP: 12, innerR: 0.946, innerT: 0.02, thetaH2: THREE.MathUtils.degToRad(97) };

// ---------- 月表烘焙 ----------
export function bakeMoon(renderer, size = 1024) {
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: NOISE + /* glsl */`
      varying vec3 vD;
      // 一层陨坑：返回 (高度, 反照率增量, 射纹)
      vec3 craters(vec3 d, float freq, float prob, float depth, float seed, float rays){
        vec3 p = d*freq; vec3 c0 = floor(p); vec3 acc = vec3(0);
        for(int k=-1;k<=1;k++) for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
          vec3 c = c0 + vec3(i,j,k);
          vec3 h = hash33(c + seed);
          if (hash13(c*1.7 + seed*2.3) > prob) continue;
          vec3 cp = c + 0.2 + 0.6*h;
          // 投到球面上
          vec3 cd = normalize(cp); vec3 pp = cd*freq;
          float R = (0.18 + 0.32*pow(hash13(c*3.1+seed), 2.2));
          float r = acos(clamp(dot(normalize(p), cd), -1., 1.))*freq / R;
          if (r > 3.5) continue;
          float bowl = r < 1.0 ? (r*r - 1.0) * (1.0 - 0.45*smoothstep(0.55, 0.0, r)*step(0.3, R)) : 0.0;
          float rim = 0.32*exp(-pow((r-1.0)/0.22, 2.0));
          float ej = r > 1.0 ? 0.10*exp(-(r-1.0)*2.2) : 0.0;
          float peak = R > 0.38 ? 0.35*exp(-pow(r/0.16,2.0)) : 0.0;
          float hh = (bowl + rim + ej + peak) * depth * R;
          float young = step(0.78, hash13(c*5.3+seed));
          float alb = young * (r < 1.15 ? 0.022 : 0.0);
          // 射纹
          float ang = atan(dot(cross(cd, normalize(p)), normalize(cross(cd, vec3(0.3,1.,0.2)))), dot(normalize(p)-cd, normalize(cross(cd, vec3(0.3,1.,0.2)))));
          float ray = rays * young * smoothstep(0.55, 1.0, vnoise(vec3(ang*7.0, R*40.0, seed))) * exp(-max(r-1.0,0.0)*0.9) * step(1.0, r);
          acc += vec3(hh, alb, ray);
        }
        return acc;
      }
      void main(){
        vec3 d = normalize(vD);
        float m1 = fbm4(d*1.25 + vec3(3.1,0.7,5.2));
        float m2 = fbm4(d*2.6 + vec3(1.0,7.0,2.0));
        float mare = smoothstep(0.47, 0.53, m1*0.8 + m2*0.3);
        float hmare = -0.8*mare;
        vec3 c1 = craters(d, 5.0, 0.22, 1.6, 1.0, 1.0);
        vec3 c2 = craters(d, 11.0, 0.40, 1.1, 7.0, 0.6);
        vec3 c3 = craters(d, 26.0, 0.50, 0.8, 13.0, 0.0);
        vec3 c4 = craters(d, 60.0, 0.55, 0.55, 29.0, 0.0);
        float soft = 1.0 - 0.65*mare;
        float h = hmare + c1.x + c2.x*soft + c3.x*soft + c4.x*(0.6+0.4*soft)*0.7 + 0.05*(fbm(d*40.0)-0.5);
        float hl = 0.150 + 0.025*(fbm4(d*8.0)-0.5);
        float alb = mix(hl, 0.062 + 0.012*fbm4(d*14.0), mare) + c1.y + c2.y + c3.y*0.6 + (c1.z + c2.z)*0.06;
        gl_FragColor = vec4(h, alb, mare, 1.0);
      }`,
  });
  const scene = new THREE.Scene(); scene.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat));
  const cc = new THREE.CubeCamera(0.1, 10, rt); scene.add(cc); cc.update(renderer, scene);
  rt.texture.generateMipmaps = true;
  return rt.texture;
}

// ---------- 共享着色片段：岩石 ----------
const ROCK_PARS_V = `attribute vec3 rest; attribute vec4 pet; varying vec3 vRest; varying vec4 vPet; varying vec3 vT; varying vec3 vB; varying vec3 vObjN;`;
const ROCK_MAIN_V = `
  vRest = rest; vPet = pet; vObjN = objectNormal;
  vec3 upv = abs(rest.y) < 0.95 ? vec3(0,1,0) : vec3(1,0,0);
  vec3 Tt = normalize(cross(upv, rest)); vec3 Bt = cross(rest, Tt);
  vT = normalize(normalMatrix * Tt); vB = normalize(normalMatrix * Bt);
`;
const ROCK_PARS_F = NOISE + `
  uniform samplerCube moonTex; uniform float texAng, bumpK, veinI, veinBurn, molten, moltenRise, uTime, petalW, thetaH, lit; uniform vec3 sunV, sunW;
  varying vec3 vRest; varying vec4 vPet; varying vec3 vT; varying vec3 vB; varying vec3 vObjN;
  float gLod = 0.0;
  vec4 MT(vec3 d){ return textureLod(moonTex, d, gLod); }
  float aline(float dist, float w){ float fw = max(fwidth(dist), 1e-6); return 1.0 - smoothstep(w - fw, w + fw, dist); }
  // 花瓣叶脉（以世界长度计）：s 0=铰链 1=尖；a -1..1
  float veins(float s, float a){
    float th = thetaH*(1.0 - s); float hw = max(sin(th)*petalW, 1e-4);
    float w = 0.0034;
    float v = aline(abs(1.0 - abs(a))*hw, w*1.2);             // 将要裂开的缝
    v = max(v, aline(abs(a)*hw, w*0.9)*smoothstep(0.02, 0.1, s)); // 中脉
    float a2 = 0.52 + 0.12*sin(s*3.1416);
    v = max(v, 0.75*aline(abs(abs(a) - a2)*hw, w*0.65)*smoothstep(0.06,0.2,s)*smoothstep(0.98,0.8,s));
    v = max(v, aline(s*thetaH, w*1.2));                         // 铰链环
    return v;
  }
`;

function rockMaterial(moonTex, U) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.04 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + ROCK_PARS_V)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + ROCK_MAIN_V);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + ROCK_PARS_F)
      .replace('#include <map_fragment>', `
        float kind = vPet.w;
        vec3 dR = normalize(vRest);
        float fp = max(length(fwidth(dR)), 1e-6);
        gLod = max(0.0, log2(fp / texAng));
        vec4 mt = MT(dR);
        vec3 emis = vec3(0);
        float roughF = 0.96;
        float th = acos(clamp(dR.z, -1.0, 1.0));
        float flow = 0.55 + 0.45*smoothstep(0.6, 1.0, sin(th*9.0 + uTime*2.6 - 0.8*sin(atan(dR.y,dR.x)*3.0))*0.5+0.5);
        vec3 goldE = vec3(1.0, 0.60, 0.22) * mix(1.0, 0.22, smoothstep(-0.05, 0.35, dot(dR, sunW)));
        vec3 burnE = vec3(1.0, 0.88, 0.66);
        if (kind < 0.5) {               // 外表面月岩
          float alb = mt.y;
          alb *= 1.0 + 0.10*(fbm4(dR*160.0) - 0.5) * (1.0 - smoothstep(0.002, 0.006, fp));
          // 月面反射（Lommel-Seeliger）：满月不会边缘发暗
          vec3 nG = normalize(vNormal); vec3 Vv = normalize(vViewPosition);
          float mu0 = max(dot(nG, sunV), 0.0), mu = max(dot(nG, Vv), 0.0);
          float ls = mix(1.0, 2.0 / (mu0 + mu + 0.12), smoothstep(0.0, 0.2, mu0));
          diffuseColor.rgb = vec3(alb*1.01, alb*1.0, alb*0.985) * 1.15 * mix(1.0, ls, 0.85);
        } else if (kind < 1.5) {        // 断面：深冷；缝底熔金向上涌
          float f = vPet.y;              // 0 顶 1 底
          diffuseColor.rgb = vec3(0.046, 0.052, 0.064);
          roughF = 0.78;
          float rise = 1.0 - moltenRise;
          float g = smoothstep(rise, rise + 0.45, f);
          emis = mix(vec3(1.0,0.52,0.14), vec3(1.0,0.80,0.50), g*g) * g * molten;
          emis += goldE * veinI * flow * smoothstep(0.25, 0.0, f) * 0.8 + burnE * veinBurn * smoothstep(0.5, 0.0, f) * 0.6;
        } else if (kind < 2.5) {        // 倒角：细亮，闭合时就是金色纹路
          diffuseColor.rgb = vec3(0.32, 0.33, 0.35);
          roughF = 0.34;
          emis = goldE * veinI * flow * 1.6 + burnE * veinBurn;
        } else {                        // 岩壳内面
          diffuseColor.rgb = vec3(0.03, 0.031, 0.035);
          roughF = 0.9;
        }
      `)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughF;`)
      .replace('#include <normal_fragment_maps>', `
        if (kind < 0.5) {
          vec3 upv = abs(dR.y) < 0.95 ? vec3(0,1,0) : vec3(1,0,0);
          vec3 Tt = normalize(cross(upv, dR)); vec3 Bt = cross(dR, Tt);
          float e = max(texAng, fp);
          float hx = MT(normalize(dR + e*Tt)).x - MT(normalize(dR - e*Tt)).x;
          float hy = MT(normalize(dR + e*Bt)).x - MT(normalize(dR - e*Bt)).x;
          // 细节一层（近景）
          vec3 q = dR*700.0;
          float dx = vnoise(q + vec3(0.5,0,0)) - vnoise(q - vec3(0.5,0,0));
          float dy = vnoise(q + vec3(0,0.5,0)) - vnoise(q - vec3(0,0.5,0));
          float fine = 1.0 - smoothstep(0.0004, 0.0016, fp);
          normal = normalize(normal - bumpK*(hx*vT + hy*vB)/(2.0*e) - 0.010*fine*(dx*vT + dy*vB));
        }
      `)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += emis;`);
  };
  return m;
}

function goldMaterial(opts = {}) {
  return new THREE.MeshPhysicalMaterial({ color: new THREE.Color(1.0, 0.74, 0.36), metalness: 1, roughness: 0.3, envMapIntensity: 1.0, ...opts });
}

// ---------- 几何工具 ----------
function sph(th, ph, r) { const s = Math.sin(th); return new THREE.Vector3(r * s * Math.cos(ph), r * s * Math.sin(ph), r * Math.cos(th)); }

// 锯齿断裂函数：在 s∈[0,1] 上分段线性；depth 维也带一点折
function makeJag(seed, n, amp) {
  const R = rng(seed); const k = []; for (let i = 0; i <= n; i++) k.push((R() * 2 - 1) * amp);
  const kd = []; for (let i = 0; i <= n; i++) kd.push((R() * 2 - 1) * amp * 0.6);
  return (s, f = 0) => { const x = s * n, i = Math.min(n - 1, Math.floor(x)), t = x - i; const base = k[i] * (1 - t) + k[i + 1] * t; const dd = kd[i] * (1 - t) + kd[i + 1] * t; return base + dd * Math.sin(f * Math.PI) ; };
}

class GeoBuilder {
  constructor() { this.pos = []; this.nrm = []; this.rest = []; this.pet = []; this.uv = []; this.groups = []; this._g = null; this.inside = new THREE.Vector3(); }
  begin(mat) { this._g = { start: this.pos.length / 3, mat }; }
  end() { const g = this._g; this.groups.push({ start: g.start, count: this.pos.length / 3 - g.start, mat: g.mat }); }
  v(p, n, rest, pet, uv) { this.pos.push(p.x, p.y, p.z); this.nrm.push(n.x, n.y, n.z); this.rest.push(rest.x, rest.y, rest.z); this.pet.push(...pet); this.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0); }
  // 平面着色三角：法线朝离开 inside 的方向，并保证绕序与法线一致
  triFlat(a, b, c) {
    const n = new THREE.Vector3().subVectors(b.p, a.p).cross(new THREE.Vector3().subVectors(c.p, a.p));
    if (n.lengthSq() < 1e-20) return; n.normalize();
    const cen = a.p.clone().add(b.p).add(c.p).multiplyScalar(1 / 3);
    if (n.dot(cen.sub(this.inside)) < 0) { n.negate(); const t = b; b = c; c = t; }
    this.v(a.p, n, a.r, a.pet, a.uv); this.v(b.p, n, b.r, b.pet, b.uv); this.v(c.p, n, c.r, c.pet, c.uv);
  }
  // 平滑三角：绕序跟随顶点法线
  tri(a, b, c) {
    const n = new THREE.Vector3().subVectors(b.p, a.p).cross(new THREE.Vector3().subVectors(c.p, a.p));
    if (n.lengthSq() < 1e-20) return;
    if (n.dot(a.n) < 0) { const t = b; b = c; c = t; }
    this.v(a.p, a.n, a.r, a.pet, a.uv); this.v(b.p, b.n, b.r, b.pet, b.uv); this.v(c.p, c.n, c.r, c.pet, c.uv);
  }
  quadFlat(a, b, c, d) { this.triFlat(a, b, c); this.triFlat(a, c, d); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('rest', new THREE.Float32BufferAttribute(this.rest, 3));
    g.setAttribute('pet', new THREE.Float32BufferAttribute(this.pet, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    for (const gr of this.groups) g.addGroup(gr.start, gr.count, gr.mat);
    g.computeBoundingSphere();
    return g;
  }
}

// ---------- 通用壳片：(s,a) 网格映射到球面 (θ,φ)，带倒角与断面 ----------
// map(s, a, f) → [θ, φ]；f 为断面深度（0 顶 1 底），用于锯齿断面的深度折
// edges: { L, R, S0, S1 } 哪些边需要断面；kinds: 顶面材质 kind、底面材质组
function buildPiece({ map, NS, NA, rO, rI, BEV, edges, idx, topMat = 0, botMat = 1, botKind = 3, wallZig = true }) {
  const b = new GeoBuilder();
  const U3 = (th, ph) => sph(th, ph, 1);
  const ang = (p, q) => Math.acos(Math.min(1, Math.max(-1, p.dot(q))));
  const mp = (s, a, f = 0) => { const [th, ph] = map(s, a, f); return U3(th, ph); };
  // 局部尺寸
  const halfW = s => Math.max(1e-4, ang(mp(s, 0), mp(s, edges.R ? 1 : 0.999)));
  const len = a => Math.max(1e-4, ang(mp(0, a), mp(1, a)));
  const inset = (s, a, e) => {
    const ea = (edges.L || edges.R) ? e / halfW(s) : 0;
    const es0 = edges.S0 ? e / len(a) : 0, es1 = edges.S1 ? e / len(a) : 0;
    return [es0 + s * (1 - es0 - es1), a * (1 - ea)];
  };
  const vert = (s, a, r, kind, f, uvs) => { const [th, ph] = map(s, a, f); const u = U3(th, ph); return { p: u.clone().multiplyScalar(r), n: u.clone().multiplyScalar(r > (rO + rI) / 2 ? 1 : -1), r: u, pet: [s, a, idx, kind], uv: uvs || [s, (a + 1) / 2] }; };
  // 顶面
  b.begin(topMat);
  const top = [], bot = [];
  for (let si = 0; si <= NS; si++) { const r1 = [], r2 = []; for (let ai = 0; ai <= NA; ai++) {
    const s0 = si / NS, a0 = ai / NA * 2 - 1;
    const [st, at] = inset(s0, a0, BEV); r1.push(vert(st, at, rO, 0, 0));
    const [sb, ab] = inset(s0, a0, BEV * 0.5); r2.push(vert(sb, ab, rI, botKind, 1));
  } top.push(r1); bot.push(r2); }
  for (let si = 0; si < NS; si++) for (let ai = 0; ai < NA; ai++) b.quad(top[si][ai], top[si + 1][ai], top[si + 1][ai + 1], top[si][ai + 1]);
  b.end();
  b.begin(botMat);
  for (let si = 0; si < NS; si++) for (let ai = 0; ai < NA; ai++) b.quad(bot[si][ai], bot[si + 1][ai], bot[si + 1][ai + 1], bot[si][ai + 1]);
  b.end();
  // 断面
  b.begin(topMat);
  const ND = 3;
  const wall = (s, a, f) => { const z = wallZig ? f : 0; const [th, ph] = map(s, a, z); const u = U3(th, ph); const r = THREE.MathUtils.lerp(rO - BEV, rI, f); return { p: u.clone().multiplyScalar(r), r: u, pet: [s, f, idx, 1], uv: [s, f] }; };
  const strip = (pts) => { // pts: 沿边的参数列表 [{s,a,ti,tj}]，ti/tj 为顶/底网格索引
    for (let k = 0; k < pts.length - 1; k++) {
      const A = pts[k], Bq = pts[k + 1];
      b.inside.copy(mp((A.s + Bq.s) / 2 * 0.8 + 0.1, (A.a + Bq.a) / 2 * 0.5, 0.5).multiplyScalar((rO + rI) / 2));
      const tA = { ...top[A.i][A.j], pet: [A.s, 0, idx, 2] }, tB = { ...top[Bq.i][Bq.j], pet: [Bq.s, 0, idx, 2] };
      const cA = { ...wall(A.s, A.a, 0), pet: [A.s, 0, idx, 2] }, cB = { ...wall(Bq.s, Bq.a, 0), pet: [Bq.s, 0, idx, 2] };
      b.quadFlat(tA, cA, cB, tB);
      for (let d = 0; d < ND; d++) { const fa = d / ND, fb = (d + 1) / ND; b.quadFlat(wall(A.s, A.a, fa), wall(A.s, A.a, fb), wall(Bq.s, Bq.a, fb), wall(Bq.s, Bq.a, fa)); }
      const bA = { ...bot[A.i][A.j], pet: [A.s, 1, idx, 1] }, bB = { ...bot[Bq.i][Bq.j], pet: [Bq.s, 1, idx, 1] };
      b.quadFlat(wall(A.s, A.a, 1), bA, bB, wall(Bq.s, Bq.a, 1));
    }
  };
  if (edges.L) strip([...Array(NS + 1).keys()].map(i => ({ s: i / NS, a: -1, i, j: 0 })));
  if (edges.R) strip([...Array(NS + 1).keys()].map(i => ({ s: i / NS, a: 1, i, j: NA })));
  if (edges.S0) strip([...Array(NA + 1).keys()].map(j => ({ s: 0, a: j / NA * 2 - 1, i: 0, j })));
  if (edges.S1) strip([...Array(NA + 1).keys()].map(j => ({ s: 1, a: j / NA * 2 - 1, i: NS, j })));
  b.end();
  return b.build();
}

// 花瓣与星形顶盖的共享边界
const TH_SE = THREE.MathUtils.degToRad(33), TH_TIP = THREE.MathUtils.degToRad(12.5);
const thetaTop = a => TH_TIP + (TH_SE - TH_TIP) * Math.pow(Math.abs(a), 1.15);

function rockPetalMap(i, seams, hingeJag) {
  const { thetaH, NP } = MOON; const half = Math.PI / NP; const phc = i * 2 * half;
  const L = seams[(i + NP - 1) % NP], R = seams[i];
  return (s, a, f) => {
    const thE = THREE.MathUtils.lerp(thetaH, TH_SE, s);
    const sc = 1 / Math.max(0.2, Math.sin(thE));
    const pl = phc - half + L(s, f) * sc, pr = phc + half + R(s, f) * sc;
    const ph = THREE.MathUtils.lerp(pl, pr, (a + 1) / 2);
    const th = THREE.MathUtils.lerp(thetaH + hingeJag(ph), thetaTop(a), s);
    return [th, ph];
  };
}
// 顶盖切成 12 片风筝形：第 k 片以缝 k 为中线，两侧到相邻花瓣尖
function capSectorMap(k) {
  const { NP } = MOON; const half = Math.PI / NP; const phs = (k + 0.5) * 2 * half;
  return (s, a) => {
    const ph = phs + a * half * 0.995;
    const aa = 1 - Math.abs(a);            // 相对花瓣中心的 |a|：缝处为 1，瓣尖处为 0
    return [Math.max(1e-4, s * thetaTop(aa)), ph];
  };
}

// 底座岩碗：θ ∈ [θh+jag, π]
function bowlMap(hingeJag) {
  const { thetaH } = MOON;
  return (s, a) => { const ph = (a + 1) * Math.PI; const t0 = thetaH + hingeJag(ph); return [t0 + (Math.PI - 1e-3 - t0) * s, ph]; };
}

// 金色内瓣：机加工直边
function innerPetalMap(i) {
  const { thetaH2, NP } = MOON; const half = Math.PI / NP; const phc = (i + 0.5) * 2 * half;
  const thS = THREE.MathUtils.degToRad(46), thT = THREE.MathUtils.degToRad(30);
  return (s, a) => {
    const thE = THREE.MathUtils.lerp(thetaH2, thS, s);
    const gap = 0.0055 / Math.max(0.3, Math.sin(thE));
    const ph = phc + a * (half - gap);
    const th = THREE.MathUtils.lerp(thetaH2, thT + (thS - thT) * Math.pow(Math.abs(a), 1.2), s);
    return [th, ph];
  };
}

// 金色内瓣材质：拉丝金 + 中脉熔金槽
function innerGoldMaterial(U) {
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(1.0, 0.68, 0.28), metalness: 1, roughness: 0.32, envMapIntensity: 0.7 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 pet; varying vec4 vPet;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPet = pet;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vPet; uniform float moltenRib;
      float aline2(float d, float w){ float fw = max(fwidth(d),1e-6); return 1.0 - smoothstep(w-fw, w+fw, d); }`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;
        float s = vPet.x, a = vPet.y, kind = vPet.w;
        float hw = max(sin(mix(1.69, 0.6, s))*0.2618, 1e-3);
        float rib = aline2(abs(a)*hw, 0.0045) * step(kind, 0.5);
        float border = aline2((1.0-abs(a))*hw, 0.006) * step(kind, 0.5);
        roughnessFactor = mix(0.36, 0.15, border);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += rib * vec3(1.0,0.68,0.30) * moltenRib * smoothstep(0.0,0.15,s) * smoothstep(1.0,0.85,s);`);
  };
  return m;
}

// 外瓣内面：沿瓣长方向拉丝的金板，中脉凹槽、边框刻线、横向叶脉，边缘一道亮倒角
function panelMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.86, 0.52, 0.16), metalness: 1, roughness: 0.34, anisotropy: 0.75, envMapIntensity: 0.45, anisotropyRotation: 0 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 pet; varying vec4 vPet;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPet = pet;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vPet;
      float bandL(float d, float w){ float fw = max(fwidth(d), 1e-6); return 1.0 - smoothstep(w - fw, w + fw, d); }`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;
        float ps = vPet.x, pa = vPet.y;
        float hw = 0.26*sin(mix(1.745, 0.5, ps));
        float dEdge = (1.0 - abs(pa))*hw, dMid = abs(pa)*hw;
        float border = bandL(abs(dEdge - 0.022), 0.0016) + bandL(abs(dEdge - 0.028), 0.0009);
        float rib = bandL(dMid, 0.006);
        float veinsT = bandL(abs(fract(ps*14.0) - 0.5)*0.06, 0.0012) * step(0.026, dEdge) * step(0.009, dMid);
        float shade = 1.0 - 0.45*rib - 0.25*border - 0.18*veinsT;
        roughnessFactor = mix(0.40, 0.16, max(border, rib));
        diffuseColor.rgb *= shade;`);
  };
  return m;
}

export function buildMoon(renderer, envMap) {
  const tex = bakeMoon(renderer, 1536);
  const U = {
    moonTex: { value: tex }, texAng: { value: 1.6 / 1536 }, bumpK: { value: 0.0042 }, veinI: { value: 1.0 }, veinBurn: { value: 0 },
    molten: { value: 0 }, moltenRise: { value: 0 }, uTime: { value: 0 }, petalW: { value: Math.PI / MOON.NP }, thetaH: { value: MOON.thetaH }, lit: { value: 1 }, sunV: { value: new THREE.Vector3(0, 0, 1) }, sunW: { value: new THREE.Vector3(0, 0, 1) },
  };
  const UI = { moltenRib: { value: 0 } };
  const rock = rockMaterial(tex, U);
  const panel = panelMaterial();
  const innerGold = innerGoldMaterial(UI);
  const group = new THREE.Group();
  const seams = []; for (let k = 0; k < MOON.NP; k++) { const j = makeJag(100 + k * 7, 9, 0.0075); seams.push((s, f) => j(s, f) * Math.sin(Math.PI * Math.min(1, s * 1.02))); }
  const hj0 = makeJag(999, 48, 0.006); const hingeJag = ph => hj0(((ph / (Math.PI * 2)) % 1 + 1) % 1);
  const { T } = MOON; const BEV = 0.0042;
  const petals = [];
  for (let i = 0; i < MOON.NP; i++) {
    const g = buildPiece({ map: rockPetalMap(i, seams, hingeJag), NS: 48, NA: 16, rO: 1, rI: 1 - T, BEV, edges: { L: 1, R: 1, S0: 1, S1: 1 }, idx: i });
    const mesh = new THREE.Mesh(g, [rock, panel]);
    mesh.castShadow = true; mesh.receiveShadow = true;
    const phc = i * 2 * Math.PI / MOON.NP;
    const hinge = sph(MOON.thetaH, phc, 1); const axis = new THREE.Vector3(-Math.sin(phc), Math.cos(phc), 0);
    const pivot = new THREE.Group(); pivot.position.copy(hinge); mesh.position.copy(hinge).negate(); pivot.add(mesh);
    const center = sph(MOON.thetaH * 0.55, phc, 1);
    group.add(pivot);
    petals.push({ pivot, mesh, axis, hinge, center, phc });
  }
  // 闭合时用整块星形顶盖（没有切缝），翻开时换成 12 片
  const capWholeMap = (s0, a) => { const ph = (a + 1) * Math.PI; const k = Math.round(ph / (2 * Math.PI / MOON.NP)); const aa = (ph - k * 2 * Math.PI / MOON.NP) / (Math.PI / MOON.NP); return [Math.max(1e-4, s0 * thetaTop(Math.max(-1, Math.min(1, aa)))), ph]; };
  const capWhole = new THREE.Mesh(buildPiece({ map: capWholeMap, NS: 20, NA: 288, rO: 1, rI: 1 - T, BEV, edges: { S1: 1 }, idx: -2, wallZig: false }), [rock, panel]);
  capWhole.castShadow = capWhole.receiveShadow = true;
  // 星形顶盖：12 片风筝形，整体随莲蓬柱下沉，点火时像小莲花一样翻开
  const capPivot = new THREE.Group(); group.add(capPivot); capPivot.add(capWhole);
  const capSecs = [];
  for (let k = 0; k < MOON.NP; k++) {
    const g = buildPiece({ map: capSectorMap(k), NS: 18, NA: 20, rO: 1, rI: 1 - T, BEV: BEV * 0.8, edges: { L: 1, R: 1, S1: 1 }, idx: -2, wallZig: false });
    const mesh = new THREE.Mesh(g, [rock, panel]); mesh.castShadow = mesh.receiveShadow = true;
    const phs = (k + 0.5) * 2 * Math.PI / MOON.NP;
    const hinge = sph(TH_SE * 0.92, phs, 1); const axis = new THREE.Vector3(-Math.sin(phs), Math.cos(phs), 0);
    const pv = new THREE.Group(); pv.position.copy(hinge); mesh.position.copy(hinge).negate(); pv.add(mesh); capPivot.add(pv);
    capSecs.push({ pivot: pv, axis });
  }
  // 岩碗
  const bowl = new THREE.Mesh(buildPiece({ map: bowlMap(hingeJag), NS: 36, NA: 288, rO: 1, rI: 1 - T, BEV, edges: { S0: 1 }, idx: -1, botMat: 0 }), rock);
  bowl.castShadow = bowl.receiveShadow = true; group.add(bowl);
  // 金色内瓣
  const inner = [];
  for (let i = 0; i < MOON.NP; i++) {
    const g = buildPiece({ map: innerPetalMap(i), NS: 36, NA: 12, rO: MOON.innerR, rI: MOON.innerR - MOON.innerT, BEV: 0.0025, edges: { L: 1, R: 1, S0: 1, S1: 1 }, idx: i, topMat: 0, botMat: 0, botKind: 4, wallZig: false });
    const mesh = new THREE.Mesh(g, innerGold); mesh.castShadow = mesh.receiveShadow = true;
    const phc = (i + 0.5) * 2 * Math.PI / MOON.NP;
    const hinge = sph(MOON.thetaH2, phc, MOON.innerR); const axis = new THREE.Vector3(-Math.sin(phc), Math.cos(phc), 0);
    const pivot = new THREE.Group(); pivot.position.copy(hinge); mesh.position.copy(hinge).negate(); pivot.add(mesh); group.add(pivot);
    inner.push({ pivot, mesh, axis, hinge, phc });
  }
  return { group, petals, inner, cap: capPivot, capSecs, capWhole, U, UI, tex, rock, panel, innerGold };
}

// 设置开花状态：crack 0..1（缝撑开），open(i) 0..1（外瓣翻开），inner(i) 0..1，capSink 0..1
export function poseMoon(M, crack, openFn, innerFn, capSink = 0, capOpen = 0, maxA = THREE.MathUtils.degToRad(104), maxB = THREE.MathUtils.degToRad(64)) {
  M.petals.forEach((p, i) => {
    const o = openFn(i);
    p.pivot.quaternion.setFromAxisAngle(p.axis, maxA * o);
    const push = 0.012 * crack + 0.008 * Math.min(1, o * 4);
    p.pivot.position.copy(p.hinge).addScaledVector(p.center.clone().normalize(), push);
  });
  M.inner.forEach((p, i) => { const o = innerFn(i); p.pivot.quaternion.setFromAxisAngle(p.axis, maxB * o); });
  M.cap.position.set(0, 0, 0.004 * crack - 0.55 * capSink);
  M.capSecs.forEach((c, k) => { c.pivot.quaternion.setFromAxisAngle(c.axis, THREE.MathUtils.degToRad(118) * capOpen); c.pivot.visible = capOpen > 0.0005; });
  M.capWhole.visible = capOpen <= 0.0005;
}
