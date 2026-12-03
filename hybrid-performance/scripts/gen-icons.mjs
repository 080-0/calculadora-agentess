// Gera os ícones PNG da PWA a partir de public/icons/favicon.svg usando o Chromium do Playwright.
import { createRequire } from 'node:module';
const require = createRequire(process.env.PW_PATH ? process.env.PW_PATH + '/' : import.meta.url);
const { chromium } = require('playwright');
import { readFileSync } from 'node:fs';
const svg = readFileSync(new URL('../public/icons/favicon.svg', import.meta.url), 'utf8');
const out = (n) => new URL(`../public/icons/${n}`, import.meta.url).pathname;
const browser = await chromium.launch();
const page = await browser.newPage();
async function render(size, file, { maskable = false, square = false } = {}) {
  await page.setViewportSize({ width: size, height: size });
  const inner = maskable
    ? `<div style="width:${size}px;height:${size}px;background:#0b0b0c;display:flex;align-items:center;justify-content:center"><div style="width:${size * 0.8}px;height:${size * 0.8}px">${svg}</div></div>`
    : square ? `<div style="width:${size}px;height:${size}px;background:#0b0b0c">${svg.replace('rx="112"', 'rx="0"')}</div>` : svg;
  await page.setContent(`<html><body style="margin:0;background:transparent">${inner}<style>svg{width:100%;height:100%;display:block}</style></body></html>`);
  await page.screenshot({ path: out(file), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}
await render(192, 'icon-192.png');
await render(512, 'icon-512.png');
await render(512, 'icon-512-maskable.png', { maskable: true });
await render(180, 'apple-touch-icon.png', { square: true });
await browser.close();
console.log('ícones gerados');
