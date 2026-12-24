import { useEffect, useState } from 'react';
import { applyUpdate, onUpdateReady, updateReady } from './updates';
import { t } from '../i18n';

export function UpdateBanner() {
  const [ready, setReady] = useState(updateReady());
  useEffect(() => onUpdateReady(() => setReady(true)), []);
  if (!ready) return null;
  return (
    <div className="flex items-center gap-3 border-t border-line bg-surface-2 px-4 py-2" role="status">
      <span className="flex-1 text-[15px]">{t.update.ready}</span>
      <button onClick={() => applyUpdate()} className="min-h-11 rounded-xl bg-accent px-4 font-semibold text-on-accent">{t.update.action}</button>
    </div>
  );
}
