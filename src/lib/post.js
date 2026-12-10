// 渲染器 + HDR 多重采样主缓冲 + 干净的辉光（COD 式下采样/帐篷上采样）+ ACES 调色输出
import * as THREE from 'three';

const FS_VERT = `out vec2 vUv; void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.,1.); }`;

function fsMat(frag, uniforms) {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms, depthTest: false, depthWrite: false,
    vertexShader: `precision highp float; in vec3 position; ${FS_VERT}`,
    fragmentShader: `precision highp float; in vec2 vUv; out vec4 fragColor; ${frag}`,
  });
}

export class Post {
  constructor(W, H, { samples = 4 } = {}) {
    this.W = W; this.H = H;
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    canvas.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px`;
    document.body.appendChild(canvas);
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: true, preserveDrawingBuffer: true, alpha: false });
    r.setPixelRatio(1); r.setSize(W, H, false);
    r.outputColorSpace = THREE.LinearSRGBColorSpace; // 我们在合成里自己做 sRGB
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; // three r18x 已移除 PCFSoft，效果相同
    r.autoClear = true;
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples, depthBuffer: true, colorSpace: THREE.LinearSRGBColorSpace });
    this.rt.depthTexture = new THREE.DepthTexture(W, H, THREE.FloatType);
    // 辉光链
    this.mips = []; let w = W >> 1, h = H >> 1;
    for (let i = 0; i < 7; i++) { this.mips.push(new THREE.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), { type: THREE.HalfFloatType, depthBuffer: false })); w >>= 1; h >>= 1; }
    this.ups = this.mips.map(m => new THREE.WebGLRenderTarget(m.width, m.height, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.quad = new THREE.Mesh(new THREE.BufferGeometry(), null);
    this.quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad.frustumCulled = false;
    this.fsScene = new THREE.Scene(); this.fsScene.add(this.quad); this.fsCam = new THREE.OrthographicCamera();

    this.down = fsMat(`uniform sampler2D src; uniform vec2 texel; uniform float first; uniform float thresh;
      vec3 S(vec2 o){ return texture(src, vUv + o*texel).rgb; }
      float lum(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }
      vec3 kw(vec3 c){ return c / (1.0 + lum(c)*0.25); }
      void main(){
        vec3 a=S(vec2(-2,-2)),b=S(vec2(0,-2)),c=S(vec2(2,-2)),d=S(vec2(-1,-1)),e=S(vec2(1,-1)),f=S(vec2(-2,0)),g=S(vec2(0,0)),
             h=S(vec2(2,0)),i=S(vec2(-1,1)),j=S(vec2(1,1)),k=S(vec2(-2,2)),l=S(vec2(0,2)),m=S(vec2(2,2));
        vec3 col;
        if (first > 0.5) {
          // Karis 平均防闪点 + 软阈值
          vec3 g0=(kw(d)+kw(e)+kw(i)+kw(j))*0.5*0.25, g1=(kw(a)+kw(b)+kw(g)+kw(f))*0.125*0.25, g2=(kw(b)+kw(c)+kw(h)+kw(g))*0.125*0.25,
               g3=(kw(f)+kw(g)+kw(l)+kw(k))*0.125*0.25, g4=(kw(g)+kw(h)+kw(m)+kw(l))*0.125*0.25;
          col = g0+g1+g2+g3+g4; col *= 1.0/(1.0 - 0.25*min(lum(col), 3.0)*0.0 );
          float L = lum(col); float knee = thresh*0.6;
          float soft = clamp(L - thresh + knee, 0.0, 2.0*knee); soft = soft*soft/(4.0*knee+1e-4);
          col *= max(soft, L - thresh) / max(L, 1e-4);
        } else {
          col = (d+e+i+j)*0.125 + (a+b+g+f)*0.03125 + (b+c+h+g)*0.03125 + (f+g+l+k)*0.03125 + (g+h+m+l)*0.03125;
        }
        fragColor = vec4(max(col, 0.0), 1.0);
      }`, { src: { value: null }, texel: { value: new THREE.Vector2() }, first: { value: 0 }, thresh: { value: 1.0 } });
    this.up = fsMat(`uniform sampler2D src; uniform sampler2D low; uniform vec2 texel; uniform float w;
      void main(){
        vec3 s = texture(low, vUv + texel*vec2(-1,-1)).rgb + 2.0*texture(low, vUv + texel*vec2(0,-1)).rgb + texture(low, vUv + texel*vec2(1,-1)).rgb
               + 2.0*texture(low, vUv + texel*vec2(-1,0)).rgb + 4.0*texture(low, vUv).rgb + 2.0*texture(low, vUv + texel*vec2(1,0)).rgb
               + texture(low, vUv + texel*vec2(-1,1)).rgb + 2.0*texture(low, vUv + texel*vec2(0,1)).rgb + texture(low, vUv + texel*vec2(1,1)).rgb;
        fragColor = vec4(texture(src, vUv).rgb + s/16.0 * w, 1.0);
      }`, { src: { value: null }, low: { value: null }, texel: { value: new THREE.Vector2() }, w: { value: 1 } });
    this.comp = fsMat(`uniform sampler2D hdr; uniform sampler2D bloom; uniform float exposure, bloomK, fade, vig, sat, flash, hueKeep; uniform vec2 res; uniform vec3 lift, gain;
      vec3 RRTAndODTFit(vec3 v){ vec3 a = v*(v+0.0245786)-0.000090537; vec3 b = v*(0.983729*v+0.4329510)+0.238081; return a/b; }
      vec3 aces(vec3 c){
        const mat3 I = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777);
        const mat3 O = mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602);
        return clamp(O*RRTAndODTFit(I*c), 0.0, 1.0);
      }
      float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
      vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308, c)); }
      void main(){
        vec3 c = texture(hdr, vUv).rgb;
        vec3 b = texture(bloom, vUv).rgb;
        c = c + b*bloomK;
        c *= exposure * (1.0 + flash);
        vec2 q = vUv - 0.5; q.x *= res.x/res.y;
        c *= mix(1.0, smoothstep(1.25, 0.25, length(q)), vig);
        vec3 t = aces(c);
        // 高光保色：按亮度做一份不偏色的映射，与 ACES 各取一半（金色在亮处不发白）
        float Lc = dot(c, vec3(0.2126,0.7152,0.0722));
        float Lt = dot(aces(vec3(Lc)), vec3(0.2126,0.7152,0.0722));
        vec3 tl = c * (Lt / max(Lc, 1e-5));
        tl = tl / max(1.0, max(tl.r, max(tl.g, tl.b)));
        t = mix(t, tl, hueKeep);
        float L = dot(t, vec3(0.2126,0.7152,0.0722));
        t = mix(vec3(L), t, sat);
        t = t*gain + lift*(1.0-t);
        float Lq = dot(t, vec3(0.2126,0.7152,0.0722)); t += vec3(-0.006, 0.0, 0.014) * pow(1.0 - Lq, 6.0);
        t *= fade;
        vec3 o = srgb(clamp(t,0.0,1.0));
        o += (h12(gl_FragCoord.xy) - 0.5)/255.0;
        fragColor = vec4(o, 1.0);
      }`, { hdr: { value: null }, bloom: { value: null }, exposure: { value: 1 }, bloomK: { value: 0.6 }, fade: { value: 1 }, vig: { value: 0.35 }, sat: { value: 1.1 }, flash: { value: 0 }, hueKeep: { value: 0.65 },
      res: { value: new THREE.Vector2(W, H) }, lift: { value: new THREE.Vector3(0.0, 0.003, 0.012) }, gain: { value: new THREE.Vector3(1, 1, 1) } });
    this.params = this.comp.uniforms;
    this.bloomThresh = 1.0;
  }
  pass(mat, target) { this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.fsScene, this.fsCam); }
  render(scene, camera) {
    const r = this.renderer;
    r.setRenderTarget(this.rt); r.render(scene, camera);
    // 下采样
    let src = this.rt.texture, sw = this.W, sh = this.H;
    for (let i = 0; i < this.mips.length; i++) {
      const u = this.down.uniforms; u.src.value = src; u.texel.value.set(1 / sw, 1 / sh); u.first.value = i === 0 ? 1 : 0; u.thresh.value = this.bloomThresh;
      this.pass(this.down, this.mips[i]); src = this.mips[i].texture; sw = this.mips[i].width; sh = this.mips[i].height;
    }
    // 上采样累加
    let low = this.mips[this.mips.length - 1].texture;
    const wts = [1.0, 0.9, 0.85, 0.8, 0.75, 0.7, 0.6];
    for (let i = this.mips.length - 2; i >= 0; i--) {
      const u = this.up.uniforms; u.src.value = this.mips[i].texture; u.low.value = low; u.texel.value.set(1 / this.mips[i + 1].width, 1 / this.mips[i + 1].height); u.w.value = wts[i + 1];
      this.pass(this.up, this.ups[i]); low = this.ups[i].texture;
    }
    this.comp.uniforms.hdr.value = this.rt.texture; this.comp.uniforms.bloom.value = low;
    this.pass(this.comp, null);
  }
}
