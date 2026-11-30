// End-to-end interaction check: navigation, add to cart, drawer, IR toggle, demo checkout.
// node scripts/flow.mjs   (dev or preview server running; BASE overrides the URL)
import { chromium } from 'playwright';
import fs from 'node:fs';

const base = process.env.BASE || 'http://127.0.0.1:4321';
const out = process.env.OUT || 'screens/flow';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text().slice(0, 200)));
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const ok = (cond, msg) => console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`);

await page.goto(base + '/shop/');
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => window.__ironbow?.ready);
await page.waitForTimeout(1500);

// add from the grid
await page.click('.card[data-slug="red-shift"] [data-add]');
await page.waitForTimeout(300);
await shot('01-added');
ok((await page.textContent('[data-cart-count]')).trim() === '01', 'grid add updates header count');

// filter
await page.click('[data-filter="5"]');
ok((await page.locator('.card:not([hidden])').count()) === 1, 'heat filter shows one card');
await page.click('[data-filter="all"]');

// navigate to a product: the bottle should travel, not reload
const navMarker = await page.evaluate(() => (window.__marker = Math.random()));
await page.click('.card[data-slug="afterglow"] .card__link');
await page.waitForTimeout(250);
await shot('02-transition-mid');
await page.waitForTimeout(1400);
await shot('03-product');
ok((await page.evaluate(() => window.__marker)) === navMarker, 'PJAX navigation kept the page alive (canvas persisted)');
ok(page.url().endsWith('/shop/afterglow/'), 'URL updated');
ok((await page.title()).startsWith('Afterglow'), 'title updated: ' + (await page.title()));

// option + qty + add
await page.click('label.opt:nth-of-type(2)');
await page.click('[data-qty="1"]');
await page.click('.buy__btn');
await page.waitForTimeout(400);
ok((await page.textContent('[data-cart-count]')).trim() === '03', 'product add (3 pack x2) counts lines by qty');

// IR toggle on the viewer
await page.click('[data-pdp-ir]');
await page.waitForTimeout(900);
await shot('04-product-ir');
await page.click('[data-pdp-ir]');

// drawer: open, keyboard trap, escape
await page.click('[data-cart-open]');
await page.waitForTimeout(700);
await shot('05-drawer');
ok(await page.locator('.drawer.is-open').isVisible(), 'drawer opens');
await page.keyboard.press('Escape');
await page.waitForTimeout(500);
ok(!(await page.locator('.drawer.is-open').count()), 'escape closes drawer');

// global infrared
await page.click('[data-ir-toggle]');
await page.waitForTimeout(900);
await shot('06-global-ir');
await page.click('[data-ir-toggle]');

// back button
await page.goBack();
await page.waitForTimeout(1500);
ok(page.url().endsWith('/shop/'), 'back button returns to shop');

// reload persists cart
await page.reload();
await page.waitForFunction(() => window.__ironbow?.ready);
ok((await page.textContent('[data-cart-count]')).trim() === '03', 'cart persists across reload');

// checkout flow
await page.goto(base + '/checkout/');
await page.waitForFunction(() => window.__ironbow?.ready);
await page.waitForTimeout(800);
ok((await page.locator('input:not([type="radio"]), textarea').count()) === 0, 'checkout has no free-text inputs (no personal data)');
await page.click('[data-co-next="2"]');
await page.click('[data-co-next="3"]');
await page.click('[data-co-place]');
await page.waitForTimeout(600);
await shot('07-checkout-done');
ok((await page.textContent('[data-cart-count]')).trim() === '00', 'demo order empties cart');

// 404 status
const r = await page.goto(base + '/definitely-not-here/');
ok(r.status() === 404, '404 route returns status 404');

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
await browser.close();
