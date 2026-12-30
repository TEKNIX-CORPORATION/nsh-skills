// From the nsh-app kit; this copy is yours to change.
import type { JSX, ViewRef } from "nsh";
import { announce, cleanup, effect, signal, View } from "nsh";

/** Something in the app that people look for: a page, a setting, a list. */
export interface PlaceSpec {
  id: string;
  /** What people read there. */
  title: string;
  /** Other words they use for it. */
  says?: string;
  /** Whether this person may go there now. */
  when?: () => boolean;
  /** Settles what has to be settled first, such as whether something typed may be lost, and goes nowhere by itself. `false` says that the person stays where they are. */
  ready?: () => void | boolean | Promise<void | boolean>;
  /** Goes there at once, unless another place was asked for meanwhile. `false` says that it did not. What takes time belongs into `ready`, or into the page. */
  open: () => void | boolean;
}

/** What has become of a request to show a place. */
export interface Shown {
  code: "shown" | "unknown" | "not_now" | "not_found" | "replaced" | "failed";
  title?: string;
}

/** The list as a model is told of it, for whichever provider the app uses. */
export interface PlacesTool {
  name: "show_place";
  description: string;
  parameters: object;
}

/** Everything that can be found in the app, for a model, a field for commands and a link alike. */
export interface Places {
  list(): readonly PlaceSpec[];
  find(text: string): readonly PlaceSpec[];
  show(id: string): Promise<Shown>;
  readonly tool: PlacesTool;
  run(input: unknown): Promise<Shown>;
}

/** How long a page may take to bring up its spot once it is open. */
const WAIT_MS = 2000;
const LIT_MS = 2600;

interface Light {
  on: (title: string) => void;
  off: () => void;
}

/** Where the spots of a list say that they are there. */
const spotsOf = new WeakMap<Places, (id: string, light: Light) => () => void>();

/** Without capitals and accents. The letter with a stroke has no accent that could be taken off. */
const plain = (text: string) => text.toLowerCase().replaceAll("\u0111", "d").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

function rankOf(spec: PlaceSpec, query: string): number {
  const title = plain(spec.title);
  const says = plain(spec.says ?? "");
  const words = query.split(/\s+/);
  if (title.startsWith(query)) {
    return 4;
  }
  if (words.every((word) => title.includes(word))) {
    return 3;
  }
  if (says.includes(query)) {
    return 2;
  }
  return words.every((word) => `${title} ${says}`.includes(word)) ? 1 : 0;
}

function mayOpen({ when }: PlaceSpec): boolean {
  try {
    return when ? when() : true;
  } catch {
    return false;
  }
}

async function went(step: () => unknown): Promise<"on" | "not_now" | "failed"> {
  try {
    return (await step()) === false ? "not_now" : "on";
  } catch {
    return "failed";
  }
}

/** What a model asks for, which may be anything. */
function idIn(input: unknown): string | undefined {
  try {
    const id = (input as { id?: unknown } | null)?.id;
    return typeof id === "string" ? id : undefined;
  } catch {
    return undefined;
  }
}

/** The one list of what can be found in the app. It opens a place and points at it, and changes nothing. */
export function createPlaces(specs: readonly PlaceSpec[]): Places {
  const ids = specs.map(({ id }) => id);
  const wrong = ids.find((id, at) => id.trim() === "" || ids.indexOf(id) !== at);
  if (wrong !== undefined) {
    throw new Error(wrong.trim() === "" ? "A place needs an id" : `Two places have the id "${wrong}"`);
  }

  const lights = new Map<string, readonly Light[]>();
  let current: { end: (code: Shown["code"]) => void; look?: () => void } | null = null;
  let lit: Light | null = null;

  const list = () => specs.filter(mayOpen);

  const show = async (id: string): Promise<Shown> => {
    const spec = specs.find((item) => item.id === id);
    if (!spec) {
      return { code: "unknown" };
    }
    if (!mayOpen(spec)) {
      return { code: "not_now" };
    }
    current?.end("replaced");
    let patience: ReturnType<typeof setTimeout> | undefined;
    let turn: ReturnType<typeof setTimeout> | undefined;
    const answer = new Promise<Shown>((resolve) => {
      const request: NonNullable<typeof current> = {
        end(code) {
          clearTimeout(patience);
          clearTimeout(turn);
          if (current === request) {
            current = null;
          }
          resolve({ code, title: spec.title });
        },
      };
      const point = () => {
        // Where two are there, the older one belongs to a page that is on its way out.
        const light = lights.get(id)?.at(-1);
        if (!light) {
          return;
        }
        if (lit !== light) {
          lit?.off();
        }
        lit = light;
        light.on(spec.title);
        request.end("shown");
      };
      current = request;
      /** Whether this is still the place to go to once a step is over. */
      const goesOn = (came: Awaited<ReturnType<typeof went>>) => {
        if (current === request && came !== "on") {
          request.end(came);
        }
        return current === request;
      };
      const go = async () => {
        if (spec.ready) {
          // That may take a while, and what somebody may see can have changed.
          if (!goesOn(await went(() => spec.ready?.())) || !goesOn(mayOpen(spec) ? "on" : "not_now")) {
            return;
          }
        }
        if (!goesOn(await went(() => spec.open()))) {
          return;
        }
        // A turn later the page that was left is gone, and the new one has its layout.
        request.look = () => {
          clearTimeout(turn);
          turn = setTimeout(point, 0);
        };
        request.look();
        patience = setTimeout(() => request.end("not_found"), WAIT_MS);
      };
      void go();
    });
    return answer;
  };

  const places: Places = {
    list,
    find(text) {
      const query = plain(text);
      const ranked = query === "" ? [] : list().map((spec) => ({ spec, rank: rankOf(spec, query) }));
      return ranked
        .filter(({ rank }) => rank > 0)
        .sort((one, other) => other.rank - one.rank)
        .map(({ spec }) => spec);
    },
    show,
    get tool(): PlacesTool {
      const open = list();
      const lines = open.map(({ id, title, says }) => `- ${id}: ${title}${says ? ` (${says})` : ""}`);
      return {
        name: "show_place",
        description: ["Opens a place in this app and points at it. Use it when somebody asks where something is or how to get there. It changes nothing.", ...lines].join("\n"),
        parameters: {
          type: "object",
          properties: { id: { type: "string", enum: open.map(({ id }) => id), description: "The place to open." } },
          required: ["id"],
          additionalProperties: false,
        },
      };
    },
    run: (input) => show(idIn(input) ?? ""),
  };

  spotsOf.set(places, (id, light) => {
    lights.set(id, [...(lights.get(id) ?? []), light]);
    current?.look?.();
    return () => {
      const others = (lights.get(id) ?? []).filter((item) => item !== light);
      if (others.length > 0) {
        lights.set(id, others);
      } else {
        lights.delete(id);
      }
      if (lit === light) {
        lit = null;
        light.off();
      }
    };
  });
  return places;
}

export interface SpotProps {
  of: Places;
  id: string;
  children?: JSX.Element;
  testID?: string;
}

/** Stands around what a place is about. It is scrolled into view and lit up for a moment when the place is shown. */
export function Spot(props: SpotProps) {
  const lit = signal(false);
  let view: ViewRef | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const light: Light = {
    on(title) {
      view?.reveal({ vertical: "center" });
      announce(title);
      lit.set(true);
      clearTimeout(timer);
      timer = setTimeout(light.off, LIT_MS);
    },
    off() {
      clearTimeout(timer);
      lit.set(false);
    },
  };
  effect(() => spotsOf.get(props.of)?.(props.id, light));
  cleanup(() => clearTimeout(timer));
  return (
    <View
      ref={(node: ViewRef) => {
        view = node;
      }}
      testID={props.testID}
      class="w-full"
    >
      {props.children}
      <View
        testID={props.testID ? `${props.testID}-light` : undefined}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ pointerEvents: "none" }}
        class={`absolute inset-0 transition-opacity duration-180 motion-reduce:transition-none ${lit() ? "opacity-100" : "opacity-0"}`}
      >
        <View class="absolute -inset-2 rounded-xl border-2 border-primary bg-primary/10" />
      </View>
    </View>
  );
}
