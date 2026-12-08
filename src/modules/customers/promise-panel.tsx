import { HandCoins } from "lucide-react";
import { MoneyInput } from "@/components/forms/money-input";
import { PreservedActionForm } from "@/components/forms/preserved-action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { Feedback } from "@/components/ui/feedback";
import { PanelHeading } from "@/components/ui/panel-heading";
import { StatusBadge } from "@/components/ui/status-badge";
import { addIsoCalendarDays, isoDateInTimeZone } from "@/lib/business-date";
import { centsToDecimal, decimalToCents, formatDop } from "@/lib/format-money";
import { getTenantAccess } from "@/lib/security/tenant-access";
import { recordPaymentPromise } from "@/modules/customers/promise-actions";
import { promiseDate, promiseLabels, promiseTones } from "@/modules/customers/promise-labels";

type Row = { id: string; amount: string | number; paid_amount: string | number; promised_date: string; note: string | null; status: string; created_by_name: string; created_at: string };

const messages = {
  forbidden: "No tienes permiso para registrar promesas de este cliente.",
  invalid: "Revisa el monto, la fecha y la nota.",
  invalid_date: "La fecha debe estar entre hoy y los próximos 90 días.",
  invalid_amount: "El monto debe ser mayor que cero.",
  invalid_note: "La nota admite hasta 500 caracteres.",
  no_balance: "Este cliente no tiene saldo pendiente.",
  exceeds_balance: "El monto no puede superar el saldo pendiente del cliente.",
};

export async function PaymentPromisePanel({ customerId, saved }: { customerId: string; saved: boolean }) {
  const [read, record] = await Promise.all([getTenantAccess("payments.read"), getTenantAccess("payments.record")]);
  if (!read.ok) return null;
  const tenantId = read.membership.tenant_id;
  const [history, account, lateFees] = await Promise.all([
    read.supabase.from("payment_promise_status").select("id,amount,paid_amount,promised_date,note,status,created_by_name,created_at")
      .eq("tenant_id", tenantId).eq("customer_id", customerId).order("created_at", { ascending: false }).limit(20),
    read.supabase.from("customer_collection_accounts").select("balance,branch_id").eq("tenant_id", tenantId).eq("customer_id", customerId).maybeSingle(),
    read.supabase.from("late_fees").select("amount,amount_paid,waived_amount,loans!inner(customer_id,status)")
      .eq("tenant_id", tenantId).eq("status", "open").eq("loans.customer_id", customerId).eq("loans.status", "active"),
  ]);
  // Same total the database enforces: pending installments plus open late fees.
  const balance = centsToDecimal((lateFees.data ?? []).reduce((total, fee) => total + decimalToCents(fee.amount) - decimalToCents(fee.amount_paid) - decimalToCents(fee.waived_amount),
    decimalToCents(account.data?.balance ?? 0)));
  const rows = (history.data ?? []) as Row[];
  const canRecord = record.ok && Number(balance) > 0 &&
    (record.membership.role === "tenant_admin" || !record.membership.branch_id || account.data?.branch_id === record.membership.branch_id);
  const today = isoDateInTimeZone(new Date());
  const field = "mt-1 w-full";

  return <section id="promesas" className="km-panel mb-6 scroll-mt-24 overflow-hidden">
    <PanelHeading title="Promesas de pago" icon={HandCoins} description="Se marcan solas según los pagos registrados. No cambian las cuotas ni el saldo."/>
    <div className="flex flex-col gap-4 p-4 sm:p-5">
      {saved && <Feedback tone="success">Promesa de pago registrada.</Feedback>}
      {history.error || account.error || lateFees.error ? <Feedback tone="error">No se pudieron consultar las promesas de pago.</Feedback> : <>
        {canRecord && <PreservedActionForm action={recordPaymentPromise} messages={messages} className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[180px_180px_minmax(0,1fr)_auto]">
          <input type="hidden" name="customerId" value={customerId}/>
          <label className="text-xs font-semibold text-secondary">Fecha prometida<input type="date" name="promisedDate" required min={today} max={addIsoCalendarDays(today, 90)} className={`km-input ${field}`}/></label>
          <label className="text-xs font-semibold text-secondary">Monto (saldo {formatDop(balance)})<MoneyInput name="amount" required maxLength={15} placeholder="0.00" className={field}/></label>
          <label className="text-xs font-semibold text-secondary">Nota (opcional)<input name="note" maxLength={500} placeholder="Ej. paga al cobrar la quincena" className={`km-input ${field}`}/></label>
          <SubmitButton className="km-primary">Registrar promesa</SubmitButton>
        </PreservedActionForm>}
        {canRecord && rows.some((row) => row.status === "pending") && <p className="text-[11px] text-muted">Al registrar otra, la promesa pendiente queda reemplazada.</p>}
        {rows.length ? <ul className="flex flex-col divide-y divide-line">{rows.map((row) => <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-xs">
          <div className="min-w-0">
            <p className="font-semibold text-ink">{formatDop(row.amount)} para el {promiseDate(row.promised_date)}</p>
            <p className="mt-1 text-muted">Registrada por {row.created_by_name} el {promiseDate(isoDateInTimeZone(new Date(row.created_at)))} · Pagado a tiempo: {formatDop(row.paid_amount)}</p>
            {row.note && <p className="mt-1 break-words text-secondary">{row.note}</p>}
          </div>
          <StatusBadge status={promiseTones[row.status]} label={promiseLabels[row.status]}/>
        </li>)}</ul> : <p className="text-xs text-muted">Sin promesas registradas.</p>}
      </>}
    </div>
  </section>;
}
