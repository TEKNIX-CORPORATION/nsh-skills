import { mount, signal, Text, View } from "nsh";
import { Enter } from "./ui/enter";
import { Media } from "./ui/media";

// The kit's own files are put into ui/ by the test.
const shown = signal(false);
const active = signal(true);
const name = signal("first");

mount(() => (
  <View>
    <View testID="show" onPress={() => shown.set(true)}><Text>Show</Text></View>
    <View testID="rename" onPress={() => name.set("second")}><Text>Rename</Text></View>
    <View testID="away" onPress={() => active.set(false)}><Text>Away</Text></View>
    {() => (shown() ? <View>{[-1, 0, 3, 11, 12, 900].map((index) => <Enter index={index}><Text>{`${name()} ${index}`}</Text></Enter>)}</View> : null)}
    <Media alt="Rain" video="https://pictures.test/a.mp4" active={active()} />
  </View>
));
