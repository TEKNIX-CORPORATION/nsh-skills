import type { Component, JSX } from "nsh";
import type {
  ButtonProps,
  DialogProps,
  IconButtonProps,
  IconName,
  TextFieldProps,
  Tone,
} from "../../../skills/nsh-app/assets/ui/types";

export interface KitUi {
  AppRoot: Component<{ children?: JSX.Element; testID?: string }>;
  PageHeader: Component<{ title: string; actions?: JSX.Element; testID?: string }>;
  Section: Component<{ title: string; actions?: JSX.Element; children?: JSX.Element; testID?: string }>;
  SettingsRow: Component<{ label: string; hint?: string; control: JSX.Element; testID?: string }>;
  Title: Component<{ children?: JSX.Element; tone?: "default" | "muted" | "danger"; selectable?: boolean; truncate?: boolean; testID?: string }>;
  Body: Component<{ children?: JSX.Element; tone?: "default" | "muted" | "danger"; selectable?: boolean; truncate?: boolean; testID?: string }>;
  Label: Component<{ children?: JSX.Element; tone?: "default" | "muted" | "danger"; selectable?: boolean; truncate?: boolean; testID?: string }>;
  Caption: Component<{ children?: JSX.Element; tone?: "default" | "muted" | "danger"; selectable?: boolean; truncate?: boolean; testID?: string }>;
  Figure: Component<{ children?: JSX.Element; tone?: "default" | "muted" | "danger"; selectable?: boolean; truncate?: boolean; testID?: string }>;
  Button: Component<ButtonProps>;
  IconButton: Component<IconButtonProps>;
  TextField: Component<TextFieldProps>;
  Dialog: Component<DialogProps>;
  SearchInput: Component<{ value: string; onChange: (value: string) => void; placeholder: string; onSubmit?: () => void; disabled?: boolean; autoFocus?: boolean; testID?: string }>;
  SecretField: Component<{ label?: string; accessibilityLabel?: string; value: string; onChange: (value: string) => void; placeholder?: string; error?: string; disabled?: boolean; autoFocus?: boolean; onSubmit?: () => void; testID?: string }>;
  FormDialog: Component<{
    open: boolean;
    title: string;
    fields: readonly {
      key: string;
      label: string;
      placeholder?: string;
      secure?: boolean;
      initialValue?: string;
      required?: boolean;
      validate?: (value: string) => string | undefined;
      testID?: string;
    }[];
    initialValues?: Record<string, string>;
    submitLabel?: string;
    cancelLabel?: string;
    onSubmit: (values: Record<string, string>) => Promise<void> | void;
    onClose: () => void;
    children?: JSX.Element;
    testID?: string;
  }>;
  CopyButton: Component<{ value: string; label?: string; copiedLabel?: string; onCopy?: () => void; testID?: string }>;
  RevealButton: Component<{ revealed: boolean; onToggle: () => void; label?: string; hideLabel?: string; disabled?: boolean; testID?: string }>;
  ConfirmButton: Component<{ children: string; confirmLabel?: string; variant?: ButtonProps["variant"]; size?: ButtonProps["size"]; disabled?: boolean; loading?: boolean; onConfirm: () => void; testID?: string }>;
  EmptyState: Component<{ title: string; description?: string; action?: JSX.Element; icon?: IconName; testID?: string }>;
  ErrorState: Component<{ message: string; title?: string; onRetry?: () => void; retryLabel?: string; testID?: string }>;
  LoadingState: Component<{ label: string; testID?: string }>;
  StatusChip: Component<{ tone: Tone; children: string; icon?: IconName; testID?: string }>;
}
