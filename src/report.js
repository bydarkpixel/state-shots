const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const NAMES = { rest: 'Rest', hover: 'Hover', focus: 'Focus', active: 'Pressed', disabled: 'Disabled' };
// Cut down, never up: 4.499 must not read as a passing 4.5.
const short = (n) => (Math.floor(n * 10) / 10).toFixed(1);

function badge(kind, m, exempt) {
  if (!m) return '';
  const bad = m.ratio < m.need;
  const cls = exempt || (kind === 'icon' && m.beside) ? 'info' : bad ? 'bad' : 'good';
  return `<span class="tag ${cls}" title="${kind} contrast, needs ${m.need}">${kind === 'icon' ? 'icon' : 'Aa'} ${short(m.ratio)}${cls === 'bad' ? ' ✕' : ''}</span>`;
}

function cellHtml(cell, state) {
  if (!cell) return '<td class="none">not available</td>';
  const icon = cell.icon && { ...cell.icon, beside: Boolean(cell.text || cell.note) };
  const tags = [
    badge('text', cell.text, state === 'disabled'),
    badge('icon', icon, state === 'disabled'),
    cell.note ? `<span class="tag info">${esc(cell.note)}: check by eye</span>` : '',
    cell.issues.some((i) => i.type === 'no-focus') ? '<span class="tag bad">no focus style ✕</span>' : '',
    state === 'hover' && cell.changed === 0 ? '<span class="tag info">same as rest</span>' : '',
  ].join('');
  return `<td class="${cell.issues.length ? 'fail' : ''}"><img src="${esc(cell.file)}" width="${cell.width}" height="${cell.height}" alt="${NAMES[state]}"><div class="tags">${tags}</div></td>`;
}

function pageHtml(page, { themes, states }) {
  const rows = page.controls.map((c) => {
    const failing = Object.values(c.themes).some((t) => Object.values(t).some((cell) => cell.issues.length));
    return themes.map((theme, i) => `<tr class="${failing ? 'has-issue' : 'clean'} ${i ? '' : 'first'}">${i ? '' : `<th scope="row" rowspan="${themes.length}"><b>${esc(c.label || '(no text)')}</b><code title="${esc(c.path)}">${esc(c.name)}</code>${c.count > 1 ? `<small>${c.count} like this</small>` : ''}</th>`}<td class="theme">${theme}</td>${states.map((s) => cellHtml(c.themes[theme]?.[s], s)).join('')}</tr>`).join('');
  }).join('');
  return `<section><h2>${esc(page.title || page.url)}</h2><p class="url">${esc(page.url)}</p>
${page.warnings.length ? `<ul class="warn">${page.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
<div class="scroll"><table><thead><tr><th>Control</th><th>Theme</th>${states.map((s) => `<th>${NAMES[s]}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

export function renderReport(data) {
  const { problems, controls } = data.summary;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>state-shots report</title><style>
:root{color-scheme:light;--line:#dcdfe3;--ink:#16191d;--soft:#59616b}
*{box-sizing:border-box}body{margin:0;padding:32px;background:#f4f5f6;color:var(--ink);font:14px/1.45 ui-sans-serif,system-ui,sans-serif}
h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:32px 0 0}p{margin:0}.url,.lead{color:var(--soft)}.url{overflow-wrap:anywhere}
label{display:inline-flex;gap:8px;align-items:center;margin-top:12px;cursor:pointer}
.scroll{overflow-x:auto;margin-top:14px;border:1px solid var(--line);border-radius:10px;background:#fff}
table{border-collapse:collapse;min-width:100%}th,td{padding:12px;text-align:left;vertical-align:top}thead th{font-size:12px;color:var(--soft);font-weight:600;border-bottom:1px solid var(--line);white-space:nowrap}
tr.first>*{border-top:1px solid var(--line)}tbody tr.first:first-child>*{border-top:0}
tbody th{width:210px;min-width:170px;font-weight:400}tbody th b{display:block;overflow-wrap:anywhere}code{display:block;font-size:11px;color:var(--soft);overflow-wrap:anywhere;margin-top:2px}small{color:var(--soft)}
.theme,.none{color:var(--soft);font-size:12px}img{display:block;max-width:260px;height:auto;border:1px solid var(--line);border-radius:6px}
.fail img{outline:2px solid #c5221f;outline-offset:1px}.tags{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px;max-width:260px}
.tag{font-size:12px;padding:1px 7px;border-radius:5px;font-variant-numeric:tabular-nums;white-space:nowrap}.good{background:#e2f3e7;color:#14562b}.bad{background:#fbe3e1;color:#97150f;font-weight:600}.info{background:#eceef0;color:#474e57}
.warn{margin:12px 0 0;padding:10px 12px 10px 28px;background:#fff4d6;border-radius:8px;color:#5b4300}
body:has(#only:checked) tr.clean{display:none}
</style></head><body><h1>state-shots</h1><p class="lead">${controls} controls checked, ${problems ? `<b>${problems} with problems</b>` : 'no problems found'}. ${esc(data.createdAt.slice(0, 10))}, ${data.options.width}px wide.</p>
<label><input type="checkbox" id="only"> Only show controls with problems</label>
${data.pages.map((p) => pageHtml(p, data.options)).join('')}</body></html>`;
}
