import { Children, type ReactNode } from "react";
import { View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Tamaños de pantalla (dp). Un plegable abierto mide entre 600 y 850 de ancho; cerrado, como cualquier teléfono.
/** Desde aquí el menú va al costado y las tarjetas se acomodan en columnas. */
const WIDE = 600;
/** Desde aquí cabe además la ficha al lado de su lista. */
const SPLIT = 720;
/** Espacio que ocupa la barra flotante del teléfono al final de cada lista. */
const NAV_SPACE = 124;

export function useLayout() {
  const { width } = useWindowDimensions();
  return { wide: width >= WIDE, split: width >= SPLIT };
}

/** Espacio libre al final de una pantalla; solo se reserva para la barra flotante donde se muestra. */
export function useBottomSpace(sheet = false) {
  const { wide } = useLayout();
  const insets = useSafeAreaInsets();
  return (wide || sheet ? 32 : NAV_SPACE) + insets.bottom;
}

/** Bloques uno debajo del otro en el teléfono y lado a lado en pantalla ancha. `weights` reparte el ancho. */
export function Columns({ children, gap = 16, weights, stretch }: { children: ReactNode; gap?: number; weights?: number[]; stretch?: boolean }) {
  const { wide } = useLayout();
  // El ancho parte de cero para que ningún contenido (como la gráfica) empuje la columna de al lado fuera de la pantalla.
  return (
    <View style={{ flexDirection: wide ? "row" : "column", alignItems: wide && !stretch ? "flex-start" : "stretch", gap }}>
      {Children.toArray(children).map((child, index) => <View key={index} style={wide ? { width: 0, flexGrow: weights?.[index] ?? 1, flexShrink: 1, gap } : { gap }}>{child}</View>)}
    </View>
  );
}

/** Filas de una lista: una columna en el teléfono y dos si caben, con su línea divisoria. */
export function RowGrid({ children, line }: { children: ReactNode; line: string }) {
  const { split } = useLayout();
  const rows = Children.toArray(children);
  const cell = (index: number): StyleProp<ViewStyle> => ({
    width: split ? "50%" : "100%", borderTopWidth: index >= (split ? 2 : 1) ? 1 : 0, borderColor: line, borderLeftWidth: split && index % 2 ? 1 : 0,
  });
  return <View style={{ flexDirection: split ? "row" : "column", flexWrap: split ? "wrap" : "nowrap" }}>{rows.map((row, index) => <View key={index} style={cell(index)}>{row}</View>)}</View>;
}
