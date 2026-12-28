import { Overlay, signal, View } from "nsh";
import type { KitUi } from "./kit-types";

export interface GalleryDialogsProps {
  ui: KitUi;
}

/** Dialog and FormDialog test controls for async submit, draft stability, columns, and nested popups. */
export function GalleryDialogs(props: GalleryDialogsProps) {
  const { Button, Caption, Dialog, FormDialog } = props.ui;

  const formOpen = signal(false);
  const sixFieldOpen = signal(false);
  const shouldReject = signal(false);
  const underlyingName = signal("Initial Name");
  const submitCount = signal(0);
  const lastSubmitted = signal("");

  const plainDialogOpen = signal(false);
  const innerPopupOpen = signal(false);
  let innerTriggerRef: import("nsh").ViewRef | undefined;

  const twoFields = [
    { key: "name", label: "Name", placeholder: "Enter name", required: true, testID: "f0" },
    { key: "token", label: "Token", placeholder: "Enter token", secure: true, testID: "f1" },
  ];

  const sixFields = [
    { key: "first", label: "First", placeholder: "First", testID: "g0" },
    { key: "second", label: "Second", placeholder: "Second", testID: "g1" },
    { key: "third", label: "Third", placeholder: "Third", testID: "g2" },
    { key: "fourth", label: "Fourth", placeholder: "Fourth", testID: "g3" },
    { key: "fifth", label: "Fifth", placeholder: "Fifth", testID: "g4" },
    { key: "sixth", label: "Sixth", placeholder: "Sixth", testID: "g5" },
  ];

  const handleFormSubmit = (values: Record<string, string>) => {
    submitCount.update((n) => n + 1);
    return new Promise<void>((resolve, reject) => {
      setTimeout(() => {
        if (shouldReject()) {
          reject(new Error("Server rejected request"));
          return;
        }
        lastSubmitted.set(values.name ?? "");
        resolve();
      }, 300);
    });
  };

  return (
    <View class="w-full gap-2">
      <View class="flex-row flex-wrap gap-2">
        <Button
          size="sm"
          onPress={() => {
            shouldReject.set(false);
            formOpen.set(true);
          }}
          testID="open-form-btn"
        >
          Open Form Dialog
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onPress={() => {
            shouldReject.set(true);
            formOpen.set(true);
          }}
          testID="open-fail-form-btn"
        >
          Open Failing Form
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onPress={() => sixFieldOpen.set(true)}
          testID="open-6field-btn"
        >
          Open 6-Field Form
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onPress={() => underlyingName.set("Mutated External Name")}
          testID="mutate-data-btn"
        >
          Mutate Underlying Data
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onPress={() => plainDialogOpen.set(true)}
          testID="open-plain-dialog-btn"
        >
          Open Dialog Popup
        </Button>
      </View>

      <Caption testID="form-stats">
        {`Submits: ${submitCount()} | Last: ${lastSubmitted()} | Source: ${underlyingName()}`}
      </Caption>

      <FormDialog
        open={formOpen()}
        title="Edit Item"
        fields={twoFields}
        initialValues={{ name: underlyingName(), token: "initial-secret" }}
        submitLabel="Save"
        cancelLabel="Cancel"
        onSubmit={handleFormSubmit}
        onClose={() => formOpen.set(false)}
        testID="form-dialog"
      >
        <View class="flex-row items-center gap-2">
          <View ref={innerTriggerRef}>
            <Button
              size="sm"
              variant="ghost"
              onPress={() => innerPopupOpen.set(true)}
              testID="open-form-popup-btn"
            >
              Open Inner Popup
            </Button>
          </View>
          <Button
            size="sm"
            variant="ghost"
            onPress={() => underlyingName.set("Mutated External Name")}
            testID="mutate-inside-form"
          >
            Mutate Source
          </Button>
          <If when={innerPopupOpen()}>
            <Overlay
              anchor={innerTriggerRef}
              onPressOutside={() => innerPopupOpen.set(false)}
              onCancel={() => innerPopupOpen.set(false)}
              class="rounded-lg border border-border bg-popover p-3"
              testID="form-inner-popup"
            >
              <Caption>Popup Inside Form</Caption>
            </Overlay>
          </If>
        </View>
      </FormDialog>

      <FormDialog
        open={sixFieldOpen()}
        title="Six Fields"
        fields={sixFields}
        onSubmit={() => {
          sixFieldOpen.set(false);
        }}
        onClose={() => sixFieldOpen.set(false)}
        testID="six-dialog"
      />

      <Dialog
        open={plainDialogOpen()}
        title="Dialog With Popup"
        onClose={() => {
          innerPopupOpen.set(false);
          plainDialogOpen.set(false);
        }}
        testID="plain-dialog"
      >
        <View class="gap-2">
          <View ref={innerTriggerRef}>
            <Button
              size="sm"
              onPress={() => innerPopupOpen.set(true)}
              testID="dialog-popup-trigger"
            >
              Show Dialog Popup
            </Button>
          </View>
          <If when={innerPopupOpen()}>
            <Overlay
              anchor={innerTriggerRef}
              onPressOutside={() => innerPopupOpen.set(false)}
              onCancel={() => innerPopupOpen.set(false)}
              class="rounded-lg border border-border bg-popover p-3"
              testID="dialog-inner-popup"
            >
              <Caption>Inside Dialog Popup</Caption>
            </Overlay>
          </If>
        </View>
      </Dialog>
    </View>
  );
}
