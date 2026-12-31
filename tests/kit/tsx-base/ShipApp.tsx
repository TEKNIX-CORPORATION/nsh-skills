import { mount } from "nsh";
import * as ui from "./src/ui";
import { Ship } from "../shared/Ship";

mount(() => <Ship ui={ui} />);
