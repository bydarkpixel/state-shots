import { readFileSync } from 'node:fs';
import { hasIssues } from './cells.js';
import { roundDown } from './contrast.js';
import { isIconDecorative, isTooFaint } from './find-issues.js';

const STATE_TITLES = { rest: 'Rest', hover: 'Hover', focus: 'Focus', active: 'Pressed', disabled: 'Disabled' };

export function renderReport({ createdAt, options, summary, pages }) {
    const css = readFileSync(new URL('./report.css', import.meta.url), 'utf8');
    const problems = summary.problems > 0 ? `<b>${summary.problems} with problems</b>` : 'no problems found';
    const unchecked = summary.unchecked > 0 ? `, <b>${summary.unchecked} could not be checked</b>` : '';
    const date = createdAt.slice(0, 10);

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>state-shots report</title>
<style>
${css}</style>
</head>
<body>
<h1>state-shots</h1>
<p class="lead">${summary.controls} controls found, ${problems}${unchecked}. ${date}, ${options.width}px wide.</p>
<label><input type="checkbox" id="only-problems"> Only show controls with problems</label>
${pages.map((page) => renderPage(page, options)).join('\n')}
</body>
</html>
`;
}

function renderPage(page, { themes, states }) {
    const stateHeaders = states.map((state) => `<th>${STATE_TITLES[state]}</th>`).join('');
    const rows = page.controls.map((control) => renderControl(control, themes, states)).join('\n');

    return `<section>
<h2>${escapeHtml(page.title || page.url)}</h2>
<p class="url">${escapeHtml(page.url)}</p>
${renderWarnings(page.warnings)}
<div class="scroll">
<table>
<thead><tr><th>Control</th><th>Theme</th>${stateHeaders}</tr></thead>
<tbody>
${rows}
</tbody>
</table>
</div>
</section>`;
}

function renderWarnings(warnings) {
    if (warnings.length === 0) {
        return '';
    }

    return `<ul class="warn">${warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('')}</ul>`;
}

/** One row for each theme. The first row also holds the name of the control. */
function renderControl(control, themes, states) {
    return themes
        .map((theme, index) => {
            const isFirst = index === 0;
            const cells = states.map((state) => renderCell(control.themes[theme]?.[state], state)).join('\n');

            const classes = [hasIssues(control) ? '' : 'clean', isFirst ? 'first' : ''].filter(Boolean).join(' ');

            return `<tr class="${classes}">
${isFirst ? renderControlName(control, themes.length) : ''}
<td class="theme">${theme}</td>
${cells}
</tr>`;
        })
        .join('\n');
}

function renderControlName(control, rowCount) {
    const count = control.count > 1 ? `<small>${control.count} like this</small>` : '';

    return `<th scope="row" rowspan="${rowCount}">
<b>${escapeHtml(control.label || '(no text)')}</b>
<code title="${escapeHtml(control.path)}">${escapeHtml(control.name)}</code>
${count}
</th>`;
}

function renderCell(cell, state) {
    if (!cell) {
        return '<td class="none">not available</td>';
    }

    return `<td${cell.issues.length > 0 ? ' class="fail"' : ''}>
<img src="${escapeHtml(cell.file)}" width="${cell.width}" height="${cell.height}" alt="${STATE_TITLES[state]}">
<div class="tags">${renderTags(cell, state)}</div>
</td>`;
}

function renderTags(cell, state) {
    const isExempt = state === 'disabled';
    const tags = [];

    if (cell.text) {
        tags.push(renderContrastTag('text', 'Aa', cell.text, isExempt));
    }

    if (cell.icon) {
        tags.push(renderContrastTag('icon', 'icon', cell.icon, isExempt || isIconDecorative(cell)));
    }

    if (cell.note) {
        tags.push(renderTag('info', `${escapeHtml(cell.note)}: check by eye`));
    }

    if (cell.issues.some(({ type }) => type === 'no-focus')) {
        tags.push(renderTag('bad', 'no focus style ✕'));
    }

    if (state === 'hover' && cell.changed === 0) {
        tags.push(renderTag('info', 'same as rest'));
    }

    return tags.join('');
}

function renderContrastTag(kind, title, contrast, isExempt) {
    const text = `${title} ${roundDown(contrast.ratio, 1).toFixed(1)}`;
    const hint = `${kind} contrast, needs ${contrast.need}`;

    if (isExempt) {
        return renderTag('info', text, hint);
    }

    return isTooFaint(contrast) ? renderTag('bad', `${text} ✕`, hint) : renderTag('good', text, hint);
}

function renderTag(tone, html, hint) {
    return `<span class="tag ${tone}"${hint ? ` title="${hint}"` : ''}>${html}</span>`;
}

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}
