// From the nsh-app kit; this copy is yours to change.
import { reduceMotion } from "nsh";

/** Standard duration tokens in milliseconds. */
export const MOTION = {
  instant: 120,
  fast: 180,
  base: 240,
  slow: 360,
  slower: 500,
} as const;

export type MotionToken = keyof typeof MOTION;

/** Named cubic-bezier curves for entering, moving, leaving, and press settle. */
export const EASE: {
  readonly out: [number, number, number, number];
  readonly inOut: [number, number, number, number];
  readonly in: [number, number, number, number];
  readonly settle: [number, number, number, number];
} = {
  out: [0, 0, 0.2, 1],
  inOut: [0.4, 0, 0.2, 1],
  in: [0.4, 0, 1, 1],
  settle: [0.22, 1, 0.36, 1],
};

/** Standard travel distances in points. */
export const DISTANCE = {
  sm: 4,
  md: 8,
  lg: 16,
} as const;

/** How what has come up arrives: it rises a little and fades in. For `createMotion`, which sets it down at once for people who asked for less motion. */
export const ARRIVE = {
  keyframes: { opacity: [0, 1], translateY: [DISTANCE.md, 0] },
  duration: MOTION.base,
  easing: EASE.out,
};

/** Returns the duration in ms for `token`, or 0 when reduced motion is enabled. */
export function ms(token: MotionToken): number {
  if (reduceMotion()) {
    return 0;
  }
  return MOTION[token];
}

/** Whole class string for a pressable surface with reduced-motion fallback. */
export const PRESS =
  "transition duration-180 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100";
