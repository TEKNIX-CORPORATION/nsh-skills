import { type ImageAsset, View } from "nsh";
import { Media } from "./media";
import { Caption } from "./text";

export interface PhotoProps {
  image: ImageAsset;
  /** What it shows, for people who cannot see it. */
  alt: string;
  /** When and where it was taken, below it. */
  note: string;
  testID?: string;
}

/** A photograph for the record: wide, as it was taken, and what there is to say of it on the paper below. */
export function Photo(props: PhotoProps) {
  return (
    <View testID={props.testID} class="w-full gap-2">
      <Media image={props.image} alt={props.alt} ratio={21 / 10} class="rounded-xl" />
      <Caption tone="muted">{props.note}</Caption>
    </View>
  );
}
