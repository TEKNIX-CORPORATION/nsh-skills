// From the look "harbor" of nsh-app; this copy is yours to change.
import { Animated, Canvas, createAnimatedValue, Easing, Path2D, reduceMotion, Shader, token, untracked, View } from "nsh";
import { ANCHOR, SAIL } from "./motion";
import { CHART, chartColors } from "./signature";

const SIZE = 192;

/** A quiet bay, seen as through a porthole with the scale of the chart around it: land on all sides but for the way out. */
const BAY = /* wgsl */ `
struct Uniforms { shallow: vec4f, deep: vec4f, line: vec4f, land: vec4f, high: vec4f, shore: vec4f, tide: vec4f, frame: vec4f, paper: vec4f }
${CHART}
fn height(at: vec2f) -> f32 {
  let p = at - nsh.size * 0.5;
  let out = 1.0 - smoothstep(14.0, 50.0, abs(p.y - 0.62 * p.x - 4.0) + max(0.0, -p.x) * 1.1);
  return 0.10 + hills(at * 0.0135 + vec2f(41.0, 7.0)) * 0.46 + 0.56 * smoothstep(0.42, 1.0, length(p) / (nsh.size.x * 0.5)) * (1.0 - 0.9 * out);
}
fn shade(uv: vec2f) -> vec4f {
  let at = uv * nsh.size;
  let p = at - nsh.size * 0.5;
  let soft = 0.5 / nsh.scale;
  let rim = nsh.size.x * 0.5 - 0.5 - length(p);
  let h = height(at);
  let e = 0.75;
  let sheet = printed(h, vec2f(height(at + vec2f(e, 0.0)) - h, height(at + vec2f(0.0, e)) - h) / e);
  // Three lines and a band of light and dark pieces, as around the chart of the way.
  let turn = fract(atan2(p.y, p.x) / 6.2831853 + 1.0) * 12.0;
  let bend = length(p) * 6.2831853 / 24.0;
  let dark = smoothstep(-soft, soft, (abs(fract(turn) - 0.5) - 0.25) * 2.0 * bend);
  let line = min(min(abs(rim - 0.5), abs(rim - 2.9)), min(abs(rim - 5.6), abs(rim - 8.6))) - 0.45;
  var c = mix(uniforms.paper.rgb, uniforms.frame.rgb, dark * smoothstep(2.9 - soft, 2.9 + soft, rim) * (1.0 - smoothstep(5.6 - soft, 5.6 + soft, rim)));
  c = mix(uniforms.frame.rgb, c, smoothstep(-soft, soft, line));
  c = mix(c, sheet, smoothstep(9.0 - soft, 9.0 + soft, rim));
  return vec4f(c, smoothstep(-soft, soft, rim));
}`;

const HOOK = new Path2D("M0 -11V15M-8 -4H8M-14 5Q-13 15 0 16Q13 15 14 5M-14 5L-17.5 9M-14 5L-9.5 8M14 5L17.5 9M14 5L9.5 8");

/** An anchorage with nobody in it, as charts print one: a ring of dashes, and the anchor in its middle. */
export function EmptyArt() {
  const still = untracked(reduceMotion);
  const ring = createAnimatedValue(still ? 1 : 0);
  const anchor = createAnimatedValue(still ? 1 : 0);
  if (!still) {
    Animated.timing(ring, { toValue: 1, duration: ANCHOR.ring, easing: Easing.bezier(...SAIL) }).start();
    Animated.timing(anchor, { toValue: 1, duration: ANCHOR.drop, delay: ANCHOR.after, easing: Easing.bezier(...SAIL) }).start();
  }
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: SIZE, height: SIZE }}>
      <Shader source={BAY} uniforms={{ ...chartColors(), frame: token("chart-frame"), paper: token("chart-paper") }} class="absolute inset-0" />
      <Canvas
        class="absolute inset-0"
        draw={(cx) => {
          cx.translate(SIZE / 2, SIZE / 2);
          cx.lineCap = "round";
          cx.lineJoin = "round";
          cx.strokeStyle = token("track");
          cx.lineWidth = 2;
          cx.setLineDash([7, 6.6]);
          cx.beginPath();
          cx.arc(0, 0, 39, -Math.PI / 2, ring.interpolate({ inputRange: [0, 1], outputRange: [-Math.PI / 2, Math.PI * 1.5] }));
          cx.stroke();
          cx.setLineDash([]);
          cx.globalAlpha = anchor;
          cx.translate(0, anchor.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }));
          cx.lineWidth = 2.6;
          cx.beginPath();
          cx.arc(0, -14.5, 3.4, 0, Math.PI * 2);
          cx.stroke();
          cx.stroke(HOOK);
        }}
      />
    </View>
  );
}
