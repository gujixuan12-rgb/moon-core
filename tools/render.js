// 逐帧出片：node tools/render.js <页面，如 src/moon.html> <输出.mp4 或 帧目录> [--frames 1.0,2.5] [--from 秒] [--to 秒]
//   [--size 1920x1080] [--fps 60] [--q 查询串，如 "lo=1"] [--crf 14] [--jpg]
//   [--browser chromium|chrome|msedge]（默认 chromium = Playwright 自带；也可用环境变量 MOON_BROWSER）
// 页面须提供 window.FILM = { fps, duration, seek(t) }（seek 可返回 Promise），就绪后置 window.READY = true。
// Frame-by-frame renderer: loads the page in headless Chromium, seeks to each frame time, screenshots, pipes to ffmpeg.
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.bin': 'application/octet-stream' };
const args = process.argv.slice(2), page0 = args[0], out = args[1];
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };

(async () => {
  const srv = http.createServer((q, s) => {
    const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}/`;
  // GPU 参数：macOS 走 Metal；其他平台用默认后端，没有 GPU 时退回 SwiftShader（能出片，但慢很多）
  const gpuArgs = ['--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--disable-features=GpuWatchdog', '--enable-unsafe-swiftshader'];
  if (process.platform === 'darwin') gpuArgs.push('--use-angle=metal');
  const channel = opt('--browser') || process.env.MOON_BROWSER || 'chromium';
  const browser = await chromium.launch({ channel: channel === 'chromium' ? undefined : channel, headless: true, args: gpuArgs });
  const [VW, VH] = (opt('--size') || '1920x1080').split('x').map(Number);
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('console', m => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warning' || t.startsWith('[log]')) console.log('[页面]', t.slice(0, 600)); });
  page.on('pageerror', e => console.log('[页面错误]', e.message.slice(0, 800)));
  const fpsQ = opt('--fps') ? `fps=${opt('--fps')}&` : '';
  await page.goto(base + page0 + `?w=${VW}&h=${VH}&${fpsQ}${opt('--q') || ''}`, { waitUntil: 'load' });
  await page.waitForFunction('window.READY === true', null, { timeout: 180000, polling: 200 });
  const info = await page.evaluate(() => ({ fps: FILM.fps, duration: FILM.duration }));
  const fps = +(opt('--fps') || info.fps);
  console.log('帧率', fps, '| 时长', info.duration);
  const clip = { x: 0, y: 0, width: VW, height: VH };
  const jpg = args.includes('--jpg');
  if (opt('--frames')) {
    fs.mkdirSync(out, { recursive: true });
    for (const t of opt('--frames').split(',').map(Number)) {
      const t0 = Date.now();
      await page.evaluate(t => FILM.seek(t), t);
      await page.screenshot({ path: path.join(out, `t${t.toFixed(2).padStart(6, '0')}.${jpg ? 'jpg' : 'png'}`), clip, type: jpg ? 'jpeg' : 'png', quality: jpg ? 92 : undefined });
      console.log(`t=${t} ${Date.now() - t0}ms`);
    }
  } else {
    const from = +(opt('--from') || 0), to = +(opt('--to') || info.duration);
    const n = Math.round((to - from) * fps);
    const ff = spawn(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', jpg ? 'mjpeg' : 'png', '-i', '-',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', opt('--crf') || '14', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const t0 = Date.now();
    for (let i = 0; i < n; i++) {
      await page.evaluate(t => FILM.seek(t), from + i / fps);
      const buf = await page.screenshot({ clip, type: jpg ? 'jpeg' : 'png', quality: jpg ? 95 : undefined });
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
      if (i % 120 === 0) console.log(`  ${i}/${n}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    ff.stdin.end(); await new Promise(r => ff.on('close', r));
    const s = (Date.now() - t0) / 1000;
    console.log(`共 ${n} 帧，用时 ${s.toFixed(1)} 秒，每帧 ${(s / n * 1000).toFixed(0)} 毫秒 -> ${out}`);
  }
  await browser.close(); srv.close();
})().catch(e => { console.error('出错:', e.message); process.exit(1); });
