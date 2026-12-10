// 金属反射用环境：像在太空里布了一个摄影棚——暗底 + 几块柔光（暖色大弧光、冷白长条光、碗内微弱暖反光）+ 太阳
import * as THREE from 'three';
import { NOISE } from './sky.js';

export function makeEnv(renderer, sunDir, { size = 256 } = {}) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false,
    uniforms: { sun: { value: sunDir.clone().normalize() } },
    vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: NOISE + `varying vec3 vD; uniform vec3 sun;
      float soft(float x, float a, float b){ return smoothstep(a, b, x); }
      void main(){
        vec3 d = normalize(vD);
        vec3 c = vec3(0.006, 0.008, 0.014) + vec3(0.012,0.014,0.02)*smoothstep(0.55,0.85,fbm4(d*3.0));
        vec3 warm = vec3(1.0, 0.93, 0.84), cool = vec3(0.84, 0.90, 1.0);
        // 暖色大弧光：离花轴约 55°，只占一侧方位
        float th = acos(clamp(d.z, -1.0, 1.0)); float ph = atan(d.y, d.x);
        float arc = soft(0.5 - abs(th - 0.95), 0.0, 0.18) * soft(cos(ph - 2.3), 0.15, 0.6);
        c += warm * arc * 1.6;
        // 冷白长条光：一条斜向大圆上的细带
        vec3 nA = normalize(vec3(0.35, -0.8, 0.45));
        float strip = soft(0.06 - abs(dot(d, nA)), 0.0, 0.03) * soft(dot(d, normalize(vec3(0.5,0.3,0.8))), -0.2, 0.4);
        c += cool * strip * 2.6;
        // 第二块暖光：较小的方形柔光
        float box = soft(0.25 - abs(dot(d, vec3(1,0,0)) - 0.0), 0.0, 0.1);
        vec3 bc = normalize(vec3(-0.75, -0.45, 0.5)); float bd = dot(d, bc);
        c += warm * soft(bd, 0.93, 0.97) * 1.6;
        // 碗内微弱暖反光
        c += vec3(1.0,0.6,0.28) * soft(-d.z, 0.1, 0.7) * 0.06;
        float s = max(dot(d, sun), 0.0);
        c += vec3(1.0, 0.97, 0.92) * (pow(s, 900.0)*60.0 + pow(s, 60.0)*0.35);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const scene = new THREE.Scene(); scene.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat));
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0, 0.1, 10, { size });
  pm.dispose();
  return rt.texture;
}
