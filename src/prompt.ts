// Turns a style, a page kind and a brief into the prompt a model (or any coding agent) designs from.
// The contract section is the short form of @profullstack/css AGENTS.md plus @profullstack/modern-css.
import type { Style } from './styles.ts';

export interface Kind { id: string; name: string; recipe: string }

export const KINDS: Kind[] = [
  { id: 'landing', name: 'Landing page', recipe: 'Header with name and 3 links. Hero (h1, one supporting sentence, primary action, optional secondary). Proof (numbers or quotes). 3 to 6 features. How it works in 3 steps. Pricing or offer. FAQ with details.accordion. Closing call to action. Footer.' },
  { id: 'waitlist', name: 'Waitlist page', recipe: 'One screen. Name, h1, one sentence, an email form with a visible label and a submit button, three short bullets of what subscribers get, one line of proof, footer.' },
  { id: 'pricing', name: 'Pricing page', recipe: 'Header. h1 and one sentence. 3 plan cards whose names, prices, feature lists and buttons line up (.subgrid-cards). A comparison table. FAQ with details.accordion. Closing call to action. Footer.' },
  { id: 'docs', name: 'Docs page', recipe: 'Header with name and version. Section nav beside a .prose article (.split). What it is, install, 3 task sections with code blocks, an options table, troubleshooting accordion, next steps.' },
  { id: 'portfolio', name: 'Portfolio', recipe: 'Name and short statement. 6 to 9 works as figure + figcaption with art drawn in inline SVG or CSS. Short about section. Contact line. Footer.' },
  { id: 'shop', name: 'Shop', recipe: 'Header with categories and a cart icon-button. Featured product. Product grid of 6 to 8 tiles with name, [data-price] and buy button. Shipping and returns points. Reviews. Footer.' },
  { id: 'dashboard', name: 'Dashboard', recipe: 'App header with a range control. 4 stat tiles with trends. Main table with status badges. Side column with rings or meters and a timeline. Second table or list.' },
  { id: 'blog', name: 'Blog index', recipe: 'Masthead. One featured post with headline, standfirst and date. List of 6 more posts with date and two lines. Newsletter form with a label. Footer.' },
];

export const getKind = (id: string): Kind => {
  const k = KINDS.find((x) => x.id === id);
  if (!k) throw new Error(`no page kind "${id}". Kinds: ${KINDS.map((x) => x.id).join(', ')}`);
  return k;
};

export const LAYOUT_CLASSES = ['container', 'prose', 'stack', 'cluster', 'grid', 'split', 'section'];
export const COMPONENT_CLASSES = ['card', 'button', 'alert', 'badge', 'carousel', 'scroller', 'scroller-frame', 'tile', 'icon-button', 'menu', 'media', 'thumb', 'avatar', 'avatar-group', 'calendar', 'event', 'field-group', 'swatches', 'segmented', 'toasts', 'steps', 'skeleton', 'stat', 'ring', 'breadcrumbs', 'pagination', 'rating', 'dropzone', 'timeline', 'inbox'];
export const MODERN_CLASSES = ['subgrid-cards', 'subgrid-card', 'squircle', 'corner-bevel', 'corner-notch', 'corner-scoop', 'stuck-header', 'stuck-header-bar', 'grid-rules', 'accordion', 'reading-flow-grid', 'reading-flow-flex'];

const head = (style: Style) => [
  `<html lang="en"${style.look ? ` data-look="${style.look}"` : ''}${style.theme !== 'auto' && !style.look ? ` data-theme="${style.theme}"` : ''}>`,
  '<link rel="stylesheet" href="vendor/css/profullstack.css">',
  ...(style.look ? ['<link rel="stylesheet" href="vendor/css/looks.css">'] : []),
  '<link rel="stylesheet" href="vendor/modern-css/modern.css">',
].join('\n');

export function contract(style: Style): string {
  return `You write one complete, production-quality HTML page. It is styled by two house stylesheets that are already on disk, so you write semantic HTML, use their class names, and add a small <style> block only for layout this page needs.

Use exactly this opening and these stylesheet links, in this order (the paths are relative and correct):
${head(style)}

Stylesheet contract (@profullstack/css):
- Native elements are styled already: headings, p, a, button, form controls, table, details, dialog, progress, meter, blockquote, pre, code, figure. Start from them.
- Layout classes, the complete list: ${LAYOUT_CLASSES.map((c) => '.' + c).join(' ')}. Options: data-space="sm|lg" on .stack, data-columns="2|3|4" on .grid, data-rules on .grid or .cluster for divider lines, data-justify="between|end|center" on .cluster.
- Components: .card, a.button (native <button> is styled), data-variant="secondary|ghost|danger", .alert and .badge with data-tone="success|warning|danger", .stat with [data-trend="up|down"], .ring with style="--value: 72", .steps, ol.timeline, .media with .thumb or .avatar, .tile, .icon-button, .rating, .field-group, .segmented, nav.breadcrumbs, nav.pagination.
- Utilities: .muted, .eyebrow (small uppercase kicker), .surface, .text-center, .text-balance, .nowrap, .sr-only.
- Tokens, the complete list of --pf-* custom properties. Colors: --pf-color-canvas (page), --pf-color-surface, --pf-color-surface-raised, --pf-color-ink (text), --pf-color-ink-muted, --pf-color-border, --pf-color-primary, --pf-color-primary-hover, --pf-color-on-primary, --pf-color-accent, --pf-color-success, --pf-color-warning, --pf-color-danger, --pf-color-info. Space: --pf-space-1 to --pf-space-8. Type: --pf-font-sans, --pf-font-mono, --pf-text-xs, --pf-text-sm, --pf-text-md, --pf-text-lg, --pf-text-xl, --pf-text-display, --pf-leading-tight, --pf-leading-normal. Shape: --pf-radius-sm, --pf-radius-md, --pf-radius-lg, --pf-radius-pill, --pf-shadow-sm, --pf-shadow-md. Widths: --pf-content-width, --pf-prose-width. In your <style> block use only these names. Do not write hex or rgb colors of your own: the look sets the palette.
${style.look ? `- The look "${style.look}" is on <html>. It repaints every component. Do not fight it with a second palette or your own fonts.` : `- No look is set: this is the plain house theme${style.theme === 'auto' ? ', following the reader\'s light or dark setting' : ` (${style.theme})`}.`}

Modern layout helpers (@profullstack/modern-css), all optional and safe:
- .subgrid-cards on a grid with --card-rows: N, and .subgrid-card on each card, so the same row lines up across cards. N must equal the number of direct children in each card.
- .squircle, .corner-bevel, .corner-notch, .corner-scoop on anything with a border-radius.
- .stuck-header wrapping a full-width .stuck-header-bar for a sticky header that changes once scrolled.
- details.accordion for an FAQ that animates open.
- CSS functions: write the plain value first, then the function: font-size: 3rem; font-size: --fluid(2rem, 3rem);

Rules:
- Output only the HTML document, from <!doctype html> to </html>. No commentary, no Markdown fences.
- One file. No external requests of any kind: no web fonts, no CDN scripts, no remote images. Draw imagery as inline SVG or CSS gradients built from tokens. No JavaScript unless the brief asks for behavior.
- Include <meta charset>, <meta name="viewport" content="width=device-width, initial-scale=1">, a real <title> and a meta description.
- Exactly one h1. Headings step down in order. Every image or SVG that carries meaning has a text alternative. Every form control has a visible <label>.
- It must work at 375px wide with no horizontal scrolling, and at 1280px. Wrap page content in .container.
- Do not invent class names from other frameworks (no Tailwind, no Bootstrap). A class you add must be defined in your own <style> block.
- Write real copy for the brief. Never lorem ipsum, never placeholder brand names, never "Feature 1". No em dashes.
- Text must stay readable: keep normal text at 4.5:1 contrast or better and at least 14px.`;
}

export interface PromptInput { style: Style; kind: Kind; brief: string; current?: string; findings?: string[]; instructions?: string }

export function compose(a: PromptInput): { system: string; user: string } {
  const parts = [
    `STYLE: ${a.style.name}\n${a.style.prompt}`,
    `PAGE: ${a.kind.name}\n${a.kind.recipe}`,
    `BRIEF:\n${a.brief.trim()}`,
  ];
  if (a.current) {
    parts.push(`CURRENT PAGE (revise this; keep what works):\n${a.current}`);
    if (a.findings?.length) parts.push(`PROBLEMS MEASURED IN A REAL BROWSER (fix every one):\n${a.findings.map((f) => `- ${f}`).join('\n')}`);
    parts.push(`CHANGES ASKED FOR:\n${a.instructions?.trim() || 'Fix the measured problems and tighten the design in the style above.'}`);
    parts.push('Return the full revised HTML document.');
  } else {
    if (a.instructions?.trim()) parts.push(`EXTRA DIRECTION:\n${a.instructions.trim()}`);
    parts.push('Design the page now. Return the full HTML document.');
  }
  return { system: contract(a.style), user: parts.join('\n\n') };
}

/** Pull the HTML document out of whatever a model wrapped it in. */
export function extractHtml(text: string): string {
  const fenced = text.match(/```(?:html)?\s*\n([\s\S]*?)```/i);
  let t = fenced && /<html[\s>]/i.test(fenced[1]) ? fenced[1] : text;
  const start = t.search(/<!doctype html|<html[\s>]/i);
  if (start < 0) throw new Error('the model did not return an HTML document');
  const end = t.toLowerCase().lastIndexOf('</html>');
  if (end < start) throw new Error('the model stopped before </html> (output was cut off). Try again, or ask for a shorter page.');
  t = t.slice(start, end + 7);
  return (/^<!doctype/i.test(t) ? t : '<!doctype html>\n' + t).trim() + '\n';
}
