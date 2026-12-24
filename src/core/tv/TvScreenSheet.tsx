import { useState } from 'react';
import { scoped } from '../config';
import { updateSettings, useSettings } from '../data/settings';
import { t } from '../i18n';
import { Choice, Switch } from '../ui/controls';
import { toast } from '../ui/toastStore';
import { phoneLink, tvPageUrl, useTvLink } from './link/phone';
import { overNetwork } from './link/transport';
import { CODE_LENGTH, TV_DEFAULTS, cleanCode, isCode, newCode, type TvDisplay } from './protocol';
import { Sheet } from '../ui/Sheet';

/** What the TV shows. Changes appear on it at once. */
export function TvDisplaySettings() {
  const d = { ...TV_DEFAULTS, ...useSettings((s) => s.tvDisplay) };
  const set = (p: TvDisplay) => void updateSettings({ tvDisplay: { ...d, ...p } });
  const { tvSound, status } = useTvLink();
  return (
    <div className="space-y-3">
      <Choice label={t.tvLink.demo} value={d.demo} options={[['small', t.tvLink.small], ['medium', t.tvLink.medium], ['large', t.tvLink.large]]} onChange={(demo) => set({ demo })} />
      <div>
        <Switch label={t.tvLink.timer} on={d.timer} onChange={(timer) => set({ timer })} />
        <Switch label={t.tvLink.progress} on={d.progress} onChange={(progress) => set({ progress })} />
        <Switch label={t.tvLink.steps} on={d.steps} onChange={(steps) => set({ steps })} />
      </div>
      <Choice label={t.tvLink.audio} value={d.audio} options={[['phone', t.tvLink.audioPhone], ['tv', t.tvLink.audioTv], ['both', t.tvLink.audioBoth]]} onChange={(audio) => set({ audio })} />
      <p className={`text-sm ${d.audio !== 'phone' && status === 'on' && !tvSound ? 'font-semibold text-notice' : 'text-muted'}`}>
        {d.audio !== 'phone' && status === 'on' && !tvSound ? t.tvLink.audioWaiting : t.tvLink.audioHelp}
      </p>
    </div>
  );
}

/** A computer can put the TV page in a second window; a phone can't. */
const canOpenWindow = () => typeof matchMedia !== 'undefined' && matchMedia('(hover: hover) and (pointer: fine)').matches;

function Connect() {
  const { status, slow, code: trying } = useTvLink();
  const [code, setCode] = useState('');
  const page = tvPageUrl();
  const busy = status === 'connecting';
  const go = (c: string) => { if (isCode(c)) phoneLink().connect(c); };
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ url: page });
      else { await navigator.clipboard.writeText(page); toast(t.tvLink.copied); }
    } catch { /* closed */ }
  };
  const openHere = () => {
    const c = newCode((n) => crypto.getRandomValues(new Uint32Array(n)));
    if (window.open(`${page}?code=${c}`, scoped('tv'), 'popup,width=1280,height=720')) phoneLink().connect(c);
    else toast(t.tvLink.blocked);
  };
  return (
    <>
      {overNetwork ? (
        <ol className="space-y-4">
          <li>
            <p className="font-semibold">1. {t.tvLink.step1}</p>
            <p className="mt-1 rounded-xl bg-surface-2 p-3 text-lg font-bold break-all select-text">{page.replace(/^https?:\/\//, '')}</p>
            <button onClick={() => void share()} className="min-h-11 font-semibold text-accent">{t.tvLink.share}</button>
          </li>
          <li>
            <label htmlFor="tv-code" className="font-semibold">2. {t.tvLink.step2}</label>
            <form className="mt-1 flex gap-2" onSubmit={(e) => { e.preventDefault(); go(code); }}>
              <input id="tv-code" value={code} maxLength={CODE_LENGTH + 2} autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false} placeholder="······"
                onChange={(e) => { const c = cleanCode(e.target.value); setCode(c); go(c); }}
                className="min-h-14 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-center text-2xl font-black tracking-[.2em] uppercase" />
              <button disabled={!isCode(code)} className="min-h-14 rounded-xl bg-accent px-5 font-bold text-on-accent disabled:opacity-40">{t.tvLink.connect}</button>
            </form>
            {code.length === CODE_LENGTH && !isCode(code) && <p role="alert" className="mt-2 font-semibold text-notice">{t.tvLink.badCode}</p>}
          </li>
        </ol>
      ) : <p className="font-semibold text-notice">{t.tvLink.noServer}</p>}
      <div role="status" aria-live="polite" className="min-h-6">
        {busy && <p className={`mt-3 ${slow ? 'font-semibold text-notice' : 'text-muted'}`}>{slow ? t.tvLink.slow(trying ?? '') : t.tvLink.looking}</p>}
      </div>
      {busy && <button onClick={() => phoneLink().disconnect()} className="min-h-12 w-full rounded-xl border border-line font-semibold">{t.tvLink.cancel}</button>}
      {canOpenWindow() && <button onClick={openHere} className="mt-3 min-h-12 w-full rounded-xl border border-line px-3 font-semibold">{t.tvLink.openHere}</button>}
      <p className="mt-4 text-sm text-muted">{t.tvLink.notAirPlay}</p>
    </>
  );
}

/** The separate TV screen: connecting, what it shows, and letting go of it. */
export function TvScreenSheet({ onClose }: { onClose: () => void }) {
  const { status, plain } = useTvLink();
  const linked = status === 'on' || status === 'lost';
  return (
    <Sheet title={t.tvLink.title} onClose={onClose}>
      {!linked ? <><p className="-mt-1 mb-4 text-muted">{t.tvLink.intro}</p><Connect /></> : (
        <>
          <p role="status" className={`-mt-1 mb-4 font-semibold ${status === 'on' ? 'text-done' : 'text-notice'}`}>{status === 'on' ? t.tvLink.connected : t.tvLink.lost}</p>
          <Switch label={t.tvLink.remote} help={t.tvLink.remoteHelp} on={!plain} onChange={(v) => useTvLink.setState({ plain: !v })} />
          <h3 className="mt-3 mb-2 text-sm font-semibold tracking-wide text-muted uppercase">{t.tvLink.onTv}</h3>
          <TvDisplaySettings />
          <button onClick={() => { phoneLink().disconnect(); onClose(); }} className="mt-4 min-h-12 w-full rounded-xl border border-line font-semibold text-danger">{t.tvLink.disconnect}</button>
        </>
      )}
      <button onClick={onClose} className="mt-2 mb-3 min-h-12 w-full rounded-xl font-semibold text-accent">{t.tv.close}</button>
    </Sheet>
  );
}
