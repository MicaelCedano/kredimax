"use client";

import { useCallback, useEffect, useState, type ComponentProps } from "react";
import { FileClock, Trash2 } from "lucide-react";
import { CreditApplicationForm } from "@/modules/financing/application-form";
import { clearDraft, draftSummary, loadDraft, type ApplicationDraft } from "@/modules/financing/application-draft";

type GateState = { phase: "loading" } | { phase: "ask"; draft: ApplicationDraft } | { phase: "form"; draft: ApplicationDraft | null; instance: number };

/**
 * Antes de abrir el formulario revisa si ya hay un borrador activo de este usuario.
 * Si lo hay, muestra un aviso y obliga a elegir: continuar con él o descartarlo.
 */
export function ApplicationDraftGate({ scope, formProps }: { scope: string; formProps: Omit<ComponentProps<typeof CreditApplicationForm>, "draft" | "draftScope" | "onDiscardDraft"> }) {
  const [state, setState] = useState<GateState>({ phase: "loading" });
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    const draft = loadDraft(scope);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador
    setState(draft ? { phase: "ask", draft } : { phase: "form", draft: null, instance: 0 });
  }, [scope]);
  const discard = useCallback(() => {
    clearDraft(scope);
    setConfirming(false);
    setState((current) => ({ phase: "form", draft: null, instance: current.phase === "form" ? current.instance + 1 : 0 }));
  }, [scope]);

  if (state.phase === "loading") return <div aria-busy="true" className="km-panel h-40 animate-pulse" />;
  if (state.phase === "ask") {
    const { customer, device } = draftSummary(state.draft);
    const when = new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Santo_Domingo" }).format(state.draft.savedAt);
    return <section role="alertdialog" aria-labelledby="draft-title" aria-describedby="draft-desc" className="km-panel max-w-2xl border-warning-line bg-warning-soft p-5 sm:p-6">
      <div className="flex items-start gap-3"><FileClock size={22} className="mt-0.5 shrink-0 text-warning" aria-hidden />
        <div><h2 id="draft-title" className="text-base font-bold text-ink">Tienes un borrador de solicitud activo</h2>
          <p id="draft-desc" className="mt-1 text-sm leading-6 text-secondary"><b>{customer}</b> · {device}<br />Guardado automáticamente el {when}. Solo puede haber un borrador activo: continúa con este o descártalo para empezar una solicitud nueva.</p></div></div>
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="button" autoFocus onClick={() => setState({ phase: "form", draft: state.draft, instance: 0 })} className="km-primary">Continuar con el borrador</button>
        {confirming
          ? <><button type="button" onClick={discard} className="km-secondary text-danger"><Trash2 size={15} />Sí, descartar borrador</button><button type="button" onClick={() => setConfirming(false)} className="km-secondary">Cancelar</button></>
          : <button type="button" onClick={() => setConfirming(true)} className="km-secondary"><Trash2 size={15} />Descartar y empezar de nuevo</button>}
      </div>
    </section>;
  }
  return <div key={state.instance}><CreditApplicationForm {...formProps} draft={state.draft} draftScope={scope} onDiscardDraft={discard}/></div>;
}
