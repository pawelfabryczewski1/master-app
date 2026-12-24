import { useEffect, useMemo, useRef, useState } from 'react';
import { config } from '../config';
import { language } from '../i18n';
import { local } from '../storage';
import { audioStatus, sounds, unlockAudio } from '../cues/audio';
import { useWakeLock } from '../cues/useWakeLock';
import { cleanCode, isCode, leftMs, newCode } from '../tv/protocol';
import { tvScreenEn } from '../i18n/tvScreen.en';
import { SceneView } from '../tv/SceneView';
import { createReceiver, type TvState } from '../tv/link/receiver';
import { appRooms, overNetwork } from '../tv/link/transport';
import { Pairing } from './Pairing';

const KEY = 'tv-code';
const random = (n: number) => crypto.getRandomValues(new Uint32Array(n));
const soundOn = () => audioStatus().context === 'running';

/** The code stays the same on this TV, so the phone finds it again next time. */
function firstCode(): string {
  const given = cleanCode(new URLSearchParams(location.search).get('code') ?? '');
  const kept = local.get(KEY);
  const code = isCode(given) ? given : isCode(kept) ? kept : newCode(random);
  local.set(KEY, code);
  return code;
}

/** Add Polish here together with src/core/i18n/core.pl.ts. */
const words = { en: tvScreenEn, pl: tvScreenEn };

export function TvApp() {
  const w = useMemo(() => words[language()](config().name), []);
  const [code, setCode] = useState(firstCode);
  const [state, setState] = useState<TvState>({ status: 'waiting', online: false });
  const [audible, setAudible] = useState(false);
  /** Joining takes a moment: only a lasting problem is worth a warning. */
  const [offline, setOffline] = useState(false);
  const [, redraw] = useState(0);
  const link = useRef<ReturnType<typeof createReceiver>>(undefined);
  const id = useMemo(() => random(1)[0].toString(36), []);

  useEffect(() => {
    const r = createReceiver(appRooms, code, id, setState, soundOn);
    link.current = r;
    const leave = () => r.leave();
    const wake = () => { if (document.visibilityState === 'visible') r.wake(); };
    window.addEventListener('pagehide', leave);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      r.close();
    };
  }, [code, id]);

  // A key on the remote or a click: browsers allow sound and full screen only then.
  useEffect(() => {
    const press = () => {
      unlockAudio();
      setTimeout(() => { setAudible(soundOn()); link.current?.refresh(); }, 200);
    };
    window.addEventListener('keydown', press);
    window.addEventListener('click', press);
    return () => { window.removeEventListener('keydown', press); window.removeEventListener('click', press); };
  }, []);

  const { scene, status } = state;
  useEffect(() => {
    const id = setTimeout(() => setOffline(!state.online && overNetwork), state.online ? 0 : 6000);
    return () => clearTimeout(id);
  }, [state.online, code]);
  const running = scene?.mode === 'run';
  useWakeLock(status !== 'waiting');

  const now = link.current?.phoneNow();
  // Draws often enough for the seconds to change on time; what is drawn always comes from the phone's clock.
  useEffect(() => {
    if (!running) return;
    const iv = setInterval(() => redraw((n) => n + 1), 100);
    return () => clearInterval(iv);
  }, [running]);

  useBeeps(state, now);

  const fresh = () => {
    const c = newCode(random);
    local.set(KEY, c);
    setState({ status: 'waiting', online: false });
    setCode(c);
  };
  let body;
  if (status === 'outdated') body = <Pairing w={w} title={w.outdated} />;
  else if (!scene || status === 'waiting') body = <Pairing w={w} title={w.pairTitle} code={code} online={!offline} onNewCode={fresh} />;
  else if (scene.mode === 'idle') body = <Pairing w={w} title={w.connectedTitle} text={w.connectedBody} />;
  else body = <SceneView scene={scene} now={now} w={w} />;

  return (
    <div className="tv">
      {body}
      {status === 'lost' && running && <p className="notice" role="status">{w.lost}</p>}
      {status === 'on' && scene?.sound && !audible && <p className="notice quiet">{w.soundHint}</p>}
    </div>
  );
}

/** The beeps on the TV, from the same clock as the numbers it shows. */
function useBeeps({ scene, status }: TvState, now: number | undefined) {
  const last = useRef('');
  const before = useRef<string>(undefined);
  const cue = scene?.cue;
  const id = scene ? cue?.id ?? '' : undefined;
  useEffect(() => {
    const was = before.current;
    before.current = id;
    if (cue && scene?.sound && was !== undefined && was !== id) sounds[cue.sound]();
  }, [id, cue, scene]);

  const left = scene?.mode === 'run' && status === 'on' && !scene.paused && now !== undefined ? leftMs(scene.timer, now) : undefined;
  const sec = left ? Math.ceil(left / 1000) : 0;
  const endsAt = scene?.timer?.endsAt;
  useEffect(() => {
    const key = `${endsAt}:${sec}`;
    if (!scene || sec < 1 || sec > scene.beeps || last.current === key) return;
    last.current = key;
    sounds.countdown();
  }, [sec, endsAt, scene]);
}
