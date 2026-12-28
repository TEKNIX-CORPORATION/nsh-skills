import { registerActionTests } from "../shared/tests-actions";
import { registerCoreTests } from "../shared/tests-core";
import { registerFormTests } from "../shared/tests-forms";

registerCoreTests("./App.tsx");
registerFormTests("./App.tsx");
registerActionTests("./App.tsx");
