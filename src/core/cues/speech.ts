/** Voice announcements via the Web Speech API (works offline on iPhone with built-in voices). */
import { locale } from '../i18n';

let voice: SpeechSynthesisVoice | null = null;
let unlocked = false;

function pickVoice() {
  if (voice || !('speechSynthesis' in window)) return;
  const voices = speechSynthesis.getVoices();
  const lang = locale().slice(0, 2);
  voice = voices.find((v) => v.lang === locale() && v.localService) ?? voices.find((v) => v.lang.startsWith(lang) && v.localService) ?? voices.find((v) => v.lang.startsWith(lang)) ?? null;
}
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  speechSynthesis.addEventListener?.('voiceschanged', () => { voice = null; pickVoice(); });
}

function say(text: string) {
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? locale();
  u.rate = 1.05;
  u.volume = 1;
  speechSynthesis.speak(u);
}

export function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  pickVoice();
  // iPhone Safari drops an utterance queued in the same tick as cancel(), and can get stuck paused.
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    speechSynthesis.cancel();
    setTimeout(() => { speechSynthesis.resume(); say(text); }, 80);
  } else {
    speechSynthesis.resume();
    say(text);
  }
}

export function voiceStatus() {
  if (!('speechSynthesis' in window)) return { voices: 0, voice: 'unsupported' };
  return { voices: speechSynthesis.getVoices().length, voice: voice?.name ?? 'default' };
}

/** Must run inside a tap on iPhone so later announcements are allowed. Safe to call on every tap. */
export function unlockSpeech() {
  if (!('speechSynthesis' in window) || unlocked) return;
  unlocked = true;
  pickVoice();
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  speechSynthesis.speak(u);
}
