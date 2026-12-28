// From the nsh-app kit; this copy is yours to change.
import type { GestureResponderEvent, JSX } from "nsh";
import { cleanup, context, Keyboard, View } from "nsh";
import { Caption, Heading, Label, Title } from "./text";

const InAppRoot = context(false);

type OutsidePressListener = (confirmToken: symbol | null) => void;

const outsideListeners = new Set<OutsidePressListener>();
let lastHandledTouch: GestureResponderEvent | null = null;
let fieldTouchEvent: GestureResponderEvent | null = null;
let confirmTouchEvent: GestureResponderEvent | null = null;
let confirmTouchToken: symbol | null = null;

/** Marks the active touch event as originating inside a text field or its controls. */
export function markFieldTouch(e: GestureResponderEvent): void {
  fieldTouchEvent = e;
}

/** Marks the active touch event as originating on a specific ConfirmButton instance. */
export function markConfirmTouch(e: GestureResponderEvent, token: symbol): void {
  confirmTouchEvent = e;
  confirmTouchToken = token;
}

/** Subscribes to surface touches outside a component; returns an unsubscribe callback. */
export function registerOutsidePress(listener: OutsidePressListener): () => void {
  outsideListeners.add(listener);
  const dispose = () => {
    outsideListeners.delete(listener);
  };
  cleanup(dispose);
  return dispose;
}

/** Handles root surface touches once per event across the window and modal roots. */
export function handleSurfaceTouch(e: GestureResponderEvent): void {
  if (e === lastHandledTouch) {
    return;
  }
  lastHandledTouch = e;
  const inField = fieldTouchEvent === e;
  const token = confirmTouchEvent === e ? confirmTouchToken : null;
  if (inField) {
    fieldTouchEvent = null;
  }
  if (token !== null) {
    confirmTouchEvent = null;
    confirmTouchToken = null;
  }
  for (const listener of Array.from(outsideListeners)) {
    listener(token);
  }
  if (!inField) {
    Keyboard.dismiss();
  }
}

export interface AppRootProps {
  children?: JSX.Element;
  testID?: string;
}

/**
 * Installs app-wide interaction behaviour once at the root of the app.
 *
 * NSH already provides natively:
 * - Closing open popups (`Overlay`, `Popover`, `Menu`, `Select`) on presses outside (`onPressOutside`).
 * - Routing Escape and Android back to the top-most open popup only (including popups above dialogs).
 * - Moving focus between text fields when another field is pressed, and blurring inputs on desktop pointer presses outside.
 *
 * What NSH does not do on mobile or outside default scroll views is blur a focused text field when
 * pressing a non-input view; `AppRoot` installs a single surface touch listener to call `Keyboard.dismiss()`
 * when a touch lands outside any `TextField`, and notifies armed `ConfirmButton` controls of presses elsewhere.
 */
export function AppRoot(props: AppRootProps) {
  const alreadyMounted = InAppRoot();
  if (alreadyMounted) {
    return <>{props.children}</>;
  }
  return (
    <InAppRoot.Provider value={true}>
      <View
        testID={props.testID}
        onTouchStart={handleSurfaceTouch}
        class="flex-1 bg-background"
      >
        {props.children}
      </View>
    </InAppRoot.Provider>
  );
}

export interface PageHeaderProps {
  title: string;
  actions?: JSX.Element;
  testID?: string;
}

/** Top page header with a wrapping title and trailing action controls. */
export function PageHeader(props: PageHeaderProps) {
  return (
    <View
      testID={props.testID}
      class="w-full flex-row items-start justify-between gap-3 border-b border-border bg-background px-4 py-3"
    >
      <View class="min-w-0 flex-1">
        <Title>{props.title}</Title>
      </View>
      <If when={props.actions}>
        <View class="shrink-0 flex-row items-center gap-2">
          {props.actions}
        </View>
      </If>
    </View>
  );
}

export interface SectionProps {
  title: string;
  actions?: JSX.Element;
  children?: JSX.Element;
  testID?: string;
}

/** Framed content section with header title, optional actions, and body content. */
export function Section(props: SectionProps) {
  return (
    <View
      testID={props.testID}
      class="w-full gap-3 rounded-xl border border-border bg-card p-4"
    >
      <View class="w-full flex-row items-start justify-between gap-3">
        <View class="min-w-0 flex-1">
          <Heading>{props.title}</Heading>
        </View>
        <If when={props.actions}>
          <View class="shrink-0 flex-row items-center gap-2">
            {props.actions}
          </View>
        </If>
      </View>
      <View class="w-full gap-3">
        {props.children}
      </View>
    </View>
  );
}

export interface SettingsRowProps {
  label: string;
  hint?: string;
  control: JSX.Element;
  testID?: string;
}

/** Single settings item with a wrapping label, optional hint, and right-aligned control. */
export function SettingsRow(props: SettingsRowProps) {
  return (
    <View
      testID={props.testID}
      class="w-full flex-row items-center justify-between gap-3 py-2"
    >
      <View class="min-w-0 flex-1 gap-0.5">
        <Label>{props.label}</Label>
        <If when={props.hint}>
          <Caption tone="muted">{props.hint}</Caption>
        </If>
      </View>
      <View class="shrink-0 flex-row items-center">
        {props.control}
      </View>
    </View>
  );
}
