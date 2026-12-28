// From the nsh-app kit; this copy is yours to change.
import type { JSX } from "nsh";

/**
 * The controls the kit needs from a component library. `primitives.tsx` is the
 * only file of the kit that imports one, so changing library changes one file.
 */
export interface ButtonProps {
  children: string;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  loading?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  testID?: string;
}

/** An icon alone: the label is what a screen reader says and the tooltip shows. */
export interface IconButtonProps {
  icon: IconName;
  label: string;
  disabled?: boolean;
  onPress?: () => void;
  testID?: string;
}

export interface TextFieldProps {
  /** Shown above the field. Omit only where the placeholder names it, as in a search box. */
  label?: string;
  accessibilityLabel?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
  secure?: boolean;
  autoFocus?: boolean;
  onSubmit?: () => void;
  leading?: JSX.Element;
  trailing?: JSX.Element;
  testID?: string;
}

export interface DialogProps {
  open: boolean;
  title: string;
  /** Escape and the close button always ask to close; a press on the backdrop only when this is true. */
  closeOnBackdrop?: boolean;
  onClose: () => void;
  children?: JSX.Element;
  footer?: JSX.Element;
  testID?: string;
}

export type IconName = "search" | "copy" | "check" | "eye" | "eye-off" | "close" | "alert" | "info" | "empty";

/** Statuses a chip or a state block can carry. Colour is never the only sign of one. */
export type Tone = "neutral" | "info" | "success" | "warning" | "danger";
