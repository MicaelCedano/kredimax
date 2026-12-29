import { Feedback } from "@/components/ui/feedback";
import { closedReason, formatInstantHour, type CashAccess } from "./hours";

/** Aviso para el empleado con horario. No muestra nada a quien no tiene límite. */
export function CashAccessNotice({ access, className = "mb-5" }: { access: CashAccess; className?: string }) {
  if (!access.limited) return null;
  if (access.open) return <Feedback className={className}>{access.extended ? "Tienes una prórroga: tu caja" : "Tu caja"} se cierra sola a las {access.until ? formatInstantHour(access.until) : "la hora de cierre"}</Feedback>;
  return <Feedback tone="warning" className={className}><b>{closedReason(access)}</b><br/>No puedes registrar pagos, iniciales ni reversos fuera de tu horario. Si hace falta cobrar, un administrador puede darte una prórroga con su llave.</Feedback>;
}
