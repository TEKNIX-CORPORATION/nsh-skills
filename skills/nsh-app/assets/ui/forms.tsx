// From the nsh-app kit; this copy is yours to change.
import type { JSX } from "nsh";
import { cleanup, effect, signal, untracked, View, windowSize } from "nsh";
import { RevealButton } from "./actions";
import { markFieldTouch } from "./layout";
import { Button, Dialog, Icon, IconButton, TextField } from "./primitives";
import { Caption } from "./text";
import { WORDS } from "./words";

const TWO_COLUMN_FIELD_COUNT = 6;
const TWO_COLUMN_MIN_WIDTH = 640;

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  onSubmit?: () => void;
  disabled?: boolean;
  autoFocus?: boolean;
  testID?: string;
}

/** Search input with no visible label, matching placeholder/accessibility label, and dynamic clear button. */
export function SearchInput(props: SearchInputProps) {
  return (
    <TextField
      value={props.value}
      onChange={props.onChange}
      placeholder={props.placeholder}
      accessibilityLabel={props.placeholder}
      disabled={props.disabled}
      autoFocus={props.autoFocus}
      onSubmit={props.onSubmit}
      leading={<Icon name="search" size="sm" tone="neutral" />}
      trailing={
        props.value.length > 0 ? (
          <IconButton
            icon="close"
            label={WORDS.clear}
            disabled={props.disabled}
            onPress={() => props.onChange("")}
            testID={props.testID ? `${props.testID}-clear` : undefined}
          />
        ) : undefined
      }
      testID={props.testID}
    />
  );
}

export interface SecretFieldProps {
  label?: string;
  accessibilityLabel?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onSubmit?: () => void;
  testID?: string;
}

/** Masked input with a reveal toggle that re-masks on blur or unmount and never exposes its value. */
export function SecretField(props: SecretFieldProps) {
  const revealed = signal(false);

  cleanup(() => {
    revealed.set(false);
  });

  const a11yLabel = () => props.accessibilityLabel ?? props.label ?? props.placeholder ?? WORDS.secret;

  return (
    <View onFocusOut={() => revealed.set(false)} class="w-full min-w-0">
      <TextField
        label={props.label}
        accessibilityLabel={a11yLabel()}
        value={props.value}
        onChange={props.onChange}
        placeholder={props.placeholder}
        error={props.error}
        disabled={props.disabled}
        secure={!revealed()}
        autoFocus={props.autoFocus}
        onSubmit={props.onSubmit}
        trailing={
          <View focusable={false} onTouchStart={markFieldTouch} class="flex-row items-center">
            <RevealButton
              revealed={revealed()}
              disabled={props.disabled}
              onToggle={() => revealed.update((open) => !open)}
              testID={props.testID ? `${props.testID}-reveal` : undefined}
            />
          </View>
        }
        testID={props.testID}
      />
    </View>
  );
}

export interface FormDialogField {
  key: string;
  label: string;
  placeholder?: string;
  secure?: boolean;
  initialValue?: string;
  required?: boolean;
  validate?: (value: string) => string | undefined;
  testID?: string;
}

export interface FormDialogProps {
  open: boolean;
  title: string;
  fields: readonly FormDialogField[];
  initialValues?: Record<string, string>;
  submitLabel?: string;
  cancelLabel?: string;
  onSubmit: (values: Record<string, string>) => Promise<void> | void;
  onClose: () => void;
  children?: JSX.Element;
  testID?: string;
}

function buildDraft(fields: readonly FormDialogField[], initialValues?: Record<string, string>) {
  const next: Record<string, string> = {};
  for (const field of fields) {
    next[field.key] = initialValues?.[field.key] ?? field.initialValue ?? "";
  }
  return next;
}

function validateFields(fields: readonly FormDialogField[], values: Record<string, string>) {
  const errors: Record<string, string> = {};
  let hasError = false;
  for (const field of fields) {
    const value = values[field.key] ?? "";
    const message = field.required && value.trim().length === 0
      ? WORDS.required(field.label)
      : field.validate?.(value);
    if (message) {
      errors[field.key] = message;
      hasError = true;
    }
  }
  return { errors, hasError };
}

/** Modal form dialog with one-shot draft capture, async submit guard, and responsive columns. */
export function FormDialog(props: FormDialogProps) {
  const draft = signal<Record<string, string>>(
    untracked(() => (props.open ? buildDraft(props.fields, props.initialValues) : {})),
  );
  const fieldErrors = signal<Record<string, string>>({});
  const formError = signal<string | undefined>(undefined);
  const submitting = signal(false);
  let wasOpen = untracked(() => props.open);
  let submitSeq = 0;
  let alive = true;

  cleanup(() => {
    alive = false;
    submitSeq += 1;
  });

  const resetDraft = () => {
    draft.set(untracked(() => buildDraft(props.fields, props.initialValues)));
    fieldErrors.set({});
    formError.set(undefined);
    submitting.set(false);
  };

  effect(() => {
    const isOpen = props.open;
    if (isOpen && !wasOpen) {
      wasOpen = true;
      resetDraft();
    } else if (!isOpen && wasOpen) {
      wasOpen = false;
      submitSeq += 1;
      submitting.set(false);
    }
  });

  const handleClose = () => {
    submitSeq += 1;
    submitting.set(false);
    props.onClose();
  };

  const handleSubmit = async () => {
    if (submitting()) {
      return;
    }
    const current = draft();
    const { errors, hasError } = validateFields(props.fields, current);
    fieldErrors.set(errors);
    if (hasError) {
      formError.set(WORDS.checkFields);
      return;
    }
    formError.set(undefined);
    submitting.set(true);
    const seq = ++submitSeq;
    try {
      await props.onSubmit({ ...current });
      if (alive && seq === submitSeq) {
        submitting.set(false);
        props.onClose();
      }
    } catch (err) {
      if (alive && seq === submitSeq) {
        submitting.set(false);
        formError.set(err instanceof Error && err.message ? err.message : WORDS.failed);
      }
    }
  };

  const triggerSubmit = () => {
    void handleSubmit();
  };

  const twoColumns = () =>
    props.fields.length >= TWO_COLUMN_FIELD_COUNT && windowSize().width >= TWO_COLUMN_MIN_WIDTH;

  return (
    <Dialog
      open={props.open}
      title={props.title}
      closeOnBackdrop={false}
      onClose={handleClose}
      testID={props.testID}
      footer={
        <>
          <Button
            variant="secondary"
            onPress={handleClose}
            testID={props.testID ? `${props.testID}-cancel` : undefined}
          >
            {props.cancelLabel ?? WORDS.cancel}
          </Button>
          <Button
            variant="primary"
            loading={submitting()}
            disabled={submitting()}
            onPress={triggerSubmit}
            testID={props.testID ? `${props.testID}-submit` : undefined}
          >
            {props.submitLabel ?? WORDS.save}
          </Button>
        </>
      }
    >
      <If when={props.open}>
        <View class="w-full gap-3">
          <View class={twoColumns() ? "w-full grid grid-cols-2 gap-3" : "w-full grid grid-cols-1 gap-3"}>
            <Each of={props.fields} key={(field) => `${field.key}:${field.secure ? 1 : 0}`}>
              {(field, index) => {
                const value = () => draft()[field().key] ?? "";
                const error = () => fieldErrors()[field().key];
                const onChange = (next: string) => {
                  const key = field().key;
                  draft.update((prev) => ({ ...prev, [key]: next }));
                };
                const FieldComp = field().secure ? SecretField : TextField;
                return (
                  <FieldComp
                    label={field().label}
                    placeholder={field().placeholder}
                    value={value()}
                    onChange={onChange}
                    error={error()}
                    autoFocus={index() === 0}
                    onSubmit={triggerSubmit}
                    testID={field().testID}
                  />
                );
              }}
            </Each>
          </View>
          <If when={props.children}>{props.children}</If>
          <If when={formError()}>
            <View
              role="alert"
              class="w-full flex-row items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2"
            >
              <Icon name="alert" size="sm" tone="danger" />
              <Caption tone="danger">{formError()}</Caption>
            </View>
          </If>
        </View>
      </If>
    </Dialog>
  );
}
