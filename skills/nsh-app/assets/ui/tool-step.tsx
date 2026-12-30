// From the nsh-app kit; this copy is yours to change.
import { cleanup, effect, signal, untracked, View } from "nsh";
import { Button, Icon, Spinner } from "./primitives";
import { Caption, Label } from "./text";
import type { IconName, Tone } from "./types";
import { WORDS } from "./words";

/** Lifecycle state of a single AI tool step. */
export type ToolStepState = "waiting" | "running" | "asking" | "done" | "failed" | "refused";

/** Props for {@link ToolStep}. */
export interface ToolStepProps {
  state: ToolStepState;
  title: string;
  detail?: string;
  /** Does what is asked about. Where it fails while `state` is still `asking`, the question is there to be answered again: let it fail only as long as nothing has been changed, and say in `state` what went wrong after that. */
  onAllow?: () => void | Promise<void>;
  onRefuse?: () => void;
  allowLabel?: string;
  onRetry?: () => void;
  onUndo?: () => void;
  testID?: string;
}

const STEP_ICONS: Record<Exclude<ToolStepState, "running">, IconName> = {
  waiting: "info",
  asking: "info",
  done: "check",
  failed: "alert",
  refused: "close",
};

const STEP_TONES: Record<Exclude<ToolStepState, "running">, Tone> = {
  waiting: "neutral",
  asking: "info",
  done: "success",
  failed: "danger",
  refused: "neutral",
};

/** Single action step taken or proposed by AI, with state sign, wrapping detail, and safe confirmation. */
export function ToolStep(props: ToolStepProps) {
  const answered = signal(false);
  let askingEpoch = 0;
  let wasAsking = untracked(() => props.state === "asking");
  let alive = true;

  cleanup(() => {
    alive = false;
    askingEpoch += 1;
  });

  effect(() => {
    const isAsking = props.state === "asking";
    if (isAsking !== wasAsking) {
      askingEpoch += 1;
      answered.set(false);
      wasAsking = isAsking;
    }
  });

  const handleAllow = async () => {
    if (props.state !== "asking" || answered()) {
      return;
    }
    answered.set(true);
    const epoch = askingEpoch;
    try {
      await props.onAllow?.();
    } catch {
      if (alive && epoch === askingEpoch && props.state === "asking") {
        answered.set(false);
      }
    }
  };

  const handleRefuse = () => {
    if (props.state !== "asking" || answered()) {
      return;
    }
    answered.set(true);
    props.onRefuse?.();
  };

  const signRole = () => (props.state === "failed" ? "alert" : "status");
  const liveRegion = () => (props.state === "failed" ? "assertive" : "polite");
  const stateLabel = () => WORDS.steps[props.state];

  const signIcon = () => {
    if (props.state === "running") {
      return undefined;
    }
    return {
      name: STEP_ICONS[props.state],
      tone: STEP_TONES[props.state],
    };
  };

  return (
    <View testID={props.testID} class="w-full flex-row items-start gap-2.5 py-2">
      <View
        testID={props.testID ? `${props.testID}-status` : undefined}
        accessible
        role={signRole()}
        accessibilityLiveRegion={liveRegion()}
        accessibilityLabel={stateLabel()}
        class="size-6 shrink-0 items-center justify-center"
      >
        <If when={props.state === "running"}>
          <Spinner label={WORDS.steps.running} />
        </If>
        <If when={signIcon()}>
          {(icon) => <Icon name={icon().name} size="sm" tone={icon().tone} />}
        </If>
      </View>

      <View class="min-w-0 flex-1 gap-1.5">
        <View class="w-full min-w-0 gap-0.5">
          <Label testID={props.testID ? `${props.testID}-title` : undefined}>
            {props.title}
          </Label>
          <If when={Boolean(props.detail)}>
            <Caption tone="muted" testID={props.testID ? `${props.testID}-detail` : undefined}>
              {props.detail}
            </Caption>
          </If>
        </View>

        <If when={props.state === "asking"}>
          <View class="w-full flex-row flex-wrap items-center gap-2 pt-0.5">
            <Button
              variant="primary"
              size="sm"
              disabled={answered()}
              onPress={() => void handleAllow()}
              testID={props.testID ? `${props.testID}-allow` : undefined}
            >
              {props.allowLabel ?? WORDS.allow}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={answered()}
              onPress={handleRefuse}
              testID={props.testID ? `${props.testID}-refuse` : undefined}
            >
              {WORDS.refuse}
            </Button>
          </View>
        </If>

        <If when={props.state === "failed" && Boolean(props.onRetry)}>
          <View class="w-full flex-row flex-wrap items-center gap-2 pt-0.5">
            <Button
              variant="secondary"
              size="sm"
              onPress={() => props.onRetry?.()}
              testID={props.testID ? `${props.testID}-retry` : undefined}
            >
              {WORDS.retry}
            </Button>
          </View>
        </If>

        <If when={props.state === "done" && Boolean(props.onUndo)}>
          <View class="w-full flex-row flex-wrap items-center gap-2 pt-0.5">
            <Button
              variant="secondary"
              size="sm"
              onPress={() => props.onUndo?.()}
              testID={props.testID ? `${props.testID}-undo` : undefined}
            >
              {WORDS.undo}
            </Button>
          </View>
        </If>
      </View>
    </View>
  );
}
