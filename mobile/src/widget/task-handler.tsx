import type { WidgetTaskHandlerProps } from "react-native-android-widget";
import { ApiError, bootstrap, fetchEarnings, type Earnings } from "../api";
import { EarningsWidget } from "./EarningsWidget";

export const EARNINGS_WIDGET = "Ganancias";

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (props.widgetAction === "WIDGET_DELETED") return;
  const { width, height } = props.widgetInfo;
  let data: Earnings | undefined;
  let message: string | undefined;
  try {
    const { session } = await bootstrap();
    if (!session) message = "Abre Kredimax e inicia sesión para ver las ganancias.";
    else data = await fetchEarnings();
  } catch (error) {
    message = error instanceof ApiError && error.status === 403 ? "Tu usuario no tiene permiso para ver ganancias."
      : error instanceof ApiError && error.status === 401 ? "Tu sesión venció. Abre Kredimax e inicia sesión."
      : "Sin conexión. Toca para abrir la app.";
  }
  props.renderWidget(<EarningsWidget data={data} message={message} width={width} height={height} />);
}
