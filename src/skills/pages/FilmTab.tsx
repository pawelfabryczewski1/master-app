import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { locale } from '../../core/i18n';
import { EmptyState } from '../../core/ui/EmptyState';
import { addClip } from '../data';
import { w } from '../texts';
import type { SkillData } from '../useSkill';
import { Card, LevelTag, Poster, Steps, label, primary, secondary } from '../ui/bits';
import { Figure } from '../ui/Figure';

export const MAX_BYTES = 400 * 1024 * 1024;
export const when = (at: number) => new Date(at).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Stores a video and opens it. Returns a message when that is not possible. */
export async function takeClip(data: SkillData, blob: Blob): Promise<{ id: string } | { problem: string }> {
  if (blob.size > MAX_BYTES) return { problem: w.film.tooBig };
  try { return { id: await addClip(data.skill!, data.person!.heightCm, blob) }; } catch (e) { console.error(e); return { problem: w.film.noRoom }; }
}

export function ImportButton({ data, className = secondary }: { data: SkillData; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const go = useNavigate();
  const [problem, setProblem] = useState('');
  const pick = async (file?: File) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    const r = await takeClip(data, file);
    if ('id' in r) go(`/sports/clips/${r.id}`); else setProblem(r.problem);
  };
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>{w.film.import}</button>
      <input ref={input} type="file" accept="video/*" className="hidden" aria-label={w.film.import} onChange={(e) => void pick(e.target.files?.[0])} />
      {problem && <p role="alert" className="mt-2 text-danger">{problem}</p>}
    </>
  );
}

export function FilmTab({ data }: { data: SkillData }) {
  const { tech, clips } = data;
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
    </>
  );
}
