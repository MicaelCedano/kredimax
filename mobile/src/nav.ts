import { createContext, useContext } from "react";

/** Fichas que se abren encima de la sección actual; al volver, lo de abajo sigue como estaba. */
export type Sheet = { kind: "customer" | "loan" | "receipt" | "receipts"; id: string };
export const NavContext = createContext<{ open: (sheet: Sheet) => void }>({ open: () => undefined });
export const useNav = () => useContext(NavContext);
