import { describe, expect, it } from "vitest";
import { cashStatus, compareCashDeclaration, currentCashRow, hasCashDifference, isCashOutdated, summarizeCashRows } from "@/modules/cash/summary";
import type { CashRow } from "@/modules/cash/types";

function row(overrides: Partial<CashRow> = {}): CashRow {
  return { sellerId: "seller-1", sellerName: "Vendedor 1", branchId: "branch-1", branchName: "Sucursal 1", downPayments: "6000.00", installments: "900.00",
    cash: "3300.00", transfer: "3600.00", other: "0.00", movements: 2, closing: null, ...overrides };
}
function closed(overrides: Partial<CashRow> = {}) {
  return row({ closing: { id: "close", cash: "3300.00", transfer: "3600.00", other: "0.00", expectedCash: "3300.00", expectedTransfer: "3600.00", expectedOther: "0.00", difference: "0.00", notes: null, closedAt: "2026-10-26T12:00:00Z", closedBy: "admin" }, ...overrides });
}

describe("cash reconciliation presentation", () => {
  it("keeps exact totals for mixed collection types and compensating reversals", () => {
    const summary = summarizeCashRows([row(), row({ cash: "-50.25", transfer: "0.00", other: "10.10", downPayments: "0.00", installments: "-40.15" })]);
    expect(summary.total).toBe(685985n);
    expect(summary.downPayments).toBe(600000n); expect(summary.installments).toBe(85985n);
    expect(summary.byMethod).toEqual({ cash: 324975n, transfer: 360000n, other: 1010n });
  });
  it("counts one closing per seller and leaves the rest pending", () => {
    const summary = summarizeCashRows([closed(), row({ sellerId: "seller-2" })]);
    expect(summary).toMatchObject({ count: 2, complete: 1, pending: 1, savedCount: 1, progress: 50, declared: 690000n });
    expect(cashStatus(row())).toEqual({ tone: "warning", label: "Por cuadrar" });
  });
  it("asks to update the same closing when money moves after saving it", () => {
    const later = closed({ cash: "3800.00", movements: 3 });
    expect(isCashOutdated(later)).toBe(true); expect(isCashOutdated(closed())).toBe(false);
    expect(cashStatus(later)).toEqual({ tone: "warning", label: "Falta actualizar" });
    expect(summarizeCashRows([later])).toMatchObject({ complete: 0, pending: 1, savedCount: 1, differenceCount: 0 });
    // El conteo nuevo se compara con el total del día completo.
    expect(compareCashDeclaration(currentCashRow(later), { cash: "3800", transfer: "3600", other: "0" }).hasDifferences).toBe(false);
  });
  it("detects differences by method even when they cancel in the net total", () => {
    const base = closed();
    const mismatch = row({ closing: { ...base.closing!, cash: "3200.00", transfer: "3700.00" } });
    expect(hasCashDifference(mismatch)).toBe(true);
    const summary = summarizeCashRows([mismatch]);
    expect(summary.difference).toBe(0n); expect(summary.differenceCount).toBe(1);
    expect(cashStatus(mismatch).tone).toBe("danger");
  });
  it("shows a matching closing as balanced", () => {
    expect(cashStatus(closed())).toEqual({ tone: "success", label: "Cuadrada" });
  });
  it("an empty report does not divide by zero", () => {
    expect(summarizeCashRows([])).toMatchObject({ progress: 0, complete: 0, count: 0 });
  });
  it("does not treat blank or malformed count fields as zero", () => {
    for (const value of ["", "NaN", "1e3", "1.001"]) {
      const comparison = compareCashDeclaration(row(), { cash: value, transfer: "3600", other: "0" });
      expect(comparison.complete).toBe(false); expect(comparison.total).toBeNull(); expect(comparison.differences.cash).toBeNull();
    }
  });
  it("compares valid amounts without floating point rounding and identifies offsetting differences", () => {
    const comparison = compareCashDeclaration(row(), { cash: "3299.99", transfer: "3600.01", other: "0" });
    expect(comparison.complete).toBe(true); expect(comparison.difference).toBe(0n);
    expect(comparison.hasDifferences).toBe(true); expect(comparison.differences).toEqual({ cash: -1n, transfer: 1n, other: 0n });
    expect(compareCashDeclaration(row(), { cash: "3300", transfer: "3600", other: "0" }).hasDifferences).toBe(false);
  });
});
