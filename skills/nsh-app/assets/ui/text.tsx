// From the nsh-app kit; this copy is yours to change.
import type { JSX } from "nsh";
import { Text } from "nsh";

/** Semantic tone variants supported by kit text components. */
export type TextTone = "default" | "muted" | "danger";

/** Shared props for typography blocks in the UI kit. */
export interface TextBlockProps {
  children?: JSX.Element;
  tone?: TextTone;
  selectable?: boolean;
  truncate?: boolean;
  /** Lines centred under each other, for blocks that stand in the middle of a place. */
  centered?: boolean;
  testID?: string;
}

const TONE_CLASSES: Record<TextTone, string> = {
  default: "text-foreground",
  muted: "text-muted-foreground",
  danger: "text-destructive",
};

function renderText(baseClass: string, props: TextBlockProps, isHeader: boolean) {
  const classes = () => {
    const tone = TONE_CLASSES[props.tone ?? "default"];
    const select = props.selectable === true ? "select-text" : props.selectable === false ? "select-none" : "";
    const wrap = props.truncate ? "min-w-0 shrink truncate" : "min-w-0 shrink";
    const align = props.centered ? "text-center" : "";
    return [baseClass, tone, select, wrap, align].filter(Boolean).join(" ");
  };
  return (
    <Text
      testID={props.testID}
      role={isHeader ? "header" : undefined}
      class={classes()}
    >
      {props.children}
    </Text>
  );
}

/** Screen or dialog heading. Uses generous line height for stacked diacritics. */
export function Title(props: TextBlockProps) {
  return renderText("text-2xl font-semibold leading-9", props, true);
}

/** Heading of a section inside a screen, between the screen's title and the labels in it. */
export function Heading(props: TextBlockProps) {
  return renderText("text-base font-semibold leading-7", props, true);
}

/** Primary body copy. */
export function Body(props: TextBlockProps) {
  return renderText("text-sm font-normal leading-6", props, false);
}

/** Form label, row title, or section heading. */
export function Label(props: TextBlockProps) {
  return renderText("text-sm font-medium leading-6", props, false);
}

/** Secondary hint, error line, or metadata caption. */
export function Caption(props: TextBlockProps) {
  return renderText("text-xs font-normal leading-5", props, false);
}

/** Numeric value formatted with tabular figures for alignment. */
export function Figure(props: TextBlockProps) {
  return renderText("text-lg font-semibold leading-7 tabular-nums", props, false);
}
