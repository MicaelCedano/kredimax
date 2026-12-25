import { requestWidgetUpdate, type WidgetTaskHandlerProps } from "react-native-android-widget";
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
    if (!session) message = "Abre Kredimax ADM e inicia sesión para ver las ganancias.";
    else data = await fetchEarnings();
  } catch (error) {
    message = error instanceof ApiError && error.status === 403 ? "Tu usuario no tiene permiso para ver ganancias."
      : error instanceof ApiError && error.status === 401 ? "Tu sesión venció. Abre Kredimax ADM e inicia sesión."
      : "Sin conexión. Toca para abrir la app.";
  }
  try { props.renderWidget(<EarningsWidget data={data} message={message} width={width} height={height} />); }
  catch { props.renderWidget(<EarningsWidget message="Toca para abrir Kredimax ADM." width={width} height={height} />); }
}

/** Vuelve a dibujar el widget ya (p. ej. al cerrar sesión, para no dejar cifras visibles en la pantalla de inicio). */
export async function refreshEarningsWidget() {
  try {
    await requestWidgetUpdate({
      widgetName: EARNINGS_WIDGET,
      renderWidget: async ({ width, height }) => {
        const { session } = await bootstrap();
        if (!session) return <EarningsWidget message="Abre Kredimax ADM e inicia sesión para ver las ganancias." width={width} height={height} />;
        try { return <EarningsWidget data={await fetchEarnings()} width={width} height={height} />; }
        catch { return <EarningsWidget message="Sin conexión. Toca para abrir la app." width={width} height={height} />; }
      },
    });
  } catch { /* el widget se actualiza en su próximo ciclo */ }
}
