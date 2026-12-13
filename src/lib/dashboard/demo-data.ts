import type { DashboardData } from "@/components/dashboard/dashboard";

export const DEFAULT_DASHBOARD_DATA: DashboardData = {
  company: "KrediMax",
  branch: "Vista de demostración",
  counts: { customers: 6, devices: 6, applications: 4, activeLoans: 1284, overdue: 87 },
  money: { activeBalance: 36_480_000, received: 11_770_000, overdue: 920_500, collectionRate: 92 },
  upcoming: [
    { customer: "María González", device: "iPhone 15 128GB", dueDate: "2026-10-25", amount: 4200, status: "pending" },
    { customer: "Carlos Méndez", device: "Samsung Galaxy S24", dueDate: "2026-10-25", amount: 3850, status: "pending" },
    { customer: "Ana Rodríguez", device: "Xiaomi Redmi Note 13", dueDate: "2026-10-26", amount: 2900, status: "pending" },
    { customer: "Luis Peralta", device: "iPhone 14 256GB", dueDate: "2026-10-27", amount: 5200, status: "pending" },
  ],
  recent: [
    { title: "Pago registrado", detail: "María González", date: "2026-10-20T14:24:00-04:00", amount: 4200 },
    { title: "Nueva solicitud", detail: "Carlos Méndez · iPhone 15", date: "2026-10-20T13:18:00-04:00", amount: null },
    { title: "Dispositivo inscrito", detail: "Ana Rodríguez · Galaxy S24", date: "2026-10-19T16:32:00-04:00", amount: null },
  ],
  chart: [
    { month: "nov", amount: 27 }, { month: "dic", amount: 30 }, { month: "ene", amount: 34 },
    { month: "feb", amount: 40 }, { month: "mar", amount: 42 }, { month: "abr", amount: 43 },
    { month: "may", amount: 48 }, { month: "jun", amount: 50 }, { month: "jul", amount: 45 },
    { month: "ago", amount: 52 }, { month: "sep", amount: 58 }, { month: "oct", amount: 61 },
  ],
  earnings: {
    invested: "4850000", today: "2026-10-20", hourNow: 15, hours: [{ h: 9, profit: "1200" }, { h: 11, profit: "2400" }, { h: 14, profit: "1800" }],
    days: Array.from({ length: 60 }, (_, i) => { const d = new Date(Date.UTC(2026, 9, 20) - (59 - i) * 86_400_000).toISOString().slice(0, 10); return { d, collected: String(9000 + (i % 7) * 900), profit: String(3200 + (i % 7) * 350) }; }),
  },
  overdueClients: { total: 41, one: 22, two: 11, threePlus: 8 },
};
