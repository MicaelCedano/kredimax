import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), access: vi.fn(), redirect: vi.fn(() => { throw new Error("REDIRECT"); }) }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/security/tenant-access", () => ({ getTenantAccess: mocks.access }));
vi.mock("@/modules/credit-evaluation/service", () => ({ computeAndPersistCustomerEvaluation: vi.fn() }));
vi.mock("@/modules/payments/evidence", () => ({ PaymentEvidenceError: class extends Error {}, readPaymentEvidence: async () => ({ image: null, signedReceiptAttested: false }) }));

import { addIsoCalendarDays, isoDateInTimeZone } from "@/lib/business-date";
import { buildReceiptPdf } from "@/lib/portal/receipt-pdf";
import { recordLoanPayment } from "@/modules/payments/actions";
import { PAYMENT_BACKDATE_MAX_DAYS, customerPaymentMoment, formatPaidOn, paidOnErrorState, paidOnMessages, parsePaidOn } from "@/modules/payments/paid-on";
import { PaymentForm } from "@/modules/payments/payment-form";

const migration = readFileSync(new URL("../drizzle/0134_payment_paid_on.sql", import.meta.url), "utf8");

describe("parsePaidOn", () => {
  const today = "2027-01-02";
  it("treats an empty date and today as a normal payment", () => {
    expect(parsePaidOn("", today)).toEqual({ ok: true, paidOn: null });
    expect(parsePaidOn(today, today)).toEqual({ ok: true, paidOn: null });
  });
  it("accepts up to the limit, across the year change, and nothing older, later or malformed", () => {
    expect(parsePaidOn("2027-01-01", today)).toEqual({ ok: true, paidOn: "2027-01-01" });
    expect(parsePaidOn("2026-12-26", today)).toEqual({ ok: true, paidOn: "2026-12-26" });
    expect(parsePaidOn("2026-12-25", today)).toEqual({ ok: false, state: "paid-on-old" });
    expect(parsePaidOn("2027-01-03", today)).toEqual({ ok: false, state: "paid-on-future" });
    for (const bad of ["2027-02-31", "1/1/2027", "ayer"]) expect(parsePaidOn(bad, today)).toEqual({ ok: false, state: "paid-on-invalid" });
  });
  it("keeps the same limit and error codes as the database", () => {
    expect(migration).toContain(`payment_backdate_max_days() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$ SELECT ${PAYMENT_BACKDATE_MAX_DAYS} $$`);
    const codes = [...new Set([...migration.matchAll(/RAISE EXCEPTION '(PAID_ON_[A-Z_]+)'/g)].map((match) => match[1]))];
    expect(codes).toHaveLength(5);
    for (const code of codes) expect(paidOnMessages[paidOnErrorState(code) ?? ""]).toBeTruthy();
  });
});

describe("recordLoanPayment with a paid-on date", () => {
  const today = isoDateInTimeZone(new Date());
  const yesterday = addIsoCalendarDays(today, -1);
  const form = (extra: Record<string, string> = {}) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({ loanId: "61000000-0000-4000-8000-000000000001", amount: "6450.00", idempotencyKey: "81000000-0000-4000-8000-000000000001", paymentMethod: "card", reference: "", ...extra })) data.set(key, value);
    return data;
  };
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: null }) };
  beforeEach(() => {
    mocks.rpc.mockReset().mockResolvedValue({ data: null, error: { message: "stop" } });
    mocks.access.mockResolvedValue({ ok: true, supabase: { rpc: mocks.rpc, from: () => query }, userId: "user", membership: { tenant_id: "tenant", branch_id: null, role: "tenant_admin" } });
  });

  it("sends the date only when it is an earlier day", async () => {
    await recordLoanPayment(null, form({ paidOn: yesterday }));
    expect(mocks.rpc).toHaveBeenLastCalledWith("record_loan_payment_with_evidence", expect.objectContaining({ p_paid_on: yesterday }));
    for (const paidOn of ["", today]) {
      await recordLoanPayment(null, form({ paidOn }));
      expect(mocks.rpc.mock.lastCall?.[1]).not.toHaveProperty("p_paid_on");
    }
  });
  it("does not combine it with settling the whole debt or a capital payment", async () => {
    expect(await recordLoanPayment(null, form({ paidOn: yesterday, settle: "1" }))).toEqual({ state: "invalid" });
    expect(await recordLoanPayment(null, form({ paidOn: yesterday, capitalAmount: "1000" }))).toEqual({ state: "paid-on-capital" });
    expect(await recordLoanPayment(null, form({ paidOn: addIsoCalendarDays(today, 1) }))).toEqual({ state: "paid-on-future" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it.each([
    ["PAID_ON_FORBIDDEN", "paid-on-forbidden"], ["PAID_ON_BEFORE_LAST_PAYMENT", "paid-on-before-payment"],
    ["PAYMENT_EXCEEDS_BALANCE", "paid-on-balance"], ["SECURITY_KEY_REQUIRED:late_fees.waive", "security-key-required:late_fees.waive"],
  ])("explains %s", async (message, state) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message } });
    expect(await recordLoanPayment(null, form({ paidOn: yesterday }))).toEqual({ state });
  });
});

describe("paid-on date on screen and on receipts", () => {
  const props = { loanId: "61000000-0000-4000-8000-000000000001", balance: "25.00", paymentLimit: "125.00", idempotencyKey: "81000000-0000-4000-8000-000000000001", expanded: true };
  it("shows the field only to whoever may use it, empty, and never when settling", () => {
    const markup = renderToStaticMarkup(createElement(PaymentForm, { ...props, canBackdate: true }));
    const input = markup.match(/<input[^>]*name="paidOn"[^>]*>/)?.[0] ?? "";
    const today = isoDateInTimeZone(new Date());
    expect(input).toContain(`max="${today}"`);
    expect(input).toContain(`min="${addIsoCalendarDays(today, -PAYMENT_BACKDATE_MAX_DAYS)}"`);
    expect(input).not.toContain("value=");
    expect(renderToStaticMarkup(createElement(PaymentForm, props))).not.toContain('name="paidOn"');
    expect(renderToStaticMarkup(createElement(PaymentForm, { ...props, canBackdate: true, settle: true }))).not.toContain('name="paidOn"');
  });
  it("gives customers the day they paid, in Santo Domingo", () => {
    expect(isoDateInTimeZone(new Date(customerPaymentMoment("2027-01-02T16:00:00Z", "2027-01-01")))).toBe("2027-01-01");
    expect(customerPaymentMoment("2027-01-02T16:00:00Z", null)).toBe("2027-01-02T16:00:00Z");
    expect(formatPaidOn("2027-01-01")).toBe("1 de enero de 2027");
  });
  it("builds the customer receipt with and without a separate recording date", async () => {
    const receipt = {
      company: "KrediMax", receiptNumber: "REC-1", paymentId: "p", paidAt: "2027-01-02T16:00:00Z", amount: 6450, method: "cash", reference: null, kind: "installment" as const,
      customerName: "Cliente de prueba", cedula: "", contractNumber: null, device: "Equipo", lateFee: 0, capital: null, installments: [],
    };
    const both = await buildReceiptPdf({ ...receipt, paidOn: "2027-01-01" }), one = await buildReceiptPdf({ ...receipt, paidOn: null });
    expect(both.length).toBeGreaterThan(one.length);
  });
});
