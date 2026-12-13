import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { ApiError, documentImageSource, fetchApplication, reviewApplication, type ApplicationDetail, type ReviewPayload } from "../api";
import { dateOnly, dateTime, eventLabels, frequencyLabel, money } from "../format";
import { colors } from "../theme";
import { Button, Card, Notice, Pill, Row } from "../ui";

type Decision = ReviewPayload["decision"];
const decisionText: Record<Decision, { title: string; confirm: string; kind: "positive" | "danger" | "primary"; noteRequired: boolean; hint: string }> = {
  approved: { title: "Aprobar solicitud", confirm: "Sí, aprobar", kind: "positive", noteRequired: false, hint: "Nota (opcional)" },
  rejected: { title: "Rechazar solicitud", confirm: "Rechazar", kind: "danger", noteRequired: true, hint: "Motivo del rechazo (obligatorio)" },
  documents_requested: { title: "Pedir documentos", confirm: "Pedir documentos", kind: "primary", noteRequired: true, hint: "¿Qué documentos faltan? (obligatorio)" },
};

function riskTone(level: string): "ok" | "warn" | "bad" | "info" {
  return level === "low" || level === "moderate_low" ? "ok" : level === "review_required" ? "warn" : level === "high" ? "bad" : "info";
}

export function DetailScreen({ id, onBack, onDone }: { id: string; onBack: () => void; onDone: (message: string) => void }) {
  const [data, setData] = useState<ApplicationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [preview, setPreview] = useState<{ docId: string; label: string } | null>(null);

  const load = useCallback(async () => {
    try { setData(await fetchApplication(id)); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : "No se pudo cargar la solicitud."); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const f = data?.financing;
  const ev = data?.evaluation;
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={s.header}>
        <Pressable onPress={onBack} hitSlop={12}><Text style={s.back}>‹ Volver</Text></Pressable>
        <Text style={s.title} numberOfLines={1}>{data?.customer.name ?? "Solicitud"}</Text>
      </View>
      {!data && !error ? <ActivityIndicator style={{ marginTop: 48 }} color={colors.accent} size="large" /> : null}
      {error && !data ? <View style={{ padding: 16 }}><Notice tone="bad" text={error} /><Button label="Reintentar" onPress={load} /></View> : null}
      {data && f ? (
        <>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 }}>
            {data.webOnlyReason && data.canReview ? <Notice text={data.webOnlyReason} /> : null}
            {!data.canReview ? <Notice tone="ok" text={data.status === "approved" ? "Esta solicitud ya fue aprobada." : data.status === "rejected" ? "Esta solicitud ya fue rechazada." : "No puedes decidir esta solicitud."} /> : null}

            <Card title="Financiamiento">
              <Row label="Precio de venta" value={money(f.salePrice)} strong />
              <Row label="Inicial" value={`${money(f.downPayment)}${f.downPaymentPercent ? ` (${f.downPaymentPercent}%)` : ""}`} />
              <Row label="A financiar" value={money(f.principal)} />
              <Row label="Cuota" value={`${money(f.installment)} ${frequencyLabel(f.frequency)}`} strong />
              <Row label="Cantidad de cuotas" value={f.installmentCount ? String(f.installmentCount) : null} />
              <Row label="Plazo" value={f.termMonths ? `${f.termMonths} meses` : null} />
              <Row label="Total a pagar" value={money(f.totalCustomerPays)} />
              <Row label="Primera cuota" value={dateOnly(f.firstInstallmentDate)} />
              <Row label="Última cuota" value={dateOnly(f.finalDueDate)} />
              {f.proposedAdjustment && Number(f.proposedAdjustment) > 0 ? <Row label="Ajuste propuesto" value={money(f.proposedAdjustment)} /> : null}
            </Card>

            {ev ? (
              <Card title="Evaluación interna">
                <View style={s.scoreRow}>
                  <Text style={s.score}>{ev.totalScore !== null ? `${ev.totalScore}/100` : "Sin calificar"}</Text>
                  <Pill text={ev.riskLabel} tone={riskTone(ev.riskLevel)} />
                </View>
                <Row label="Capacidad mensual" value={money(ev.monthlyPaymentCapacity)} />
                <Row label="Cuota equivalente mensual" value={money(ev.comparison?.monthlyEquivalentInstallment)} />
                {ev.comparison ? <Row label="Uso de la capacidad" value={`${ev.comparison.capacityUtilizationPercent}%`} /> : null}
                <Row label="Precio máx. recomendado" value={money(ev.recommendedMaxSalePrice)} />
                <Row label="Inicial recomendada" value={money(ev.recommendedDownPayment)} />
                {ev.comparison?.alerts.map((alert) => <Notice key={alert} text={alert} />)}
                {ev.comparison?.recommendationText ? <Text style={s.recommendation}>{ev.comparison.recommendationText}</Text> : null}
                {ev.positiveDrivers.length ? <Text style={[s.drivers, { color: colors.positive }]}>+ {ev.positiveDrivers.join("\n+ ")}</Text> : null}
                {ev.negativeDrivers.length ? <Text style={[s.drivers, { color: colors.danger }]}>− {ev.negativeDrivers.join("\n− ")}</Text> : null}
                {ev.missingFields.length ? <Text style={s.missing}>Faltan datos: {ev.missingFields.join(", ")}</Text> : null}
              </Card>
            ) : null}

            <Card title="Cliente">
              <Row label="Cédula" value={data.customer.identityNumber} />
              <Row label="Teléfono" value={data.customer.phone} />
              <Row label="Dirección" value={data.customer.address} />
              <Row label="Trabajo" value={data.customer.employer} />
              <Row label="Dirección del trabajo" value={data.customer.workAddress} />
              <Row label="Ingreso mensual" value={data.customer.monthlyIncome !== null ? money(data.customer.monthlyIncome) : null} />
              {data.customer.reference ? <Row label="Referencia" value={[data.customer.reference.relationship, data.customer.reference.name, data.customer.reference.phone].filter(Boolean).join(" · ")} /> : null}
            </Card>

            <Card title="Equipo">
              <Row label="Equipo" value={[data.device.brand, data.device.model].filter(Boolean).join(" ")} strong />
              <Row label="Condición" value={data.device.condition} />
              <Row label="IMEI" value={data.device.imei} />
              <Row label="Serie" value={data.device.serialNumber} />
            </Card>

            <Card title="Documentos">
              {data.documents.length === 0 ? <Text style={s.noDocs}>Esta solicitud no tiene documentos subidos.</Text> : (
                <View style={s.docGrid}>
                  {data.documents.map((doc) => {
                    const isImage = doc.contentType?.startsWith("image/");
                    return (
                      <View key={doc.id} style={s.docItem}>
                        {isImage ? (
                          <Pressable onPress={() => setPreview({ docId: doc.id, label: doc.label })} accessibilityLabel={`Ver ${doc.label}`}>
                            <Image source={documentImageSource(data.id, doc.id)} style={s.thumb} resizeMode="cover" />
                          </Pressable>
                        ) : (
                          <View style={[s.thumb, s.pdfThumb]}><Text style={s.pdfText}>PDF</Text></View>
                        )}
                        <Text style={s.docLabel} numberOfLines={2}>{doc.label}</Text>
                        {!isImage ? <Text style={s.docHint}>Ábrelo desde la web</Text> : null}
                      </View>
                    );
                  })}
                </View>
              )}
            </Card>

            <Card title="Historial">
              <Row label="Vendedor" value={data.sellerName} />
              {data.events.map((event) => <Row key={event.id} label={dateTime(event.createdAt)} value={`${eventLabels[event.type] ?? event.type}${event.notes ? `\n${event.notes}` : ""}`} />)}
            </Card>
          </ScrollView>

          {data.canReview ? (
            <View style={s.actions}>
              <View style={{ flex: 1 }}><Button label="Rechazar" kind="danger" onPress={() => setDecision("rejected")} /></View>
              <View style={{ flex: 1.4 }}><Button label="Aprobar" kind="positive" disabled={Boolean(data.webOnlyReason)} onPress={() => setDecision("approved")} /></View>
            </View>
          ) : null}
          {data.canReview ? <Pressable onPress={() => setDecision("documents_requested")} style={s.docsLink}><Text style={{ color: colors.accent, fontWeight: "700" }}>Pedir documentos</Text></Pressable> : null}
        </>
      ) : null}
      {preview && data ? (
        <Modal transparent animationType="fade" onRequestClose={() => setPreview(null)}>
          <Pressable style={s.viewer} onPress={() => setPreview(null)}>
            <Text style={s.viewerTitle}>{preview.label}</Text>
            <Image source={documentImageSource(data.id, preview.docId)} style={s.viewerImage} resizeMode="contain" />
            <Text style={s.viewerClose}>Toca para cerrar</Text>
          </Pressable>
        </Modal>
      ) : null}
      {decision && data ? <DecisionSheet id={id} decision={decision} needsCharge={data.needsChargeReview} onCancel={() => setDecision(null)} onDone={onDone} /> : null}
    </View>
  );
}

function DecisionSheet({ id, decision, needsCharge, onCancel, onDone }: { id: string; decision: Decision; needsCharge: boolean; onCancel: () => void; onDone: (message: string) => void }) {
  const text = decisionText[decision];
  const askCharge = decision === "approved" && needsCharge;
  const [notes, setNotes] = useState("");
  const [category, setCategory] = useState("");
  const [basis, setBasis] = useState("");
  const [attested, setAttested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (text.noteRequired && !notes.trim()) { setError("Escribe una nota."); return; }
    if (askCharge && (!category.trim() || !basis.trim() || !attested)) { setError("El ajuste propuesto necesita categoría, soporte y tu confirmación."); return; }
    setBusy(true); setError(null);
    try {
      await reviewApplication(id, { decision, notes: notes.trim(), ...(askCharge ? { additionalChargeCategory: category.trim(), additionalChargeBasis: basis.trim(), additionalChargeAttested: attested } : {}) });
      onDone(decision === "approved" ? "Solicitud aprobada." : decision === "rejected" ? "Solicitud rechazada." : "Documentación solicitada.");
    } catch (e) { setError(e instanceof ApiError ? e.message : "No se pudo registrar la decisión."); setBusy(false); }
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={onCancel}>
      <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={{ flex: 1 }} onPress={busy ? undefined : onCancel} />
        <ScrollView style={s.sheet} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20 }}>
          <Text style={s.sheetTitle}>{text.title}</Text>
          {error ? <Notice tone="bad" text={error} /> : null}
          <TextInput style={[s.input, { minHeight: 90, textAlignVertical: "top" }]} multiline value={notes} onChangeText={setNotes} placeholder={text.hint} maxLength={2000} />
          {askCharge ? (
            <>
              <TextInput style={s.input} value={category} onChangeText={setCategory} placeholder="Categoría del ajuste" maxLength={100} />
              <TextInput style={[s.input, { minHeight: 70, textAlignVertical: "top" }]} multiline value={basis} onChangeText={setBasis} placeholder="Soporte contractual del ajuste" maxLength={1000} />
              <View style={s.attest}><Switch value={attested} onValueChange={setAttested} /><Text style={{ flex: 1, color: colors.secondary, fontSize: 14 }}>Confirmo expresamente el ajuste adicional.</Text></View>
            </>
          ) : null}
          <View style={{ height: 8 }} />
          <Button label={text.confirm} kind={text.kind} onPress={confirm} busy={busy} />
          <Button label="Cancelar" kind="ghost" onPress={onCancel} disabled={busy} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  header: { backgroundColor: colors.navy, paddingTop: 52, paddingBottom: 14, paddingHorizontal: 16 },
  back: { color: "#BFD3F2", fontSize: 16, fontWeight: "700", marginBottom: 4 },
  title: { color: "#fff", fontSize: 22, fontWeight: "800" },
  scoreRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  score: { fontSize: 26, fontWeight: "800", color: colors.ink },
  recommendation: { color: colors.secondary, fontSize: 13, lineHeight: 19, marginTop: 4 },
  drivers: { fontSize: 13, lineHeight: 19, marginTop: 8 },
  missing: { fontSize: 13, color: colors.warning, marginTop: 8 },
  actions: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line },
  noDocs: { color: colors.muted, fontSize: 14 },
  docGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  docItem: { width: 104 },
  thumb: { width: 104, height: 104, borderRadius: 12, backgroundColor: colors.canvas, borderWidth: 1, borderColor: colors.line },
  pdfThumb: { alignItems: "center", justifyContent: "center" },
  pdfText: { fontSize: 18, fontWeight: "800", color: colors.muted },
  docLabel: { fontSize: 12, fontWeight: "700", color: colors.ink, marginTop: 6 },
  docHint: { fontSize: 11, color: colors.muted },
  viewer: { flex: 1, backgroundColor: "rgba(0,0,0,0.92)", alignItems: "center", justifyContent: "center", padding: 12 },
  viewerTitle: { color: "#fff", fontSize: 16, fontWeight: "800", marginBottom: 12 },
  viewerImage: { width: "100%", height: "78%" },
  viewerClose: { color: "#BFD3F2", fontSize: 13, marginTop: 12 },
  docsLink: { alignItems: "center", paddingVertical: 12, backgroundColor: colors.surface },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "85%", flexGrow: 0 },
  sheetTitle: { fontSize: 20, fontWeight: "800", color: colors.ink, marginBottom: 12 },
  input: { borderWidth: 1, borderColor: "#C7C7CC", borderRadius: 12, padding: 12, fontSize: 16, color: colors.ink, marginBottom: 10 },
  attest: { flexDirection: "row", alignItems: "center", gap: 10 },
});
