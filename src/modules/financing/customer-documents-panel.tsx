"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";
import { SubmitButton } from "@/components/forms/submit-button";
import { uploadApplicationDocument, type CustomerDocumentUploadState } from "@/modules/financing/document-actions";
import { DOCUMENT_CONSENT_TEXT, customerDocumentTypes, type CustomerDocumentType } from "@/modules/financing/customer-documents";

export type CustomerDocumentRow = { id: string; document_type: CustomerDocumentType; created_at: string; consent_at: string | null; retention_until: string | null };

const documentDate = (value: string) => new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeZone: "America/Santo_Domingo" }).format(new Date(value));

function UploadForm({ applicationId, type, consentRecorded }: { applicationId: string; type: CustomerDocumentType; consentRecorded: boolean }) {
  const [state, action, pending] = useActionState(uploadApplicationDocument, {} as CustomerDocumentUploadState);
  return <form action={action} className="mt-2 space-y-2">
    <input type="hidden" name="applicationId" value={applicationId}/><input type="hidden" name="type" value={type}/>
    <input required type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" aria-label={`Archivo: ${customerDocumentTypes[type]}`} className="km-input w-full rounded-lg border border-field-border px-3 py-2 text-xs"/>
    {!consentRecorded && <label className="flex items-start gap-2 text-[11px] leading-4 text-secondary"><input required type="checkbox" name="documentConsent" className="mt-0.5"/><span>{DOCUMENT_CONSENT_TEXT}</span></label>}
    {state.error && <p role="alert" className="text-xs text-danger">{state.error}</p>}
    {state.saved && <p role="status" className="text-xs text-positive">Documento guardado.</p>}
    <SubmitButton disabled={pending} className="km-secondary">{pending && <LoaderCircle size={14} className="motion-safe:animate-spin"/>}Subir {customerDocumentTypes[type].toLowerCase()}</SubmitButton>
  </form>;
}

/** Factura con la que la tienda le vende el equipo a KrediMax. Uso interno; no es un documento del cliente. */
export function EquipmentInvoicePanel({ applicationId, documents, consentRecorded, canUpload, title = "Factura del equipo" }: {
  applicationId: string; documents: Pick<CustomerDocumentRow, "id" | "created_at">[]; consentRecorded: boolean; canUpload: boolean; title?: string;
}) {
  return <section id="factura-equipo" className="km-panel scroll-mt-24 p-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold">{title}</h2><span className={`rounded-md px-2.5 py-1 text-xs font-semibold ${documents.length ? "bg-positive-soft text-positive" : "bg-warning-soft text-warning"}`}>{documents.length ? "Con factura" : "Falta la factura"}</span></div>
    <p className="mt-2 text-xs leading-5 text-muted">La factura que la tienda le hace a KrediMax por este equipo. Es obligatoria para entregarlo y es solo de uso interno: el cliente no la ve.</p>
    {documents.length > 0 && <ul className="mt-3 space-y-1 text-xs">{documents.map((doc) => <li key={doc.id}><a className="font-semibold text-accent hover:underline" href={`/api/solicitudes/${applicationId}/documentos-cliente/${doc.id}`}>Descargar · subida el {documentDate(doc.created_at)}</a></li>)}</ul>}
    {canUpload && <UploadForm applicationId={applicationId} type="factura_equipo" consentRecorded={consentRecorded}/>}
  </section>;
}

export function CustomerDocumentsPanel({ applicationId, documents, consentAt, canUploadCedula, canUploadContract }: {
  applicationId: string; documents: CustomerDocumentRow[]; consentAt: string | null; canUploadCedula: boolean; canUploadContract: boolean;
}) {
  const fmt = documentDate;
  return <section className="km-panel p-5 sm:p-6">
    <h2 className="text-base font-bold">Documentos del cliente</h2>
    <p className="mt-2 text-xs leading-5 text-muted">{consentAt ? `Consentimiento del cliente registrado el ${fmt(consentAt)}.` : "Aún no hay consentimiento registrado para esta solicitud."} Los archivos se guardan en almacenamiento privado y solo el personal autorizado puede descargarlos.</p>
    <ul className="mt-3 divide-y divide-line text-sm">
      {(["cedula", "carta_trabajo", "contrato_firmado"] as const).map((type) => {
        const rows = documents.filter((doc) => doc.document_type === type);
        const canUpload = type === "contrato_firmado" ? canUploadContract : canUploadCedula;
        return <li key={type} className="py-3">
          <p className="font-semibold">{customerDocumentTypes[type]}</p>
          {rows.length ? <ul className="mt-1 space-y-1 text-xs">{rows.map((doc) => <li key={doc.id}><a className="font-semibold text-accent hover:underline" href={`/api/solicitudes/${applicationId}/documentos-cliente/${doc.id}`}>Descargar · subido el {fmt(doc.created_at)}</a>{doc.retention_until ? ` · conservar hasta ${doc.retention_until}` : " · plazo de conservación pendiente de definir"}</li>)}</ul> : <p className="mt-1 text-xs text-muted">Sin archivo.</p>}
          {canUpload && <UploadForm applicationId={applicationId} type={type} consentRecorded={Boolean(consentAt)}/>}
        </li>;
      })}
    </ul>
  </section>;
}
