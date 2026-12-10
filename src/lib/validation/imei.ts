export function isValidImei(value: string) {
  return /^\d{15}$/.test(value.trim());
}

export function isValidSerial(value: string) {
  return /^[0-9A-Za-z-]{4,20}$/.test(value.trim());
}

/** Phones keep a 15-digit IMEI; other products (TV, consoles, motors) are identified by a serial. */
export function isValidImeiChange(current: string, proposed: string) {
  if (proposed === current) return true;
  return /^\d{15}(\d{5})?$/.test(current.trim()) ? isValidImei(proposed) : isValidSerial(proposed);
}

export function imeiValidationMessage(value: string): string | undefined {
  if (!/^\d{15}$/.test(value.trim())) return "El IMEI debe tener exactamente 15 dígitos numéricos.";
  return undefined;
}
