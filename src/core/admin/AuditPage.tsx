// Administration → Audit log: search and filter every sign-in, account change and admin action.
import { useEffect, useState } from 'react';
import { getClient } from '../access/client';
import { useCan } from '../access/session';
import { config } from '../config';
import { t } from '../i18n';
import { shareBlob } from '../ui/shareFile';
import { AdminLayout } from './AdminLayout';
import { cleanSearch, toCsv } from './adminApi';
import { Button, Select, TextInput, when } from './ui';

const PAGE = 50;
interface Entry { id: number; at: string; actor_label: string | null; target_label: string | null; action: string; old_value: unknown; new_value: unknown; result: string; detail: string | null }

/** Action families for the filter. */
const families = (): [string, string][] => [['', t.access.allActions], ...Object.entries(t.access.auditGroups).map(([k, label]) => [`${k}.`, label] as [string, string])];

export function AuditPage() {
  const [f, setF] = useState({ family: '', result: '', who: '', from: '', to: '' });
  const [rows, setRows] = useState<Entry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<number>();
  const canExport = useCan(['reports.export', 'system.audit']);

  function query(c: Awaited<ReturnType<typeof getClient>>, limit: number, offset: number) {
    let q = c.from('audit_logs').select('*', { count: 'exact' }).order('at', { ascending: false });
    if (f.family) q = q.like('action', `${f.family}%`);
    if (f.result) q = q.eq('result', f.result);
    const s = cleanSearch(f.who);
    if (s) q = q.or(`actor_label.ilike.*${s}*,target_label.ilike.*${s}*,action.ilike.*${s}*`);
    if (f.from) q = q.gte('at', new Date(`${f.from}T00:00:00`).toISOString());
    if (f.to) q = q.lte('at', new Date(`${f.to}T23:59:59`).toISOString());
    return q.range(offset, offset + limit - 1);
  }
  useEffect(() => { setPage(0); }, [f]);
  useEffect(() => {
    let live = true;
    void (async () => {
      const c = await getClient();
      const { data, count } = await query(c, PAGE, page * PAGE);
      if (live) { setRows((data as Entry[]) ?? []); setTotal(count ?? 0); }
    })();
    return () => { live = false; };
  }, [f, page]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AdminLayout need={['system.audit']} title={t.access.sections.audit} subtitle={t.access.auditHelp}
      actions={canExport && <Button kind="secondary" onClick={async () => {
        const c = await getClient();
        const { data } = await query(c, 5000, 0);
        const csv = toCsv((data as unknown as Record<string, unknown>[]) ?? [], ['at', 'actor_label', 'target_label', 'action', 'result', 'old_value', 'new_value', 'detail']);
        await shareBlob(new Blob([csv], { type: 'text/csv' }), `${config().id}-audit-${new Date().toISOString().slice(0, 10)}.csv`);
      }}>{t.access.exportCsv}</Button>}>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <Select label={t.access.allActions} value={f.family} onChange={(family) => setF({ ...f, family })} options={families()} />
        <Select label={t.access.allResults} value={f.result} onChange={(result) => setF({ ...f, result })} options={[['', t.access.allResults], ...(Object.entries(t.access.results) as [string, string][])]} />
        <TextInput type="search" placeholder={t.access.searchUsers} aria-label={t.access.searchUsers} value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })} />
        <TextInput type="date" aria-label={t.access.from} title={t.access.from} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        <TextInput type="date" aria-label={t.access.to} title={t.access.to} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
      </div>
      <ul className="mt-3">
        {rows.map((r) => (
          <li key={r.id} className="border-b border-line">
            <button onClick={() => setOpen(open === r.id ? undefined : r.id)} className="flex min-h-14 w-full flex-wrap items-center gap-x-3 py-2 text-left text-sm">
              <span className="w-40 shrink-0 text-muted">{when(r.at, true)}</span>
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{r.action}</span>
                <span className="block text-muted">{t.access.actor}: {r.actor_label ?? 'system'}{r.target_label ? ` · ${t.access.target}: ${r.target_label}` : ''}</span>
              </span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.result === 'success' ? 'bg-surface-2' : 'bg-danger text-on-danger'}`}>{t.access.results[r.result]}</span>
            </button>
            {open === r.id && (
              <pre className="mb-2 overflow-x-auto rounded-xl bg-surface p-3 text-xs">{JSON.stringify({ before: r.old_value, after: r.new_value, detail: r.detail }, null, 2)}</pre>
            )}
          </li>
        ))}
      </ul>
      {rows.length === 0 && <p className="py-6 text-center text-muted">{t.access.noAudit}</p>}
      <div className="mt-4 flex items-center justify-between gap-2">
        <Button kind="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>{t.access.prev}</Button>
        <span className="text-sm text-muted">{t.access.page(total ? page * PAGE + 1 : 0, Math.min(total, (page + 1) * PAGE), total)}</span>
        <Button kind="secondary" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>{t.access.next}</Button>
      </div>
    </AdminLayout>
  );
}
