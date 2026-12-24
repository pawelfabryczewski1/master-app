import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { leftMs, planNow, spentMs, type TvScene, type TvTone } from './protocol';

/** The few words of the big screen itself. The TV page has its own copy, because it loads nothing else. */
export interface SceneWords { paused: string; next: string; progress: string; remaining: (min: number) => string }

const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s);
};
/** Only files of this site: a message can't make the TV load anything else. */
const own = (url: string | undefined) => {
  try { return url && new URL(url, location.href).origin === location.origin ? url : undefined; } catch { return undefined; }
};
const TONES: Record<TvTone, string> = { accent: 'var(--color-accent)', info: 'var(--color-info)', notice: 'var(--color-notice)', done: 'var(--color-done)' };

/** The video, else the picture. A file that can't be played falls back by itself. */
function Demo({ scene, still }: { scene: TvScene; still: boolean }) {
  const [failed, setFailed] = useState<string[]>([]);
  const el = useRef<HTMLVideoElement>(null);
  const usable = (url: string | undefined) => { const u = own(url); return u && !failed.includes(u) ? u : undefined; };
  const fail = (u: string) => setFailed((f) => [...f, u]);
  const video = usable(scene.media?.video);
  const picture = usable(scene.media?.picture);
  useEffect(() => {
    if (!video || !el.current) return;
    if (still) el.current.pause();
    else void el.current.play()?.catch(() => undefined);
  }, [still, video]);
  if (video) return <div className="demo"><video ref={el} key={video} src={video} muted loop playsInline autoPlay={!still} onError={() => fail(video)} /></div>;
  if (picture) return <div className="demo"><img src={picture} alt="" onError={() => fail(picture)} /></div>;
  return null;
}

function Thumb({ src }: { src?: string }) {
  const [bad, setBad] = useState(false);
  const url = own(src);
  return url && !bad ? <img className="thumb" src={url} alt="" onError={() => setBad(true)} /> : null;
}

const Heading = ({ scene, steps }: { scene: TvScene; steps: number }) => (
  <>
    {scene.above && <p className="above">{scene.above}</p>}
    {scene.heading && <h1>{scene.heading}</h1>}
    {!!scene.facts?.length && <p className="facts">{scene.facts.join(' · ')}</p>}
    {scene.display.steps && !!scene.steps?.length && steps > 0 && <ol className="steps">{scene.steps.slice(0, steps).map((s, i) => <li key={i}>{s}</li>)}</ol>}
  </>
);

function List({ scene }: { scene: TvScene }) {
  if (!scene.list?.items.length) return null;
  return (
    <div className="then">
      {scene.list.title && <h2>{scene.list.title}</h2>}
      <ul>{scene.list.items.slice(0, 5).map((u, i) => <li key={i}><Thumb key={u.picture} src={u.picture} /><span><b>{u.name}</b>{u.detail && <small>{u.detail}</small>}</span></li>)}</ul>
    </div>
  );
}

function Bottom({ scene, now, w }: { scene: TvScene; now?: number; w: SceneWords }) {
  const next = scene.next && <span className="up">{w.next}: <b>{scene.next}</b></span>;
  if (!scene.display.progress || !(scene.plan || scene.progress)) return next ? <footer><div className="line">{next}</div></footer> : null;
  const p = planNow(scene, now ?? scene.timer?.startedAt ?? 0);
  return (
    <footer>
      <div className="line"><span>{scene.progress}</span>{next}<span>{scene.plan && w.remaining(Math.round(p.left / 60000))}</span></div>
      {scene.plan && <div className="bar" role="progressbar" aria-label={w.progress} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.done * 100)}><div style={{ width: `${p.done * 100}%` }} /></div>}
    </footer>
  );
}

/** One picture for a big screen. `now` is the phone's clock; before it is known no countdown is guessed. */
export function SceneView({ scene, now, w }: { scene: TvScene; now?: number; w: SceneWords }) {
  const { display, timer, paused, value } = scene;
  if (scene.mode === 'finished') {
    return (
      <main className="pair finished">
        {scene.title && <p className="brand">{scene.title}</p>}
        <h1>{scene.heading ?? scene.label}</h1>
        {!!scene.stats?.length && <dl>{scene.stats.slice(0, 4).map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>}
        {scene.text && <p className="lead">{scene.text}</p>}
      </main>
    );
  }
  const left = now === undefined ? undefined : leftMs(timer, now);
  const spent = display.timer && timer && timer.endsAt === undefined && now !== undefined ? spentMs(timer, now) : undefined;
  let big: ReactNode = null;
  if (value) big = <p className="big">{value.text}{value.unit && <small>{value.unit}</small>}</p>;
  else if (display.timer && timer?.endsAt !== undefined) big = <p className="big" role="timer">{left === undefined ? '–' : clock(left)}</p>;
  else if (spent !== undefined) big = <p className="big" role="timer">{clock(Math.max(1, spent))}</p>;
  const small = value && spent !== undefined ? <p className="spent">{clock(Math.max(1, spent))}</p> : null;
  const text = scene.text && <p className="tip">{scene.text}</p>;
  const media = !!(own(scene.media?.video) ?? own(scene.media?.picture));
  const still = !!paused;
  const number = scene.layout === 'number';
  return (
    <main className={`run ${number ? 'number' : 'picture'} ${media ? `demo-${display.demo}` : number ? '' : 'plain'}`} style={{ '--phase': TONES[scene.tone ?? 'accent'] } as CSSProperties}>
      <header><strong>{paused ? w.paused : scene.label}</strong><span>{scene.title}</span></header>
      {number ? (
        <section className="cols">
          <div className="count">{big}{small}{text}<List scene={scene} /></div>
          <div className="preview"><Demo scene={scene} still={still} /><Heading scene={scene} steps={media ? 2 : 5} /></div>
        </section>
      ) : (
        <section className="cols">
          {media && <Demo scene={scene} still={still} />}
          <div className="side"><Heading scene={scene} steps={media ? 3 : 5} />{big}{small}{text}<List scene={scene} /></div>
        </section>
      )}
      <Bottom scene={scene} now={now} w={w} />
    </main>
  );
}
