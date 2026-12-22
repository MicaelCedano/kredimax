"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { KeyRound } from "lucide-react";
import { containDialogFocus } from "@/lib/ui/dialog-focus";
import { sensitiveActionLabel } from "./catalog";
import { registerSecurityKeyHost } from "./client";
import { assertKey, ceremonyMessage } from "./ceremony";

type Request = { action: string; resolve: (confirmed: boolean) => void };

export function SecurityKeyHost() {
  const dialog = useRef<HTMLDialogElement>(null);
  const current = useRef<Request | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const close = useCallback((confirmed: boolean) => {
    const request = current.current;
    current.current = null;
    dialog.current?.close();
    setAction(null);
    request?.resolve(confirmed);
  }, []);

  const attempt = useCallback(async (request: Request) => {
    setProblem(null);
    const result = await assertKey(request.action);
    if (current.current !== request) return;
    if (result === "ok") close(true); else setProblem(result);
  }, [close]);

  useEffect(() => registerSecurityKeyHost((requested) => new Promise((resolve) => {
    current.current?.resolve(false);
    const request = { action: requested, resolve };
    current.current = request;
    setAction(requested);
    // showModal lo pone por encima del diálogo o panel desde el que se envió el formulario.
    if (!dialog.current?.open) dialog.current?.showModal();
    void attempt(request);
  })), [attempt]);

  return <dialog ref={dialog} aria-labelledby="security-key-title" onKeyDown={containDialogFocus}
    onCancel={(event) => { event.preventDefault(); close(false); }}
    className="km-dialog m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-line bg-surface p-6 text-center text-ink shadow-2xl backdrop:bg-slate-950/50">
    {action && <>
      <span className="mx-auto grid size-14 place-items-center rounded-full bg-accent-soft text-accent"><KeyRound size={26} className={problem ? "" : "motion-safe:animate-pulse"} aria-hidden/></span>
      <h2 id="security-key-title" className="mt-4 text-lg font-bold tracking-tight">{problem ? "Falta tu llave de seguridad" : "Toca tu llave de seguridad"}</h2>
      <p className="mt-1 text-sm font-semibold text-secondary">{sensitiveActionLabel(action)}</p>
      <p role={problem ? "alert" : "status"} className={`mt-3 text-sm leading-6 ${problem ? "text-danger" : "text-muted"}`}>{problem ? ceremonyMessage(problem) : "Conéctala por USB o acércala al teléfono y tócala cuando parpadee."}</p>
      <div className="mt-6 flex justify-center gap-3">
        <button type="button" onClick={() => close(false)} className="km-secondary">Cancelar</button>
        {problem && problem !== "no-key" && <button type="button" onClick={() => { if (current.current) void attempt(current.current); }} className="km-primary">Reintentar</button>}
      </div>
    </>}
  </dialog>;
}
