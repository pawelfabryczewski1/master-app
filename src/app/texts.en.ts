// English words that belong to MasterApp. For Polish: copy to texts.pl.ts, translate, and add it in config.ts.
import type { AppTexts } from '../core/config.ts';

export const textsEn: AppTexts = {
  tagline: 'Master your sport, one skill at a time.',
  highlights: [
    { icon: 'video', title: 'Film yourself', text: 'The app follows your body and shows what to work on.' },
    { icon: 'target', title: 'Train your weakest part', text: 'Sessions with drills chosen for you.' },
    { icon: 'progress', title: 'Test and see it improve', text: 'Scores, tests and clips side by side.' },
  ],
  start: 'Get started',
  todayEmpty: { title: 'You\'re all set', text: 'Your skills will appear here as soon as they are added. Until then, choose your colours in Settings.' },
  terms: 'MasterApp helps you practise skills. Its scores are estimates and no medical or coaching advice. Use it at your own risk and stop if you feel pain, dizziness or chest pain. Your account is personal: do not share your password. Administrators can suspend accounts that are misused.',
  privacy: 'What the server keeps about you: your name, email, picture (if you add one), role, account status, sign-in and activity times, and your preferences. Everything else you do in the app, your videos included, stays on your device. Administrators with the right permission can see your profile. In Account, Privacy you can download everything the server keeps and ask for your account to be deleted.',
};
