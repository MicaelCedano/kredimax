import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, useColorScheme, type ImageStyle, type TextStyle, type ViewStyle } from "react-native";
import * as SecureStore from "expo-secure-store";

// Mismos valores que src/app/globals.css de la web. Si allá cambia un color, se cambia aquí.
const light = {
  canvas: "#F5F5F7", surface: "#FFFFFF", subtle: "#F8F8FA", soft: "#EDEDF0",
  ink: "#1D1D1F", secondary: "#515156", muted: "#6E6E73", line: "#E5E5EA", field: "#C7C7CC",
  accent: "#0062CC", accentSoft: "#EAF3FF", accentLine: "#C9DFFF", action: "#006BE0",
  positive: "#217A38", positiveSoft: "#EDF8EF", positiveLine: "#C5E8CB",
  warning: "#955400", warningSoft: "#FFF6E8", warningLine: "#F1D6AE",
  danger: "#C52C24", dangerSoft: "#FFF0EF", dangerLine: "#F5CCC9",
};
export type Palette = typeof light;
const dark: Palette = {
  canvas: "#111113", surface: "#1C1C1E", subtle: "#242426", soft: "#2C2C2E",
  ink: "#F5F5F7", secondary: "#D1D1D6", muted: "#A1A1A6", line: "#363639", field: "#545458",
  accent: "#69B1FF", accentSoft: "#142B44", accentLine: "#29486B", action: "#006BE0",
  positive: "#7BDC8B", positiveSoft: "#193222", positiveLine: "#315740",
  warning: "#FFC16A", warningSoft: "#382B19", warningLine: "#615031",
  danger: "#FF9C95", dangerSoft: "#3B2222", dangerLine: "#693832",
};

export type Appearance = "light" | "dark" | "system";
const KEY = "kredimax.appearance";
type ThemeValue = { c: Palette; dark: boolean; appearance: Appearance; setAppearance: (value: Appearance) => void };
const ThemeContext = createContext<ThemeValue>({ c: light, dark: false, appearance: "light", setAppearance: () => undefined });
export const useTheme = () => useContext(ThemeContext);

/** Claro por defecto, igual que la web; la preferencia se guarda en el teléfono. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [appearance, setState] = useState<Appearance>("light");
  useEffect(() => {
    SecureStore.getItemAsync(KEY).then((value) => { if (value === "dark" || value === "system") setState(value); }).catch(() => undefined);
  }, []);
  const setAppearance = useCallback((value: Appearance) => { setState(value); SecureStore.setItemAsync(KEY, value).catch(() => undefined); }, []);
  const isDark = appearance === "dark" || (appearance === "system" && system === "dark");
  const value = useMemo(() => ({ c: isDark ? dark : light, dark: isDark, appearance, setAppearance }), [isDark, appearance, setAppearance]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Hoja de estilos por tema: se calcula una sola vez para claro y otra para oscuro. */
export function themed<T extends Record<string, ViewStyle | TextStyle | ImageStyle>>(build: (c: Palette) => T) {
  const cache = new Map<Palette, T>();
  return () => {
    const { c } = useTheme();
    let sheet = cache.get(c);
    if (!sheet) { sheet = StyleSheet.create(build(c)) as T; cache.set(c, sheet); }
    return sheet;
  };
}
