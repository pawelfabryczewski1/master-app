import { useLiveQuery } from 'dexie-react-hooks';
import { modules, type TodayItem } from '../modules';
import { useTodayLook } from './looks';
import { firstItem } from './order';

/** Asks every module; one that fails only loses its own card. */
async function collect(): Promise<TodayItem[]> {
  const all = await Promise.all(modules().map(async (m) => {
    try { return await m.today?.items?.() ?? []; } catch (e) { console.error(`Today: ${m.id}`, e); return []; }
  }));
  return all.flat();
}

export function TodayPage() {
  const items = useLiveQuery(collect, []);
  const { Component } = useTodayLook();
  if (!items) return null;
  return <Component item={firstItem(items)} />;
}
