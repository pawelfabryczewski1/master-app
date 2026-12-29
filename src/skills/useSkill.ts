import { useLiveQuery } from 'dexie-react-hooks';
import { allSports, benchmarks, clips, of, person, results, sessions, skillFor, techniqueOf, type Benchmark, type Clip, type Person, type Session, type Skill, type TestResult } from './data';
import type { Sport, Technique } from './types';

export interface SkillData { key: string; sport: Sport; tech: Technique; skill?: Skill; person?: Person; clips: Clip[]; benchmarks: Benchmark[]; sessions: Session[]; results: TestResult[] }

export async function loadSkill(key: string): Promise<SkillData | null> {
  const found = techniqueOf(await allSports(), key);
  if (!found) return null;
  return { key, ...found, skill: await skillFor(key), person: await person(), clips: await of(clips, key), benchmarks: await of(benchmarks, key), sessions: await of(sessions, key), results: await of(results, key) };
}
/** undefined = still reading, null = there is no such technique. */
export const useSkill = (key: string | undefined) => useLiveQuery(async () => (key ? loadSkill(key) : null), [key]);
