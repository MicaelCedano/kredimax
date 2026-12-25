import { useCallback, useState } from "react";
import { Alert, Image, Pressable, Text, View } from "react-native";
import { fetchReceipt, receiptEvidenceSource, type Receipt } from "../api";
import { openDocument } from "../documents";
import { dateOnly, dateTime, money } from "../format";
import { BriefcaseBusiness } from "../icons";
import { Page, ShareButton, useStyles } from "../page";
import { useNav } from "../nav";
import { documentHtml, sharePdf } from "../share";
import { useTheme } from "../theme";
import { useRemote } from "../useRemote";
import { Button, Field, Line, Notice, Panel, SectionTitle, StatusBadge } from "../ui";

const folio = (data: Receipt) => data.number ?? `Histórico · ${data.id}`;
const capitalText = (capital: NonNullable<Receipt["capital"]>) => `Interés que se deja de cobrar: ${money(capital.savedInterest)}. Deuda restante de cuotas: de ${money(capital.before)} a ${money(capital.after)}.${capital.installment ? ` La cuota baja de ${money(capital.installment.before)} a ${money(capital.installment.after)}.` : ""}`;

/** Comprobante de pago, como /recibos/[paymentId] en la web. Solo consulta. */
export function ReceiptScreen({ id, onBack, embedded }: { id: string; onBack: () => void; embedded?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const { open } = useNav();
  const [failed, setFailed] = useState(false);
  const fetcher = useCallback(() => fetchReceipt(id), [id]);
  const { data, error, busy, reload } = useRemote(fetcher, "No se pudo consultar el comprobante.");
  const openEvidence = () => openDocument(() => receiptEvidenceSource(id), "Evidencia del pago").catch(() => Alert.alert("No se pudo abrir la imagen", "Revisa tu internet e inténtalo otra vez."));
  return (
    <Page title={data?.reversal ? "Recibo revertido" : "Recibo de pago"} description={data ? folio(data) : undefined} onBack={onBack} embedded={embedded} error={error} busy={busy} loaded={Boolean(data)} onReload={() => { setFailed(false); reload(); }}>
      {data ? <>
        <Panel style={{ gap: 16 }}>
          <View style={s.between}><Text style={[s.small, { flexShrink: 1 }]}>{data.type} · Financiamiento {data.contract}</Text><StatusBadge status={data.reversal ? "rejected" : "registered"} label={data.reversal ? "Revertido" : "Registrado"} /></View>
          <View style={{ borderRadius: 14, borderWidth: 1, padding: 16, borderColor: data.reversal ? c.dangerLine : c.accentLine, backgroundColor: data.reversal ? c.dangerSoft : c.accentSoft }}>
            <Text style={s.small}>{data.reversal ? "Monto original revertido" : "Monto recibido"}</Text>
            <Text style={{ fontSize: 30, lineHeight: 38, fontWeight: "700", color: c.ink }} numberOfLines={1} adjustsFontSizeToFit>{money(data.amount)}</Text>
          </View>
          <Field label="Cliente" value={data.customerName} /><Field label="Documento" value={data.identity} /><Field label="Fecha de recepción" value={dateTime(data.receivedAt)} />
          <Field label="Método" value={data.method} /><Field label="Referencia" value={data.reference ?? "Sin referencia"} /><Field label="Folio" value={data.id} mono />
        </Panel>
        {data.reversal ? <Notice tone="danger" text={`Reverso compensatorio\nFecha: ${dateTime(data.reversal.at)}\nMotivo: ${data.reversal.reason}\nEste comprobante conserva el registro original; el importe no cuenta como cobro neto.`} /> : null}
        <Panel style={{ gap: 12 }}>
          <SectionTitle>{data.reversal ? "Distribución original del pago" : "Aplicación del pago"}</SectionTitle>
          {data.lateFee ? <Line strong label="Mora aplicada (se cobra primero)" value={money(data.lateFee)} /> : null}
          {data.capital ? <View style={{ borderRadius: 12, backgroundColor: c.accentSoft, padding: 14 }}><Text style={s.strong}>Abono a capital: {money(data.capital.extra)}</Text><Text style={s.small}>{capitalText(data.capital)}</Text></View> : null}
          {data.allocations.map((row) => <Line key={row.id} label={`Cuota ${row.sequence ?? "—"} · vence ${dateOnly(row.dueDate)}`} value={money(row.amount)} />)}
          {!data.allocations.length && !data.lateFee ? <Text style={s.small}>Pago inicial registrado fuera del cronograma de cuotas.</Text> : null}
        </Panel>
        <Panel style={{ gap: 12 }}>
          <SectionTitle>Evidencia del pago</SectionTitle>
          {!data.evidence ? <Text style={s.small}>Este comprobante no tiene evidencia adjunta.</Text> : data.evidence.error ? <Notice text="No se pudo cargar la evidencia. Desliza hacia abajo para intentarlo otra vez." /> : <>
            <Text style={s.small}>{data.evidence.label} · Guardado el {dateTime(data.evidence.createdAt)}</Text>
            {failed ? <Notice text="No se pudo cargar la imagen. Desliza hacia abajo para intentarlo otra vez." /> : (
              <Pressable accessibilityRole="button" accessibilityLabel="Abrir imagen completa" onPress={openEvidence}><Image source={receiptEvidenceSource(id)} onError={() => setFailed(true)} resizeMode="contain" style={{ width: "100%", height: 320, borderRadius: 12, backgroundColor: c.subtle }} /></Pressable>
            )}
            <Button kind="secondary" label="Abrir imagen completa" onPress={openEvidence} />
          </>}
        </Panel>
        <ShareButton kind="primary" label="Compartir recibo en PDF" run={() => sharePdf(`Recibo ${data.number ?? data.id.slice(0, 8)}`, receiptHtml(data))} />
        {data.canOpenLoan ? <Button kind="secondary" icon={BriefcaseBusiness} label="Ver estado de cuenta" onPress={() => open({ kind: "loan", id: data.loanId })} /> : null}
      </> : null}
    </Page>
  );
}

function receiptHtml(data: Receipt) {
  return documentHtml({
    title: data.reversal ? "Recibo revertido" : "Recibo de pago", subtitle: `${folio(data)} · ${data.type} · Financiamiento ${data.contract}`,
    highlight: { label: data.reversal ? "Monto original revertido" : "Monto recibido", value: `${money(data.amount)} ${data.currency}` },
    fields: [["Cliente", data.customerName], ["Documento", data.identity ?? "No registrado"], ["Fecha de recepción", dateTime(data.receivedAt)], ["Método", data.method], ["Referencia", data.reference ?? "Sin referencia"], ["Folio", data.id], ...(data.lateFee ? [["Mora aplicada (se cobra primero)", money(data.lateFee)] as [string, string]] : [])],
    tables: [{ title: data.reversal ? "Distribución original del pago" : "Aplicación del pago", headers: ["Cuota", "Vencimiento", "Aplicado"], rows: data.allocations.map((row) => [String(row.sequence ?? "—"), dateOnly(row.dueDate), money(row.amount)]) }],
    notes: [
      ...(data.capital ? [`Abono a capital: ${money(data.capital.extra)}. ${capitalText(data.capital)}`] : []),
      ...(!data.allocations.length && !data.lateFee ? ["Pago inicial registrado fuera del cronograma de cuotas."] : []),
      ...(data.reversal ? [`Reverso compensatorio del ${dateTime(data.reversal.at)}. Motivo: ${data.reversal.reason} El importe no cuenta como cobro neto.`] : []),
      "Documento generado desde el registro de pagos de KrediMax.",
    ],
  });
}
