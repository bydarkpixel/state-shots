# state-shots

See every button, link and field on a page in every state, in light and dark theme, with measured contrast. No Storybook needed.

```sh
npx github:bydarkpixel/state-shots#v0.1.0 https://example.com
```

![Report: controls in rows, states in columns, contrast under each shot](docs/report.png)

A button can look fine until someone points at it. state-shots takes a picture of each control at rest, on hover, on keyboard focus, pressed and disabled, and puts them in one table. It works with any page that opens in a browser: Blade, WordPress, Rails, plain HTML.

## What it finds

- **Text that is hard to read** in any state: below 4.5, or below 3 for large text (WCAG 1.4.3).
- **Icon-only buttons with a faint icon**: below 3 (WCAG 1.4.11).
- **No visible keyboard focus**: nothing on the screen changes (WCAG 2.4.7).

Contrast is measured on the rendered page, not guessed from CSS. Gradients, photos, transparency and `oklch()` colours are included; the worst area under the text counts.

## Install

You need Node.js 20 or newer and a browser. An installed Chrome or Edge is used as is. If you have neither, run `npx playwright-core install chromium`.

```sh
npm install --save-dev github:bydarkpixel/state-shots#v0.1.0
```

Then use `npx state-shots` in that project. To try it once without installing, use `npx github:bydarkpixel/state-shots#v0.1.0`.

## Use

```sh
npx state-shots https://example.com/pricing            # one page
npx state-shots localhost:3000 localhost:3000/contact   # several pages
npx state-shots ./dist/index.html --select ".btn"       # a file, chosen controls
npx state-shots localhost:3000 --fail                   # exit code 1 on problems, for CI
```

An address without `http://` or `https://` opens via http if it is local: `localhost`, `*.localhost`, `*.test`, `0.0.0.0` or a private IP address. All others open via https.

The `state-shots` folder then has:

| File | What it is |
| --- | --- |
| `index.html` | the report, with a filter for problems |
| `sheet.png` | the same table as one picture, up to 16,000 px tall |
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
| `--hide <css>` | remove cookie banners and chat widgets, can repeat; an invalid selector stops the check | |
| `--css <file>` | extra CSS for the page | |
| `--wait <ms>` | pause after loading | 500 |
| `--browser <path>` | browser program to use | found by itself |
| `--out <folder>` | where to save | `state-shots` |
| `--fail` | exit code 1 when problems are found, 2 when a page has no controls or a control could not be checked | off |

With `--fail`, these exit codes are used:

| Code | Meaning |
| --- | --- |
| 0 | no problems were found |
| 1 | problems were found, even if the check is not complete |
| 2 | the check is not complete: a page has no controls, or a control was covered, kept moving or disappeared in at least one theme |

Code 2 also stands for a wrong option or a page that does not open. To get a complete check, remove the cover with `--hide` or choose other controls with `--select`. A control that is only marked for a check by eye, such as a picture button, does not change the code: its focus style is still checked.

### From code

```js
import { stateShots } from 'state-shots';

const { summary, pages } = await stateShots(['http://localhost:3000'], { themes: ['light'] });
```

## Good to know

- Controls with the same classes and the same look at rest in every theme are shown once, with a count. If two of them differ only on hover, use `--select` to check both.
- A control that is visible in only one theme is checked in that theme. A warning names the theme where it was not found.
- States are switched on through the browser's own tools, as in DevTools. Nothing is clicked and no form is sent. Styles added by JavaScript on `mouseenter` do not appear.
- Disabled controls are shown with their contrast but never fail, because WCAG exempts them.
- Some controls cannot be measured. They get a warning and are marked for a check by eye: gradient text (`background-clip: text`), buttons with only a picture or an icon font, file fields, list boxes, and controls that move by themselves or are covered by something else.
- A date or time field is measured with the `color` of the field. A different colour set on `::-webkit-datetime-edit` is not seen.
- A text field without a focus style is reported, although its blinking cursor may be enough for WCAG.
- Content inside iframes and shadow DOM is not checked.
- A clean report is not a full accessibility audit.

## Development

```sh
npm ci
npx playwright-core install chromium
npm run lint
npm test
```

`src/cli.js` reads the command, `src/capture-page.js` runs the check, and `src/in-page/` holds the code that runs inside the checked page.

## Help

Questions and bugs: [open an issue](https://github.com/bydarkpixel/state-shots/issues). If you want somebody to set this up for you, write to [DarkPixel](https://dark-pixel.com).

## License

MIT
