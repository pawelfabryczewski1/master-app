import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { t } from '../../core/i18n';
import { toast } from '../../core/ui/toastStore';
import { useSports, pathOf } from '../data';
import { own, ownId, ownSportId, type OwnTechnique } from '../own';
import { w } from '../texts';
import { Page, field, primary, secondary } from '../ui/bits';

const o = w.own;
const blank = () => ({ name: '', question: '' });

/** Adds or changes a technique of one's own. */
export function OwnPage() {
  const { id } = useParams();
  const [query] = useSearchParams();
  const go = useNavigate();
  const sports = useSports();
  const [row, setRow] = useState<OwnTechnique>();
  const [sport, setSport] = useState(query.get('sport') ?? '');
  const [name, setName] = useState('');
  const [parts, setParts] = useState([blank(), blank(), blank()]);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    if (!id) return;
    void own.list().then((all) => {
      const r = all.find((x) => ownId(x) === id);
      if (r) { setRow(r); setSport(r.sportName); setName(r.name); setParts(r.parts); }
    });
  }, [id]);

  const change = (i: number, part: Partial<typeof parts[number]>) => setParts(parts.map((p, k) => (k === i ? { ...p, ...part } : p)));
  const save = async () => {
    const full = parts.map((p) => ({ name: p.name.trim(), question: p.question.trim() })).filter((p) => p.name || p.question);
    if (!sport.trim() || !name.trim() || full.length < 2 || full.some((p) => !p.name || !p.question)) return setBad(true);
    // The address of a technique holds its sport, so the sport stays once clips may point to it.
    const fields = { sport: row?.sport ?? ownSportId(sport), sportName: row?.sportName ?? sport.trim(), name: name.trim(), parts: full };
    const saved = row ?? await own.create(fields);
    if (row) await own.update(row.id, fields);
    toast(o.saved);
    go(pathOf(`${fields.sport}/${ownId(saved)}`), { replace: true });
  };
  const remove = async () => {
    if (!row) return;
    await own.remove(row.id);
    toast(o.removed, { action: { label: t.ui.undo, run: () => own.restore(row.id) } });
    go('/sports', { replace: true });
  };

  return (
    <Page back={w.tab.sports} backTo="/sports" title={row ? o.editTitle : o.title} sub={o.intro}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="block"><span className="mb-1 block font-semibold">{o.sport}</span><input className={field} list="sports" value={sport} disabled={!!row} placeholder={o.sportHint} maxLength={40} onChange={(e) => setSport(e.target.value)} /></label>
        <datalist id="sports">{sports?.map((s) => <option key={s.id} value={s.name} />)}</datalist>
        <label className="block"><span className="mb-1 block font-semibold">{o.name}</span><input className={field} value={name} placeholder={o.nameHint} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
        <div>
          <h2 className="font-semibold">{o.parts}</h2>
          <p className="text-sm text-muted">{o.partsHelp}</p>
          {parts.map((p, i) => (
            <fieldset key={i} className="mt-3 space-y-2 rounded-2xl bg-surface p-3">
              <legend className="sr-only">{o.part(i + 1)}</legend>
              <div className="flex items-center gap-2">
                <input className={field} aria-label={`${o.part(i + 1)}: ${o.name}`} value={p.name} placeholder={i ? o.part(i + 1) : o.partHint} maxLength={40} onChange={(e) => change(i, { name: e.target.value })} />
                {parts.length > 2 && !row && <button type="button" aria-label={o.removePart(i + 1)} onClick={() => setParts(parts.filter((_, k) => k !== i))} className="size-12 shrink-0 text-xl text-muted">✕</button>}
              </div>
              <input className={field} aria-label={`${o.part(i + 1)}: ${o.question}`} value={p.question} placeholder={i ? o.question : o.questionHint} maxLength={120} onChange={(e) => change(i, { question: e.target.value })} />
            </fieldset>
          ))}
          {parts.length < 5 && <button type="button" className={`${secondary} mt-3`} onClick={() => setParts([...parts, blank()])}>{o.addPart}</button>}
        </div>
        {bad && <p role="alert" className="text-danger">{o.missing}</p>}
        <button className={primary}>{o.save}</button>
        {row && <button type="button" onClick={() => void remove()} className="min-h-12 w-full font-semibold text-danger">{o.remove}</button>}
      </form>
    </Page>
  );
}
