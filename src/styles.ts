// The style library: design directions written as prompts. Pick one, change its words, or save your own.
// Each style names a `look` from @profullstack/css (data-look on <html>), so colors and type come from
// the house stylesheet and the prompt only has to say how the page should be laid out and sound.
import fs from 'node:fs';
import path from 'node:path';
import { stylesDir } from './paths.ts';

export interface Style {
  id: string;
  name: string;
  category: string;
  /** data-look value from @profullstack/css/looks, or null for the plain house theme. */
  look: string | null;
  theme: 'light' | 'dark' | 'auto';
  summary: string;
  /** Page kinds this style suits best. */
  bestFor: string[];
  prompt: string;
  custom?: boolean;
  /** For a custom style: the built-in it started from. */
  base?: string;
}

const s = (id: string, name: string, category: string, look: string | null, theme: Style['theme'], bestFor: string[], summary: string, prompt: string): Style =>
  ({ id, name, category, look, theme, bestFor, summary, prompt: prompt.trim().replace(/\n[ \t]+/g, '\n') });

export const BUILTIN: Style[] = [
  s('clarity', 'Clarity', 'High converting', 'clarity', 'light', ['landing', 'waitlist', 'pricing'],
    'White page, one huge benefit headline, a single orange call to action.',
    `Direction: a calm, confident page that sells one thing. Everything on it either explains the benefit or removes a doubt.
    Layout: centered hero with the benefit as the h1 (under 9 words), one sentence under it, one primary button, and a quiet secondary link. Below: a row of three proof points with numbers, then three feature cards, then a short FAQ, then the same call to action again.
    Typography: large and plain. Headline does the work; body text stays at reading size with a narrow measure.
    Color: white space is the design. The only strong color is the call to action. Use the green trust badge once.
    Copy: say what the buyer gets, in their words. Numbers over adjectives. Each feature title is an outcome, not a feature name.
    Avoid: carousels, more than one primary button per screen, stock-photo placeholders, decorative gradients, jargon.
    Look notes: white text on the look's orange button is too faint, so set the button text to var(--pf-color-ink). Darken the green badge text the same way if it sits on a pale green.`),
  s('midnight', 'Midnight SaaS', 'High converting', 'midnight', 'dark', ['landing', 'pricing', 'waitlist'],
    'Dark developer SaaS with a faint grid, violet glow and a glowing button.',
    `Direction: a dark product page for a technical buyer. Precise, a little dramatic, never noisy.
    Layout: left-aligned hero on wide screens with the headline, one line of support and two buttons; put a code sample or a product panel built from real HTML (a card with a table, a terminal block, stat tiles) beside it. Then a bento-like feature grid where one tile is twice as wide, a three-step "how it works", pricing, FAQ.
    Typography: tight headline, generous line height in body. Use monospace only for code, commands and numbers.
    Color: let the look supply the glow and gradient. Keep cards one step lighter than the page. One accent only.
    Copy: specific and technical. Show a real command, a real response, real limits. Short sentences.
    Avoid: fake dashboard screenshots, lorem ipsum logos, more than one gradient headline, long paragraphs.`),
  s('split', 'Split panel', 'High converting', 'split', 'light', ['landing', 'waitlist'],
    'Copy on white at left, a saturated brand panel at right.',
    `Direction: a two-sided hero that pairs a clear promise with one bold brand moment.
    Layout: use .split for the hero. Left side: kicker, h1, short paragraph, sign-up form or primary button, three check-mark bullets. Right side: the brand panel holding one thing only, such as a big quote, a key number, or a simple inline SVG illustration. Below the hero keep sections narrow and stacked: features in two columns, a testimonial, a closing call to action.
    Typography: confident sans headline, body at comfortable reading size.
    Color: the panel is the only saturated area on the page. Everything else stays white and near-black.
    Copy: direct second person. The form label says exactly what happens after submit.
    Avoid: filling the panel with clutter, repeating the hero layout further down, tiny form fields.
    Look notes: the look paints a fixed indigo band behind the right side of the whole page, which does not line up with .split and sits behind later sections. Set body { background: var(--pf-color-canvas) } and draw the panel yourself as the right-hand child of a <section class="split"> (not a <header>), filled with var(--pf-color-primary) and text in var(--pf-color-on-primary).`),
  s('urgency', 'Launch day', 'High converting', 'urgency', 'light', ['landing', 'waitlist', 'shop'],
    'Cream and yellow, a red live badge and an uppercase call to action.',
    `Direction: a launch or limited-offer page with real energy. Loud on purpose, still honest.
    Layout: a top strip with the live badge and what is happening now. Hero with a short punchy h1, the offer in one sentence, and one big button. Then what you get as a numbered list, a price block with the was-price struck through using <s>, proof (counts, quotes), and a final call to action with the deadline.
    Typography: heavy uppercase for the headline and buttons, normal case for everything you need to read.
    Color: the look supplies cream, yellow and red. Red is for live and deadline markers only.
    Copy: concrete deadlines, quantities and prices. State the real limit. No invented scarcity.
    Avoid: countdown timers that need JavaScript, more than two exclamation marks on the page, walls of badges.`),
  s('editorial', 'Editorial', 'Magazine', 'editorial', 'light', ['blog', 'landing', 'portfolio'],
    'Print magazine: serif display type, drop cap, hairline rules, red kicker.',
    `Direction: the page reads like a well-edited magazine feature. Quiet authority, generous margins.
    Layout: a masthead with the name and a thin rule. A lead story with kicker, large serif headline, standfirst and byline line. Body in .prose with a drop cap on the first paragraph. Secondary stories in a three-column grid separated by rules (data-rules), each with kicker, headline and two lines of text. Pull quote between sections.
    Typography: serif for headlines and body, small caps or spaced uppercase for kickers and labels. Strict hierarchy with few sizes.
    Color: paper and ink, one red for kickers. No colored backgrounds behind text blocks.
    Copy: complete sentences, a point of view, real headlines that could be printed.
    Avoid: cards with shadows, rounded pill buttons, icons next to headings, centered body text.
    Look notes: the red kicker is .badge, not .eyebrow. The look puts its drop cap on the paragraph right after the h1, so wrap the h1 and standfirst in <hgroup> and give the first body paragraph your own drop cap. Bring the h1 down to a headline size that fits on three lines.`),
  s('swiss', 'Swiss grid', 'Magazine', 'swiss', 'light', ['landing', 'portfolio', 'docs'],
    'International Typographic Style: tight grid, lowercase headline, one red bar.',
    `Direction: objective, ordered and typographic. The grid is visible in how things line up.
    Layout: everything hangs from a strict left edge on a 12-column feel. Asymmetric hero: headline spans most of the width, a short paragraph sits in a narrow column offset to the right. Sections are numbered (01, 02, 03) with the number in its own narrow column. Use tables and definition lists for facts instead of cards.
    Typography: one grotesque sans family, two weights, at most four sizes. Tight lowercase headline. Flush left, ragged right.
    Color: black, white and the single red the look provides. Red marks one thing per screen.
    Copy: short declarative statements. Labels are nouns. Numbers are aligned in columns.
    Avoid: centered text, drop shadows, gradients, rounded corners, decorative icons, more than one accent.`),
  s('brutalist', 'Brutalist poster', 'Magazine', 'brutalist', 'light', ['landing', 'waitlist', 'portfolio'],
    'Yellow page, giant outlined uppercase type, black borders, hard shadows.',
    `Direction: a poster that happens to be a web page. Blunt, oversized and a little funny.
    Layout: the h1 fills the first screen in enormous uppercase, broken over two or three lines. Under it a single thick-bordered box with the pitch and a button. Then stacked full-width bands, each one bordered, each with one idea: a list of facts, a row of three boxes, a huge number with a caption.
    Typography: uppercase display type as large as the screen allows (use --fluid with a plain fallback first), plain body copy for contrast.
    Color: the look supplies yellow and black. Do not add colors.
    Copy: short, literal, dry. Say the obvious thing plainly. Buttons say exactly what they do.
    Avoid: soft shadows, subtle grays, rounded cards, long paragraphs, polite marketing voice.
    Look notes: the look sets every font to a heavy display face, so put body copy in var(--pf-font-mono) to get the contrast between loud headings and plain text.`),
  s('glass', 'Aurora glass', 'Modern', 'glass', 'dark', ['landing', 'waitlist', 'pricing'],
    'Aurora gradient mesh, frosted translucent cards, pill buttons.',
    `Direction: soft, luminous and modern. Feels like a consumer app launch.
    Layout: centered hero with a gradient headline, a one-line promise and a pill button pair. Under it a wide frosted card showing the product idea in real HTML (a small form, a list, a stat row). Then three frosted feature cards, a centered quote, and a closing card with the call to action.
    Typography: rounded friendly sans, large headline, relaxed body. Few words per section.
    Color: the aurora background does the decorating. Cards stay translucent; keep text on them high contrast.
    Copy: warm and brief. One idea per card, written as a benefit.
    Avoid: dense tables, small gray text on glass, more than three cards in a row, stacking gradients on gradients.
    Look notes: the look paints its gradient on every button and ignores data-variant, so define your own quiet class (transparent background, ink text, a border) for secondary actions. A .badge in a centered stack needs align-self: center.`),
  s('bento', 'Bento keynote', 'Modern', 'bento', 'light', ['landing', 'pricing', 'dashboard'],
    'Soft gray page of rounded tiles, the first tile dark with a gradient heading.',
    `Direction: a keynote-style feature board. Each tile makes one claim and proves it.
    Layout: short centered intro, then a bento grid: mix one large tile, two medium and several small. The first tile is the dark hero tile with the main statement. Other tiles each hold one of: a big number with a unit, a three-item list, a tiny table, a quote, a ring or progress meter. Use .squircle on tiles. Stack to one column on phones.
    Typography: very large numerals and short tile headings, small supporting captions.
    Color: neutral tiles, one gradient moment in the hero tile, accents only on numbers.
    Copy: tile headings of two to five words. Every number has a unit and a plain caption.
    Avoid: paragraphs inside tiles, equal-size tiles everywhere, icons as filler, more than twelve tiles.
    Look notes: the first .card in a .grid becomes the dark hero tile by itself; inside it set muted text, kickers and badges to a light color so they stay readable. The look makes --pf-color-border transparent, so draw dividers with color-mix(in srgb, currentColor 15%, transparent). Primary-colored text on the page background is too faint for body-size links: keep those ink-colored and underlined.`),
  s('terminal', 'Terminal session', 'Retro screens', 'terminal', 'dark', ['landing', 'docs', 'waitlist'],
    'A CLI session: monospace, $ prompt, blinking cursor, window dots on cards.',
    `Direction: a developer tool presented as the terminal it lives in. Credible to people who read man pages.
    Layout: hero is a terminal window card showing the install command and its real output. The h1 sits above it as a plain statement. Sections read like command output: a usage block, an options table, examples as paired "command then result" blocks in <pre><code>. End with the one-line install again.
    Typography: monospace throughout, sizes kept few. Use weight and spacing for hierarchy, not size.
    Color: the look supplies the phosphor palette. Use the accent for prompts and success output only.
    Copy: terse, exact, lowercase where a shell would be. Real flags, real paths, real exit output.
    Avoid: marketing adjectives, emoji, rounded friendly cards, fake typing animation that needs JavaScript.
    Look notes: the look already adds the "$ " prompt and a cursor to the h1, window dots to every .card and "> " markers to lists inside main. Do not draw those yourself.`),
  s('bbs', 'ANSI board', 'Retro screens', 'bbs', 'dark', ['landing', 'blog', 'portfolio'],
    '1993 dial-up board: black, block shading, cyan and magenta, [C]onnect menu.',
    `Direction: a bulletin board login screen from 1993, used sincerely. Nostalgic, readable, navigable.
    Layout: a banner header with the board name in block characters or heavy type, then a main menu as a list of bracketed hotkey links like [M]essages, [F]iles, [W]ho is online. Content areas are boxed panels with titles. Include a "last callers" or "latest posts" table and a status line at the bottom.
    Typography: monospace, fixed rhythm, uppercase labels.
    Color: the look supplies cyan, magenta and block shading. Keep body text light on black.
    Copy: board voice: short system messages, handles instead of names, dates and counts in columns.
    Avoid: modern rounded UI, hero images, long prose, anything that needs a mouse to understand.
    Look notes: the look decorates the h1 with its own block characters and a menu line, and marks each h2. Keep the h1 text short (under 20 characters) so that line does not wrap on a phone, and do not add your own decorations around headings.`),
  s('synthwave', 'Synthwave', 'Retro screens', 'synthwave', 'dark', ['landing', 'waitlist', 'portfolio'],
    '1980s sunset gradient, chrome italic headline, perspective grid floor.',
    `Direction: an 80s album cover as a launch page. Big mood up top, clear information below.
    Layout: full-height hero with the chrome headline centered over the horizon, one line under it and one button. Below the hero switch to calm dark panels: a three-column list of what it is, a schedule or track list as a table, and a sign-up form.
    Typography: italic display headline once; everything else in a clean sans so it stays legible.
    Color: the look supplies sunset and grid. Do not put body text over the gradient.
    Copy: short and stylish in the hero, plain and useful in the panels.
    Avoid: repeating the chrome effect, neon body text, more than one full-height section.
    Look notes: white text on the look's pink button is too faint. Give calls to action background: var(--pf-color-accent) with color: var(--pf-color-canvas).`),
  s('whitecube', 'White cube', 'Gallery', 'whitecube', 'light', ['portfolio', 'shop', 'blog'],
    'Gallery walls: white, light display type, shadowed figures, small-caps captions.',
    `Direction: a gallery wall. The work is everything, the interface nearly disappears.
    Layout: a minimal header with the name and three links. An opening statement of one or two sentences in light display type. The work as <figure> elements with <figcaption>, in a loose grid with a lot of space; vary sizes, one piece per row on phones. Draw each piece as an inline SVG composition or a CSS gradient study, never an empty box. End with a short biography and contact line.
    Typography: light weight display type, small-caps captions with title, medium and year.
    Color: white, black and the work itself.
    Copy: sparse. Titles, dates, materials. One paragraph of statement at most.
    Avoid: cards, buttons that shout, badges, hover text overlays, more than one typeface.
    Look notes: this look sets captions and muted text too pale and small to read. Set figcaption and .muted to color-mix(in srgb, var(--pf-color-ink) 65%, var(--pf-color-canvas)) at 0.875rem or larger. The first child of each figure gets the shadow, so put the artwork first.`),
  s('darkroom', 'Darkroom', 'Gallery', 'darkroom', 'dark', ['portfolio', 'blog'],
    'Near-black with a red safelight glow and thin uppercase headlines.',
    `Direction: a photographer's contact sheet viewed in a darkroom. Moody, slow, deliberate.
    Layout: a thin uppercase title line, then a contact-sheet grid of <figure> frames with frame numbers in the captions. One selected frame shown large with a longer caption. A short text column about the series. Contact line at the end.
    Typography: thin uppercase headings with wide spacing, small quiet captions.
    Color: the look supplies near-black and safelight red. Red appears as glow and markers only.
    Copy: caption voice: place, date, a short observation.
    Avoid: bright surfaces, colorful accents, crowded text, call-to-action banners.`),
  s('storefront', 'Storefront', 'Shop', 'storefront', 'light', ['shop', 'landing'],
    'Clean product tiles, bold prices, a green buy button.',
    `Direction: a small shop that is easy to buy from. Product first, price visible, one tap to buy.
    Layout: header with shop name, three categories and a cart .icon-button with a count. A featured product hero with name, one-line benefit, price in [data-price] and a buy button. A product grid of .tile items, each with art, name, price and button; use .subgrid-cards so names, prices and buttons line up. Then shipping and returns as three short points, and reviews with .rating.
    Typography: clear sans, bold prices, small muted meta.
    Color: neutral page, green only on buy buttons, was-prices in <s>.
    Copy: product names people would search for, exact prices, delivery times in days.
    Avoid: hiding prices, "learn more" buttons, hero sliders, a hand-rolled cart (the cart is @profullstack/cart).`),
  s('boutique', 'Boutique', 'Shop', 'boutique', 'light', ['shop', 'landing', 'portfolio'],
    'Luxury ivory and black, spaced serif capitals, gold rules, centered.',
    `Direction: a luxury house. Slow, centered and confident enough to say very little.
    Layout: centered wordmark in spaced capitals between thin gold rules. One large product or collection statement with a single quiet link. A three-item collection row with name and price under each piece. A short heritage paragraph in a narrow centered measure. Footer with stockists and care.
    Typography: serif capitals with wide letter spacing for titles, a refined serif for text. Small sizes, lots of air.
    Color: ivory, black and gold rules. Nothing else.
    Copy: few words, no exclamation marks, materials and provenance instead of claims.
    Avoid: discount language, badges, dense grids, bright buttons, more than three items per row.
    Look notes: gold is for rules and borders only, never text. Set letter-spacing: 0 on text that is not in capitals. This style overrides the shop recipe: no cart button, no reviews, three pieces.`),
  s('docs', 'Plain docs', 'Utility', null, 'auto', ['docs', 'blog'],
    'The house theme as is: readable documentation with code, tables and a sidebar.',
    `Direction: documentation people can scan in ten seconds and read for ten minutes. No decoration.
    Layout: header with the project name, version badge and three links. A narrow nav of section links beside a .prose article, in a two-column grid of your own. The article opens with what the thing is in one sentence and an install block, then task-based sections with code blocks, an options table, and a troubleshooting section built from details.accordion. End with next steps as a link list.
    Typography: the default scale. Headings as sentence case tasks ("Install", "Deploy a site").
    Color: the house tokens in whichever theme the reader's system uses. Alerts only for real warnings.
    Copy: second person, present tense, one instruction per sentence. Every command is copyable and real.
    Avoid: hero sections, marketing claims, screenshots of text, nested cards.`),
  s('operator', 'Operator dashboard', 'Utility', null, 'dark', ['dashboard'],
    'Dark, dense status board: stat tiles, tables, rings and a timeline.',
    `Direction: a control room screen for someone who checks it fifty times a day. Dense, calm, legible.
    Layout: an app header with name, environment badge and a segmented range control. A row of four .stat tiles with trend markers. A two-column area: left a table of the main entities with status badges, right a .ring or meter group and an ol.timeline of recent events. A second table or a .media list below.
    Typography: compact sizes, tabular numbers, uppercase micro labels.
    Color: dark theme tokens. Status tones (success, warning, danger) carry meaning and appear with text labels.
    Copy: nouns and numbers. Units on everything. Timestamps relative ("4 min ago").
    Avoid: hero text, illustrations, large padding, charts drawn as images, color without a label.`),
];

export const CATEGORIES = ['High converting', 'Modern', 'Magazine', 'Retro screens', 'Gallery', 'Shop', 'Utility', 'Mine'];

const ID_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
const file = (id: string) => path.join(stylesDir(), `${id}.json`);

function loadCustom(): Style[] {
  let names: string[] = [];
  try { names = fs.readdirSync(stylesDir()).filter((f) => f.endsWith('.json')); } catch { return []; }
  const out: Style[] = [];
  for (const f of names) {
    try { out.push({ ...JSON.parse(fs.readFileSync(path.join(stylesDir(), f), 'utf8')), id: f.slice(0, -5), custom: true }); } catch { /* skip a broken file */ }
  }
  return out;
}

/** Built-ins plus saved styles. A saved style with a built-in's id replaces it. */
export function listStyles(): Style[] {
  const custom = loadCustom();
  const mine = new Map(custom.map((c) => [c.id, c]));
  return [...BUILTIN.map((b) => mine.get(b.id) ?? b), ...custom.filter((c) => !BUILTIN.some((b) => b.id === c.id))];
}

export function getStyle(id: string): Style {
  const found = listStyles().find((x) => x.id === id);
  if (!found) throw new Error(`no style "${id}". Run "hqdesign styles" to see the list.`);
  return found;
}

export interface SaveStyle { id: string; from?: string; name?: string; category?: string; look?: string | null; theme?: Style['theme']; summary?: string; bestFor?: string[]; prompt?: string; append?: string }

/** Save a style of your own: start from any style (`from`), then replace or extend its prompt. */
export function saveStyle(a: SaveStyle): Style {
  if (!ID_RE.test(a.id)) throw new Error('style id: lowercase letters, digits and dashes, up to 48 characters');
  const existing = listStyles().find((x) => x.id === a.id);
  const base = a.from ? getStyle(a.from) : existing;
  if (!base && !a.prompt) throw new Error('a new style needs a prompt, or "from" naming the style to start from');
  let prompt = (a.prompt ?? base?.prompt ?? '').trim();
  if (a.append) prompt = `${prompt}\n${a.append.trim()}`;
  const builtin = BUILTIN.find((b) => b.id === a.id);
  const style: Style = {
    id: a.id,
    name: a.name ?? (existing?.name || (base ? `${base.name} (mine)` : a.id)),
    category: a.category ?? (builtin ? builtin.category : existing?.category ?? 'Mine'),
    look: a.look !== undefined ? a.look : base?.look ?? null,
    theme: a.theme ?? base?.theme ?? 'auto',
    summary: a.summary ?? base?.summary ?? '',
    bestFor: a.bestFor ?? base?.bestFor ?? [],
    prompt,
    custom: true,
    base: a.from ?? existing?.base ?? (builtin ? a.id : undefined),
  };
  fs.mkdirSync(stylesDir(), { recursive: true });
  const { id: _id, custom: _c, ...body } = style;
  fs.writeFileSync(file(a.id), JSON.stringify(body, null, 2) + '\n');
  return style;
}

/** Delete a saved style. For a changed built-in this restores the original. */
export function removeStyle(id: string): { removed: string; restored: boolean } {
  if (!ID_RE.test(id) || !fs.existsSync(file(id))) throw new Error(`"${id}" is not a saved style (built-ins cannot be removed)`);
  fs.rmSync(file(id));
  return { removed: id, restored: BUILTIN.some((b) => b.id === id) };
}
