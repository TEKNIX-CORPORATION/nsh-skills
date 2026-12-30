// From the look "harbor" of nsh-app; this copy is yours to change.
import type { JSX } from "nsh";
import { Animated, Canvas, computed, createAnimatedValue, Easing, effect, Path2D, reduceMotion, Shader, signal, Text, token, untracked, View } from "nsh";
import { Label } from "../text";
import { MOOR, SAIL, TOUCH } from "./motion";
import { drawShip } from "./signature";

export interface Place {
  id: string;
  label: string;
  icon: JSX.Element;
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
/** The places below a narrow window have to stay side by side, so their names grow only so far with the text. */
const LARGEST = 1.15;

/** The ship on the scale is this much of the one on the chart, in a box that it can turn in. */
const SMALL = 0.64;
const BOX = 24;

function Go(props: { place: Place; here: boolean; onGo: (id: string) => void; low?: boolean; onMiddle?: (y: number) => void }) {
  const press = () => props.onGo(props.place.id);
  const look = () => (props.here ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/50 active:bg-sidebar-accent/70");
  return (
    <View
      testID={`go-${props.place.id}`}
      role="tab"
      accessibilityState={{ selected: props.here }}
      accessibilityLabel={props.place.label}
      onPress={press}
      onLayout={(e) => props.onMiddle?.(e.bounds.origin.y + e.bounds.size.height / 2)}
      class={`rounded-sm transition-colors duration-120 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none ${look()} ${props.low ? "min-h-12 min-w-0 flex-1 items-center justify-center gap-0.5 px-0.5 py-1" : "min-h-11 w-full flex-row items-center gap-3 px-3"}`}
    >
      {props.place.icon}
      {props.low ? <Text class="max-w-full truncate text-xs" maxFontSizeMultiplier={LARGEST}>{props.place.label}</Text> : <Label truncate>{props.place.label}</Label>}
    </View>
  );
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
  // The ship lies beside the place that is shown, and sails to the next one with its bow ahead.
  const middles = signal<Record<string, number>>({});
  const above = signal(0);
  const berthed = computed(() => (props.at in middles() ? above() + middles()[props.at]! : null));
  const down = createAnimatedValue(0);
  const course = createAnimatedValue(90);
  let from: { at: string; y: number } | undefined;
  effect(() => {
    const [at, y] = [props.at, berthed()];
    if (y === null) return;
    const sails = from !== undefined && from.at !== at && !untracked(reduceMotion);
    if (sails) {
      Animated.timing(course, { toValue: y > from!.y ? 90 : -90, duration: TOUCH, easing: Easing.bezier(...SAIL) }).start();
      Animated.timing(down, { toValue: y, duration: MOOR.sail, easing: Easing.bezier(...SAIL) }).start();
    } else down.set(y);
    from = { at, y };
  });
  return (
    <View testID={props.testID} class="flex-1 bg-background md:flex-row">
      <View class="hidden bg-sidebar md:flex md:w-54 md:flex-row">
        <View class="min-w-0 flex-1 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pt-[env(safe-area-inset-top)]">
          <View role="tablist" onLayout={(e) => above.set(e.bounds.origin.y)} class="flex-1 gap-1 px-3.5 py-7" style={{ opacity: berth, transform: [{ translateX: berth.interpolate({ inputRange: [0, 1], outputRange: [-MOOR.rise, 0] }) }] }}>
            <View class="px-3 pb-5"><Text class="font-display text-2xl font-extrabold text-sidebar-foreground">{props.name}</Text></View>
            <Each of={[...props.places]}>{(place) => <Go place={place()} here={place().id === props.at} onGo={props.onGo} onMiddle={(y) => middles.update((all) => ({ ...all, [place().id]: y }))} />}</Each>
          </View>
        </View>
        <Shader source={SCALE} uniforms={{ ink: token("chart-frame"), paper: token("chart-paper") }} class="h-full w-1.5" />
        <If when={berthed() !== null}>
          <View class="absolute top-0" style={{ pointerEvents: "none", right: 3 - BOX / 2, opacity: berth, transform: [{ translateY: Animated.add(down, -BOX / 2) }, { rotate: course.interpolate({ inputRange: [-90, 90], outputRange: ["-90deg", "90deg"] }) }] }}>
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
                <View testID="back" role="button" accessibilityLabel={back().label} onPress={() => back().onPress()} class="-ml-2.5 -mr-2 size-11 shrink-0 items-center justify-center rounded-sm transition-colors duration-120 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring active:bg-accent motion-reduce:transition-none md:-mb-0.5">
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
          <View role="tablist" class="w-full flex-row gap-1 px-2 py-1.5" style={{ opacity: berth, transform: [{ translateY: berth.interpolate({ inputRange: [0, 1], outputRange: [MOOR.rise, 0] }) }] }}>
            <Each of={[...props.places]}>{(place) => <Go low place={place()} here={place().id === props.at} onGo={props.onGo} />}</Each>
          </View>
        </View>
      </View>
    </View>
  );
}
