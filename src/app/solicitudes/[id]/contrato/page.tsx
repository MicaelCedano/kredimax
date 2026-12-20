import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { centsToDecimal, decimalToCents, formatDop } from "@/lib/format-money";
import { loadHandoverContext } from "@/modules/financing/handover-context.server";
import clauses from "@/modules/financing/contract-clauses.json";
import { LATE_FEE_CLAUSE_TOKEN, lateFeeClause } from "@/modules/financing/late-fee-clause";

export const metadata = { title: "Contrato de financiamiento | KrediMax", robots: { index: false, follow: false } };

const BLANK = "[__________]";
const dmy = (iso?: string | null) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? ""); return m ? `${m[3]}/${m[2]}/${m[1]}` : "[____/____/________]"; };

const UNITS = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve", "treinta", "treinta y uno"];
const TENS = ["", "", "veinte", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const lowNumberWords = (n: number) => n <= 31 ? UNITS[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` y ${UNITS[n % 10]}` : ""}`;
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
// Fecha de emisión del contrato (hoy, hora de República Dominicana).
function issueDateText(now = new Date()) {
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" }).format(now).split("-").map(Number);
  const yearWords = year >= 2000 && year < 2100 ? `dos mil${year > 2000 ? ` ${lowNumberWords(year - 2000)}` : ""}` : String(year);
  return `a los ${day} (${lowNumberWords(day)}) días del mes de ${MONTHS[month - 1]} del año ${yearWords} (${year})`;
}

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getTenantAccess("financing.read");
  if (!access.ok) { if (access.reason === "unauthenticated") redirect("/login"); notFound(); }
  const context = await loadHandoverContext(id, access);
  if (!context) notFound();
  const { customer, loan, contract, quote } = context;
  const { data: lateFeePolicy, error: lateFeePolicyError } = await access.supabase.from("financing_settings").select("late_fee_enabled,late_fee_percent,late_fee_grace_days,late_fee_model").eq("tenant_id", access.membership.tenant_id).maybeSingle();
  if (lateFeePolicyError) throw new Error("No se pudo cargar la política de mora para generar el contrato.");
  const lateFeeText = lateFeeClause(lateFeePolicy);
  const field = (value?: string | null) => value?.trim() || BLANK;
  const money = (value?: string | null) => { if (value == null) return BLANK; try { return formatDop(value); } catch { return BLANK; } };
  const charges = (() => { try { return quote.legalExpenses == null && quote.proposedAdjustment == null ? null : formatDop(centsToDecimal(decimalToCents(quote.legalExpenses ?? "0") + decimalToCents(quote.proposedAdjustment ?? "0"))); } catch { return null; } })();
  const unit = quote.frequency === "fortnightly" ? "quincenales" : quote.frequency === "monthly" ? "mensuales" : "";
  const dueText = quote.frequency === "fortnightly"
    ? `cada 15 días, desde el ${dmy(quote.firstInstallmentDate)} hasta el ${dmy(quote.finalDueDate)}`
    : quote.firstInstallmentDate ? `día ${Number(quote.firstInstallmentDate.slice(8, 10))} de cada mes${Number(quote.firstInstallmentDate.slice(8, 10)) > 28 ? " (en los meses más cortos, el último día del mes)" : ""}, hasta el ${dmy(quote.finalDueDate)}` : "[____]";
  const installmentText = (() => {
    try {
      const groups = new Map<string, number>();
      for (const row of quote.schedule ?? []) { const key = formatDop(row.amount); groups.set(key, (groups.get(key) ?? 0) + 1); }
      if (groups.size === 0) return money(quote.fixedInstallment);
      if (groups.size === 1) return [...groups.keys()][0];
      return [...groups].map(([amount, count]) => `${count} de ${amount}`).join(" y ");
    } catch { return money(quote.fixedInstallment); }
  })();
  const rows: [string, React.ReactNode][] = [
    ["Precio de contado, impuestos incluidos", money(loan.sale_price)], ["Inicial", money(loan.down_payment)], ["Capital financiado", money(loan.principal)],
    ["Tasa de interés anual fija", quote.annualRatePercent != null ? `${quote.annualRatePercent} %` : "[____] %"],
    ["Cargos administrativos y gastos cierre", charges ?? BLANK], ["Monto total a pagar", money(quote.totalCustomerPays)],
    ["Número y periodicidad de cuotas", `${quote.installmentCount ?? "[________]"} cuotas ${unit || "[________]"}`],
    ["Plazo del financiamiento", quote.termMonths != null ? `${quote.termMonths} meses` : "[____] meses"],
    ["Monto de cada cuota", installmentText], ["Fecha de la primera cuota", dmy(quote.firstInstallmentDate)],
    ["Día de vencimiento", dueText],
  ];
  const lines = (items: [string, string][]) => items.map(([label, value]) => <p key={label} className="mt-1"><b>{label}:</b> {value}</p>);
  return <main id="main-content" className="mx-auto max-w-4xl px-4 py-6 sm:p-8">
    <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden"><Link href={`/solicitudes/${id}/entrega`} className="km-secondary">Volver a preparar entrega</Link><PrintButton/><span className="text-xs text-muted">Contrato {contract.contract_number}. Imprime y firma; no acredita firma, pago ni entrega.</span></div>
    <article className="km-document rounded-xl border border-line p-5 text-sm leading-7 sm:p-10">
      <h1 className="text-center text-lg font-bold">CONTRATO DE FINANCIAMIENTO DE EQUIPO MÓVIL</h1>
      <p className="mt-5">Entre: KREDIMAX, sociedad comercial organizada conforme a las leyes de la República Dominicana, con domicilio social en Calle Duarte, esquina Dr. Teófilo Ferry #54, La Romana, República Dominicana, disponible en el teléfono (829) 266-0404 y correo electrónico kredimaxrd@gmail.com, en lo adelante, “LA COMPAÑÍA”; y la persona identificada a continuación, en lo adelante, “EL CLIENTE”. Ambas serán denominadas conjuntamente “LAS PARTES”.</p>
      <h2 className="mt-6 text-center font-bold">DATOS DEL CLIENTE:</h2>
      {lines([["Nombres y apellidos", field(customer.full_name)], ["Cédula/Pasaporte", field(customer.identity_number)], ["Teléfono", field(customer.phone)], ["Correo electrónico", field(customer.email)], ["Dirección", field(customer.address)], ["Sector / Ciudad o municipio", field(customer.sector)], ["Referencia que le quede cerca", field(customer.home_reference)]])}
      <h2 className="mt-6 text-center font-bold">DIRECCIÓN DE FACTURACIÓN:</h2>
      {lines([["Dirección", "Calle Duarte, esquina Dr. Teófilo Ferry #54"], ["Sector / Ciudad", "La Romana"]])}
      <h2 className="mt-6 text-center font-bold">DATOS DEL EQUIPO:</h2>
      <p className="mt-1"><b>Marca:</b> {field(quote.device?.brand)} <b>Modelo:</b> {field(quote.device?.model)}</p>
      <p className="mt-1"><b>IMEI/Serie:</b> {field(quote.device?.imei || quote.device?.serialNumber)} <b>Estado:</b> {quote.device?.condition === "new" ? "Nuevo" : quote.device?.condition === "used" ? "Usado certificado" : "[Nuevo / Usado certificado]"}</p>
      <h2 className="mt-6 text-center font-bold">DATOS DEL FINANCIAMIENTO:</h2>
      <table className="mt-2 w-full border-collapse text-left"><thead><tr><th className="border border-line p-1">Concepto</th><th className="border border-line p-1">Valor</th></tr></thead><tbody>{rows.map(([label, value]) => <tr key={label}><td className="border border-line p-1 font-medium">{label}</td><td className="border border-line p-1">{value}</td></tr>)}</tbody></table>
      <h2 className="mt-6 text-center font-bold">CLÁUSULAS:</h2>
      <p className="mt-3">1. Objeto y entrega. 1.1. LA COMPAÑÍA vende y financia a EL CLIENTE el equipo descrito en la sección “DATOS DEL EQUIPO”, para su uso como destinatario final. 1.2. EL CLIENTE declara haber recibido el equipo y sus accesorios en condiciones satisfactorias. 1.3. La entrega no limita los derechos derivados de defectos, vicios y garantía limitada.</p>
      {clauses.map((clause, index) => <p className="mt-3" key={index}>{clause.replace(LATE_FEE_CLAUSE_TOKEN, lateFeeText)}</p>)}
      <p className="mt-6">Hecho y firmado, libre, voluntariamente y de buena fe, en tres (3) originales de un mismo tenor y efecto, para cada una de las partes y para el registro correspondiente. En la ciudad, municipio y provincia de La Romana, República Dominicana, {issueDateText()}.</p>
      <div className="mt-12 grid grid-cols-2 gap-8"><p>__________________________________<br/>POR LA COMPAÑÍA<br/>Nombre: KREDIMAX</p><p>__________________________________<br/>EL CLIENTE<br/>Nombre: {field(customer.full_name)}<br/>Cédula/Pasaporte: {field(customer.identity_number)}</p></div>
      <p className="mt-8">Aceptación específica de las cláusulas 21 (bloqueo remoto MDM), 22 (prohibición de manipulación del equipo) y 23 (responsabilidad del cliente y descargo): EL CLIENTE confirma que se le explicaron y las acepta. MDM instalado y activo en el equipo: [__] sí. Iniciales de EL CLIENTE: ________</p>
      <p className="mt-6">Constancia de entrega de documentos: EL CLIENTE declara haber recibido: [__] contrato; [__] factura; [__] condiciones de garantía; [__] acta de entrega.</p>
    </article>
  </main>;
}
