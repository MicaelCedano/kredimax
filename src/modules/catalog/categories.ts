export const PRODUCT_CATEGORIES = [
  { value: "phone", label: "Celular", identifierLabel: "IMEI" },
  { value: "tv", label: "TV", identifierLabel: "Serial" },
  { value: "console", label: "Consola", identifierLabel: "Serial" },
  { value: "motor", label: "Motor eléctrico", identifierLabel: "Serial" },
  { value: "pasola", label: "Pasola eléctrica", identifierLabel: "Serial" },
  { value: "other", label: "Otro", identifierLabel: "Serial" },
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number]["value"];
export const PRODUCT_CATEGORY_VALUES = PRODUCT_CATEGORIES.map((category) => category.value) as [ProductCategory, ...ProductCategory[]];
export type ProductModelOption = { id: string; category: ProductCategory; brand: string; model: string; storageOptions: number[] };

/** Capacities offered when creating catalog models; 1024 means 1 TB. */
export const STORAGE_CHOICES = [16, 32, 64, 128, 256, 512, 1024, 2048] as const;
export const storageLabel = (gb: number) => (gb >= 1024 && gb % 1024 === 0 ? `${gb / 1024} TB` : `${gb} GB`);

export const categoryLabel = (value: string) => PRODUCT_CATEGORIES.find((category) => category.value === value)?.label ?? value;
export const isPhoneCategory = (value: string) => value === "phone";

/** Phones need the 15-digit IMEI; every other product uses a serial of 4 to 20 letters, digits or dashes. */
export function identifierValidationMessage(category: string, value: string): string | undefined {
  const text = value.trim();
  if (isPhoneCategory(category)) return /^\d{15}$/.test(text) ? undefined : "El IMEI debe tener exactamente 15 dígitos numéricos.";
  return /^[0-9A-Za-z-]{4,20}$/.test(text) ? undefined : "El serial debe tener de 4 a 20 letras, números o guiones.";
}
