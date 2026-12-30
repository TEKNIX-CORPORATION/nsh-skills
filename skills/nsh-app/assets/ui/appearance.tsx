// From the nsh-app kit; this copy is yours to change.
import type { Signal } from "nsh";
import { setColorScheme, signal, Storage, Text } from "nsh";
import { Radio, RadioGroup } from "nsh/base";
import { WORDS } from "./words";

const DEFAULT_STORAGE_KEY = "appearance";

export type AppearanceChoice = "system" | "light" | "dark";

export interface ThemePickerProps {
  storageKey?: string;
  testID?: string;
}

interface AppearanceEntry {
  choice: Signal<AppearanceChoice>;
  userVersion: number;
}

const entries = new Map<string, AppearanceEntry>();

function getEntry(storageKey: string): AppearanceEntry {
  let entry = entries.get(storageKey);
  if (!entry) {
    entry = {
      choice: signal<AppearanceChoice>("system"),
      userVersion: 0,
    };
    entries.set(storageKey, entry);
  }
  return entry;
}

function parseAppearance(raw: string | null): AppearanceChoice | null {
  if (raw === "light" || raw === "dark" || raw === "system") {
    return raw;
  }
  return null;
}

function chooseAppearance(storageKey: string, next: AppearanceChoice): void {
  const entry = getEntry(storageKey);
  entry.userVersion += 1;
  entry.choice.set(next);
  setColorScheme(next);
  void Storage.setItem(storageKey, next).catch(() => {});
}

/**
 * Restores and applies the saved appearance from `Storage` once at app startup.
 * Without a saved choice, or with one that cannot be read, the app stays as its
 * manifest has it. A user choice made before the read finishes is preserved.
 */
export function keepAppearance(storageKey = DEFAULT_STORAGE_KEY): Promise<AppearanceChoice> {
  const entry = getEntry(storageKey);
  const versionAtStart = entry.userVersion;
  return Storage.getItem(storageKey)
    .then((raw) => parseAppearance(raw))
    .catch(() => null)
    .then((saved) => {
      if (saved !== null && entry.userVersion === versionAtStart) {
        entry.choice.set(saved);
        setColorScheme(saved);
      }
      return entry.choice();
    });
}

const OPTIONS: readonly { value: AppearanceChoice; label: () => string }[] = [
  { value: "system", label: () => WORDS.appearance.system },
  { value: "light", label: () => WORDS.appearance.light },
  { value: "dark", label: () => WORDS.appearance.dark },
];

/**
 * Accessible radio-group appearance picker (System / Light / Dark) backed by Storage.
 * A part is at least 96 wide where a phone can be unfolded, so that a fold across it leaves enough to press.
 */
export function ThemePicker(props: ThemePickerProps) {
  const key = () => props.storageKey ?? DEFAULT_STORAGE_KEY;
  const selected = () => getEntry(key()).choice();

  return (
    <RadioGroup
      accessibilityLabel={WORDS.appearance.label}
      testID={props.testID}
      class="w-full flex-row flex-wrap gap-1 rounded-xl bg-muted p-1 sm:w-auto sm:max-w-full sm:self-start"
    >
      <Each of={OPTIONS} key={(option) => option.value}>
        {(option) => {
          const value = option().value;
          const isChecked = () => selected() === value;
          const itemTestID = () => (props.testID ? `${props.testID}-${value}` : undefined);
          const labelTestID = () => (props.testID ? `${props.testID}-${value}-label` : undefined);

          return (
            <Radio
              checked={isChecked()}
              onChange={(e) => {
                if (e.checked) {
                  chooseAppearance(key(), value);
                }
              }}
              testID={itemTestID()}
              class="group min-h-8 min-w-0 max-w-full grow items-center justify-center rounded-lg px-3.5 py-1 sm:min-w-24 transition-colors duration-120 hover:bg-accent checked:bg-primary focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
            >
              <Text testID={labelTestID()} class="min-w-0 shrink text-sm font-medium leading-6 text-foreground group-checked:text-primary-foreground">{option().label()}</Text>
            </Radio>
          );
        }}
      </Each>
    </RadioGroup>
  );
}
