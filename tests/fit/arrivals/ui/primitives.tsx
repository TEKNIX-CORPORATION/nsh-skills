// Stands in for the parts of a base that the blocks of the kit are made of: only how they move is looked at here.
import { Text, View } from "nsh";
export const Button = (props: any) => <View testID={props.testID} onPress={props.onPress}><Text>{props.children}</Text></View>;
export const Icon = () => <View />;
export const Spinner = Icon;
