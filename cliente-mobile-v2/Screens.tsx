import { useState } from "react";
import { Linking, View, Pressable, Text } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Award from "lucide-react-native/icons/award";
import Bell from "lucide-react-native/icons/bell";
import CalendarDays from "lucide-react-native/icons/calendar-days";

import Smartphone from "lucide-react-native/icons/smartphone";
import CheckCircle2 from "lucide-react-native/icons/check-circle-2";
import MessageCircle from "lucide-react-native/icons/message-circle";
import Download from "lucide-react-native/icons/download";
import Share2 from "lucide-react-native/icons/share-2";
import ReceiptText from "lucide-react-native/icons/receipt-text";
import LockKeyhole from "lucide-react-native/icons/lock-keyhole";
import LogOut from "lucide-react-native/icons/log-out";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import {
  type Equipo,
  type Resumen,
  type Cuota,
  type Pago,
  pendientes,
  dinero,
  plazo,
  fecha,
  dias,
  mensaje,
  textoSobre,
} from "./model";
import { type Recordatorios } from "./recordatorios";
import { useTheme, Card, T, Button, row, between } from "./ui";
export function Nivel({ r }: { r: Resumen }) {
  const l = r.profile?.level;
  const t = useTheme();
  if (!l) return null;
  const fondo = l.color ?? t.tint;
  const texto = l.color ? textoSobre(l.color) : t.blue;
  return (
    <View
      accessibilityLabel={"Nivel " + l.name}
      style={{
        ...row,
        gap: 5,
        backgroundColor: fondo,
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 20,
      }}
    >
      <Award size={18} color={texto} />
      <T bold size={13} color={texto}>
        {l.name}
      </T>
    </View>
  );
}
function MiNivel({ r }: { r: Resumen }) {
  const l = r.profile?.level;
  const t = useTheme();
  if (!l) return null;
  const celdas: [string, string][] = [];
  if (l.creditLimit != null)
    celdas.push(["Línea de crédito", dinero(l.creditLimit)]);
  celdas.push(["Crédito disponible", dinero(l.availableCredit)]);
  if (l.minDownPaymentPercent != null)
    celdas.push(["Inicial mínimo", l.minDownPaymentPercent + "%"]);
  const n = l.next;
  return (
    <Card>
      <View style={between}>
        <T bold size={17}>
          Mi nivel
        </T>
        <Nivel r={r} />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 12 }}>
        {celdas.map(([k, v]) => (
          <View key={k} style={{ width: "50%", gap: 2 }}>
            <T size={12} color={t.sub}>
              {k}
            </T>
            <T
              bold
              size={16}
              color={k === "Crédito disponible" ? t.green : undefined}
            >
              {v}
            </T>
          </View>
        ))}
      </View>
      {l.allowedTerms && l.allowedTerms.length > 0 ? (
        <T size={12} color={t.sub}>
          Plazos disponibles: {l.allowedTerms.join(", ")} meses
        </T>
      ) : null}
      {l.perks && l.perks.length > 0 ? (
        <View style={{ gap: 6 }}>
          <T bold size={12} color={t.sub}>
            Beneficios
          </T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {l.perks.map((perk) => (
              <View
                key={perk}
                style={{
                  backgroundColor: t.tint,
                  borderRadius: 14,
                  paddingHorizontal: 11,
                  paddingVertical: 5,
                }}
              >
                <T size={12} color={t.blue}>
                  {perk}
                </T>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      <View
        style={{
          gap: 6,
          paddingTop: 12,
          borderTopWidth: 1,
          borderColor: t.line,
        }}
      >
        <T bold>{n ? "Camino a " + n.name : "Estás en el nivel más alto"}</T>
        {n ? (
          <>
            <View
              style={{
                height: 8,
                borderRadius: 4,
                backgroundColor: t.line,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  height: 8,
                  borderRadius: 4,
                  width:
                    Math.max(0, Math.min(100, Math.round(n.progressPercent))) +
                    "%",
                  backgroundColor: n.color,
                }}
              />
            </View>
            <T size={12} color={t.sub}>
              {Math.round(n.progressPercent)}% · {n.name}: línea de{" "}
              {dinero(n.creditLimit)} e inicial de {n.minDownPaymentPercent}%
            </T>
            {n.pending.map((item) => (
              <T key={item} size={12} color={t.sub}>
                • {item}
              </T>
            ))}
          </>
        ) : null}
      </View>
    </Card>
  );
}
function EquipoInfo({ e }: { e: Equipo }) {
  const t = useTheme();
  return (
    <View style={row}>
      <View style={{ padding: 11, borderRadius: 15, backgroundColor: t.tint }}>
        <Smartphone color={t.blue} size={24} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <T size={16} bold>
          {e.device}
        </T>
        <T size={13} color={t.sub}>
          {e.contractNumber
            ? "Contrato " + e.contractNumber
            : "Sin número de contrato"}
        </T>
      </View>
    </View>
  );
}
type Avisos = {
  avisos: Recordatorios;
  cambiarAvisos: (activar: boolean) => Promise<void>;
};
function AvisosCuota({
  avisos,
  cambiarAvisos,
  inicio = false,
}: Avisos & { inicio?: boolean }) {
  const t = useTheme();
  const [busy, wait] = useState(false);
  function cambiar(activar: boolean) {
    wait(true);
    void cambiarAvisos(activar).finally(() => wait(false));
  }
  if (avisos === "no-disponible") return null;
  return (
    <Card>
      <View style={row}>
        <Bell color={t.blue} size={22} />
        <T bold size={16} style={{ flex: 1 }}>
          {inicio ? "¿Te recordamos tus cuotas?" : "Recordatorios de cuota"}
        </T>
      </View>
      <T color={t.sub} style={{ lineHeight: 21 }}>
        {avisos === "activos"
          ? "Están activos. Te avisamos unos días antes de cada cuota y el día que vence."
          : avisos === "bloqueados"
            ? "El teléfono tiene apagadas las notificaciones de KrediMax. Actívalas en los ajustes para recibirlos."
            : "Te avisamos en este teléfono unos días antes de cada cuota y el día que vence. El aviso no muestra montos."}
      </T>
      {avisos === "activos" ? (
        <Button
          label="Apagar recordatorios"
          tone="soft"
          busy={busy}
          onPress={() => cambiar(false)}
        />
      ) : avisos === "bloqueados" ? (
        <Button
          label="Abrir ajustes"
          tone="soft"
          onPress={() => void Linking.openSettings()}
        />
      ) : (
        <Button
          label="Activar recordatorios"
          busy={busy}
          onPress={() => cambiar(true)}
        />
      )}
      {inicio && (
        <Button
          label="Ahora no"
          tone="plain"
          disabled={busy}
          onPress={() => cambiar(false)}
        />
      )}
    </Card>
  );
}
type Props = { r: Resumen; hoy: string; pay: (id: string) => void };
export function Inicio({
  r,
  hoy,
  pay,
  all,
  quote,
  abono,
  avisos,
  cambiarAvisos,
}: { all: () => void; quote: Quote; abono: Abono } & Props & Avisos) {
  const t = useTheme();
  return (
    <>
      <View style={between}>
        <T size={27} bold style={{ flexShrink: 1 }}>
          Hola, {r.name.trim().split(/\s/)[0]}
        </T>
        <Nivel r={r} />
      </View>
      {avisos === "preguntar" && pendientes(r.loans).length > 0 ? (
        <AvisosCuota avisos={avisos} cambiarAvisos={cambiarAvisos} inicio />
      ) : null}
      <Calendario
        equipos={r.loans}
        hoy={hoy}
        pay={pay}
        quote={quote}
        abono={abono}
        inicio
      />
      <View style={between}>
        <T size={19} bold>
          Mis equipos
        </T>
        <Pressable
          accessibilityRole="button"
          onPress={all}
          hitSlop={10}
          style={{ ...row, gap: 3 }}
        >
          <T color={t.blue} bold size={13}>
            Ver cuotas
          </T>
          <ChevronRight size={16} color={t.blue} />
        </Pressable>
      </View>
      {!r.loans.length && (
        <T color={t.sub}>Aún no tienes equipos registrados.</T>
      )}
      {r.loans.map((e) => {
        const pct = Math.min(
          100,
          Math.round((e.paidCount * 100) / Math.max(1, e.installmentCount)),
        );
        return (
          <Card key={e.id}>
            <EquipoInfo e={e} />
            <View style={{ gap: 8 }}>
              <View style={between}>
                <T size={13} color={t.sub}>
                  {e.paidCount} de {e.installmentCount} cuotas pagadas
                </T>
                <T bold color={t.blue}>
                  {pct}%
                </T>
              </View>
              <View
                style={{ backgroundColor: t.tint, height: 8, borderRadius: 8 }}
              >
                <View
                  style={{
                    backgroundColor: t.blue,
                    width: (pct + "%") as `${number}%`,
                    height: 8,
                    borderRadius: 8,
                  }}
                />
              </View>
            </View>
          </Card>
        );
      })}
    </>
  );
}
function Fila({
  c,
  hoy,
  detail = false,
}: {
  c: Cuota;
  hoy: string;
  detail?: boolean;
}) {
  const t = useTheme(),
    n = dias(c.dueDate, hoy),
    paid = c.remaining === 0;
  const color = paid ? t.green : n < 0 ? t.red : t.blue;
  return (
    <View
      style={{
        ...between,
        paddingVertical: 9,
        borderTopWidth: 1,
        borderColor: t.line,
      }}
    >
      <View style={{ gap: 5, flex: 1 }}>
        <T bold>Cuota {c.sequence}</T>
        <T color={t.sub} size={13}>
          {fecha(c.dueDate)}
        </T>
      </View>
      <View style={{ alignItems: "flex-end", gap: 4 }}>
        <T bold size={16} color={color}>
          {dinero(paid ? c.paid : c.remaining)}
        </T>
        <T size={12} bold color={color}>
          {paid
            ? c.paid < c.due
              ? "Saldada"
              : "Pagada"
            : n < 0
              ? plazo(n)
              : detail
                ? c.paid
                  ? "Pago parcial"
                  : "Por pagar"
                : plazo(n)}
        </T>
      </View>
    </View>
  );
}
export function Cuotas({
  r,
  hoy,
  pay,
  open,
}: Props & { open: (id: string) => void }) {
  return (
    <>
      {!r.loans.length && <T>No tienes cuotas registradas.</T>}
      {r.loans.map((e) => {
        const next = pendientes([e])[0];
        return (
          <Card key={e.id}>
            <EquipoInfo e={e} />
            {next ? (
              <>
                <Fila c={next.c} hoy={hoy} />
                <Button label="Pagar cuota" onPress={() => pay(e.id)} />
              </>
            ) : (
              <T>Sin cuotas pendientes</T>
            )}
            <Button
              label="Ver todas las cuotas"
              tone="soft"
              icon={CalendarDays}
              onPress={() => open(e.id)}
            />
          </Card>
        );
      })}
    </>
  );
}
export function Todas({
  e,
  hoy,
  pay,
  quote,
  abono,
}: {
  e: Equipo;
  hoy: string;
  pay: (id: string) => void;
  quote: Quote;
  abono: Abono;
}) {
  return (
    <>
      <EquipoInfo e={e} />
      <Calendario
        equipos={[e]}
        hoy={hoy}
        pay={pay}
        quote={quote}
        abono={abono}
      />
    </>
  );
}
/** Al tocar una cuota pendiente se le pregunta si quiere ir a pagarla por WhatsApp. */
export type Quote = (e: Equipo, c: Cuota) => void;
/** Abre el panel para pedir un abono a capital del equipo. */
export type Abono = (e: Equipo) => void;
function Calendario({
  equipos,
  hoy,
  pay,
  quote,
  abono,
  inicio = false,
}: {
  equipos: Equipo[];
  hoy: string;
  pay: (id: string) => void;
  quote: Quote;
  abono: Abono;
  inicio?: boolean;
}) {
  const t = useTheme();
  const [picked, select] = useState<string>();
  const ordered = equipos
    .flatMap((equipo) => equipo.installments.map((c) => ({ ...c, equipo })))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const next = ordered.find((c) => c.remaining > 0);
  if (!ordered.length)
    return (
      <Card>
        <T>Sin cuotas registradas.</T>
      </Card>
    );
  const focus = next ?? ordered[ordered.length - 1];
  const creditTotal = ordered.reduce((n, c) => n + c.due, 0),
    creditPaid = ordered.reduce((n, c) => n + Math.min(c.paid, c.due), 0);
  const pct =
    creditTotal > 0 ? Math.round((creditPaid * 100) / creditTotal) : 0;
  const selectedKey = picked ?? focus.equipo.id + "-" + focus.sequence;
  const selected = ordered.find(
    (c) => c.equipo.id + "-" + c.sequence === selectedKey,
  );
  const late = next && next.dueDate < hoy;
  return (
    <>
      {next ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ir a la próxima cuota"
          onPress={() => select(next.equipo.id + "-" + next.sequence)}
        >
          <LinearGradient
            colors={late ? ["#971D38", "#C52E47"] : ["#092976", "#155EE3"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ borderRadius: 20, padding: 17, gap: 5 }}
          >
            <View style={between}>
              <T bold color="white">
                Próxima cuota
              </T>
              <View
                style={{
                  backgroundColor: "#FFFFFF26",
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: 20,
                }}
              >
                <T bold size={12} color="white">
                  {plazo(dias(next.dueDate, hoy))}
                </T>
              </View>
            </View>
            <View style={{ ...between, flexWrap: "wrap" }}>
              <T size={24} bold color="white">
                {dinero(next.remaining)}
              </T>
              <T color="white">{fecha(next.dueDate)}</T>
            </View>
            {inicio && (
              <T color="#DFECFF" size={13}>
                {next.equipo.device}
              </T>
            )}
          </LinearGradient>
        </Pressable>
      ) : (
        <T bold color={t.green}>
          Todas las cuotas están saldadas
        </T>
      )}
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={"Crédito pagado " + pct + " por ciento"}
        accessibilityValue={{ min: 0, max: 100, now: pct }}
        style={{ gap: 7, paddingHorizontal: 4 }}
      >
        <View style={between}>
          <T bold size={13}>
            Crédito pagado
          </T>
          <T bold size={15} color={t.blue}>
            {pct}%
          </T>
        </View>
        <View
          style={{
            height: 12,
            borderRadius: 12,
            backgroundColor: t.line,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              height: 12,
              borderRadius: 12,
              width: (Math.max(pct, pct > 0 ? 3 : 0) + "%") as `${number}%`,
              backgroundColor: t.green,
            }}
          />
        </View>
      </View>
      {equipos.map((equipo) => (
        <Card key={equipo.id} style={{ padding: 14, gap: 12 }}>
          {equipos.length > 1 || inicio ? (
            <View style={{ gap: 2 }}>
              <T bold size={15}>
                {equipo.device}
              </T>
              <T color={t.sub} size={12}>
                {equipo.paidCount} de {equipo.installmentCount} cuotas pagadas
              </T>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 14 }}>
            {[...equipo.installments]
              .sort((x, y) => x.dueDate.localeCompare(y.dueDate))
              .map((c) => {
                const key = equipo.id + "-" + c.sequence;
                const done = c.remaining === 0,
                  overdue = !done && c.dueDate < hoy,
                  isNext =
                    !!next &&
                    next.equipo.id === equipo.id &&
                    next.sequence === c.sequence;
                const color = done
                  ? t.green
                  : overdue
                    ? t.red
                    : isNext
                      ? "#1358DF"
                      : t.sub;
                const amount = dinero(done ? c.paid : c.remaining)
                  .slice(4)
                  .replace(/\.00$/, "");
                const active = selectedKey === key;
                const toca = equipo.installments
                  .filter((x) => x.remaining > 0)
                  .sort((x, y) => x.dueDate.localeCompare(y.dueDate))[0];
                const bloqueada = !done && toca?.sequence !== c.sequence;
                return (
                  <Pressable
                    key={key}
                    disabled={bloqueada}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: active,
                      disabled: bloqueada,
                    }}
                    accessibilityLabel={
                      "Cuota " +
                      c.sequence +
                      ", " +
                      fecha(c.dueDate) +
                      ", " +
                      (done ? "pagada" : overdue ? "atrasada" : "por pagar") +
                      ", " +
                      dinero(done ? c.paid : c.remaining)
                    }
                    onPress={() => {
                      select(key);
                      if (!done && !bloqueada) quote(equipo, c);
                    }}
                    style={{
                      width: "25%",
                      paddingHorizontal: 5,
                      gap: 5,
                      opacity: bloqueada ? 0.55 : 1,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={{
                        fontFamily: "Extra",
                        fontSize: 13,
                        color: done ? t.sub : t.ink,
                        textAlign: "center",
                      }}
                    >
                      {amount}
                    </Text>
                    <View
                      style={{
                        aspectRatio: 1,
                        borderRadius: 10,
                        borderWidth: isNext || active ? 3 : 2,
                        borderColor: active && !isNext ? t.ink : color,
                        backgroundColor: isNext
                          ? t.tint
                          : overdue
                            ? t.rose
                            : done
                              ? t.mint
                              : t.card,
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                      }}
                    >
                      {done
                        ? [45, -45].map((deg) => (
                            <View
                              key={deg}
                              style={{
                                position: "absolute",
                                left: "-21%",
                                width: "142%",
                                top: "50%",
                                height: 3,
                                marginTop: -1.5,
                                backgroundColor: t.green,
                                transform: [{ rotate: deg + "deg" }],
                              }}
                            />
                          ))
                        : null}
                      <T bold size={22} color={color}>
                        {Number(c.dueDate.slice(8, 10))}
                      </T>
                      <T bold size={13} color={color}>
                        {fecha(c.dueDate).split(" ")[1]}
                      </T>
                    </View>
                  </Pressable>
                );
              })}
          </View>
        </Card>
      ))}
      <View
        style={{
          ...between,
          justifyContent: "center",
          flexWrap: "wrap",
          gap: 9,
        }}
      >
        {[
          ["Próxima", "#1358DF"],
          ["Por pagar", t.sub],
          ["Pagada (con X)", t.green],
          ["Atrasada", t.red],
        ].map(([label, color]) => (
          <View style={{ ...row, gap: 4 }} key={label}>
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 3,
                borderWidth: 2,
                borderColor: color,
              }}
            />
            <T size={11} color={t.sub}>
              {label}
            </T>
          </View>
        ))}
      </View>
      {selected ? (
        <Card style={{ padding: 12, gap: 8 }}>
          <T bold size={13}>
            {selected.equipo.device}
            {selected.equipo.contractNumber
              ? " · " + selected.equipo.contractNumber
              : ""}
          </T>
          <Fila c={selected} hoy={hoy} detail />
          {next &&
          selected.equipo.id === next.equipo.id &&
          selected.sequence === next.sequence ? (
            <Button
              label="Pagar próxima cuota"
              onPress={() => pay(next.equipo.id)}
            />
          ) : null}
          {next &&
          selected.equipo.id === next.equipo.id &&
          selected.sequence === next.sequence ? (
            <Button
              label="Abonar a capital"
              tone="soft"
              onPress={() => abono(next.equipo)}
            />
          ) : null}
        </Card>
      ) : null}
    </>
  );
}
export function Pagar({
  r,
  hoy,
  id,
  select,
  send,
  abono,
}: Omit<Props, "pay"> & {
  id?: string;
  select: (id: string) => void;
  send: (text: string) => void;
  abono: Abono;
}) {
  const t = useTheme();
  const options = r.loans
    .flatMap((e) => pendientes([e]).slice(0, 1))
    .sort((a, b) => a.c.dueDate.localeCompare(b.c.dueDate));
  const choice = options.find((o) => o.e.id === id) ?? options[0];
  if (!choice)
    return (
      <T>
        No tienes cuotas pendientes.
        {r.lateFees > 0
          ? " Consulta tu mora con KrediMax al " + r.pay.display + "."
          : ""}
      </T>
    );
  const text = mensaje(r, choice.e, choice.c);
  return (
    <>
      <T color={t.sub}>Selecciona el equipo que quieres pagar.</T>
      {options.map(({ e, c }) => (
        <Pressable
          key={e.id}
          accessibilityRole="radio"
          accessibilityState={{ checked: e === choice.e }}
          onPress={() => select(e.id)}
        >
          <Card
            style={{
              borderColor: e === choice.e ? t.blue : t.line,
              borderWidth: 2,
              gap: 10,
            }}
          >
            <View style={between}>
              <View style={{ flex: 1 }}>
                <EquipoInfo e={e} />
              </View>
              {e === choice.e && <CheckCircle2 color={t.blue} />}
            </View>
            <Fila c={c} hoy={hoy} />
          </Card>
        </Pressable>
      ))}
      <Card>
        <T bold size={16}>
          Mensaje para WhatsApp
        </T>
        {r.profile?.cedula ? (
          <>
            <T color={t.sub} style={{ lineHeight: 22 }}>
              {text}
            </T>
            <Button
              label="Abrir WhatsApp"
              icon={MessageCircle}
              onPress={() => send(text)}
            />
            <T size={12} color={t.sub} style={{ textAlign: "center" }}>
              Revisa y envía el mensaje al {r.pay.display}
            </T>
          </>
        ) : (
          <T color={t.red}>
            No pudimos obtener tu cédula. Desliza hacia abajo para actualizar.
          </T>
        )}
      </Card>
      {r.profile?.cedula ? (
        <Card style={{ gap: 10 }}>
          <T bold size={16}>
            Abonar a capital
          </T>
          <T color={t.sub} style={{ lineHeight: 22 }}>
            Puedes adelantar dinero a tu deuda y bajar el interés que te queda
            por pagar. El abono se aplica solo los días 15 y 30, y tus cuotas
            restantes se recalculan.
          </T>
          <Button
            label="Quiero abonar a capital"
            icon={MessageCircle}
            tone="soft"
            onPress={() => abono(choice.e)}
          />
        </Card>
      ) : null}
    </>
  );
}
const methods: Record<string, string> = {
  cash: "Efectivo",
  bank_transfer: "Transferencia bancaria",
  card: "Tarjeta",
  other: "Otro",
  unspecified: "Sin especificar",
};
export function Historial({
  r,
  download,
  active,
}: {
  r: Resumen;
  download: (p: Pago, share: boolean) => void;
  active: string;
}) {
  const t = useTheme();
  const [limit, more] = useState(8);
  return (
    <>
      {!r.payments.length && <T>Aún no hay pagos registrados.</T>}
      {r.payments.slice(0, limit).map((p) => (
        <Card key={p.id}>
          <View style={row}>
            <View
              style={{ backgroundColor: t.mint, borderRadius: 14, padding: 10 }}
            >
              <ReceiptText color={t.green} />
            </View>
            <View style={{ flex: 1 }}>
              <T bold size={19}>
                {dinero(p.amount)}
              </T>
              <T size={13} color={t.sub}>
                {fecha(p.receivedAt)} · {methods[p.method] ?? "Pago"}
              </T>
            </View>
          </View>
          <T color={t.sub} size={13}>
            Recibo {p.receipt || "digital"}
          </T>
          <View style={row}>
            {[false, true].map((s) => (
              <View style={{ flex: 1 }} key={String(s)}>
                <Button
                  label={s ? "Compartir" : "Descargar PDF"}
                  tone="soft"
                  busy={active === p.id + s}
                  disabled={!!active}
                  icon={s ? Share2 : Download}
                  onPress={() => download(p, s)}
                />
              </View>
            ))}
          </View>
        </Card>
      ))}
      {limit < r.payments.length && (
        <Button
          label="Ver más pagos"
          tone="soft"
          onPress={() => more(limit + 8)}
        />
      )}
    </>
  );
}
export function Perfil({
  r,
  change,
  logout,
  avisos,
  cambiarAvisos,
}: {
  r: Resumen;
  change: () => void;
  logout: () => void;
} & Avisos) {
  const t = useTheme(),
    p = r.profile;
  return (
    <>
      <Card>
        <View style={{ alignItems: "center", gap: 8 }}>
          <View
            style={{ backgroundColor: t.tint, borderRadius: 40, padding: 18 }}
          >
            <T size={22} bold color={t.blue}>
              {r.name
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0])
                .join("")}
            </T>
          </View>
          <T bold size={20}>
            {r.name}
          </T>
          <Nivel r={r} />
        </View>
        {p ? (
          [
            ["Cédula", p.cedula],
            ["Teléfono", p.phone],
            ["Dirección", p.address],
            ["Cliente desde", fecha(p.since)],
            ["Asesor", p.seller],
          ].map(([k, v]) =>
            v ? (
              <View
                key={k}
                style={{
                  ...between,
                  paddingTop: 12,
                  borderTopWidth: 1,
                  borderColor: t.line,
                }}
              >
                <T color={t.sub}>{k}</T>
                <T bold style={{ textAlign: "right", flex: 1 }}>
                  {v}
                </T>
              </View>
            ) : null,
          )
        ) : (
          <T>Desliza para volver a cargar tus datos.</T>
        )}
      </Card>
      <MiNivel r={r} />
      <AvisosCuota avisos={avisos} cambiarAvisos={cambiarAvisos} />
      <Button
        tone="soft"
        icon={LockKeyhole}
        label="Cambiar clave"
        onPress={change}
      />
      <Button
        tone="danger"
        icon={LogOut}
        label="Cerrar sesión"
        onPress={logout}
      />
    </>
  );
}
