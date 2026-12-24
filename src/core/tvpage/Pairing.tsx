import { useEffect, useRef } from 'react';
import { config } from '../config';
import type { tvScreenEn } from '../i18n/tvScreen.en';
import { overNetwork } from '../tv/link/transport';

/** While nothing is shown: the code for the phone, or what to do next. */
export function Pairing({ w, title, text, code, online = true, onNewCode }: { w: ReturnType<typeof tvScreenEn>; title: string; text?: string; code?: string; online?: boolean; onNewCode?: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  // The remote's arrow keys need something to start from.
  useEffect(() => { first.current?.focus(); }, []);
  const full = () => void document.documentElement.requestFullscreen?.().catch(() => undefined);
  return (
    <main className="pair">
      <p className="brand">{config().name}</p>
      <h1>{title}</h1>
      {text && <p className="lead">{text}</p>}
      {code && (
        <>
          <ol>{w.pairSteps.map((s) => <li key={s}>{s}</li>)}</ol>
          <p className="code" aria-label={[...code].join(' ')}>{code.slice(0, 3)}<i />{code.slice(3)}</p>
          {!online && <p className="warn">{w.noNetwork}</p>}
          {!overNetwork && <p className="warn">{w.localOnly}</p>}
        </>
      )}
      <div className="keys">
        {document.fullscreenEnabled && <button ref={first} onClick={full}>{w.fullScreen}</button>}
        <button ref={document.fullscreenEnabled ? undefined : first}>{w.sound}</button>
        {onNewCode && <button onClick={onNewCode}>{w.newCode}</button>}
      </div>
    </main>
  );
}
