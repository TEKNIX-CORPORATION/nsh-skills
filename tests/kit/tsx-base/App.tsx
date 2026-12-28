import { mount } from "nsh";
import * as ui from "./src/ui";
import { Gallery } from "../shared/Gallery";

export function App() {
  return <Gallery ui={ui} />;
}

mount(App);
