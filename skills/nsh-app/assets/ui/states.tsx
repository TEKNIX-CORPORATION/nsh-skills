// From the nsh-app kit; this copy is yours to change.
import type { JSX } from "nsh";
import { View } from "nsh";
import { Button, Icon, Spinner } from "./primitives";
import { Body, Caption, Label } from "./text";
import type { IconName, Tone } from "./types";
import { WORDS } from "./words";

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: JSX.Element;
  icon?: IconName;
  testID?: string;
}

/** Placeholder block when a list or section has no items yet. */
export function EmptyState(props: EmptyStateProps) {
  return (
    <View
      testID={props.testID}
      class="w-full items-center justify-center gap-3 rounded-xl border border-border bg-card p-6"
    >
      <View class="size-10 items-center justify-center rounded-lg bg-muted">
        <Icon name={props.icon ?? "empty"} size="md" tone="neutral" />
      </View>
      <View class="w-full items-center gap-1">
        <Label centered>{props.title}</Label>
        <If when={props.description}>
          <Caption tone="muted" centered>{props.description}</Caption>
        </If>
      </View>
      <If when={props.action}>
        <View class="pt-1">
          {props.action}
        </View>
      </If>
    </View>
  );
}

export interface ErrorStateProps {
  message: string;
  title?: string;
  onRetry?: () => void;
  retryLabel?: string;
  testID?: string;
}

/** Error notice with an alert icon, danger copy, and optional retry action. */
export function ErrorState(props: ErrorStateProps) {
  return (
    <View
      testID={props.testID}
      role="alert"
      class="w-full items-center justify-center gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-6"
    >
      <View class="size-10 items-center justify-center rounded-lg bg-destructive/15">
        <Icon name="alert" size="md" tone="danger" />
      </View>
      <View class="w-full items-center gap-1">
        <Label tone="danger" centered>{props.title ?? WORDS.failed}</Label>
        <Body tone="danger" centered>{props.message}</Body>
      </View>
      <If when={props.onRetry}>
        <Button variant="secondary" size="sm" onPress={props.onRetry}>
          {props.retryLabel ?? WORDS.retry}
        </Button>
      </If>
    </View>
  );
}

export interface LoadingStateProps {
  label: string;
  testID?: string;
}

/** Centered loading indicator with descriptive status text. */
export function LoadingState(props: LoadingStateProps) {
  return (
    <View
      testID={props.testID}
      role="status"
      class="w-full flex-row items-center justify-center gap-2.5 rounded-xl border border-border bg-card p-6"
    >
      <Spinner label={props.label} />
      <Body tone="muted">{props.label}</Body>
    </View>
  );
}

export interface StatusChipProps {
  tone: Tone;
  children: string;
  icon?: IconName;
  testID?: string;
}

const CHIP_SURFACE: Record<Tone, string> = {
  neutral: "border-border bg-muted",
  info: "border-primary/30 bg-primary/10",
  success: "border-primary/40 bg-accent",
  warning: "border-border bg-secondary",
  danger: "border-destructive/30 bg-destructive/10",
};

const TONE_ICONS: Partial<Record<Tone, IconName>> = {
  info: "info",
  success: "check",
  warning: "alert",
  danger: "alert",
};

/** Compact status badge communicating state by an icon and by what a screen reader says, never by colour alone. */
export function StatusChip(props: StatusChipProps) {
  const chipIcon = () => props.icon ?? TONE_ICONS[props.tone];
  const textTone = () => (props.tone === "danger" ? "danger" : props.tone === "neutral" ? "muted" : "default");
  const a11yLabel = () => `${WORDS.tones[props.tone]}: ${props.children}`;
  return (
    <View
      testID={props.testID}
      role="status"
      accessibilityLabel={a11yLabel()}
      class={`max-w-full flex-row items-center gap-1.5 rounded-full border px-2.5 py-0.5 ${CHIP_SURFACE[props.tone]}`}
    >
      <If when={chipIcon()}>
        {(name) => <Icon name={name()} size="sm" tone={props.tone} />}
      </If>
      <Caption tone={textTone()} truncate>
        {props.children}
      </Caption>
    </View>
  );
}

export interface SkeletonProps {
  lines?: number;
  class?: string;
  testID?: string;
}

function normalizeLines(lines?: number): number {
  if (lines === undefined || !Number.isFinite(lines)) {
    return 1;
  }
  const whole = Math.floor(lines);
  if (whole < 1) {
    return 1;
  }
  return whole;
}

function lineWidthClass(index: number, total: number): string {
  if (index === 0) {
    return "w-full";
  }
  if (index === total - 1) {
    return "w-2/3";
  }
  return "w-5/6";
}

/** Decorative placeholder shape using theme tokens, pulsing only when motion is allowed. */
export function Skeleton(props: SkeletonProps) {
  const count = () => normalizeLines(props.lines);
  const blockClass = (index: number, total: number) => {
    const base = `h-4 ${lineWidthClass(index, total)} rounded-md bg-muted motion-safe:animate-pulse`;
    if (props.class) {
      return `${base} ${props.class}`;
    }
    return base;
  };
  const indices = () => Array.from({ length: count() }, (_, index) => index);

  return (
    <If
      when={count() === 1}
      else={
        <View
          testID={props.testID}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          class="w-full gap-2"
        >
          <Each of={indices()} key={(index) => index}>
            {(index) => <View class={blockClass(index(), count())} />}
          </Each>
        </View>
      }
    >
      <View
        testID={props.testID}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        class={blockClass(0, 1)}
      />
    </If>
  );
}
