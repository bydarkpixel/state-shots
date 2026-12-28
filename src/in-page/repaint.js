/**
 * Adds functions to the inspected page that repaint one control for measuring its contrast.
 * Text is repainted through the CSS Custom Highlight API, so the markup of the page stays as it is.
 * The browser gets this function as text, so it must not use anything from outside.
 */
export function installRepaintTools() {
    const FIELDS = ['input', 'select', 'textarea'];
    const FIELD_TYPES_WITHOUT_TEXT = ['checkbox', 'radio', 'range', 'color'];
    const BUTTON_TYPES = ['submit', 'reset', 'button'];
    const DEFAULT_BUTTON_LABELS = { submit: 'Submit', reset: 'Reset' };
    const DATE_TYPES = ['date', 'datetime-local', 'month', 'week', 'time'];

    // Nothing tells where these fields have their text, or which colours it has.
    const FIELDS_FOR_THE_EYE = '[type="file"], [type="image"], select[multiple], select[size]:not([size="1"])';

    const LONGEST_SAMPLE = 40;
    const LARGEST_ICON = 64;
    const FAINTEST_OPACITY = 0.05;
    const STYLE_ID = 'state-shots-paint';
    const FIELD_ATTRIBUTE = 'data-state-shots-field';

    let prepared = { field: null, highlights: [], icons: [] };

    /** Finds the texts and icons of a control and returns where they are inside the clip. */
    function prepareRepaint({ selector, clip }) {
        const control = document.querySelector(selector);
        const field = findFieldText(control, clip);
        const { texts, hasGradientText } = findTexts(control, clip);
        const icons = findIcons(control, clip);

        prepared = {
            field: field?.repaint ?? null,
            highlights: texts.map(({ range, color }, index) => ({ name: `state-shots-${index}`, range, color })),
            icons: icons.map(({ element }) => ({ element, style: element.getAttribute('style') })),
        };

        for (const { name, range } of prepared.highlights) {
            CSS.highlights.set(name, new Highlight(range));
        }

        return {
            texts: [field, ...texts].filter(Boolean).map(({ sample, isLarge, rects }) => ({ sample, isLarge, rects })),
            icons: icons.map(({ rect }) => rect),
            note: getNote({ control, hasGradientText, hasTargets: Boolean(field) || texts.length + icons.length > 0 }),
        };
    }

    /** Says why the numbers do not tell everything about the control. */
    function getNote({ control, hasGradientText, hasTargets }) {
        if (hasGradientText) {
            return 'gradient text';
        }

        const canBeEmpty =
            isField(control) && !control.matches(FIELDS_FOR_THE_EYE) && !BUTTON_TYPES.includes(control.type);

        // A picture or an icon font. An empty field has nothing to read.
        return hasTargets || canBeEmpty ? null : 'not measured';
    }

    /** The text on the screen. Some fields show one although their value is empty. */
    function getFieldText(field) {
        if (field.localName === 'select') {
            return field.selectedOptions[0]?.label ?? '';
        }

        if (DATE_TYPES.includes(field.type)) {
            return field.value || `empty ${field.type}`;
        }

        if (field.type in DEFAULT_BUTTON_LABELS && !field.hasAttribute('value')) {
            return DEFAULT_BUTTON_LABELS[field.type];
        }

        return field.value || field.placeholder || '';
    }

    /** The text of a form field. It has no text nodes, so CSS colours are used. */
    function findFieldText(control, clip) {
        if (!isField(control) || FIELD_TYPES_WITHOUT_TEXT.includes(control.type)) {
            return null;
        }

        const text = getFieldText(control);

        if (text === '' || control.matches(FIELDS_FOR_THE_EYE)) {
            return null;
        }

        const color = getFieldTextColor(control);

        // Floating labels hide the placeholder or the empty date on purpose until the field is in focus.
        if (!control.value && isInvisible(color)) {
            return null;
        }

        const style = getComputedStyle(control);
        const line = getFirstLine(control, style);
        const textLine = BUTTON_TYPES.includes(control.type) ? narrowToText(line, text, style) : line;
        const rect = intersect(getMiddleBand(textLine), clip);

        return {
            sample: text.slice(0, LONGEST_SAMPLE),
            isLarge: isLargeText(style),
            rects: [rect].filter(isMeasurable).map((visible) => toClip(visible, clip)),
            repaint: {
                element: control,
                style: control.getAttribute('style'),
                ...color,
            },
        };
    }

    function getFieldTextColor(field) {
        if (!field.matches(':placeholder-shown')) {
            return { color: getComputedStyle(field).webkitTextFillColor, opacity: 1 };
        }

        const { color, opacity } = getComputedStyle(field, '::placeholder');

        return { color, opacity: Number(opacity) };
    }

    function findTexts(control, clip) {
        const texts = [];
        let hasGradientText = false;

        for (const node of isField(control) ? [] : listReadableTextNodes(control)) {
            const parent = node.parentElement;
            const range = new Range();
            range.selectNodeContents(node);

            const rects = [...range.getClientRects()]
                .map((rect) => getVisiblePart(getMiddleBand(rect), parent, clip))
                .filter(isMeasurable);

            if (rects.length === 0) {
                continue;
            }

            if (isGradientText(parent, control)) {
                hasGradientText = true;
                continue;
            }

            const style = getComputedStyle(parent);

            texts.push({
                sample: collapseSpaces(node.data).slice(0, LONGEST_SAMPLE),
                isLarge: isLargeText(style),
                rects: rects.map((rect) => toClip(rect, clip)),
                range,
                color: style.webkitTextFillColor,
            });
        }

        return { texts, hasGradientText };
    }

    function listReadableTextNodes(control) {
        const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
        const nodes = [];

        while (walker.nextNode()) {
            nodes.push(walker.currentNode);
        }

        return nodes.filter((node) => {
            const withoutEmoji = node.data.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '');
            const parent = node.parentElement;

            return (
                withoutEmoji.trim() !== '' &&
                !parent.closest('svg, script, style, noscript, option') &&
                isShown(parent, control)
            );
        });
    }

    function findIcons(control, clip) {
        const candidates = control.localName === 'svg' ? [control] : [...control.querySelectorAll('svg')];

        return candidates
            .filter((element) => !element.parentElement.closest('svg') && isShown(element, control))
            .map((element) => ({
                element,
                rect: getVisiblePart(element.getBoundingClientRect(), element.parentElement, clip),
            }))
            .filter(({ rect }) => isMeasurable(rect) && rect.width <= LARGEST_ICON && rect.height <= LARGEST_ICON)
            .map(({ element, rect }) => ({ element, rect: toClip(rect, clip) }));
    }

    function isField(control) {
        return FIELDS.includes(control.localName);
    }

    function isShown(element, control) {
        if (!element.checkVisibility({ visibilityProperty: true })) {
            return false;
        }

        const opacity = listUpTo(element, control).reduce(
            (total, current) => total * Number(getComputedStyle(current).opacity),
            1,
        );

        return opacity >= FAINTEST_OPACITY;
    }

    function isGradientText(element, control) {
        return listUpTo(element, control).some((current) => getComputedStyle(current).backgroundClip.includes('text'));
    }

    /** The element, its parents and the control itself. */
    function listUpTo(element, control) {
        const elements = [element];

        while (elements.at(-1) !== control) {
            elements.push(elements.at(-1).parentElement);
        }

        return elements;
    }

    function isInvisible({ color, opacity }) {
        const hasZeroAlpha = /^rgba\(.*,\s*0\)$|\/\s*0\)$/.test(color);

        return opacity < FAINTEST_OPACITY || hasZeroAlpha;
    }

    /** WCAG calls text large from 24px, or from 18.66px if it is bold. */
    function isLargeText(style) {
        const size = parseFloat(style.fontSize);

        return size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    }

    function collapseSpaces(text) {
        return text.replace(/\s+/g, ' ').trim();
    }

    /** Where the text of a field starts: the field without its borders and padding. */
    function getFirstLine(field, style) {
        const box = field.getBoundingClientRect();
        const inset = (side) => parseFloat(style[`padding${side}`]) + parseFloat(style[`border${side}Width`]);
        const height = box.height - inset('Top') - inset('Bottom');

        return {
            x: box.x + inset('Left'),
            y: box.y + inset('Top'),
            width: box.width - inset('Left') - inset('Right'),
            height: field.localName === 'textarea' ? Math.min(height, parseFloat(style.fontSize) * 1.2) : height,
        };
    }

    /** Leaves out the space beside a button label. The background there does not matter. */
    function narrowToText(line, text, style) {
        const canvas = document.createElement('canvas').getContext('2d');
        canvas.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        canvas.letterSpacing = style.letterSpacing;

        const shownText = style.textTransform === 'uppercase' ? text.toUpperCase() : text;
        const width = Math.min(line.width, canvas.measureText(shownText).width);
        const space = line.width - width;
        const isRightToLeft = style.direction === 'rtl';
        const spaceBefore = {
            left: 0,
            right: space,
            start: isRightToLeft ? space : 0,
            end: isRightToLeft ? 0 : space,
        };

        return { ...line, x: line.x + (spaceBefore[style.textAlign] ?? space / 2), width };
    }

    /** The middle of a text line: no underlines and no rounding at the edges. */
    function getMiddleBand({ x, y, width, height }) {
        return { x, y: y + height * 0.3, width, height: height * 0.4 };
    }

    /** Cuts off everything that the parents of the element hide. */
    function getVisiblePart(rect, element, clip) {
        let visible = intersect(rect, clip);

        for (let current = element; current && current !== document.body; current = current.parentElement) {
            const style = getComputedStyle(current);
            const box = current.getBoundingClientRect();
            const hasClip = style.clip !== 'auto';

            // The usual way to leave text for screen readers only.
            if (hasClip && box.width <= 1) {
                return { ...visible, width: 0 };
            }

            if (hasClip || style.overflow !== 'visible' || style.clipPath !== 'none') {
                visible = intersect(visible, box);
            }
        }

        return visible;
    }

    function intersect(first, second) {
        const x = Math.max(first.x, second.x);
        const y = Math.max(first.y, second.y);

        return {
            x,
            y,
            width: Math.min(first.x + first.width, second.x + second.width) - x,
            height: Math.min(first.y + first.height, second.y + second.height) - y,
        };
    }

    function isMeasurable({ width, height }) {
        return width >= 2 && height >= 2;
    }

    function toClip({ x, y, width, height }, clip) {
        return { x: x - clip.x, y: y - clip.y, width, height };
    }

    /**
     * Modes: "without-text" hides the text, "text-color" fills the place of the text with its colour
     * and hides the icons, "off" puts everything back.
     */
    function repaint(mode) {
        repaintField(mode);
        repaintIcons(mode);
        getStyleSheet().textContent = mode === 'off' ? '' : buildCss(mode);

        if (mode === 'off') {
            prepared.highlights.forEach(({ name }) => CSS.highlights.delete(name));
            prepared = { field: null, highlights: [], icons: [] };
        }
    }

    function repaintField(mode) {
        if (!prepared.field) {
            return;
        }

        const { element, style, color, opacity } = prepared.field;

        restoreStyle(element, style);
        element.toggleAttribute(FIELD_ATTRIBUTE, mode !== 'off');

        if (mode === 'off') {
            return;
        }

        element.style.setProperty('color', 'transparent', 'important');
        element.style.setProperty('-webkit-text-fill-color', 'transparent', 'important');

        if (mode === 'text-color') {
            const fill = `color-mix(in srgb, ${color} ${opacity * 100}%, transparent)`;
            element.style.setProperty('box-shadow', `inset 0 0 0 9999px ${fill}`, 'important');
        }
    }

    function repaintIcons(mode) {
        for (const { element, style } of prepared.icons) {
            restoreStyle(element, style);

            if (mode === 'text-color') {
                element.style.setProperty('visibility', 'hidden', 'important');
            }
        }
    }

    function restoreStyle(element, style) {
        if (style === null) {
            element.removeAttribute('style');

            return;
        }

        element.setAttribute('style', style);
    }

    function getStyleSheet() {
        const existing = document.getElementById(STYLE_ID);

        if (existing) {
            return existing;
        }

        const sheet = document.createElement('style');
        sheet.id = STYLE_ID;
        document.head.append(sheet);

        return sheet;
    }

    function buildCss(mode) {
        const fieldRules = [
            `[${FIELD_ATTRIBUTE}]::placeholder { color: transparent !important; }`,
            `[${FIELD_ATTRIBUTE}]::-webkit-calendar-picker-indicator { visibility: hidden !important; }`,
        ];
        const highlightRules = prepared.highlights.map(
            ({ name, color }) => `::highlight(${name}) {
                color: transparent;
                -webkit-text-fill-color: transparent;
                text-shadow: none;
                background-color: ${mode === 'text-color' ? color : 'transparent'};
            }`,
        );

        return [...fieldRules, ...highlightRules].join('\n');
    }

    window.__stateShots = { ...window.__stateShots, prepareRepaint, repaint };
}
