import Dexie from 'dexie';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { appConfig } from '../src/app/config';
import { createBackup, restoreBackup, type BackupFile } from '../src/core/data/backup';
import { closeDatabases, moduleDb, moduleTable } from '../src/core/data/db';
import { configureApp } from '../src/core/setup';
import { CameraWatch, type Grey } from '../src/skills/analysis/camera';
import { anchors, compare, compareAngles, differ, lineUp, momentsIn, motionOf, overlay, realTime, type Filmed, type JointName } from '../src/skills/analysis/compare';
import { boxOf, everyone, samePerson } from '../src/skills/analysis/person';
import { analyse, rangeFor, RULES, type Analysis, type Judge } from '../src/skills/analysis/score';
import { point, pointOf, type Track } from '../src/skills/analysis/track';
import { addBenchmark, addClip, benchmarkFrom, benchmarks, clips, dropVideos, judgeAgain, judgeBenchmark, saveSkill, saveTrack, skillFor, tidy, trackOf, videoOf, videoRoom } from '../src/skills/data';
import { skillsModule } from '../src/skills/module';
import { SPORTS } from '../src/skills/packs';
import { goalKick } from '../src/skills/packs/goalKick';
import { jumpServe } from '../src/skills/packs/jumpServe';
import { todayItems } from '../src/skills/plan';
import { loadSkill } from '../src/skills/useSkill';
import type { Technique } from '../src/skills/types';
import { film, type Film } from './helpers/film';

const PACKS = SPORTS.flatMap((s) => s.techniques.map((t) => [t.name, t] as const));
type Foreign = NonNullable<Judge['foreign']>;
const CLEAR: Foreign = { moving: false, noSlow: false, noHeight: false };
function shot(tech: Technique, o: Film = {}, foreign?: Partial<Foreign>, more: Partial<Judge> = {}): Filmed & { track: Track; result: Analysis } {
  const f = film(tech, o);
  const known = { side: o.side ?? 'right' as const, slow: foreign?.noSlow ? undefined : o.slow, mark: f.mark, heightCm: 180 };
  return { ...known, track: f.track, result: analyse(tech, f.track, { ...known, aim: tech.aims?.[0].id, foreign: foreign && { ...CLEAR, ...foreign }, ...more }) };
}

describe('lining up two videos', () => {
  it('uses every shared moment, and goes evenly between them', () => {
    const list = anchors({ hit: 5, a: 3, b: 6 }, { hit: 10, a: 4, b: 11 });
    expect(list.map((x) => x.id)).toEqual(['a', 'hit', 'b']);
    for (const x of list) expect(lineUp(list, x.a, 1, 1)).toBeCloseTo(x.b);
    expect(lineUp(list, 4, 1, 1)).toBeCloseTo(7);
    expect(lineUp(list, 2, 1, 1)).toBeCloseTo(3);
    expect(lineUp(list, 7, 1, 4)).toBeCloseTo(15);
  });
  it('works with some moments, and with the hit alone', () => {
    expect(anchors({ hit: 5, a: 3 }, { hit: 10, b: 11 })).toEqual([{ id: 'hit', a: 5, b: 10 }]);
    expect(lineUp(anchors({ hit: 5 }, { hit: 10 }), 6, 1, 4)).toBeCloseTo(14);
    // Speed unknown and nothing else to go by: as it plays.
    expect(lineUp(anchors({ hit: 5 }, { hit: 10 }), 6, 1, undefined)).toBeCloseTo(11);
    expect(lineUp(anchors({ hit: 5, a: 4 }, { hit: 10, a: 7 }), 6, 1, undefined)).toBeCloseTo(13);
  });
  it('leaves out moments in another order, never the hit, and time never runs back', () => {
    const list = anchors({ a: 1, b: 2, hit: 3, c: 4 }, { b: 1, a: 2, hit: 3, c: 2.5 });
    expect(list.map((x) => x.id)).toContain('hit');
    expect(list).toHaveLength(2);
    let last = -Infinity;
    for (let t = 0; t < 5; t += 0.1) { const x = lineUp(list, t, 1, 1); expect(x).toBeGreaterThan(last); last = x; }
  });
  it('can keep real time', () => { expect(realTime(5, 10, 6, 1, 4)).toBe(14); expect(realTime(10, 5, 14, 4, 1)).toBe(6); });
});

describe.each(PACKS)('comparing: %s', (_n, tech) => {
  const you = shot(tech);
  it('finds no difference between a clip and itself', () => {
    const r = compare(tech, you, you, tech.aims?.[0].id);
    expect(r.hidden).toBeUndefined();
    expect(r.all.length).toBe(tech.motion!.measures.length - you.result.missed.length);
    expect(r.top).toEqual([]);
    expect(r.all.every((d) => d.gap === 0)).toBe(true);
  });
  it('never tells anyone to work on a value inside the good range', () => {
    for (const m of tech.motion!.measures) {
      const [good, limit] = [rangeFor(m.good), rangeFor(m.limit)];
      const values = [limit[0], (limit[0] + good[0]) / 2, good[0], (good[0] + good[1]) / 2, good[1], (good[1] + limit[1]) / 2, limit[1]];
      const result = (value: number) => ({ id: m.id, part: m.part, value, score: 0, weight: 1, side: value < good[0] ? 'low' as const : value > good[1] ? 'high' as const : 'ok' as const });
      for (const a of values) for (const b of values) {
        const d = differ(tech, m, result(a), result(b));
        const inside = a >= good[0] && a <= good[1];
        if (inside) expect(d.kind).not.toBe('work');
        if (d.kind === 'work') expect(d.advice).toBe(a < good[0] ? m.low : m.high);
        expect(d.gap).toBeGreaterThanOrEqual(0);
        expect(d.gap).toBeLessThanOrEqual(2);
      }
    }
  });
  it('measures angles only when the camera moves, and says why the rest is missing', () => {
    const fixed = you.result.moments;
    const model = shot(tech, {}, { moving: true }, { fixed });
    expect(model.result.problem).toBeUndefined();
    expect(model.result.checks.length).toBeGreaterThan(0);
    for (const c of model.result.checks) expect(['°', 's']).toContain(tech.motion!.measures.find((m) => m.id === c.id)!.unit);
    const r = compare(tech, you, model);
    for (const x of r.left.filter((l) => ['cm', '% of height', 'm/s'].includes(tech.motion!.measures.find((m) => m.id === l.id)!.unit))) expect(x).toMatchObject({ why: 'camera', who: 'model' });
  });
  it('leaves out times and speeds when the slow motion is unknown', () => {
    const f = shot(tech, { fps: 240, slow: 4 }, { noSlow: true });
    expect(f.result.problem).toBeUndefined();
    for (const c of f.result.checks) expect(['s', 'm/s']).not.toContain(tech.motion!.measures.find((m) => m.id === c.id)!.unit);
    expect(momentsIn(f).hit).toBeCloseTo(f.mark!, 2);
  });
  it('leaves out centimetres when the height is unknown', () => {
    const f = shot(tech, {}, { noHeight: true });
    for (const c of f.result.checks) expect(['cm', 'm/s']).not.toContain(tech.motion!.measures.find((m) => m.id === c.id)!.unit);
  });
});

describe('comparing', () => {
  it('finds what someone does worse than the benchmark, and links it to a part', () => {
    const you = shot(goalKick, { change: (p) => (p.t > -0.2 && p.t < 0.3 ? { ...p, other: [0, 2] } : p) });
    const r = compare(goalKick, you, shot(goalKick));
    expect(r.top.map((d) => d.id)).toContain('support');
    expect(r.top.length).toBeLessThanOrEqual(3);
    // The other way round the benchmark is the one with the mistake.
    const back = compare(goalKick, shot(goalKick), you);
    expect(back.top.map((d) => d.id)).not.toContain('support');
    expect(back.all.find((d) => d.id === 'support')?.kind).toBe('notModel');
  });
  it('shows no numbers when one was filmed from the front', () => {
    const a = shot(goalKick);
    const front = { ...a, result: { ...a.result, hint: 'ball' as const, front: true } };
    expect(compare(goalKick, a, front)).toMatchObject({ hidden: 'front', all: [], top: [] });
    expect(compare(goalKick, a, { ...a, result: { ...a.result, problem: 'lost' as const } }).hidden).toBe('model');
  });
  it('uses the speed of the ball only when the video can tell it', () => {
    const f = film(jumpServe);
    const px = (x: number, y: number) => f.at(x, y);
    const ball = { a: { ...px(0.4, 1.4), t: f.mark + 0.03 }, b: { ...px(1.1, 1.4), t: f.mark + 0.09 } };
    const power = (foreign: Partial<Foreign>, b?: typeof ball) => { const r = analyse(jumpServe, f.track, { heightCm: 180, side: 'right', mark: f.mark, ball: b, foreign: { ...CLEAR, ...foreign } }); return r.checks.find((c) => c.id === 'power')?.value ?? r.missed.find((x) => x.id === 'power')?.why; };
    expect(power({}, ball)).toBeGreaterThan(5);
    expect([power({}), power({ moving: true }, ball), power({ noSlow: true }, ball), power({ noHeight: true }, ball)]).toEqual(['ball', 'camera', 'slow', 'height']);
  });
  it('leaves out a joint that can not be seen', () => {
    const f = film(goalKick);
    const i = pointOf('knee', 'left') * 3 + 2;
    const track = { ...f.track, frames: f.track.frames.map((x) => ({ ...x, p: x.p!.map((v, k) => (k === i ? 0 : v)) })) };
    const result = analyse(goalKick, track, { heightCm: 180, side: 'right', mark: f.mark, foreign: CLEAR });
    const r = compare(goalKick, shot(goalKick), { side: 'right', mark: f.mark, result });
    expect(r.left).toContainEqual(expect.objectContaining({ id: 'support', who: 'model', why: 'unseen' }));
  });
  it('lays a mirrored, larger benchmark exactly over the same movement', () => {
    const [a, b] = [shot(goalKick, { size: 0.7 }), shot(goalKick, { mirrored: true })];
    const [m, n] = [motionOf(goalKick, a, a.track)!, motionOf(goalKick, b, b.track)!];
    expect(m.direction).not.toBe(n.direction);
    const t = a.mark! - 0.1;
    const points = overlay(m, t, n, t, true);
    const mine = m.pose(t);
    points.forEach((q, i) => { if (mine[i].v > 0) expect(Math.hypot(q.x - mine[i].x, q.y - mine[i].y)).toBeLessThan(m.tall * 0.02); });
  });
  it('works for a made-up technique, with and without measures', () => {
    const made: Technique = { ...goalKick, id: 'made-up', motion: { ...goalKick.motion!, measures: [{ id: 'x', part: 'swing', label: 'X', unit: '°', needs: 'angle', good: [0, 10], limit: [-10, 200], low: 'l', ok: 'o', high: 'h', value: (m, at) => m.knee('main', at.hit) }] } };
    expect(compare(made, shot(made), shot(made)).all.map((d) => d.id)).toEqual(['x']);
    const bare: Technique = { ...goalKick, motion: undefined, moments: [{ id: 'm1', label: 'Back' }] };
    const names = Object.fromEntries(['main.elbow', 'other.elbow', 'main.knee', 'other.knee', 'lean'].map((k) => [k, k])) as Record<JointName, string>;
    const with_ = (o: Film) => { const f = shot(bare, o); return { ...f, fixed: { m1: f.mark! - 0.3 }, motion: motionOf(bare, f, f.track) }; };
    const r = compareAngles(bare, with_({ change: (p) => ({ ...p, back: p.back + 40 }) }), with_({}), names, 'Hit');
    expect(r.all).toHaveLength(10);
    expect(r.all.every((d) => d.kind === 'angle' && !d.advice && !d.good)).toBe(true);
    expect(r.top[0].id).toMatch(/lean/);
  });
});

describe('camera', () => {
  const [w, h] = [96, 54];
  /** A patterned wall, seen from x, with a body walking through. */
  const look = (x: number, body: number, zoom = 1, seed = 0): Grey => {
    const px = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const [u, v] = [(i - w / 2) / zoom + w / 2 + x + seed * 37, (j - h / 2) / zoom + h / 2];
      px[j * w + i] = Math.abs(i - body) < 6 && j > 12 ? 20 : 128 + 60 * Math.sin(u * (0.35 + seed * 0.1) + seed) + 40 * Math.sin(v * (0.5 - seed * 0.1) + u * 0.13 + seed);
    }
    return { w, h, px };
  };
  const box = (body: number) => ({ x: (body - 6) / w, y: 12 / h, w: 12 / w, h: 42 / h });
  const watch = (at: (i: number) => Grey) => { const c = new CameraWatch(at(0)); const all = Array.from({ length: 30 }, (_, i) => c.next(at(i + 1), box(30 + i))); return { c, all }; };
  it('stays still although the body moves', () => { const { c, all } = watch((i) => look(0, 30 + i)); expect(c.moving).toBe(false); expect(all).not.toContain(false); });
  it('notices panning and zooming', () => {
    expect(watch((i) => look(i * 0.2, 30 + i)).c.moving).toBe(true);
    expect(watch((i) => look(0, 30 + i, 1 + i * 0.01)).c.moving).toBe(true);
  });
  it('takes a wall without anything on it for moving', () => { expect(watch(() => ({ w, h, px: new Uint8Array(w * h).fill(90) })).c.moving).toBe(true); });
  it('notices another view', () => { const { all } = watch((i) => look(0, 30 + i, 1, i > 10 ? 3 : 0)); expect(all.indexOf(false)).toBe(10); });
});

describe('several people', () => {
  const body = (o: Film, dx: number) => film(goalKick, o).track.frames[5].p!.map((v, i) => (i % 3 === 0 ? v + dx : v));
  const [near, far] = [body({}, 0), body({ size: 0.5 }, -3000)];
  it('lists each once, the largest first', () => { expect(everyone([far, near, near.map((v, i) => (i % 3 === 2 ? v : v + 20))], 16 / 9).map((p) => boxOf(p)!.h > 0.25)).toEqual([true, false]); });
  it('does not list a body again that a closer look cut in half', () => {
    const top = point(near, 0).y * 1e4;
    const half = near.map((v, i) => (i % 3 === 1 ? Math.round(top + (v - top) / 2) : v));
    expect(everyone([half, far, near], 16 / 9)).toEqual([near, far]);
  });
  it('stays with the chosen one', () => {
    expect(samePerson([near, far], boxOf(far)!, 16 / 9)).toBe(far);
    expect(samePerson([near], boxOf(far)!, 16 / 9)).toBeUndefined();
  });
});

describe('stored benchmarks', () => {
  beforeAll(() => { configureApp(appConfig, [skillsModule]); });
  beforeEach(async () => { closeDatabases(); await Dexie.delete('masterapp'); await Dexie.delete('masterapp-skills'); await saveSkill(KEY, 180, { side: 'right', days: [] }); });
  const KEY = 'soccer/goal-kick';
  const video = () => new Blob(['video'], { type: 'video/mp4' });
  const add = async () => { const id = await addBenchmark((await skillFor(KEY))!, 'Pro', video()); await saveTrack(id, film(goalKick).track); return id; };

  it('survive tidying up; deleted ones go after 30 days with video and lines', async () => {
    const [keep, gone, fresh] = [await add(), await add(), await add()];
    await benchmarks.remove(gone); await benchmarks.remove(fresh);
    await moduleTable<{ id: string; deletedAt: number }>('skills', 'benchmarks').update(gone, { deletedAt: Date.now() - 31 * 86_400_000 });
    await tidy();
    for (const [id, there] of [[keep, true], [gone, false], [fresh, true]] as const) {
      expect(!!await videoOf(id)).toBe(there);
      expect(!!await trackOf(id)).toBe(there);
    }
  });
  it('keep their videos when those of clips are deleted, unless chosen', async () => {
    const b = await add();
    await benchmarks.update(b, { status: 'done' });
    const c = await addClip((await skillFor(KEY))!, 180, video());
    await clips.update(c, { status: 'done' });
    expect(await videoRoom()).toMatchObject({ count: 2, models: 1 });
    await new Promise((r) => { setTimeout(r, 3); });
    expect(await dropVideos(0)).toBe(1);
    expect(await videoOf(b)).toBeDefined();
    expect(await dropVideos(0, 'benchmarks')).toBe(1);
    expect(await trackOf(b)).toBeDefined();
  });
  it('from an own clip are a copy of their own', async () => {
    const c = await addClip((await skillFor(KEY))!, 180, video());
    await saveTrack(c, film(goalKick).track);
    await clips.update(c, { status: 'done' });
    const b = await benchmarkFrom((await clips.get(c))!, 'Best');
    await moduleTable('skills', 'clips').delete(c);
    await tidy();
    expect(await videoOf(c)).toBeUndefined();
    expect(await videoOf(b)).toBeDefined();
    expect((await trackOf(b))!.frames.length).toBeGreaterThan(5);
  });
  it('do not count as clips anywhere', async () => {
    const before = await loadSkill(KEY);
    const id = await add();
    await judgeBenchmark(goalKick, (await benchmarks.get(id))!, undefined, { mark: film(goalKick).mark, camera: 'still' });
    const after = await loadSkill(KEY);
    expect(after!.benchmarks[0].result?.total).toBeGreaterThan(0);
    expect(after!.clips).toEqual([]);
    const now = Date.now();
    expect(todayItems([after as never], now)).toEqual(todayItems([before as never], now));
  });
  it('keep corrected moments at the same picture when the speed is corrected', async () => {
    const id = await add();
    const one = (change: Parameters<typeof judgeBenchmark>[3]) => benchmarks.get(id).then((b) => judgeBenchmark(jumpServe, b!, undefined, change)).then(() => benchmarks.get(id));
    await one({ mark: 2, slow: 4, fixed: { takeoff: 0.4 } });
    for (const slow of [1, undefined, 8]) expect(momentsIn((await one({ slow }))!).takeoff).toBeCloseTo(1.6);
  });
  it('are judged again when the rules change', async () => {
    const id = await add();
    await judgeBenchmark(goalKick, (await benchmarks.get(id))!, undefined, { mark: film(goalKick).mark, camera: 'still' });
    const now = (await benchmarks.get(id))!.result!;
    await benchmarks.update(id, { result: { ...now, rules: 1, checks: [] } });
    await judgeAgain();
    expect((await benchmarks.get(id))!.result).toEqual(now);
    expect(now.rules).toBe(RULES);
  });
  it('are in the backup without their videos', async () => {
    const id = await add();
    const file: BackupFile = JSON.parse(JSON.stringify(await createBackup()));
    closeDatabases(); await Dexie.delete('masterapp'); await Dexie.delete('masterapp-skills');
    await restoreBackup(file);
    expect((await benchmarks.get(id))?.name).toBe('Pro');
    expect(await trackOf(id)).toBeDefined();
    expect(await videoOf(id)).toBeUndefined();
  });
  it('get their table in a database of the version before, which keeps everything', async () => {
    closeDatabases(); await Dexie.delete('masterapp-skills');
    const old = new Dexie('masterapp-skills');
    old.version(1).stores(skillsModule.tables![0].stores);
    await old.table('clips').add({ id: 'c1', key: KEY, status: 'done', createdAt: 1, updatedAt: 1 });
    await old.table('videos').add({ id: 'c1', blob: video(), size: 5 });
    old.close();
    await tidy();
    expect(moduleDb('skills').verno).toBe(2);
    expect((await clips.get('c1'))?.key).toBe(KEY);
    expect(await videoOf('c1')).toBeDefined();
    expect(await benchmarks.list()).toEqual([]);
  });
});
