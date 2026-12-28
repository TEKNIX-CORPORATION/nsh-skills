// From the nsh-app kit; this copy is yours to change.
import { cleanup, Clipboard, signal, View } from "nsh";
import { markConfirmTouch, registerOutsidePress } from "./layout";
import { Button, IconButton } from "./primitives";
import type { ButtonProps, IconName } from "./types";
import { WORDS } from "./words";

const COPY_RESET_MS = 2000;
const CONFIRM_TIMEOUT_MS = 4000;
const CONFIRM_GUARD_MS = 400;

export interface CopyButtonProps {
  value: string;
  label?: string;
  copiedLabel?: string;
  onCopy?: () => void;
  testID?: string;
}

const COPY_ICONS: Record<"idle" | "copied" | "failed", IconName> = {
  idle: "copy",
  copied: "check",
  failed: "alert",
};

/** Copies text to the system clipboard, then says for two seconds whether that worked. */
export function CopyButton(props: CopyButtonProps) {
  const state = signal<"idle" | "copied" | "failed">("idle");
  let presses = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let alive = true;

  const clearTimer = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  cleanup(() => {
    alive = false;
    clearTimer();
  });

  const handlePress = async () => {
    presses += 1;
    const press = presses;
    const outcome = await Clipboard.writeText(props.value).catch(() => "failed" as const);
    if (!alive || press !== presses) {
      return;
    }
    state.set(outcome === "failed" ? "failed" : "copied");
    clearTimer();
    timer = setTimeout(() => {
      timer = undefined;
      state.set("idle");
    }, COPY_RESET_MS);
    if (outcome !== "failed") {
      props.onCopy?.();
    }
  };

  const label = () => {
    if (state() === "failed") {
      return WORDS.copyFailed;
    }
    return state() === "copied" ? (props.copiedLabel ?? WORDS.copied) : (props.label ?? WORDS.copy);
  };

  return (
    <IconButton
      icon={COPY_ICONS[state()]}
      label={label()}
      onPress={() => void handlePress()}
      testID={props.testID}
    />
  );
}

export interface RevealButtonProps {
  revealed: boolean;
  onToggle: () => void;
  label?: string;
  hideLabel?: string;
  disabled?: boolean;
  testID?: string;
}

/** Toggle icon button for revealing or masking a secret value. */
export function RevealButton(props: RevealButtonProps) {
  return (
    <IconButton
      icon={props.revealed ? "eye-off" : "eye"}
      label={props.revealed ? (props.hideLabel ?? WORDS.hide) : (props.label ?? WORDS.show)}
      disabled={props.disabled}
      onPress={props.onToggle}
      testID={props.testID}
    />
  );
}

export interface ConfirmButtonProps {
  children: string;
  confirmLabel?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  disabled?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  testID?: string;
}

/**
 * Two-step confirmation button: first press arms confirmation in place,
 * second press after 400 ms confirms, and pressing elsewhere or waiting 4 s resets it.
 */
export function ConfirmButton(props: ConfirmButtonProps) {
  const armed = signal(false);
  const token = Symbol("confirm");
  let armedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let alive = true;

  const disarm = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (armed()) {
      armed.set(false);
    }
  };

  registerOutsidePress((touchedToken) => {
    if (touchedToken !== token && armed()) {
      disarm();
    }
  });

  cleanup(() => {
    alive = false;
    disarm();
  });

  const handlePress = () => {
    if (props.disabled || props.loading) {
      return;
    }
    if (!armed()) {
      armed.set(true);
      armedAt = performance.now();
      timer = setTimeout(() => {
        timer = undefined;
        if (alive) {
          disarm();
        }
      }, CONFIRM_TIMEOUT_MS);
      return;
    }
    if (performance.now() - armedAt < CONFIRM_GUARD_MS) {
      return;
    }
    disarm();
    props.onConfirm();
  };

  const currentLabel = () => (armed() ? (props.confirmLabel ?? WORDS.confirm) : props.children);
  const currentVariant = () => (armed() ? "danger" : (props.variant ?? "secondary"));

  return (
    <View onTouchStart={(e) => markConfirmTouch(e, token)}>
      <Button
        variant={currentVariant()}
        size={props.size}
        disabled={props.disabled}
        loading={props.loading}
        onPress={handlePress}
        testID={props.testID}
      >
        {currentLabel()}
      </Button>
    </View>
  );
}
