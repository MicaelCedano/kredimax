import { registerRootComponent } from "expo";
import "./src/background"; // define la tarea de revisión antes de montar la app
import App from "./App";
import { registerEarningsWidget } from "./src/widget/task-handler";

registerRootComponent(App);
registerEarningsWidget();
