import { View } from "nsh";
import { Body, Label } from "./text";

export interface FactsProps {
  facts: readonly (readonly [name: string, value: string])[];
  testID?: string;
}

/** What is known of one thing, name by name, on ruled lines like a freight bill. */
export function Facts(props: FactsProps) {
  return (
    <View testID={props.testID} class="w-full">
      <Each of={[...props.facts]} key={([name]) => name}>
        {(fact) => (
          <View class="w-full flex-row flex-wrap items-baseline justify-between gap-x-4 border-b border-border py-2.5">
            <Body tone="muted">{fact()[0]}</Body>
            <Label>{fact()[1]}</Label>
          </View>
        )}
      </Each>
    </View>
  );
}
