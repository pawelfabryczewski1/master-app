import { useState } from 'react';
import { toast } from '../../core/ui/toastStore';
import { Stepper } from '../../core/ui/Stepper';
import { Choice } from '../../core/ui/controls';
import { saveSkill } from '../data';
import { w } from '../texts';
import type { SkillData } from '../useSkill';
import { primary } from '../ui/bits';

const ORDER = [1, 2, 3, 4, 5, 6, 0];

/** The few things the analysis and the plan need to know. */
export function SetupForm({ data, onDone }: { data: SkillData; onDone?: () => void }) {
  const { tech, skill, person } = data;
  const [height, setHeight] = useState(person?.heightCm ?? 175);
  const [side, setSide] = useState<'left' | 'right'>(skill?.side ?? 'right');
  const [aim, setAim] = useState(skill?.aim ?? tech.aims?.[0].id);
  const [days, setDays] = useState(skill?.days ?? [1, 3, 5]);
  const save = async () => {
    await saveSkill(data.key, height, { side, aim, days });
    if (skill) toast(w.setup.saved);
    onDone?.();
  };
  return (
    <div className="space-y-6">
      <div><Stepper label={w.setup.height} value={height} min={100} max={230} onChange={setHeight} format={w.setup.cm} /><p className="mt-1 text-sm text-muted">{w.setup.heightHelp}</p></div>
      <Choice label={tech.sideQuestion} value={side} onChange={setSide} options={[['left', tech.sideNames.left], ['right', tech.sideNames.right]]} />
      {tech.aims && <div><Choice label={w.setup.aim} value={aim!} onChange={setAim} options={tech.aims.map((a) => [a.id, a.name] as const)} /><p className="mt-1 text-sm text-muted">{tech.aims.find((a) => a.id === aim)?.help}</p></div>}
      <div role="group" aria-label={w.setup.days}>
        <p className="font-semibold">{w.setup.days}</p><p className="mb-2 text-sm text-muted">{w.setup.daysHelp}</p>
        <div className="grid grid-cols-7 gap-1">{ORDER.map((d) => {
          const on = days.includes(d);
          return <button key={d} type="button" aria-pressed={on} aria-label={w.days[d]} onClick={() => setDays(on ? days.filter((x) => x !== d) : [...days, d])} className={`min-h-12 rounded-xl text-sm font-semibold ${on ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted'}`}>{w.daysShort[d]}</button>;
        })}</div>
      </div>
      <button type="button" className={primary} onClick={() => void save()}>{skill ? w.setup.save : w.setup.start}</button>
    </div>
  );
}
