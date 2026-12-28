// What is stored about training, and the few actions on it. Everything stays on this device.
import { useLiveQuery } from 'dexie-react-hooks';
import { moduleTable, type Stored } from '../core/data/db';
import { repo } from '../core/data/repo';
import type { TablesVersion } from '../core/modules';
import type { Analysis, Answer, BallMarks } from './analysis/score';
import { analyse, RULES } from './analysis/score';
import type { Track } from './analysis/track';
import { own, withOwn, type OwnTechnique } from './own';
import type { Place, Sport, Technique } from './types';

export const MODULE = 'skills';
export const TABLES: TablesVersion[] = [{
  version: 1,
  stores: { person: 'id', skills: 'id', clips: 'id, updatedAt', tracks: 'id', videos: 'id', sessions: 'id, updatedAt', results: 'id, updatedAt', own: 'id' },
}];

/** How the scores of the parts are shown. */
export type ScoreView = 'bars' | 'shape';
export interface Person extends Stored { heightCm: number; /** Bars when not chosen. */ scoreView?: ScoreView }
/** One technique someone trains. `key` is sport/technique. */
export interface Skill extends Stored { key: string; side: 'left' | 'right'; aim?: string; /** Days of the week, 0 = Sunday. */ days: number[] }
export interface Clip extends Stored {
  key: string;
  /** new: filmed, not analysed yet. */
  status: 'new' | 'done';
  side: 'left' | 'right'; heightCm: number; aim?: string;
  /** Seconds of the video. */
  mark?: number;
  /** 4 = plays four times slower than it was. */
  slow: number;
  fps?: number;
  poster?: Blob;
  fixed?: Record<string, number>;
  ball?: BallMarks;
  answers?: Record<string, Answer>;
  /**
   * Where the analysis is: `body` and `ball` while the app works on them, `next` when the search for the ball waits.
   * Still `body` or `ball` later means that it was cut off, for example because the phone ran out of memory.
   */
  step?: 'body' | 'next' | 'ball';
  result?: Analysis;
}
export interface Session extends Stored {
  key: string; status: 'open' | 'done' | 'stopped'; place: Place; focus: string; drills: string[];
  /** Step of the session that is next. */
  at: number; setsDone: number; finishedAt?: number; feel?: 'easy' | 'right' | 'hard';
}
/** choice: number of the outcome. number: the value itself. */
export interface TestResult extends Stored { key: string; test: string; values: number[]; finishedAt?: number }

export const people = repo<Person>(MODULE, 'person');
export const skills = repo<Skill>(MODULE, 'skills');
export const clips = repo<Clip>(MODULE, 'clips');
export const sessions = repo<Session>(MODULE, 'sessions');
export const results = repo<TestResult>(MODULE, 'results');
export { own };

interface VideoRow { id: string; blob: Blob; size: number }
interface TrackRow { id: string; track: Track }
/** Same id as the clip. Large, so apart from the list of clips; videos are not in the backup. */
const videos = () => moduleTable<VideoRow>(MODULE, 'videos');
const tracks = () => moduleTable<TrackRow>(MODULE, 'tracks');
export const videoOf = async (id: string) => (await videos().get(id))?.blob;
export const trackOf = async (id: string) => (await tracks().get(id))?.track;

export const keyOf = (sport: string, tech: string) => `${sport}/${tech}`;
export const pathOf = (key: string, tab = '') => `/sports/${key}${tab && `/${tab}`}`;

/** Built-in and own sports. */
export const allSports = async (): Promise<Sport[]> => withOwn(await own.list());
export const useSports = () => useLiveQuery(allSports, []);
export function techniqueOf(sports: Sport[], key: string): { sport: Sport; tech: Technique } | undefined {
  const [s, id] = key.split('/');
  const sport = sports.find((x) => x.id === s);
  const tech = sport?.techniques.find((x) => x.id === id);
  return sport && tech && { sport, tech };
}

export const newest = <T extends Stored>(list: T[]): T[] => list.sort((a, b) => b.createdAt - a.createdAt);
export const of = async <T extends Stored & { key: string }>(table: { list(): Promise<T[]> }, key: string): Promise<T[]> => newest((await table.list()).filter((x) => x.key === key));
export const person = async () => (await people.list())[0];
export const skillFor = async (key: string) => (await skills.list()).find((s) => s.key === key);

export async function saveSkill(key: string, heightCm: number, s: Pick<Skill, 'side' | 'aim' | 'days'>): Promise<void> {
  const p = await person();
  await (p ? people.update(p.id, { heightCm }) : people.create({ heightCm }));
  const old = await skillFor(key);
  await (old ? skills.update(old.id, s) : skills.create({ key, ...s }));
}

export async function addClip(skill: Skill, heightCm: number, blob: Blob): Promise<string> {
  const clip = await clips.create({ key: skill.key, status: 'new', side: skill.side, aim: skill.aim, heightCm, slow: 1 });
  try {
    await videos().put({ id: clip.id, blob, size: blob.size });
  } catch (e) {
    await moduleTable<Clip>(MODULE, 'clips').delete(clip.id);
    throw e;
  }
  return clip.id;
}
export const saveTrack = (id: string, track: Track) => tracks().put({ id, track });

/** Judges a clip again after something about it changed: an answer, a moment, the ball. */
export async function rejudge(tech: Technique, clip: Clip, change: Partial<Pick<Clip, 'fixed' | 'ball' | 'answers' | 'mark' | 'slow' | 'fps' | 'poster' | 'step'>> = {}): Promise<Analysis> {
  const c = { ...clip, ...change };
  const result = analyse(tech, await trackOf(clip.id), { ...c, mark: c.mark ?? 0 });
  await clips.update(clip.id, { ...change, status: 'done', result });
  return result;
}

/** At every start: clips judged by older rules are judged again, so that scores can be compared. */
export async function judgeAgain(): Promise<void> {
  const old = (await clips.list()).filter((c) => c.status === 'done' && c.result && c.result.rules !== RULES);
  if (!old.length) return;
  const sports = await allSports();
  for (const c of old) { const found = techniqueOf(sports, c.key); if (found) await rejudge(found.tech, c); }
}

export async function videoRoom(): Promise<{ count: number; bytes: number }> {
  let count = 0; let bytes = 0;
  await videos().each((v) => { count++; bytes += v.size; });
  return { count, bytes };
}
/** Removes videos for good and keeps the results. */
export async function dropVideos(olderThanDays: number): Promise<number> {
  const before = Date.now() - olderThanDays * 86_400_000;
  const ids = (await clips.list()).filter((c) => c.createdAt < before && c.status === 'done').map((c) => c.id);
  const there = (await videos().bulkGet(ids)).flatMap((v) => (v ? [v.id] : []));
  await videos().bulkDelete(there);
  return there.length;
}
/** At every start: what was deleted more than 30 days ago goes for good, with its video. */
export async function tidy(): Promise<void> {
  await Promise.all([clips, sessions, results, own, skills].map((r) => r.purge()));
  const ids = new Set(await moduleTable<Clip>(MODULE, 'clips').toCollection().primaryKeys());
  for (const table of [videos(), tracks()]) {
    const lost = (await table.toCollection().primaryKeys()).filter((id) => !ids.has(id));
    if (lost.length) await table.bulkDelete(lost);
  }
}
export type { OwnTechnique };
