import { Clipboard, signal, View } from "nsh";
import type { KitUi } from "./kit-types";

const LONG = "Ễ Ậ Ử Ỹ a name that goes on for much longer than any window is wide, and then some more";

/** Blocks in the situations that go wrong: failures, interruptions, and too little room. */
export function Edges(props: { ui: KitUi }) {
  const { AppRoot, Button, Caption, ConfirmButton, CopyButton, Dialog, EmptyState, FormDialog, SearchInput, SecretField, StatusChip } = props.ui;
  const secret = signal("hunter2-very-secret");
  const query = signal("abc");
  const form = signal(false);
  const mounted = signal(true);
  const longDialog = signal(false);
  const wordy = signal(false);
  const locked = signal(false);
  const log = signal<string[]>([]);
  const note = (text: string) => log.update((all) => [...all, text]);
  let settle: ((error?: Error) => void) | undefined;

  const answerWith = (outcome: "failed" | "written", wait: number) => {
    Clipboard.writeText = () => new Promise((resolve) => setTimeout(() => resolve(outcome), wait));
  };
  const save = (values: Record<string, string>) => {
    note(`save ${values.name}`);
    return new Promise<void>((resolve, reject) => {
      settle = (error) => (error ? reject(error) : resolve());
    });
  };

  return (
    <AppRoot>
      <View class="w-full gap-3 p-4">
        <Caption testID="log">{`log: ${log().join(", ")}`}</Caption>
        <View class="flex-row flex-wrap gap-2">
          <Button size="sm" onPress={() => answerWith("failed", 0)} testID="copy-breaks">Copy breaks</Button>
          <Button size="sm" onPress={() => answerWith("written", 500)} testID="copy-slow">Copy is slow</Button>
          <Button size="sm" onPress={() => settle?.()} testID="settle">Settle</Button>
          <Button size="sm" onPress={() => settle?.(new Error("Too late"))} testID="reject">Reject</Button>
          <Button size="sm" onPress={() => mounted.update((on) => !on)} testID="unmount">Unmount</Button>
          <Button size="sm" onPress={() => locked.set(true)} testID="lock">Lock</Button>
          <Button size="sm" onPress={() => form.set(true)} testID="open-form">Open form</Button>
          <Button size="sm" onPress={() => wordy.set(true)} testID="open-wordy">Open wordy</Button>
          <Button size="sm" onPress={() => longDialog.set(true)} testID="open-long">Open long</Button>
        </View>
        <SearchInput value={query()} onChange={query.set} placeholder="Find" testID="find" />
        <If when={mounted()}>
          <View class="gap-3">
            <SecretField label="Key" value={secret()} onChange={secret.set} testID="key" />
            <View class="flex-row flex-wrap gap-2">
              <CopyButton value="payload" onCopy={() => note("copied")} testID="copy" />
              <ConfirmButton onConfirm={() => note("first")} disabled={locked()} testID="first">Delete one</ConfirmButton>
              <ConfirmButton onConfirm={() => note("second")} testID="second">Delete two</ConfirmButton>
            </View>
          </View>
        </If>
        <View testID="narrow" class="w-60 gap-2">
          <StatusChip tone="info" testID="long-chip">{LONG}</StatusChip>
          <EmptyState title={LONG} description={LONG} testID="long-empty" />
        </View>
      </View>
      <If when={mounted()}>
        <FormDialog
          open={form()}
          title="Edit"
          fields={[
            { key: "name", label: "Name", required: true, testID: "name" },
            { key: "size", label: "Size", validate: (value) => (/^\d*$/.test(value) ? undefined : "Digits only"), testID: "size" },
          ]}
          onSubmit={save}
          onClose={() => {
            note("closed");
            form.set(false);
          }}
          testID="form"
        />
      </If>
      <FormDialog
        open={wordy()}
        title="Edit"
        fields={[{ key: "name", label: "Name" }]}
        submitLabel="Save changes"
        onSubmit={() => {}}
        onClose={() => wordy.set(false)}
        testID="wordy"
      />
      <Dialog open={longDialog()} title={LONG} onClose={() => longDialog.set(false)} testID="long-dialog">
        <Caption>Short</Caption>
      </Dialog>
    </AppRoot>
  );
}
