import { Switch as LibSwitch } from "nsh-ui";

/** On or off, at once. */
export function Switch(props: { on: boolean; label: string; onChange: (on: boolean) => void; testID?: string }) {
  return <LibSwitch testID={props.testID} accessibilityLabel={props.label} checked={props.on} onChange={({ checked }) => props.onChange(checked)} />;
}
