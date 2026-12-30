import { mount, signal, Text, View } from "nsh";
import { DataState } from "./ui/data-state";

const value = signal<string[] | undefined>(undefined);
const source = Object.assign(() => value(), { loading: () => value() === undefined, error: () => undefined, state: () => (value() === undefined ? ("pending" as const) : ("ready" as const)), refetch: () => undefined });

mount(() => (
  <View>
    <View testID="come" onPress={() => value.set(["One", "Two", "Three"])}><Text>Come</Text></View>
    {/* It is gone again while it still comes in. */}
    <View testID="flash" onPress={() => (value.set(["Four", "Five", "Six"]), void setTimeout(() => value.set([]), 80))}><Text>Flash</Text></View>
    <View testID="forget" onPress={() => value.set(undefined)}><Text>Forget</Text></View>
    <DataState source={source} empty={<View><Text>Nothing here</Text><Text>yet</Text><Text>at all</Text></View>}>
      {(rows) => <View>{() => rows().map((row) => <Text>{row}</Text>)}</View>}
    </DataState>
  </View>
));
