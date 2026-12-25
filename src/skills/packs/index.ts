// All sports and their techniques. To add one: write a pack (copy goalKick.ts), and name it here. Nothing else changes.
import type { Sport } from '../types';
import { floatServe } from './floatServe';
import { forearmPass } from './forearmPass';
import { goalKick } from './goalKick';
import { jumpServe } from './jumpServe';
import { overheadSet } from './overheadSet';
import { spike } from './spike';

export const SPORTS: Sport[] = [
  { id: 'soccer', name: 'Soccer', icon: 'target', techniques: [goalKick] },
  { id: 'volleyball', name: 'Volleyball', icon: 'star', techniques: [floatServe, jumpServe, forearmPass, overheadSet, spike] },
];

/** Used in addresses such as /sports/clips/…, so no sport may have them. */
export const RESERVED = ['clips', 'benchmarks', 'sessions', 'tests', 'record', 'new', 'edit'];

/** Mistakes in a pack that types can't catch; a test stops the build when there are any. */
export function packProblems(sports: Sport[]): string[] {
  const out: string[] = [];
  const twice = (what: string, ids: string[]) => ids.filter((x, i) => ids.indexOf(x) !== i).forEach((x) => out.push(`${what} "${x}" is there twice`));
  twice('sport', sports.map((s) => s.id));
  sports.filter((s) => RESERVED.includes(s.id)).forEach((s) => out.push(`a sport can't have the id "${s.id}"`));
  for (const s of sports) {
    twice(`${s.id}: technique`, s.techniques.map((t) => t.id));
    for (const t of s.techniques) {
      const at = `${s.id}/${t.id}`;
      const parts = new Set(t.parts.map((p) => p.id));
      const known = (what: string, id: string, part: string, extra: string[] = []) => { if (!parts.has(part) && !extra.includes(part)) out.push(`${at}: ${what} "${id}" belongs to no part ("${part}")`); };
      if (![s.id, t.id, ...t.drills.map((d) => d.id)].every((id) => /^[a-z0-9][a-z0-9-]*$/.test(id))) out.push(`${at}: ids are lower case letters, digits and dashes`);
      t.motion?.measures.forEach((m) => known('measure', m.id, m.part));
      t.questions.forEach((q) => known('question', q.id, q.part));
      t.drills.forEach((d) => { known('drill', d.id, d.part, ['whole', 'warmup']); if ((d.reps === undefined) === (d.seconds === undefined)) out.push(`${at}: drill "${d.id}" needs either reps or seconds`); });
      twice(`${at}: drill`, t.drills.map((d) => d.id));
      twice(`${at}: check`, [...(t.motion?.measures ?? []), ...t.questions].map((x) => x.id));
      twice(`${at}: test`, t.tests.map((x) => x.id));
      for (const p of t.parts) {
        if (!t.questions.some((q) => q.part === p.id) && !t.motion?.measures.some((m) => m.part === p.id)) out.push(`${at}: nothing judges "${p.id}"`);
      }
      for (const place of ['field', 'wall', 'home'] as const) for (const part of ['warmup', 'whole', ...parts]) if (!t.drills.some((d) => d.part === part && d.places.includes(place))) out.push(`${at}: no "${part}" drill for ${place}`);
      t.tests.forEach((x) => { if (x.kind === 'choice' ? !x.outcomes?.length : !x.unit) out.push(`${at}: test "${x.id}" has no outcomes or unit`); });
    }
  }
  return out;
}
