// From the nsh-app kit; this copy is yours to change.
import { View } from "nsh";
import { Button, IconButton } from "./primitives";
import { Body, Caption, Figure } from "./text";
import { WORDS } from "./words";

/** Props for {@link Insight}. */
export interface InsightProps {
  title: string;
  figure?: string;
  source?: string;
  at?: string;
  action?: { label: string; onPress: () => void };
  onDismiss?: () => void;
  testID?: string;
}

/** Quiet card presenting a single AI finding with its figure, provenance, and optional action. */
export function Insight(props: InsightProps) {
  const meta = () => {
    const parts: string[] = [];
    if (props.source) {
      parts.push(props.source);
    }
    if (props.at) {
      parts.push(props.at);
    }
    return parts.join(" · ");
  };

  return (
    <View
      testID={props.testID}
      class="w-full gap-2.5 rounded-2xl border border-border/60 bg-card p-4"
    >
      <View class="w-full flex-row items-center justify-between gap-2">
        <Caption tone="muted" testID={props.testID ? `${props.testID}-badge` : undefined}>
          {WORDS.ai}
        </Caption>
        <If when={Boolean(props.onDismiss)}>
          <IconButton
            icon="close"
            label={WORDS.close}
            onPress={() => props.onDismiss?.()}
            testID={props.testID ? `${props.testID}-dismiss` : undefined}
          />
        </If>
      </View>

      <View class="w-full min-w-0 gap-1.5">
        <Body testID={props.testID ? `${props.testID}-title` : undefined}>
          {props.title}
        </Body>
        <If when={Boolean(props.figure)}>
          <Figure testID={props.testID ? `${props.testID}-figure` : undefined}>
            {props.figure}
          </Figure>
        </If>
        <If when={meta().length > 0}>
          <Caption tone="muted" testID={props.testID ? `${props.testID}-meta` : undefined}>
            {meta()}
          </Caption>
        </If>
      </View>

      <If when={Boolean(props.action)}>
        <View class="w-full flex-row flex-wrap items-center pt-0.5">
          <Button
            variant="secondary"
            onPress={() => props.action?.onPress()}
            testID={props.testID ? `${props.testID}-action` : undefined}
          >
            {props.action?.label ?? ""}
          </Button>
        </View>
      </If>
    </View>
  );
}
