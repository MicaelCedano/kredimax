"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { logWhatsappNotice, markNoticeSent } from "./actions";
import { renderNotice, whatsappNumber, whatsappUrl, variablesUsed, type NoticeTemplate, type NoticeVars } from "./templates";
import { checkNoticePhone } from "@/lib/validation/company-phone";

type Props = {
  customerId: string; loanId?: string | null; phone: string | null;
  templates: NoticeTemplate[]; vars: NoticeVars; defaultTemplate: string;
  /** Texto del botón; el panel se abre debajo. */
  label?: string;
  /** Evento de la pantalla de avisos pendientes: cuota y tipo que se está avisando. */
  installmentId?: string | null; eventKind?: string | null;
  /** Aviso ya abierto antes y aún sin confirmar. */
  noticeId?: string | null;
  /** Teléfono del cliente en el contrato. Sin este dato (undefined) no se compara con el contrato. */
  contractPhone?: string | null;
};

const variableLabels: Record<string, string> = { monto: "monto", fecha_vencimiento: "fecha de vencimiento", numero_prestamo: "número de contrato", saldo: "saldo", recibo: "recibo", monto_pago: "monto del pago" };

export function NoticeWhatsapp({ customerId, loanId = null, phone: initialPhone, templates, vars, defaultTemplate, label = "WhatsApp", installmentId = null, eventKind = null, noticeId: initialNoticeId = null, contractPhone }: Props) {
  const router = useRouter();
  const [noticeId, setNoticeId] = useState<string | null>(initialNoticeId);
  const [confirmed, setConfirmed] = useState(false);
  const [confirmError, setConfirmError] = useState(false);
  const initialKey = templates.some((item) => item.key === defaultTemplate) ? defaultTemplate : templates[0]?.key ?? "";
  const [templateKey, setTemplateKey] = useState(initialKey);
  const [phone, setPhone] = useState(initialPhone ?? "");
  const bodyOf = (key: string) => templates.find((item) => item.key === key)?.body ?? "";
  const [message, setMessage] = useState(() => renderNotice(bodyOf(initialKey), vars).text);
  const missing = renderNotice(bodyOf(templateKey), vars).missing.filter((key) => variablesUsed(bodyOf(templateKey)).includes(key));
  const number = whatsappNumber(phone);
  const phoneCheck = checkNoticePhone(phone, contractPhone);
  // Un número de KrediMax abriría el chat de KrediMax en vez del cliente: no se deja abrir.
  const url = phoneCheck.kind === "company" ? null : whatsappUrl(phone, message);

  function choose(key: string) {
    setTemplateKey(key);
    setMessage(renderNotice(bodyOf(key), vars).text);
  }

  return <details className="relative text-left text-xs">
    <summary className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 font-semibold text-positive"><MessageCircle size={16} aria-hidden/> {label}</summary>
    <div className="mt-2 w-full min-w-[260px] max-w-sm rounded-xl border border-line bg-surface p-3 shadow-sm">
      <label className="block font-semibold text-secondary">Plantilla de aviso<select value={templateKey} onChange={(event) => choose(event.target.value)} className="km-input mt-1 w-full">{templates.map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}</select></label>
      <label className="mt-3 block font-semibold text-secondary">Teléfono del cliente<input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="km-input mt-1 w-full" placeholder="809 555 1234"/></label>
      <p className="mt-1 text-[11px] leading-4 text-muted">Para números fuera de RD, incluye el código de país con +.</p>
      <label className="mt-3 block font-semibold text-secondary">Mensaje editable<textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={6} className="km-input mt-1 w-full"/></label>
      {missing.length > 0 && <p className="mt-2 text-[11px] leading-4 text-warning">Falta información para: {missing.map((key) => variableLabels[key] ?? key).join(", ")}. Aparece como «—»; corrígelo o elige otra plantilla.</p>}
      {phoneCheck.kind === "company" && <p role="alert" className="mt-1 text-[11px] font-semibold leading-4 text-danger">Ese número es de KrediMax ({phoneCheck.label}), no del cliente. El aviso te llegaría a ti; escribe el teléfono del cliente.</p>}
      {phoneCheck.kind === "contract-mismatch" && <div role="alert" className="mt-1 rounded-lg border border-warning-line bg-warning-soft p-2 text-[11px] leading-4 text-warning">
        Este número no coincide con el del contrato ({phoneCheck.contractPhone}). Confirma que sea el del cliente antes de enviar.
        <button type="button" className="mt-1 block font-semibold underline" onClick={() => setPhone(phoneCheck.contractPhone)}>Usar el del contrato</button>
      </div>}
      {phoneCheck.kind === "no-contract-phone" && <p className="mt-1 text-[11px] leading-4 text-warning">El contrato no tiene un teléfono del cliente para comparar; confirma el número antes de enviar.</p>}
      {!number && phoneCheck.kind !== "company" && <p className="mt-2 text-[11px] text-danger">Escribe un número válido para abrir WhatsApp.</p>}
      {url
        ? <a href={url} target="_blank" rel="noopener noreferrer" onClick={() => { void logWhatsappNotice({ customerId, loanId, templateKey, installmentId, eventKind }).then((result) => { if (result.ok) setNoticeId(result.id); }); }} className="km-primary mt-3 inline-flex">Abrir WhatsApp</a>
        : <span className="km-secondary mt-3 inline-flex opacity-50" aria-disabled="true">Abrir WhatsApp</span>}
      {noticeId && !confirmed && <div className="mt-3 rounded-lg border border-warning-line bg-warning-soft p-2.5 text-[11px] leading-4 text-warning">
        Abrir WhatsApp no confirma el envío. Cuando lo hayas enviado, déjalo registrado.
        <button type="button" className="km-primary mt-2 inline-flex" onClick={async () => { const result = await markNoticeSent(noticeId); if (result.ok) { setConfirmed(true); setConfirmError(false); router.refresh(); } else setConfirmError(true); }}>Marcar como enviado</button>
        {confirmError && <span role="alert" className="mt-1 block text-danger">No se pudo registrar el envío; intenta de nuevo.</span>}
      </div>}
      {confirmed && <p role="status" className="mt-3 text-[11px] font-semibold text-positive">Envío registrado con tu usuario y la fecha de hoy.</p>}
      <p className="mt-2 text-[11px] leading-4 text-muted">Revisa el mensaje y pulsa enviar desde WhatsApp. Queda registrado quién abrió el aviso.</p>
    </div>
  </details>;
}
