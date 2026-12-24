import type { ReactNode } from 'react';
import { t } from '../i18n';

const accent = 'var(--color-accent)';
const onAccent = 'var(--color-on-accent)';
const tile = 'var(--color-surface-2)';
const ink = 'var(--color-muted)';
const line = 'var(--color-line)';

const Phone = ({ children }: { children: ReactNode }) => (
  <>
    <path d="M40 206V34a26 26 0 0 1 26-26h148a26 26 0 0 1 26 26v172" fill="var(--color-surface)" stroke={line} strokeWidth="5" />
    <rect x="115" y="17" width="50" height="14" rx="7" fill={line} />
    {children}
  </>
);

/** Number beside the phone, joined to what it points at. */
const Pin = ({ n, y }: { n: number; y: number }) => (
  <><circle cx="258" cy={y} r="11" fill={accent} /><text x="258" y={y + 4.5} fontSize="13" fontWeight="800" textAnchor="middle" fill={onAccent}>{n}</text></>
);

const Swipe = () => (
  <>
    <circle cx="222" cy="24" r="9" fill={accent} opacity=".3" /><circle cx="222" cy="24" r="4.5" fill={accent} />
    <path d="M222 34v60m-9-9 9 10 9-10" fill="none" stroke={accent} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
  </>
);

/** A plain play button stands for the app on the phone and on the TV. */
const App = ({ x, y, s }: { x: number; y: number; s: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><circle cx="30" cy="30" r="26" fill={accent} /><path d="M23 18.5v23L42 30z" fill={onAccent} /></g>
);

const Tiles = ({ lit }: { lit: boolean }) => (
  <>
    <g fill={tile}>
      <rect x="56" y="50" width="78" height="78" rx="18" /><rect x="142" y="50" width="58" height="78" rx="18" />
      <rect x="56" y="136" width="35" height="35" rx="12" /><rect x="99" y="136" width="35" height="35" rx="12" />
      <rect x="56" y="179" width="35" height="27" rx="12" /><rect x="99" y="179" width="35" height="27" rx="12" />
      <rect x="142" y="179" width="40" height="27" rx="12" /><rect x="190" y="179" width="34" height="27" rx="12" />
    </g>
    <g fill={line}><circle cx="77" cy="71" r="12" /><circle cx="113" cy="71" r="12" /><circle cx="77" cy="107" r="12" /><circle cx="113" cy="107" r="12" /></g>
    <path d="M153 78h36M153 90h24" stroke={ink} strokeWidth="4" strokeLinecap="round" /><path d="m166 104 10 6-10 6z" fill={ink} />
    <circle cx="73.5" cy="153.5" r="7" fill="none" stroke={ink} strokeWidth="3" /><path d="M110 153.5h13" stroke={ink} strokeWidth="3" strokeLinecap="round" />
    <rect x="142" y="136" width="82" height="35" rx="12" fill={lit ? accent : tile} />
    <g fill="none" stroke={lit ? onAccent : ink} strokeWidth="2.2" strokeLinejoin="round">
      <rect x="150" y="146" width="15" height="11" rx="2.5" /><rect x="156" y="151" width="15" height="11" rx="2.5" fill={lit ? accent : tile} />
    </g>
    <g fontSize="9.5" fontWeight="700" fill={lit ? onAccent : ink}><text x="177" y="151">{t.tv.screenMirroring[0]}</text><text x="177" y="163">{t.tv.screenMirroring[1]}</text></g>
  </>
);

/** What the iPhone shows at each step. Without a step: Control Center with both things to do marked. */
export function MirrorScene({ step }: { step?: number }) {
  return (
    <svg viewBox="0 0 280 206" className="mx-auto block max-h-[34dvh] w-full sideways:max-h-[52dvh]" role="img" aria-label={step === undefined ? t.tv.picture : t.tv.steps[step]}>
      {step === undefined && <Phone><Tiles lit /><Swipe /><Pin n={1} y={26} /><path d="M228 153.5h19" stroke={accent} strokeWidth="3" /><Pin n={3} y={153.5} /></Phone>}
      {step === 0 && <Phone><App x={96} y={76} s={1.45} /><Swipe /></Phone>}
      {step === 1 && <Phone><Tiles lit={false} /></Phone>}
      {step === 2 && <Phone><Tiles lit /><circle cx="205" cy="180" r="13" fill={accent} opacity=".35" /><circle cx="205" cy="180" r="6" fill={accent} /></Phone>}
      {step === 3 && (
        <Phone>
          <rect x="58" y="52" width="164" height="126" rx="20" fill={tile} />
          <text x="140" y="76" fontSize="13" fontWeight="700" textAnchor="middle" fill="var(--color-text)">{t.tv.screenMirroring.join(' ')}</text>
          <rect x="68" y="90" width="144" height="36" rx="11" fill={accent} />
          <g fill="none" strokeWidth="2.4" strokeLinecap="round"><path d="M79 101h20v12H79zM85 117.500h8" stroke={onAccent} /><path d="M79 145h20v12H79zM85 161.500h8" stroke={ink} /></g>
          <text x="109" y="112.500" fontSize="12.500" fontWeight="700" fill={onAccent}>{t.tv.yourTv}</text>
          <path d="M110 152h56" stroke={line} strokeWidth="8" strokeLinecap="round" />
        </Phone>
      )}
      {step === 4 && (
        <>
          <rect x="22" y="12" width="236" height="134" rx="10" fill="var(--color-surface)" stroke={line} strokeWidth="6" /><path d="M108 158h64" stroke={line} strokeWidth="7" strokeLinecap="round" />
          <App x={100} y={38} s={1.35} />
          <rect x="99" y="168" width="82" height="50" rx="9" fill="var(--color-surface)" stroke={accent} strokeWidth="4" /><App x={128} y={174} s={0.42} />
        </>
      )}
    </svg>
  );
}
