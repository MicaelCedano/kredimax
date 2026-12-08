export const promiseLabels: Record<string, string> = { pending: "Pendiente", kept: "Cumplida", broken: "Incumplida", cancelled: "Reemplazada" };
export const promiseTones: Record<string, string> = { pending: "partial", kept: "paid", broken: "overdue", cancelled: "draft" };
export const promiseDate = (value: string) => value.split("-").reverse().join("/");
