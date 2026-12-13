import { registerRootComponent } from "expo";
import { registerWidgetTaskHandler } from "react-native-android-widget";
import "./src/background"; // define la tarea de revisión antes de montar la app
import App from "./App";
import { widgetTaskHandler } from "./src/widget/task-handler";

registerRootComponent(App);
registerWidgetTaskHandler(widgetTaskHandler);
