import { describe, expect, it } from "vitest";
import { returningCustomers, toApplicationItem, type ApplicationRow } from "@/lib/mobile/applications";
import { customerListEvaluation, resolveCustomerFile } from "@/modules/credit-evaluation/customer-evaluation";

const row: ApplicationRow = { id: "a", customer_id: "c1", status: "pending", created_at: "2026-12-25T00:00:00Z", created_by_name: null, requested_amount: "1000.00", quote_snapshot: { applicant: { customerName: "Ana" } } };
const client = (result: unknown) => ({ from: () => ({ select: () => ({ eq: () => ({ in: async () => result }) }) }) }) as never;

describe("solicitudes de clientes nuevos en la app", () => {
  it("marca como nuevo a quien nunca tuvo un financiamiento", () => {
    expect(toApplicationItem(row, new Set()).newCustomer).toBe(true);
    expect(toApplicationItem(row, new Set(["c1"])).newCustomer).toBe(false);
  });
  it("no afirma nada si no se pudo consultar el historial", async () => {
    const unknown = await returningCustomers(client({ data: null, error: { message: "x" } }), "t", ["c1"]);
    expect(unknown).toBeUndefined();
    expect(toApplicationItem(row, unknown)).not.toHaveProperty("newCustomer");
  });
  it("reconoce a los clientes que ya tienen financiamientos", async () => {
    expect(await returningCustomers(client({ data: [{ customer_id: "c1" }], error: null }), "t", ["c1", "c2"])).toEqual(new Set(["c1"]));
  });
});

describe("expediente compartido entre la web y la app", () => {
  it("completa lo que falta con la última solicitud, sin pisar un ingreso de cero", () => {
    const applications = [{ quote_snapshot: { applicant: { employer: "Colmado", monthlyIncome: "35000", reference: { name: "Luis", phone: "809" } } } }];
    const file = resolveCustomerFile({ employer: null, monthly_income: 0 }, applications);
    expect(file.employer).toBe("Colmado");
    expect(file.monthlyIncome).toBe("0");
    expect(file.referenceSummary).toBe("Luis · 809");
  });
  it("usa la última calificación guardada", () => {
    expect(customerListEvaluation({}, { status: "complete", total_score: 80, risk_level: "low", recommended_max_sale_price: 40000 }, undefined)).toMatchObject({ totalScore: 80, riskLevel: "low", maxPrice: "40000" });
  });
});
