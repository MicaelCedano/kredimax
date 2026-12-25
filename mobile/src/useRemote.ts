import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "./api";

export const errorText = (error: unknown, fallback: string) => error instanceof ApiError ? error.message : fallback;

/** Carga datos cada vez que cambia `fetcher` (usar useCallback). Descarta respuestas viejas y conserva lo último si falla. */
export function useRemote<T>(fetcher: () => Promise<T>, fallback: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const request = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++request.current;
    setBusy(true);
    try { const fresh = await fetcher(); if (mine === request.current) { setData(fresh); setError(null); } }
    catch (e) { if (mine === request.current) setError(errorText(e, fallback)); }
    finally { if (mine === request.current) setBusy(false); }
  }, [fetcher, fallback]);
  useEffect(() => { reload(); return () => { request.current += 1; }; }, [reload]);
  return { data, error, busy, reload };
}
