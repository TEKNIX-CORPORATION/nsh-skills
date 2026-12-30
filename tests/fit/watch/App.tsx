import { mount, Text, View } from "nsh";

// It comes up at once, which no size makes better or worse.
function App() {
  return (
    <View testID="page" class="flex-1 items-center justify-center bg-background">
      <Text testID="right-figure" class="text-2xl text-foreground">72</Text>
      <View testID="wrong-row" class="flex-row gap-2">
        {["Start", "Stop", "Lap", "Off"].map((name) => (
          <View testID={name.toLowerCase()} role="button" onPress={() => {}} class="h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full bg-muted">
            <Text class="text-xs text-foreground">{name}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

mount(() => <App />);
