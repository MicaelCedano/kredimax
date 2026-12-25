// Copia de src/modules/financing/input-format.ts de la web (tests/mobile-shared.test.ts comprueba que coincidan).
export function formatMoneyInput(value: string) {
  const plain = value.replaceAll(",", "");
  if (!plain) return "";
  if (!/^\d{0,12}(?:\.\d{0,2})?$/.test(plain)) return value;
  const [whole, fraction] = plain.split(".");
  const grouped = whole.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === undefined ? grouped : `${grouped || "0"}.${fraction}`;
}
