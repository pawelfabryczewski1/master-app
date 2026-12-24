// What to do next: builds sessions from the weakest part, and decides what Today shows. Pure, tested in Node.
import type { TodayItem } from '../core/modules';
import type { Clip, Session, Skill, TestResult } from './data';
import { w } from './texts';
import type { Drill, Place, SkillTest, Sport, Technique } from './types';

export type Step = { kind: 'work'; drill: Drill; set: number; block: number } | { kind: 'rest'; seconds: number; next: Drill; block: number };
/** Film and test again after this many days. */
export const CHECK_DAYS = 14;
const DAY = 86_400_000;
const REP_SECONDS = 7;

export const latestResult = (clips: Clip[]) => clips.find((c) => c.result?.total !== undefined);

/** The weakest part of the last clip; without one, the part trained least. */
export function focusOf(tech: Technique, clips: Clip[], sessions: Session[]): { part: string; from: 'clip' | 'turn' } {
  const last = clips.find((c) => c.result?.focus && tech.parts.some((p) => p.id === c.result!.focus));
  if (last) return { part: last.result!.focus!, from: 'clip' };
  const count = (id: string) => sessions.filter((s) => s.focus === id && s.status === 'done').length;
  return { part: tech.parts.reduce((a, b) => (count(b.id) < count(a.id) ? b : a)).id, from: 'turn' };
}

/** Warm-up, the focus, the next weakest part, then the whole technique. Drills not done for longest come first. */
export function buildSession(tech: Technique, o: { focus: string; place: Place; short?: boolean; scores?: Record<string, number>; past?: Session[] }): Drill[] {
  const past = o.past ?? [];
  const lastDone = (d: Drill) => past.find((s) => s.drills.includes(d.id))?.createdAt ?? 0;
  const pick = (part: string, n: number) => tech.drills.filter((d) => d.part === part && d.places.includes(o.place)).sort((a, b) => lastDone(a) - lastDone(b)).slice(0, n);
  const second = tech.parts.filter((p) => p.id !== o.focus && o.scores?.[p.id] !== undefined).sort((a, b) => o.scores![a.id] - o.scores![b.id])[0]?.id;
  return [...pick('warmup', 1), ...pick(o.focus, o.short ? 1 : 2), ...(second && !o.short ? pick(second, 1) : []), ...pick('whole', 1)];
}

/** Every set and every break, in order. No break after the last set. */
export function timeline(drills: Drill[]): Step[] {
  const work = drills.flatMap((drill, block) => Array.from({ length: drill.sets }, (_, i) => ({ kind: 'work' as const, drill, set: i + 1, block })));
  return work.flatMap((s, i): Step[] => (i === work.length - 1 ? [s] : [s, { kind: 'rest', seconds: s.drill.rest, next: work[i + 1].drill, block: s.block }]));
}
export const stepSeconds = (s: Step) => (s.kind === 'rest' ? s.seconds : s.drill.seconds ?? s.drill.reps! * REP_SECONDS);
export const minutes = (drills: Drill[]) => Math.max(1, Math.round(timeline(drills).reduce((sum, s) => sum + stepSeconds(s), 0) / 60));

/** Points of a finished test, and the most there can be. */
export function testScore(test: SkillTest, values: number[]): { score: number; best: number; max?: number } {
  if (test.kind === 'number') return { score: values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : 0, best: Math.max(0, ...values) };
  const points = values.map((v) => test.outcomes![v]?.points ?? 0);
  const score = points.reduce((a, b) => a + b, 0);
  return { score, best: score, max: test.tries * Math.max(...test.outcomes!.map((o) => o.points)) };
}

export const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
/** Monday 0:00 of the week of a time. */
export function weekStart(at: number): number {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

export interface SkillState { skill: Skill; sport: Sport; tech: Technique; clips: Clip[]; sessions: Session[]; results: TestResult[] }

export function todayItems(states: SkillState[], now: number): TodayItem[] {
  const t = w.today;
  if (!states.length) return [{ kind: 'suggestion', title: t.chooseTitle, text: t.chooseText, action: { label: t.choose, to: '/sports' } }];
  return states.map(({ skill, sport, tech, clips, sessions, results }): TodayItem => {
    const home = `/sports/${skill.key}`;
    const above = `${sport.name}: ${tech.name}`;
    const fresh = (at: number | undefined) => at !== undefined && now - at < 2 * DAY;
    const open = sessions.find((s) => s.status === 'open');
    if (open && fresh(open.updatedAt)) return { kind: 'unfinished', title: t.openSession, text: above, action: { label: t.goOn, to: `/sports/sessions/${open.id}` } };
    const half = results.find((r) => !r.finishedAt && r.values.length);
    if (half && fresh(half.updatedAt)) return { kind: 'unfinished', title: t.openTest, text: above, action: { label: t.goOn, to: `/sports/tests/${half.id}` } };
    const waiting = clips.find((c) => c.status === 'new');
    if (waiting && fresh(waiting.createdAt)) return { kind: 'unfinished', title: t.openClip, text: above, action: { label: t.analyse, to: `/sports/clips/${waiting.id}` } };

    const did = sessions.find((s) => s.status === 'done' && sameDay(s.finishedAt ?? 0, now)) ?? results.find((r) => r.finishedAt && sameDay(r.finishedAt, now));
    if (did) return { kind: 'done', title: t.doneTitle, text: above, more: { label: t.seeProgress, to: `${home}/progress` } };

    const last = latestResult(clips);
    const film: TodayItem = { kind: 'planned', title: last ? t.filmAgain : t.filmFirst, text: `${above}. ${last ? t.filmAgainText : t.filmFirstText}`, action: { label: t.film, to: `/sports/record/${skill.key}` }, more: { label: t.trainInstead, to: `${home}/train` } };
    // The very first step doesn't wait for a training day.
    if (!last && !sessions.length) return film;
    if (!skill.days.includes(new Date(now).getDay())) return { kind: 'off', title: t.offTitle, text: skill.days.length ? t.offText(tech.name, nextDay(skill.days, now)) : t.noDays(tech.name), more: { label: t.trainAnyway, to: `${home}/train` } };
    if (!last || now - last.createdAt >= CHECK_DAYS * DAY) return film;
    const tested = results.find((r) => r.finishedAt)?.finishedAt ?? 0;
    if (now - tested >= CHECK_DAYS * DAY) return { kind: 'planned', title: t.testTitle, text: `${above}. ${t.testText}`, action: { label: t.test, to: `${home}/test` }, more: { label: t.trainInstead, to: `${home}/train` } };
    const part = tech.parts.find((p) => p.id === focusOf(tech, clips, sessions).part)!;
    return { kind: 'planned', title: t.sessionTitle(part.name), text: `${above}. ${part.about}`, action: { label: t.train, to: `${home}/train` }, more: { label: t.seeProgress, to: `${home}/progress` } };
  });
}

const nextDay = (days: number[], now: number) => {
  const today = new Date(now).getDay();
  const in_ = Math.min(...days.map((d) => ((d - today + 7) % 7) || 7));
  return w.days[(today + in_) % 7];
};
