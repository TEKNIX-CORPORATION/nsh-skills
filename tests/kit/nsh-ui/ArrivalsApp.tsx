import { mount } from "nsh";
import * as ui from "./src/ui";
import { Arrivals } from "../shared/Arrivals";

mount(() => <Arrivals ui={ui} />);
