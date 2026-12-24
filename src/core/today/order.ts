import type { TodayItem, TodayKind } from '../modules';

/** What matters most right now comes first: something begun, then the plan, then the rest. */
export const TODAY_ORDER: TodayKind[] = ['unfinished', 'planned', 'done', 'off', 'suggestion'];

/** The one card of Today; among equals the first module wins. */
export const firstItem = (items: TodayItem[]): TodayItem | undefined =>
  TODAY_ORDER.map((kind) => items.find((i) => i.kind === kind)).find((x) => x);
