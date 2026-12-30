// From the nsh-app kit; this copy is yours to change.
import type { ImageAsset } from "nsh";
import { computed, Image, lifecycle, reduceMotion, signal, Video, View } from "nsh";
import { ms } from "./motion";

export interface MediaProps {
  /** What it shows, for people who cannot see it. "" where it only decorates. */
  alt: string;
  /** The picture; beside a video, what is there until that plays and instead of it. */
  image?: string | ImageAsset;
  /** A short clip. It plays without sound, again and again. */
  video?: string;
  /** Width by height. The box has its size before anything is loaded, so nothing jumps. */
  ratio?: number;
  /** False where it is out of sight, such as on another tab: a video stops then. */
  active?: boolean;
  class?: string;
  testID?: string;
}

const WIDE = 16 / 9;
/** The address alone does not say it: an imported picture comes in several densities, and its first one may be known by the same. */
const isSame = (one: string | ImageAsset, other: string | ImageAsset) => one === other || JSON.stringify(one) === JSON.stringify(other);

/** One time that something is loaded. The same address, asked for again later, is another one. */
interface Load<T> {
  readonly source: T;
}

/** The load that goes with `source`, for as long as the same is asked for. */
const loading = <T extends string | ImageAsset>(source: () => T | undefined | "" | false) =>
  computed<Load<T> | undefined>((before) => {
    const next = source() || undefined;
    return next === undefined ? undefined : before && isSame(before.source, next) ? before : { source: next };
  });

/** One load of a clip. It is seen once it can play, and what it says after another has taken its place counts for nothing. */
function Clip(props: { source: string; paused: boolean }) {
  const ready = signal(false);
  const lost = signal(false);
  return (
    <If when={!lost()}>
      <Video
        src={props.source}
        muted
        repeat
        paused={props.paused}
        onLoad={() => ready.set(true)}
        onError={() => lost.set(true)}
        class={`absolute inset-0 h-full w-full object-cover transition-opacity duration-240 motion-reduce:transition-none ${ready() ? "opacity-100" : "opacity-0"}`}
      />
    </If>
  );
}

/**
 * A picture or a short clip in a box of a fixed shape. What cannot be loaded
 * leaves the box in the colour of its surface. The clip stands still while
 * nobody can see it and for people who asked for less motion.
 */
export function Media(props: MediaProps) {
  const asked = loading(() => props.image);
  const lost = signal<Load<string | ImageAsset> | undefined>(undefined);
  const image = computed(() => (asked() === lost() ? undefined : asked()));
  // With a picture beside it there is no reason to load a clip that does not play.
  const clip = loading(() => (reduceMotion() && image() ? undefined : props.video));
  const paused = () => props.active === false || lifecycle() === "background" || reduceMotion();
  const ratio = () => (props.ratio !== undefined && Number.isFinite(props.ratio) && props.ratio > 0 ? props.ratio : WIDE);

  return (
    <View
      testID={props.testID}
      role={props.alt ? "image" : undefined}
      accessibilityLabel={props.alt || undefined}
      accessibilityElementsHidden={!props.alt}
      importantForAccessibility={props.alt ? "yes" : "no-hide-descendants"}
      class={`w-full overflow-hidden bg-muted ${props.class ?? "rounded-xl"}`}
      style={{ aspectRatio: ratio() }}
    >
      <Each of={[image()].filter((load) => load !== undefined)}>
        {(load) => {
          const own = load();
          return (
            <Image
              src={own.source}
              fadeDuration={ms("base")}
              onError={() => own === asked() && lost.set(own)}
              class="absolute inset-0 h-full w-full object-cover"
            />
          );
        }}
      </Each>
      <Each of={[clip()].filter((load) => load !== undefined)}>{(load) => <Clip source={load().source} paused={paused()} />}</Each>
    </View>
  );
}
