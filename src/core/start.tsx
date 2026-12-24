import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { startAccess } from './access/session';
import { installTapUnlock, playSplashCue, setCueAudioMode } from './cues/audio';
import { unlockSpeech } from './cues/speech';
import { onSettings, settings, startSettings } from './data/settings';
import { language } from './i18n';
import { getLaunchPrefs, launchHandle, trackActivity } from './launch/prefs';
import { modules } from './modules';
import { App } from './shell/App';
import { startUpdateChecks } from './shell/updates';
import { applyCachedTheme, applyTheme } from './theme/applyTheme';
import { themeFor } from './today/looks';

/** Starts the app. src/app/setup.ts has to run before. */
export async function startApp(): Promise<void> {
  document.documentElement.lang = language();
  applyCachedTheme();
  startUpdateChecks();
  trackActivity();

  const follow = (s = settings()) => {
    setCueAudioMode(s.cueAudioMode);
    applyTheme(themeFor(s).id);
  };
  await startSettings();
  follow();
  onSettings(follow);

  // Optional sound with the splash: off by default, and only with Beeps on.
  const launch = launchHandle();
  if (launch?.plan.splash === 'full' && !launch.done && getLaunchPrefs().splashSound && settings().sound) {
    setTimeout(playSplashCue, Math.max(0, 620 - (performance.now() - launch.t0)));
  }
  installTapUnlock(unlockSpeech);
  // Ask the browser to keep the data; installed iPhone home-screen apps are exempt from Safari's clean-up.
  navigator.storage?.persist?.().catch(() => undefined);
  for (const m of modules()) {
    try { await m.start?.(); } catch (e) { console.error(`Start: ${m.id}`, e); }
  }
  // Accounts and permissions, or this device only when the build has no accounts.
  void startAccess();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <App />
      </BrowserRouter>
    </StrictMode>,
  );
}
