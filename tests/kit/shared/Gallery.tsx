import { Overlay, resource, Scroll, signal, View, type ViewRef } from "nsh";
import { GalleryDialogs } from "./GalleryDialogs";
import type { KitUi } from "./kit-types";

export interface GalleryProps {
  ui: KitUi;
}

const LONG_TEXT =
  "VeryLongConfigurationLabelWithStackedDiacritics Ễ Ậ Ử Ỹ That Must Wrap Cleanly At 360px Width Without Overlapping Controls";

/** Full interactive gallery displaying every kit block and state. */
export function Gallery(props: GalleryProps) {
  const {
    AppRoot,
    Body,
    Button,
    Caption,
    ConfirmButton,
    CopyButton,
    DataState,
    EmptyState,
    ErrorState,
    Figure,
    IconButton,
    Label,
    LoadingState,
    PRESS,
    PageHeader,
    SearchInput,
    SecretField,
    Section,
    SettingsRow,
    Skeleton,
    StatusChip,
    TextField,
    ThemePicker,
    Title,
    ms,
  } = props.ui;

  const fieldA = signal("");
  const fieldB = signal("");
  const focusState = signal("none");
  const focusOutCount = signal(0);

  const popup1Open = signal(false);
  const popup2Open = signal(false);
  let popup1Anchor: ViewRef | undefined;
  let popup2Anchor: ViewRef | undefined;

  const search = signal("");
  const secret = signal("s3cr3t-value-xyz");
  const secretMounted = signal(true);
  const copyMounted = signal(true);
  const copyCount = signal(0);
  const confirmCount = signal(0);
  const retryCount = signal(0);
  const sampleData = resource(async () => ["Alpha", "Beta"]);

  return (
    <AppRoot testID="app-root">
      <AppRoot>
        <PageHeader
          title="UI Kit Gallery"
          actions={
            <IconButton
              icon="search"
              label="Quick search"
              onPress={() => {}}
              testID="header-icon-btn"
            />
          }
          testID="main-header"
        />
        <Scroll testID="gallery-scroll" class="flex-1" keyboardShouldPersistTaps="handled">
          <View class="w-full gap-4 p-4">
            <View
              testID="outside-tap"
              onPress={() => {}}
              class="w-full rounded-lg border border-border bg-card p-3"
            >
              <Caption testID="focus-status">
                {`Focus: ${focusState()} | Blurs: ${focusOutCount()}`}
              </Caption>
            </View>
            <View testID="outside-inert" class="w-full rounded-lg border border-border bg-muted p-2">
              <Caption>Inert background area</Caption>
            </View>

            <Section title="Focus & Popups" testID="focus-section">
              <View
                onFocusIn={() => focusState.set("field-a")}
                onFocusOut={() => {
                  focusState.set("none");
                  focusOutCount.update((n) => n + 1);
                }}
              >
                <TextField
                  label="First Field"
                  value={fieldA()}
                  onChange={fieldA.set}
                  placeholder="Type first"
                  testID="field-a"
                />
              </View>
              <View
                onFocusIn={() => focusState.set("field-b")}
                onFocusOut={() => {
                  focusState.set("none");
                  focusOutCount.update((n) => n + 1);
                }}
              >
                <TextField
                  label="Second Field"
                  value={fieldB()}
                  onChange={fieldB.set}
                  placeholder="Type second"
                  error="Example validation message"
                  testID="field-b"
                />
              </View>
              <TextField
                label="Disabled Field"
                value="Read only"
                onChange={() => {}}
                disabled
                testID="field-disabled"
              />
              <View class="flex-row gap-2">
                <View ref={popup1Anchor}>
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => popup1Open.set(true)}
                    testID="open-p1"
                  >
                    Open Popup 1
                  </Button>
                </View>
              </View>
              <If when={popup1Open()}>
                <Overlay
                  anchor={popup1Anchor}
                  onPressOutside={() => popup1Open.set(false)}
                  onCancel={() => popup1Open.set(false)}
                  class="rounded-lg border border-border bg-popover p-3"
                  testID="popup-1"
                >
                  <View class="gap-2">
                    <Caption>Popup One Content</Caption>
                    <View ref={popup2Anchor}>
                      <Button
                        size="sm"
                        variant="secondary"
                        onPress={() => popup2Open.set(true)}
                        testID="open-p2"
                      >
                        Open Popup 2
                      </Button>
                    </View>
                  </View>
                </Overlay>
              </If>
              <If when={popup2Open()}>
                <Overlay
                  anchor={popup2Anchor}
                  onPressOutside={() => popup2Open.set(false)}
                  onCancel={() => popup2Open.set(false)}
                  class="rounded-lg border border-border bg-popover p-3"
                  testID="popup-2"
                >
                  <Caption>Popup Two Content</Caption>
                </Overlay>
              </If>
            </Section>

            <Section title="Search & Secrets" testID="forms-section">
              <SearchInput
                value={search()}
                onChange={search.set}
                placeholder="Search items"
                testID="search-input"
              />
              <If when={secretMounted()}>
                <SecretField
                  label="API Secret"
                  value={secret()}
                  onChange={secret.set}
                  placeholder="Enter secret"
                  testID="secret-field"
                />
              </If>
              <Button
                size="sm"
                variant="ghost"
                onPress={() => secretMounted.update((m) => !m)}
                testID="toggle-secret-mount"
              >
                Toggle Secret Mount
              </Button>
            </Section>

            <Section title="Actions" testID="actions-section">
              <View class="flex-row flex-wrap items-center gap-2">
                <If when={copyMounted()}>
                  <CopyButton
                    value="copy-payload-Ễ-Ậ"
                    onCopy={() => copyCount.update((n) => n + 1)}
                    testID="copy-btn"
                  />
                </If>
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => copyMounted.update((m) => !m)}
                  testID="toggle-copy-mount"
                >
                  Toggle Copy Mount
                </Button>
                <ConfirmButton onConfirm={() => confirmCount.update((n) => n + 1)} testID="confirm-btn">
                  Delete Item
                </ConfirmButton>
                <Button size="sm" variant="primary" onPress={() => {}}>
                  Primary
                </Button>
                <Button size="sm" variant="danger" onPress={() => {}}>
                  Danger
                </Button>
                <Button size="sm" loading onPress={() => {}}>
                  Saving
                </Button>
                <Button size="sm" disabled onPress={() => {}}>
                  Disabled
                </Button>
              </View>
              <Caption testID="action-stats">
                {`Copies: ${copyCount()} | Confirms: ${confirmCount()}`}
              </Caption>
            </Section>

            <Section title="Typography & Narrow Layout" testID="typography-section">
              <Title testID="diacritic-title">Ễ Ậ Ử Ỹ</Title>
              <Body testID="diacritic-body">Ễ Ậ Ử Ỹ body text</Body>
              <Label testID="diacritic-label">Ễ Ậ Ử Ỹ label</Label>
              <Caption testID="diacritic-caption">Ễ Ậ Ử Ỹ caption</Caption>
              <Figure testID="figure-sample">12,345.67</Figure>
              <PageHeader
                title={LONG_TEXT}
                actions={
                  <Button size="sm" onPress={() => {}} testID="long-header-action">
                    Apply
                  </Button>
                }
                testID="long-header"
              />
              <SettingsRow
                label={LONG_TEXT}
                hint="Extended hint Ễ Ậ Ử Ỹ with long wrapping copy"
                control={
                  <Button size="sm" onPress={() => {}} testID="settings-action">
                    Edit
                  </Button>
                }
                testID="long-settings-row"
              />
            </Section>

            <Section title="States & Chips" testID="states-section">
              <View class="flex-row flex-wrap gap-2">
                <StatusChip tone="neutral" testID="chip-neutral">Neutral</StatusChip>
                <StatusChip tone="info" testID="chip-info">Info</StatusChip>
                <StatusChip tone="success" testID="chip-success">Success</StatusChip>
                <StatusChip tone="warning" testID="chip-warning">Warning</StatusChip>
                <StatusChip tone="danger" testID="chip-danger">Danger</StatusChip>
              </View>
              <LoadingState label="Syncing workspace..." testID="loading-state" />
              <EmptyState
                title="No records"
                description="Add your first record to get started."
                testID="empty-state"
              />
              <ErrorState
                message="Request timed out"
                onRetry={() => retryCount.update((n) => n + 1)}
                testID="error-state"
              />
              <Caption testID="retry-count">{`Retries: ${retryCount()}`}</Caption>
              <Skeleton lines={3} testID="gallery-skeleton" />
              <DataState source={sampleData} testID="gallery-data-state">
                {(items) => <Body>{items().join(", ")}</Body>}
              </DataState>
            </Section>

            <Section title="Appearance & Motion" testID="appearance-section">
              <ThemePicker testID="gallery-theme-picker" />
              <View
                onPress={() => {}}
                class={`rounded-lg border border-border bg-card px-3 py-2 ${PRESS}`}
                testID="gallery-press"
              >
                <Caption>{`Base duration: ${ms("base")} ms`}</Caption>
              </View>
            </Section>

            <Section title="Dialogs" testID="dialogs-section">
              <GalleryDialogs ui={props.ui} />
            </Section>
          </View>
        </Scroll>
      </AppRoot>
    </AppRoot>
  );
}
