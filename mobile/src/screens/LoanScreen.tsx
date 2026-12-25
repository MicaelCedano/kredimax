import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { fetchLoan, type Loan } from "../api";
import { dateOnly, dateTime, loanStatusLabels, money } from "../format";
import { ArrowRight, MessageCircle, UserRound } from "../icons";
import { Metrics, Page, ShareButton, useStyles } from "../page";
import { useNav } from "../nav";
import { documentHtml, sharePdf } from "../share";
import { useTheme } from "../theme";
import { useRemote } from "../useRemote";
import { Button, Line, Panel, PanelHeading, Progress, SectionTitle, StatusBadge } from "../ui";
import { NoticeSheet } from "./NoticeSheet";

const installmentLabels: Record<string, string> = { pending: "Pendiente", partial: "Parcial", paid: "Pagada", overdue: "Vencida", waived: "Exonerada" };
const feeLabel = (status: string) => status === "paid" ? "Pagada" : status === "waived" ? "Perdonada" : "Pendiente";
const partRows = (parts: NonNullable<Loan["installments"][number]["parts"]>) => [["Capital", parts.principal], ["Interés", parts.interest], ["Gastos", parts.legalExpenses], ["Ajuste", parts.adjustment]] as const;
const summaryRows = ({ summary: v }: Loan): [string, string][] => [
  ["Precio del equipo", money(v.salePrice)], ["Inicial acordado", money(v.downPayment)], ["Inicial recibido", money(v.initialReceived)], ["Capital financiado", money(v.principal)], ["Total programado en cuotas", money(v.scheduled)],
  ["Interés contractual", v.interest === null ? "No disponible" : money(v.interest)], ["Gastos legales", v.legalExpenses === null ? "No disponibles" : money(v.legalExpenses)], ["Ajuste contractual", v.adjustment === null ? "No disponible" : money(v.adjustment)],
  ["Aplicado a cuotas", money(v.applied)], ["Pagos netos recibidos", money(v.netReceived)],
];

/** Estado de cuenta, con las mismas cifras que /financiamientos/[id] en la web. Solo consulta. */
export function LoanScreen({ id, onBack, embedded }: { id: string; onBack: () => void; embedded?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const { open } = useNav();
  const [notice, setNotice] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const fetcher = useCallback(() => fetchLoan(id), [id]);
  const { data, error, busy, reload } = useRemote(fetcher, "No se pudo cargar el estado de cuenta.");
  const late = Number(data?.notice?.vars.dias_atraso ?? 0) > 0;
  return (
    <Page title="Estado de cuenta" description={data ? `Contrato ${data.contract}` : undefined} onBack={onBack} embedded={embedded} error={error} busy={busy} loaded={Boolean(data)} onReload={reload}>
      {data ? <>
        <Panel style={{ backgroundColor: "#09203D", borderColor: "#09203D", gap: 10 }}>
          <View style={s.between}><Text style={{ flexShrink: 1, fontSize: 20, lineHeight: 26, fontWeight: "700", color: "#FFFFFF" }}>{data.customer.name}</Text><StatusBadge status={data.status} label={loanStatusLabels[data.status] ?? data.status} /></View>
          <Text style={{ fontSize: 13, lineHeight: 20, color: "#BFDBFE" }}>Documento: {data.customer.identity ?? "No registrado"}{"\n"}Teléfono: {data.customer.phone ?? "No registrado"}</Text>
          <View><Text style={{ fontSize: 13, color: "#BFDBFE" }}>Saldo de cuotas</Text><Text style={{ fontSize: 26, lineHeight: 34, fontWeight: "700", color: "#FFFFFF" }}>{money(data.balance)}</Text>{data.lateFeeBalance !== null ? <Text style={{ fontSize: 13, color: "#DBEAFE" }}>+ mora pendiente {money(data.lateFeeBalance)}</Text> : null}</View>
        </Panel>
        <View style={{ gap: 10 }}>
          {data.notice ? <Button icon={MessageCircle} label="Enviar aviso por WhatsApp" onPress={() => setNotice(true)} /> : null}
          <ShareButton label="Compartir estado de cuenta en PDF" run={() => sharePdf(`Estado de cuenta ${data.contract}`, statementHtml(data))} />
          <Button kind="secondary" icon={UserRound} label="Ver ficha del cliente" onPress={() => open({ kind: "customer", id: data.customerId })} />
        </View>
        <Panel style={{ gap: 12 }}>
          <SectionTitle right={<Text style={[s.amount, { color: c.accent }]}>{data.progress}%</Text>}>Avance de cuotas</SectionTitle>
          <Progress percent={data.progress} label="Importe aplicado a cuotas" />
          <Text style={s.small}>{data.paidCount} de {data.installments.length} cuotas pagadas</Text>
          <Line label="Aplicado" value={money(data.summary.applied)} /><Line label="Programado" value={money(data.summary.scheduled)} />
        </Panel>
        <Metrics items={summaryRows(data)} />
        <Panel flush>
          <PanelHeading title="Cronograma y saldo actual" description="Capital, intereses, gastos y saldo de cada cuota del contrato." />
          {data.installments.length ? data.installments.map((row, index) => (
            <View key={row.id} style={[s.row, { gap: 8 }, index > 0 && s.divider]}>
              <View style={s.between}><Text style={s.strong}>Cuota {row.sequence}</Text><StatusBadge status={row.status} label={installmentLabels[row.status] ?? row.status} /></View>
              <Text style={s.small}>Vencimiento: {dateOnly(row.dueDate)}</Text>
              <Line label="Cuota total" value={money(row.due)} /><Line label="Aplicado" value={money(row.paid)} /><Line strong label="Saldo" value={money(row.balance)} />
              {row.parts ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === row.id }} onPress={() => setExpanded(expanded === row.id ? null : row.id)} style={s.linkRow}><Text style={s.link}>{expanded === row.id ? "Ocultar desglose" : "Desglose de la cuota"}</Text></Pressable> : null}
              {row.parts && expanded === row.id ? partRows(row.parts).map(([label, value]) => <Line key={label} label={label} value={money(value)} />) : null}
            </View>
          )) : <Text style={[s.small, s.row]}>Este financiamiento no tiene cuotas registradas.</Text>}
        </Panel>
        {data.lateFees.length ? (
          <Panel flush>
            <PanelHeading title="Mora (cláusula 7)" description={`Se cobra antes que las cuotas. Pendiente: ${money(data.lateFeeBalance)}`} />
            {data.lateFees.map((fee, index) => (
              <View key={fee.id} style={[s.row, { gap: 8 }, index > 0 && s.divider]}>
                <View style={s.between}><Text style={s.strong}>Cuota {fee.sequence ?? "—"} · {money(fee.amount)}</Text><Text style={s.small}>{feeLabel(fee.status)}</Text></View>
                <Text style={s.small}>Actualizada {dateOnly(fee.assessedOn)} · base {money(fee.base)} · {fee.percent}% · {fee.daysLate ?? "—"} días</Text>
                <Line label="Pagada" value={money(fee.paid)} /><Line label="Perdonada" value={money(fee.waived)} />
              </View>
            ))}
          </Panel>
        ) : null}
        <Panel flush>
          <PanelHeading title="Movimientos de pago" description="Los reversos salen en negativo y conservan el recibo original." />
          {data.movements.length ? data.movements.map((row, index) => (
            <View key={row.id} style={[s.row, { gap: 8 }, index > 0 && s.divider]}>
              <View style={s.between}><Text style={s.strong}>{row.label}</Text><Text style={[s.strong, Number(row.amount) < 0 && { color: c.danger }]}>{money(row.amount)}</Text></View>
              <Text style={s.small}>{dateTime(row.at)}{"\n"}{row.method}{row.reference ? ` · ${row.reference}` : ""}</Text>
              <View style={s.between}><StatusBadge status={row.status === "Registrado" ? "registered" : "reversed"} label={row.status} />{data.canOpenReceipts ? <Pressable accessibilityRole="button" onPress={() => open({ kind: "receipt", id: row.paymentId })} style={s.linkRow}><Text style={s.link}>Ver recibo</Text><ArrowRight size={14} color={c.accent} /></Pressable> : null}</View>
            </View>
          )) : <Text style={[s.small, s.row]}>Todavía no hay pagos registrados.</Text>}
        </Panel>
        {notice && data.notice ? <NoticeSheet onClose={() => setNotice(false)} onChanged={() => undefined} content={data.notice} defaultTemplate={late ? "cuota_vencida" : "recordatorio"} target={{ customerId: data.customerId, customerName: data.customer.name, phone: data.customer.phone, loanId: data.id, installmentId: null, eventKind: null, noticeId: null }} /> : null}
      </> : null}
    </Page>
  );
}

function statementHtml(data: Loan) {
  return documentHtml({
    title: "Estado de cuenta", subtitle: `${data.customer.name} · Contrato ${data.contract} · ${loanStatusLabels[data.status] ?? data.status}`,
    highlight: { label: data.lateFeeBalance !== null ? `Saldo de cuotas (+ mora pendiente ${money(data.lateFeeBalance)})` : "Saldo de cuotas", value: money(data.balance) },
    fields: [["Documento", data.customer.identity ?? "No registrado"], ["Teléfono", data.customer.phone ?? "No registrado"], ["Emisión", dateTime(new Date().toISOString())], ["Cuotas pagadas", `${data.paidCount} de ${data.installments.length}`], ...summaryRows(data)],
    tables: [
      { title: "Cronograma y saldo actual", headers: ["Cuota", "Vencimiento", "Estado", "Cuota total", "Aplicado", "Saldo"], rows: data.installments.map((row) => [String(row.sequence), dateOnly(row.dueDate), installmentLabels[row.status] ?? row.status, money(row.due), money(row.paid), money(row.balance)]) },
      { title: "Mora (cláusula 7)", headers: ["Cuota", "Actualizada", "Días", "Estado", "Pagada", "Perdonada", "Mora"], rows: data.lateFees.map((fee) => [String(fee.sequence ?? "—"), dateOnly(fee.assessedOn), String(fee.daysLate ?? "—"), feeLabel(fee.status), money(fee.paid), money(fee.waived), money(fee.amount)]) },
      { title: "Movimientos de pago", headers: ["Fecha", "Movimiento", "Método / referencia", "Estado", "Importe"], rows: data.movements.map((row) => [dateTime(row.at), row.label, `${row.method}${row.reference ? ` · ${row.reference}` : ""}`, row.status, money(row.amount)]) },
    ],
  });
}
