// 程序化贴图：各向异性方向图（放射 / 同心拉丝）、珍珠纹（车削纹）法线、日内瓦纹法线
import * as THREE from 'three';

function canvasTex(size, fn, { srgb = false, repeat = false } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d'); const img = ctx.createImageData(size, size); const d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, g, b] = fn((x + 0.5) / size, (y + 0.5) / size); const i = (y * size + x) * 4;
    d[i] = r * 255; d[i + 1] = g * 255; d[i + 2] = b * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.flipY = false;
  return t;
}

// 覆盖 [-1,1]^2 的方向图：mode 'radial' 放射纹，'circ' 同心车削纹
export function anisoMap(mode, size = 512) {
  return canvasTex(size, (u, v) => {
    const x = u * 2 - 1, y = v * 2 - 1; let a = Math.atan2(y, x); if (mode === 'circ') a += Math.PI / 2;
    return [Math.cos(a) * 0.5 + 0.5, Math.sin(a) * 0.5 + 0.5, 1];
  });
}

// 从高度函数生成法线贴图（可平铺）
function normalFromHeight(size, h, strength, repeat = true) {
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = h(x / size, y / size);
  const at = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  return canvasTex(size, (u, v) => {
    const x = Math.floor(u * size), y = Math.floor(v * size);
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const n = new THREE.Vector3(-dx, -dy, 1).normalize();
    return [n.x * 0.5 + 0.5, n.y * 0.5 + 0.5, n.z * 0.5 + 0.5];
  }, { repeat });
}

// 珍珠纹：错落叠放的小圆，每个圆里是同心车削细纹
export function perlageNormal(size = 512) {
  const cells = 8; const pts = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) pts.push([(i + 0.5 + (j % 2) * 0.5) / cells, (j + 0.5) / cells, j * cells + i]);
  return normalFromHeight(size, (u, v) => {
    let best = null;
    // 后画的盖住先画的：按序号取最上面那个覆盖到的圆
    for (const [cx, cy, k] of pts) for (const ox of [-1, 0, 1]) for (const oy of [-1, 0, 1]) {
      const dx = u - cx - ox, dy = v - cy - oy; const r = Math.hypot(dx, dy);
      if (r < 0.62 / cells && (!best || k > best.k)) best = { r, k };
    }
    if (!best) return 0;
    return 0.5 + 0.5 * Math.sin(best.r * cells * 90) - best.r * cells * 0.6;
  }, 1.4);
}

// 日内瓦纹：平行的宽条，每条呈弧面
export function cotesNormal(size = 512) {
  return normalFromHeight(size, (u, v) => { const k = (u * 6) % 1; return Math.sqrt(Math.max(0, 1 - (2 * k - 1) ** 2)) * 0.6; }, 6);
}
