import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { allows } from '../access/permissions';
import { usePermissions } from '../access/session';
import { config } from '../config';
import { audioStatus, setCueAudioMode, sounds, unlockAudio } from '../cues/audio';
import { speak, unlockSpeech, voiceStatus } from '../cues/speech';
import { canVibrate } from '../cues/vibration';
import { updateSettings, useSettings } from '../data/settings';
import { LANGUAGE_NAMES, language, languages, setLanguage, t } from '../i18n';
import { replayIntro } from '../intro/introState';
import { setLaunchPrefs, useLaunchPrefs, type LaunchPrefs } from '../launch/prefs';
import { modules, type SettingsSection } from '../modules';
import { pickedTheme } from '../theme/themes';
import { looks, useTodayLook } from '../today/looks';
import { Collapsible } from '../ui/Collapsible';
import { Choice, Switch } from '../ui/controls';
import { Loading } from '../ui/Loading';
import { AccountSection } from './AccountSection';
import { BackupSection, useBackupSummary } from './BackupSection';
import { ThemePicker } from './ThemePicker';

const TvSection = lazy(() => import('../tv/TvSection').then((m) => ({ default: m.TvSection })));

const Body = ({ children }: { children: ReactNode }) => <div className="space-y-4 px-4">{children}</div>;

function TodaySection() {
  const current = useTodayLook();
  return (
    <Body>
      <p className="text-sm text-muted">{t.settings.todayHelp}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {looks().map((l) => (
          <button key={l.id} aria-pressed={l.id === current.id} onClick={() => void updateSettings({ todayLook: l.id })}
            className={`min-h-16 rounded-2xl border-2 bg-surface px-4 py-3 text-left ${l.id === current.id ? 'border-accent' : 'border-line'}`}>
            <span className="block font-semibold">{l.id === current.id && '✓ '}{l.name}</span>
            <span className="block text-sm text-muted">{l.help}</span>
          </button>
        ))}
      </div>
    </Body>
  );
}

function StartSection() {
  const p = useLaunchPrefs();
  const { features } = config();
  const set = (key: keyof LaunchPrefs) => (on: boolean) => setLaunchPrefs({ [key]: on });
  return (
    <Body>
      {features.intro && <Switch label={t.settings.showIntro} help={t.settings.showIntroHelp} on={p.showIntro} onChange={set('showIntro')} />}
      {features.splash && <Switch label={t.settings.playSplash} help={t.settings.playSplashHelp} on={p.playSplash} onChange={set('playSplash')} />}
      {features.splash && <Switch label={t.settings.splashSound} help={t.settings.splashSoundHelp} on={p.splashSound} disabled={!p.playSplash} onChange={set('splashSound')} />}
      {features.intro && <button onClick={replayIntro} className="min-h-12 w-full rounded-xl bg-surface-2 font-semibold">{t.settings.replay}</button>}
    </Body>
  );
}
function useStartSummary() {
  const p = useLaunchPrefs();
  const s = t.settings.startSummary;
  return p.playSplash && config().features.splash ? (p.showIntro ? s.both : s.splash) : p.showIntro ? s.intro : s.none;
}

function CueSection() {
  const s = useSettings();
  const [diagnosis, setDiagnosis] = useState('');
  const test = () => {
    setCueAudioMode(s.cueAudioMode); unlockAudio(); unlockSpeech(); sounds.go();
    setTimeout(() => speak(t.settings.testPhrase), 600);
    setTimeout(() => { const a = audioStatus(), v = voiceStatus(); setDiagnosis(t.settings.diagnosis(a.context, a.path, a.session, v.voices, v.voice)); }, 1200);
  };
  return (
    <Body>
      <Switch label={t.settings.sound} on={s.sound} onChange={(sound) => void updateSettings({ sound })} />
      <Switch label={t.settings.voice} on={s.voice} onChange={(voice) => void updateSettings({ voice })} />
      <Switch label={`${t.settings.vibration}${canVibrate() ? '' : ` (${t.settings.vibrationIphone})`}`} on={s.vibration} onChange={(vibration) => void updateSettings({ vibration })} />
      <Choice label={t.settings.countdownBeeps} value={String(s.countdownBeeps)} options={[['0', t.ui.off], ['3', t.settings.seconds(3)], ['5', t.settings.seconds(5)]]}
        onChange={(n) => void updateSettings({ countdownBeeps: Number(n) as 0 | 3 | 5 })} />
      <div>
        <Choice label={t.settings.cueMode} value={s.cueAudioMode} options={[['mix', t.settings.cueModeMix], ['loud', t.settings.cueModeLoud]]}
          onChange={(cueAudioMode) => { void updateSettings({ cueAudioMode }); setCueAudioMode(cueAudioMode); unlockAudio(); }} />
        <p className="mt-2 text-sm text-muted">{s.cueAudioMode === 'mix' ? t.settings.cueModeMixHelp : t.settings.cueModeLoudHelp}</p>
      </div>
      <button onClick={test} className="min-h-12 w-full rounded-xl bg-surface-2 font-semibold">{t.settings.testCues}</button>
      {diagnosis && <p role="status" className="text-center text-xs text-muted">{diagnosis}</p>}
    </Body>
  );
}

function LanguageSection() {
  const all = languages();
  return (
    <Body>
      <div className="grid gap-2">
        {all.map((l) => (
          <button key={l} aria-pressed={l === language()} lang={l} onClick={() => setLanguage(l)}
            className={`min-h-12 rounded-xl border-2 bg-surface px-4 text-left font-semibold ${l === language() ? 'border-accent' : 'border-line'}`}>{l === language() && '✓ '}{LANGUAGE_NAMES[l]}</button>
        ))}
      </div>
      <p className="text-sm text-muted">{all.length > 1 ? t.settings.languageHelp : t.settings.languageOnly}</p>
    </Body>
  );
}

function AboutSection() {
  const [kept, setKept] = useState<boolean>();
  useEffect(() => { navigator.storage?.persisted?.().then(setKept).catch(() => undefined); }, []);
  return (
    <Body>
      <p className="font-semibold">{config().name}</p>
      <p>{t.settings.version(__APP_VERSION__)}</p>
      <p className="text-sm text-muted">{kept ? t.settings.storagePersisted : t.settings.storageNotPersisted}</p>
      {!kept && <p className="text-sm text-muted">{t.settings.install}</p>}
    </Body>
  );
}

function ModuleSection({ section }: { section: SettingsSection }) {
  const summary = section.useSummary?.();
  return <Collapsible id={section.id} title={section.title} summary={summary}><section.Component /></Collapsible>;
}

export function SettingsPage() {
  const s = useSettings();
  const perms = usePermissions();
  const look = useTodayLook();
  const start = useStartSummary();
  const backup = useBackupSummary();
  const { features } = config();
  const own = modules().flatMap((m) => m.settings ?? []).filter((x) => allows(x.need, (p) => perms.has(p)));
  const cues = [s.sound && t.settings.sound, s.voice && t.settings.voice].filter(Boolean).join(' · ') || t.ui.off;
  return (
    <div className="h-full overflow-y-auto pb-8">
      <header className="pt-safe px-4 pb-3"><h1 className="text-2xl font-bold">{t.settings.title}</h1></header>
      <AccountSection />
      {own.map((x) => <ModuleSection key={x.id} section={x} />)}
      <Collapsible id="today" title={t.settings.today} summary={look.name}><TodaySection /></Collapsible>
      <Collapsible id="appearance" title={t.appearance.title} summary={pickedTheme(s)?.name ?? t.appearance.match}><ThemePicker /></Collapsible>
      {(features.splash || features.intro) && <Collapsible id="start" title={t.settings.start} summary={start}><StartSection /></Collapsible>}
      <Collapsible id="cues" title={t.settings.cues} summary={cues}><CueSection /></Collapsible>
      {features.tv && <Collapsible id="tv" title={t.settings.tv} summary={t.tv.summary}><Suspense fallback={<Loading />}><TvSection /></Suspense></Collapsible>}
      <Collapsible id="language" title={t.settings.language} summary={LANGUAGE_NAMES[language()]}><LanguageSection /></Collapsible>
      {features.backup && <Collapsible id="backup" title={t.backup.title} summary={backup}><BackupSection /></Collapsible>}
      <Collapsible id="about" title={t.settings.about} summary={t.settings.version(__APP_VERSION__)}><AboutSection /></Collapsible>
    </div>
  );
}
