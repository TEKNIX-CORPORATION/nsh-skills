import { createMotion, mount, reservedRegions, Scroll, Text, View, windowSize } from "nsh";

const Button = (props: { id: string; name: string; width: string }) => (
  <View testID={props.id} role="button" onPress={() => {}} class={`h-[44px] shrink-0 items-center justify-center rounded-md bg-primary ${props.width}`}>
    <Text class="text-sm text-primary-foreground">{props.name}</Text>
  </View>
);

/** How far a column has to begin on the right to be clear of the fold, where there is one. */
const beyondFold = () => {
  const fold = reservedRegions().find((region) => region.kind === "division");
  return fold ? fold.bounds.origin.x + fold.bounds.size.width : 0;
};

// Mistakes, each of them only on one kind of screen, by the testID the measuring has to name.
function Wrong() {
  return (
    <>
      <View class="flex-row justify-center">
        <Button id="wrong-fold" name="Save" width="w-[60px]" />
      </View>
      {() =>
        windowSize().height < 400 && windowSize().width < 400 ? (
          <View testID="wrong-cover" class="h-[420px] shrink-0">
            <Text class="mt-auto text-sm text-foreground">Below the edge</Text>
          </View>
        ) : null
      }
      {() =>
        windowSize().width >= 1024 ? (
          <View testID="wrong-upright" class="w-[1200px] shrink-0">
            <Text class="ml-auto text-sm text-foreground">Beyond the edge</Text>
          </View>
        ) : null
      }
    </>
  );
}

// What crosses the fold and may, or steps aside for it.
function Right() {
  return (
    <>
      <View testID="right-wide" role="button" onPress={() => {}} class="h-[44px] justify-center bg-muted">
        <Text class="text-sm text-foreground">All of it</Text>
      </View>
      <View testID="right-beside" style={{ paddingLeft: beyondFold() }} class="flex-row">
        <Button id="right-aside" name="Go" width="w-[60px]" />
      </View>
      <Scroll horizontal testID="right-chips" class="h-[44px] shrink-0">
        <View class="flex-row">
          {Array.from({ length: 30 }, (_, at) => (
            <Button id={`chip-${at}`} name={`${at}`} width="w-[44px]" />
          ))}
        </View>
      </Scroll>
    </>
  );
}

function App() {
  const page = createMotion({ enter: "fadeIn" });
  return (
    <View testID="page" class="flex-1 bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]" style={page.style}>
      <Right />
      <Wrong />
    </View>
  );
}

mount(() => <App />);
