import Dexie, { type EntityTable, type Table } from 'dexie';
import { config } from '../config';
import { modules } from '../modules';
import type { TvDisplay } from '../tv/protocol';

/** Every record has these, so data can be synchronised or restored later. Times are milliseconds. */
export interface Stored {
  id: string;
  createdAt: number;
  updatedAt: number;
  /** Set = deleted, and still recoverable. */
  deletedAt?: number;
}

export interface Settings {
  id: 'settings';
  updatedAt: number;
  sound: boolean;
  voice: boolean;
  vibration: boolean;
  /** Last seconds of a countdown that beep. */
  countdownBeeps: 0 | 3 | 5;
  cueAudioMode: 'mix' | 'loud';
  /** Look of the Today page, see today/looks.ts. */
  todayLook: string;
  /** Missing = the colours that go with the Today page. */
  themeId?: string;
  /** Which way to a TV was used last. */
  tv?: { introSeen?: boolean; way?: 'stream' | 'mirror' | 'screen' };
  tvDisplay?: TvDisplay;
}

/** A picture or video someone added. It never leaves the device by itself. */
export interface MediaAsset extends Stored { kind: 'image' | 'video'; name: string; type: string; blob: Blob }

export interface CoreDb extends Dexie {
  settings: EntityTable<Settings, 'id'>;
  media: EntityTable<MediaAsset, 'id'>;
}

const open = new Map<string, Dexie>();

/** The base's own database. */
export function coreDb(): CoreDb {
  const name = config().id;
  let db = open.get(name);
  if (!db) {
    db = new Dexie(name);
    db.version(1).stores({ settings: 'id', media: 'id, updatedAt' });
    open.set(name, db);
  }
  return db as CoreDb;
}

/** The database of one module, apart from the others, so a module can change its tables without touching anything else. */
export function moduleDb(moduleId: string): Dexie {
  const name = `${config().id}-${moduleId}`;
  let db = open.get(name);
  if (!db) {
    const versions = modules().find((m) => m.id === moduleId)?.tables;
    if (!versions?.length) throw new Error(`Module "${moduleId}" has no tables`);
    db = new Dexie(name);
    for (const v of versions) {
      const step = db.version(v.version).stores(v.stores);
      if (v.upgrade) step.upgrade(v.upgrade as (tx: unknown) => Promise<unknown>);
    }
    open.set(name, db);
  }
  return db;
}
export const moduleTable = <T>(moduleId: string, table: string): Table<T, string> => moduleDb(moduleId).table(table);

/** Closes everything, for tests. */
export function closeDatabases(): void {
  open.forEach((db) => db.close());
  open.clear();
}
