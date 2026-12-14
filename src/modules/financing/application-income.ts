export const applicationIncomeSources = [
  { value: "employee", label: "Empleado" },
  { value: "business_owner", label: "Negocio propio" },
] as const;

export const businessDocumentRequirements = [
  { field: "businessFinancialStatement", label: "Estado de cuenta bancario de los últimos 6 meses" },
] as const;

export type BusinessDocumentField = (typeof businessDocumentRequirements)[number]["field"];
export const businessDocumentsMaxBytes = 4_000_000;
export const businessDocumentsUnavailableMessage = "La carga de documentos no está disponible. Comunícate con el administrador.";
export const businessDocumentExtensions = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;
