// 地球：程序化大陆、夜面城市灯（由金光落点的匀速圆波点亮）、大气边缘（蓝 / 金）
import * as THREE from 'three';
import { NOISE } from './sky.js';

export const EARTH = { R: 3.67, pos: new THREE.Vector3(0, 0, 24) };
export const MAXHIT = 12;

export function buildEarth() {
  const hits = []; for (let i = 0; i < MAXHIT; i++) hits.push(new THREE.Vector4(0, 0, 1, 1e9)); // xyz 落点方向, w 落下时刻
  const U = {
    sunDir: { value: new THREE.Vector3(-0.3, 0.45, -0.85).normalize() }, sunI: { value: 1.0 },
    hits: { value: hits }, uTime: { value: 0 }, waveV: { value: 0.32 }, baseCity: { value: 0.0 },
    goldDir: { value: new THREE.Vector3(0, 0, -1) }, goldI: { value: 0.0 }, camPosW: { value: new THREE.Vector3() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `varying vec3 vN; varying vec3 vW; varying vec3 vObj;
      void main(){ vObj = normalize(position); vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: NOISE + `
      varying vec3 vN; varying vec3 vW; varying vec3 vObj;
      uniform vec3 sunDir, goldDir, camPosW; uniform float sunI, uTime, waveV, baseCity, goldI; uniform vec4 hits[${MAXHIT}];
      float landRaw(vec3 p){
        vec3 q = p*1.6; q += 0.35*vec3(fbm4(q+1.3), fbm4(q+7.7), fbm4(q+3.1));
        return fbm(q*1.4);
      }
      // 城市：一团团有清晰轮廓的光，内部有街区纹理；远看是网，近看是城，不闪烁
      float cityBlobs(vec3 p, float sc, float prob, float rMin, float rMax, float seed){
        vec3 g = p*sc; vec3 c0 = floor(g); float acc = 0.0;
        for(int k=-1;k<=1;k++) for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
          vec3 c = c0 + vec3(i,j,k);
          if (hash13(c*1.31 + seed) > prob) continue;
          vec3 h = hash33(c + seed);
          vec3 cp = c + 0.2 + 0.6*h;
          float r = length(g - cp);
          float R = mix(rMin, rMax, h.x*h.x);
          float edge = R*(0.7 + 0.55*vnoise(g*5.0 + h*17.0));
          float body = smoothstep(edge, edge*0.55, r);
          float core = exp(-r*r/(R*R*0.08));
          acc += (body*0.55 + core*1.2) * (0.45 + 0.8*h.y);
        }
        return acc;
      }
      float ridge(vec3 q){ return 1.0 - abs(2.0*vnoise(q) - 1.0); }
      float cityField(vec3 p, float landM, float coast){
        float pop = smoothstep(0.28, 0.58, fbm4(p*3.2 + 11.0)*0.7 + coast*0.45) * landM;
        float blobs = cityBlobs(p, 26.0, 0.8, 0.06, 0.18, 1.0) + 0.8*cityBlobs(p, 70.0, 0.75, 0.05, 0.12, 4.0) + 0.6*cityBlobs(p, 150.0, 0.65, 0.05, 0.1, 9.0);
        // 公路网：扭曲的脊线噪声，细而连贯；小于像素时换成平均值
        vec3 w = vec3(fbm4(p*9.0), fbm4(p*9.0 + 5.2), fbm4(p*9.0 + 9.7)) * 0.6;
        vec3 q1 = p*55.0 + w*1.2, q2 = p*160.0 + w*2.5;
        float f1 = length(fwidth(q1)), f2 = length(fwidth(q2));
        float r1 = mix(pow(ridge(q1), 16.0), 0.06, smoothstep(0.3, 1.0, f1));
        float r2 = mix(pow(ridge(q2), 20.0), 0.04, smoothstep(0.3, 1.0, f2));
        float sprawl = smoothstep(0.45, 0.8, fbm4(p*40.0 + 3.0));
        float clump = smoothstep(0.45, 0.75, fbm4(p*14.0 + 2.0));
        return pop * (blobs*1.4 + sprawl*0.16 + 1.3*clump*cityBlobs(p, 260.0, 0.75, 0.06, 0.12, 13.0));
      }
      void main(){
        vec3 n = normalize(vN); vec3 p = normalize(vObj);
        vec3 V = normalize(camPosW - vW);
        float lr = landRaw(p);
        float landM = smoothstep(0.515, 0.535, lr);
        float coast = 1.0 - smoothstep(0.0, 0.04, abs(lr - 0.525));
        float ice = smoothstep(0.80, 0.86, abs(p.y) + 0.05*fbm4(p*6.0));
        vec3 ocean = vec3(0.004, 0.014, 0.034);
        float veg = fbm4(p*7.0);
        vec3 ground = mix(vec3(0.09, 0.075, 0.05), vec3(0.035, 0.055, 0.03), smoothstep(0.4, 0.6, veg));
        vec3 alb = mix(ocean, ground, landM); alb = mix(alb, vec3(0.6,0.65,0.7), ice);
        float ndl = dot(n, sunDir);
        float day = smoothstep(-0.05, 0.25, ndl);
        vec3 col = alb * max(ndl, 0.0) * 2.6 * sunI;
        // 海面高光（无波浪）
        vec3 H = normalize(sunDir + V);
        col += (1.0-landM)*(1.0-ice) * vec3(1.0,0.95,0.85) * pow(max(dot(n,H),0.0), 120.0) * 0.6 * sunI * step(0.0, ndl);
        // 城市灯：被金光圆波点亮（匀速推进的细亮波前，经过处城市闪一下再稳住）
        float lit = baseCity; float ring = 0.0; float flare = 0.0;
        for (int i=0;i<${MAXHIT};i++){
          float t0 = hits[i].w; if (uTime < t0) continue;
          float ang = acos(clamp(dot(p, normalize(hits[i].xyz)), -1.0, 1.0));
          float front = (uTime - t0)*waveV;
          float x = front - ang;
          lit = max(lit, smoothstep(0.0, 0.035, x));
          float fadeR = exp(-(uTime-t0)*0.22) * smoothstep(0.0, 0.08, uTime - t0);
          float fw = max(fwidth(ang), 1e-5);
          ring += (exp(-x*x/(0.003*0.003 + fw*fw)) * 1.0 + exp(-x*x/(0.018*0.018))*0.08) * fadeR;
          flare += exp(-max(x,0.0)/0.05) * step(0.0, x) * fadeR;
          // 落点：一个小而亮的光斑
          ring += exp(-ang*ang/(0.012*0.012)) * 6.0 * exp(-(uTime-t0)*1.6);
        }
        float city = cityField(p, landM, coast);
        float night = 1.0 - day;
        vec3 cityCol = vec3(1.0, 0.62, 0.25);
        // 远看时用平均亮度（城市小于像素就不画细节，避免闪烁）
        float fwc = length(fwidth(p*26.0));
        float popAvg = smoothstep(0.28, 0.58, fbm4(p*3.2 + 11.0)*0.7 + coast*0.45) * landM * 0.8;
        float cityV = mix(city, popAvg, smoothstep(0.3, 1.0, fwc));
        col += cityV * lit * night * cityCol * (3.0 + 4.0*flare);
        // 夜面淡淡的月光，让海岸线可读，不是一片死黑
        col += alb * night * vec3(0.55,0.62,0.8) * 0.05 + (1.0-landM) * night * vec3(0.004,0.009,0.022);
        col += ring * night * vec3(1.0, 0.74, 0.40) * (0.35 + 0.65*landM) * 1.6;
        // 夜面的地表淡淡反射一点月光/金光
        col += alb * night * goldI * 0.25 * max(dot(n, goldDir), 0.0) * vec3(1.0,0.7,0.35);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH.R, 256, 128), mat);
  earth.position.copy(EARTH.pos);
  // 大气层
  const atmMat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vW; uniform vec3 sunDir, goldDir, camPosW; uniform float sunI, goldI;
      void main(){
        vec3 n = normalize(vN); vec3 V = normalize(camPosW - vW);
        float mu = clamp(dot(n, V), 0.0, 1.0);
        // 视线掠过壳层的光学厚度近似
        float R0 = ${EARTH.R.toFixed(3)}, R1 = ${(EARTH.R * 1.028).toFixed(3)};
        float sinb = sqrt(1.0 - mu*mu);
        float hgt = sinb*R1 - R0;                       // 切线最低高度（负则穿过地球）
        float thick = exp(-max(hgt, 0.0)/0.016) * smoothstep(-0.006, 0.0, hgt+0.003);
        
        float sunF = smoothstep(-0.35, 0.35, dot(n, sunDir));
        float fwd = pow(max(dot(-V, sunDir), 0.0), 8.0);
        vec3 blue = vec3(0.25, 0.55, 1.0) * (sunF*1.2 + fwd*2.5) * sunI + vec3(0.10,0.22,0.5)*0.25;
        float gF = smoothstep(-0.2, 0.6, dot(n, goldDir)) + pow(max(dot(-V, goldDir), 0.0), 6.0)*3.0;
        vec3 gold = vec3(1.0, 0.78, 0.45) * gF * goldI;
        gl_FragColor = vec4((blue + gold) * thick, 1.0);
      }`,
  });
  const atm = new THREE.Mesh(new THREE.SphereGeometry(EARTH.R * 1.028, 192, 96), atmMat);
  atm.position.copy(EARTH.pos);
  const group = new THREE.Group(); group.add(earth, atm);
  return { group, earth, atm, U };
}
