import { useEffect } from 'react';
import { t } from '../i18n';
import { toast } from '../ui/toastStore';
import { useTv } from './airplay';
import { useTvLink } from './link/phone';

/** Mounted once in the app: says when a TV connects, and when it goes away by itself. */
export function TvNotices() {
  const video = useTv((s) => s.status);
  const screen = useTvLink((s) => s.status);
  useEffect(() => {
    if (video === 'on') toast(t.tv.connected);
    if (video === 'lost') toast(t.tv.lost);
  }, [video]);
  // Connecting to the TV screen is asked for and shown where it was asked.
  useEffect(() => { if (screen === 'lost') toast(t.tv.lost); }, [screen]);
  return null;
}
