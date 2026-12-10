// Mientras la operación use una sola sucursal, se oculta la interfaz de sucursales.
// La lógica y los datos por sucursal se conservan: para reactivarla, poner en false.
export const HIDE_BRANCH_UI = true;

/** Oculta el selector solo si hay una sucursal inequívoca que enviar. */
export const canHideBranchSelector = (branchCount: number, resolvedBranchId: string | null | undefined) =>
  HIDE_BRANCH_UI && (branchCount === 1 || Boolean(resolvedBranchId));
