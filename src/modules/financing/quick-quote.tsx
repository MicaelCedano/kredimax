"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { MoneyInput } from "@/components/forms/money-input";
import { PanelHeading } from "@/components/ui/panel-heading";
import { Calculator } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { calculateFinancingQuote, downPaymentOptions, effectiveAnnualRatePercent, TERM_ANNUAL_RATE_OVERRIDES, parseMoneyToCents, resolveDownPaymentPercent, type FinancingSettings } from "@/modules/financing/calculator";
import { groupInstallments } from "@/modules/financing/installment-groups";
import { firstPaymentDate } from "@/modules/financing/schedule-dates";
import { formatInputElement, formatMoneyInput, normalizeMoneyInput } from "@/modules/financing/input-format";
import { formatDop } from "@/lib/format-money";
import { INCOME_CAPACITY_PERCENT } from "@/modules/credit-evaluation/engine";

/** Cotización rápida: no pide datos del cliente y no guarda nada. */
export function QuickQuote({ settings, today, canCreate }: { settings: FinancingSettings; today: string; canCreate: boolean }) {
  const [price, setPrice] = useState("");
  const [frequency, setFrequency] = useState<"monthly" | "fortnightly">("fortnightly");
  const options = useMemo(() => downPaymentOptions(settings.downPaymentPercent), [settings.downPaymentPercent]);
  const [down, setDown] = useState(() => resolveDownPaymentPercent("30.00", settings.downPaymentPercent));
  const [amountInput, setAmountInput] = useState("");
  const [incomeInput, setIncomeInput] = useState("");
  // Regla del 30%: la cuota mensual no pasa del 30% de lo que cobra; la quincenal es la mitad.
  const incomeCents = (() => { try { return incomeInput ? parseMoneyToCents(normalizeMoneyInput(incomeInput)) : 0n; } catch { return 0n; } })();
  const monthlyCapCents = (incomeCents * INCOME_CAPACITY_PERCENT) / 100n;
  const installmentCapCents = frequency === "fortnightly" ? monthlyCapCents / 2n : monthlyCapCents;
  const fits = (amount: string) => { try { return parseMoneyToCents(amount) <= installmentCapCents; } catch { return false; } };
  const rows = useMemo(() => {
    if (!price) return { items: [], error: "" };
    try {
      const amount = normalizeMoneyInput(price);
      const customDown = normalizeMoneyInput(amountInput);
      if (customDown) {
        const priceCents = parseMoneyToCents(amount); const downCents = parseMoneyToCents(customDown);
        const cfg = BigInt(Math.round(Number(settings.downPaymentPercent) * 100));
        const minCents = (priceCents * (cfg > 0n && cfg < 3000n ? cfg : 3000n) + 5000n) / 10000n;
        if (downCents < minCents) throw new Error(`El inicial mínimo es ${formatDop((Number(minCents) / 100).toFixed(2))}.`);
      }
      const items = settings.allowedTerms.map((months) => {
        const quote = calculateFinancingQuote({
          salePrice: amount, deviceCost: amount, downPaymentPercent: down, downPaymentAmount: customDown || undefined,
          annualRatePercent: settings.annualRatePercent, legalExpenses: settings.legalExpenses,
          termMonths: months, frequency, firstInstallmentDate: firstPaymentDate(today, frequency), today,
          recoveryTargetPercent: settings.recoveryTargetPercent, recoveryEnabled: settings.recoveryEnabled,
        });
        return { months, quote, groups: groupInstallments(quote.schedule) };
      });
      return { items, error: "" };
    } catch (error) {
      return { items: [], error: error instanceof Error ? error.message : "No se pudo calcular la cotización." };
    }
  }, [price, down, amountInput, frequency, settings, today]);
  const [chosenTerm, setChosenTerm] = useState<number | null>(null);
  // Plazo a imprimir: el elegido, o 6 meses si existe, o el primero disponible.
  const printTerm = rows.items.find((item) => item.months === chosenTerm) ?? rows.items.find((item) => item.months === 6) ?? rows.items[0];
  const first = rows.items[0]?.quote;
  const cadence = frequency === "fortnightly" ? "quincenales" : "mensuales";
  const label = "text-xs font-semibold text-secondary";
  const chip = (active: boolean) => `inline-flex min-h-10 items-center rounded-lg border px-4 text-sm font-semibold ${active ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-secondary hover:border-accent-line"}`;

  return <div className="grid gap-5 lg:grid-cols-[minmax(0,360px)_1fr] print:block">
    <section className="km-panel h-fit p-5 print:hidden">
      <label className={label} htmlFor="quick-price">Precio del equipo</label>
      <div className="mt-1.5"><MoneyInput id="quick-price" autoFocus autoComplete="off" spellCheck={false} maxLength={18} value={price} onChange={(event) => setPrice(formatInputElement(event.currentTarget, formatMoneyInput))} placeholder="0.00" aria-describedby="quick-error"/></div>
      <label className={`${label} mt-4 block`} htmlFor="quick-down">Inicial</label>
      <select id="quick-down" value={down} onChange={(event) => { setAmountInput(""); setDown(event.target.value); }} className="km-input mt-1.5 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm">
        {options.map((option) => <option key={option} value={option}>{Number(option)}%</option>)}
      </select>
      <label className={`${label} mt-4 block`} htmlFor="quick-down-amount">O inicial en pesos (opcional)</label>
      <div className="mt-1.5"><MoneyInput id="quick-down-amount" autoComplete="off" spellCheck={false} maxLength={18} value={amountInput} onChange={(event) => setAmountInput(formatInputElement(event.currentTarget, formatMoneyInput))} placeholder="Ej. 30,000.00"/></div>
      {first ? <p className="mt-3 rounded-lg border border-accent-line bg-accent-soft px-3 py-2.5 text-sm text-accent">Debe pagar de inicial: <b className="tabular-nums">{formatDop(first.downPayment)}</b></p> : null}
      <label className={`${label} mt-4 block`} htmlFor="quick-income">¿Cuánto cobra al mes? (opcional)</label>
      <div className="mt-1.5"><MoneyInput id="quick-income" autoComplete="off" spellCheck={false} maxLength={18} value={incomeInput} onChange={(event) => setIncomeInput(formatInputElement(event.currentTarget, formatMoneyInput))} placeholder="Sueldo o balance promedio" className="km-input w-full rounded-lg border border-line px-3 py-2.5 text-sm"/></div>
      {incomeCents > 0n ? <p className="mt-2 rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-secondary">Cuota máxima que puede financiar ({Number(INCOME_CAPACITY_PERCENT)}% de lo que cobra): <b className="tabular-nums">{formatDop((Number(installmentCapCents) / 100).toFixed(2))}</b> {frequency === "fortnightly" ? "quincenal" : "mensual"}.</p> : null}
      <p className={`${label} mt-4`}>Frecuencia de pago</p>
      <div className="mt-1.5 flex gap-2">
        <button type="button" aria-pressed={frequency === "fortnightly"} onClick={() => setFrequency("fortnightly")} className={chip(frequency === "fortnightly")}>Quincenal</button>
        <button type="button" aria-pressed={frequency === "monthly"} onClick={() => setFrequency("monthly")} className={chip(frequency === "monthly")}>Mensual</button>
      </div>
      <p className="mt-4 text-xs leading-5 text-muted">Interés simple de {Number(settings.annualRatePercent)}% anual{settings.allowedTerms.filter((t) => TERM_ANNUAL_RATE_OVERRIDES[t]).map((t) => ` (${t} meses: ${Number(effectiveAnnualRatePercent(t, settings.annualRatePercent)) / 12}% mensual)`).join("")} y gastos legales de {formatDop(settings.legalExpenses)}, según la configuración. Es una cotización de referencia: no guarda nada ni reemplaza la solicitud.</p>
      <p id="quick-error" role="alert" className="mt-3 text-sm text-danger">{rows.error}</p>
    </section>
    <section className="km-panel overflow-hidden">
      {first && <div className="hidden px-5 pb-2 pt-4 text-sm print:block">
        {/* eslint-disable-next-line @next/next/no-img-element -- solo para impresión */}
        <img src="/kredimax-logo.png" alt="Kredimax" className="h-12 w-auto"/>
        <p className="mt-2 text-base font-bold">Cotización de financiamiento</p>
        <p className="mt-1">Fecha: {today} · Precio del equipo: <b>{formatDop(first.salePrice)}</b> · Inicial: <b>{formatDop(first.downPayment)}</b> ({Number(first.downPaymentPercent)}%) · Pagos {cadence}</p>
      </div>}
      <div className="print:hidden"><PanelHeading title="Lo que pagaría el cliente" description={first ? `Debe pagar de inicial ${formatDop(first.downPayment)} (${Number(first.downPaymentPercent)}%). Cuotas ${cadence}.` : "Escribe el precio para ver las cuotas por plazo."} icon={Calculator}/></div>
      {rows.items.length ? <div className="overflow-x-auto"><table className="km-table min-w-[420px] print:[&_td]:!py-1.5 print:[&_th]:!py-1.5">
        <thead><tr><th>Plazo</th><th>Cuota {frequency === "fortnightly" ? "quincenal" : "mensual"}</th><th>Total a pagar</th>{incomeCents > 0n && <th className="print:hidden">¿Califica?</th>}</tr></thead>
        <tbody>{rows.items.map(({ months, quote, groups }) => <tr key={months} onClick={() => setChosenTerm(months)} className={`cursor-pointer ${printTerm?.months === months ? "bg-accent-soft" : "print:hidden"}`}>
          <td className="font-semibold">{months} meses{printTerm?.months === months && <span className="ml-2 text-[11px] font-normal text-accent print:hidden">se imprime</span>}</td>
          <td>{groups.map((group) => <div key={group.first} className="tabular-nums"><b>{formatDop(group.amount)}</b>{groups.length > 1 && <span className="ml-2 text-xs text-muted">{group.first === group.last ? `cuota ${group.first}` : `cuotas ${group.first}–${group.last}`}</span>}</div>)}</td>
          <td className="tabular-nums">{formatDop(quote.totalCustomerPays)}</td>
          {incomeCents > 0n && (() => { const ok = groups.every((group) => fits(group.amount)); return <td className={`print:hidden font-semibold ${ok ? "text-positive" : "text-danger"}`}>{ok ? "Sí, la cuota cabe" : "No, supera el límite"}</td>; })()}
        </tr>)}</tbody>
      </table></div> : <p className="p-5 text-sm text-muted">Sin cotización todavía.</p>}
      {printTerm && (() => {
        const schedule = printTerm.quote.schedule; const half = Math.ceil(schedule.length / 2);
        const fmt = new Intl.DateTimeFormat("es-DO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
        const block = (rowsPart: typeof schedule) => <table className="km-table w-full text-[11px] [&_td]:!px-2 [&_td]:!py-[3px] [&_th]:!px-2 [&_th]:!py-1"><thead><tr><th>Cuota</th><th>Fecha de pago</th><th className="text-right">Monto</th></tr></thead>
          <tbody>{rowsPart.map((row) => <tr key={row.sequence}><td>{row.sequence}</td><td>{fmt.format(new Date(`${row.dueDate}T12:00:00Z`))}</td><td className="text-right tabular-nums">{formatDop(row.amount)}</td></tr>)}</tbody></table>;
        return <div className="hidden px-5 pb-2 print:block">
          <p className="mt-1 text-sm font-bold">Cronograma de pagos · {printTerm.months} meses</p>
          <div className="mt-1 grid grid-cols-2 gap-6">{block(schedule.slice(0, half))}{block(schedule.slice(half))}</div>
        </div>;
      })()}
      {first && <p className="hidden px-5 py-1 text-[10px] text-muted print:block">Cotización de referencia, sujeta a aprobación del crédito. El total incluye el inicial, el interés, los gastos legales y el redondeo de cuotas.</p>}
      {rows.items.length ? <div className="border-t border-line p-4 print:hidden"><p className="mb-3 text-xs text-muted">Toca un plazo para elegir cuál se imprime (hoy: {printTerm?.months} meses).</p><PrintButton label="Imprimir cotización"/></div> : null}
      {canCreate && <div className="border-t border-line p-4 print:hidden"><Link href="/solicitudes/nueva" className="text-sm font-semibold text-accent">Si le conviene, crear la solicitud →</Link></div>}
    </section>
  </div>;
}
