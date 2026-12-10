// 程序化银河天空：一条带尘埃暗带的银河 + 三层清晰的星点（高斯点，无十字星芒）
import * as THREE from 'three';

export const NOISE = /* glsl */`
float hash13(vec3 p3){ p3 = fract(p3*0.1031); p3 += dot(p3, p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
vec3 hash33(vec3 p3){ p3 = fract(p3*vec3(.1031,.1030,.0973)); p3 += dot(p3, p3.yxz+33.33); return fract((p3.xxy+p3.yxx)*p3.zyx); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x), mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x), mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<6;i++){ s += a*vnoise(p); p = p*2.03 + vec3(1.7,9.2,3.1); a *= 0.5; } return s; }
float fbm4(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + vec3(1.7,9.2,3.1); a *= 0.5; } return s; }
`;

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { pxAng: { value: 0.001 }, G: { value: new THREE.Matrix3() }, gain: { value: 1.0 }, starGain: { value: 1.0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p; }`,
    fragmentShader: NOISE + /* glsl */`
      varying vec3 vDir; uniform float pxAng, gain, starGain; uniform mat3 G;
      // 立方体面网格上的星点
      vec3 starLayer(vec3 d, float N, float dens, float bright, float seed){
        float cellPx = (1.5708/N)/pxAng;              // 一格多少像素：太密就淡出，避免噪点
        float vis = smoothstep(7.0, 16.0, cellPx);
        if (vis <= 0.0) return vec3(0);
        vec3 a = abs(d); vec2 uv; float face; vec3 ax, ay, az;
        if (a.x>=a.y && a.x>=a.z){ face = d.x>0.?0.:1.; uv = d.yz/a.x; }
        else if (a.y>=a.z){ face = d.y>0.?2.:3.; uv = d.xz/a.y; }
        else { face = d.z>0.?4.:5.; uv = d.xy/a.z; }
        vec2 g = (uv*0.5+0.5)*N; vec2 c0 = floor(g);
        vec3 acc = vec3(0);
        for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
          vec2 c = c0 + vec2(i,j);
          if (c.x<0.||c.y<0.||c.x>=N||c.y>=N) continue;
          vec2 h = hash22(c + face*131.7 + seed);
          if (hash12(c*1.37 + face*17.1 + seed*3.1) > dens) continue;
          vec2 sp = (c + 0.15 + 0.7*h)/N*2.0 - 1.0;
          vec3 sd;
          if (face<0.5) sd = vec3(1., sp.x, sp.y); else if (face<1.5) sd = vec3(-1., sp.x, sp.y);
          else if (face<2.5) sd = vec3(sp.x, 1., sp.y); else if (face<3.5) sd = vec3(sp.x, -1., sp.y);
          else if (face<4.5) sd = vec3(sp.x, sp.y, 1.); else sd = vec3(sp.x, sp.y, -1.);
          sd = normalize(sd);
          float ang = length(sd - d) / pxAng; // 以像素计的距离（小角度用弦长，避免 acos 精度不足）
          float m = hash12(c*7.13 + seed*11.0 + face);
          float L = bright * pow(m, 7.0) * 1.15 + bright*0.06;
          float sig = 0.62 + 0.55*pow(m, 6.0);
          float k = exp(-ang*ang/(2.0*sig*sig));
          float T = hash12(c*3.7 + face*5.0 + seed);
          vec3 col = T < 0.25 ? vec3(0.75,0.85,1.15) : T < 0.75 ? vec3(1.0,0.97,0.92) : vec3(1.15,0.88,0.62);
          acc += col * L * k;
        }
        return acc * vis;
      }
      void main(){
        vec3 d = normalize(vDir);
        vec3 g = G * d;                       // 银河坐标
        float b = asin(clamp(g.y,-1.,1.));    // 银纬
        float l = atan(g.z, g.x);             // 银经
        float band = exp(-pow(b/0.26, 2.0));
        float wide = exp(-pow(b/0.55, 2.0));
        float bulge = exp(-pow(l/0.55, 2.0)) * exp(-pow(b/0.30, 2.0));
        float n1 = fbm(g*3.0), n2 = fbm(g*7.0 + 4.0), n3 = fbm4(g*18.0 + 9.0);
        float glow = band*(0.75 + 0.35*n1 + 0.08*n3) + bulge*(1.3 + 0.25*n2) + wide*0.12*n1;
        // 尘埃暗带：沿银道略偏的一条丝状暗带
        float lane = exp(-pow((b - 0.03 - 0.06*(n2-0.5))/0.05, 2.0));
        float rid = 1.0 - abs(2.0*fbm(g*9.0 + 2.0) - 1.0);
        float rid2 = 1.0 - abs(2.0*fbm4(g*38.0 + 7.0) - 1.0);
        float dust = clamp(lane*(0.45 + 0.4*rid) + band*0.12*smoothstep(0.55, 0.8, n2), 0.0, 0.8);
        glow *= 1.0 - dust;
        vec3 warm = vec3(1.0, 0.90, 0.78), cool = vec3(0.66, 0.78, 1.0), rose = vec3(1.0, 0.55, 0.62);
        vec3 col = mix(cool, warm, clamp(bulge*1.4 + 0.25*n2, 0.0, 1.0)) * glow * 0.10;
        col += rose * band * smoothstep(0.62, 0.78, n3) * 0.010 * (1.0-dust);
        // 全天底色：深靛蓝，不留纯黑
        col += vec3(0.0030, 0.0048, 0.0105) * (0.7 + 0.6*fbm4(d*2.0)) + vec3(0.004,0.005,0.009)*wide;
        // 星点：密度随银河增加
        float dens = 0.30 + 0.55*band + 0.4*bulge;
        vec3 st = starLayer(d, 70.0, 0.55, 0.9, 1.0) + starLayer(d, 190.0, min(1.0, dens), 0.4, 7.0) + starLayer(d, 420.0, min(1.0, dens*1.1), 0.2, 13.0)*(0.35+band) + starLayer(d, 1100.0, min(1.0, dens*0.9), 0.12, 21.0)*(0.3+band) + starLayer(d, 2600.0, min(1.0, dens*0.8), 0.08, 33.0)*(0.25+band);
        col += st * starGain * (1.0 - 0.7*dust);
        gl_FragColor = vec4(col * gain, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  mesh.aim = (center, psi) => {   // 让银心落在 center 方向，银道相对世界 Y 斜 psi
    const c = center.clone().normalize();
    let y0 = new THREE.Vector3(0, 1, 0).addScaledVector(c, -c.y).normalize();
    const x0 = new THREE.Vector3().crossVectors(y0, c).normalize();
    const n = y0.clone().multiplyScalar(Math.cos(psi)).addScaledVector(x0, Math.sin(psi));
    const e = new THREE.Vector3().crossVectors(c, n);
    // g = (d·c, d·n, d·e)
    mat.uniforms.G.value.set(c.x, c.y, c.z, n.x, n.y, n.z, e.x, e.y, e.z);
  };
  mesh.aimThrough = (center, through) => { // 银心在 center，银道经过 through 方向
    const c = center.clone().normalize(); const n = new THREE.Vector3().crossVectors(c, through.clone().normalize()).normalize();
    const e = new THREE.Vector3().crossVectors(c, n);
    mat.uniforms.G.value.set(c.x, c.y, c.z, n.x, n.y, n.z, e.x, e.y, e.z);
  };
  mesh.aim(new THREE.Vector3(0, -0.2, -1), 0.6);
  mesh.onBeforeRender = (r, s, cam) => {
    mesh.position.copy(cam.position);
    mesh.scale.setScalar(Math.max(cam.near * 10, 1));
    const rt = r.getRenderTarget();
    mat.uniforms.pxAng.value = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) / (rt ? rt.height : 1080);
  };
  return mesh;
}
