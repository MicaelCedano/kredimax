import { registerWidgetTaskHandler, requestWidgetUpdate, type WidgetTaskHandlerProps } from "react-native-android-widget";
import { ApiError, bootstrap, fetchEarnings, type Earnings } from "../api";
import { loadWidgetData, saveWidgetData } from "../storage";
import { EarningsWidget } from "./EarningsWidget";

export const EARNINGS_WIDGET = "Ganancias";

const SIGN_IN = "Abre Kredimax ADM e inicia sesión para ver las ganancias.";
type WidgetContent = { data?: Earnings; message?: string; stale?: boolean };

async function loadContent(): Promise<WidgetContent> {
  try {
    const { session } = await bootstrap();
    if (!session) return { message: SIGN_IN };
    const data = await fetchEarnings();
    if (!(await bootstrap()).session) return { message: SIGN_IN }; // cerró sesión mientras cargaba
    await saveWidgetData(data);
    return { data };
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) return { message: "Tu usuario no tiene permiso para ver ganancias." };
    if (error instanceof ApiError && error.status === 401) return { message: "Tu sesión venció. Abre Kredimax ADM e inicia sesión." };
    const last = await loadWidgetData<Earnings>();
    return last ? { data: last, stale: true } : { message: "Sin conexión. Toca para abrir la app." };
  }
}

async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (props.widgetAction === "WIDGET_DELETED") return;
  const { width, height } = props.widgetInfo;
  const content = await loadContent();
  try { props.renderWidget(<EarningsWidget {...content} width={width} height={height} />); }
  catch { props.renderWidget(<EarningsWidget message="Toca para abrir Kredimax ADM." width={width} height={height} />); }
}

export function registerEarningsWidget() { registerWidgetTaskHandler(widgetTaskHandler); }

/** Vuelve a dibujar el widget ya: al entrar o abrir la app, y al cerrar sesión para no dejar cifras en la pantalla de inicio. */
export async function refreshEarningsWidget() {
  try {
    let content: Promise<WidgetContent> | undefined; // una sola consulta aunque haya varios widgets, y ninguna si no hay
    await requestWidgetUpdate({
      widgetName: EARNINGS_WIDGET,
      renderWidget: async ({ width, height }) => <EarningsWidget {...await (content ??= loadContent())} width={width} height={height} />,
    });
  } catch { /* el widget se actualiza en su próximo ciclo */ }
}
