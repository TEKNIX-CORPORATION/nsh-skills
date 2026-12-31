import { signal, View } from "nsh";
import type { KitUi } from "./kit-types";

/** Settings of an app as the kit leaves it, and the same row on updates that are pretended to be there. */
export function Ship(props: { ui: KitUi }) {
  const { AppRoot, Body, Button, Section, VersionRow, updates } = props.ui;
  const answers = signal("");
  const pressed = signal(0);
  const there = signal(false);
  const later = {
    get isSetUp() {
      return there();
    },
    check: async () => ({ code: "up_to_date" as const }),
  };
  const action = (testID: string) => (
    <Button testID={testID} onPress={() => pressed.update((n) => n + 1)}>
      Check for updates
    </Button>
  );
  return (
    <AppRoot>
      <Section title="Settings">
        <VersionRow testID="version" />
        <VersionRow testID="version-offered" action={action("offered")} />
        <VersionRow
          testID="version-pretended"
          updates={{ isSetUp: true, check: async () => ({ code: "up_to_date" }) }}
          action={action("pretended")}
        />
        <VersionRow testID="version-later" updates={later} action={action("later")} />
        <VersionRow testID="version-bare" updates={{ isSetUp: true, check: async () => ({ code: "failed" }) }} />
      </Section>
      <View>
        <Button
          testID="ask"
          onPress={async () => {
            const both = await Promise.all([updates.check(), updates.check()]);
            answers.set(JSON.stringify([updates.isSetUp, ...both, await updates.check()]));
          }}
        >
          Ask
        </Button>
        <Button testID="switch" onPress={() => there.update((now) => !now)}>
          Switch
        </Button>
        <Body testID="answers">{answers()}</Body>
        <Body testID="pressed">{String(pressed())}</Body>
      </View>
    </AppRoot>
  );
}
