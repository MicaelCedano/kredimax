"use client";

import { useRef, useState } from "react";

export function PrintBeforePayment({ loanId, type, idempotencyKey }: { loanId: string; type: "down_payment" | "installment"; idempotencyKey: string }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [error, setError] = useState("");
  function open() {
    const form = anchor.current?.closest("form");
    if (!form) return;
    const values = new FormData(form);
    const money = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/;
    const toCents = (value: string) => { const [whole, fraction = ""] = value.split("."); return Number(whole) * 100 + Number(fraction.padEnd(2, "0")); };
    let amount = type === "installment" ? String(values.get("amount") ?? "") : "0";
    if (type === "installment" && !money.test(amount)) { setError("Escribe un monto válido antes de imprimir."); return; }
    // El abono extra a capital se recibe junto con la cuota: el formato firmado debe cubrir todo lo recibido.
    const capital = type === "installment" ? String(values.get("capitalAmount") ?? "").trim() : "";
    if (capital) {
      if (!money.test(capital)) { setError("Escribe un abono a capital válido antes de imprimir."); return; }
      const total = toCents(amount) + toCents(capital);
      amount = `${Math.floor(total / 100)}.${String(total % 100).padStart(2, "0")}`;
    }
    const query = new URLSearchParams({ tipo: type, monto: amount, metodo: String(values.get("paymentMethod") ?? "cash"), control: idempotencyKey });
    const opened = window.open(`/financiamientos/${loanId}/comprobante?${query}`, "_blank", "noopener,noreferrer");
    // noopener can return null even when the new tab opened; do not report that as a failure.
    opened?.focus();
    setError("");
  }
  return <div className="w-full space-y-2 md:basis-full"><span ref={anchor}/><button type="button" onClick={open} className="km-secondary">Imprimir formato para firma</button><p className="text-[11px] leading-5 text-muted">Imprime el formato, recoge la firma y adjunta la foto. Al guardar se emite el recibo numerado y se abre para imprimir.</p>{error && <p role="alert" className="text-xs text-danger">{error}</p>}</div>;
}
