import type { Table } from 'dexie';
import { ulid } from 'ulid';
import { coreDb, moduleTable, type MediaAsset, type Stored } from './db';

type Fields<T extends Stored> = Omit<T, keyof Stored>;

/** Reading and changing one table. Deleting only marks a record, so every delete can be undone. */
export interface Repo<T extends Stored> {
  /** Without the deleted ones. */
  list(): Promise<T[]>;
  get(id: string): Promise<T | undefined>;
  create(fields: Fields<T>): Promise<T>;
  update(id: string, change: Partial<Fields<T>>): Promise<void>;
  remove(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  /** Removes for good what was deleted more than `days` ago. */
  purge(days?: number): Promise<number>;
}

const DAY = 24 * 60 * 60 * 1000;

function repoFor<T extends Stored>(table: () => Table<T, string>): Repo<T> {
  const change = async (id: string, part: Partial<T>) => {
    await table().where(':id').equals(id).modify((row) => { Object.assign(row, part, { updatedAt: Date.now() }); });
  };
  return {
    list: async () => (await table().toArray()).filter((x) => !x.deletedAt),
    get: async (id) => { const x = await table().get(id); return x?.deletedAt ? undefined : x; },
    create: async (fields) => {
      const now = Date.now();
      const row = { ...fields, id: ulid(), createdAt: now, updatedAt: now } as T;
      await table().add(row);
      return row;
    },
    update: (id, part) => change(id, part as Partial<T>),
    remove: (id) => change(id, { deletedAt: Date.now() } as Partial<T>),
    restore: (id) => change(id, { deletedAt: undefined } as Partial<T>),
    purge: (days = 30) => table().filter((x) => !!x.deletedAt && x.deletedAt < Date.now() - days * DAY).delete(),
  };
}

/** A table that a module declared in `tables`. */
export const repo = <T extends Stored>(moduleId: string, table: string): Repo<T> => repoFor<T>(() => moduleTable<T>(moduleId, table));

export const mediaRepo = repoFor<MediaAsset>(() => coreDb().media as unknown as Table<MediaAsset, string>);
