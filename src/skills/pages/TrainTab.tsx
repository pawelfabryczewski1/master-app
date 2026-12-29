import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Choice } from '../../core/ui/controls';
import { Sheet } from '../../core/ui/Sheet';
import { unlockAudio } from '../../core/cues/audio';
import { local } from '../../core/storage';
import { sessions } from '../data';
import { buildSession, focusOf, latestResult, minutes } from '../plan';
import { w } from '../texts';
import type { Drill, Place } from '../types';
import type { SkillData } from '../useSkill';
import { Card, Steps, label, primary, secondary } from '../ui/bits';
import { Figure } from '../ui/Figure';

const r = w.train;
export const amount = (d: Drill) => (d.seconds ? r.seconds(d.seconds) : r.times(d.reps!));

export function TrainTab({ data }: { data: SkillData }) {
  const { tech, clips, sessions: past } = data;
  const go = useNavigate();
  const auto = focusOf(tech, clips, past);
  const [query] = useSearchParams();
  // From a comparison: the part that differs most.
  const wanted = query.get('part');
  const [picked, setPicked] = useState(tech.parts.find((p) => p.id === wanted)?.id);
  const [place, setPlace] = useState<Place>(() => (local.get('place') as Place | null) ?? 'field');
  const [length, setLength] = useState<'full' | 'short'>('full');
  const [open, setOpen] = useState<Drill>();
  const focus = picked ?? auto.part;
  const drills = buildSession(tech, { focus, place, short: length === 'short', scores: latestResult(clips)?.result?.parts, past });
  const waiting = past.find((s) => s.status === 'open');
  const start = async () => {
    unlockAudio();
    if (waiting) await sessions.update(waiting.id, { status: 'stopped' });
    const s = await sessions.create({ key: data.key, status: 'open', place, focus, drills: drills.map((d) => d.id), at: 0, setsDone: 0 });
    go(`/sports/sessions/${s.id}`);
  };
  const row = (d: Drill) => (
    <li key={d.id}><button type="button" onClick={() => setOpen(d)} className="flex min-h-14 w-full items-center gap-3 border-t border-line py-2 text-left"><span className="min-w-0 flex-1"><span className="block font-semibold">{d.name}</span><span className="block text-sm text-muted">{r.sets(d.sets, amount(d))}</span></span><span aria-hidden className="text-xl text-muted">›</span></button></li>
  );
  const groups = [{ id: 'warmup', name: r.warmup }, ...tech.parts, { id: 'whole', name: r.whole }];
  return (
    <>
      {waiting && <Link to={`/sports/sessions/${waiting.id}`} className={secondary}>{r.goOn}</Link>}
      <Card>
        <p className={label}>{r.next} · {r.minutes(minutes(drills))}</p>
        <label className="mt-2 block"><span className="sr-only">{r.focus}</span>
          <select value={focus} onChange={(e) => setPicked(e.target.value)} className="min-h-12 w-full rounded-xl border border-line bg-bg px-3 text-xl font-bold">{tech.parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <p className="mt-1 text-sm text-muted">{focus === auto.part ? (auto.from === 'clip' ? r.becauseClip : r.becauseTurn) : tech.parts.find((p) => p.id === focus)?.about}</p>
        <div className="mt-4 space-y-4">
          <Choice label={r.where} value={place} onChange={(v) => { setPlace(v); local.set('place', v); }} options={(['field', 'wall', 'home'] as const).map((k) => [k, r.places[k]] as const)} />
          <Choice label={r.length} value={length} onChange={setLength} options={[['short', r.short], ['full', r.full]]} />
        </div>
        <ul className="mt-4 border-b border-line">{drills.map(row)}</ul>
        <button type="button" onClick={() => void start()} className={`${primary} mt-4`}>{r.start}</button>
      </Card>
      <section>
        <h2 className={label}>{r.drills}</h2>
        {groups.map((g) => <div key={g.id} className="mt-4"><h3 className="font-bold">{g.name}</h3><ul>{tech.drills.filter((d) => d.part === g.id).map(row)}</ul></div>)}
      </section>
      {open && <Sheet title={open.name} onClose={() => setOpen(undefined)}><DrillInfo drill={open} data={data} /></Sheet>}
    </>
  );
}

function DrillInfo({ drill: d, data }: { drill: Drill; data: SkillData }) {
  return (
    <div className="space-y-4 pb-4">
      {d.demo && data.tech.demo && <Figure poses={data.tech.demo} range={d.demo} className="max-h-56" />}
      <p>{d.why}</p>
      <Steps list={d.steps} />
      <p className="text-muted">{r.sets(d.sets, amount(d))} · {r.gear}: {d.gear}</p>
      {d.easier && <p><strong>{r.easier}:</strong> {d.easier}</p>}
      {d.harder && <p><strong>{r.harder}:</strong> {d.harder}</p>}
    </div>
  );
}
