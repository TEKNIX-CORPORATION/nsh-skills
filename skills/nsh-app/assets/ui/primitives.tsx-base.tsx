// From the nsh-app kit; this copy is yours to change.
import { Scroll, View } from "nsh";
import {
  Button as LibButton,
  type ButtonSize as LibButtonSize,
  type ButtonVariant as LibButtonVariant,
  Dialog as LibDialog,
  DialogHeader as LibDialogHeader,
  DialogTitle as LibDialogTitle,
  Icon as LibIcon,
  type IconName as LibIconName,
  InputGroup as LibInputGroup,
  InputGroupAddon as LibInputGroupAddon,
  InputGroupInput as LibInputGroupInput,
  Spinner as LibSpinner,
  Tooltip as LibTooltip,
} from "tyray-nsh-ui";
import { handleSurfaceTouch, markFieldTouch } from "./layout";
import { Caption, Label } from "./text";
import type {
  ButtonProps,
  DialogProps,
  IconButtonProps,
  IconName,
  TextFieldProps,
  Tone,
} from "./types";
import { WORDS } from "./words";

const BUTTON_VARIANTS: Record<NonNullable<ButtonProps["variant"]>, LibButtonVariant> = {
  primary: "default",
  secondary: "secondary",
  ghost: "ghost",
  danger: "destructive",
};

const BUTTON_SIZES: Record<NonNullable<ButtonProps["size"]>, LibButtonSize> = {
  sm: "sm",
  md: "default",
};

/**
 * The shape of the controls, beyond the colours and corners that come from the
 * theme. An app that is to look like a design of its own is given its buttons
 * and fields here, and every block that has one follows.
 */
const SHAPE = {
  button: { sm: "min-h-8 rounded-lg px-3 py-1", md: "min-h-10 rounded-xl px-4 py-1.5" },
  label: "font-semibold",
  iconButton: "size-9 rounded-full",
  field: "min-h-10 rounded-xl",
  dialog: "rounded-2xl sm:max-w-lg",
} as const;

const ICON_NAMES: Record<IconName, LibIconName> = {
  search: "search",
  copy: "copy",
  check: "check",
  eye: "eye",
  "eye-off": "eye-off",
  close: "x",
  alert: "triangle-alert",
  info: "info",
  empty: "archive",
};

const ICON_SIZES: Record<"sm" | "md" | "lg", string> = {
  sm: "size-3.5",
  md: "size-4.5",
  lg: "size-6",
};

const TONE_TINT_CLASSES: Record<Tone, string> = {
  neutral: "tint-muted-foreground",
  info: "tint-primary",
  success: "tint-primary",
  warning: "tint-foreground",
  danger: "tint-destructive",
};

/** Styled action button backed by tyray-nsh-ui. */
export function Button(props: ButtonProps) {
  const variant = () => BUTTON_VARIANTS[props.variant ?? "primary"];
  const size = () => BUTTON_SIZES[props.size ?? "md"];
  return (
    <LibButton
      variant={variant()}
      size={size()}
      disabled={props.disabled || props.loading}
      busy={props.loading}
      iconStart={props.loading ? <LibSpinner label={WORDS.busy} /> : undefined}
      onPress={props.onPress}
      testID={props.testID}
      class={`${SHAPE.button[props.size ?? "md"]} ${SHAPE.label}`}
    >
      {props.children}
    </LibButton>
  );
}

/** Square icon-only button with an accessible label and tooltip. */
export function IconButton(props: IconButtonProps) {
  return (
    <LibButton
      variant="ghost"
      size="icon-sm"
      accessibilityLabel={props.label}
      tooltip={<LibTooltip>{props.label}</LibTooltip>}
      disabled={props.disabled}
      onPress={props.onPress}
      testID={props.testID}
      class={SHAPE.iconButton}
    >
      <Icon name={props.icon} />
    </LibButton>
  );
}

/** Vector icon mapped to the fixed IconName contract. */
export function Icon(props: { name: IconName; size?: "sm" | "md" | "lg"; tone?: Tone }) {
  const classes = () => {
    const sizeClass = ICON_SIZES[props.size ?? "md"];
    const tintClass = props.tone ? TONE_TINT_CLASSES[props.tone] : "";
    return [sizeClass, tintClass].filter(Boolean).join(" ");
  };
  return <LibIcon name={ICON_NAMES[props.name]} class={classes()} />;
}

/** Indeterminate loading indicator with an accessible label. */
export function Spinner(props: { label: string }) {
  return <LibSpinner label={props.label} />;
}

/** Labeled single-line text input supporting leading/trailing slots and error display. */
export function TextField(props: TextFieldProps) {
  const a11yLabel = () => props.accessibilityLabel ?? props.label ?? props.placeholder;
  return (
    <View onTouchStart={markFieldTouch} class="w-full min-w-0 gap-1.5">
      <If when={props.label}>
        <Label>{props.label}</Label>
      </If>
      <LibInputGroup class={SHAPE.field}>
        <If when={props.leading}>
          <LibInputGroupAddon align="inline-start">
            {props.leading}
          </LibInputGroupAddon>
        </If>
        <LibInputGroupInput
          value={props.value}
          onChange={(e) => props.onChange(e.value)}
          placeholder={props.placeholder}
          accessibilityLabel={a11yLabel()}
          invalid={Boolean(props.error)}
          disabled={props.disabled}
          masked={props.secure}
          autoFocus={props.autoFocus}
          onSubmit={props.onSubmit ? () => props.onSubmit?.() : undefined}
          testID={props.testID}
        />
        <If when={props.trailing}>
          <LibInputGroupAddon align="inline-end">
            <View focusable={false} class="flex-row items-center">
              {props.trailing}
            </View>
          </LibInputGroupAddon>
        </If>
      </LibInputGroup>
      <If when={props.error}>
        <View role="alert" class="flex-row items-center gap-1.5">
          <Icon name="alert" size="sm" tone="danger" />
          <Caption tone="danger">{props.error}</Caption>
        </View>
      </If>
    </View>
  );
}

/** Centered modal dialog with a header, scrollable body, and right-aligned footer. */
export function Dialog(props: DialogProps) {
  return (
    <LibDialog
      open={props.open}
      closeOnBackdropPress={props.closeOnBackdrop ?? true}
      closeOnEscape={true}
      showCloseButton={false}
      class={SHAPE.dialog}
      onOpenChange={(e) => {
        if (!e.open) {
          props.onClose();
        }
      }}
    >
      <View testID={props.testID} onTouchStart={handleSurfaceTouch} class="w-full shrink gap-4">
        <LibDialogHeader>
          <View class="w-full flex-row items-center justify-between gap-2">
            <View class="min-w-0 flex-1">
              <LibDialogTitle class="pr-0">{props.title}</LibDialogTitle>
            </View>
            <IconButton icon="close" label={WORDS.close} onPress={props.onClose} />
          </View>
        </LibDialogHeader>
        <Scroll class="max-h-96 shrink" keyboardShouldPersistTaps="handled">
          <View class="gap-3">
            {props.children}
          </View>
        </Scroll>
        <If when={props.footer}>
          <View class="w-full flex-row flex-wrap items-center justify-end gap-2 pt-2">
            {props.footer}
          </View>
        </If>
      </View>
    </LibDialog>
  );
}
