/**
 * What the toolchain prints of the probe, picture by picture and without the
 * lines that say nothing here: something new comes up with every step, each in
 * another one of the ways in which NSH moves things, and once in none.
 */
const texts = (from, above, all) => ["one", "two", "three"].flatMap((name, at) => [`Create { id: ${from + at}, kind: Text }`, `Insert { parent: ${above}, child: ${from + at}, before: None }`, `Text { id: ${from + at}, text: "${all} ${name}" }`]);
const box = (id) => [`Create { id: ${id}, kind: View }`, `Insert { parent: 2, child: ${id}, before: None }`];
const gone = (id) => [id + 1, id + 2, id + 3, id].map((one) => `Delete { id: ${one} }`);
const look = (id, opacity, { transition = "None", animation = "None" } = {}) => `ViewStyle { id: ${id}, style: ViewStyle { opacity: ${opacity}, overflow_hidden: false, transform: [], tint_color: None, transition: ${transition}, animation: ${animation}, shows_label: false } }`;
const FADES = { transition: "Some(Transition { properties: TransitionProps(143), duration: 40.0, delay: 0.0, easing: [0.4, 0.0, 0.2, 1.0], spring: None })" };
const BOUNCES = { animation: "Some(KeyframeAnimation { keyframes: Bounce, duration: 40.0, delay: 0.0, easing: [0.0, 0.0, 1.0, 1.0], iterations: Some(1), frame_rate: None })" };
const GLIDES = "LayoutAnimation(LayoutAnimation { create: None, update: Some(LayoutTransition { curve: EaseInEaseOut, property: Opacity, duration_ms: 300.0, delay_ms: 0.0 }), delete: None })";

export const PICTURES = [
  ["open(probe.tsx)", ["Animation(CreateValue { node: 2, value: 0.0 })", "Create { id: 2, kind: View }", "Insert { parent: 1, child: 2, before: None }", "Create { id: 3, kind: Text }", "Insert { parent: 2, child: 3, before: None }", 'Text { id: 3, text: "on" }', ...box(10), "AnimationBindings { id: 10, bindings: [(TranslateX, 2)] }", ...box(20), look(20, "0.0", FADES)]],
  ["press(id:on)", [...box(30), ...texts(31, 30, "moved"), "Animation(StartComposite { animation: 2, key: 2, spec: Run { node: 4, driver: Timing { to: 1.0, duration_ms: 450.0 } } })", "AnimationBindings { id: 30, bindings: [(Opacity, 4)] }"]],
  ["press(id:on)", [...gone(30), ...box(40), ...texts(41, 40, "still")]],
  ["press(id:on)", [...gone(40), "Animation(Start { node: 2, animation: 3, driver: Timing { to: 9.0, duration_ms: 40.0, easing: EaseInOut, delay_ms: 0.0, frame_rate: None } })", ...texts(51, 10, "slid")]],
  ["press(id:on)", [...[51, 52, 53].map((id) => `Delete { id: ${id} }`), look(20, "1.0", FADES), ...texts(61, 20, "faded")]],
  ["press(id:on)", [...[61, 62, 63].map((id) => `Delete { id: ${id} }`), look(20, "0.0", FADES), ...box(70), ...texts(71, 70, "grown"), "Frame { id: 70, x: 0, y: 17, w: 400, h: 9 }", GLIDES, "Frame { id: 70, x: 0, y: 17, w: 400, h: 90 }"]],
  ["press(id:on)", [...gone(70), ...box(80), ...texts(81, 80, "bounced"), look(80, "1.0", BOUNCES)]],
];
