// 检查无头浏览器里的 WebGL2 能力（GPU 型号、浮点渲染目标等）：node tools/gpu-check.js [--browser chrome]
// Prints the WebGL2 renderer / capabilities seen by headless Chromium.
const path = require('path');
const { chromium } = require('playwright');
const args = process.argv.slice(2); const i = args.indexOf('--browser');
const channel = (i >= 0 ? args[i + 1] : process.env.MOON_BROWSER) || 'chromium';
(async () => {
  const gpuArgs = ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];
  if (process.platform === 'darwin') gpuArgs.push('--use-angle=metal');
  const b = await chromium.launch({ channel: channel === 'chromium' ? undefined : channel, headless: true, args: gpuArgs });
  const p = await b.newPage();
  await p.goto('file://' + path.join(__dirname, 'gpu-check.html'));
  console.log(await p.evaluate(() => window.INFO));
  await b.close();
})();
