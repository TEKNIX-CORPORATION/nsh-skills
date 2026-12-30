// From the look "harbor" of nsh-app; this copy is yours to change.
import type { JSX } from "nsh";
import { Animated, Canvas, computed, createAnimatedValue, Easing, effect, Path2D, reduceMotion, Shader, signal, Text, token, untracked, View } from "nsh";
import { Label } from "../text";
import { MOOR, SAIL, TOUCH } from "./motion";
import { drawShip } from "./signature";

export interface Place {
  id: string;
  label: string;
  /** Its sign: the outline of it on a square of 24, as the `d` of an icon says it. It is filled in where people are. */
  icon: string;
}

export interface ShellProps {
  /** The name of the app, which stands above the places where there is room. */
  name: string;
  places: readonly Place[];
  at: string;
  onGo: (id: string) => void;
  title: string;
  /** Where a screen lies below another one: the way up. */
  back?: { label: string; onPress: () => void };
  /** The one thing people come here to do. */
  action?: JSX.Element;
  children?: JSX.Element;
  testID?: string;
}

/** The scale at the edge of a sea chart, on its side. */
const SCALE = /* wgsl */ `
struct Uniforms { ink: vec4f, paper: vec4f }
fn shade(uv: vec2f) -> vec4f {
  let at = uv * nsh.size;
  let many = max(1.0, round(nsh.size.y / 34.0));
  let dark = step(0.5, fract(uv.y * many * 0.5));
  let lined = at.x < 0.8 || at.x >= nsh.size.x - 0.8;
  return vec4f(select(mix(uniforms.paper.rgb, uniforms.ink.rgb, dark), uniforms.ink.rgb, lined), 1.0);
}`;

const ARROW = new Path2D("M19 11H4M10 4.500L3.500 11L10 17.500");
/** The places below a narrow window have to stay side by side, so their names grow only so far with the text, and are no wider where people are. */
const LARGEST = 1.15;

/** The ship on the scale is this much of the one on the chart, in a box that it can turn in. */
const SMALL = 0.64;
const BOX = 24;
/** What lies behind the sign of the place that is open, in a narrow window. */
const PILL = 56;
const SIGN = 22;

/** The sign of a place: a line while it is one of several, and filled in where people are. */
function Sign(props: { icon: string; here: boolean }) {
  const path = computed(() => new Path2D(props.icon));
  return (
    <Canvas
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: SIGN, height: SIGN }}
      draw={(cx) => {
        const ink = token(props.here ? "sidebar-accent-foreground" : "sidebar-foreground");
        cx.scale(SIGN / 24, SIGN / 24);
        cx.lineCap = "round";
        cx.lineJoin = "round";
        if (props.here) {
          cx.globalAlpha = 0.2;
          cx.fillStyle = ink;
          cx.fill(path());
          cx.globalAlpha = 1;
        }
        cx.strokeStyle = ink;
        cx.lineWidth = props.here ? 2 : 1.7;
        cx.stroke(path());
      }}
    />
  );
}

type Spot = Record<string, { middle: number; size: number }>;

function Go(props: { place: Place; here: boolean; onGo: (id: string) => void; low?: boolean; onSpot: (spot: Spot) => void }) {
  const press = () => props.onGo(props.place.id);
  const look = () => (props.here ? "text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/50 active:bg-sidebar-accent/70");
  return (
    <View
      testID={`go-${props.place.id}`}
      role="tab"
      accessibilityState={{ selected: props.here }}
      accessibilityLabel={props.place.label}
      onPress={press}
      onLayout={({ bounds: { origin, size } }) => props.onSpot({ [props.place.id]: props.low ? { middle: origin.x + size.width / 2, size: PILL } : { middle: origin.y + size.height / 2, size: size.height } })}
      class={`rounded-xl transition-colors duration-120 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none ${look()} ${props.low ? "min-h-12 min-w-0 flex-1 items-center gap-0.5 pb-1 pt-1" : "min-h-11 w-full flex-row items-center gap-3 px-3"}`}
    >
      <View class={props.low ? "h-7 items-center justify-center" : ""}><Sign icon={props.place.icon} here={props.here} /></View>
      {props.low ? <Text class="max-w-full truncate text-xs font-medium" maxFontSizeMultiplier={LARGEST}>{props.place.label}</Text> : <View class="min-w-0 flex-1"><Label truncate>{props.place.label}</Label></View>}
    </View>
  );
}

/** Where the place that is open lies among the others, and what goes there when another one is opened. */
function berthOf(at: () => string, onSail?: (ahead: boolean) => void) {
  const spots = signal<Spot>({});
  const spot = computed(() => spots()[at()] ?? null);
  const along = createAnimatedValue(0);
  let from: { at: string; middle: number } | undefined;
  effect(() => {
    const [to, there] = [at(), spot()];
    if (there === null) return;
    if (from !== undefined && from.at !== to && !untracked(reduceMotion)) {
      onSail?.(there.middle > from.middle);
      Animated.timing(along, { toValue: there.middle, duration: MOOR.sail, easing: Easing.bezier(...SAIL) }).start();
    } else along.set(there.middle);
    from = { at: to, middle: there.middle };
  });
  return { spot, along, add: (one: Spot) => spots.update((all) => ({ ...all, ...one })) };
}

/** The frame of every screen: the places beside it, or below it in a narrow window, and the title with its one action. */
export function Shell(props: ShellProps) {
  // The places come in once, with the app: from the side they are at.
  const berth = createAnimatedValue(untracked(() => (reduceMotion() ? 1 : 0)));
  Animated.timing(berth, { toValue: 1, duration: MOOR.come, easing: Easing.bezier(...SAIL) }).start();
  // Each place comes in as people get there, its title as well, and nothing has to be done for it on a screen.
  const come = createAnimatedValue(1);
  const risen = { opacity: come, transform: [{ translateY: come.interpolate({ inputRange: [0, 1], outputRange: [MOOR.rise, 0] }) }] };
  let last: string | undefined;
  effect(() => {
    const at = props.at;
    if (at === last) return;
    last = at;
    if (untracked(reduceMotion)) return come.set(1);
    come.set(0);
    Animated.timing(come, { toValue: 1, duration: MOOR.come, easing: Easing.bezier(...SAIL) }).start();
  });
  // What lies behind the place that is open goes to the next one, and so does the ship beside it, with its bow ahead.
  const above = signal(0);
  const course = createAnimatedValue(90);
  const beside = berthOf(() => props.at, (ahead) => Animated.timing(course, { toValue: ahead ? 90 : -90, duration: TOUCH, easing: Easing.bezier(...SAIL) }).start());
  const below = berthOf(() => props.at);
  return (
    <View testID={props.testID} class="flex-1 bg-background md:flex-row">
      <View class="hidden bg-sidebar md:flex md:w-54 md:flex-row">
        <View class="min-w-0 flex-1 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pt-[env(safe-area-inset-top)]">
          <View role="tablist" onLayout={(e) => above.set(e.bounds.origin.y)} class="flex-1 gap-1 px-3.5 py-7" style={{ opacity: berth, transform: [{ translateX: berth.interpolate({ inputRange: [0, 1], outputRange: [-MOOR.rise, 0] }) }] }}>
            <If when={beside.spot()}>{(spot) => <View class="absolute left-3.5 right-3.5 top-0 rounded-xl bg-sidebar-accent" style={{ pointerEvents: "none", height: spot().size, transform: [{ translateY: Animated.add(beside.along, -spot().size / 2) }] }} />}</If>
            <View class="px-3 pb-5"><Text class="font-display text-2xl font-extrabold text-sidebar-foreground">{props.name}</Text></View>
            <Each of={[...props.places]}>{(place) => <Go place={place()} here={place().id === props.at} onGo={props.onGo} onSpot={beside.add} />}</Each>
          </View>
        </View>
        <Shader source={SCALE} uniforms={{ ink: token("chart-frame"), paper: token("chart-paper") }} class="h-full w-1.5" />
        <If when={beside.spot()}>
          <View class="absolute top-0" style={{ pointerEvents: "none", right: 3 - BOX / 2, opacity: berth, transform: [{ translateY: Animated.add(beside.along, above() - BOX / 2) }, { rotate: course.interpolate({ inputRange: [-90, 90], outputRange: ["-90deg", "90deg"] }) }] }}>
            <Canvas accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: BOX, height: BOX }} draw={(cx) => { cx.translate(BOX / 2, BOX / 2); cx.scale(SMALL, SMALL); drawShip(cx); }} />
          </View>
        </If>
      </View>
      <View class="min-h-0 min-w-0 flex-1 pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)]">
        {/* Where the title and the action do not fit side by side, as with large text, the action goes below it: no word of the title is broken. */}
        <View class="w-full flex-row flex-wrap items-center gap-x-4 gap-y-2 px-4 pb-3 pt-3 md:items-end md:px-7 md:pb-4 md:pt-6">
          <View class="min-w-0 shrink grow flex-row items-center gap-4 md:items-end">
            <If when={props.back}>
              {(back) => (
                <View testID="back" role="button" accessibilityLabel={back().label} onPress={() => back().onPress()} class="-ml-2.5 -mr-2 size-11 shrink-0 items-center justify-center rounded-full transition-colors duration-120 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring active:bg-accent motion-reduce:transition-none md:-mb-0.5">
                  <Canvas accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 22, height: 22 }} draw={(cx) => { cx.strokeStyle = token("foreground"); cx.lineWidth = 2.2; cx.lineCap = "round"; cx.lineJoin = "round"; cx.stroke(ARROW); }} />
                </View>
              )}
            </If>
            <View class="min-w-0 shrink grow" style={risen}><Text role="header" class="font-display text-xl font-extrabold text-foreground sm:text-2xl md:text-3xl">{props.title}</Text></View>
          </View>
          <If when={props.action}><View class="shrink-0 md:pb-1">{props.action}</View></If>
        </View>
        <View class="min-h-0 w-full flex-1" style={risen}>{props.children}</View>
      </View>
      <View class="bg-sidebar md:hidden">
        <View class="pb-[env(safe-area-inset-bottom)]">
          <View role="tablist" class="w-full flex-row px-2 py-1.5" style={{ opacity: berth, transform: [{ translateY: berth.interpolate({ inputRange: [0, 1], outputRange: [MOOR.rise, 0] }) }] }}>
            <If when={below.spot()}><View class="absolute left-0 top-2.5 h-7 rounded-full bg-sidebar-accent" style={{ pointerEvents: "none", width: PILL, transform: [{ translateX: Animated.add(below.along, -PILL / 2) }] }} /></If>
            <Each of={[...props.places]}>{(place) => <Go low place={place()} here={place().id === props.at} onGo={props.onGo} onSpot={below.add} />}</Each>
          </View>
        </View>
      </View>
    </View>
  );
}
