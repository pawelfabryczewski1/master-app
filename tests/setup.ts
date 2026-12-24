import 'fake-indexeddb/auto';
import { configureApp } from '../src/core/setup';
import { testModule } from '../dev/testModule';
import { appConfig } from '../src/app/config';

/** Enough of a browser for storage. */
const box = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } };
};
Object.assign(globalThis, { localStorage: box(), sessionStorage: box() });
configureApp(appConfig, [testModule]);
