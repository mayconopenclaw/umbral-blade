import { chromium } from 'playwright';

const variants = [
  { name: 'default', args: [] },
  { name: 'egl', args: ['--use-gl=egl', '--ignore-gpu-blocklist'] },
  { name: 'angle-gl', args: ['--use-angle=gl', '--ignore-gpu-blocklist'] },
  { name: 'angle-vulkan', args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-features=Vulkan'] },
];

for (const v of variants) {
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: v.args });
    const page = await browser.newPage();
    await page.goto('about:blank');
    const info = await page.evaluate(() => {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return 'no-webgl';
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? `${gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)} | ${gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)}` : 'no-info';
    });
    console.log(v.name, '->', info);
  } catch (e) {
    console.log(v.name, 'FAILED', String(e).slice(0, 160));
  } finally {
    await browser?.close();
  }
}
