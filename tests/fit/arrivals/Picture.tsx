import type { ImageAsset } from "nsh";
import { mount, signal, Text, View } from "nsh";
import { Media } from "./ui/media";

// The bare address of a picture, and the same one as it is when it is imported.
const url = "https://pictures.test/one.png";
const picture = signal<string | ImageAsset>(url);

mount(() => (
  <View>
    <View testID="import" onPress={() => picture.set({ url, size: { width: 16, height: 9 } })}><Text>Import</Text></View>
    <Media alt="A boat" image={picture()} />
  </View>
));
