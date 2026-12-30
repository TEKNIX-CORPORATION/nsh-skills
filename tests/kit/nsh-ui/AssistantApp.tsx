import { mount } from "nsh";
import * as ui from "./src/ui";
import { Assistant } from "../shared/Assistant";

mount(() => <Assistant ui={ui} />);
