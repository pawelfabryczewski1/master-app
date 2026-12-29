// What a sport and a technique are made of. Everything specific to one technique is in its pack
// (src/skills/packs); recording, analysis, training, tests and progress work from these descriptions.
import type { IconName } from '../core/ui/Icon';
import type { Motion } from './analysis/motion';
import type { Pose } from './ui/figure';

/** main: the side that kicks, hits or throws. other: the opposite one. */
export type Limb = 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle' | 'heel' | 'toe';
export type Joint = 'nose' | `${'main' | 'other'}.${Limb}`;
export type Range = readonly [number, number];
/** One range for everyone, or one per aim. */
export type Ranges = Range | Readonly<Record<string, Range>>;

/** Moments found so far, in seconds of real time. `hit` is always there. */
export type Moments = Readonly<Record<string, number>> & { readonly hit: number };

export interface MomentRule {
  id: string;
  label: string;
  /** Moments are found in the order of the list, so one can use those before it. */
  find: (m: Motion, at: Moments) => number | undefined;
}

export interface Measure {
  id: string;
  part: string;
  label: string;
  unit: '°' | '% of height' | 'm/s' | 'cm' | 's';
  value: (m: Motion, at: Moments) => number | undefined;
  /** Full points inside. */
  good: Ranges;
  /** Lowest points from here on. */
  limit: Ranges;
  weight?: number;
  /** What a video of someone else must tell to be measured: a side view, a still camera, a known slow motion, or all of it. From the unit when missing. */
  needs?: 'angle' | 'length' | 'time' | 'speed';
  /** Needs the ball, found or marked. */
  ball?: boolean;
  /** Too fast for normal video: measured only from this many pictures per second. */
  minFps?: number;
  /** What to say below, inside and above the good range. */
  low: string;
  ok: string;
  high: string;
}

/** Something only the person can tell. */
export interface Question { id: string; part: string; text: string; fix: string }

export interface Part { id: string; name: string; weight?: number; about: string }

export type Place = 'field' | 'wall' | 'home';
export interface Drill {
  id: string;
  /** A part, 'whole' for the full technique, or 'warmup'. */
  part: string;
  name: string;
  why: string;
  steps: string[];
  sets: number;
  /** Either a count per set or seconds per set. */
  reps?: number;
  seconds?: number;
  rest: number;
  gear: string;
  places: Place[];
  easier?: string;
  harder?: string;
  /** Piece of the pack's demo to show, in seconds around the hit. */
  demo?: Range;
}

export interface SkillTest {
  id: string;
  name: string;
  about: string;
  setup: string[];
  tries: number;
  /** choice: one button per outcome. number: a value with a unit. */
  kind: 'choice' | 'number';
  outcomes?: { label: string; points: number }[];
  unit?: string;
  step?: number;
  start?: number;
  max?: number;
}

export interface Aim { id: string; name: string; help: string }

export interface Technique {
  id: string;
  name: string;
  /** One line under the name. */
  about: string;
  /** Used in sentences: "the moment you kick the ball". */
  hit: string;
  sideQuestion: string;
  sideNames: { left: string; right: string };
  aims?: Aim[];
  film: { tips: string[]; before: number; after: number };
  ball?: {
    diameterCm: number;
    massKg: number;
    /** It lies still first, so its place can be marked. */
    lies: boolean;
    /** The app can look for it after the hit: it flies forward and away. */
    find?: boolean;
    /** Show how far it would fly. */
    carry: boolean;
  };
  parts: Part[];
  /** Without it there is no automatic judging, only the questions. */
  motion?: {
    /** Which way is forward: the travel of the hips, or the way the feet point. */
    forward: 'travel' | 'feet';
    /** The joint that does the hitting, for the exact moment. */
    hitJoint: Limb;
    /** speed: when it is fastest. height: when it is highest. whip: highest around its fastest moment, for arms that are already up before they swing. mark: exactly where the person marked it, for calm movements without a peak. */
    hitBy: 'speed' | 'height' | 'whip' | 'mark';
    /** The hitting limb must reach this speed in m/s, or it was not the technique. */
    minSpeed: number;
    /** A rough look whether this can be the technique at all. False: no score, and the person is told. */
    looksRight: (m: Motion, hit: number) => boolean;
    moments: MomentRule[];
    measures: Measure[];
  };
  /** Techniques without `motion`: moments people mark themselves, to line up two videos. */
  moments?: { id: string; label: string }[];
  questions: Question[];
  drills: Drill[];
  tests: SkillTest[];
  demo?: Pose[];
  sources?: { label: string; url: string }[];
}

export interface Sport { id: string; name: string; icon: IconName; techniques: Technique[]; own?: boolean }
