import { registerRootComponent } from "expo";
import "./src/background"; // define la tarea de revisión antes de montar la app
import App from "./App";

registerRootComponent(App);
