// Consent text shown when a customer applies. The wording is a working draft: have a lawyer review it
// and bump DOCUMENT_CONSENT_VERSION whenever it changes so each application records what was accepted.
export const DOCUMENT_CONSENT_VERSION = "2026-12-borrador-2";
export const DOCUMENT_CONSENT_TEXT =
  "El cliente autoriza a KrediMax a recopilar, almacenar de forma privada y consultar copia de su cédula, de su carta de trabajo y del contrato firmado, " +
  "únicamente para evaluar, formalizar y administrar su financiamiento, conforme a la Ley 172-13.";

export const customerDocumentTypes = {
  cedula: "Cédula de identidad",
  carta_trabajo: "Carta de trabajo",
  contrato_firmado: "Contrato firmado",
  /** Interna: la tienda le factura el equipo a KrediMax. Nunca se muestra al cliente. */
  factura_equipo: "Factura del equipo",
} as const;
export type CustomerDocumentType = keyof typeof customerDocumentTypes;

export const CUSTOMER_DOCUMENT_BUCKET = "customer-documents";
export const customerDocumentMaxBytes = 4_000_000;
export const customerDocumentExtensions = {
  "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
} as const;
