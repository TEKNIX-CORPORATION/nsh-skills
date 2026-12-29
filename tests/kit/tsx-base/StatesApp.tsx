import { mount } from "nsh";
import * as ui from "./src/ui";
import { States } from "../shared/States";

mount(() => <States ui={ui} />);
