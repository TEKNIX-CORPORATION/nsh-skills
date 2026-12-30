// From the look "harbor" of nsh-app; this copy is yours to change.
import type { CanvasRenderingContext2D, ScrollRef } from "nsh";
import { Animated, Canvas, computed, createAnimatedValue, Easing, effect, Path2D, reduceMotion, Scroll, Shader, signal, Text, token, untracked, View } from "nsh";
import { SAIL, VOYAGE } from "./motion";

/** One place on the way, with what there is to say of it: when it was reached, or when it will be. */
export interface Stop {
  name: string;
  note?: string;
}

export interface SignatureProps {
  stops: readonly Stop[];
  /** Where the ship is, counted in stops: 1.5 is halfway between the second and the third. */
  at: number;
  /** All of it in one sentence, for people who cannot see it. */
  label: string;
  testID?: string;
}

type Point = readonly [number, number];
type Leg = [number, number, number, number];

const HEIGHT = 208;
const FRAME = 9;
/** No stop has less room than this for its name: a narrow window shows part of the way, with the ship in it, and whole names only. */
const ROOM = 132;
const HIGH = 84;
const LOW = 134;
const BEND = 14;
/** So wide is a name on the chart at most, and so far above or below its stop is the middle of it. */
const NAME = ROOM - 8;
const BESIDE = 39;
/** A chart is a picture: the names on it grow with the text of the system as far as there is room between the way and the frame. */
const LARGEST = 1.2;
/** The shader takes no more than this: two pieces of the way and one name for each stop. */
const LEGS = 48;

/**
 * How a chart is printed, for any piece of one: what is above 0.535 is land, the
 * strip below it falls dry with the tide, and under 0.5 the water gets deeper.
 */
export const CHART = /* wgsl */ `
fn hash(p: vec2i) -> f32 {
  var n = u32(p.x + 4096) * 374761393u + u32(p.y + 4096) * 668265263u;
  n = (n ^ (n >> 13u)) * 1274126177u;
  return f32((n ^ (n >> 16u)) & 65535u) / 65535.0;
}
fn noise(p: vec2f) -> f32 {
  let i = vec2i(floor(p));
  let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2i(1, 0)), u.x), mix(hash(i + vec2i(0, 1)), hash(i + vec2i(1, 1)), u.x), u.y);
}
fn hills(p: vec2f) -> f32 {
  var sum = 0.0;
  var part = 0.5;
  var q = p;
  for (var i = 0; i < 5; i++) {
    sum += part * noise(q);
    q = vec2f(q.x * 1.62 - q.y * 1.18, q.x * 1.18 + q.y * 1.62) + vec2f(17.3, 9.1);
    part *= 0.5;
  }
  return sum;
}
fn stroke(value: f32, at: f32, steep: f32, wide: f32) -> f32 {
  return 1.0 - smoothstep(wide * 0.5 - 0.5 / nsh.scale, wide * 0.5 + 0.5 / nsh.scale, abs(value - at) / steep);
}
fn printed(h: f32, slope: vec2f) -> vec3f {
  let steep = max(length(slope), 0.0006);
  let light = dot(slope, normalize(vec2f(-0.6, -0.8)));
  let depth = 0.5 - h;
  var water = mix(uniforms.shallow.rgb, uniforms.deep.rgb, smoothstep(0.0, 0.34, depth));
  for (var i = 1; i <= 4; i++) {
    let level = 0.075 * f32(i);
    water = mix(water, uniforms.line.rgb, stroke(depth, level, steep, 0.8) * (0.62 - 0.11 * f32(i)));
  }
  let dry = mix(uniforms.land.rgb, uniforms.high.rgb, smoothstep(0.56, 0.92, h)) + light * 5.5 * vec3f(1.0, 0.98, 0.9);
  let edge = 0.5 / nsh.scale;
  var c = mix(water, uniforms.tide.rgb + light * 2.0, smoothstep(-edge, edge, (h - 0.5) / steep));
  c = mix(c, dry, smoothstep(-edge, edge, (h - 0.535) / steep));
  c = mix(c, uniforms.shore.rgb, stroke(h, 0.535, steep, 1.1) * 0.9);
  return mix(c, uniforms.line.rgb, stroke(h, 0.5, steep, 0.7) * 0.5);
}`;
/** The colours of it, by the names in the theme. */
export const chartColors = () => ({ shallow: token("sea-shallow"), deep: token("sea-deep"), line: token("sea-line"), land: token("land"), high: token("land-high"), shore: token("shore"), tide: token("tide") });

/**
 * Land and water come from one height field, so the depth lines, the colour of
 * the water and the light on the land always belong together. The way has dug
 * its own channel, and each name a bay: wherever the stops lie, the ship never
 * runs aground, and no name is printed on a coast.
 */
const SEA = /* wgsl */ `
struct Uniforms { shallow: vec4f, deep: vec4f, line: vec4f, land: vec4f, high: vec4f, shore: vec4f, tide: vec4f, frame: vec4f, paper: vec4f, legs: array<vec4f, ${LEGS}>, count: f32, seed: f32 }
${CHART}
fn toWay(at: vec2f) -> f32 {
  var near = 1e6;
  for (var i = 0; i < i32(uniforms.count); i++) {
    let leg = uniforms.legs[i];
    let along = leg.zw - leg.xy;
    let t = clamp(dot(at - leg.xy, along) / max(dot(along, along), 0.001), 0.0, 1.0);
    near = min(near, distance(at, leg.xy + along * t));
  }
  return near;
}
fn height(at: vec2f) -> f32 {
  let p = at + vec2f(uniforms.seed * 971.0, 0.0);
  let y = at.y / nsh.size.y;
  let coast = 0.42 * (1.0 - smoothstep(0.0, 0.52, y + 0.10 * sin(p.x * 0.009))) + 0.16 * smoothstep(0.80, 1.0, y + 0.10 * sin(p.x * 0.0061 + 2.0));
  let own = hills(p * 0.0125) * 0.78 + coast - 0.02;
  return own - 0.50 * (1.0 - smoothstep(20.0, 80.0, toWay(at) + 18.0 * (noise(p * 0.03) - 0.5)));
}
fn sheet(at: vec2f) -> vec3f {
  let h = height(at);
  let e = 0.75;
  return printed(h, vec2f(height(at + vec2f(e, 0.0)) - h, height(at + vec2f(0.0, e)) - h) / e);
}
fn shade(uv: vec2f) -> vec4f {
  let at = uv * nsh.size;
  let gone = min(at, nsh.size - at);
  let rim = min(gone.x, gone.y);
  if (rim >= ${FRAME}.0) { return vec4f(sheet(at), 1.0); }
  let along = select(at.x, at.y, gone.x < gone.y);
  let across = select(nsh.size.x, nsh.size.y, gone.x < gone.y);
  let many = round(across / 34.0);
  let dark = step(0.5, fract(along / across * many * 0.5));
  let band = mix(uniforms.paper.rgb, uniforms.frame.rgb, dark);
  let framed = select(uniforms.paper.rgb, band, rim >= 2.5 && rim < 6.0);
  let lined = rim < 1.0 || (rim >= 2.5 && rim < 3.3) || (rim >= 5.2 && rim < 6.0) || rim >= 8.2;
  return vec4f(select(framed, uniforms.frame.rgb, lined), 1.0);
}`;

/** The way between the stops: along the coast, and then aslant to the next one. */
function wayOf(count: number, width: number, inset: number) {
  const gap = count > 1 ? (width - inset * 2) / (count - 1) : 0;
  const stops: Point[] = Array.from({ length: count }, (_, i) => [count > 1 ? inset + gap * i : width / 2, i % 2 === 0 ? LOW : HIGH]);
  const corners: Point[] = [stops[0]!];
  for (let i = 1; i < count; i++) {
    const [x, y] = stops[i]!;
    corners.push([x - Math.min(gap * 0.5, Math.abs(LOW - HIGH) * 1.25), corners.at(-1)![1]], [x, y]);
  }
  // Each bend is a few short pieces, and the ship turns with them.
  const points: Point[] = [corners[0]!];
  const marks = [0];
  for (let i = 1; i < corners.length; i++) {
    const at = corners[i]!;
    const before = corners[i - 1]!;
    const next = corners[i + 1];
    const towards = (to: Point): Point => {
      const far = Math.hypot(to[0] - at[0], to[1] - at[1]) || 1;
      const share = Math.min(BEND, far / 3) / far;
      return [at[0] + (to[0] - at[0]) * share, at[1] + (to[1] - at[1]) * share];
    };
    // A stop lies on its corner, and the ship turns while it passes: on the long pieces it looks straight ahead.
    if (!next || i % 2 === 0) {
      points.push(towards(before), at);
      marks.push(points.length - 1);
      if (next) points.push(towards(next));
      continue;
    }
    const [enter, leave] = [towards(before), towards(next)];
    for (const t of [0, 0.25, 0.5, 0.75, 1]) points.push([0, 1].map((n) => (1 - t) ** 2 * enter[n]! + 2 * t * (1 - t) * at[n]! + t * t * leave[n]!) as unknown as Point);
  }
  const far = [0];
  for (let i = 1; i < points.length; i++) far.push(far[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
  const length = far.at(-1)! || 1;
  const course = points.slice(1).map(([x, y], i) => Math.atan2(y - points[i]![1], x - points[i]![0]));
  return {
    stops: stops.map((_, i) => points[marks[i]!]!),
    water: [
      ...corners.slice(1).map(([x, y], i): Leg => [...corners[i]!, x, y]),
      ...stops.map(([x, y], i): Leg => [x - NAME / 2 + 24, y + (i % 2 === 0 ? BESIDE : -BESIDE), x + NAME / 2 - 24, y + (i % 2 === 0 ? BESIDE : -BESIDE)]),
    ],
    points,
    shares: far.map((at) => at / length),
    marks: marks.map((i) => far[i]! / length),
    headings: points.map((_, i) => {
      const [into, out] = [course[i - 1] ?? course[i] ?? 0, course[i] ?? course[i - 1] ?? 0];
      const isLong = (n: number) => (far[n + 1] ?? 0) - (far[n] ?? 0) > BEND * 1.5;
      return isLong(i - 1) ? into : isLong(i) ? out : (into + out) / 2;
    }),
    path: new Path2D(points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`).join("")),
    length,
  };
}

/** So wide is what is still rolled up of a chart while it is laid out. */
const ROLL = 18;

const HULL = new Path2D("M17 0C10 -6.6 0 -7.4 -13 -6.2Q-15 0 -13 6.2C0 7.4 10 6.6 17 0Z");
const DECK = new Path2D("M4 -3.2H-7V3.2H4Q6 0 4 -3.2Z");
/** The ship as it is seen from above, 34 points long, with its bow to the right. */
export function drawShip(cx: CanvasRenderingContext2D) {
  cx.shadowColor = token("chart-shadow");
  cx.shadowBlur = 5;
  cx.shadowOffsetY = 2;
  cx.fillStyle = token("track");
  cx.fill(HULL);
  cx.shadowColor = "transparent";
  cx.strokeStyle = token("chart-paper");
  cx.lineWidth = 2;
  cx.stroke(HULL);
  cx.fillStyle = token("chart-paper");
  cx.fill(DECK);
}

/** The way of a journey on a sea chart: what is behind the ship is drawn through, what lies ahead is dashed. */
export function Signature(props: SignatureProps) {
  const room = signal(0);
  /** How many stops are to be seen at once, and what each then has of the width. */
  const seen = computed(() => Math.max(1, Math.min(props.stops.length, Math.floor(room() / ROOM))));
  const cell = computed(() => room() / seen());
  const width = computed(() => cell() * Math.max(1, props.stops.length));
  const cut = computed(() => props.stops.length > seen());
  const way = computed(() => (room() > 0 && props.stops.length > 0 ? wayOf(props.stops.length, width(), cut() ? cell() / 2 : Math.min(78, cell() / 2)) : null));
  const sea = signal<ScrollRef | null>(null);
  const left = computed(() => cell() * Math.max(0, Math.min(props.stops.length - seen(), Math.round(props.at + 0.5 - seen() / 2) || 0)));
  const share = computed(() => {
    const marks = way()?.marks ?? [0];
    const at = Math.max(0, Math.min(marks.length - 1, Number.isFinite(props.at) ? props.at : 0));
    const i = Math.min(marks.length - 2, Math.floor(at));
    return i < 0 ? 0 : marks[i]! + (marks[i + 1]! - marks[i]!) * (at - i);
  });
  const drawn = createAnimatedValue(untracked(() => (reduceMotion() ? 1 : 0)));
  const sailed = createAnimatedValue(0);
  Animated.timing(drawn, { toValue: 1, duration: VOYAGE.draw, easing: Easing.bezier(...SAIL) }).start();
  effect(() => {
    if (!way()) return;
    if (reduceMotion()) sailed.set(share());
    else Animated.timing(sailed, { toValue: share(), duration: VOYAGE.sail, easing: Easing.bezier(...SAIL) }).start();
  });
  // The chart goes along when the ship leaves the part that is shown.
  effect(() => sea()?.scrollTo({ x: left(), animated: !untracked(reduceMotion) }));

  return (
    <View testID={props.testID} role="image" accessibilityLabel={props.label} onLayout={(e) => room.set(e.bounds.size.width)} class="w-full overflow-hidden rounded-xs" style={{ height: HEIGHT }}>
      <If when={way()}>
        {(line) => (
          <Scroll ref={(view) => sea.set(view)} horizontal scrollbar={false} bounces={false} scrollable={cut()} snapToInterval={cut() ? cell() : 0} contentOffset={untracked(() => ({ x: left(), y: 0 }))} class="flex-1">
            <View style={{ width: width(), height: HEIGHT }}>
              <Shader
                source={SEA}
                uniforms={{
                  ...chartColors(), frame: token("chart-frame"), paper: token("chart-paper"), legs: line().water.slice(0, LEGS), count: Math.min(LEGS, line().water.length), seed: 0.37,
                }}
                class="absolute inset-0"
              />
              <Canvas
                class="absolute inset-0"
                draw={(cx) => {
                  const { path, length, points, shares, headings, stops, marks } = line();
                  const place = (of: readonly number[]) => sailed.interpolate({ inputRange: [...shares], outputRange: [...of] });
                  cx.lineCap = "round";
                  cx.lineJoin = "round";
                  const drawnTo = drawn.interpolate({ inputRange: [0, 1], outputRange: [length, 0] });
                  cx.setLineDash([length, length]);
                  cx.lineDashOffset = drawnTo;
                  cx.strokeStyle = token("chart-paper");
                  cx.globalAlpha = 0.86;
                  cx.lineWidth = 12;
                  cx.stroke(path);
                  cx.globalAlpha = 1;
                  // Ahead: the track as charts print it.
                  cx.save();
                  cx.setLineDash([1, 9]);
                  cx.lineDashOffset = 0;
                  cx.globalAlpha = drawn;
                  cx.strokeStyle = token("track");
                  cx.lineWidth = 3.6;
                  cx.stroke(path);
                  cx.restore();
                  cx.setLineDash([length, length]);
                  cx.lineDashOffset = sailed.interpolate({ inputRange: [0, 1], outputRange: [length, 0] });
                  cx.strokeStyle = token("chart-ink");
                  cx.lineWidth = 5;
                  cx.stroke(path);
                  cx.setLineDash([]);
                  stops.forEach(([x, y], i) => {
                    cx.beginPath();
                    cx.arc(x, y, 9.5, 0, Math.PI * 2);
                    cx.fillStyle = token("chart-paper");
                    cx.fill();
                    cx.beginPath();
                    cx.arc(x, y, 7, 0, Math.PI * 2);
                    cx.lineWidth = 2.6;
                    cx.strokeStyle = token("chart-ink");
                    cx.stroke();
                    // It is filled in as the ship gets there, and not before.
                    const there = marks[i]!;
                    cx.globalAlpha = i === 0 ? 1 : sailed.interpolate({ inputRange: [there - 0.012, there], outputRange: [0, 1], extrapolate: "clamp" });
                    cx.beginPath();
                    cx.arc(x, y, 3.4, 0, Math.PI * 2);
                    cx.fillStyle = token("chart-ink");
                    cx.fill();
                    cx.globalAlpha = 1;
                  });
                  cx.translate(place(points.map(([x]) => x)), place(points.map(([, y]) => y)));
                  cx.rotate(place(headings));
                  drawShip(cx);
                }}
              />
              <Each of={[...props.stops]}>
                {(stop, i) => (
                  <View class="absolute h-12 items-center justify-center" style={{ pointerEvents: "none", width: NAME, left: (line().stops[i()]?.[0] ?? 0) - NAME / 2, top: (i() % 2 === 0 ? LOW + BESIDE : HIGH - BESIDE) - 24 }}>
                    <Text class="max-w-full shrink-0 truncate text-sm font-medium leading-6 text-foreground" maxFontSizeMultiplier={LARGEST}>{stop().name}</Text>
                    <If when={stop().note}><Text class="max-w-full shrink-0 truncate text-xs leading-5 text-muted-foreground" maxFontSizeMultiplier={LARGEST}>{stop().note}</Text></If>
                  </View>
                )}
              </Each>
            </View>
          </Scroll>
        )}
      </If>
      {/* The chart is laid out from the left, as fast as the way is drawn on it: what lies to the right of the roll is not there yet. */}
      <View class="absolute inset-0" style={{ pointerEvents: "none", transform: [{ translateX: drawn.interpolate({ inputRange: [0, 1], outputRange: [0, room() + ROLL * 2] }) }] }}>
        <View class="absolute inset-0 bg-background" />
        <View class="absolute inset-y-0 bg-linear-to-r from-transparent to-chart-shadow" style={{ left: -ROLL, width: ROLL }} />
        <View class="absolute inset-y-0 left-0 bg-linear-to-r from-input via-card to-input" style={{ width: ROLL }} />
      </View>
    </View>
  );
}
