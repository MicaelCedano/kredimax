import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { fetchNotices, noticeReply, type PendingNotice, type SentNotice } from "../api";
import { dateOnly, dateTime, money } from "../format";
import { MessageCircle } from "../icons";
import { RowGrid } from "../layout";
import { Chips, FormSheet, Page, useStyles } from "../page";
import { useNav } from "../nav";
import { useTheme } from "../theme";
import { errorText, useRemote } from "../useRemote";
import { Button, CustomerLabel, EmptyState, Input, Notice, Panel, PanelHeading, Tag } from "../ui";
import { NoticeSheet } from "./NoticeSheet";

type NoticeView = "pending" | "sent" | "unanswered";
const kindTone: Record<string, "accent" | "warning" | "danger"> = { recordatorio: "accent", cuota_vencida: "warning", aviso_mora: "danger" };

/** Avisos por WhatsApp: pendientes, enviados y sin respuesta, como /avisos en la web. */
export function NoticesScreen() {
  const s = useStyles();
  const { c } = useTheme();
  const { open } = useNav();
  const [view, setView] = useState<NoticeView>("pending");
  const [target, setTarget] = useState<PendingNotice | null>(null);
  const [reply, setReply] = useState<SentNotice | null>(null);
  const { data, error, busy, reload } = useRemote(fetchNotices, "No se pudieron consultar los avisos. Inténtalo otra vez.");
  const sent = view === "unanswered" ? data?.unanswered : data?.sent;
  return (
    <Page title="Avisos por WhatsApp" description="Clientes a quienes todavía no se les ha enviado el aviso, y constancia de los ya enviados." error={error} busy={busy} loaded={Boolean(data)} onReload={reload}>
      {data ? <>
        <Chips<NoticeView> value={view} onChange={setView} options={[{ value: "pending", label: `Pendientes (${data.pending.length})` }, { value: "sent", label: "Enviados" }, { value: "unanswered", label: `Sin respuesta (${data.unanswered.length})` }]} />
        {view === "pending" ? (
          <Panel flush>
            <PanelHeading icon={MessageCircle} title="Avisos pendientes" description={`Cuotas que vencen en los próximos ${data.upcomingDays} días, cuotas vencidas y clientes con mora que aún no tienen aviso confirmado.`} />
            {data.pending.length ? <RowGrid line={c.line}>{data.pending.map((row) => (
              <View key={`${row.customerId}-${row.kind}-${row.installmentId}`} style={s.row}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ficha de ${row.customerName}`} onPress={() => open({ kind: "customer", id: row.customerId })}><CustomerLabel name={row.customerName} /></Pressable>
                <View style={s.between}><Tag tone={kindTone[row.kind] ?? "neutral"} label={row.label} /><Text style={s.amount}>{money(row.amount)}</Text></View>
                <Text style={s.small}>{row.daysLate > 0 ? "Venció" : "Vence"} el {dateOnly(row.dueDate)}{row.daysLate > 0 ? ` · ${row.daysLate} ${row.daysLate === 1 ? "día" : "días"} de atraso` : ""}{"\n"}{row.phone ?? "Sin teléfono"}</Text>
                {row.noticeId ? <Text style={s.small}>WhatsApp ya se abrió para este aviso. Falta marcarlo como enviado.</Text> : null}
                <Button icon={MessageCircle} kind={row.noticeId ? "secondary" : "primary"} label={row.noticeId ? "Continuar aviso" : "Enviar por WhatsApp"} onPress={() => setTarget(row)} />
              </View>
            ))}</RowGrid> : <EmptyState title="No hay avisos pendientes" description="Todos los clientes con cuotas cercanas o atrasadas ya tienen su aviso." />}
          </Panel>
        ) : (
          <Panel flush>
            <PanelHeading icon={MessageCircle} title={view === "unanswered" ? "Clientes sin respuesta" : "Avisos enviados"} description={view === "unanswered" ? `Avisos que el cliente no respondió, o que llevan más de ${data.noReplyHours} horas sin respuesta registrada.` : "Los 200 más recientes, con quién los envió, cuándo y si el cliente respondió."} />
            {sent?.length ? <RowGrid line={c.line}>{sent.map((row) => (
              <View key={row.id} style={s.row}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ficha de ${row.customerName}`} onPress={() => open({ kind: "customer", id: row.customerId })}><CustomerLabel name={row.customerName} /></Pressable>
                <Text style={s.small}>{row.label} · {dateTime(row.sentAt)}{"\n"}Enviado por {row.sentBy}</Text>
                {row.replyStatus ? <View style={{ gap: 6 }}><Tag tone={row.replyStatus === "replied" ? "accent" : "danger"} label={row.replyStatus === "replied" ? "Respondió" : "No respondió"} />{row.replyNote ? <Text style={s.text}>{row.replyNote}</Text> : null}</View> : null}
                <Button kind="secondary" label={row.replyStatus ? "Cambiar respuesta" : "Registrar respuesta"} onPress={() => setReply(row)} />
              </View>
            ))}</RowGrid> : <EmptyState title={view === "unanswered" ? "No hay clientes sin respuesta" : "Aún no hay avisos enviados"} description={view === "unanswered" ? "Todos los avisos enviados tienen respuesta registrada o son de hoy." : "Cuando abras WhatsApp desde Pendientes y toques «Marcar como enviado», aparecerán aquí."} />}
          </Panel>
        )}
        {target ? <NoticeSheet target={{ ...target, eventKind: target.kind }} content={{ templates: data.templates, vars: data.vars[target.customerId] ?? {} }} defaultTemplate={target.kind} onClose={() => setTarget(null)} onChanged={reload} /> : null}
        {reply ? <ReplySheet notice={reply} onClose={() => setReply(null)} onSaved={() => { setReply(null); reload(); }} /> : null}
      </> : null}
    </Page>
  );
}

function ReplySheet({ notice, onClose, onSaved }: { notice: SentNotice; onClose: () => void; onSaved: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const [status, setStatus] = useState<"replied" | "no_reply">(notice.replyStatus ?? "replied");
  const [note, setNote] = useState(notice.replyNote ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setBusy(true); setError(null);
    try { await noticeReply(notice.id, status, note); onSaved(); }
    catch (e) { setError(errorText(e, "No se pudo guardar; intenta de nuevo.")); setBusy(false); }
  }
  return (
    <FormSheet title={`Respuesta de ${notice.customerName}`} onClose={onClose} busy={busy}>
      <Text style={[s.strong, { color: c.secondary }]}>¿El cliente respondió?</Text>
      <Chips value={status} onChange={setStatus} options={[{ value: "replied" as const, label: "Respondió" }, { value: "no_reply" as const, label: "No respondió" }]} />
      <Input label="Nota (qué dijo, si dejó o prometió algo)" value={note} onChangeText={setNote} multiline maxLength={500} textAlignVertical="top" style={{ minHeight: 90 }} />
      {error ? <Notice tone="danger" text={error} /> : null}
      <Button label="Guardar" busy={busy} onPress={save} />
    </FormSheet>
  );
}
