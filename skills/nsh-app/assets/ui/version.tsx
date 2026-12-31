// From the nsh-app kit; this copy is yours to change.
import type { JSX } from "nsh";
import { appInfo, View } from "nsh";
import { SettingsRow } from "./layout";
import { updates, type Updates } from "./updates";
import { WORDS } from "./words";

const numberOf = ({ version, build }: { version: string | null; build: number | null }): string =>
  !version ? "–" : build === null ? version : `${version} (${build})`;

export interface VersionRowProps {
  /** Where newer versions come from; the kit's own say that nothing is set up. */
  updates?: Updates;
  /** What looks for a newer version. It is not drawn as long as updates are not set up. */
  action?: JSX.Element;
  testID?: string;
}

/** The version people have, as `nsh.json` says it. For the Settings of the app. */
export function VersionRow(props: VersionRowProps) {
  return (
    <View testID={props.testID} class="w-full gap-2">
      <SettingsRow label={WORDS.version} hint={numberOf(appInfo())} control={null} />
      <If when={(props.updates ?? updates).isSetUp && props.action}>
        <View class="flex-row">{props.action}</View>
      </If>
    </View>
  );
}
