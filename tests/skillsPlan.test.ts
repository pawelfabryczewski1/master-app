import { beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { closeDatabases, moduleTable } from '../src/core/data/db';
import { createBackup, restoreBackup } from '../src/core/data/backup';
import { setModules } from '../src/core/modules';
import { readFileSync } from 'node:fs';
import { addClip, allSports, clips, dropVideos, rejudge, results, saveSkill, sessions, skillFor, techniqueOf, tidy, videoOf, type Clip, type Session, type TestResult } from '../src/skills/data';
import { fpsFrom } from '../src/skills/analysis/video';
import { skillsModule } from '../src/skills/module';
import { own, ownId, ownSportId, toTechnique } from '../src/skills/own';
import { packProblems, SPORTS } from '../src/skills/packs';
import { goalKick } from '../src/skills/packs/goalKick';
import { buildSession, focusOf, minutes, testScore, timeline, todayItems, weekStart, type SkillState } from '../src/skills/plan';

const NOW = new Date(2027, 0, 6, 12).getTime(); // a Wednesday
const DAY = 86_400_000;
const row = <T>(x: object, daysAgo = 0) => ({ id: 'x', createdAt: NOW - daysAgo * DAY, updatedAt: NOW - daysAgo * DAY, key: 'soccer/goal-kick', ...x }) as T;
const clip = (total: number, focus: string, daysAgo: number) => row<Clip>({ status: 'done', result: { total, focus, parts: { [focus]: 40, runup: 60, contact: 50 }, checks: [], missed: [], moments: {} } }, daysAgo);

describe('sessions', () => {
  it('train the weakest part of the last clip, else the part trained least', () => {
    expect(focusOf(goalKick, [clip(50, 'swing', 1), clip(50, 'plant', 5)], [])).toEqual({ part: 'swing', from: 'clip' });
    expect(focusOf(goalKick, [], [row<Session>({ focus: 'runup', status: 'done' })])).toEqual({ part: 'plant', from: 'turn' });
  });
  it.each(['field', 'wall', 'home'] as const)('are complete in every place: %s', (place) => {
    for (const s of SPORTS) for (const t of s.techniques) for (const p of t.parts) for (const short of [true, false]) {
      const d = buildSession(t, { focus: p.id, place, short });
      expect(d[0].part).toBe('warmup');
      expect(d.at(-1)!.part).toBe('whole');
      expect(d.some((x) => x.part === p.id), `${t.id} ${p.id} ${place}`).toBe(true);
      expect(d.every((x) => x.places.includes(place))).toBe(true);
      expect(minutes(d)).toBeLessThanOrEqual(35);
    }
  });
  it('bring other drills next time', () => {
    const o = { focus: 'plant', place: 'field' as const, short: true };
    const first = buildSession(goalKick, o);
    const next = buildSession(goalKick, { ...o, past: [row<Session>({ drills: first.map((d) => d.id) })] });
    expect(next[1].id).not.toBe(first[1].id);
  });
  it('have a break after every set but the last', () => {
    const steps = timeline(buildSession(goalKick, { focus: 'plant', place: 'home', short: true }));
    expect(steps.map((s) => s.kind).join()).toMatch(/^(work,rest,)+work$/);
  });
});

describe('Today', () => {
  const skill = { ...row<SkillState['skill']>({ side: 'right', days: [3] }), key: 'soccer/goal-kick' };
  const state = (x: Partial<SkillState>): SkillState => ({ skill, sport: SPORTS[0], tech: goalKick, clips: [], sessions: [], results: [], ...x });
  const item = (x: Partial<SkillState>) => todayItems([state(x)], NOW)[0];
  const tested = [row<TestResult>({ test: 'zone', values: [1], finishedAt: NOW - 3 * DAY }, 3)];
  it('leads from the first choice to filming, training, testing and filming again', () => {
    expect(todayItems([], NOW)[0]).toMatchObject({ kind: 'suggestion', action: { to: '/sports' } });
    expect(item({})).toMatchObject({ kind: 'planned', action: { to: '/sports/record/soccer/goal-kick' } });
    expect(item({ clips: [clip(50, 'swing', 2)] }).action!.to).toBe('/sports/soccer/goal-kick/test');
    expect(item({ clips: [clip(50, 'swing', 2)], results: tested })).toMatchObject({ kind: 'planned', title: 'Train: Leg swing' });
    expect(item({ clips: [clip(50, 'swing', 15)], results: tested }).action!.to).toBe('/sports/record/soccer/goal-kick');
  });
  it('shows what is unfinished, done, and days off', () => {
    const c = [clip(50, 'swing', 2)];
    expect(item({ clips: c, sessions: [row<Session>({ status: 'open' })] })).toMatchObject({ kind: 'unfinished', action: { to: '/sports/sessions/x' } });
    expect(item({ clips: [row<Clip>({ status: 'new' })] })).toMatchObject({ kind: 'unfinished', action: { to: '/sports/clips/x' } });
    expect(item({ clips: c, sessions: [row<Session>({ status: 'done', finishedAt: NOW })] }).kind).toBe('done');
    expect(item({ clips: c, skill: { ...skill, days: [5] } })).toMatchObject({ kind: 'off', text: 'Next for Goal kick: Friday.' });
    expect(item({ clips: c, skill: { ...skill, days: [] } }).kind).toBe('off');
  });
  it('starts the week on Monday', () => { expect(new Date(weekStart(new Date(2027, 0, 10, 23).getTime())).toDateString()).toBe(new Date(2027, 0, 4).toDateString()); });
});

describe('tests and video', () => {
  it('adds up points and averages', () => {
    const [distance, zone] = goalKick.tests;
    expect(testScore(zone, [0, 1, 2, 0])).toEqual({ score: 5, best: 5, max: 20 });
    expect(testScore(distance, [40, 45, 50])).toEqual({ score: 45, best: 50 });
  });
  it('reads the pictures per second, also when some were skipped', () => {
    const at = (fps: number, skip = 0) => Array.from({ length: 40 }, (_, i) => i).filter((i) => !skip || i % skip).map((i) => i / fps);
    expect([fpsFrom(at(29.97)), fpsFrom(at(60, 5)), fpsFrom(at(240)), fpsFrom([])]).toEqual([30, 60, 240, 30]);
  });
  it('body tracking sends nothing to anyone', () => {
    // From 1.x on MediaPipe reports usage to Google; this app promises that everything stays on the device.
    expect(/odml|\/v1\/log|x-goog-api-key/.test(readFileSync('node_modules/@mediapipe/tasks-vision/vision_bundle.mjs', 'utf8'))).toBe(false);
  });
});

describe('stored data', () => {
  beforeEach(async () => { closeDatabases(); await Dexie.delete('masterapp'); await Dexie.delete('masterapp-skills'); setModules([skillsModule]); });
  const film = async () => {
    await saveSkill('soccer/goal-kick', 180, { side: 'right', aim: 'far', days: [1] });
    return addClip((await skillFor('soccer/goal-kick'))!, 180, new Blob(['video'], { type: 'video/mp4' }));
  };
  it('judges a clip from answers and keeps the result when the video goes', async () => {
    const id = await film();
    await rejudge(goalKick, (await clips.get(id))!, { answers: { point: 'no', clean: 'yes', same: 'yes' } });
    expect(await dropVideos(30)).toBe(0);
    expect(await dropVideos(-1)).toBe(1);
    expect(await videoOf(id)).toBeUndefined();
    expect((await clips.get(id))!.result).toMatchObject({ focus: 'plant', parts: { plant: 25 } });
  });
  it('backup leaves videos out, and restoring keeps those on this device', async () => {
    const id = await film();
    const file = JSON.parse(JSON.stringify(await createBackup()));
    expect(Object.keys(file.modules.skills.tables)).not.toContain('videos');
    expect(file.modules.skills.tables.clips).toHaveLength(1);
    await clips.remove(id);
    await restoreBackup(file);
    expect(await clips.list()).toHaveLength(1);
    expect(await (await videoOf(id))!.text()).toBe('video');
  });
  it('tidies up videos of clips deleted long ago, and only those', async () => {
    const [old, recent] = [await film(), await film()];
    await clips.remove(old); await clips.remove(recent);
    await moduleTable<Clip>('skills', 'clips').where('id').equals(old).modify({ deletedAt: Date.now() - 31 * DAY });
    await tidy();
    expect(await videoOf(old)).toBeUndefined();
    expect(await videoOf(recent)).toBeDefined();
  });
  it('takes own techniques, in a known or a new sport', async () => {
    const parts = [{ name: 'Toss', question: 'High?' }, { name: 'Swing', question: 'Long arm?' }];
    const a = await own.create({ sport: ownSportId('soccer'), sportName: 'soccer', name: 'Header', parts });
    const b = await own.create({ sport: ownSportId('Piłka ręczna'), sportName: 'Piłka ręczna', name: 'Throw', parts });
    const all = await allSports();
    expect(all.map((s) => s.name)).toEqual(['Soccer', 'Volleyball', 'Piłka ręczna']);
    expect(techniqueOf(all, `soccer/${ownId(a)}`)!.tech.name).toBe('Header');
    expect(packProblems(all)).toEqual([]);
    expect(encodeURIComponent(b.sport)).toBe(b.sport);
    expect(buildSession(toTechnique(b), { focus: 'p2', place: 'home' }).map((d) => d.part)).toEqual(['warmup', 'p2', 'p2', 'whole']);
    expect(SPORTS[0].techniques).toHaveLength(1);
  });
  it('sessions and results are listed', async () => {
    await sessions.create({ key: 'k', status: 'open', place: 'home', focus: 'x', drills: [], at: 0, setsDone: 0 });
    await results.create({ key: 'k', test: 'zone', values: [] });
    expect([(await sessions.list()).length, (await results.list()).length]).toEqual([1, 1]);
  });
});
