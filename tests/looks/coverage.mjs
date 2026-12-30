/** Whether each screen of an app, in everything it can be, was there to be seen at each size it was measured at. */

const within = (one, other) => {
  const [x, y] = [Math.max(one.x, other.x), Math.max(one.y, other.y)];
  return { x, y, width: Math.min(one.x + one.width, other.x + other.width) - x, height: Math.min(one.y + one.height, other.y + other.height) - y };
};

/** These lie on top of everything and stand for themselves, as they do for `fit`. */
const APART = new Set(["modal", "overlay", "popover", "portal"]);

/** The names of what can be seen of a picture. It does not say what cuts off what lies in it, so something counts only where a part of it lies in everything around it, and in the window. */
export function inView(tree, { width, height }) {
  const found = new Set();
  const whole = { x: 0, y: 0, width, height };
  const look = (node, around) => {
    if (node.hidden) return;
    if (APART.has(node.type)) return void node.children.forEach((child) => look(child, whole));
    // A dialog lies in a view without any height, so what has no room is not seen but still looked into.
    const left = around && within(node, around);
    const room = left && left.width > 0 && left.height > 0 ? left : null;
    if (room && node.id !== null) found.add(node.id);
    for (const child of node.children) look(child, room);
  };
  for (const node of tree) look(node, whole);
  return found;
}

/**
 * What is missing, as `file › name at size`. `wanted` has the names by test
 * file, and only what that file has shown at that very size counts: not what
 * a test has made of its window, nor what another file came by.
 */
export function missing({ screens, sizes, tests }, wanted) {
  const seen = new Set(screens.filter(({ at = null }) => at === null).flatMap(({ size, test, tree }) => [...inView(tree, sizes[size])].map((name) => `${tests[test].name} › ${name} at ${sizes[size].name}`)));
  return Object.entries(wanted).flatMap(([file, names]) => names.flatMap((name) => sizes.map((size) => `${file} › ${name} at ${size.name}`))).filter((one) => !seen.has(one));
}
