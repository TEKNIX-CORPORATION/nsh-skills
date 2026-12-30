import { Animated, createAnimatedValue, LayoutAnimation, mount, signal, Text, View } from "nsh";

/** Eight texts come up with each button, each time in another one of the ways in which NSH moves something. */
const at = signal("");
const x = createAnimatedValue(0);
const seen = createAnimatedValue(1);
const twice = Animated.loop(Animated.timing(seen, { toValue: 0.2, duration: 100 }), { iterations: 2 });
const eight = (name: string) => Array.from({ length: 8 }, (_, index) => <Text>{`${name} ${index}`}</Text>);
const IN_BOX = ["timing", "spring", "loop", "reset", "carried"];

function Button(props: { name: string; press?: () => void }) {
  return <View testID={props.name} onPress={() => { props.press?.(); at.set(props.name); }}><Text>{props.name}</Text></View>;
}

/** Hidden when it is made, and shown from the next frame on. */
function Late() {
  const on = signal(false);
  requestAnimationFrame(() => on.set(true));
  return <View class={on() ? "opacity-100 transition duration-150" : "opacity-0 transition duration-150"}>{eight("late")}</View>;
}

function App() {
  return (
    <View>
      <Button name="timing" press={() => x.timing(90, { duration: 150 })} />
      <Button name="spring" press={() => x.spring(50, { stiffness: 900, damping: 60 })} />
      <Button name="loop" press={() => twice.start()} />
      <Button name="reset" press={() => { twice.start(); twice.reset(); }} />
      <Button name="update" press={() => LayoutAnimation.configureNext({ duration: 150, update: { type: "easeInEaseOut" } })} />
      {["panel", "card", "bounds", "bounce", "late", "carried", "quiet"].map((name) => <Button name={name} />)}
      <Button name="soon" press={() => setTimeout(() => { x.timing(9, { duration: 600 }); at.set("begun"); }, 150)} />
      {() => (at() === "begun" ? <Text>begun</Text> : null)}
      <View style={{ translate: [x, 0], opacity: seen }}>{() => (IN_BOX.includes(at()) ? eight(at()) : null)}</View>
      <View class={at() === "panel" ? "opacity-100 transition duration-150" : "opacity-0 transition duration-150"}>{() => (at() === "panel" ? eight("panel") : null)}</View>
      {() => (at() === "card" ? <View sharedElement="card" style={{ height: 90 }}>{eight("card")}</View> : <View sharedElement="card" style={{ height: 9 }} />)}
      {() => (at() === "bounds" ? <View sharedBounds="bounds" style={{ height: 90 }}>{eight("bounds")}</View> : <View sharedBounds="bounds" style={{ height: 9 }} />)}
      {() => (at() === "bounce" ? <View style={{ animationName: "bounce", animationDuration: 150, animationIterationCount: 1 }}>{eight("bounce")}</View> : null)}
      {() => (["update", "quiet"].includes(at()) ? <View>{eight(at())}</View> : null)}
      {() => (at() === "late" ? <Late /> : null)}
    </View>
  );
}

mount(() => <App />);
