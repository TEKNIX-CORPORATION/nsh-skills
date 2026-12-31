// From the nsh-app kit; this copy is yours to change.
/**
 * Every word the kit says by itself. An app in another language changes this
 * file and nothing else.
 */
export const WORDS = {
  ai: "AI",
  allow: "Allow",
  appearance: { label: "Appearance", system: "System", light: "Light", dark: "Dark" },
  busy: "Loading",
  cancel: "Cancel",
  checkFields: "Please check the highlighted fields.",
  clear: "Clear",
  close: "Close",
  confirm: "Confirm?",
  copied: "Copied",
  copy: "Copy",
  copyFailed: "Could not copy",
  empty: "Nothing here yet",
  failed: "Something went wrong",
  hide: "Hide value",
  loadFailed: "Could not load",
  refuse: "Don't allow",
  required: (label: string) => `${label} is required`,
  retry: "Retry",
  save: "Save",
  secret: "Secret",
  show: "Show value",
  steps: {
    waiting: "Waiting",
    running: "Working",
    asking: "Needs your answer",
    done: "Done",
    failed: "Did not work",
    refused: "Not done",
  },
  tones: { neutral: "Neutral", info: "Info", success: "Success", warning: "Warning", danger: "Danger" },
  undo: "Undo",
  version: "Version",
};
