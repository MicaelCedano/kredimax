import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { centsToDecimal, decimalToCents, formatDop } from "@/lib/format-money";
import { loadHandoverContext } from "@/modules/financing/handover-context.server";
import clauses from "@/modules/financing/contract-clauses.json";

export const metadata = { title: "Contrato de financiamiento | KrediMax", robots: { index: false, follow: false } };

const BLANK = "[__________]";
const dmy = (iso?: string | null) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? ""); return m ? `${m[3]}/${m[2]}/${m[1]}` : "[____/____/________]"; };

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getTenantAccess("financing.read");
  if (!access.ok) { if (access.reason === "unauthenticated") redirect("/login"); notFound(); }
  const context = await loadHandoverContext(id, access);
  if (!context) notFound();
  const { customer, loan, contract, quote } = context;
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
  const termChoices = [6, 12, 18, 24];
  if (quote.termMonths != null && !termChoices.includes(quote.termMonths)) termChoices.push(quote.termMonths);
  const rows: [string, React.ReactNode][] = [
    ["Precio de contado, impuestos incluidos", money(loan.sale_price)], ["Inicial", money(loan.down_payment)], ["Capital financiado", money(loan.principal)],
    ["Tasa de interés anual fija", quote.annualRatePercent != null ? `${quote.annualRatePercent} %` : "[____] %"],
    ["Cargos administrativos y gastos cierre", charges ?? BLANK], ["Monto total a pagar", money(quote.totalCustomerPays)],
    ["Número y periodicidad de cuotas", `${quote.installmentCount ?? "[________]"} cuotas ${unit || "[________]"}`],
    ["Plazo Financiamiento", <span key="t">{termChoices.map((m) => <span key={m} className="mr-4 whitespace-nowrap">[{quote.termMonths === m ? "X" : "__"}] {m} meses</span>)}</span>],
    ["Monto de cada cuota", installmentText], ["Fecha de la primera cuota", dmy(quote.firstInstallmentDate)],
    ["Día de vencimiento", dueText], ["Cargo por mora", "Sin cargo por mora"],
  ];
  const lines = (items: [string, string][]) => items.map(([label, value]) => <p key={label} className="mt-1"><b>{label}:</b> {value}</p>);
  return <main id="main-content" className="mx-auto max-w-4xl px-4 py-6 sm:p-8">
    <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden"><Link href={`/solicitudes/${id}/entrega`} className="km-secondary">Volver a preparar entrega</Link><PrintButton/><span className="text-xs text-muted">Contrato {contract.contract_number}. Imprime y firma; no acredita firma, pago ni entrega.</span></div>
    <article className="km-document rounded-xl border border-line p-5 text-sm leading-7 sm:p-10">
      <h1 className="text-center text-lg font-bold">CONTRATO DE FINANCIAMIENTO DE EQUIPO MÓVIL</h1>
      <p className="mt-5">Entre: YACELL TECH SRL, sociedad comercial organizada conforme a las leyes de la República Dominicana, con domicilio social en Calle Duarte, esquina Dr. Teófilo Ferry #54, La Romana, República Dominicana, disponible en el teléfono {BLANK} y correo electrónico {BLANK}, debidamente representada por {BLANK}, YASSER ZOROB JIMÉNEZ, en lo adelante, “LA COMPAÑÍA”; y la persona identificada a continuación, en lo adelante, “EL CLIENTE”. Ambas serán denominadas conjuntamente “LAS PARTES”.</p>
      <h2 className="mt-6 text-center font-bold">DATOS DEL CLIENTE:</h2>
      {lines([["Nombres y apellidos", field(customer.full_name)], ["Cédula/Pasaporte", field(customer.identity_number)], ["Teléfono", field(customer.phone)], ["Correo electrónico", BLANK], ["Dirección", field(customer.address)], ["Sector / Ciudad o municipio", BLANK], ["Referencia que le quede cerca", field(customer.home_location)]])}
      <h2 className="mt-6 text-center font-bold">DIRECCIÓN DE FACTURACIÓN:</h2>
      {lines([["Dirección", BLANK], ["Sector / Ciudad", BLANK], ["Referencia que le quede cerca", BLANK]])}
      <h2 className="mt-6 text-center font-bold">DATOS DEL EQUIPO:</h2>
      <p className="mt-1"><b>Marca:</b> {field(quote.device?.brand)} <b>Modelo:</b> {field(quote.device?.model)} <b>Color:</b> {BLANK}</p>
      <p className="mt-1"><b>IMEI/Serie:</b> {field(quote.device?.imei || quote.device?.serialNumber)} <b>Estado:</b> {quote.device?.condition === "new" ? "Nuevo" : quote.device?.condition === "used" ? "Usado certificado" : "[Nuevo / Usado certificado]"}</p>
      <p className="mt-1"><b>Accesorios incluidos:</b> {BLANK}</p>
      <h2 className="mt-6 text-center font-bold">DATOS DEL FINANCIAMIENTO:</h2>
      <table className="mt-2 w-full border-collapse text-left"><thead><tr><th className="border border-line p-1">Concepto</th><th className="border border-line p-1">Valor</th></tr></thead><tbody>{rows.map(([label, value]) => <tr key={label}><td className="border border-line p-1 font-medium">{label}</td><td className="border border-line p-1">{value}</td></tr>)}</tbody></table>
      <h2 className="mt-6 text-center font-bold">CLÁUSULAS:</h2>
      <p className="mt-3">1. Objeto y entrega. 1.1. LA COMPAÑÍA vende y financia a EL CLIENTE el equipo descrito en la sección “DATOS DEL EQUIPO”, para su uso como destinatario final. 1.2. EL CLIENTE declara haber recibido el equipo y sus accesorios en condiciones satisfactorias. 1.3. La entrega no limita los derechos derivados de defectos, vicios y garantía limitada.</p>
      {clauses.map((clause, index) => <p className="mt-3" key={index}>{clause}</p>)}
      <p className="mt-6">Hecho y firmado, libre, voluntariamente y de buena fe, en tres (3) originales de un mismo tenor y efecto, para cada una de las partes y para el registro correspondiente. En la ciudad, municipio y provincia de La Romana, República Dominicana, a los _____ (__) días del mes de _____________________ del año dos mil veintiséis (2026).</p>
      <div className="mt-12 grid grid-cols-2 gap-8"><p>__________________________________<br/>POR LA COMPAÑÍA<br/>Nombre: {BLANK}<br/>Calidad: {BLANK}</p><p>__________________________________<br/>EL CLIENTE<br/>Nombre: {field(customer.full_name)}<br/>Cédula/Pasaporte: {field(customer.identity_number)}</p></div>
      <p className="mt-8">Aceptación específica de la cláusula 21 (bloqueo remoto MDM): EL CLIENTE confirma que se le explicó y la acepta. MDM instalado y activo en el equipo: [__] sí. Iniciales de EL CLIENTE: ________</p>
      <p className="mt-6">Constancia de entrega de documentos: EL CLIENTE declara haber recibido: [__] contrato; [__] factura; [__] condiciones de garantía; [__] acta de entrega.</p>
    </article>
  </main>;
}
