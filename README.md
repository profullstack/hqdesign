# hqdesign

Design web pages in code from a library of style prompts you can pick or rewrite.

Pick a style, write a brief, and a model writes the page as one HTML file on real CSS
([@profullstack/css](https://profullstack.com/css/docs/) looks plus
[@profullstack/modern-css](https://github.com/profullstack/modern-css)). Headless Chrome then
measures the page at phone and desktop widths and the model fixes what was measured. There is no
canvas and no export step: the design is the site.

One install gives you a CLI, a terminal dashboard, an MCP server, an HTTP API and a web app.

Site and style gallery: <https://hqdesign.pwa.pit.world>

```sh
npm install -g @profullstack/hqdesign     # Node 22+, Chrome or Chromium for lint and screenshots

hqdesign styles
hqdesign new brew --style clarity --kind waitlist \
  --brief "Cold brew subscription in Lisbon, 14 euros a week. Readers join the waitlist."
hqdesign auto brew            # write, measure, fix, keep the best version
hqdesign shoot brew -w 375    # look at it
hqdesign export brew ./site   # index.html + two stylesheets, ready to deploy
```

## The style library

18 styles in 7 families. Each one is plain text with the same six lines: Direction, Layout,
Typography, Color, Copy, Avoid.

| Family | Styles |
| --- | --- |
| High converting | `clarity`, `midnight`, `split`, `urgency` |
| Modern | `glass`, `bento` |
| Magazine | `editorial`, `swiss`, `brutalist` |
| Retro screens | `terminal`, `bbs`, `synthwave` |
| Gallery | `whitecube`, `darkroom` |
| Shop | `storefront`, `boutique` |
| Utility | `docs`, `operator` |

Every style names a `data-look` from `@profullstack/css` (or the plain house theme), so the palette
and type come from the stylesheet. The prompt decides layout, hierarchy and voice. That is why a
generated page does not drift into its own colors, and why restyling a project is one flag.

### Change a style, or write your own

```sh
hqdesign style show clarity                      # read the prompt
hqdesign style save clarity-fintech --from clarity \
  --append "Audience: finance teams. Use exact figures and name the compliance standard."
hqdesign style edit editorial --as editorial-mine   # opens $EDITOR
hqdesign style save house-dark --look none --theme dark --prompt @my-direction.txt
hqdesign style rm clarity-fintech
```

Saved styles live in `~/.config/hqdesign/styles/<id>.json` and work everywhere a built-in does.
Saving under a built-in's id changes that built-in for you; `style rm` puts the original back.
To reword a style for one project only, pass `--style-prompt` to `new` or `set`.

## Page kinds

`landing`, `waitlist`, `pricing`, `docs`, `portfolio`, `shop`, `dashboard`, `blog`.
`hqdesign kinds` shows what each one contains.

## The loop

| Command | What happens |
| --- | --- |
| `generate <project>` | a model writes the page from the style prompt and the brief |
| `lint <project>` | Chrome measures it at 375px and 1280px and scores it out of 100 |
| `revise <project> [words]` | the model changes the page: your words plus every measured problem |
| `auto <project>` | generate, then lint and revise in rounds until the score reaches the target; the best version is kept |
| `shoot <project>` | a screenshot, full page or first screen |
| `restore <project> <n>` | every change is a new version; go back to any of them |

What lint measures: sideways scroll (and which element sticks out), text contrast against the real
backdrop, text under 12px, tap targets under 24px on phones, title, viewport, lang, description,
exactly one h1, heading order, image alt text, form labels, requests to other sites, placeholder
text, class names with no CSS behind them, CSS variables that are never defined, hard-coded colors
that bypass the tokens, and how many font sizes are in use.

### Models

AI calls go through [@profullstack/ai-providers](https://www.npmjs.com/package/@profullstack/ai-providers):
the [c0mpute](https://c0mpute.com) network first, then OpenAI or Anthropic if their keys are set.

| Variable | |
| --- | --- |
| `C0MPUTE_API_KEY` | c0mpute account key. Without one you get a few free runs a day on small models |
| `C0MPUTE_MODELS` | models to try, in order |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` | fallbacks |
| `HQDESIGN_TIMEOUT_MS` | whole-call limit, default 600000 |

`--provider` and `--model` on `generate`, `revise`, `auto` and `new -g` pick one for that run. A
full page is a long answer: on a small peer model expect several minutes per version. A stronger
model designs a better page; the lint loop keeps any model honest about what actually rendered.

Measured on 2026-12-15: a free 4B model on c0mpute took about ten minutes for a first draft that
scored 75/100 (usable, but rough: no h1, a few hard-coded colors). The 18 samples in the gallery,
which score 99 to 100, were designed by a frontier coding agent through the MCP path below. Use the
small model for a draft and a strong model, or your own agent, for the page you ship.

## Your agent as the designer

You do not need hqdesign to call a model at all. The `prompt` operation returns the full design
prompt (style direction plus the stylesheet contract); any coding agent can follow it, write the
HTML and hand it back.

```sh
claude mcp add hqdesign -- hqdesign mcp
```

Then: `styles` -> `project_create` -> `prompt` -> the agent writes the page -> `write` -> `lint`
and `shoot` (the screenshot comes back as an image) -> fix -> done. The samples on the site were
made this way.

From a shell the same path is:

```sh
hqdesign prompt --style swiss --kind landing --brief @brief.txt > prompt.txt
# ...your agent writes page.html from prompt.txt...
hqdesign write mysite page.html && hqdesign lint mysite && hqdesign shoot mysite
```

## Web app, API and MCP server

```sh
hqdesign serve              # http://127.0.0.1:4747, prints a link with the key
```

- **Web app**: pick a style, edit its prompt in place, save it as yours, write the brief, preview
  at phone, tablet and full width, revise, restore versions.
- **API**: `/api/v1`, `Authorization: Bearer <key>`. `GET /api/v1/ops` lists every operation;
  `POST /api/v1/rpc {"op": "...", "args": {...}}` runs one. Slow operations (generate, revise, auto,
  lint, shoot) answer `202` with a job; poll `GET /api/v1/jobs/<id>`, or send `"wait": true`.
  REST shortcuts: `/styles`, `/styles/<id>`, `/kinds`, `/prompt`, `/projects`,
  `/projects/<name>`, `/projects/<name>/html`, `/projects/<name>/shot.png?width=375`,
  `POST /projects/<name>/<action>`.
- **MCP**: `POST /mcp` with the same key, or `hqdesign mcp` on stdio.

The server binds to this machine. Generated pages are shown in a sandboxed frame behind a separate
read-only preview link, so a page never sees the key.

## Terminal dashboard

`hqdesign` with no arguments (or `hqdesign tui`), built on
[hqtui](https://hqtui.com). `tab` switches between styles and projects, `n` starts a project in the
selected style, `a` designs it, `l` measures, `r` revises, `s` screenshots, `e` exports.

## Where things live

| | |
| --- | --- |
| `~/.local/share/hqdesign/projects/<name>/` | `index.html`, `versions/`, `shots/`, `vendor/` (the two stylesheets), `project.json` |
| `~/.config/hqdesign/styles/` | your saved styles |
| `~/.config/hqdesign/key` | the server key |

`HQDESIGN_HOME`, `HQDESIGN_CONFIG`, `HQDESIGN_KEY` and `HQDESIGN_CHROME` override them.
Set `HQDESIGN_NO_SANDBOX=1` if Chrome refuses to start in a container.

## Develop

```sh
pnpm install && pnpm build && pnpm test
node apps/site/build.mjs      # the site, into apps/site/dist
```

MIT
