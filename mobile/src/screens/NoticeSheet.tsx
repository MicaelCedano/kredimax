import { useState } from "react";
import { Linking, Text, View } from "react-native";
import { noticeOpened, noticeSent, type NoticeContent } from "../api";
import { renderNotice, whatsappNumber, whatsappUrl } from "../notices";
import { FormSheet, useStyles } from "../page";
import { errorText } from "../useRemote";
import { Button, Input, Notice, Select } from "../ui";
import { MessageCircle } from "../icons";

const variableLabels: Record<string, string> = { monto: "monto", fecha_vencimiento: "fecha de vencimiento", numero_prestamo: "número de contrato", saldo: "saldo", recibo: "recibo", monto_pago: "monto del pago" };
export type NoticeTarget = { customerId: string; customerName: string; phone: string | null; loanId: string | null; installmentId: string | null; eventKind: string | null; noticeId: string | null };

/** Aviso por WhatsApp: elegir plantilla, revisar el mensaje, abrir WhatsApp y confirmar el envío. Igual que en la web. */
export function NoticeSheet({ target, content, defaultTemplate, onClose, onChanged }: { target: NoticeTarget; content: NoticeContent; defaultTemplate: string; onClose: () => void; onChanged: () => void }) {
  const s = useStyles();
  const { templates, vars } = content;
  const bodyOf = (key: string) => templates.find((item) => item.key === key)?.body ?? "";
  const initial = templates.some((item) => item.key === defaultTemplate) ? defaultTemplate : templates[0]?.key ?? "";
  const [template, setTemplate] = useState(initial);
  const [phone, setPhone] = useState(target.phone ?? "");
  const [message, setMessage] = useState(() => renderNotice(bodyOf(initial), vars).text);
  const [noticeId, setNoticeId] = useState(target.noticeId);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const missing = renderNotice(bodyOf(template), vars).missing;
  const url = whatsappUrl(phone, message);

  async function openWhatsapp() {
    if (!url) return;
    setError(null);
    try { await Linking.openURL(url); } catch { setError("No se pudo abrir WhatsApp en este teléfono."); return; }
    try {
      const saved = await noticeOpened({ customerId: target.customerId, loanId: target.loanId, installmentId: target.installmentId, eventKind: target.eventKind, templateKey: template });
      setNoticeId(saved.id); setConfirmed(false); onChanged();
    } catch (e) { setError(`Se abrió WhatsApp, pero no quedó registrado. ${errorText(e, "Intenta de nuevo.")}`); }
  }
  async function confirm() {
    if (!noticeId) return;
    setBusy(true); setError(null);
    try { await noticeSent(noticeId); setConfirmed(true); onChanged(); }
    catch (e) { setError(errorText(e, "No se pudo registrar el envío; intenta de nuevo.")); }
    finally { setBusy(false); }
  }

  return (
    <FormSheet title={`Aviso para ${target.customerName}`} onClose={onClose} busy={busy}>
      <Select label="Plantilla de aviso" value={template} onChange={(key) => { setTemplate(key); setMessage(renderNotice(bodyOf(key), vars).text); }} options={templates.map((item) => ({ value: item.key, label: item.name }))} />
      <View style={{ gap: 6 }}><Input label="Teléfono del cliente" value={phone} onChangeText={setPhone} placeholder="809 555 1234" keyboardType="phone-pad" maxLength={25} /><Text style={s.small}>Para números fuera de RD, incluye el código de país con +.</Text></View>
      <Input label="Mensaje editable" value={message} onChangeText={setMessage} multiline textAlignVertical="top" style={{ minHeight: 130 }} />
      {missing.length ? <Notice text={`Falta información para: ${missing.map((key) => variableLabels[key] ?? key).join(", ")}. Aparece como «—»; corrígelo o elige otra plantilla.`} /> : null}
      {!whatsappNumber(phone) ? <Notice tone="danger" text="Escribe un número válido para abrir WhatsApp." /> : null}
      <Button icon={MessageCircle} label="Abrir WhatsApp" disabled={!url || busy} onPress={openWhatsapp} />
      {noticeId && !confirmed ? <><Notice text="Abrir WhatsApp no confirma el envío. Cuando lo hayas enviado, déjalo registrado." /><Button kind="positive" label="Marcar como enviado" busy={busy} onPress={confirm} /></> : null}
      {confirmed ? <Notice tone="positive" text="Envío registrado con tu usuario y la fecha de hoy." /> : null}
      {error ? <Notice tone="danger" text={error} /> : null}
      <Text style={s.small}>Revisa el mensaje y pulsa enviar desde WhatsApp. Queda registrado quién abrió el aviso.</Text>
    </FormSheet>
  );
}
