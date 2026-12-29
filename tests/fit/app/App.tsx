import { mount, Scroll, signal, Text, View, windowSize } from "nsh";
import { Dialog } from "nsh/base";

const rows = Array.from({ length: 40 }, (_, at) => `Row ${at + 1} says something that is long enough to need two lines`);

// Mistakes, by the testID the measuring has to name.
function Wrong() {
  return (
    <>
      <View testID="wrong-tabs" class="flex-row gap-2">
        {["Everything", "Finished", "Failed", "Unknown"].map((name) => (
          <View class="w-[110px] shrink-0 rounded-md border border-border px-3 py-1">
            <Text class="text-sm text-foreground">{name}</Text>
          </View>
        ))}
      </View>
      <View testID="wrong-title" class="h-[24px] w-[150px]">
        <Text class="shrink-0 whitespace-nowrap text-base font-semibold text-foreground">Automation tools</Text>
      </View>
    </>
  );
}

// What looks like a mistake to a careless reader and is none.
function Right(props: { open: () => boolean }) {
  return (
    <>
      <View testID="right-badge" class="h-[36px] w-[36px] rounded-full bg-muted">
        <View class="absolute -right-2 -top-2 h-[18px] w-[18px] items-center justify-center rounded-full bg-primary">
          <Text class="text-[10px] text-primary-foreground">3</Text>
        </View>
      </View>
      <View testID="right-short" class="w-[120px]">
        <Text class="truncate text-sm text-foreground">A long name that is shortened with three dots</Text>
      </View>
      <View testID="right-wraps" class="flex-row flex-wrap gap-2">
        {["One", "Two", "Three", "Four", "Five"].map((name) => (
          <Text class="w-[100px] text-sm text-foreground">{name}</Text>
        ))}
      </View>
      <View class="absolute -right-[120px] -top-[120px] h-[240px] w-[240px] rounded-full bg-muted" />
      <Scroll testID="right-list" class="min-h-0 flex-1">
        {rows.map((row, at) => (
          <View testID={`row-${at}`} class="py-1">
            <Text class="text-sm text-foreground">{row}</Text>
          </View>
        ))}
      </Scroll>
      <Dialog open={props.open()} class="m-4 rounded-lg bg-card p-4">
        <Text testID="right-dialog" class="text-sm text-card-foreground">Are you sure?</Text>
      </Dialog>
    </>
  );
}

// Only in a window of a width that nobody measures at by default, and only a while after a press.
function Between() {
  const late = signal(false);
  return (
    <View>
      <View testID="more" role="button" onPress={() => setTimeout(() => late.set(true), 150)}>
        <Text class="text-sm text-foreground">More</Text>
      </View>
      {late() && (
        <View testID="wrong-late" class="w-[600px] shrink-0">
          <Text class="text-sm text-foreground">Late</Text>
        </View>
      )}
    </View>
  );
}

function App() {
  const open = signal(false);
  const wrong = signal(false);
  const between = () => windowSize().width > 410 && windowSize().width < 470;
  return (
    <View testID="page" class="flex-1 gap-2 bg-background p-3">
      <View class="flex-row flex-wrap gap-2">
        <View testID="ask" role="button" onPress={() => open.set(true)}>
          <Text class="text-sm text-foreground">Ask</Text>
        </View>
        <View testID="next" role="button" onPress={() => wrong.set(true)}>
          <Text class="text-sm text-foreground">Next</Text>
        </View>
      </View>
      {between() && <Between />}
      {wrong() ? <Wrong /> : <Right open={open} />}
    </View>
  );
}

mount(App);
