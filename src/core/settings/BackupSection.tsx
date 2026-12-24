import { useRef, useState } from 'react';
import { create } from 'zustand';
import { config } from '../config';
import { checkBackup, createBackup, restoreBackup, type BackupProblem } from '../data/backup';
import { locale, t } from '../i18n';
import { local, session } from '../storage';
import { ConfirmDialog } from '../ui/Sheet';
import { shareOrDownload } from '../ui/shareFile';

const LAST = 'last-backup-at';
/** The page reloads after a restore, so its result waits here. */
const RESULT = 'restore-result';
const useLast = create<{ at: number }>(() => ({ at: Number(local.get(LAST)) || 0 }));

const day = (at: number) => new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
export function useBackupSummary() {
  const { at } = useLast();
  return at ? t.backup.lastAt(day(at)) : t.backup.neverShort;
}

const explain = (p: BackupProblem) => (p.why === 'otherApp' ? t.backup.otherApp(p.app) : t.backup[p.why]);

export function BackupSection() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(() => {
    const text = session.get(RESULT);
    session.remove(RESULT);
    return text ? { ok: true, text } : null;
  });
  const [pending, setPending] = useState<unknown>(null);
  const { at } = useLast();
  const input = useRef<HTMLInputElement>(null);

  const save = async () => {
    try {
      const done = await shareOrDownload(await createBackup(), `${config().id}-backup-${new Date().toISOString().slice(0, 10)}.json`);
      if (!done) return;
      const now = Date.now();
      local.set(LAST, String(now));
      useLast.setState({ at: now });
      setMsg({ ok: true, text: t.backup.saved });
    } catch {
      setMsg({ ok: false, text: t.backup.saveFailed });
    }
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (input.current) input.current.value = '';
    let data: unknown;
    try { data = JSON.parse(await file.text()); } catch { /* not JSON: refused below */ }
    const problem = checkBackup(data);
    if (problem) setMsg({ ok: false, text: explain(problem) });
    else { setMsg(null); setPending(data); }
  };

  const restore = async () => {
    const data = pending;
    setPending(null);
    try {
      const { records, skipped } = await restoreBackup(data);
      session.set(RESULT, [t.backup.restored(records), skipped.length ? t.backup.skipped(skipped.join(', ')) : ''].join(' ').trim());
      // Everything on screen may have changed, language and start options included.
      location.reload();
    } catch (e) {
      console.error(e);
      setMsg({ ok: false, text: t.backup.failed });
    }
  };

  return (
    <div className="px-4">
      <p className="text-sm text-muted">{t.backup.help}</p>
      <p className="mt-1 text-sm text-muted">{at ? t.backup.lastAt(day(at)) : t.backup.never}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button onClick={() => void save()} className="min-h-12 rounded-xl bg-surface-2 px-2 font-semibold">{t.backup.save}</button>
        <button onClick={() => input.current?.click()} className="min-h-12 rounded-xl bg-surface-2 px-2 font-semibold">{t.backup.restore}</button>
      </div>
      <input ref={input} type="file" accept="application/json,.json" aria-label={t.backup.restore} className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`mt-3 ${msg.ok ? '' : 'text-danger'}`}>{msg.text}</p>}
      {pending !== null && <ConfirmDialog title={t.backup.confirmTitle} body={t.backup.confirmBody} confirmLabel={t.backup.restore} onCancel={() => setPending(null)} onConfirm={() => void restore()} />}
    </div>
  );
}
