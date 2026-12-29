# The `check` command

> 🇧🇷 To read this file in Brazilian Portuguese, [click here](pt-br/check.md).

`check` analyzes the project and lists the **hardcoded values**: visual values written straight into the code instead of using a token. It never changes a file.

```bash
npx tokentidy check                           # current folder
npx tokentidy check src/components            # one folder
npx tokentidy check src/Card.css src/App.tsx  # specific files
npx tokentidy check ~/projects/app            # absolute path
```

## Reading the result

In a terminal, `check` prints one table per file. Each row is one value, with the token to use when there is one:

```
src/Card.css
  Line   Type      Property     Value     Use instead
  2:10   color     color        #4f46e5   --color-primary
  3:8    spacing   gap          10px      —
  4:12   spacing   padding      15px      close: --spacing-4 (+1px away)
  5:15   color     background   #ffffff   —

✖ 4 hardcoded values in 1 file.
  1 of them already has a token: run tokentidy fix to replace it.
  2 items for review: tokentidy check --review
```

`--review` adds the values a person has to decide on. Their type starts with `check`, and the last column says why:

```
  5:15   check color   background   #ffffff   same as --bg in :root, but .dark sets #111111: use the
                                              token only if this value should follow the theme
  6:10   check size    width        120px     width or height: a token only if this size is a design
                                              decision (a container, an icon)
```

They are never errors. The last lines say how many values were found and what to run next. `--format table` prints the same table outside a terminal.

In a pipe or in CI (or with `--format text`), each line is one value, with five fields separated by tabs, and a sixth when a token fits the value. The same project gives:

```
src/Card.css:2:10	violation	color/hardcoded	color	#4f46e5	--color-primary
src/Card.css:3:8	violation	spacing/hardcoded	gap	10px
src/Card.css:4:12	violation	spacing/hardcoded	padding	15px	--spacing-4 (+1px)
src/Card.css:5:15	violation	color/hardcoded	background	#ffffff
src/Card.css:5:15	review	token/theme-only	background	#ffffff
src/Card.css:6:10	review	size/no-context	width	120px
```

| Field | Example | Meaning |
|---|---|---|
| Position | `src/App.jsx:29:28` | File, line and column (both start at 1). The terminal and VS Code turn it into a clickable link |
| Severity | `violation` | `violation`: should be a token. `review`: needs a human decision |
| Rule | `color/hardcoded` | What was found ([Rules](rules.md)) |
| Property | `color` | Always in CSS form (`margin-bottom`), even when written `marginBottom` in JSX |
| Value | `#4f46e5` | The value as written |
| Token | `--color-primary` | Optional: the token for this value ([below](#which-token-fits)) |

The path is relative to the folder where you ran the command. The summary goes to the error output, so the data stays clean for scripts:

```
4 violations, 2 review in 1 file
```

Violations make `check` end with exit code `1`; review items never do ([Exit codes](exit-codes.md)).

### Isolated values

A value with no token that appears fewer times than the `generate` minimum (3 by default) is **isolated**: one `#ff0000` in one file does not justify a token yet, so it is not an error and does not change the exit code. The footer counts isolated values apart from the violations, and `--all` lists them as `review` lines. A value that repeats enough to need a token stays a violation, and so does a value that already has a token but no suggestion where it is used.

In `--json`, each finding has a `group` field: `token` (a token fits exactly), `near` (a close token), `candidate` (repeated, no token yet), or `isolated`. Only `isolated` never fails `check`; a finding without a `group` field is a violation too.

With several apps in one repository, `check` also compares them: see [Micro-frontends](micro-frontends.md).

## Which token fits

`check` looks up each violation among the tokens the project defines and the ones in the tokens folder (`design-tokens/`, or `output` in the config). It uses the same decision as `fix`, so it never names a token `fix` would not use. It only reads: to apply the change, run [`fix`](fix.md).

| Sixth field | Meaning | `fix` replaces it? |
|---|---|---|
| `--color-primary` | Same value, and this token works in this file | Yes |
| `--a-gap (or --b-gap)` | Two tokens with the same value, and no name says which fits this property: you pick | No, it is skipped as `ambiguous-token` |
| `--spacing-4 (+1px)` | No token has this value, but `15px` is off the grid and one on the grid is 1px away | No |
| `--brand (ΔE 0.012)` | No token has this color, but one is almost the same (ΔEOK up to 0.02). The table says `close: --brand (a very similar color, ΔE 0.012)` | No |

Tokens can come from more places than your own stylesheets:

| Source | Example | Sixth field |
|---|---|---|
| A design-system package your styles load from `node_modules` (`@use "@acme/tokens" as *;`, `@import`) | `$brand: #4f46e5;` in the package | `$brand` |
| A JS theme (`createTheme({...})`, `<ThemeProvider theme={...}>`), string values only | `palette: { primary: { main: '#0ea5e9' } }` | `theme.palette.primary.main`: only a hint, `fix` doesn't write theme paths |
| A hand-written DTCG file (`*.tokens.json`) | `color.primary` | `--color-primary` |

Only the definitions of a package are read: its own CSS isn't your code, so nothing in it is reported.

When a value already uses a primitive token but a semantic alias exists for that role, a `suggestion` line points to the alias. It never fails, and `fix` doesn't change existing references:

```
src/b.css:2:21	suggestion	token/prefer-alias	color	--color-red-500	--color-text-danger
```

A value that is close is only a hint: looking similar doesn't make it the same design decision. To replace close values, use [`fix --approximate`](fix.md#values-close-to-a-token---approximate), which asks first and checks the coherence guards. Measures are only compared when they are off the grid (`gridBase` in the config), so `16px` next to a `12px` token suggests nothing. Two tokens at the same distance suggest nothing either. `--json` lists up to 3 close tokens in `nearest`, closest first.

A value equal to a token in only one theme is a review item, `token/theme-only`: `#ffffff` while `:root` has `--bg: #ffffff` and `.dark` sets `--bg: #111111`. Using `var(--bg)` there would make the value follow the dark theme, which may or may not be what you want, so `fix` never replaces it. Inside `.dark` itself the value is not reported this way.

When the tokens folder exists and repeated values have no token, the summary says so, because the code changed after `generate`:

```
2 repeated values have no token yet; run tokentidy generate --extend
```

When the project has no tokens at all, "Use instead" is empty on every row. The table's footer says why and points to `generate`:

```
✖ 58 hardcoded values in 2 files.
  All 58 have no token to use instead: this project has no tokens yet.
  Run tokentidy generate to create tokens from the 4 values that repeat.
```

The plain output says the same in one line, only when some value repeats enough to become a token:

```
no tokens in this project yet; run tokentidy generate to create them from 4 repeated values
```

## Warnings about tokens

These go to the error output, in the same `file:line:column` format, and never change the exit code.

| Rule | When | Example |
|---|---|---|
| `token/unknown` | A `var(--x)` names a custom property nobody defines, and exactly one defined name is at most 2 letters away | `--color-primry is not defined; did you mean --color-primary?` |
| `token/undefined` | A `var(--x)` with no fallback names a custom property nobody defines, no defined name is close, and it is used only in that one place: probably a typo | `--wp-admin-spacing is never defined, has no fallback and is used only here; check the name` |
| `token/deprecated` | A token marked `$deprecated` in a DTCG file is used. `fix` never writes it | `--color-old is deprecated: use color.new` |
| `token/fallback-mismatch` | The fallback in `var(--gap, 12px)` differs from every value of the token, so the screen changes if the token doesn't load | `fallback 12px differs from --gap (16px, tokens.css:1)` |
| `baseline/stale` | The [baseline](#adopting-it-in-a-project-that-already-has-violations) lists values a file no longer has | `2 baselined values are no longer here; …` |

Only `--x` names are checked for typos: a missing `$x` or `@x` already breaks the build, and loop variables would look unknown. Several close names mean a scale (`--spacing-4`, `--spacing-6`), not a typo, so nothing is said. A name used in two or more places, or with a fallback, is taken as set from outside (by JavaScript or a host page), so `token/undefined` stays quiet.

On a run over the whole project, the summary also counts the custom properties nobody uses (`--json` lists them in `unusedTokens`). They are never an error: a token can be used from outside the analyzed files. Sass and Less variables are not counted, because they can be used in places TokenTidy doesn't read yet, such as `@include` arguments.

## Adopting it in a project that already has violations

A baseline is a photo of the current violations, so CI only fails on new ones.

```bash
npx tokentidy check --print-baseline > tokentidy.baseline.json   # exits with 0
npx tokentidy check --baseline tokentidy.baseline.json           # fails only on what is new
```

The file counts violations per file, rule, property and normalized value, with no line numbers: adding a line above a value or moving a block changes nothing. A third `margin: 13px` in a file whose baseline has two is new. When values are gone, a `baseline/stale` warning tells you to refresh the file. `generate` and `fix` ignore the baseline.

## How far along is the project

`tokentidy check --summary` prints one line per token type (a table in a terminal), tab-separated: type, values still hardcoded, uses of a token.

```
color	12	87
spacing	40	15
```

They stay as two numbers on purpose: one overall score would hide that colors are done and spacing isn't. The count includes what the baseline hides, because accepting a debt doesn't remove it. It needs the whole project, so it can't be combined with paths. The exit code is the same as without the flag.

## Where it looks

| Host | Files | What is read |
|---|---|---|
| `css` | `.css`, `<style>` in `.html` | every declaration |
| `scss` | `.scss`, Angular `styles:` | every declaration; `$variables` are tokens; `mat.*-overrides` maps (other `@include` arguments are skipped) |
| `sass` | `.sass` (indented syntax) | every declaration; `$variables` are tokens |
| `less` | `.less` | every declaration; `@variables` are tokens, mixin calls are skipped |
| `html` | `.html` | inline `style="..."` |
| `jsx` | `.jsx`, `.tsx`, `.js`, `.ts`, `.mjs`, `.cjs`, `.mts`, `.cts` | `style={{ ... }}` and objects that reach it (`style={card}`, also from a relative import), `css={{ }}`, `styled.div({ })`, `el.style.x`, `setProperty`, `cssText`, `setAttribute('style', ...)`, `Object.assign(el.style, ...)`, `@HostBinding`, `Renderer2.setStyle`. MUI `sx` also as an array, a function that returns the object, a variable, nested blocks (`'&:hover'`) and inside `*Props` (`slotProps={{ paper: { sx } }}`); in `sx`, `p: 2` is a theme step and is skipped, while `fontSize`, `fontWeight`, `lineHeight` and `letterSpacing` numbers are values |
| `angular-template` | Angular `template:`, the `.html` of `templateUrl` and `host:` | `style="..."`, `[style.padding.px]="4"`, `[ngStyle]="{...}"` |
| `css-in-js` | The same script files | Tagged templates: `styled.x`, `css`, `keyframes`, `createGlobalStyle`, `injectGlobal`, and the `css` prop with a template. A value with `${...}` inside it is not reported |
| `css-string` | The same script files | CSS in a template string **without** a tag (`` const STYLES = `.a { outline: 3px solid #00a32a }` ``), or a `<style>` inside HTML built in JavaScript. Without a tag it is read only when it parses as a real stylesheet: rules with design properties and nothing loose outside them. That CSS often goes to an iframe or another window, where the tokens may not be loaded, so `fix` only reports it |
| `component-prop` | The same script files | Style props of components (`<Stack gap="12px">`, `<Box padding="8px" color="#fff">`): `gap`, `padding*`, `margin*` (also `X`/`Y`), `color`, `backgroundColor`, `borderColor`, `borderRadius`, `fontSize`, `lineHeight`, or the list in [`componentProps`](configuration.md). Only text with a unit or a color: a bare number is often a step of the component's own scale (`gap={2}`). The prop's type belongs to the component, which may not accept `var()`, so `fix` only reports it |
| `js-value` | The same script files | Values read by JavaScript: `ctx.fillStyle`, `new Chart`/`new ApexCharts` options, color keys in objects passed to unknown functions, Pixi `new TextStyle({...})` and Phaser `this.add.text(x, y, text, {...})` (more in [`styleSinks`](configuration.md#style-sinks)), and the default of a parameter named after a style property (`function Badge({ color = '#4f46e5' })`). `fix` writes them from the [`tokens.ts` module](fix.md#canvas-and-charts-the-tokensts-module) |

`.pcss`/`.postcss` files are read as CSS. As in TypeScript itself, JSX inside a `.ts` file is a syntax error. Token files (`*.tokens.json`) are read as the project's existing tokens, not as code.

## What it skips

Inside folders, it skips `node_modules`, `dist`, `build`, `.git`, `coverage`, `.angular`, `.next`, `.nuxt`, `out`, hidden folders, folders that are symbolic links, and `.d.ts` files.

**Tests, stories and fixtures are left out by default**: files named `*.spec.*`, `*.test.*`, `*.stories.*` or `*.story.*`, and anything inside a `stories`, `test`, `tests`, `__tests__`, `e2e`, `e2e-tests`, `fixtures`, `__fixtures__` or `test-utils` folder. A value there is an example or a test input, not a design decision: it would count as debt, become a token in `generate` and be rewritten by `fix`. They are left out silently (not listed as `ignored`). To analyze them, bring them back with `!` in [`ignore`](configuration.md#ignore-patterns) (`"!src/**/*.stories.tsx"`), or pass the folder itself (`tokentidy check src/test`). Even then, a token defined in a test file never replaces a product value in `fix`.

**Files are listed, never silently dropped.** Minified files (named `*.min.*`, or with an average line longer than 110 characters) and languages TokenTidy doesn't read yet (`.vue`, `.svelte`, `.styl`, `.stylus`) are listed on the error output:

```
src/App.vue	skipped	unsupported
```

To analyze minified files too, set `"includeMinified": true`; to skip your own files or folders, use `ignore` ([Configuration](configuration.md)). To accept one value on purpose, use an [ignore comment](ignore-comments.md).

## Analyzing part of a project

Violations are reported only for the paths you give. Everything that decides those violations comes from the **whole project**: where tokens are defined and used, and which `.html` files are Angular templates. So `check src/a` and `check .` agree about the files in `src/a`.

Reading the rest of the project costs about the same as a full run, without printing it. In `--json`, `partial` is `true` on these runs.

## Project root

The paths can be files or folders. TokenTidy finds the **project root**: the nearest folder above them with `package.json`, `tokentidy.config.json` or `.git`. It reads the config from there.

- A file named explicitly is analyzed even if a folder scan would skip it (`Button.test.tsx`).
- A path that doesn't exist stops with `Error: Path not found: <path>` and exit code `2`.
- A path with nothing to analyze prints `No supported files in <path>` and exits with `0`.

## Files with errors

A file with a syntax error is reported on the error output, and the other files are still analyzed:

```
src/broken.css:2:14	syntax error	Missed semicolon
```

## Safe output

Values, paths and messages in the text output have control characters escaped (`\u001b`), so a file can't move the cursor or fake a link in your terminal. `--json` keeps the exact text.

## Options

| Option | What it does |
|---|---|
| `--json` | Prints the result as JSON ([JSON output](json-output.md)) |
| `--config <file>` | Config file (default: `tokentidy.config.json` at the project root) |
| `--baseline <file>` | Only report violations that are not in this baseline file |
| `--print-baseline` | Print a baseline of the current violations to the standard output and exit with `0` |
| `--all` | Also lists the isolated values, which are not errors ([above](#isolated-values)) |
| `--summary` | Instead of the list: per token type, how many values are hardcoded and how many uses go through a token (see [above](#how-far-along-is-the-project)) |
| `--format <format>` | `table` (default in a terminal), `text` (default in pipes and CI) or `github`: annotations for [GitHub Actions](ci-and-scripts.md#annotations-on-the-pull-request) |

## See also

- [Rules](rules.md): what each rule means and what is not reported
- [Scripts and CI](ci-and-scripts.md): filtering the result and failing a build
