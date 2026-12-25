import { availableParallelism } from 'node:os';
import { chromium } from 'playwright-core';
import { changedPixels, decode, iconContrast, textContrast } from './contrast.js';
import { discover, locate, prepare, repaint, wake } from './page.js';

export const STATES = ['rest', 'hover', 'focus', 'active', 'disabled'];
export const DEFAULT_SELECTOR = 'a[href], button, [role="button"], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';

// The :not() part only adds weight, so that a site's own "transition: ... !important" loses.
const EVERY = ['', '::before', '::after', '::placeholder'].map((part) => `*:not(#_#_#_)${part}`).join(',');
const STILL = `${EVERY}{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}*{scroll-behavior:auto!important;caret-color:transparent!important}`;
const SELF = { hover: ['hover'], focus: ['focus', 'focus-visible', 'focus-within'], active: ['hover', 'active'] };
const PARENTS = { hover: ['hover'], focus: ['focus-within'], active: ['hover', 'active'] };
const SCALE = 2;
const MARGIN = 14;
// Heavy pages can load two processor cores per window.
const WORKERS = Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2)));

/** Uses a browser that is already on the computer, so nothing big is downloaded. */
export async function launch(executablePath) {
  if (executablePath) return chromium.launch({ executablePath });
  const tried = [];
  for (const options of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
    try {
      return await chromium.launch(options);
    } catch (error) {
      tried.push(String(error.message).split('\n')[0]);
    }
  }
  throw new Error(`No browser found. Install Google Chrome, run "npx playwright install chromium", or pass --browser <path>.\n  ${tried.join('\n  ')}`);
}

async function openPage(browser, url, theme, o) {
  const context = await browser.newContext({
    colorScheme: theme,
    reducedMotion: 'reduce',
    viewport: { width: o.width, height: o.height },
    deviceScaleFactor: SCALE,
    bypassCSP: true,
  });
  if (o.storage) await context.addInitScript(([key, value]) => { try { localStorage.setItem(key, value); } catch { /* storage is off */ } }, [o.storage, theme]);
  const page = await context.newPage();
  const response = await page.goto(url, { waitUntil: 'load', timeout: o.timeout });
  if (response && !response.ok()) throw new Error(`${url} answered ${response.status()}`);
  await page.evaluate(({ cls, attr, theme: name }) => {
    const root = document.documentElement;
    if (cls) root.classList.toggle(cls, name === 'dark');
    if (attr) root.setAttribute(attr, name);
  }, { cls: o.themeClass, attr: o.themeAttr, theme });
  await page.addStyleTag({ content: STILL + (o.hide.length ? `${o.hide.join(',')}{display:none!important}` : '') + (o.css || '') });
  await page.evaluate(wake);
  await page.evaluate(() => document.fonts.ready.then(() => {}));
  await page.waitForTimeout(o.wait);
  return { context, page, cdp: await context.newCDPSession(page) };
}

async function force(cdp, chain, state) {
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
  for (const [i, selector] of chain.entries()) {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    if (nodeId) await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: (i ? PARENTS : SELF)[state] || [] });
  }
}

const settle = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

async function measure(page, path, clip, shot) {
  const plan = await page.evaluate(prepare, { path, clip });
  const out = { text: null, icon: null, note: plan.skipped };
  try {
    if (plan.texts.length || plan.icons.length) {
      await page.evaluate(repaint, 'ground');
      const ground = decode(await shot(true));
      await page.evaluate(repaint, 'paint');
      const paint = decode(await shot(true));
      for (const { text, large, rects } of plan.texts) {
        const value = textContrast(paint, ground, rects, SCALE);
        const need = large ? 3 : 4.5;
        if (value !== null && (!out.text || value / need < out.text.ratio / out.text.need)) out.text = { ratio: value, need, sample: text };
      }
      for (const { rect } of plan.icons) {
        const value = iconContrast(ground, paint, rect, SCALE);
        if (value !== null && (!out.icon || value < out.icon.ratio)) out.icon = { ratio: value, need: 3 };
      }
    }
  } finally {
    await page.evaluate(repaint, 'off');
  }
  return out;
}

// Cut down, never up: 4.499 must not read as a passing 4.5.
const floor = (n) => Math.floor(n * 100) / 100;

function judge(state, cell) {
  const issues = [];
  if (state !== 'disabled') {
    if (cell.text && cell.text.ratio < cell.text.need) issues.push({ type: 'text-contrast', message: `text contrast ${floor(cell.text.ratio)}, needs ${cell.text.need}` });
    // An icon next to readable text is decoration for WCAG, so only icon-only controls fail.
    if (!cell.text && !cell.note && cell.icon && cell.icon.ratio < cell.icon.need) issues.push({ type: 'icon-contrast', message: `icon contrast ${floor(cell.icon.ratio)}, needs 3` });
  }
  if (state === 'focus' && cell.changed < 4) issues.push({ type: 'no-focus', message: 'nothing changes on keyboard focus' });
  return issues;
}

const moved = (a, b) => Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1 || Math.abs(a.width - b.width) > 1 || Math.abs(a.height - b.height) > 1;

/** Scrolls to the control and waits until late content stops pushing it around. */
async function reach(page, path) {
  let spot = await page.evaluate(locate, { path, scroll: true });
  for (let i = 0, calm = 0; spot && i < 25 && calm < 2; i++) {
    await page.waitForTimeout(80);
    const next = await page.evaluate(locate, { path, scroll: true });
    calm = next && !moved(spot.box, next.box) ? calm + 1 : 0;
    spot = next;
  }
  return spot;
}

/** A control that moves while it is measured gives false numbers, so it is measured again. */
async function captureControl(session, control, states) {
  for (let attempt = 1; ; attempt++) {
    const result = await captureOnce(session, control, states);
    if (!result.moved) return result;
    if (attempt < 3) continue;
    for (const cell of Object.values(result.cells)) Object.assign(cell, { text: null, icon: null, note: 'changes by itself', issues: [] });
    return result;
  }
}

async function captureOnce({ page, cdp }, control, states) {
  const spot = await reach(page, control.path);
  if (!spot) return { missing: true };
  const { box, scroll } = spot;
  const { width, height } = page.viewportSize();
  const x = Math.max(0, Math.floor(box.x - MARGIN));
  const y = Math.max(0, Math.floor(box.y - MARGIN));
  const clip = { x, y, width: Math.min(width, Math.ceil(box.x + box.width + MARGIN)) - x, height: Math.min(height, Math.ceil(box.y + box.height + MARGIN)) - y };
  if (clip.width < 4 || clip.height < 4) return { missing: true };
  const shot = async (fast = false) => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: fast, clip: { ...clip, x: x + scroll.x, y: y + scroll.y, scale: SCALE } });
    return Buffer.from(data, 'base64');
  };

  const cells = {};
  let rest;
  // Rest always runs: other states are compared with it.
  for (const state of STATES.filter((s) => s === 'rest' || states.includes(s))) {
    if (spot.isDisabled && state !== 'rest') continue;
    if (state === 'disabled') {
      if (!spot.canDisable) continue;
      await page.evaluate((path) => { document.querySelector(path).disabled = true; }, control.path);
    } else if (state !== 'rest') await force(cdp, spot.chain, state);
    try {
      await settle(page);
      const png = await shot();
      const image = decode(png);
      rest ??= image;
      const cell = { png, width: clip.width, height: clip.height, changed: state === 'rest' ? null : changedPixels(rest, image) };
      Object.assign(cell, await measure(page, control.path, clip, shot));
      cell.issues = judge(spot.isDisabled ? 'disabled' : state, cell);
      if (states.includes(state)) cells[state] = cell;
    } finally {
      if (state === 'disabled') await page.evaluate((path) => { document.querySelector(path).disabled = false; }, control.path);
      else if (state !== 'rest') await force(cdp, spot.chain, 'rest');
    }
    await settle(page);
    const now = await page.evaluate(locate, { path: control.path });
    if (!now) return { missing: true };
    if (moved(box, now.box)) return { cells, coveredBy: spot.coveredBy, moved: true };
  }
  return { cells, coveredBy: spot.coveredBy };
}

export async function capturePage(browser, url, options, log = () => {}) {
  const result = { url, controls: [], warnings: [] };
  const first = await openPage(browser, url, options.themes[0], options);
  try {
    const found = await first.page.evaluate(discover, { selector: options.select, max: options.max });
    Object.assign(result, { title: await first.page.title(), total: found.total, looks: found.looks });
    result.controls = found.controls.map((c) => ({ ...c, themes: {} }));
    if (found.looks > found.controls.length) result.warnings.push(`Showing ${found.controls.length} of ${found.looks} different controls. Use --max to see more.`);
  } catch (error) {
    await first.context.close();
    throw error;
  }

  // Each worker has its own window. Six controls or fewer per theme are not worth a second one.
  const perTheme = Math.max(1, Math.min(Math.floor(WORKERS / options.themes.length), Math.ceil(result.controls.length / 6)));
  const warnings = [];
  let done = 0;
  const work = async (theme, lane) => {
    const session = theme === options.themes[0] && lane === 0 ? first : await openPage(browser, url, theme, options);
    try {
      await session.cdp.send('DOM.enable');
      await session.cdp.send('CSS.enable');
      for (const [i, control] of result.controls.entries()) {
        if (i % perTheme !== lane) continue;
        const { cells, missing, coveredBy, moved: moving } = await captureControl(session, control, options.states);
        const name = control.label || control.name;
        control.themes[theme] = cells ?? {};
        if (missing) warnings.push([i, `"${name}" was not found in the ${theme} theme.`]);
        if (moving) warnings.push([i, `"${name}" keeps moving or resizing by itself in the ${theme} theme, so it was not measured.`]);
        if (coveredBy) warnings.push([i, `"${name}" is covered by ${coveredBy} in the ${theme} theme. Use --hide to remove the cover.`]);
        log(`${++done}/${result.controls.length * options.themes.length}`);
      }
    } finally {
      await session.context.close();
    }
  };
  const lanes = options.themes.flatMap((theme) => Array.from({ length: perTheme }, (_, lane) => work(theme, lane)));
  const failed = (await Promise.allSettled(lanes)).find((r) => r.status === 'rejected');
  if (failed) throw failed.reason;
  // Workers finish in any order; the report must not depend on it.
  result.warnings.push(...warnings.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])).map(([, text]) => text));
  for (const control of result.controls) control.themes = Object.fromEntries(options.themes.map((t) => [t, control.themes[t]]));
  return result;
}
