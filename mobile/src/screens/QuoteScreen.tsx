import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { fetchQuote, type Quote } from "../api";
import { dateOnly, money } from "../format";
import { ArrowUpRight, Calculator } from "../icons";
import { formatMoneyInput } from "../money-input";
import { Columns, useLayout } from "../layout";
import { Chips, Page, ShareButton, useStyles } from "../page";
import { documentHtml, sharePdf } from "../share";
import { openWeb } from "../Shell";
import { useTheme } from "../theme";
import { useRemote } from "../useRemote";
import { Button, Input, Notice, Panel, PanelHeading, Select, Tag } from "../ui";

type Frequency = "monthly" | "fortnightly";
const groupLabel = (group: { first: number; last: number }) => group.first === group.last ? `cuota ${group.first}` : `cuotas ${group.first}–${group.last}`;

/** Cotizador rápido: mismas cuentas que /cotizador en la web (las hace el servidor). No guarda nada. */
export function QuoteScreen() {
  const s = useStyles();
  const { wide } = useLayout();
  const { c } = useTheme();
  const [price, setPrice] = useState("");
  const [down, setDown] = useState("");
  const [downAmount, setDownAmount] = useState("");
  const [income, setIncome] = useState("");
  const [frequency, setFrequency] = useState<Frequency>("fortnightly");
  const [term, setTerm] = useState<number | null>(null);
  const [query, setQuery] = useState({ price: "", down: "", downAmount: "", income: "", frequency: "fortnightly" as Frequency });
  useEffect(() => {
    const timer = setTimeout(() => setQuery({ price, down, downAmount, income, frequency }), 350);
    return () => clearTimeout(timer);
  }, [price, down, downAmount, income, frequency]);
  const fetcher = useCallback(() => fetchQuote(query), [query]);
  const { data, error, busy, reload, current } = useRemote(fetcher, "No se pudo calcular la cotización.");
  const stale = busy || !current || query.price !== price || query.down !== down || query.downAmount !== downAmount || query.income !== income || query.frequency !== frequency;
  // Si el cálculo nuevo falla, no se dejan a la vista ni se comparten las cuotas de otro precio.
  const failed = !busy && !current;
  const rows = price && !failed ? data?.rows ?? [] : [];
  const chosen = rows.find((row) => row.months === term) ?? rows.find((row) => row.months === 6) ?? rows[0];
  const every = (data?.frequency ?? frequency) === "fortnightly" ? "quincenal" : "mensual";
  const first = price && !failed ? data?.first : null;

  const note = data ? <>
    <Text style={s.small}>Interés simple de {Number(data.annualRatePercent)}% anual{data.termRates.map((rate) => ` (${rate.months} meses: ${rate.monthlyPercent}% mensual)`).join("")} y gastos legales de {money(data.legalExpenses)}, según la configuración. Es una cotización de referencia: no guarda nada ni reemplaza la solicitud.</Text>
    <Button kind="secondary" iconRight={ArrowUpRight} label="Si le conviene, crear la solicitud en la web" onPress={() => openWeb("/solicitudes/nueva")} />
  </> : null;

  return (
    <Page title="Cotizador rápido" description="Escribe el precio y mira cuánto pagaría el cliente, sin llenar la solicitud." error={error} busy={busy} loaded={Boolean(data)} onReload={reload}>
      {data ? <Columns gap={20} weights={[4, 5]}>
        <><Panel style={{ gap: 16 }}>
          <Input label="Precio del equipo" value={price} onChangeText={(value) => setPrice(formatMoneyInput(value))} placeholder="0.00" keyboardType="decimal-pad" maxLength={18} />
          <Select label="Inicial" value={down || data.defaultDown} onChange={(value) => { setDownAmount(""); setDown(value); }} options={data.downOptions.map((value) => ({ value, label: `${Number(value)}%` }))} />
          <Input label="O inicial en pesos (opcional)" value={downAmount} onChangeText={(value) => setDownAmount(formatMoneyInput(value))} placeholder="Ej. 30,000.00" keyboardType="decimal-pad" maxLength={18} />
          <Input label="¿Cuánto cobra al mes? (opcional)" value={income} onChangeText={(value) => setIncome(formatMoneyInput(value))} placeholder="Sueldo o balance promedio" keyboardType="decimal-pad" maxLength={18} />
          {income && data.installmentCap ? <Text style={s.small}>Cuota máxima que puede financiar ({data.incomePercent}% de lo que cobra): <Text style={s.strong}>{money(data.installmentCap)}</Text> {every}.</Text> : null}
          <View style={{ gap: 8 }}>
            <Text style={s.strong}>Frecuencia de pago</Text>
            <Chips<Frequency> value={frequency} onChange={setFrequency} options={[{ value: "fortnightly", label: "Quincenal" }, { value: "monthly", label: "Mensual" }]} />
          </View>
          {price && data.error ? <Notice tone="danger" text={data.error} /> : null}
        </Panel>{wide ? note : null}</>

        <>
        <Panel flush>
          <PanelHeading title="Lo que pagaría el cliente" description={first ? `Debe pagar de inicial ${money(first.downPayment)} (${Number(first.downPaymentPercent)}%).` : failed && price ? "No se pudo calcular. Desliza hacia abajo para intentarlo otra vez." : "Escribe el precio para ver las cuotas por plazo."} icon={Calculator} />
          <View style={{ opacity: stale && rows.length ? 0.5 : 1 }}>
            {rows.map((row, index) => {
              const active = row.months === chosen?.months;
              return (
                <Pressable key={row.months} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => setTerm(row.months)} style={[s.row, { gap: 8 }, index > 0 && s.divider, active && { backgroundColor: c.accentSoft }]}>
                  <View style={s.between}><Text style={s.strong}>{row.months} meses</Text>{income && row.fits !== null ? <Tag tone={row.fits ? "positive" : "danger"} label={row.fits ? "Sí, la cuota cabe" : "No, supera el límite"} /> : null}</View>
                  {row.groups.map((group) => <Text key={group.first} style={s.amount}>{money(group.amount)} <Text style={s.small}>{row.groups.length > 1 ? groupLabel(group) : every}</Text></Text>)}
                  <Text style={s.small}>Total a pagar: {money(row.total)}</Text>
                </Pressable>
              );
            })}
          </View>
          {chosen && first ? (
            <View style={[s.row, s.divider]}>
              <Text style={s.small}>Toca un plazo para elegir cuál se comparte (ahora: {chosen.months} meses).</Text>
              {stale ? <Button kind="primary" label="Calculando…" disabled onPress={() => undefined} /> : <ShareButton kind="primary" label="Compartir cotización en PDF" run={() => sharePdf(`Cotizacion ${chosen.months} meses`, quoteHtml(data, first, chosen))} />}
            </View>
          ) : null}
        </Panel>
          {wide ? null : note}
        </>
      </Columns> : null}
    </Page>
  );
}

function quoteHtml(data: Quote, first: NonNullable<Quote["first"]>, row: Quote["rows"][number]) {
  return documentHtml({
    title: "Cotización de financiamiento", subtitle: `Fecha: ${dateOnly(data.today)}`,
    fields: [
      ["Precio del equipo", money(first.salePrice)], ["Inicial", `${money(first.downPayment)} (${Number(first.downPaymentPercent)}%)`], ["Plazo", `${row.months} meses, pagos ${data.frequency === "fortnightly" ? "quincenales" : "mensuales"}`],
      ["Cuota", row.groups.map((group) => `${money(group.amount)}${row.groups.length > 1 ? ` (${groupLabel(group)})` : ""}`).join(" · ")], ["Total a pagar", money(row.total)],
    ],
    tables: [{ title: "Cronograma de pagos", headers: ["Cuota", "Fecha de pago", "Monto"], rows: row.schedule.map((item) => [String(item.sequence), dateOnly(item.dueDate), money(item.amount)]) }],
    notes: ["Cotización de referencia, sujeta a aprobación del crédito. El total incluye el inicial, el interés, los gastos legales y el redondeo de cuotas."],
  });
}
