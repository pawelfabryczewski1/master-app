import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { locale } from '../../core/i18n';
import { EmptyState } from '../../core/ui/EmptyState';
import { addBenchmark, addClip, type Benchmark } from '../data';
import { w } from '../texts';
import type { SkillData } from '../useSkill';
import { Card, LevelTag, Poster, Steps, label, primary, secondary } from '../ui/bits';
import { Figure } from '../ui/Figure';

export const MAX_BYTES = 400 * 1024 * 1024;
export const when = (at: number) => new Date(at).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

type Taken = Promise<{ id: string } | { problem: string }>;
/** Stores a video. Returns a message when that is not possible. */
async function take(blob: Blob, store: () => Promise<string>): Taken {
  if (blob.size > MAX_BYTES) return { problem: w.film.tooBig };
  try { return { id: await store() }; } catch (e) { console.error(e); return { problem: w.film.noRoom }; }
}
export const takeClip = (data: SkillData, blob: Blob) => take(blob, () => addClip(data.skill!, data.person!.heightCm, blob));
const takeBenchmark = (data: SkillData, file: File) => take(file, () => addBenchmark(data.skill!, w.model.newName(data.benchmarks.length + 1), file));

const stateOf = (b: Benchmark) => (b.status === 'new' ? w.film.waiting : b.result?.problem ? w.model.notUsable : w.model.ready);

/** `model`: the video becomes a benchmark. */
export function ImportButton({ data, model, className = secondary }: { data: SkillData; model?: boolean; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const go = useNavigate();
  const [problem, setProblem] = useState('');
  const text = model ? w.model.add : w.film.import;
  const pick = async (file?: File) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    const r = await (model ? takeBenchmark(data, file) : takeClip(data, file));
    if ('id' in r) go(`/sports/${model ? 'benchmarks' : 'clips'}/${r.id}`); else setProblem(r.problem);
  };
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>{text}</button>
      <input ref={input} type="file" accept="video/*" className="hidden" aria-label={text} onChange={(e) => void pick(e.target.files?.[0])} />
      {problem && <p role="alert" className="mt-2 text-danger">{problem}</p>}
    </>
  );
}

export function FilmTab({ data }: { data: SkillData }) {
  const { tech, clips, benchmarks } = data;
  return (
    <>
      <div className="space-y-2">
        <Link to={`/sports/record/${data.key}`} className={primary}>{w.film.button}</Link>
        <ImportButton data={data} />
        <p className="text-sm text-muted">{w.film.private}</p>
      </div>
      <details open={!clips.length} className="rounded-3xl bg-surface p-4">
        <summary className="flex min-h-8 cursor-pointer items-center font-bold">{w.film.howTo}</summary>
        <div className="mt-3 space-y-4">{tech.demo && <Figure poses={tech.demo} className="max-h-60" />}<Steps list={tech.film.tips} /></div>
      </details>
      <section>
        <h2 className={label}>{w.film.clips}</h2>
        {!clips.length ? <Card className="mt-2"><EmptyState icon="video" title={w.film.empty} text={w.film.emptyText} /></Card> : (
          <ul className="mt-2 space-y-2">
            {clips.map((c) => (
              <li key={c.id}><Link to={`/sports/clips/${c.id}`} className="flex items-center gap-3 rounded-2xl bg-surface p-3">
                <Poster blob={c.poster} className="size-16" />
                <span className="min-w-0 flex-1"><span className="block font-semibold">{when(c.createdAt)}</span>
                  {c.result?.total !== undefined ? <LevelTag score={c.result.total} /> : <span className="text-sm text-muted">{c.status === 'new' ? w.film.waiting : w.film.unjudged}</span>}</span>
                {c.result?.total !== undefined && <span className="font-display text-2xl font-bold tabular-nums">{c.result.total}</span>}
              </Link></li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2 className={label}>{w.model.list}</h2>
        <p className="mt-1 text-sm text-muted">{w.model.about}</p>
        {benchmarks.length > 0 && <ul className="mt-2 space-y-2">{benchmarks.map((b) => (
          <li key={b.id}><Link to={`/sports/benchmarks/${b.id}`} className="flex items-center gap-3 rounded-2xl bg-surface p-3">
            <Poster blob={b.poster} className="size-16" />
            <span className="min-w-0 flex-1"><span className="block font-semibold break-words">{b.name}</span><span className="text-sm text-muted">{stateOf(b)}</span></span>
          </Link></li>
        ))}</ul>}
        <div className="mt-2"><ImportButton data={data} model /></div>
        <p className="mt-2 text-sm text-muted">{w.model.allowed}</p>
      </section>
    </>
  );
}
