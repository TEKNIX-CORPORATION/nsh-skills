import { Animated, Canvas, computed, createAnimatedValue, Easing, Path2D, reduceMotion, signal, Text, token, untracked, View } from "nsh";
import { SAIL, VOYAGE } from "./look/motion";
import { Caption, Label } from "./text";

export interface TideProps {
  days: readonly { name: string; done: number; late: number }[];
  /** All of it in one sentence, for people who cannot see it. */
  label: string;
  testID?: string;
}

const HEIGHT = 202;
/** Above the highest water there is room for its figure, also where text is large. */
const TOP = 58;
const BASE = 200;
const LEVELS = 4;

/** A smooth line through all points that never goes beyond them between two: water does not rise higher than the day it is measured on. */
function curveOf(points: readonly (readonly [number, number])[]): string {
  const slopes = points.map(([x, y], i) => {
    const before = points[i - 1];
    const after = points[i + 1];
    if (!before || !after) return 0;
    const [into, out] = [(y - before[1]) / (x - before[0]), (after[1] - y) / (after[0] - x)];
    return into * out <= 0 ? 0 : (2 * into * out) / (into + out);
  });
  return points
    .map(([x, y], i) => {
      const before = points[i - 1];
      if (!before) return `M${x.toFixed(1)} ${y.toFixed(1)}`;
      const third = (x - before[0]) / 3;
      return `C${(before[0] + third).toFixed(1)} ${(before[1] + slopes[i - 1]! * third).toFixed(1)} ${(x - third).toFixed(1)} ${(y - slopes[i]! * third).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join("");
}

/** A week as a tide table draws one: how much got through each day, and in the colour of the track what was late. */
export function Tide(props: TideProps) {
  const width = signal(0);
  const most = computed(() => Math.max(1, ...props.days.map(({ done }) => done)));
  const cell = computed(() => width() / Math.max(1, props.days.length));
  const high = (done: number) => BASE - (done / most()) * (BASE - TOP);
  const points = computed(() => props.days.map(({ done }, i) => [cell() * (i + 0.5), high(done)] as const));
  const shapes = computed(() => {
    const at = points();
    if (width() === 0 || at.length === 0) return null;
    const line = curveOf([[0, at[0]![1]], ...at, [width(), at.at(-1)![1]]]);
    return { line: new Path2D(line), water: new Path2D(`${line}L${width()} ${BASE}L0 ${BASE}Z`) };
  });
  const rise = createAnimatedValue(untracked(() => (reduceMotion() ? 1 : 0)));
  Animated.timing(rise, { toValue: 1, duration: VOYAGE.draw, easing: Easing.bezier(...SAIL) }).start();

  return (
    <View testID={props.testID} role="image" accessibilityLabel={props.label} class="w-full gap-2">
      <View onLayout={(e) => width.set(e.bounds.size.width)} class="w-full" style={{ height: HEIGHT }}>
        <If when={shapes()}>
          {(shape) => (
            <Canvas
              class="absolute inset-0"
              draw={(cx) => {
                const { line, water } = shape();
                cx.save();
                cx.translate(0, BASE);
                cx.scale(1, rise);
                cx.translate(0, -BASE);
                cx.fillStyle = token("sea-shallow");
                cx.fill(water);
                // The levels under water, as a chart prints its depths.
                cx.save();
                cx.clip(water);
                cx.strokeStyle = token("sea-line");
                cx.lineWidth = 1;
                for (let i = 1; i < LEVELS; i++) {
                  cx.globalAlpha = 0.6 - i * 0.12;
                  cx.save();
                  cx.translate(0, ((BASE - TOP) / LEVELS) * i);
                  cx.stroke(line);
                  cx.restore();
                }
                cx.restore();
                cx.globalAlpha = 1;
                cx.strokeStyle = token("chart-ink");
                cx.lineWidth = 2.4;
                cx.stroke(line);
                cx.restore();
                cx.strokeStyle = token("chart-frame");
                cx.lineWidth = 1.4;
                cx.beginPath();
                cx.moveTo(0, BASE);
                cx.lineTo(width(), BASE);
                cx.stroke();
              }}
            />
          )}
        </If>
        <Each of={[...props.days]} key={(day) => day.name}>
          {(day, i) => (
            <View class="absolute inset-y-0" style={{ left: cell() * i(), width: cell() }}>
              <View class="absolute inset-x-0 items-center" style={{ bottom: HEIGHT - high(day().done) + 8 }}><Label>{String(day().done)}</Label></View>
              <If when={day().late > 0}><View class="absolute inset-x-0 items-center" style={{ bottom: HEIGHT - BASE + 8 }}><Late count={day().late} /></View></If>
            </View>
          )}
        </Each>
      </View>
      <View class="w-full flex-row">
        <Each of={[...props.days]} key={(day) => day.name}>{(day) => <View class="min-w-0 flex-1 items-center"><Caption tone="muted">{day().name}</Caption></View>}</Each>
      </View>
    </View>
  );
}

/** So many were late: printed the way a chart prints a buoy, small and in the one bright colour. */
function Late(props: { count: number }) {
  return (
    <View class="min-h-5 min-w-5 items-center justify-center rounded-sm bg-destructive px-1">
      <Text class="text-xs font-medium text-background">{String(props.count)}</Text>
    </View>
  );
}
