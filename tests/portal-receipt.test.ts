import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

beforeAll(() => { process.env.SUPABASE_SECRET_KEY = "test-secret-key"; });

describe("receipt token", () => {
  it("signs and verifies, and rejects tampering or expiry", async () => {
    const { signReceiptToken, verifyReceiptToken } = await import("../src/lib/portal/receipt-token.server");
    const now = Date.now();
    const token = signReceiptToken("cust-1", "pay-1", now);
    expect(verifyReceiptToken(token, now + 1000)).toEqual({ customerId: "cust-1", paymentId: "pay-1" });
    expect(verifyReceiptToken(token, now + 6 * 60 * 1000)).toBeNull();
    const [payload, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ c: "cust-2", p: "pay-1", e: now + 100000 })).toString("base64url");
    expect(verifyReceiptToken(`${forged}.${sig}`, now)).toBeNull();
    expect(verifyReceiptToken(`${payload}.xxxx`, now)).toBeNull();
    expect(verifyReceiptToken("garbage", now)).toBeNull();
  });
});

describe("receipt pdf", () => {
  it("builds a PDF with accents and several installments", async () => {
    const { buildReceiptPdf } = await import("../src/lib/portal/receipt-pdf");
    const pdf = await buildReceiptPdf({
      company: "KrediMax", receiptNumber: "REC-2026-000119", paymentId: "60ab6b81-5bf3-4cbb-9617-0581249f25d1", paidAt: "2026-12-18T15:30:00Z", amount: 24000,
      method: "cash", reference: null, kind: "installment", customerName: "CORAIMA NATHALY SANTANA FELL", cedula: "402-2337471-7",
      contractNumber: "FIN-2026-000012", device: "Apple iPhone 17 Pro Max 512 GB", lateFee: 0, capital: { extra: 5000, savedInterest: 800, remainingAfter: 70000 },
      installments: [{ sequence: 1, dueDate: "2027-01-01", amount: 6450 }, { sequence: 2, dueDate: "2027-01-15", amount: 6450 }],
    });
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1500);
  });

  it("continues on extra pages when a payment covers many installments", async () => {
    const { PDFDocument } = await import("pdf-lib");
    const { buildReceiptPdf } = await import("../src/lib/portal/receipt-pdf");
    const installments = Array.from({ length: 30 }, (_, i) => ({ sequence: i + 1, dueDate: "2027-01-15", amount: 6450 }));
    const pdf = await buildReceiptPdf({
      company: "KrediMax", receiptNumber: "REC-2026-000120", paymentId: "60ab6b81-5bf3-4cbb-9617-0581249f25d2", paidAt: "2026-12-18T15:30:00Z", amount: 193500,
      method: "cash", reference: null, kind: "installment", customerName: "CLIENTE DE PRUEBA", cedula: "402-2337471-7",
      contractNumber: "FIN-2026-000013", device: "Equipo", lateFee: 500, capital: null, installments,
    });
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });
});
