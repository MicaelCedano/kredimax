import { curveMonotoneX, line } from "d3-shape";
import { describe, expect, it } from "vitest";
import { chartGeometry, earningsPoints } from "../mobile/src/chart";

const days = [0, 120.5, 0, 0, 980, 15.25, 400, 0].map((profit, i) => ({ d: `2026-12-${String(10 + i).padStart(2, "0")}`, profit }));

describe("gráfica de la app", () => {
  it("empieza en 0 y acumula hasta la ganancia del periodo", () => {
    const { points, gain } = earningsPoints(days, "2026-12-17", 7);
    expect(points).toHaveLength(8);
    expect(points[0]).toEqual({ date: "2026-12-10", day: 0, total: 0 });
    expect(points.at(-1)?.total).toBe(1515.75);
    expect(gain).toBe(1515.75);
  });
  it("dibuja la misma curva que la web (d3 curveMonotoneX)", () => {
    const { xy, line: path } = chartGeometry(earningsPoints(days, "2026-12-17", 0).points, 340, 200);
    const expected = line<readonly [number, number]>().x((p) => p[0]).y((p) => p[1]).curve(curveMonotoneX)([...xy]) ?? "";
    const numbers = (value: string) => (value.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    const mine = numbers(path), theirs = numbers(expected);
    expect(mine).toHaveLength(theirs.length);
    mine.forEach((value, i) => expect(value).toBeCloseTo(theirs[i], 1));
  });
});
