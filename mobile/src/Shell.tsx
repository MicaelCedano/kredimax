import { useState } from "react";
import { Linking, Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { webUrl } from "./api";
import { initials, roleLabels } from "./format";
import {
  ArrowUpRight, BarChart3, Bell, BriefcaseBusiness, Calculator, CircleDollarSign, ClipboardList, LayoutDashboard, LockKeyhole, LogOut, Menu, MessageCircle,
  Monitor, Moon, MoreHorizontal, Package, ReceiptText, ScrollText, Settings2, Smartphone, Sun, UserRound, Users, X, type LucideIcon,
} from "./icons";
import type { Session } from "./storage";
import { themed, useTheme, type Appearance } from "./theme";
import { BrandLogo, Button, IconButton } from "./ui";

export type Tab = "home" | "requests" | "customers" | "collections" | "quote" | "loans" | "notices" | "receipts" | "catalog" | "reports" | "profile";
/** Abre una sección de la web en el navegador del teléfono. */
export const openWeb = (path: string) => { Linking.openURL(webUrl(path)).catch(() => undefined); };

const tabs: { key: Tab; label: string; icon: LucideIcon }[] = [
  { key: "home", label: "Inicio", icon: LayoutDashboard }, { key: "requests", label: "Solicitudes", icon: ClipboardList },
  { key: "customers", label: "Clientes", icon: Users }, { key: "collections", label: "Cobros", icon: CircleDollarSign },
];
// Mismo menú y mismo orden que src/lib/navigation.ts. Estas están en la app; las de abajo se abren en la web.
const sections: { key: Tab; label: string; icon: LucideIcon; admin?: boolean }[] = [
  { key: "quote", label: "Cotizador", icon: Calculator }, { key: "loans", label: "Financiamientos", icon: BriefcaseBusiness },
  { key: "notices", label: "Avisos WhatsApp", icon: MessageCircle }, { key: "receipts", label: "Recibos", icon: ReceiptText },
  { key: "catalog", label: "Catálogo", icon: Package, admin: true }, { key: "reports", label: "Reportes", icon: BarChart3 }, { key: "profile", label: "Mi perfil", icon: UserRound },
];
const webSections: { label: string; path: string; icon: LucideIcon; admin?: boolean }[] = [
  { label: "Cuadre de cajas", path: "/cajas", icon: ClipboardList }, { label: "Dispositivos", path: "/dispositivos", icon: Smartphone },
  { label: "MDM", path: "/mdm", icon: LockKeyhole, admin: true },
  { label: "Auditoría", path: "/auditoria", icon: ScrollText, admin: true },
  { label: "Usuarios", path: "/usuarios", icon: Users, admin: true },
  { label: "Configuración", path: "/configuracion", icon: Settings2, admin: true },
];
const appearances: { value: Appearance; label: string; icon: LucideIcon }[] = [
  { value: "light", label: "Claro", icon: Sun }, { value: "dark", label: "Oscuro", icon: Moon }, { value: "system", label: "Sistema", icon: Monitor },
];

/** Toca para pasar de claro a oscuro y a la preferencia del teléfono. */
export function AppearanceButton() {
  const { appearance, setAppearance } = useTheme();
  const index = appearances.findIndex((item) => item.value === appearance);
  return <IconButton boxed icon={appearances[index].icon} label={`Apariencia: ${appearances[index].label}. Tocar para cambiar`} onPress={() => setAppearance(appearances[(index + 1) % appearances.length].value)} />;
}

export function Topbar({ name, onMenu, onLogout }: { name: string; onMenu: () => void; onLogout: () => void }) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  return (
    <View style={[s.topbar, { paddingTop: insets.top, paddingLeft: 8 + insets.left, paddingRight: 8 + insets.right }]}>
      <View style={s.topRow}>
        <IconButton icon={Menu} label="Abrir navegación" onPress={onMenu} />
        <BrandLogo width={110} />
        <View style={{ flex: 1 }} />
        <IconButton icon={Bell} label="Notificaciones (se abren en la web)" onPress={() => openWeb("/notificaciones")} />
        {width > 380 ? <AppearanceButton /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={`Cuenta de ${name}`} onPress={onMenu} style={s.account}><Text style={s.accountText}>{initials(name)}</Text></Pressable>
        <IconButton icon={LogOut} label="Cerrar sesión" onPress={onLogout} />
      </View>
    </View>
  );
}

export function BottomNav({ tab, pending, onTab, menuOpen, onMenu }: { tab: Tab; pending: number; onTab: (tab: Tab) => void; menuOpen: boolean; onMenu: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const item = (label: string, Icon: LucideIcon, active: boolean, onPress: () => void, badge = 0) => (
    <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={badge ? `${label}, ${badge} por aprobar` : label} onPress={onPress} style={[s.navItem, active && { backgroundColor: c.accentSoft }]}>
      <Icon size={21} strokeWidth={1.7} color={active ? c.accent : c.secondary} />
      {badge ? <View style={s.navBadge}><Text style={s.navBadgeText}>{badge > 99 ? "99+" : badge}</Text></View> : null}
      <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={[s.navText, active && { color: c.accent }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View pointerEvents="box-none" style={[s.navWrap, { bottom: 12 + insets.bottom, left: 14 + insets.left, right: 14 + insets.right }]}>
      <View style={s.nav}>
        {tabs.map(({ key, label, icon }) => item(label, icon, tab === key && !menuOpen, () => onTab(key), key === "requests" ? pending : 0))}
        {item("Más", MoreHorizontal, menuOpen || sections.some(({ key }) => key === tab), onMenu)}
      </View>
    </View>
  );
}

const RAIL_ITEM = 60;
/** Menú al costado para pantallas anchas: no tapa el contenido y muestra tantas secciones como quepan; el resto queda en «Más». */
export function SideRail({ tab, pending, admin, onTab, menuOpen, onMenu }: { tab: Tab; pending: number; admin: boolean; onTab: (tab: Tab) => void; menuOpen: boolean; onMenu: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  const all = [...tabs, ...sections.filter((item) => admin || !item.admin)];
  const shown = all.slice(0, Math.max(tabs.length, Math.floor((height - 16 - insets.bottom) / RAIL_ITEM) - 1));
  const item = (label: string, Icon: LucideIcon, active: boolean, onPress: () => void, badge = 0) => (
    <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={badge ? `${label}, ${badge} por aprobar` : label} onPress={onPress} style={({ pressed }) => [s.railItem, pressed && { backgroundColor: c.subtle }, active && { backgroundColor: c.accentSoft }]}>
      <Icon size={21} strokeWidth={1.7} color={active ? c.accent : c.secondary} />
      {badge ? <View style={s.navBadge}><Text style={s.navBadgeText}>{badge > 99 ? "99+" : badge}</Text></View> : null}
      <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1} style={[s.navText, active && { color: c.accent }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[s.rail, { width: 92 + insets.left, paddingLeft: insets.left }]} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
      <ScrollView contentContainerStyle={{ padding: 8, paddingBottom: 8 + insets.bottom }} showsVerticalScrollIndicator={false}>
        {shown.map(({ key, label, icon }) => item(railLabels[key] ?? label, icon, tab === key && !menuOpen, () => onTab(key), key === "requests" ? pending : 0))}
        {item("Más", MoreHorizontal, menuOpen || !shown.some(({ key }) => key === tab), onMenu)}
      </ScrollView>
    </View>
  );
}
const railLabels: Partial<Record<Tab, string>> = { notices: "Avisos", loans: "Préstamos" }; // los nombres completos no caben en el costado

export function MoreMenu({ visible, session, company, tab, onTab, onClose, onLogout }: {
  visible: boolean; session: Session; company: string; tab: Tab; onTab: (tab: Tab) => void; onClose: () => void; onLogout: () => void;
}) {
  const s = useStyles();
  const { c, appearance, setAppearance } = useTheme();
  const insets = useSafeAreaInsets();
  const admin = session.role === "tenant_admin";
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable accessibilityLabel="Cerrar navegación" style={s.backdrop} onPress={onClose} />
      <View style={[s.drawer, { top: 12 + insets.top, bottom: 12 + insets.bottom, left: 12 + insets.left }]}>
        <View style={s.drawerTop}><Text style={s.brand}>Kredi<Text style={{ color: c.accent }}>Max</Text></Text><IconButton icon={X} label="Cerrar navegación" onPress={onClose} /></View>
        <ScrollView contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
          <View style={s.context}><Text style={s.contextName}>{session.name}</Text><Text style={s.contextText}>{company}</Text><Text style={s.contextText}>{roleLabels[session.role] ?? "Usuario"}</Text></View>
          {[...tabs, ...sections.filter((item) => admin || !item.admin)].map(({ key, label, icon: Icon }) => {
            const active = tab === key;
            return <Pressable key={key} accessibilityRole="button" onPress={() => { onTab(key); onClose(); }} style={[s.navLink, active && { backgroundColor: c.accentSoft }]}><Icon size={18} strokeWidth={1.7} color={active ? c.accent : c.secondary} /><Text style={[s.navLinkText, active && { color: c.accent, fontWeight: "600" }]}>{label}</Text></Pressable>;
          })}
          <Text style={s.caption}>Se abren en la web</Text>
          {webSections.filter((item) => admin || !item.admin).map(({ label, path, icon: Icon }) => (
            <Pressable key={path} accessibilityRole="link" accessibilityHint="Se abre en el navegador" onPress={() => { onClose(); openWeb(path); }} style={({ pressed }) => [s.navLink, pressed && { backgroundColor: c.subtle }]}>
              <Icon size={18} strokeWidth={1.7} color={c.secondary} /><Text style={s.navLinkText}>{label}</Text><ArrowUpRight size={15} color={c.muted} />
            </Pressable>
          ))}
          <View style={{ marginTop: 14 }}><Button kind="secondary" icon={LogOut} label="Cerrar sesión" onPress={() => { onClose(); onLogout(); }} /></View>
        </ScrollView>
        <View style={s.appearance}>
          {appearances.map(({ value, label, icon: Icon }) => {
            const active = appearance === value;
            return <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => setAppearance(value)} style={[s.appearanceItem, active && { backgroundColor: c.surface }]}><Icon size={16} color={active ? c.accent : c.muted} /><Text style={[s.appearanceText, active && { color: c.accent }]}>{label}</Text></Pressable>;
          })}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = themed((c) => ({
  topbar: { backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line },
  topRow: { height: 64, flexDirection: "row", alignItems: "center", gap: 4 },
  account: { width: 36, height: 36, borderRadius: 18, marginLeft: 6, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft },
  accountText: { fontSize: 12, fontWeight: "600", color: c.accent },
  navWrap: { position: "absolute", alignItems: "center" },
  nav: { width: "100%", maxWidth: 560, flexDirection: "row", gap: 4, padding: 7, borderRadius: 24, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, elevation: 8, shadowColor: "#000000", shadowOpacity: 0.1, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } },
  navItem: { flex: 1, minHeight: 52, borderRadius: 17, alignItems: "center", justifyContent: "center", gap: 4 },
  navBadge: { position: "absolute", top: 3, left: "54%", minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: "center", justifyContent: "center", backgroundColor: "#1447E6" },
  navBadgeText: { fontSize: 10, lineHeight: 13, fontWeight: "700", color: "#FFFFFF" },
  navText: { fontSize: 10, fontWeight: "500", color: c.secondary },
  rail: { borderRightWidth: 1, borderRightColor: c.line, backgroundColor: c.surface },
  railItem: { height: RAIL_ITEM - 4, marginBottom: 4, borderRadius: 16, alignItems: "center", justifyContent: "center", gap: 4 },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(5,15,32,0.42)" },
  drawer: { position: "absolute", width: 344, maxWidth: "93%", borderRadius: 24, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, padding: 20 },
  drawerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  brand: { fontSize: 24, fontWeight: "700", letterSpacing: -0.6, color: c.ink },
  context: { borderRadius: 16, borderWidth: 1, borderColor: c.line, backgroundColor: c.subtle, padding: 16, marginBottom: 14 },
  contextName: { fontSize: 13, lineHeight: 20, fontWeight: "600", color: c.ink },
  contextText: { fontSize: 13, lineHeight: 20, color: c.muted },
  caption: { marginTop: 16, marginBottom: 6, marginLeft: 13, fontSize: 11, fontWeight: "500", color: c.muted },
  navLink: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 11, paddingHorizontal: 13, marginBottom: 4 },
  navLinkText: { flex: 1, fontSize: 14, color: c.secondary },
  appearance: { flexDirection: "row", gap: 6, borderRadius: 16, backgroundColor: c.subtle, padding: 6 },
  appearanceItem: { flex: 1, minHeight: 44, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  appearanceText: { fontSize: 13, fontWeight: "500", color: c.muted },
}));
