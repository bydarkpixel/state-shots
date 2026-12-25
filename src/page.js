// Functions in this file run inside the inspected page. Each one must stand alone: no imports, no outer names.

/** Finds visible controls and keeps one of each look. */
export function discover({ selector, max }) {
  const path = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      parts.unshift(`${e.localName.replace(/[^\w-]/g, '\\$&')}:nth-child(${[...e.parentElement.children].indexOf(e) + 1})`);
    }
    return ['html', ...parts].join(' > ');
  };
  const seen = new Map();
  let total = 0;
  for (const el of document.querySelectorAll(selector)) {
    if (el.localName === 'input' && el.type === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || r.right <= 0 || r.left >= innerWidth) continue;
    if (r.bottom + scrollY <= 0) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true })) continue;
    total++;
    const s = getComputedStyle(el);
    const key = [el.localName, el.type, el.className?.baseVal ?? el.className, el.disabled, s.color, s.backgroundColor, s.backgroundImage,
      s.borderColor, s.borderRadius, s.fontSize, s.fontWeight].join('|');
    const twin = seen.get(key);
    if (twin) { twin.count++; continue; }
    const label = (el.getAttribute('aria-label') || el.innerText || el.value || el.placeholder || el.title || el.name || '').replace(/\s+/g, ' ').trim();
    const classes = String(el.className?.baseVal ?? el.className ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
    seen.set(key, {
      path: path(el),
      label: label.slice(0, 60),
      name: el.localName + (el.id ? `#${el.id}` : '') + classes.map((c) => `.${c}`).join(''),
      count: 1,
    });
  }
  return { total, looks: seen.size, controls: [...seen.values()].slice(0, max) };
}

/** Walks down the page so that lazy content and scroll reveals appear. */
export async function wake() {
  const root = document.scrollingElement;
  for (let i = 0; i < 60 && root.scrollTop + innerHeight < root.scrollHeight - 1; i++) {
    root.scrollTo({ top: root.scrollTop + innerHeight * 0.8, behavior: 'instant' });
    await new Promise((done) => setTimeout(done, 60));
  }
  root.scrollTo({ top: 0, behavior: 'instant' });
}

export function locate({ path, scroll = false }) {
  const el = document.querySelector(path);
  if (!el) return null;
  if (scroll) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  const r = el.getBoundingClientRect();
  const x = Math.min(innerWidth - 1, Math.max(0, r.x + r.width / 2));
  const y = Math.min(innerHeight - 1, Math.max(0, r.y + r.height / 2));
  const top = document.elementFromPoint(x, y);
  const blocked = top && getComputedStyle(el).pointerEvents !== 'none' && !el.contains(top) && !top.contains(el)
    && ![...(el.labels || [])].some((label) => label.contains(top));
  const chain = [];
  for (let e = el, parts = path.split(' > '); e; e = e.parentElement) { chain.push(parts.join(' > ')); parts.pop(); }
  return {
    box: { x: r.x, y: r.y, width: r.width, height: r.height },
    scroll: { x: scrollX, y: scrollY },
    coveredBy: blocked ? top.localName + (top.id ? `#${top.id}` : '') + (top.classList[0] ? `.${top.classList[0]}` : '') : null,
    canDisable: 'disabled' in el && !el.disabled,
    isDisabled: Boolean(el.disabled) || el.getAttribute('aria-disabled') === 'true',
    chain,
  };
}

/**
 * Prepares contrast measuring for one control and returns what to measure.
 * Text is repainted through the CSS Custom Highlight API, so the page markup stays as it is.
 */
export function prepare({ path, clip }) {
  const el = document.querySelector(path);
  const box = el.getBoundingClientRect();
  const cut = (a, b) => {
    const x = Math.max(a.x, b.x);
    const y = Math.max(a.y, b.y);
    return { x, y, width: Math.min(a.x + a.width, b.x + b.width) - x, height: Math.min(a.y + a.height, b.y + b.height) - y };
  };
  const real = (r) => r.width >= 2 && r.height >= 2;
  const local = (r) => ({ x: r.x - clip.x, y: r.y - clip.y, width: r.width, height: r.height });
  const opacity = (from) => {
    let value = 1;
    for (let e = from; e; e = e === el ? null : e.parentElement) value *= Number(getComputedStyle(e).opacity);
    return value;
  };
  const visiblePart = (rect, from) => {
    let r = cut(rect, clip);
    for (let e = from; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.overflow !== 'visible' || s.clipPath !== 'none' || s.clip !== 'auto') {
        const b = e.getBoundingClientRect();
        r = cut(r, b);
        if (s.clip !== 'auto' && b.width <= 1) r.width = 0;
      }
    }
    return r;
  };
  const isLarge = (s) => parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700);
  const state = { field: null, rules: [], icons: [] };
  const texts = [];
  let skipped = null;

  const isField = ['input', 'select', 'textarea'].includes(el.localName);
  const isTick = isField && ['checkbox', 'radio', 'range', 'color', 'file', 'image'].includes(el.type);
  if (isField && !isTick) {
    const s = getComputedStyle(el);
    const hint = !el.value && el.placeholder ? getComputedStyle(el, '::placeholder') : null;
    // Floating labels hide the placeholder on purpose until the field is in focus.
    const hidden = hint && (Number(hint.opacity) < 0.05 || /[,/]\s*0\)$/.test(hint.color));
    if (el.value || (hint && !hidden)) {
      state.field = { el, style: el.getAttribute('style'), color: hint ? hint.color : s.webkitTextFillColor, opacity: hint ? hint.opacity : 1 };
      const pad = (side) => parseFloat(s[`padding${side}`]) + parseFloat(s[`border${side}Width`]);
      const inner = { x: box.x + pad('Left'), y: box.y + pad('Top'), width: box.width - pad('Left') - pad('Right'), height: box.height - pad('Top') - pad('Bottom') };
      if (el.localName === 'textarea') inner.height = Math.min(inner.height, parseFloat(s.fontSize) * 1.2);
      const band = { ...inner, y: inner.y + inner.height * 0.3, height: inner.height * 0.4 };
      texts.push({ text: (el.value || el.placeholder).slice(0, 40), large: isLarge(s), rects: [local(cut(band, clip))].filter(real) });
    }
  }

  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  if (!isField) {
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.data.replace(/\s+/g, ' ').trim();
      const holder = node.parentElement;
      if (!text.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').trim() || holder.closest('svg, script, style, noscript, option')) continue;
      if (!holder.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true }) || opacity(holder) < 0.05) continue;
      const s = getComputedStyle(holder);
      const range = new Range();
      range.selectNodeContents(node);
      // The middle band of each line avoids underlines and rounding at the edges.
      const rects = [...range.getClientRects()]
        .map((r) => visiblePart({ x: r.x, y: r.y + r.height * 0.3, width: r.width, height: r.height * 0.4 }, holder))
        .filter(real).map(local);
      if (!rects.length) continue;
      const clipped = (() => {
        for (let e = holder; e; e = e === el ? null : e.parentElement) if (getComputedStyle(e).backgroundClip.includes('text')) return true;
        return false;
      })();
      if (clipped) { skipped = 'gradient text'; continue; }
      const name = `state-shots-${state.rules.length}`;
      CSS.highlights.set(name, new Highlight(range));
      state.rules.push({ name, color: s.webkitTextFillColor });
      texts.push({ text: text.slice(0, 40), large: isLarge(s), rects });
    }
  }

  const icons = [];
  for (const svg of el.localName === 'svg' ? [el] : el.querySelectorAll('svg')) {
    if (svg.parentElement.closest('svg') || !svg.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true }) || opacity(svg) < 0.05) continue;
    const r = visiblePart(svg.getBoundingClientRect(), svg.parentElement);
    if (!real(r) || r.width > 64 || r.height > 64) continue;
    icons.push({ rect: local(r) });
    state.icons.push({ svg, style: svg.getAttribute('style') });
  }
  window.__stateShots = state;
  return { texts, icons, skipped };
}

/** Switches the repainting. mode: "ground" (no text), "paint" (text colour as boxes, no icons), "off". */
export function repaint(mode) {
  const state = window.__stateShots;
  let sheet = document.getElementById('state-shots-paint');
  if (!sheet) {
    sheet = document.createElement('style');
    sheet.id = 'state-shots-paint';
    document.head.append(sheet);
  }
  const restore = (el, style) => (style === null ? el.removeAttribute('style') : el.setAttribute('style', style));
  if (state.field) {
    const { el, style, color, opacity } = state.field;
    restore(el, style);
    el.toggleAttribute('data-state-shots-field', mode !== 'off');
    if (mode !== 'off') {
      for (const p of ['color', '-webkit-text-fill-color']) el.style.setProperty(p, 'transparent', 'important');
      if (mode === 'paint') {
        const layer = `color-mix(in srgb, ${color} ${Number(opacity) * 100}%, transparent)`;
        el.style.setProperty('box-shadow', `inset 0 0 0 9999px ${layer}`, 'important');
      }
    }
  }
  for (const { svg, style } of state.icons) {
    restore(svg, style);
    if (mode === 'paint') svg.style.setProperty('visibility', 'hidden', 'important');
  }
  sheet.textContent = mode === 'off' ? '' : '[data-state-shots-field]::placeholder{color:transparent!important}'
    + state.rules.map(({ name, color }) => `::highlight(${name}){color:transparent;-webkit-text-fill-color:transparent;text-shadow:none;background-color:${mode === 'paint' ? color : 'transparent'}}`).join('');
  if (mode === 'off') {
    for (const { name } of state.rules) CSS.highlights.delete(name);
    delete window.__stateShots;
  }
}
