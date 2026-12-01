import { decimalToCents, formatDopCents } from "@/lib/format-money";
import type { NoticeVars } from "./templates";

export type NoticeInstallment = { loanId: string; dueDate: string; amountDue: string; amountPaid: string; status: string };
export type NoticeLateFee = { loanId: string; amount: string; amountPaid: string; waivedAmount: string; status: string };
export type NoticePayment = { loanId: string; amount: string; receiptNumber: string | null; receivedAt: string; reversedAt: string | null };

const OPEN = new Set(["pending", "partial", "overdue"]);

function formatDate(iso: string) { return iso.split("-").reverse().join("/"); }
function dayNumber(iso: string) { return Math.floor(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000); }

/** Datos de un cliente (o de un solo préstamo) convertidos en las variables de las plantillas. */
export function buildNoticeVars(input: {
  name: string; company: string; today: string;
  installments: NoticeInstallment[]; lateFees: NoticeLateFee[]; payments: NoticePayment[];
  contractByLoan: Map<string, string>;
}): NoticeVars {
  const allOpen = input.installments
    .filter((row) => OPEN.has(row.status) && decimalToCents(row.amountDue) > decimalToCents(row.amountPaid))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  // Con varios contratos, todo el aviso habla del contrato con la cuota pendiente más antigua.
  const focusLoan = allOpen[0]?.loanId;
  const open = allOpen.filter((row) => row.loanId === focusLoan);
  const remaining = (row: NoticeInstallment) => decimalToCents(row.amountDue) - decimalToCents(row.amountPaid);
  const overdue = open.filter((row) => row.dueDate < input.today);
  const first = open[0];
  const feeBalance = input.lateFees.filter((fee) => fee.status === "open" && (!focusLoan || fee.loanId === focusLoan))
    .reduce((sum, fee) => sum + decimalToCents(fee.amount) - decimalToCents(fee.amountPaid) - decimalToCents(fee.waivedAmount), 0n);
  const lastPayment = input.payments.filter((row) => !row.reversedAt).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))[0];
  const amount = overdue.length ? overdue.reduce((sum, row) => sum + remaining(row), 0n) : first ? remaining(first) : null;
  return {
    nombre: input.name,
    empresa: input.company,
    monto: amount === null ? null : formatDopCents(amount),
    fecha_vencimiento: first ? formatDate(first.dueDate) : null,
    dias_atraso: String(overdue.length ? Math.max(0, dayNumber(input.today) - dayNumber(overdue[0].dueDate)) : 0),
    mora: formatDopCents(feeBalance > 0n ? feeBalance : 0n),
    saldo: open.length ? formatDopCents(open.reduce((sum, row) => sum + remaining(row), 0n)) : null,
    numero_prestamo: first ? input.contractByLoan.get(first.loanId) ?? null : null,
    recibo: lastPayment?.receiptNumber ?? null,
    monto_pago: lastPayment ? formatDopCents(decimalToCents(lastPayment.amount)) : null,
  };
}
