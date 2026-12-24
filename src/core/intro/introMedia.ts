import type { IntroVideo } from '../config';

type NetInfo = { saveData?: boolean; effectiveType?: string };

/** Only try the video on a decent connection, with motion allowed. Otherwise the animated graphic stays. */
export function shouldTryVideo(video: IntroVideo | undefined, nav: { connection?: NetInfo }, reducedMotion: boolean): boolean {
  if (!video || reducedMotion) return false;
  const c = nav.connection;
  if (c?.saveData) return false;
  return !(c?.effectiveType && /(^|-)2g$|^3g$/.test(c.effectiveType));
}
/** Files of the intro lie in public/; this is their full address. */
export const introFile = (path: string) => `${import.meta.env.BASE_URL}${path}`;
