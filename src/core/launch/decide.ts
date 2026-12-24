/**
 * What to show when the app starts. Pure function, shared by the inline boot script in
 * index.html (it is serialised with toString(), so it must not use imports or outer variables).
 */
export interface LaunchState {
  /** Intro version the user has already seen; 0 = never. */
  introSeen: number;
  /** Last time the app was in the foreground (ms); 0 = never. */
  lastActive: number;
  /** Settings, Start of the app, "Show intro on every start": every launch, not only the first. */
  showIntro: boolean;
  /** Settings, Start of the app, "Play splash animation". */
  playSplash: boolean;
}

export interface LaunchPlan {
  /** 'full' = logo animation, 'fade' = reduced motion, 'none' = straight in. */
  splash: 'full' | 'fade' | 'none';
  intro: boolean;
}

export function decideLaunch(s: LaunchState, now: number, introVersion: number, reducedMotion: boolean): LaunchPlan {
  // Opened again within 10 minutes (e.g. after a quick app switch that reloaded the page).
  const RECENT_MS = 10 * 60 * 1000;
  const intro = introVersion > 0 && (s.introSeen < introVersion || s.showIntro);
  const recent = s.lastActive > 0 && now - s.lastActive >= 0 && now - s.lastActive < RECENT_MS;
  let splash: LaunchPlan['splash'] = 'none';
  if (s.playSplash && (intro || !recent)) splash = reducedMotion ? 'fade' : 'full';
  return { splash, intro };
}
