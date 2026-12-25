import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { lastValidPage, pageCount, pageParam } from "../src/lib/mobile/access.server";

type Answer = { data: number[]; count: number | null; error: { code?: string } | null };
const rows = (total: number, rangeError: boolean) => vi.fn(async (page: number): Promise<Answer> => {
  const start = (page - 1) * 10;
  if (rangeError && start > 0 && start >= total) return { data: [], count: null, error: { code: "PGRST103" } };
  return { data: Array.from({ length: Math.max(0, Math.min(10, total - start)) }, (_, i) => start + i), count: total, error: null };
});
const count = (answer: Answer) => answer.count;

describe("páginas de las listas de la app", () => {
  it.each([true, false])("vuelve a la última página si la pedida ya no existe (error de rango: %s)", async (rangeError) => {
    const { result, page } = await lastValidPage(9, 10, rows(25, rangeError), count);
    expect(page).toBe(3);
    expect(result.data).toEqual([20, 21, 22, 23, 24]);
  });
  it("devuelve una lista vacía sin error cuando no hay registros", async () => {
    const { result, page } = await lastValidPage(4, 10, rows(0, true), count);
    expect(page).toBe(1);
    expect(result).toMatchObject({ data: [], error: null });
  });
  it("consulta una sola vez una página válida y no oculta otros errores", async () => {
    const run = rows(25, true);
    expect((await lastValidPage(2, 10, run, count)).page).toBe(2);
    expect(run).toHaveBeenCalledTimes(1);
    const failed = await lastValidPage(2, 10, async () => ({ data: [], count: null, error: { code: "42501" } }) as Answer, count);
    expect(failed.result.error?.code).toBe("42501");
  });
  it("limita el número de página", () => {
    expect([pageParam(null), pageParam("0"), pageParam("abc"), pageParam("7"), pageCount(51, 50), pageCount(null, 50)]).toEqual([1, 1, 1, 7, 2, 1]);
  });
});
