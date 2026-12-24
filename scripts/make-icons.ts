// Draws every picture that carries the brand, from src/app/brand.ts and the default theme:
// favicon, home-screen icons, iPhone launch pictures, and the card a TV shows when there is no video.
// Usage: npm run icons (needs Google Chrome or Chromium, and ffmpeg for the TV card).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appConfig } from '../src/app/config.ts';
import { LAUNCH_SCREENS } from '../src/core/launch/screens.ts';
import { THEMES, cssVarName } from '../src/core/theme/themes.ts';

const chrome = process.env.CHROME ?? 'google-chrome';
const tokens = THEMES.find((x) => x.id === appConfig.defaultTheme)!.tokens;
const colours = Object.entries(tokens).map(([k, v]) => [`var(${cssVarName(k)})`, v] as const);
/** Outside a page there are no variables, so the colours are written in. */
const paint = (svg: string) => colours.reduce((s, [name, v]) => s.replaceAll(name, v), svg);
const { icon, mark, word } = appConfig.brand;
const tmp = mkdtempSync(join(tmpdir(), 'icons-'));
for (const d of ['icons', 'splash', 'tv']) mkdirSync(`public/${d}`, { recursive: true });

/** The icon filling `share` of a square; `radius` in percent. */
function square(share: number, radius: number): string {
  const scale = (100 * share) / Math.max(icon.width, icon.height);
  const x = (100 - icon.width * scale) / 2, y = (100 - icon.height * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="${radius}" fill="${tokens.bg}"/><g transform="translate(${x} ${y}) scale(${scale})">${paint(icon.svg)}</g></svg>`;
}

function shoot(html: string, file: string, w: number, h: number): void {
  const page = join(tmp, 'page.html');
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>*{margin:0}html,body{width:100%;height:100%;overflow:hidden;background:${tokens.bg};color:${tokens.text}}svg{display:block}</style>${html}`);
  // Chrome's window is never narrower than about 500 px, so small pictures are cut out of a larger one.
  const W = Math.max(w, 600), H = Math.max(h, 600);
  const shot = join(tmp, 'shot.png');
  execFileSync(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--window-size=${W},${H}`, `--screenshot=${shot}`, `file://${page}`], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', shot, '-vf', `crop=${w}:${h}:0:0`, file]);
}
const sized = (svg: string, px: number) => svg.replace('<svg ', `<svg width="${px}" height="${px}" `);

writeFileSync('public/favicon.svg', square(0.68, 22));
shoot(sized(square(0.66, 0), 180), 'public/icons/apple-touch-icon.png', 180, 180);
shoot(sized(square(0.66, 0), 192), 'public/icons/icon-192.png', 192, 192);
shoot(sized(square(0.66, 0), 512), 'public/icons/icon-512.png', 512, 512);
// Android may cut a maskable icon down to a circle of 80%.
shoot(sized(square(0.52, 0), 512), 'public/icons/icon-maskable-512.png', 512, 512);
// Launch pictures are the plain background of the splash, so there is no white flash before it.
for (const [w, h, r] of LAUNCH_SCREENS) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=${tokens.bg.replace('#', '0x')}:s=${w * r}x${h * r},format=rgb24`, '-frames:v', '1', `public/splash/launch-${w * r}x${h * r}.png`]);
}
const card = join(tmp, 'card.png');
shoot(`<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:Inter,system-ui,Arial,sans-serif;text-align:center">
${mark ? `<svg width="150" style="margin-bottom:28px" fill="none" viewBox="0 0 ${mark.width} ${mark.height}">${paint(mark.svg)}</svg>` : ''}<svg width="420" viewBox="0 0 ${word.width} ${word.height}">${paint(word.svg)}</svg>
<p style="font-size:62px;font-weight:800;margin-top:40px">Continue on your iPhone</p>
<p style="font-size:32px;margin-top:22px;color:${tokens.muted}">The next video plays here again</p></div>`, card, 1280, 720);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-i', card, '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', '4', '-r', '25', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-tune', 'stillimage', '-c:a', 'aac', '-b:a', '8k', '-movflags', '+faststart', 'public/tv/follow-on-iphone.mp4']);
rmSync(tmp, { recursive: true });
console.log('Icons, launch pictures and TV card written to public/.');
