"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { logWhatsappNotice } from "./actions";
import { renderNotice, whatsappNumber, whatsappUrl, variablesUsed, type NoticeTemplate, type NoticeVars } from "./templates";

type Props = {
  customerId: string; loanId?: string | null; phone: string | null;
  templates: NoticeTemplate[]; vars: NoticeVars; defaultTemplate: string;
  /** Texto del botón; el panel se abre debajo. */
  label?: string;
};

const variableLabels: Record<string, string> = { monto: "monto", fecha_vencimiento: "fecha de vencimiento", numero_prestamo: "número de contrato", saldo: "saldo", recibo: "recibo", monto_pago: "monto del pago" };

export function NoticeWhatsapp({ customerId, loanId = null, phone: initialPhone, templates, vars, defaultTemplate, label = "WhatsApp" }: Props) {
  const initialKey = templates.some((item) => item.key === defaultTemplate) ? defaultTemplate : templates[0]?.key ?? "";
  const [templateKey, setTemplateKey] = useState(initialKey);
  const [phone, setPhone] = useState(initialPhone ?? "");
  const bodyOf = (key: string) => templates.find((item) => item.key === key)?.body ?? "";
  const [message, setMessage] = useState(() => renderNotice(bodyOf(initialKey), vars).text);
  const missing = renderNotice(bodyOf(templateKey), vars).missing.filter((key) => variablesUsed(bodyOf(templateKey)).includes(key));
  const number = whatsappNumber(phone);
  const url = whatsappUrl(phone, message);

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
      {!number && <p className="mt-2 text-[11px] text-danger">Escribe un número válido para abrir WhatsApp.</p>}
      {url
        ? <a href={url} target="_blank" rel="noopener noreferrer" onClick={() => { void logWhatsappNotice({ customerId, loanId, templateKey }); }} className="km-primary mt-3 inline-flex">Abrir WhatsApp</a>
        : <span className="km-secondary mt-3 inline-flex opacity-50" aria-disabled="true">Abrir WhatsApp</span>}
      <p className="mt-2 text-[11px] leading-4 text-muted">Revisa el mensaje y pulsa enviar desde WhatsApp. Queda registrado quién abrió el aviso.</p>
    </div>
  </details>;
}
