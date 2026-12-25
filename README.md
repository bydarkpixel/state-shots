# state-shots

See every button, link and field on a page in every state, in light and dark theme, with measured contrast. No Storybook needed.

```sh
npx github:bydarkpixel/state-shots https://example.com
```

![Report: controls in rows, states in columns, contrast under each shot](docs/report.png)

A button can look fine until someone points at it. state-shots takes a picture of each control at rest, on hover, on keyboard focus, pressed and disabled, and puts them in one table. It works with any page that opens in a browser: Blade, WordPress, Rails, plain HTML.

## What it finds

- **Text that is hard to read** in any state: below 4.5, or below 3 for large text (WCAG 1.4.3).
- **Icon-only buttons with a faint icon**: below 3 (WCAG 1.4.11).
- **No visible keyboard focus**: nothing on the screen changes (WCAG 2.4.7).

Contrast is measured on the rendered page, not guessed from CSS. Gradients, photos, transparency and `oklch()` colours are included; the worst area under the text counts.

## Install

You need Node.js 20 or newer and a browser. An installed Chrome or Edge is used as is. If you have neither, run `npx playwright install chromium`.

```sh
npm install --save-dev github:bydarkpixel/state-shots
```

Then use `npx state-shots` in that project. To try it once without installing, use `npx github:bydarkpixel/state-shots`.

## Use

```sh
npx state-shots https://example.com/pricing            # one page
npx state-shots localhost:3000 localhost:3000/contact   # several pages
npx state-shots ./dist/index.html --select ".btn"       # a file, chosen controls
npx state-shots localhost:3000 --fail                   # exit code 1 on problems, for CI
```

The `state-shots` folder then has:

| File | What it is |
| --- | --- |
| `index.html` | the report, with a filter for problems |
| `sheet.png` | the same table as one picture |
| `report.json` | all numbers, for scripts |
| `shots/` | single pictures |

### Themes

`prefers-color-scheme` always works. If your site switches the theme itself, say how:

```sh
--theme-class dark         # <html class="dark">
--theme-attr data-theme    # <html data-theme="dark">
--storage theme            # localStorage.theme = "dark"
```

### Options

| Option | Meaning | Default |
| --- | --- | --- |
| `--select <css>` | controls to check | links, buttons, fields |
| `--states <list>` | `rest,hover,focus,active,disabled` | all |
| `--themes <list>` | `light,dark` | both |
| `--max <n>` | different controls per page | 20 |
| `--width <px>` | window width | 1280 |
| `--hide <css>` | remove cookie banners and chat widgets, can repeat | |
| `--css <file>` | extra CSS for the page | |
| `--wait <ms>` | pause after loading | 500 |
| `--browser <path>` | browser program to use | found by itself |
| `--out <folder>` | where to save | `state-shots` |
| `--fail` | exit code 1 when problems are found | off |

### From code

```js
import { stateShots } from 'state-shots';

const { summary, pages } = await stateShots(['http://localhost:3000'], { themes: ['light'] });
```

## Good to know

- Controls with the same classes and the same look at rest are shown once, with a count. If two of them differ only on hover, use `--select` to check both.
- States are switched on through the browser's own tools, as in DevTools. Nothing is clicked and no form is sent. Styles added by JavaScript on `mouseenter` do not appear.
- Disabled controls are shown with their contrast but never fail, because WCAG exempts them.
- Gradient text (`background-clip: text`), text inside images, and controls that move by themselves are marked for a check by eye.
- Content inside iframes and shadow DOM is not checked.
- A clean report is not a full accessibility audit.

## License

MIT
