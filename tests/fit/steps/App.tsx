import { mount, signal, Text, View } from "nsh";
import { Dialog } from "nsh/base";

/** What there is to see, and when it came: each button brings three texts that simply stand there. */
const shown = signal<string[]>([]);
const asked = signal(false);
const bring = (name: string) => shown.set([...shown(), name]);
const WORDS: Record<string, string[]> = { late: ["Late one", "Late two", "Late three"], signs: ["\\n", "\\r", "\\t"], reset: ["Reset one", "Reset two", "Reset three"], now: ["Now one", "Now two", "Now three"] };

function Button(props: { name: string; press: () => void }) {
  return <View testID={props.name} onPress={props.press}><Text>{props.name}</Text></View>;
}

function App() {
  return (
    <View>
      <Button name="late" press={() => setTimeout(() => {
        // What an app writes into its log may look like anything.
        console.log("   loading more data");
        bring("late");
        console.log("── late: 3 items");
      }, 60)} />
      {["signs", "reset", "now"].map((name) => <Button name={name} press={() => bring(name)} />)}
      <Button name="ask" press={() => asked.set(true)} />
      <Dialog open={asked()} onOpenChange={() => asked.set(false)}><Text>Really?</Text></Dialog>
      {() => shown().map((name) => <View>{WORDS[name]!.map((word) => <Text>{word}</Text>)}</View>)}
    </View>
  );
}

mount(() => <App />);
