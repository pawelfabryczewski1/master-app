// What is stored about training, and the few actions on it. Everything stays on this device.
import { useLiveQuery } from 'dexie-react-hooks';
import { moduleTable, type Stored } from '../core/data/db';
import { repo } from '../core/data/repo';
import type { TablesVersion } from '../core/modules';
import type { Analysis, Answer, BallMarks } from './analysis/score';
import { SOME_HEIGHT } from './analysis/compare';
import { analyse, RULES } from './analysis/score';
import type { Track } from './analysis/track';
import { own, withOwn, type OwnTechnique } from './own';
import type { Place, Sport, Technique } from './types';

export const MODULE = 'skills';
export const TABLES: TablesVersion[] = [{
  version: 1,
  stores: { person: 'id', skills: 'id', clips: 'id, updatedAt', tracks: 'id', videos: 'id', sessions: 'id, updatedAt', results: 'id, updatedAt', own: 'id' },
}, {
  version: 2,
  stores: { benchmarks: 'id, updatedAt' },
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
/** A video to compare with, for example of a professional. Never counted as one's own progress. */
export interface Benchmark extends Stored {
  key: string; name: string;
  from: 'import' | 'clip';
  status: 'new' | 'done';
  side: 'left' | 'right';
  /** Missing = not known, for these two. */
  heightCm?: number; slow?: number;
  /** Where forward is; asked when the camera moved. */
  direction?: 1 | -1;
  /** unsure counts as moving. */
  camera: 'still' | 'moving' | 'unsure';
  /** The view changes somewhere near the marked moment. */
  cut?: boolean;
  /** As in a clip. */
  step?: Clip['step'];
  /** Seconds of the video. */
  mark?: number;
  fps?: number;
  /** Real seconds; seconds of the video when `slow` isn't known. */
  fixed?: Record<string, number>;
  ball?: BallMarks;
  poster?: Blob;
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
export const benchmarks = repo<Benchmark>(MODULE, 'benchmarks');
export const sessions = repo<Session>(MODULE, 'sessions');
export const results = repo<TestResult>(MODULE, 'results');
export { own };

interface VideoRow { id: string; blob: Blob; size: number }
interface TrackRow { id: string; track: Track }
/** Same id as the clip or benchmark. Large, so apart from their lists; videos are not in the backup. */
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
/** Stores a video to compare with. */
export async function addBenchmark(skill: Skill, name: string, blob: Blob): Promise<string> {
  const b = await benchmarks.create({ key: skill.key, name, from: 'import', status: 'new', side: skill.side, slow: 1, camera: 'unsure' });
  await keepVideo(b.id, blob);
  return b.id;
}
/** One of your own clips as the example. It gets its own copy, so the clip can go. */
export async function benchmarkFrom(clip: Clip, name: string): Promise<string> {
  const { key, side, heightCm, slow, mark, fps, fixed, ball, poster, result } = clip;
  const [blob, track] = await Promise.all([videoOf(clip.id), trackOf(clip.id)]);
  const b = await benchmarks.create({ key, name, from: 'clip', status: 'done', side, heightCm, slow, mark, fps, fixed, ball, poster, result, camera: 'still' });
  if (blob) await keepVideo(b.id, blob);
  if (track) await saveTrack(b.id, track);
  return b.id;
}
/** Without room for the video there is no benchmark either. */
async function keepVideo(id: string, blob: Blob): Promise<void> {
  try { await videos().put({ id, blob, size: blob.size }); } catch (e) { await moduleTable<Benchmark>(MODULE, 'benchmarks').delete(id); throw e; }
}
export const saveTrack = (id: string, track: Track) => tracks().put({ id, track });

/** Judges a clip again after something about it changed: an answer, a moment, the ball. */
export async function rejudge(tech: Technique, clip: Clip, change: Partial<Pick<Clip, 'fixed' | 'ball' | 'answers' | 'mark' | 'slow' | 'fps' | 'poster' | 'step'>> = {}): Promise<Analysis> {
  const c = { ...clip, ...change };
  const result = analyse(tech, await trackOf(clip.id), { ...c, mark: c.mark ?? 0 });
  await clips.update(clip.id, { ...change, status: 'done', result });
  return result;
}

type Settable = 'fixed' | 'mark' | 'slow' | 'fps' | 'poster' | 'side' | 'heightCm' | 'direction' | 'camera' | 'cut' | 'ball' | 'step';
/** Judges a benchmark again, with only what its video can tell. */
export async function judgeBenchmark(tech: Technique, old: Benchmark, aim?: string, change: Partial<Pick<Benchmark, Settable>> = {}): Promise<Analysis> {
  const b = { ...old, ...change };
  // Corrected moments are real seconds, so they move with the speed.
  if ('slow' in change && !('fixed' in change) && b.fixed) b.fixed = Object.fromEntries(Object.entries(b.fixed).map(([k, t]) => [k, (t * (old.slow ?? 1)) / (b.slow ?? 1)]));
  const result = analyse(tech, await trackOf(b.id), {
    ...b, mark: b.mark ?? 0, aim, heightCm: b.heightCm ?? SOME_HEIGHT,
    foreign: b.from === 'import' ? { moving: b.camera !== 'still', noSlow: b.slow === undefined, noHeight: b.heightCm === undefined } : undefined,
  });
  await benchmarks.update(b.id, { ...change, fixed: b.fixed, status: 'done', result });
  return result;
}

/** At every start: what was judged by older rules is judged again, so that scores can be compared. */
export async function judgeAgain(): Promise<void> {
  const old = <T extends Clip | Benchmark>(list: T[]) => list.filter((c) => c.status === 'done' && c.result && c.result.rules !== RULES);
  const [mine, models] = [old(await clips.list()), old(await benchmarks.list())];
  if (!mine.length && !models.length) return;
  const sports = await allSports();
  for (const c of mine) { const found = techniqueOf(sports, c.key); if (found) await rejudge(found.tech, c); }
  for (const b of models) { const found = techniqueOf(sports, b.key); if (found) await judgeBenchmark(found.tech, b, (await skillFor(b.key))?.aim); }
}

export async function videoRoom(): Promise<{ count: number; bytes: number; /** How many of them are benchmarks. */ models: number }> {
  let count = 0; let bytes = 0; let models = 0;
  const ids = new Set((await benchmarks.list()).map((b) => b.id));
  await videos().each((v) => { count++; bytes += v.size; if (ids.has(v.id)) models++; });
  return { count, bytes, models };
}
/** Removes videos for good and keeps the results. Benchmarks only when asked for: they are meant to stay. */
export async function dropVideos(olderThanDays: number, of: 'clips' | 'benchmarks' = 'clips'): Promise<number> {
  const before = Date.now() - olderThanDays * 86_400_000;
  const list: (Clip | Benchmark)[] = await (of === 'clips' ? clips : benchmarks).list();
  const ids = list.filter((c) => c.createdAt < before && c.status === 'done').map((c) => c.id);
  const there = (await videos().bulkGet(ids)).flatMap((v) => (v ? [v.id] : []));
  await videos().bulkDelete(there);
  return there.length;
}
/** At every start: what was deleted more than 30 days ago goes for good, with its video. */
export async function tidy(): Promise<void> {
  await Promise.all([clips, benchmarks, sessions, results, own, skills].map((r) => r.purge()));
  const ids = new Set((await Promise.all(['clips', 'benchmarks'].map((t) => moduleTable<Stored>(MODULE, t).toCollection().primaryKeys()))).flat());
  for (const table of [videos(), tracks()]) {
    const lost = (await table.toCollection().primaryKeys()).filter((id) => !ids.has(id));
    if (lost.length) await table.bulkDelete(lost);
  }
}
export type { OwnTechnique };
