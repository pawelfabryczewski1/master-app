import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { EmptyState } from '../../core/ui/EmptyState';
import { clips, trackOf, videoOf, type Clip } from '../data';
import type { Track } from '../analysis/track';
import { w } from '../texts';
import { Page, field, label } from '../ui/bits';
import { Replay, type ReplayHandle } from '../ui/Replay';
import { useSkill } from '../useSkill';
import { when } from './FilmTab';

const p = w.compare;
const hitOf = (c: Clip) => (c.result?.moments.hit === undefined ? c.mark ?? 0 : c.result.moments.hit * c.slow);

/** Two clips side by side, meeting at the hit: one slider moves both. */
export function ComparePage() {
  const { id = '' } = useParams();
  const clip = useLiveQuery(() => clips.get(id), [id]);
  const data = useSkill(clip?.key);
  const [other, setOther] = useState('');
  const [t, setT] = useState(0);
  const [one, two] = [useRef<ReplayHandle>(null), useRef<ReplayHandle>(null)];
  if (!clip || !data) return null;
  const list = data.clips.filter((c) => c.id !== id && c.status === 'done');
  const b = list.find((c) => c.id === other) ?? list.find((c) => c.createdAt < clip.createdAt) ?? list[0];
  const { before, after } = data.tech.film;
  const go = (x: number) => { setT(x); one.current?.go(hitOf(clip) + x * clip.slow); if (b) two.current?.go(hitOf(b) + x * b.slow); };
  return (
    <Page back={when(clip.createdAt)} backTo={`/sports/clips/${id}`} title={p.title} sub={b && p.synced}>
      {!b ? <EmptyState icon="video" title={p.need} text={p.needText} /> : <>
        <label className="block"><span className="mb-1 block font-semibold">{p.with}</span><select className={field} value={b.id} onChange={(e) => { setOther(e.target.value); setT(0); }}>{list.map((c) => <option key={c.id} value={c.id}>{when(c.createdAt)}{c.result?.total !== undefined ? ` · ${c.result.total}` : ''}</option>)}</select></label>
        <div className="sticky top-0 z-10 bg-bg py-2">
          <input type="range" min={-before} max={after} step={0.01} value={t} onChange={(e) => go(Number(e.target.value))} aria-label={w.clip.position} aria-valuetext={w.clip.seconds(t.toFixed(2))} className="h-11 w-full accent-[var(--color-accent)]" />
          <p className="text-center text-sm text-muted tabular-nums">{w.clip.seconds(t.toFixed(2))}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Side key={clip.id} clip={clip} title={p.now} handle={one} />
          <Side key={b.id} clip={b} title={p.before} handle={two} />
        </div>
        <table className="w-full">
          <thead><tr className="text-left text-sm text-muted"><th className="py-2 font-semibold">{p.part}</th><th className="font-semibold">{p.before}</th><th className="font-semibold">{p.now}</th><th className="font-semibold">{p.difference}</th></tr></thead>
          <tbody className="tabular-nums">{data.tech.parts.map((x) => { const [n, o] = [clip.result?.parts[x.id], b.result?.parts[x.id]]; return <tr key={x.id} className="border-t border-line"><td className="py-2.5 font-semibold">{x.name}</td><td>{o ?? '–'}</td><td>{n ?? '–'}</td><td>{n !== undefined && o !== undefined ? w.progress.change(n - o) : '–'}</td></tr>; })}</tbody>
        </table>
      </>}
    </Page>
  );
}

function Side({ clip, title, handle }: { clip: Clip; title: string; handle: React.Ref<ReplayHandle> }) {
  const [files, setFiles] = useState<{ blob?: Blob; track?: Track }>();
  useEffect(() => { void Promise.all([videoOf(clip.id), trackOf(clip.id)]).then(([blob, track]) => setFiles({ blob, track })); }, [clip.id]);
  return <section className="min-w-0"><h2 className={`${label} mb-2`}>{title} · {when(clip.createdAt)}</h2>{files && <Replay {...files} fps={clip.fps} hit={hitOf(clip)} handle={handle} />}</section>;
}
