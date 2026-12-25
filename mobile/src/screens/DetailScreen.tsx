import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, businessDocumentSource, documentImageSource, fetchApplication, reviewApplication, type ApplicationDetail, type FileSource, type ReviewPayload, type ScheduleRow } from "../api";
import { dateOnly, dateTime, dayOf, eventLabels, frequencyLabel, longDay, money, statusLabels } from "../format";
import { AlertTriangle, ArrowLeft, ArrowUpRight, CheckCircle2, ClipboardCheck, FileClock, ShieldCheck, Smartphone, UserRound } from "../icons";
import { openDocument } from "../documents";
import { openWeb } from "../Shell";
import { themed, useTheme } from "../theme";
import { Button, CustomerLabel, Field, Input, Line, Notice, PageTitle, Panel, SectionTitle, StatusBadge, Tag } from "../ui";

type Decision = ReviewPayload["decision"];
const decisionText: Record<Decision, { title: string; confirm: string; kind: "positive" | "danger" | "primary"; noteRequired: boolean; hint: string }> = {
  approved: { title: "Aprobar solicitud", confirm: "Aprobar", kind: "positive", noteRequired: false, hint: "Registra las razones de aprobación o excepción (opcional)" },
  rejected: { title: "Rechazar solicitud", confirm: "Rechazar", kind: "danger", noteRequired: true, hint: "Escribe el motivo del rechazo" },
  documents_requested: { title: "Solicitar documentación", confirm: "Solicitar documentación", kind: "primary", noteRequired: true, hint: "¿Qué documentos faltan?" },
};
const documentTypes = [["cedula", "Cédula de identidad"], ["carta_trabajo", "Carta de trabajo"], ["contrato_firmado", "Contrato firmado"]] as const;

/** Mismas secciones y orden que la ficha /solicitudes/[id] de la web. */
export function DetailScreen({ id, onBack, onDone, onCustomer, embedded }: { id: string; onCustomer: (id: string) => void; onBack: () => void; onDone: (message: string) => void; embedded?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<ApplicationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [preview, setPreview] = useState<{ docId: string; label: string } | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  async function openFile(key: string, label: string, source: () => FileSource) {
    if (opening) return;
    setOpening(key);
    try { await openDocument(source, label); }
    catch { Alert.alert("No se pudo abrir el documento", "Revisa tu internet y que el teléfono tenga una app para ver este tipo de archivo."); }
    finally { setOpening(null); }
  }

  const load = useCallback(async () => {
    try { setData(await fetchApplication(id)); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : "No se pudo cargar la solicitud."); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const f = data?.financing;
  return (
    <View style={{ flex: 1, backgroundColor: c.canvas }}>
      <ScrollView contentContainerStyle={[s.content, { paddingBottom: data?.canReview ? 24 : embedded ? 124 : 32 + insets.bottom }]}>
        <Pressable accessibilityRole="button" onPress={onBack} hitSlop={12} style={s.back}><ArrowLeft size={15} color={c.accent} /><Text style={s.link}>Volver a solicitudes</Text></Pressable>
        {!data && !error ? <ActivityIndicator style={{ marginTop: 48 }} color={c.accent} size="large" /> : null}
        {error && !data ? <><Notice text={error} /><Button label="Reintentar" onPress={load} /></> : null}
        {data && f ? <>
          <View style={{ gap: 12 }}>
            <PageTitle title={data.customer.name} description={`Solicitud ${data.id.slice(0, 8).toUpperCase()} · Creada ${longDay(data.createdAt)}`} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}><StatusBadge status={data.status} label={statusLabels[data.status] ?? data.status} />{data.customer.isNew ? <Tag tone="accent" label="Cliente nuevo" /> : null}</View>
            <Text style={s.small}>Vendedor que registró la solicitud: <Text style={{ fontWeight: "600", color: c.secondary }}>{data.sellerName ?? "Usuario registrado"}</Text></Text>
          </View>
          {data.webOnlyReason && data.canReview ? <Notice text={data.webOnlyReason} /> : null}

          <Panel flush>
            <View style={s.section}>
              <SectionTitle icon={UserRound} right={data.customer.id ? <CustomerLink label="Ver ficha" onPress={() => onCustomer(data.customer.id!)} /> : null}>Cliente</SectionTitle>
              <CustomerLabel name={data.customer.name} />
              <View style={{ gap: 16 }}>
                <Field label="Documento" value={data.customer.identityNumber} />
                <Field label="Teléfono" value={data.customer.phone} />
                <Field label="Redes sociales" value={data.customer.socialMedia ?? "No registradas"} />
                <Field label="Dirección" value={data.customer.address ?? "No registrada"} />
                <Field label="Ubicación de la casa" value={data.customer.homeLocation ?? "No registrada"} />
                <Field label="Dirección del trabajo" value={data.customer.workAddress ?? "No registrada"} />
                <Field label="Empleo / empresa" value={data.customer.employer} />
                <Field label="Ingreso mensual" value={data.customer.monthlyIncome !== null ? money(data.customer.monthlyIncome) : null} />
                <Field label="Referencia personal" value={data.customer.referenceText ?? "No registrada"} />
              </View>
            </View>
            <View style={[s.section, s.divider]}>
              <SectionTitle icon={Smartphone}>Equipo</SectionTitle>
              <View>
                <Text style={s.small}>{data.device.brand}</Text>
                <Text style={s.model}>{data.device.model ?? "Sin modelo"}</Text>
                <View style={s.condition}><Text style={{ fontSize: 13, color: c.secondary }}>{data.device.condition === "used" ? "Usado" : "Nuevo"}</Text></View>
              </View>
              <Field label="IMEI" value={data.device.imei} mono />
              {data.device.serialNumber ? <Field label="Serie" value={data.device.serialNumber} mono /> : null}
              <Field label="Sucursal de origen" value={data.device.inventoryBranch ?? "No registrada"} />
              <View><Text style={s.small}>Precio de venta</Text><Text style={s.price}>{money(f.salePrice)}</Text></View>
            </View>
          </Panel>

          <Panel>
            <SectionTitle>Documentos del cliente</SectionTitle>
            <Text style={[s.small, { marginTop: 8 }]}>{data.documentConsentAt ? `Consentimiento del cliente registrado el ${dayOf(data.documentConsentAt)}.` : "Aún no hay consentimiento registrado para esta solicitud."}</Text>
            {documentTypes.map(([type, label], index) => {
              const rows = data.documents.filter((doc) => doc.type === type);
              return (
                <View key={type} style={[{ paddingVertical: 14 }, index > 0 && s.divider]}>
                  <Text style={s.strong}>{label}</Text>
                  {rows.length ? <View style={s.docGrid}>{rows.map((doc) => {
                    const isImage = doc.contentType?.startsWith("image/");
                    return (
                      <View key={doc.id} style={{ width: 112 }}>
                        <Pressable accessibilityRole="button" accessibilityLabel={isImage ? `Ver ${doc.label}` : `Abrir ${doc.label}`} onPress={() => isImage ? setPreview({ docId: doc.id, label: doc.label }) : openFile(doc.id, doc.label, () => documentImageSource(data.id, doc.id))}>
                          {isImage ? <Image source={documentImageSource(data.id, doc.id)} style={s.thumb} resizeMode="cover" /> : <View style={[s.thumb, s.pdf]}>{opening === doc.id ? <ActivityIndicator color={c.accent} /> : <Text style={{ fontWeight: "700", color: c.muted }}>PDF</Text>}<Text style={s.tiny}>{opening === doc.id ? "Abriendo…" : "Toca para abrir"}</Text></View>}
                        </Pressable>
                        <Text style={[s.tiny, { marginTop: 6 }]}>Subido el {dayOf(doc.createdAt)}</Text>
                      </View>
                    );
                  })}</View> : <Text style={[s.small, { marginTop: 4 }]}>Sin archivo.</Text>}
                </View>
              );
            })}
          </Panel>

          {data.income ? (
            <Panel>
              <SectionTitle>Fuente de ingresos</SectionTitle>
              <Text style={[s.fieldText, { marginTop: 8 }]}>{data.income.label}</Text>
              {data.income.documents.map((doc) => {
                const field = doc.field;
                return field ? (
                  <Pressable key={doc.label} accessibilityRole="button" accessibilityLabel={`Abrir ${doc.label}`} onPress={() => openFile(field, doc.label, () => businessDocumentSource(data.id, field))} style={[s.quota, { minHeight: 44 }]}>
                    <Text style={[s.small, { flex: 1 }]}>{doc.label}</Text>{opening === field ? <ActivityIndicator color={c.accent} /> : <Text style={s.link}>{doc.state}</Text>}
                  </Pressable>
                ) : <View key={doc.label} style={{ marginTop: 12 }}><Line label={doc.label} value={doc.state} /></View>;
              })}
            </Panel>
          ) : null}

          <EvaluationPanel data={data} onCustomer={onCustomer} />
          <SchedulePanel rows={f.schedule} caption={`Condiciones guardadas · ${f.termMonths ?? "—"} meses · ${f.frequency === "fortnightly" ? "Quincenal" : "Mensual"}`} />

          <Panel>
            <View style={{ marginBottom: 16 }}><SectionTitle icon={FileClock}>Historial de evaluación</SectionTitle></View>
            {data.events.length ? data.events.map((event, index) => {
              const tone = event.toStatus === "rejected" ? c.danger : event.toStatus === "approved" ? c.positive : c.accent;
              const last = index === data.events.length - 1;
              return (
                <View key={event.id} style={s.event}>
                  <View style={s.track}><View style={[s.dot, { borderColor: tone }]} />{!last ? <View style={s.rail} /> : null}</View>
                  <View style={{ flex: 1, paddingBottom: last ? 0 : 22 }}>
                    <Text style={s.strong}>{eventLabels[event.type] ?? "Actualización de solicitud"}</Text>
                    <Text style={s.small}>{dateTime(event.createdAt)}</Text>
                    {event.fromStatus ? <Text style={[s.tiny, { marginTop: 4 }]}>{statusLabels[event.fromStatus] ?? event.fromStatus} → {statusLabels[event.toStatus ?? ""] ?? event.toStatus}</Text> : null}
                    {event.notes ? <Text style={[s.fieldText, { marginTop: 4 }]}>{event.notes}</Text> : null}
                  </View>
                </View>
              );
            }) : <Text style={s.small}>Sin movimientos registrados.</Text>}
          </Panel>

          <QuotePanel data={data} />

          {data.reviewNotes ? <Panel><Text style={s.strong}>Nota de revisión</Text><Text style={[s.fieldText, { marginTop: 8 }]}>{data.reviewNotes}</Text>{data.additionalCharge ? <Text style={[s.tiny, { marginTop: 8 }]}>Cargo adicional aprobado: {data.additionalCharge}</Text> : null}</Panel> : null}
          {data.canReview ? (
            <Panel>
              <SectionTitle icon={ClipboardCheck}>Decisión de evaluación</SectionTitle>
              <Text style={[s.small, { marginTop: 8, marginBottom: 14 }]}>La puntuación automática es una recomendación interna. La decisión final corresponde al personal autorizado y debe quedar justificada.</Text>
              <Button kind="secondary" label="Solicitar documentación" onPress={() => setDecision("documents_requested")} />
            </Panel>
          ) : null}
          {data.status === "approved" ? (
            <Panel style={data.loan?.status === "active" ? { backgroundColor: c.positiveSoft, borderColor: c.positiveLine } : undefined}>
              <Text style={[s.strong, data.loan?.status === "active" && { color: c.positive }]}>{data.loan?.status === "active" ? "Préstamo activo" : "Formalización y activación"}</Text>
              <Text style={[s.small, { marginTop: 8 }, data.loan?.status === "active" && { color: c.positive }]}>{data.loan?.status === "active" ? `Inicial registrado · Entrega ${data.loan.deliveredAt ? dateOnly(data.loan.deliveredAt) : "—"}` : data.loan && data.loan.status !== "approved" ? "Este financiamiento ya no está pendiente de entrega." : "El préstamo aprobado requiere pago del inicial, contrato firmado y entrega antes de aceptar cobros."}</Text>
              {data.loan?.status === "approved" ? <View style={{ marginTop: 14 }}><Button iconRight={ArrowUpRight} label="Preparar entrega en la web" onPress={() => openWeb(`/solicitudes/${data.id}/entrega`)} /></View> : null}
            </Panel>
          ) : null}
        </> : null}
      </ScrollView>

      {data?.canReview ? (
        <View style={[s.actions, { paddingBottom: embedded ? 96 + insets.bottom : 12 + insets.bottom }]}>
          <View style={{ flex: 1 }}><Button label="Rechazar" kind="danger" onPress={() => setDecision("rejected")} /></View>
          <View style={{ flex: 1.4 }}><Button label="Aprobar" kind="positive" disabled={Boolean(data.webOnlyReason)} onPress={() => setDecision("approved")} /></View>
        </View>
      ) : null}
      {preview && data ? (
        <Modal transparent animationType="fade" onRequestClose={() => setPreview(null)} statusBarTranslucent navigationBarTranslucent>
          <Pressable style={s.viewer} onPress={() => setPreview(null)}>
            <Text style={s.viewerTitle}>{preview.label}</Text>
            <Image source={documentImageSource(data.id, preview.docId)} style={{ width: "100%", height: "78%" }} resizeMode="contain" />
            <Text style={s.viewerClose}>Toca para cerrar</Text>
          </Pressable>
        </Modal>
      ) : null}
      {decision && data ? <DecisionSheet id={id} decision={decision} adjustment={data.needsChargeReview ? f?.proposedAdjustment ?? null : null} onCancel={() => setDecision(null)} onDone={onDone} /> : null}
    </View>
  );
}

function CustomerLink({ label, onPress }: { label: string; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return <Pressable accessibilityRole="button" onPress={onPress} hitSlop={12} style={s.back}><Text style={s.link}>{label}</Text><ArrowUpRight size={14} color={c.accent} /></Pressable>;
}

function EvaluationPanel({ data, onCustomer }: { data: ApplicationDetail; onCustomer: (id: string) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const ev = data.evaluation;
  if (!ev) return null;
  const alerts = ev.comparison?.requiresManualReview ? ev.comparison.alerts : null;
  const metric = (label: string, value: string, foot: string, accent?: boolean): ReactNode => (
    <View style={s.metric}><Text style={s.metricLabel}>{label}</Text><Text style={[s.metricValue, accent && { color: c.accent }]}>{value}</Text><Text style={s.tiny}>{foot}</Text></View>
  );
  return (
    <Panel>
      <SectionTitle icon={ShieldCheck}>Evaluación crediticia interna y capacidad</SectionTitle>
      <View style={{ gap: 12, marginVertical: 16 }}>
        {metric("Score interno", ev.totalScore !== null ? `${ev.totalScore}/100` : "Sin calificar", ev.riskLabel)}
        {metric("Capacidad mensual", money(ev.monthlyPaymentCapacity), `Cuota equiv. sol.: ${money(ev.comparison?.monthlyEquivalentInstallment)}`)}
        {metric("Precio máx. sugerido", money(ev.recommendedMaxSalePrice), `Solicitado: ${money(data.financing.salePrice)}`, true)}
        {metric("Impacto en capacidad", `${ev.comparison?.capacityUtilizationPercent ?? 0}%`, `Mora activa: ${data.overdueInstallments} cuotas`)}
      </View>
      {alerts ? (
        <View style={[s.callout, { backgroundColor: c.warningSoft, borderColor: c.warningLine }]}>
          <View style={s.calloutTop}><AlertTriangle size={14} color={c.warning} /><Text style={[s.calloutText, { fontWeight: "700", color: c.warning }]}>Alerta de capacidad / riesgo — Requiere revisión manual justificada</Text></View>
          {alerts.map((alert) => <Text key={alert} style={[s.calloutText, { flex: 0, color: c.warning }]}>• {alert}</Text>)}
        </View>
      ) : (
        <View style={[s.callout, s.calloutTop, { backgroundColor: c.positiveSoft, borderColor: c.positiveLine }]}><CheckCircle2 size={15} color={c.positive} /><Text style={[s.calloutText, { color: c.positive }]}>El precio del equipo ({money(data.financing.salePrice)}) y la cuota solicitada se encuentran dentro del límite orientativo del cliente.</Text></View>
      )}
      {ev.positiveDrivers.length ? <Text style={[s.drivers, { color: c.positive }]}>+ {ev.positiveDrivers.join("\n+ ")}</Text> : null}
      {ev.negativeDrivers.length ? <Text style={[s.drivers, { color: c.danger }]}>− {ev.negativeDrivers.join("\n− ")}</Text> : null}
      {ev.missingFields.length ? <Text style={[s.drivers, { color: c.warning }]}>Faltan datos: {ev.missingFields.join(", ")}</Text> : null}
      {data.customer.id ? <View style={{ marginTop: 16 }}><CustomerLink label="Abrir perfil crediticio completo" onPress={() => onCustomer(data.customer.id!)} /></View> : null}
    </Panel>
  );
}

function SchedulePanel({ rows, caption }: { rows: ScheduleRow[]; caption: string }) {
  const s = useStyles();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <Panel>
      <SectionTitle>Cronograma de cuotas</SectionTitle>
      <Text style={[s.tiny, { marginTop: 4, marginBottom: 8 }]}>{caption}</Text>
      {rows.map((row, index) => (
        <View key={row.sequence} style={[{ paddingVertical: 14 }, index > 0 && s.divider]}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === row.sequence }} onPress={() => setOpen(open === row.sequence ? null : row.sequence)} style={s.quota}>
            <View><Text style={[s.strong, { fontWeight: "700" }]}>Cuota {row.sequence}</Text><Text style={[s.small, { marginTop: 4 }]}>{dateOnly(row.dueDate)}</Text></View>
            <View style={{ alignItems: "flex-end" }}><Text style={s.quotaAmount}>{money(row.amount)}</Text><Text style={[s.tiny, s.quotaLink]}>{open === row.sequence ? "Ocultar detalle" : "Ver detalle"}</Text></View>
          </Pressable>
          {open === row.sequence ? <View style={s.quotaDetail}><Line label="Capital" value={money(row.principal)} /><Line label="Interés" value={money(row.interest)} /><Line label="Gastos" value={money(row.legalExpenses)} /><Line label="Ajuste" value={money(row.proposedAdjustment)} /></View> : null}
        </View>
      ))}
    </Panel>
  );
}

/** Tarjeta de la cuota (recuadro azul oscuro) con el desglose y la recuperación. */
function QuotePanel({ data }: { data: ApplicationDetail }) {
  const s = useStyles();
  const { c } = useTheme();
  const f = data.financing;
  const groups: { first: number; last: number; amount: string }[] = [];
  for (const row of f.schedule) {
    const previous = groups[groups.length - 1];
    if (previous?.amount === row.amount) previous.last = row.sequence;
    else groups.push({ first: row.sequence, last: row.sequence, amount: row.amount });
  }
  const variable = groups.length > 1;
  const r = f.recovery;
  return (
    <Panel flush>
      <View style={s.quoteTop}>
        <Text style={s.quoteLabel}>{variable ? "Cuota inicial por tramos" : f.adjustmentRequired ? "Cuota fija propuesta" : "Cuota fija"}</Text>
        <Text style={s.quoteValue}>{money(f.installment)}</Text>
        <Text style={s.quoteText}>{f.installmentCount ?? "—"} cuotas · {f.frequency === "fortnightly" ? "Quincenal" : "Mensual"}</Text>
      </View>
      <View style={{ padding: 20, gap: 12 }}>
        {variable ? (
          <View style={[s.callout, { backgroundColor: c.accentSoft, borderColor: c.accentLine }]}>
            <Text style={[s.calloutText, { flex: 0, fontWeight: "600", color: c.accent }]}>Cuotas {frequencyLabel(f.frequency)}es</Text>
            {groups.map((group) => <View key={group.first} style={s.quota}><Text style={[s.calloutText, { color: c.accent }]}>{group.first === group.last ? `Cuota ${group.first}` : `Cuotas ${group.first}–${group.last}`}</Text><Text style={{ fontSize: 13, fontWeight: "700", color: c.accent }}>{money(group.amount)}</Text></View>)}
          </View>
        ) : null}
        <Line label={`Inicial (${f.downPaymentPercent ?? "—"}%)`} value={money(f.downPayment)} />
        <Line label="Capital financiado" value={money(f.principal)} />
        <Line label={`Interés simple (${f.annualRatePercent ?? "—"}%)`} value={money(f.baseInterest)} />
        <Line label="Gastos legales" value={money(f.legalExpenses)} />
        {f.roundedUp ? <Line label="Ajuste por redondeo de cuotas" value={money(f.proposedAdjustment)} /> : null}
        <View style={[s.divider, { paddingTop: 12 }]}><Line strong label="Total estimado al cliente" value={money(f.totalCustomerPays)} /></View>
        <View style={s.recovery}>
          <Line strong label={r.level ? "Recuperación · primeros 6 meses" : "Recuperación histórica · mitad del plazo"} value={r.level ? "Orientativa" : r.enabled ? r.met ? "Cumple" : "Revisar" : "Referencia"} />
          <Line label="Inicial y cuotas previstas" value={money(r.amount)} />
          {r.enabled ? <Text style={s.tiny}>Referencia del equipo: {money(r.target)}</Text> : null}
        </View>
        {f.adjustmentRequired ? <Notice text={`Ajuste propuesto ${money(f.proposedAdjustment)}: separado de interés y gastos; requiere categoría comercial, soporte contractual y aprobación expresa.`} /> : null}
        <Text style={s.tiny}>{f.isPreview ? "Estimación si se aprueba hoy. Fechas definitivas al aprobar. " : ""}{f.contractMissing ? "No se pudo cargar el contrato; se muestra la cotización original. " : ""}Primera cuota: {dateOnly(f.firstInstallmentDate)} · Vencimiento final: {dateOnly(f.finalDueDate)}</Text>
      </View>
    </Panel>
  );
}

function DecisionSheet({ id, decision, adjustment, onCancel, onDone }: { id: string; decision: Decision; adjustment: string | null; onCancel: () => void; onDone: (message: string) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const text = decisionText[decision];
  const askCharge = decision === "approved" && adjustment !== null;
  const [notes, setNotes] = useState("");
  const [category, setCategory] = useState("");
  const [basis, setBasis] = useState("");
  const [attested, setAttested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (text.noteRequired && !notes.trim()) { setError("Escribe un motivo para rechazar o solicitar documentos."); return; }
    if (askCharge && (!category.trim() || !basis.trim() || !attested)) { setError("Completa la aprobación y soporte del cargo adicional."); return; }
    setBusy(true); setError(null);
    try {
      await reviewApplication(id, { decision, notes: notes.trim(), ...(askCharge ? { additionalChargeCategory: category.trim(), additionalChargeBasis: basis.trim(), additionalChargeAttested: attested } : {}) });
      onDone(decision === "approved" ? "La solicitud se aprobó y el cronograma contractual quedó generado." : decision === "rejected" ? "La solicitud fue rechazada y la decisión quedó registrada." : "La documentación quedó solicitada y se registró en el historial.");
    } catch (e) { setError(e instanceof ApiError ? e.message : "No se pudo registrar la decisión."); setBusy(false); }
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={busy ? () => undefined : onCancel} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={s.backdrop} behavior="padding">
        <Pressable accessibilityLabel="Cerrar" style={{ flex: 1 }} onPress={busy ? undefined : onCancel} />
        <ScrollView style={s.sheet} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, paddingBottom: 24 + insets.bottom, gap: 14 }}>
          <Text style={s.sheetTitle}>{text.title}</Text>
          {error ? <Notice text={error} /> : null}
          <Input label="Nota / justificación de la decisión" multiline value={notes} onChangeText={setNotes} placeholder={text.hint} maxLength={2000} style={{ minHeight: 96, textAlignVertical: "top" }} />
          {askCharge ? <>
            <Notice text={`Ajuste propuesto: ${money(adjustment)}. Para aprobarlo, confirma una categoría comercial y su soporte contractual.`} />
            <Input label="Categoría comercial *" value={category} onChangeText={setCategory} maxLength={100} />
            <Input label="Soporte contractual *" multiline value={basis} onChangeText={setBasis} maxLength={1000} style={{ minHeight: 76, textAlignVertical: "top" }} />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Switch value={attested} onValueChange={setAttested} trackColor={{ true: c.action, false: c.field }} /><Text style={[s.fieldText, { flex: 1 }]}>Confirmo expresamente el ajuste adicional.</Text></View>
          </> : null}
          <Button label={text.confirm} kind={text.kind} onPress={confirm} busy={busy} />
          <Button label="Cancelar" kind="secondary" onPress={onCancel} disabled={busy} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = themed((c) => ({
  content: { padding: 16, paddingTop: 20, gap: 20 },
  back: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start" },
  link: { fontSize: 13, fontWeight: "600", color: c.accent },
  small: { fontSize: 13, lineHeight: 20, color: c.muted },
  tiny: { fontSize: 11, lineHeight: 17, color: c.muted },
  strong: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: c.ink },
  fieldText: { fontSize: 14, lineHeight: 21, color: c.secondary },
  section: { padding: 20, gap: 18 },
  divider: { borderTopWidth: 1, borderTopColor: c.line },
  model: { marginTop: 4, fontSize: 18, lineHeight: 26, fontWeight: "600", color: c.ink },
  condition: { alignSelf: "flex-start", marginTop: 8, borderRadius: 6, backgroundColor: c.soft, paddingHorizontal: 10, paddingVertical: 4 },
  price: { marginTop: 4, fontSize: 20, lineHeight: 28, fontWeight: "700", letterSpacing: -0.6, color: c.ink },
  docGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 10 },
  thumb: { width: 112, height: 112, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.subtle },
  pdf: { alignItems: "center", justifyContent: "center", gap: 4 },
  metric: { borderWidth: 1, borderColor: c.line, borderRadius: 8, backgroundColor: c.subtle, padding: 12 },
  metricLabel: { fontSize: 11, fontWeight: "600", letterSpacing: 0.9, textTransform: "uppercase", color: c.muted },
  metricValue: { marginTop: 4, fontSize: 18, lineHeight: 26, fontWeight: "800", letterSpacing: -0.5, color: c.ink },
  callout: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 6 },
  calloutTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  calloutText: { flex: 1, fontSize: 13, lineHeight: 20 },
  drivers: { marginTop: 12, fontSize: 13, lineHeight: 20 },
  quota: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  quotaAmount: { fontSize: 14, fontWeight: "700", letterSpacing: -0.4, color: c.accent },
  quotaLink: { marginTop: 4, color: c.accent },
  quotaDetail: { marginTop: 14, borderRadius: 12, backgroundColor: c.subtle, padding: 12, gap: 8 },
  event: { flexDirection: "row", gap: 14 },
  track: { width: 14, alignItems: "center" },
  dot: { width: 14, height: 14, marginTop: 3, borderRadius: 7, borderWidth: 3, backgroundColor: c.surface },
  rail: { flex: 1, width: 1, backgroundColor: c.line },
  quoteTop: { backgroundColor: "#09203D", padding: 20 },
  quoteLabel: { fontSize: 11, fontWeight: "600", letterSpacing: 1.5, textTransform: "uppercase", color: "#BEDBFF" },
  quoteValue: { marginTop: 8, fontSize: 24, lineHeight: 32, fontWeight: "700", color: "#FFFFFF" },
  quoteText: { marginTop: 4, fontSize: 13, color: "#DBEAFE" },
  recovery: { borderWidth: 1, borderColor: c.line, borderRadius: 8, backgroundColor: c.subtle, padding: 12, gap: 6 },
  actions: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingTop: 12, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line },
  viewer: { flex: 1, alignItems: "center", justifyContent: "center", padding: 12, backgroundColor: "rgba(0,0,0,0.92)" },
  viewerTitle: { marginBottom: 12, fontSize: 16, fontWeight: "700", color: "#FFFFFF" },
  viewerClose: { marginTop: 12, fontSize: 13, color: "#DBEAFE" },
  backdrop: { flex: 1, backgroundColor: "rgba(5,15,32,0.42)" },
  sheet: { flexGrow: 0, maxHeight: "85%", borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: c.surface },
  sheetTitle: { fontSize: 20, lineHeight: 28, fontWeight: "700", letterSpacing: -0.4, color: c.ink },
}));
