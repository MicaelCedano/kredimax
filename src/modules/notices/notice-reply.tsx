"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { recordNoticeReply } from "./actions";

type Props = { noticeId: string; status: "replied" | "no_reply" | null; note: string | null };

/** Registro de la respuesta del cliente a un aviso enviado: respondió / no respondió y una nota. */
export function NoticeReply({ noticeId, status: initialStatus, note: initialNote }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<"replied" | "no_reply">(initialStatus ?? "replied");
  const [note, setNote] = useState(initialNote ?? "");
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    const result = await recordNoticeReply({ noticeId, status, note });
    setSaving(false);
    if (result.ok) { setError(false); setOpen(false); router.refresh(); } else setError(true);
  }

  return <div className="text-xs">
    {initialStatus && <p className="mb-1"><span className={`rounded-full border px-2 py-0.5 font-semibold ${initialStatus === "replied" ? "border-accent-line bg-accent-soft text-accent" : "border-danger-line bg-danger-soft text-danger"}`}>{initialStatus === "replied" ? "Respondió" : "No respondió"}</span>{initialNote && <span className="ml-2 text-secondary">{initialNote}</span>}</p>}
    {!open ? <button type="button" onClick={() => setOpen(true)} className="min-h-10 font-semibold text-accent">{initialStatus ? "Cambiar respuesta" : "Registrar respuesta"}</button>
      : <div className="mt-1 w-full min-w-[240px] max-w-xs rounded-xl border border-line bg-surface p-3">
        <fieldset><legend className="font-semibold text-secondary">¿El cliente respondió?</legend>
          <label className="mt-1 flex min-h-10 items-center gap-2"><input type="radio" name={`reply-${noticeId}`} checked={status === "replied"} onChange={() => setStatus("replied")}/> Respondió</label>
          <label className="flex min-h-10 items-center gap-2"><input type="radio" name={`reply-${noticeId}`} checked={status === "no_reply"} onChange={() => setStatus("no_reply")}/> No respondió</label>
        </fieldset>
        <label className="mt-2 block font-semibold text-secondary">Nota (qué dijo, si dejó o prometió algo)<textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={3} className="km-input mt-1 w-full"/></label>
        {error && <p role="alert" className="mt-1 text-danger">No se pudo guardar; intenta de nuevo.</p>}
        <div className="mt-2 flex gap-2"><button type="button" disabled={saving} onClick={save} className="km-primary inline-flex">Guardar</button><button type="button" onClick={() => setOpen(false)} className="km-secondary inline-flex">Cancelar</button></div>
      </div>}
  </div>;
}
