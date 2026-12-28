import { mount } from "nsh";
import * as ui from "./src/ui";
import { Edges } from "../shared/Edges";

mount(() => <Edges ui={ui} />);
