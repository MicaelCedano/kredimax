export function money(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const number = Number(String(value).replace(/,/g, ""));
  if (!Number.isFinite(number)) return "—";
  const [whole, fraction] = Math.abs(number).toFixed(2).split(".");
  return `${number < 0 ? "-" : ""}RD$ ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction}`;
}

const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function dateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${date.getDate()} ${months[date.getMonth()]}, ${((hours + 11) % 12) + 1}:${minutes} ${hours < 12 ? "a. m." : "p. m."}`;
}

export function dateOnly(value: string | null | undefined): string {
  if (!value) return "—";
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return "—";
  return `${day} ${months[month - 1]} ${year}`;
}

export function frequencyLabel(value: string | null | undefined): string {
  return value === "fortnightly" ? "quincenal" : value === "monthly" ? "mensual" : "";
}

export const eventLabels: Record<string, string> = {
  created: "Solicitud creada", application_created: "Solicitud creada", approved: "Aprobada", rejected: "Rechazada",
  documents_requested: "Documentación solicitada", reviewed: "Decisión registrada", review: "Decisión registrada",
};
