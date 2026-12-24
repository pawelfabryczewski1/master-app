// How content plugs into the base. A module is one object; adding it to the list in src/app/setup.ts
// is all it takes, so core never changes for new content. dev/testModule.tsx uses every part of it.
import type { ComponentType } from 'react';
import type { Transaction } from 'dexie';
import type { Permission } from './access/permissions';
import type { TodayLook } from './today/looks';
import type { IconName } from './ui/Icon';

export type Need = Permission | Permission[];

export interface ModuleRoute {
  /** React Router path, such as '/notes/:id'. */
  path: string;
  /** A component, or lazy(() => import(...)). */
  Component: ComponentType;
  /** What someone needs to open it. One of a list is enough. Leave it out only for screens open to everyone. */
  need?: Need;
  /** Without tabs and update banner, for example a running session. */
  fullScreen?: boolean;
  /** Personal details: covered while the mirroring helper is on. */
  private?: boolean;
}

export interface Section { to: string; label: string }
export interface Tab { key: string; label: string; icon: IconName; sections: Section[] }

/** The one thing to do now. Today shows the first of all modules, in the order of TODAY_ORDER. */
export type TodayKind = 'unfinished' | 'planned' | 'done' | 'off' | 'suggestion';
export interface TodayItem {
  kind: TodayKind;
  title: string;
  text?: string;
  /** Address of a picture. */
  picture?: string;
  action?: { label: string; to: string };
  more?: { label: string; to: string };
}
/** Places under the main card of Today. */
export type TodayPlace = 'progress' | 'week' | 'quick';

export interface SettingsSection {
  id: string;
  title: string;
  /** The current value, shown while the section is closed. A hook: it may read data. */
  useSummary?: () => string | undefined;
  Component: ComponentType;
  need?: Need;
}

export interface ModulePermission {
  key: string;
  /** Heading in the role editor. */
  module: string;
  label: string;
  sort: number;
  /** Built-in roles that have it from the start. Super Admin always has it. */
  roles: ('admin' | 'coach' | 'user' | 'viewer')[];
}

/** Tables of a module, in a database of its own. Raise `version` for each change; old steps stay in the list. */
export interface TablesVersion {
  version: number;
  /** Dexie index lists; null removes a table. The first field must be the id. */
  stores: Record<string, string | null>;
  upgrade?: (tx: Transaction) => Promise<unknown> | void;
}

export interface AppModule {
  /** Lower case letters, digits and dashes. Part of stored names, so it must never change. */
  id: string;
  tabs?: Tab[];
  routes?: ModuleRoute[];
  today?: {
    /** Runs again by itself when the data it read changes. */
    items?: () => Promise<TodayItem[]> | TodayItem[];
    /** Components for the places. Return null from one that has nothing to show. */
    places?: Partial<Record<TodayPlace, ComponentType>>;
    looks?: TodayLook[];
  };
  settings?: SettingsSection[];
  /** Also needs a migration in supabase/migrations once accounts are used; see docs/MODULES.md. */
  permissions?: ModulePermission[];
  /** All of them are in the backup by themselves. */
  tables?: TablesVersion[];
  /** Tables too large for the backup file, such as videos. Restoring a backup leaves them as they are. */
  notInBackup?: string[];
  /** Once at every start, for example to add built-in content. */
  start?: () => Promise<void> | void;
}

let list: AppModule[] = [];

export function setModules(modules: AppModule[]): void {
  const seen = new Set<string>();
  const once = (what: string, name: string) => {
    if (seen.has(`${what} ${name}`)) throw new Error(`Two modules use the ${what} "${name}"`);
    seen.add(`${what} ${name}`);
  };
  for (const m of modules) {
    if (!/^[a-z][a-z0-9-]*$/.test(m.id)) throw new Error(`"${m.id}" can't be a module id`);
    once('id', m.id);
    m.tabs?.forEach((x) => once('tab', x.key));
    m.routes?.forEach((r) => {
      if (/^\/(today|settings|account|admin)?(\/|$)/.test(r.path)) throw new Error(`${r.path} belongs to the base`);
      once('address', r.path);
    });
    m.permissions?.forEach((p) => once('permission', p.key));
    m.settings?.forEach((s) => once('settings section', s.id));
  }
  list = modules;
}
export const modules = (): AppModule[] => list;
