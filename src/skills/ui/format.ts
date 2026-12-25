import { w } from '../texts';
/** A measured value with its unit. `whose`: words for a part of the body height. */
export const format = (v: number, unit: string, whose = w.height) => (unit === 'm/s' ? `${Math.round(v * 3.6)} km/h` : unit === 's' ? `${v.toFixed(2)} s` : unit === '°' ? `${Math.round(v)}°` : unit === '% of height' ? `${Math.round(v)} % ${whose}` : `${Math.round(v)} ${unit}`);
