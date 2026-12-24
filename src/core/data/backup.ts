import type Dexie from 'dexie';
import { config } from '../config';
import { modules, type AppModule } from '../modules';
import { local } from '../storage';
import { coreDb, moduleDb } from './db';

/**
 * Everything on the device in one file: the base and the tables of every module. A module does nothing
 * for it. Files of other apps are refused, and a file that can't be read completely changes nothing.
 */
export interface BackupFile {
  app: string;
  kind: 'backup';
  version: 1;
  exportedAt: string;
  core: Tables;
  /** Kept outside the database because they are needed before it opens. */
  prefs: Record<string, string>;
  modules: Record<string, { version: number; tables: Tables }>;
}
type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

const PREFS = ['launch', 'language'];
const latest = (m: AppModule) => Math.max(...m.tables!.map((v) => v.version));
const stored = () => modules().filter((m) => m.tables?.length);

// ---------- files inside records ----------
const isPlain = (x: unknown): x is Row => !!x && Object.getPrototypeOf(x) === Object.prototype;

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
/** Pictures, videos and dates become text; everything else in a record already is. */
async function encode(x: unknown): Promise<unknown> {
  if (x instanceof Blob) return { $blob: await toBase64(x), type: x.type };
  if (x instanceof Date) return { $date: x.getTime() };
  if (Array.isArray(x)) return Promise.all(x.map(encode));
  if (isPlain(x)) return Object.fromEntries(await Promise.all(Object.entries(x).map(async ([k, v]) => [k, await encode(v)] as const)));
  return x;
}
function decode(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(decode);
  if (!isPlain(x)) return x;
  if (typeof x.$blob === 'string') return new Blob([Uint8Array.from(atob(x.$blob), (c) => c.charCodeAt(0))], { type: String(x.type ?? '') });
  if (typeof x.$date === 'number') return new Date(x.$date);
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, decode(v)]));
}

// ---------- saving ----------
const kept = (db: Dexie, skip: string[] = []) => db.tables.filter((x) => !skip.includes(x.name));
async function read(db: Dexie, skip?: string[]): Promise<Tables> {
  return Object.fromEntries(await Promise.all(kept(db, skip).map(async (table) => [table.name, await table.toArray() as Row[]] as const)));
}

export async function createBackup(): Promise<BackupFile> {
  return {
    app: config().id,
    kind: 'backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    core: await encode(await read(coreDb())) as Tables,
    prefs: Object.fromEntries(PREFS.flatMap((k) => { const v = local.get(k); return v === null ? [] : [[k, v]]; })),
    modules: Object.fromEntries(await Promise.all(stored().map(async (m) => [m.id, { version: latest(m), tables: await encode(await read(moduleDb(m.id), m.notInBackup)) as Tables }] as const))),
  };
}

// ---------- restoring ----------
export type BackupProblem = { why: 'notBackup' } | { why: 'otherApp'; app: string } | { why: 'newer' };

const areTables = (x: unknown): x is Tables => isPlain(x) && Object.values(x).every((rows) => Array.isArray(rows) && rows.every((r) => isPlain(r) && (typeof r.id === 'string')));

/** What is wrong with a file, or nothing. */
export function checkBackup(x: unknown): BackupProblem | undefined {
  if (!isPlain(x) || typeof x.app !== 'string' || x.kind !== 'backup') return { why: 'notBackup' };
  if (x.app !== config().id) return { why: 'otherApp', app: x.app };
  if (typeof x.version !== 'number') return { why: 'notBackup' };
  if (x.version > 1) return { why: 'newer' };
  if (!areTables(x.core) || !isPlain(x.modules) || !Object.values(x.modules).every((m) => isPlain(m) && typeof m.version === 'number' && areTables(m.tables))) return { why: 'notBackup' };
  const saved = x.modules as BackupFile['modules'];
  return stored().some((m) => saved[m.id] && saved[m.id].version > latest(m)) ? { why: 'newer' } : undefined;
}

/** Replaces the content of a database in one go, or leaves it as it was. */
async function write(db: Dexie, tables: Tables, skip?: string[]): Promise<void> {
  const list = kept(db, skip);
  await db.transaction('rw', list, async () => {
    for (const table of list) {
      await table.clear();
      await table.bulkPut(tables[table.name] ?? []);
    }
  });
}

/**
 * Replaces everything on this device. When one part fails, the parts already written are put back.
 * `records` counts what came back without the deleted ones; `skipped` names modules this app doesn't have.
 */
export async function restoreBackup(file: unknown): Promise<{ records: number; skipped: string[] }> {
  if (checkBackup(file)) throw new Error('not a backup of this app');
  const f = file as BackupFile;
  const parts: { db: Dexie; next: Tables; before: Tables; skip?: string[] }[] = [];
  parts.push({ db: coreDb(), next: decode(f.core) as Tables, before: await read(coreDb()) });
  // A module that is newer than the backup starts empty.
  for (const m of stored()) parts.push({ db: moduleDb(m.id), next: decode(f.modules[m.id]?.tables ?? {}) as Tables, before: await read(moduleDb(m.id), m.notInBackup), skip: m.notInBackup });

  const written: typeof parts = [];
  try {
    for (const p of parts) { await write(p.db, p.next, p.skip); written.push(p); }
  } catch (e) {
    for (const p of written) await write(p.db, p.before, p.skip);
    throw e;
  }
  for (const k of PREFS) {
    const v = isPlain(f.prefs) ? f.prefs[k] : undefined;
    if (typeof v === 'string') local.set(k, v); else local.remove(k);
  }
  const rows = parts.slice(1).flatMap((p) => Object.values(p.next).flat());
  return {
    records: [...rows, ...(parts[0].next.media ?? [])].filter((r) => !r.deletedAt).length,
    skipped: Object.keys(f.modules).filter((id) => !stored().some((m) => m.id === id)),
  };
}
