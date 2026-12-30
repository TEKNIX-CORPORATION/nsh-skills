// From the look "harbor" of nsh-app; this copy is yours to change.
type Curve = [number, number, number, number];

/** What leaves its berth starts at once and comes to rest slowly. */
export const SAIL: Curve = [0.22, 0.8, 0.2, 1];
/** A flag that is hauled down and another one up: half of it each. */
export const HOIST = { half: 190, down: [0.5, 0, 0.9, 0.5] as Curve, up: [0.1, 0.6, 0.3, 1] as Curve };
/** The way is drawn, and the ship goes along it to where it is. */
export const VOYAGE = { draw: 900, sail: 1600 };
/** Another place: the ship on the scale beside the places goes there, and what is there rises a little and is there. */
export const MOOR = { come: 260, rise: 8, sail: 520 };
/** What is pointed at or pressed answers at once: `duration-120` in a class. */
export const TOUCH = 120;
/** Where nobody is: the ring is drawn, and the anchor falls into it. */
export const ANCHOR = { ring: 820, drop: 420, after: 460 };
