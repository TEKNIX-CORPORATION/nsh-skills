// From the nsh-app kit; this copy is yours to change.
import { Scroll, View } from "nsh";
import {
  Button as LibButton,
  type ButtonVariant as LibButtonVariant,
  Dialog as LibDialog,
  DialogContent as LibDialogContent,
  DialogHeader as LibDialogHeader,
  DialogTitle as LibDialogTitle,
  Icon as LibIcon,
  type IconName as LibIconName,
  Input as LibInput,
  InputGroup as LibInputGroup,
  InputGroupAddon as LibInputGroupAddon,
  Spinner as LibSpinner,
  Tooltip as LibTooltip,
} from "nsh-ui";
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

const BUTTON_VARIANTS: Record<NonNullable<ButtonProps["variant"]>, LibButtonVariant> = {
  primary: "default",
  secondary: "secondary",
  ghost: "ghost",
  danger: "destructive",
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

const TONE_TEXT_CLASSES: Record<Tone, string> = {
  neutral: "text-muted-foreground",
  info: "text-primary",
  success: "text-primary",
  warning: "text-foreground",
  danger: "text-destructive",
};

/** Styled action button backed by nsh-ui. */
export function Button(props: ButtonProps) {
  const variant = () => BUTTON_VARIANTS[props.variant ?? "primary"];
  const size = () => props.size ?? "md";
  return (
    <LibButton
      variant={variant()}
      size={size()}
      loading={props.loading}
      disabled={props.disabled}
      onPress={props.onPress}
      testID={props.testID}
      class={SHAPE.button[size()]}
      labelClass={SHAPE.label}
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
      size="sm"
      iconOnly
      icon={ICON_NAMES[props.icon]}
      accessibilityLabel={props.label}
      tooltip={<LibTooltip>{props.label}</LibTooltip>}
      disabled={props.disabled}
      onPress={props.onPress}
      testID={props.testID}
      class={SHAPE.iconButton}
      iconClass="size-4.5"
    />
  );
}

/** Vector icon mapped to the fixed IconName contract. */
export function Icon(props: { name: IconName; size?: "sm" | "md" | "lg"; tone?: Tone }) {
  const toneClass = () => (props.tone ? TONE_TEXT_CLASSES[props.tone] : undefined);
  return (
    <LibIcon
      name={ICON_NAMES[props.name]}
      size={props.size ?? "md"}
      class={toneClass()}
    />
  );
}

/** Indeterminate loading indicator with an accessible label. */
export function Spinner(props: { label: string }) {
  return <LibSpinner accessibilityLabel={props.label} />;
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
          <LibInputGroupAddon align="inlineStart">
            {props.leading}
          </LibInputGroupAddon>
        </If>
        <LibInput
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
          <LibInputGroupAddon align="inlineEnd">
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
      onOpenChange={(e) => {
        if (!e.open) {
          props.onClose();
        }
      }}
    >
      <LibDialogContent class={SHAPE.dialog}>
        <View testID={props.testID} onTouchStart={handleSurfaceTouch} class="w-full shrink gap-4">
          <LibDialogHeader>
            <LibDialogTitle>{props.title}</LibDialogTitle>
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
      </LibDialogContent>
    </LibDialog>
  );
}
