import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { customerPhotoSource, fetchReceipts, type ReceiptFilter } from "../api";
import { count, dateTime, money, todayLocal } from "../format";
import { ArrowRight, Search } from "../icons";
import { DateField, Metrics, Page, useStyles } from "../page";
import { useNav } from "../nav";
import { useTheme } from "../theme";
import { useRemote } from "../useRemote";
import { CustomerLabel, EmptyState, IconButton, Input, Pager, Panel, PanelHeading, Select, StatusBadge } from "../ui";

const statuses = [{ value: "", label: "Todos los estados" }, { value: "registered", label: "Registrados" }, { value: "reversed", label: "Revertidos" }];
const types = [{ value: "", label: "Todos los tipos" }, { value: "down_payment", label: "Inicial" }, { value: "installment", label: "Pago de cuotas" }];
const methods = [{ value: "", label: "Todos los métodos" }, { value: "cash", label: "Efectivo" }, { value: "bank_transfer", label: "Transferencia bancaria" }, { value: "card", label: "Tarjeta" }, { value: "other", label: "Otro" }, { value: "unspecified", label: "No especificado" }];

/** Vouchers con los filtros de /recibos en la web. Con `customerId`, solo los de ese cliente. */
export function ReceiptsScreen({ customerId, onBack, embedded, selectedId }: { customerId?: string; onBack?: () => void; embedded?: boolean; selectedId?: string | null }) {
  const s = useStyles();
  const { c } = useTheme();
  const { open } = useNav();
  const empty: ReceiptFilter = { q: "", status: "", type: "", method: "", from: "", to: "", customer: customerId ?? "", page: 1 };
  const [filter, setFilter] = useState(empty);
  const [text, setText] = useState("");
  const [more, setMore] = useState(false);
  const fetcher = useCallback(() => fetchReceipts(filter), [filter]);
  const { data, error, busy, reload } = useRemote(fetcher, "No se pudieron consultar los comprobantes.");
  useEffect(() => {
    const timer = setTimeout(() => setFilter((current) => current.q === text.trim() ? current : { ...current, q: text.trim(), page: 1 }), 450);
    return () => clearTimeout(timer);
  }, [text]);
  const change = (next: Partial<ReceiptFilter>) => setFilter({ ...filter, ...next, page: 1 });
  // Si las fechas quedan al revés, la otra se ajusta en vez de dar error.
  const changeFrom = (from: string) => change({ from, to: from && filter.to && filter.to < from ? from : filter.to });
  const changeTo = (to: string) => change({ to, from: to && filter.from > to ? to : filter.from });
  const active = [filter.status, filter.type, filter.method, filter.from, filter.to].filter(Boolean).length;
  const today = todayLocal();
  return (
    <Page title={customerId ? "Vouchers del cliente" : "Vouchers de clientes"} description="Todos los comprobantes de pagos registrados. Abre uno para revisarlo o compartirlo." onBack={onBack} embedded={embedded} error={error} busy={busy} loaded={Boolean(data)} onReload={reload}>
      <Panel style={s.filters}>
        <Input label="Buscar voucher" value={text} onChangeText={setText} placeholder="Cliente, cédula, folio o referencia" autoCorrect={false} maxLength={100} returnKeyType="search" right={<IconButton icon={Search} label="Buscar" onPress={() => change({ q: text.trim() })} />} />
        {more ? <>
          <Select label="Estado" value={filter.status} onChange={(status) => change({ status })} options={statuses} />
          <Select label="Tipo de pago" value={filter.type} onChange={(type) => change({ type })} options={types} />
          <Select label="Método de pago" value={filter.method} onChange={(method) => change({ method })} options={methods} />
          <View style={s.two}><DateField clearable label="Desde" value={filter.from} today={today} onChange={changeFrom} /><DateField clearable label="Hasta" value={filter.to} today={today} onChange={changeTo} /></View>
        </> : null}
        <View style={s.between}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(!more)} style={s.linkRow}><Text style={s.link}>{more ? "Ocultar filtros" : active ? `Filtros (${active})` : "Más filtros"}</Text></Pressable>
          {active || filter.q ? <Pressable accessibilityRole="button" onPress={() => { setText(""); setFilter(empty); }} style={s.linkRow}><Text style={s.link}>Limpiar</Text></Pressable> : null}
        </View>
      </Panel>
      {data ? <>
        <Metrics items={[["Vouchers encontrados", count(data.count)], ["Registrados", count(data.summary.registered)], ["Revertidos", count(data.summary.reversed)], ["Monto vigente", money(data.summary.registeredAmount)]]} />
        <Panel flush>
          <PanelHeading title={`Comprobantes · ${count(data.count)}`} description="Los revertidos conservan su comprobante y no se suman al monto vigente." />
          {data.items.length ? data.items.map((row, index) => (
            <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`Abrir voucher de ${row.customerName}`} onPress={() => open({ kind: "receipt", id: row.id })} style={({ pressed }) => [s.row, index > 0 && s.divider, (pressed || row.id === selectedId) && { backgroundColor: row.id === selectedId ? c.accentSoft : c.subtle }]}>
              <CustomerLabel name={row.customerName} photo={row.photoVersion ? customerPhotoSource(row.customerId, row.photoVersion) : undefined} />
              <View style={s.between}><Text style={s.amount}>{money(row.amount)}</Text><StatusBadge status={row.reversed ? "reversed" : "registered"} label={row.reversed ? "Revertido" : "Registrado"} /></View>
              <Text style={s.small}>{dateTime(row.receivedAt)}{"\n"}{row.number ?? `Folio ${row.id.slice(0, 8)}`} · {row.contract}{"\n"}{row.type} · {row.method}{"\n"}Referencia: {row.reference || "Sin referencia"}</Text>
              <View style={s.between}><Text style={s.small}>{row.hasEvidence ? "Con evidencia" : "Sin imagen adjunta"}</Text><View style={s.linkRow}><Text style={s.link}>Abrir voucher</Text><ArrowRight size={14} color={c.accent} /></View></View>
            </Pressable>
          )) : <EmptyState title="No hay comprobantes" description={active || filter.q ? "Prueba con otros filtros." : "Aparecerán aquí cuando se registre un pago."} />}
          {data.count > 0 ? <Pager page={data.page} pages={data.pages} onPage={(page) => setFilter({ ...filter, page })} /> : null}
        </Panel>
      </> : null}
    </Page>
  );
}
