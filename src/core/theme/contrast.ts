import type { ThemeTokens } from './themes.ts';

const channel = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)) as [number, number, number];
};
export const luminance = (hex: string) => { const [r, g, b] = rgb(hex).map(channel); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** Same as CSS color-mix(in srgb, a p%, b). */
export function mix(a: string, b: string, p: number): string {
  const [ra, rb] = [rgb(a), rgb(b)];
  return '#' + ra.map((v, i) => Math.round(v * p + rb[i] * (1 - p)).toString(16).padStart(2, '0')).join('');
}

/** A page washed in the info colour, for a calm part between two others. */
export const infoTint = (t: ThemeTokens) => mix(t.info, t.bg, 0.14);

export interface ContrastCheck { label: string; fg: string; bg: string; ratio: number; ok: boolean }
export const AA = 4.5;

/** Every text/background pair the app draws. WCAG AA for normal text (4.5:1) everywhere, including the giant timer. */
export function checkTheme(t: ThemeTokens): ContrastCheck[] {
  const pairs: [string, string, string][] = [];
  for (const [bgName, bg] of [['bg', t.bg], ['surface', t.surface], ['surface2', t.surface2]] as const) {
    for (const fg of ['text', 'muted', 'accent', 'info', 'notice', 'done', 'danger'] as const) pairs.push([`${fg} on ${bgName}`, t[fg], bg]);
  }
  pairs.push(['button text on accent', t.onAccent, t.accent], ['button text on done', t.onDone, t.done], ['button text on danger', t.onDanger, t.danger]);
  const tint = infoTint(t);
  pairs.push(['info on its page', t.info, tint], ['text on the info page', t.text, tint], ['muted on the info page', t.muted, tint]);
  // Labels in a colour on a light wash of the same colour (bg-done/10 and the like).
  for (const k of ['accent', 'info', 'notice', 'done', 'danger'] as const) for (const [name, bg] of [['bg', t.bg], ['surface', t.surface]] as const) pairs.push([`${k} on its own tint on ${name}`, t[k], mix(t[k], bg, 0.1)]);
  return pairs.map(([label, fg, bg]) => { const ratio = contrast(fg, bg); return { label, fg, bg, ratio, ok: ratio >= AA }; });
}
export const minContrast = (t: ThemeTokens) => Math.min(...checkTheme(t).map((c) => c.ratio));
