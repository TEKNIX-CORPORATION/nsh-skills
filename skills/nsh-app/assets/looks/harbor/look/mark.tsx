// From the look "harbor" of nsh-app; this copy is yours to change.
import { Animated, createAnimatedValue, Easing, effect, reduceMotion, Shader, signal, token, untracked, View } from "nsh";
import { HOIST } from "./motion";

/** What can be said of anything that is under way. Each has a flag of its own, told apart by its shape as well as by its colour. */
export type State = "idle" | "running" | "good" | "attention" | "broken" | "done";

export interface MarkProps {
  state: State;
  /** The state in the words of the app, for people who cannot see the flag. */
  label: string;
  testID?: string;
}

const KIND: Record<State, number> = { idle: 0, running: 1, good: 2, attention: 3, broken: 4, done: 5 };

/** A piece of cloth on its line: it is held at the left and hangs in folds to the right, and light falls on them. */
const CLOTH = /* wgsl */ `
struct Uniforms { kind: f32, white: vec4f, yellow: vec4f, blue: vec4f, red: vec4f, edge: vec4f }

fn pattern(p: vec2f) -> vec3f {
  let aa = 0.55 / nsh.scale;
  let w = uniforms.white.rgb; let y = uniforms.yellow.rgb; let b = uniforms.blue.rgb; let r = uniforms.red.rgb;
  let c = p - vec2f(17.0, 12.5);
  switch i32(uniforms.kind) {
    case 0: { return mix(b, y, smoothstep(-aa, aa, length(c) - 6.2)); }
    case 1: { return mix(y, b, smoothstep(-aa, aa, c.x)); }
    case 2: { return mix(b, w, smoothstep(-aa, aa, 4.3 - abs(c.y))); }
    case 3: { return mix(r, w, smoothstep(-aa, aa, min(abs(c.x), abs(c.y)) * sign(c.x * c.y))); }
    case 4: {
      let one = abs(c.x * 0.5928 - c.y * 0.8053);
      let other = abs(c.x * 0.5928 + c.y * 0.8053);
      return mix(r, w, smoothstep(-aa, aa, min(one, other) - 2.7));
    }
    default: { return mix(w, b, smoothstep(-aa, aa, max(abs(c.x) - 7.0, abs(c.y) - 5.0))); }
  }
}
fn shade(uv: vec2f) -> vec4f {
  let at = uv * nsh.size;
  let free = clamp((at.x - 1.0) / 34.0, 0.0, 1.0);
  let fold = at.x * 0.21 - 0.2;
  let p = vec2f(at.x - 1.0, at.y - 2.0 - sin(fold) * 1.5 * free);
  let inside = max(abs(p.x - 17.0) - 17.0, abs(p.y - 12.5) - 12.5);
  let cover = 1.0 - smoothstep(-0.5 / nsh.scale, 0.5 / nsh.scale, inside);
  let light = cos(fold) * 0.10 * free + 0.02;
  let cloth = pattern(p) * (1.0 + light) + max(light, 0.0) * 0.12;
  let hem = 1.0 - smoothstep(0.7, 0.7 + 0.6 / nsh.scale, -inside);
  return vec4f(mix(cloth, uniforms.edge.rgb, hem * uniforms.edge.a), cover);
}`;

/** The state as a signal flag. When it changes, one is hauled down and the other goes up. */
export function Mark(props: MarkProps) {
  const shown = signal(untracked(() => props.state));
  const turn = createAnimatedValue(0);
  effect(() => {
    const next = props.state;
    if (next === untracked(shown)) return;
    if (reduceMotion()) return void shown.set(next);
    Animated.timing(turn, { toValue: 1, duration: HOIST.half, easing: Easing.bezier(...HOIST.down) }).start(({ finished }) => {
      if (!finished) return;
      shown.set(untracked(() => props.state));
      turn.set(-1);
      Animated.timing(turn, { toValue: 0, duration: HOIST.half, easing: Easing.bezier(...HOIST.up) }).start();
    });
  });
  return (
    <View testID={props.testID} role="image" accessibilityLabel={props.label} class="shrink-0" style={{ width: 36, height: 29, transform: [{ perspective: 220 }, { rotateX: turn.interpolate({ inputRange: [-1, 0, 1], outputRange: ["-90deg", "0deg", "90deg"] }) }] }}>
      <Shader source={CLOTH} uniforms={{ kind: KIND[shown()], white: token("flag-white"), yellow: token("flag-yellow"), blue: token("flag-blue"), red: token("flag-red"), edge: token("flag-edge") }} class="absolute inset-0" />
    </View>
  );
}
