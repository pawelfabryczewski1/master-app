/** Vibration works on Android. iPhone Safari has no Vibration API, so this does nothing there. */
export const canVibrate = () => typeof navigator !== 'undefined' && 'vibrate' in navigator;
export function vibrate(pattern: number | number[]) {
  if (canVibrate()) navigator.vibrate(pattern);
}
