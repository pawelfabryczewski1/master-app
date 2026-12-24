// The rules that keep the base reusable. A broken rule stops the build.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const files = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true, recursive: true })
  .filter((f) => f.isFile() && /\.(ts|tsx|css|html)$/.test(f.name)).map((f) => relative(root, join(f.parentPath, f.name)));
const text = (f: string) => readFileSync(join(root, f), 'utf8');
const core = files('src/core');

describe('core stays general', () => {
  it('never uses src/app or dev', () => {
    const bad = core.flatMap((f) => [...text(f).matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)]
      .map((m) => relative(root, resolve(root, dirname(f), m[1])))
      .filter((to) => /^(src\/app|dev|tests)(\/|$)/.test(to)).map((to) => `${f} uses ${to}`));
    expect(bad).toEqual([]);
  });
  it('knows no sport, no gym term and no app name', () => {
    const words = /master ?app|level ?app|fitness|\bgyms?\b|work-?outs?|exercises?|circuits?|muscles?|journeys?|training|athlet|\bsports?\b|\breps?\b|repetition|amrap|dumbbell|barbell|volleyball|soccer|football|tennis|golf/i;
    const bad = [...core, 'index.html', 'tv/index.html', 'src/tv.tsx'].flatMap((f) => text(f).split('\n')
      .flatMap((line, i) => { const m = line.match(words); return m ? [`${f}:${i + 1} "${m[0]}"`] : []; }));
    expect(bad).toEqual([]);
  });
  it('the app itself names no other app', () => {
    const bad = [...files('src/app'), 'package.json', 'supabase/config.toml'].filter((f) => /level ?app|my-fitness-app/i.test(text(f)));
    expect(bad).toEqual([]);
  });
});

describe('several apps on one address', () => {
  it('touches shared browser storage only through the two places that add the app id', () => {
    const raw = /\b(?:localStorage|sessionStorage)\b|new Dexie\(|indexedDB\.|caches\.|new BroadcastChannel\(|storageKey|window\.open\(/;
    const allowed: Record<string, RegExp> = {
      'src/core/storage.ts': /Storage/,
      'src/core/data/db.ts': /new Dexie\(name\)/,
      'src/core/launch/boot.ts': /w\.localStorage/,
      'src/core/tv/link/transport.ts': /new BroadcastChannel\(roomName\(code\)\)/,
      'src/core/access/client.ts': /storageKey: scoped\('auth'\)/,
      'src/core/tv/TvScreenSheet.tsx': /window\.open\(.*scoped\('tv'\)/,
    };
    const bad = [...core, ...files('src/app')].flatMap((f) => text(f).split('\n')
      .map((line, i) => ({ line, at: `${f}:${i + 1}` })).filter(({ line }) => raw.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line) && !allowed[f]?.test(line)).map((x) => x.at));
    expect(bad).toEqual([]);
  });
});

describe('words', () => {
  it('no visible text is written in the screens of core', () => {
    // Text between tags, and in the attributes people see or hear.
    const visible = /(?:aria-label|title|placeholder|alt|label)="([^"{]*[A-Za-z]{3}[^"]*)"|>\s*([A-Z][a-z]+(?: [a-z]+)*)\s*<\//g;
    const bad = core.filter((f) => f.endsWith('.tsx')).flatMap((f) => [...text(f).matchAll(visible)].map((m) => `${f}: ${m[1] ?? m[2]}`));
    expect(bad).toEqual([]);
  });
});
