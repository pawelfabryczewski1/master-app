// Techniques people add themselves: a name, up to five parts, and one question for each. They get the same
// filming, replay, sessions, tests and progress. Only automatic measuring needs a pack in the code.
import type { Stored } from '../core/data/db';
import { repo } from '../core/data/repo';
import { SPORTS } from './packs';
import { w } from './texts';
import type { Drill, Sport, Technique } from './types';

export interface OwnTechnique extends Stored {
  /** A built-in sport's id, or one made from the name of a new sport. */
  sport: string; sportName: string; name: string;
  parts: { name: string; question: string }[];
  /** Up to four, for comparing with a benchmark. */
  moments?: { id: string; label: string }[];
}
export const own = repo<OwnTechnique>('skills', 'own');

export const ownSportId = (name: string) => {
  const same = SPORTS.find((s) => s.name.toLowerCase() === name.trim().toLowerCase());
  return same?.id ?? `own-${[...name.trim().toLowerCase()].map((c) => (/[a-z0-9]/.test(c) ? c : c === ' ' ? '-' : c.codePointAt(0)!.toString(36))).join('')}`;
};
export const ownId = (row: Pick<OwnTechnique, 'id'>) => `own-${row.id.toLowerCase()}`;

const PLACES: Drill['places'] = ['field', 'wall', 'home'];

export function toTechnique(row: OwnTechnique): Technique {
  const o = w.own;
  const parts = row.parts.map((p, i) => ({ id: `p${i + 1}`, name: p.name, about: p.question }));
  return {
    id: ownId(row), name: row.name, about: o.about, hit: o.hit, sideQuestion: o.sideQuestion, sideNames: o.sideNames,
    film: { before: 2, after: 1.5, tips: o.tips },
    parts, moments: row.moments,
    questions: row.parts.map((p, i) => ({ id: `q${i + 1}`, part: `p${i + 1}`, text: p.question, fix: o.fix(p.name) })),
    drills: [
      { id: 'warm', part: 'warmup', ...o.warm, gear: o.noGear, places: PLACES, sets: 2, seconds: 60, rest: 15 },
      ...parts.flatMap((p): Drill[] => [
        { id: `${p.id}-slow`, part: p.id, ...o.slow(p.name), gear: o.noGear, places: PLACES, sets: 3, reps: 8, rest: 30 },
        { id: `${p.id}-only`, part: p.id, ...o.only(p.name), gear: o.usualGear, places: PLACES, sets: 3, reps: 8, rest: 45 },
      ]),
      { id: 'whole', part: 'whole', ...o.whole, gear: o.usualGear, places: PLACES, sets: 3, reps: 6, rest: 60 },
    ],
    tests: [{ id: 'ten', ...o.test, tries: 10, kind: 'choice', outcomes: o.outcomes.map((label, i) => ({ label, points: 2 - i })) }],
  };
}

/** The built-in sports, with own techniques in their sport or in a sport of their own. */
export function withOwn(rows: OwnTechnique[]): Sport[] {
  const list: Sport[] = SPORTS.map((s) => ({ ...s, techniques: [...s.techniques] }));
  for (const row of rows) {
    let sport = list.find((s) => s.id === row.sport);
    if (!sport) list.push(sport = { id: row.sport, name: row.sportName, icon: 'layers', techniques: [], own: true });
    sport.techniques.push(toTechnique(row));
  }
  return list;
}
