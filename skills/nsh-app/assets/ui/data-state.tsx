// From the nsh-app kit; this copy is yours to change.
import type { JSX, ResourceState } from "nsh";
import { computed, Scroll, View } from "nsh";
import { Button, Icon } from "./primitives";
import { EmptyState, ErrorState, Skeleton } from "./states";
import { Caption } from "./text";
import { WORDS } from "./words";

/** Minimal resource interface required by DataState. */
export interface DataSource<T> {
  (): T | undefined;
  /** True from the moment `refetch()` was called, as a resource of NSH has it: this is what keeps a second press from asking twice. */
  loading(): boolean;
  error(): unknown;
  state(): ResourceState;
  refetch(): void;
}

export interface DataStateProps<T> {
  source: DataSource<T>;
  children: (value: () => T) => JSX.Element;
  isEmpty?: (value: T) => boolean;
  empty?: JSX.Element;
  loading?: JSX.Element;
  errorMessage?: (error: unknown) => string;
  /** For the box around it, such as "min-h-0 flex-1" when what it shows scrolls. */
  class?: string;
  testID?: string;
}

function defaultIsEmpty<T>(value: T): boolean {
  return Array.isArray(value) && value.length === 0;
}

/** Renders loading, empty, error, refresh-error, or data states for an NSH resource. */
export function DataState<T>(props: DataStateProps<T>) {
  // Loaded, and nothing came: that is empty, too, and not a screen with nothing on it.
  const hasValue = computed(() => props.source() !== undefined && props.source() !== null);
  const definedValue = computed<T | undefined>((prev: T | undefined) => {
    const current = props.source();
    if (current !== undefined && current !== null) {
      return current;
    }
    return prev;
  });

  const valueIsEmpty = computed(() => {
    if (!hasValue()) {
      return false;
    }
    const checkEmpty = props.isEmpty ?? defaultIsEmpty;
    return checkEmpty(props.source() as T);
  });

  // Every state ends up in exactly one of these four, whatever the source calls it.
  const failed = computed(() => props.source.state() === "errored");
  const showLoading = computed(() => !hasValue() && props.source.loading());
  const showInitialError = computed(() => !hasValue() && !props.source.loading() && failed());
  const showContent = computed(() => hasValue() && !valueIsEmpty());
  const showEmpty = computed(() => !showLoading() && !showInitialError() && !showContent());
  const showRefreshNotice = computed(() => hasValue() && failed());

  const errorText = () => {
    const err = props.source.error();
    if (props.errorMessage) {
      return props.errorMessage(err);
    }
    return WORDS.loadFailed;
  };

  const handleRetry = () => {
    if (props.source.loading()) {
      return;
    }
    props.source.refetch();
  };

  const valueAccessor = () => definedValue() as T;

  return (
    <View testID={props.testID} class={props.class ? `w-full gap-3 ${props.class}` : "w-full gap-3"}>
      <If when={showRefreshNotice()}>
        <View
          role="alert"
          testID={props.testID ? `${props.testID}-notice` : undefined}
          class="w-full flex-row flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2"
        >
          <View class="min-w-0 flex-1 flex-row items-center gap-2">
            <Icon name="alert" size="sm" tone="danger" />
            <Caption tone="danger">{errorText()}</Caption>
          </View>
          <Button
            variant="secondary"
            size="sm"
            onPress={handleRetry}
            testID={props.testID ? `${props.testID}-retry` : undefined}
          >
            {WORDS.retry}
          </Button>
        </View>
      </If>

      {/* With large text in a low window a message is higher than its place, and the way to try again is at its end. */}
      <If when={!showContent()}>
        <Scroll class="min-h-0 w-full shrink">
          <If when={showLoading()}>
            {props.loading ?? (
              <View
                role="status"
                accessibilityLabel={WORDS.busy}
                accessibilityState={{ busy: true }}
                class="w-full"
              >
                <Skeleton lines={3} />
              </View>
            )}
          </If>

          <If when={showInitialError()}>
            <ErrorState
              message={errorText()}
              onRetry={handleRetry}
              testID={props.testID ? `${props.testID}-error` : undefined}
            />
          </If>

          <If when={showEmpty()}>
            {props.empty ?? <EmptyState title={WORDS.empty} />}
          </If>
        </Scroll>
      </If>

      <If when={showContent()}>
        {props.children(valueAccessor)}
      </If>
    </View>
  );
}
