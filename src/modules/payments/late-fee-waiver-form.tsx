"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { usePreservedFormValues } from "@/components/forms/preserved-action-form";
import { waiveLateFee } from "@/modules/payments/actions";
import { ActionDialog } from "@/components/ui/action-dialog";
import { withSecurityKey } from "@/modules/security-keys/client";
import { SECURITY_KEY_CANCELLED_MESSAGE } from "@/modules/security-keys/catalog";

const securedWaiver = withSecurityKey(waiveLateFee);

export function LateFeeWaiverDialog({ lateFeeId, customerName, amount }: { lateFeeId: string; customerName: string; amount: string }) {
  return <ActionDialog trigger="Perdonar mora" title="Perdonar mora" description={`${customerName} · ${amount}`} destructive>
    <p className="mb-5 rounded-lg border border-warning-line bg-warning-soft p-3 text-xs leading-5 text-warning">La mora pendiente quedará en cero. No se puede deshacer; el motivo y quién la perdonó quedan en la auditoría.</p>
    <LateFeeWaiverForm lateFeeId={lateFeeId}/>
  </ActionDialog>;
}

function LateFeeWaiverForm({ lateFeeId }: { lateFeeId: string }) {
  const [state, action, pending] = useActionState(securedWaiver, null);
  const { formRef, preserve } = usePreservedFormValues(state);
  return <form ref={formRef} action={action} onSubmit={preserve} className="space-y-4">
    <input type="hidden" name="lateFeeId" value={lateFeeId}/>
    <label className="block text-xs font-semibold text-secondary">Motivo del perdón<input name="reason" required minLength={5} maxLength={500} autoFocus placeholder="Describe por qué se perdona esta mora" className="km-input mt-2 w-full"/></label>
    <SubmitButton disabled={pending} className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-rose-700 px-4 py-3 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-60">{pending ? "Perdonando…" : "Confirmar perdón"}</SubmitButton>
    {state?.state && <span role="alert" className="block text-xs text-danger">{state.state === "security-key-cancelled" ? SECURITY_KEY_CANCELLED_MESSAGE : state.state === "waive-invalid" ? "Escribe un motivo de al menos cinco caracteres." : state.state === "forbidden" ? "Solo un administrador puede perdonar mora." : state.state === "waive-closed" ? "Esta mora ya no está pendiente." : "No se pudo perdonar la mora; el motivo quedó en el formulario."}</span>}
  </form>;
}
