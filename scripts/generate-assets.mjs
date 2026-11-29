// Generates PLAYZO brand/visual assets (SVG + raster) from code.
// Usage: NODE_PATH=$(npm root -g) node scripts/generate-assets.mjs
// Requires `sharp` (not a project dependency; only needed to regenerate assets).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const sharp = createRequire(import.meta.url)('sharp');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const out = (p) => {
  const f = join(root, p);
  mkdirSync(dirname(f), { recursive: true });
  return f;
};

// Photoreal sources (Blender Cycles renders, see scripts/blender/). When present they replace the vector
// fallbacks for hero, empty-library and the og background. Logo, mark and app icons always stay vector.
const photo = (name) => {
  const f = join(root, '..', 'design-src', 'photoreal', name);
  return existsSync(f) ? f : null;
};

const DARK = { bg: '#0B0D12', surface: '#121722', text: '#F5F7FA', muted: '#9AA3B2', accent: '#8B7CFF' };
const LIGHT_ACCENT = '#6A5AE0';

// ---------- Mark: a "P" whose counter is a play triangle ----------
const markShapes = (fill) =>
  `<path fill="${fill}" stroke="${fill}" stroke-width="3" stroke-linejoin="round" fill-rule="evenodd" ` +
  `d="M14 8H36A20 20 0 0 1 36 48H28V56H14Z M27 18L43 28L27 38Z"/>`;
// shape bbox is x 14..56, y 8..56 -> centre (35,32); shift so it is centred in 64x64
const markGroup = (fill, size = 64, x = 0, y = 0) =>
  `<g transform="translate(${x} ${y}) scale(${size / 64}) translate(-3 0)">${markShapes(fill)}</g>`;

const markSvg = (fill) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="PLAYZO">${markGroup(fill)}</svg>`;

// ---------- Wordmark drawn as geometric strokes (no font dependency) ----------
const letters = [
  { w: 17.5, d: '<path d="M0 28V0H10.5a7 7 0 0 1 0 14H0"/>' },
  { w: 16, d: '<path d="M0 0V28H16"/>' },
  { w: 20, d: '<path d="M0 28L10 0L20 28M4.5 17H15.5"/>' },
  { w: 20, d: '<path d="M0 0L10 14L20 0M10 14V28"/>' },
  { w: 18, d: '<path d="M0 0H18L0 28H18"/>' },
  { w: 20, d: '<rect x="0" y="0" width="20" height="28" rx="10"/>' },
];
const GAP = 9;
const wordmark = (color) => {
  let x = 0;
  const parts = letters.map((l) => {
    const g = `<g transform="translate(${x} 0)">${l.d}</g>`;
    x += l.w + GAP;
    return g;
  });
  const width = x - GAP;
  return {
    width,
    svg: `<g fill="none" stroke="${color}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">${parts.join('')}</g>`,
  };
};

const logoSvg = (textColor, markColor) => {
  const wm = wordmark(textColor);
  const W = 70 + wm.width + 4;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.ceil(W)} 64" role="img" aria-label="PLAYZO">` +
    `${markGroup(markColor, 56, 0, 4)}<g transform="translate(70 18)">${wm.svg}</g></svg>`;
};

writeFileSync(out('assets/brand/playzo-mark.svg'), markSvg(DARK.accent));
writeFileSync(out('assets/brand/playzo-logo.svg'), logoSvg(DARK.text, DARK.accent));
writeFileSync(out('assets/brand/playzo-logo-light.svg'), logoSvg(DARK.bg, LIGHT_ACCENT));
writeFileSync(out('favicon.svg'), markSvg(DARK.accent));

// ---------- Isometric scene helpers ----------
const P = (cx, cy) => (dx, dy) => `${(cx + dx).toFixed(1)},${(cy + dy).toFixed(1)}`;
let gid = 0;
const cube = (cx, cy, s, c, h = s) => {
  const p = P(cx, cy);
  const k = 0.866 * s;
  const id = ++gid;
  const top = [p(0, 0), p(k, -s / 2), p(0, -s), p(-k, -s / 2)];
  const left = [p(0, 0), p(-k, -s / 2), p(-k, -s / 2 + h), p(0, h)];
  const right = [p(0, 0), p(k, -s / 2), p(k, -s / 2 + h), p(0, h)];
  const face = (pts, from, to, n) =>
    `<linearGradient id="f${id}${n}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>` +
    `<polygon points="${pts.join(' ')}" fill="url(#f${id}${n})" stroke="${to}" stroke-width="${Math.max(2, s / 14)}" stroke-linejoin="round"/>`;
  return `<defs></defs>${face(left, c.l1, c.l2, 'l')}${face(right, c.r1, c.r2, 'r')}${face(top, c.t1, c.t2, 't')}`;
};
const violet = { t1: '#B9AFFF', t2: '#8B7CFF', l1: '#7C6CF2', l2: '#5547C8', r1: '#5A4BCB', r2: '#3B3190' };
const blue = { t1: '#9CC6FF', t2: '#5E96F0', l1: '#4F85E6', l2: '#33569F', r1: '#365FB3', r2: '#223C78' };
const slate = { t1: '#5A647C', t2: '#3E475C', l1: '#38405A', l2: '#252B3D', r1: '#272D40', r2: '#171B28' };

const sphere = (cx, cy, r, c1, c2) => {
  const id = ++gid;
  return `<radialGradient id="s${id}" cx="0.35" cy="0.3" r="0.85"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#s${id})"/>`;
};
const glow = (cx, cy, rx, ry, color, o) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${color}" opacity="${o}" filter="url(#blur)"/>`;
const shadow = (cx, cy, rx) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${rx * 0.28}" fill="#000" opacity="0.45" filter="url(#blur2)"/>`;
const common = `<filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="90"/></filter>` +
  `<filter id="blur2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>`;

// ---------- Hero 1920x1100 (visual mass on the right, empty left) ----------
const heroSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1100" viewBox="0 0 1920 1100">
<defs>${common}<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B0D12"/><stop offset="1" stop-color="#0F1322"/></linearGradient></defs>
<rect width="1920" height="1100" fill="url(#bg)"/>
${glow(1450, 520, 520, 380, '#8B7CFF', 0.35)}
${glow(1700, 820, 380, 260, '#3F73D9', 0.3)}
${glow(1200, 300, 260, 160, '#5547C8', 0.2)}
${shadow(1400, 800, 330)}${shadow(1690, 905, 200)}${shadow(1190, 905, 130)}
${cube(1400, 700, 230, violet, 230)}
${cube(1690, 850, 150, blue, 150)}
${cube(1190, 880, 95, slate, 95)}
${sphere(1560, 330, 95, '#C9C1FF', '#5547C8')}
${sphere(1230, 420, 46, '#A9CBFF', '#33569F')}
${sphere(1830, 560, 30, '#C9C1FF', '#6F5FE0')}
<ellipse cx="1470" cy="300" rx="250" ry="70" fill="none" stroke="#8B7CFF" stroke-opacity="0.35" stroke-width="3"/>
<ellipse cx="1470" cy="300" rx="310" ry="90" fill="none" stroke="#5E96F0" stroke-opacity="0.18" stroke-width="2"/>
<g fill="#F5F7FA" opacity="0.5"><circle cx="1100" cy="620" r="3"/><circle cx="1750" cy="260" r="2.5"/><circle cx="1880" cy="760" r="3"/><circle cx="1010" cy="860" r="2"/><circle cx="1620" cy="1010" r="2.5"/></g>
</svg>`;
writeFileSync(out('../design-src/hero.svg'), heroSvg);
const heroPhoto = photo('hero.webp');
if (heroPhoto) await sharp(heroPhoto).resize(1920, 1100, { fit: 'cover' }).webp({ quality: 84, effort: 6 }).toFile(out('assets/hero/hero-playzo.webp'));
else await sharp(Buffer.from(heroSvg)).webp({ quality: 82 }).toFile(out('assets/hero/hero-playzo.webp'));

// ---------- Empty library 1000x700 ----------
const emptySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="700" viewBox="0 0 1000 700">
<defs>${common.replace('stdDeviation="90"', 'stdDeviation="60"')}</defs>
<rect width="1000" height="700" fill="#121722"/>
${glow(500, 380, 330, 200, '#8B7CFF', 0.28)}
${shadow(500, 520, 260)}
${cube(500, 470, 190, slate, 40)}
<polygon points="500,451 631.6,375 500,299 368.4,375" fill="#0B0D12" opacity="0.85"/>
<rect x="430" y="150" width="140" height="140" rx="26" transform="rotate(-8 500 220)" fill="none" stroke="#8B7CFF" stroke-width="4" stroke-dasharray="14 12" opacity="0.85"/>
${cube(720, 400, 60, violet, 60)}
${sphere(300, 300, 28, '#A9CBFF', '#33569F')}
</svg>`;
writeFileSync(out('../design-src/empty-library.svg'), emptySvg);
const emptyPhoto = photo('empty-library.webp');
if (emptyPhoto) await sharp(emptyPhoto).resize(1000, 700, { fit: 'cover' }).webp({ quality: 86, effort: 6 }).toFile(out('assets/placeholders/empty-library.webp'));
else await sharp(Buffer.from(emptySvg)).webp({ quality: 85 }).toFile(out('assets/placeholders/empty-library.webp'));

// ---------- Social cover 1200x630 ----------
const wm = wordmark(DARK.text);
const wmScale = 3.4;
const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs>${common}</defs>
<rect width="1200" height="630" fill="${DARK.bg}"/>
${glow(930, 330, 320, 240, '#8B7CFF', 0.32)}
${glow(1050, 520, 220, 150, '#3F73D9', 0.25)}
${shadow(930, 470, 190)}
${cube(930, 410, 135, violet, 135)}
${cube(1090, 500, 80, blue, 80)}
${sphere(1010, 190, 50, '#C9C1FF', '#5547C8')}
<g transform="translate(80 150)">${markGroup(DARK.accent, 84)}</g>
<g transform="translate(80 300) scale(${wmScale})">${wm.svg}</g>
<text x="84" y="470" font-family="Inter, 'Helvetica Neue', Arial, sans-serif" font-size="40" font-weight="500" fill="${DARK.muted}" letter-spacing="0.5">Open. Play. Enjoy.</text>
</svg>`;
writeFileSync(out('../design-src/og-cover.svg'), ogSvg);
const ogBg = photo('og-cover-bg.webp');
if (ogBg) {
  // Photoreal background + exact brand text drawn in code (image models garble lettering).
  const ogText = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<g transform="translate(80 150)">${markGroup(DARK.accent, 84)}</g>
<g transform="translate(80 300) scale(${wmScale})">${wm.svg}</g>
<text x="84" y="470" font-family="Inter, 'Helvetica Neue', Arial, sans-serif" font-size="40" font-weight="500" fill="${DARK.muted}" letter-spacing="0.5">Open. Play. Enjoy.</text>
</svg>`;
  await sharp(ogBg).resize(1200, 630, { fit: 'cover' }).composite([{ input: Buffer.from(ogText) }]).png().toFile(out('assets/brand/og-cover.png'));
} else {
  await sharp(Buffer.from(ogSvg)).png().toFile(out('assets/brand/og-cover.png'));
}

// ---------- App icons ----------
const iconSvg = (markSize) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<defs>${common.replace('stdDeviation="90"', 'stdDeviation="50"')}</defs>
<rect width="512" height="512" fill="${DARK.bg}"/>
${glow(256, 256, 170, 170, '#8B7CFF', 0.35)}
${markGroup(DARK.accent, markSize, (512 - markSize) / 2, (512 - markSize) / 2)}
</svg>`;
const icon512 = await sharp(Buffer.from(iconSvg(310))).png().toBuffer();
await sharp(icon512).toFile(out('icons/app-icon-512.png'));
await sharp(icon512).resize(192, 192).png().toFile(out('icons/app-icon-192.png'));
await sharp(Buffer.from(iconSvg(250))).png().toFile(out('icons/app-icon-maskable-512.png'));

console.log('assets generated');
