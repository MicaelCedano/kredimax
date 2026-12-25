import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, customerPhotoSource, fetchCustomer, type CustomerFile } from "../api";
import { dateTime, dayOf, longDay, money, slashDate } from "../format";
import {
  ArrowLeft, ArrowRight, ArrowUpRight, AtSign, Banknote, Building2, CalendarDays, CheckCircle2, ClipboardList, HandCoins, Info, MapPin, Medal, Navigation, Phone, ShieldAlert, ShieldCheck, TrendingUp, UserRound, Users, type LucideIcon,
} from "../icons";
import { useNav } from "../nav";
import { NAV_SPACE, openWeb } from "../Shell";
import { themed, useTheme } from "../theme";
import { Avatar, Button, Line, Notice, PageTitle, Panel, Progress, SectionTitle, StatusBadge, Tag } from "../ui";
import { riskTone } from "./CustomersScreen";
import { LevelBadge } from "./LevelsPanel";

const verification: Record<string, string> = { verified: "Información verificada", pending: "Pendiente de verificación", declared: "Datos declarados" };
const promiseTone: Record<string, string> = { pending: "partial", kept: "paid", broken: "overdue" };
const mapsUrl = (value: string) => /^https?:\/\//i.test(value.trim()) ? value.trim() : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(value.trim())}`;

/** Ficha del cliente para consulta: mismas secciones que /clientes/[id] en la web. */
export function CustomerScreen({ id, onBack, embedded }: { id: string; onBack: () => void; embedded?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<CustomerFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    try { setData(await fetchCustomer(id)); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : "No se pudo cargar el cliente."); }
    finally { setRefreshing(false); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.canvas }} contentContainerStyle={[s.content, { paddingBottom: (embedded ? NAV_SPACE + 24 : 32) + insets.bottom }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[c.action]} progressBackgroundColor={c.surface} />}>
      <Pressable accessibilityRole="button" onPress={onBack} hitSlop={12} style={s.linkRow}><ArrowLeft size={15} color={c.accent} /><Text style={s.link}>Volver</Text></Pressable>
      {!data && !error ? <ActivityIndicator style={{ marginTop: 48 }} color={c.accent} size="large" /> : null}
      {error ? <><Notice text={error} />{!data ? <Button label="Reintentar" onPress={load} /> : null}</> : null}
      {data ? <>
        <PageTitle title="Ficha del cliente" description="Información personal, ubicación de la casa, datos laborales y perfil crediticio." />
        <ProfilePanel data={data} />
        <LevelPanel level={data.level} />
        <CreditPanel data={data} />
        <CollectionsPanels data={data} />
        <Button kind="secondary" iconRight={ArrowUpRight} label="Editar expediente en la web" onPress={() => openWeb(`/clientes/${data.id}`)} />
      </> : null}
    </ScrollView>
  );
}

function ProfilePanel({ data }: { data: CustomerFile }) {
  const { open } = useNav();
  const s = useStyles();
  const { c } = useTheme();
  const row = (Icon: LucideIcon, label: string, value: string, extra?: ReactNode) => (
    <View key={label} style={s.field}><View style={{ marginTop: 2 }}><Icon size={16} color={c.muted} /></View><View style={{ flex: 1 }}><Text style={s.small}>{label}</Text><Text selectable style={s.value}>{value}</Text>{extra}</View></View>
  );
  const income = data.monthlyIncome || data.verifiedMonthlyIncome ? `${money(data.monthlyIncome)} / ${money(data.verifiedMonthlyIncome)}` : "No registrado";
  const location = data.homeLocation;
  return (
    <Panel flush>
      <View style={s.cover} />
      <View style={{ paddingHorizontal: 20, paddingBottom: 20 }}>
        <View style={s.photo}><Avatar large name={data.name} photo={data.photoVersion ? customerPhotoSource(data.id, data.photoVersion) : undefined} /></View>
        <Text style={s.name}>{data.name}</Text>
        <Text selectable style={s.small}>{data.identityNumber || "Sin documento registrado"}</Text>
        <Pressable accessibilityRole="button" onPress={() => open({ kind: "receipts", id: data.id })} hitSlop={8} style={[s.linkRow, { marginTop: 12 }]}><Text style={s.link}>Ver vouchers del cliente</Text><ArrowRight size={14} color={c.accent} /></Pressable>
        <View style={s.fields}>
          {row(UserRound, "Registrado por / Responsable de cobro", data.responsible)}
          {row(Phone, "Teléfono", data.phone || "No registrado")}
          {data.email ? row(AtSign, "Correo electrónico", data.email) : null}
          {row(AtSign, "Redes sociales", data.socialMedia || "No registradas")}
          {row(MapPin, "Dirección", data.address || "No registrada")}
          {data.sector ? row(MapPin, "Sector / Ciudad o municipio", data.sector) : null}
          {data.homeReference ? row(MapPin, "Referencia cercana", data.homeReference) : null}
          {row(Building2, "Empleo / empresa", data.job || "No registrado")}
          {row(MapPin, "Dirección del trabajo", data.workAddress || "No registrada")}
          {row(Banknote, "Ingreso mensual (Decl. / Comprobado)", income)}
          {row(Users, "Referencia personal", data.reference)}
          {row(CalendarDays, "Cliente desde", longDay(data.createdAt))}
          {row(Navigation, "Ubicación de la casa", location || "No registrada", location ? <View style={{ alignSelf: "flex-start", marginTop: 8 }}><Button small kind="outline" iconRight={ArrowUpRight} label="Abrir en Google Maps" onPress={() => { Linking.openURL(mapsUrl(location)).catch(() => undefined); }} /></View> : null)}
        </View>
      </View>
    </Panel>
  );
}

function LevelPanel({ level }: { level: CustomerFile["level"] }) {
  const s = useStyles();
  const { c } = useTheme();
  if (!level) return null;
  const t = level.terms;
  const next = level.next;
  const used = Number(t.creditLimit) > 0 ? Math.min(100, (Number(t.usedCredit) / Number(t.creditLimit)) * 100) : 100;
  const amount = (label: string, value: string, color?: string) => <View style={s.cell}><Text style={s.small}>{label}</Text><Text style={[s.big, color ? { color } : null]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text></View>;
  return (
    <Panel>
      <SectionTitle icon={Medal} right={<LevelBadge {...t.level} />}>Nivel del cliente</SectionTitle>
      {level.manual ? <Text style={[s.small, { marginTop: 8 }]}>Asignado manualmente</Text> : null}
      <View style={s.grid}>
        {amount("Inicial mínimo", `${Number(t.minDownPaymentPercent)}%`)}{amount("Línea de crédito aprobada", money(t.creditLimit))}
        {amount("Crédito usado", money(t.usedCredit))}{amount("Crédito disponible", money(t.availableCredit), c.positive)}
      </View>
      <Progress height={10} percent={used} color={t.level.color} label="Crédito utilizado" />
      <Text style={[s.tiny, { marginTop: 8 }]}>Plazos autorizados: {t.allowedTerms.length ? t.allowedTerms.map((term) => `${term} meses`).join(", ") : "ninguno"}.</Text>
      {t.perks.length ? <Text style={[s.value, { marginTop: 12 }]}>Beneficios: {t.perks.join(" · ")}</Text> : null}
      <View style={[s.box, { marginTop: 16 }]}>
        <SectionTitle icon={TrendingUp} right={next ? <LevelBadge {...next.level} id={`next-${next.level.id}`} /> : null}>Siguiente nivel</SectionTitle>
        {next ? <>
          <Progress height={10} percent={next.progressPercent} color={next.level.color} label="Progreso al siguiente nivel" />
          <Text style={s.small}>{Math.round(next.progressPercent)}% · {next.level.name} pide {next.requiredCompletedLoans} financiamiento(s) completado(s) y {Number(next.requiredOnTimePercent)}% de pagos puntuales; inicial mínimo {Number(next.minDownPaymentPercent)}% y crédito hasta {money(next.creditLimit)}.</Text>
          {next.pending.length ? next.pending.map((item) => <Text key={item} style={s.text}>• {item}</Text>) : <Text style={[s.text, { fontWeight: "600", color: c.positive }]}>Cumple todos los requisitos.{level.manual ? " Como el nivel es manual, no sube solo." : !level.autoPromote ? " La promoción automática está desactivada." : " Subirá en la próxima evaluación."}</Text>}
        </> : <Text style={s.small}>Este es el nivel más alto del programa.</Text>}
        {level.metrics ? <Text style={s.tiny}>Completados: {level.metrics.completedLoans} · Pagos puntuales: {level.metrics.onTimePercent === null ? "sin historial" : `${Number(level.metrics.onTimePercent)}%`} · Cuotas vencidas: {level.metrics.overdueInstallments}</Text> : null}
      </View>
    </Panel>
  );
}

function CreditPanel({ data }: { data: CustomerFile }) {
  const s = useStyles();
  const { c } = useTheme();
  const ev = data.evaluation;
  const h = data.history;
  const tone = riskTone[ev.riskLevel];
  const score = ev.status === "complete" ? ev.totalScore : null;
  const circumference = 2 * Math.PI * 46;
  const factorColor = { positive: c.positive, neutral: c.action, warning: c.warning, critical: c.danger };
  const metric = (label: string, value: string, foot: string, color?: "accent" | "positive") => (
    <View style={[s.box, color && { borderColor: c[`${color}Line`], backgroundColor: c[`${color}Soft`] }]}><Text style={[s.small, color && { color: c[color] }]}>{label}</Text><Text style={[s.big, color && { color: c[color] }]}>{value}</Text><Text style={[s.tiny, color && { color: c[color] }]}>{foot}</Text></View>
  );
  const drivers = (title: string, items: string[], Icon: LucideIcon, color: string) => items.length ? (
    <View style={{ marginTop: 14, gap: 6 }}><Text style={[s.text, { fontWeight: "600", color }]}>{title}</Text>{items.map((item) => <View key={item} style={s.driver}><View style={{ marginTop: 3 }}><Icon size={14} color={color} /></View><Text style={[s.text, { flex: 1 }]}>{item}</Text></View>)}</View>
  ) : null;
  return (
    <Panel flush>
      <View style={s.creditTop}><Text style={s.creditLabel}>KrediMax — Perfil crediticio</Text><Text style={s.creditTitle}>Evaluación crediticia interna y capacidad de financiamiento</Text><Text style={s.creditText}>{verification[ev.verificationState] ?? verification.declared}</Text></View>
      <View style={{ padding: 20, gap: 14 }}>
        <View style={[s.gauge, tone && { backgroundColor: c[`${tone}Soft`] }]}>
          <View style={s.ring}>
            <Svg width={128} height={128} viewBox="0 0 112 112" style={{ transform: [{ rotate: "-90deg" }] }}>
              <Circle cx={56} cy={56} r={46} stroke={c.line} strokeWidth={10} fill="none" />
              {score !== null ? <Circle cx={56} cy={56} r={46} stroke={tone ? c[tone] : c.muted} strokeWidth={10} strokeLinecap="round" fill="none" strokeDasharray={`${circumference}`} strokeDashoffset={circumference * (1 - Math.max(0, Math.min(100, score)) / 100)} /> : null}
            </Svg>
            <View style={s.ringText}>{score !== null ? <><Text style={s.score}>{score}</Text><Text style={s.tiny}>de 100 pts</Text></> : <Text style={[s.small, { fontWeight: "700" }]}>Sin calificar</Text>}</View>
          </View>
          <View style={{ alignSelf: "center" }}><Tag tone={tone ?? "neutral"} label={ev.riskLabel} /></View>
          <Text style={[s.tiny, { textAlign: "center" }]}>{ev.evaluatedAt ? `Última evaluación: ${dateTime(ev.evaluatedAt)}` : "Evaluación calculada en tiempo real"}</Text>
        </View>
        {metric("Cuota mensual máxima orientativa", money(ev.monthlyPaymentCapacity), `Tope prudencial (${ev.maxDebtToIncomePercent}% DTI máx.)`)}
        {metric("Monto máximo financiable", money(ev.recommendedMaxPrincipal), `Capital neto a ${ev.recommendedTermMonths} meses`, "accent")}
        {metric("Precio máximo sugerido del celular", money(ev.recommendedMaxSalePrice), "Incluyendo inicial recomendada", "positive")}
        {metric(`Inicial recomendada (${ev.downPaymentPercent}%)`, money(ev.recommendedDownPayment), `Plazo sugerido: ${ev.recommendedTermMonths} meses`)}
        <View style={[s.box, { backgroundColor: c.surface }]}>
          <Text style={s.caps}>Historial interno en KrediMax y endeudamiento</Text>
          <Line label="Financiamientos activos" value={String(h.activeLoans)} />
          <Line label="Saldo pendiente" value={money(h.balance)} />
          <Line label="Cuotas pagadas" value={String(h.paid)} />
          <Line label="Cuotas atrasadas" value={String(h.overdue)} />
          <Line label="Días de atraso" value={`${h.daysPastDue} días`} />
          <Line label="Completados" value={String(h.completed)} />
          <Line label="Deudas ext. (Decl. / Verif.)" value={`${money(h.declaredDebts || "0")} / ${money(h.verifiedDebts || "0")}`} />
        </View>
        {ev.missingFields.length ? (
          <View style={[s.box, { borderColor: c.warningLine, backgroundColor: c.warningSoft }]}>
            <View style={s.driver}><View style={{ marginTop: 3 }}><Info size={15} color={c.warning} /></View><Text style={[s.text, { flex: 1, fontWeight: "700", color: c.warning }]}>{ev.status === "incomplete" ? "Evaluación incompleta: faltan estos datos para calcular la puntuación y capacidad:" : "Información recomendada para fortalecer la certeza de esta evaluación:"}</Text></View>
            {ev.missingFields.map((item) => <Text key={item} style={[s.text, { color: c.warning }]}>• {item}</Text>)}
          </View>
        ) : null}
        <View style={[s.box, { backgroundColor: c.surface, gap: 14 }]}>
          <SectionTitle icon={TrendingUp}>Desglose de factores del score</SectionTitle>
          {ev.factors.map((factor) => (
            <View key={factor.key} style={{ gap: 6 }}>
              <Line strong label={factor.label} value={`${factor.score} / ${factor.maxScore} pts`} />
              <Progress percent={factor.maxScore > 0 ? (factor.score / factor.maxScore) * 100 : 0} color={factorColor[factor.status]} label={factor.label} />
              <Text style={s.tiny}>{factor.summary}</Text>
            </View>
          ))}
        </View>
        {ev.positiveDrivers.length || ev.negativeDrivers.length ? (
          <View style={[s.box, { backgroundColor: c.surface, gap: 0 }]}>
            <SectionTitle icon={ShieldCheck}>Explicación de la evaluación</SectionTitle>
            {drivers("Factores que impulsan la puntuación", ev.positiveDrivers, CheckCircle2, c.positive)}
            {drivers("Factores que limitan o reducen la puntuación", ev.negativeDrivers, ShieldAlert, c.danger)}
          </View>
        ) : null}
        <Text style={s.tiny}>Este score es exclusivamente interno de KrediMax y no sustituye reportes de sociedades de información crediticia (Ley 172-13). El monto recomendado es orientativo y no constituye una aprobación automática.</Text>
      </View>
    </Panel>
  );
}

function CollectionsPanels({ data }: { data: CustomerFile }) {
  const s = useStyles();
  const col = data.collections;
  if (!col) return null;
  const web = (hash: string, label: string) => <View style={{ marginTop: 14 }}><Button small kind="outline" iconRight={ArrowUpRight} label={label} onPress={() => openWeb(`/clientes/${data.id}#${hash}`)} /></View>;
  return <>
    <Panel>
      <SectionTitle icon={HandCoins}>Promesas de pago</SectionTitle>
      <Text style={[s.small, { marginTop: 6 }]}>Saldo pendiente con mora: {money(col.balance)}</Text>
      {col.promises.length ? col.promises.map((row) => (
        <View key={row.id} style={s.entry}>
          <Text style={s.strong}>{money(row.amount)} para el {slashDate(row.date)}</Text>
          <View style={{ flexDirection: "row" }}><StatusBadge status={promiseTone[row.status] ?? "draft"} label={row.statusLabel} /></View>
          <Text style={s.small}>Registrada por {row.by} el {dayOf(row.createdAt)} · Pagado a tiempo: {money(row.paidAmount)}</Text>
          {row.note ? <Text style={s.text}>{row.note}</Text> : null}
        </View>
      )) : <Text style={[s.small, { marginTop: 12 }]}>Sin promesas registradas.</Text>}
      {Number(col.balance) > 0 ? web("promesas", "Registrar promesa en la web") : null}
    </Panel>
    <Panel>
      <SectionTitle icon={ClipboardList}>Gestiones de cobro</SectionTitle>
      {col.activities.length ? col.activities.map((row) => (
        <View key={row.id} style={s.entry}>
          <Text style={s.strong}>{row.kind}: {row.note}</Text>
          <Text style={s.small}>{row.by} · {dayOf(row.createdAt)}</Text>
          {row.followUpDate ? <Text style={s.text}>Seguimiento {slashDate(row.followUpDate)} · {row.closed ? "atendido" : "pendiente"}</Text> : null}
        </View>
      )) : <Text style={[s.small, { marginTop: 12 }]}>Sin gestiones registradas.</Text>}
      {web("gestiones", "Registrar gestión en la web")}
    </Panel>
  </>;
}

const useStyles = themed((c) => ({
  content: { padding: 16, paddingTop: 20, gap: 20 },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  link: { fontSize: 13, fontWeight: "600", color: c.accent },
  small: { fontSize: 13, lineHeight: 19, color: c.muted },
  tiny: { fontSize: 11, lineHeight: 17, color: c.muted },
  text: { fontSize: 13, lineHeight: 20, color: c.secondary },
  strong: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: c.ink },
  value: { marginTop: 3, fontSize: 14, lineHeight: 21, color: c.secondary },
  cover: { height: 80, backgroundColor: c.accentSoft, borderBottomWidth: 1, borderBottomColor: c.line },
  photo: { alignSelf: "flex-start", marginTop: -36, borderRadius: 40, borderWidth: 4, borderColor: c.surface, backgroundColor: c.surface },
  name: { marginTop: 12, fontSize: 20, lineHeight: 28, fontWeight: "700", letterSpacing: -0.4, color: c.ink },
  fields: { marginTop: 18, paddingTop: 18, borderTopWidth: 1, borderTopColor: c.line, gap: 18 },
  field: { flexDirection: "row", gap: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 14, marginVertical: 18 },
  cell: { width: "50%", paddingRight: 10 },
  big: { marginTop: 2, fontSize: 18, lineHeight: 26, fontWeight: "800", letterSpacing: -0.4, color: c.ink },
  box: { borderWidth: 1, borderColor: c.line, borderRadius: 12, backgroundColor: c.subtle, padding: 14, gap: 8 },
  caps: { fontSize: 11, lineHeight: 17, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", color: c.muted },
  creditTop: { backgroundColor: "#09203D", padding: 20 },
  creditLabel: { fontSize: 11, fontWeight: "600", letterSpacing: 1.4, textTransform: "uppercase", color: "#BEDBFF" },
  creditTitle: { marginTop: 4, fontSize: 18, lineHeight: 25, fontWeight: "700", color: "#FFFFFF" },
  creditText: { marginTop: 8, fontSize: 13, color: "#DBEAFE" },
  gauge: { borderWidth: 1, borderColor: c.line, borderRadius: 16, backgroundColor: c.subtle, padding: 18, gap: 10 },
  ring: { alignSelf: "center", width: 128, height: 128 },
  ringText: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" },
  score: { fontSize: 30, lineHeight: 36, fontWeight: "800", letterSpacing: -1, color: c.ink },
  driver: { flexDirection: "row", gap: 8 },
  entry: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: c.line, gap: 6 },
}));
