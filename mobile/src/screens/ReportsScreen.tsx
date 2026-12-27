import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { fetchReport, reportCsvSource } from "../api";
import { count, money, todayLocal } from "../format";
import { DateField, Metrics, Page, ShareButton, useStyles } from "../page";
import { shareCsv } from "../share";
import { Columns, useLayout } from "../layout";
import { useRemote } from "../useRemote";
import { Line, Notice, Panel, SectionTitle } from "../ui";

/** Indicadores, conciliación y descargas del período, como /reportes en la web. */
export function ReportsScreen() {
  const s = useStyles();
  const { split } = useLayout();
  const today = todayLocal();
  const [range, setRange] = useState({ from: `${today.slice(0, 7)}-01`, to: today });
  const fetcher = useCallback(() => fetchReport(range.from, range.to), [range]);
  const { data, error, busy, reload } = useRemote(fetcher, "No se pudieron calcular los reportes.");
  const check = data?.reconciliation;
  // Mientras llega el período nuevo, las cifras del anterior no se muestran con las fechas nuevas.
  const current = data && data.from === range.from && data.to === range.to ? data : null;
  const csv = (name: string, format: "" | "payments" | "reconciliation") => () => shareCsv(() => reportCsvSource(range.from, range.to, format), `${name} ${range.from} ${range.to}`);
  return (
    <Page title="Reportes" description="Indicadores del período que elijas." error={error} busy={busy} loaded={Boolean(current)} onReload={reload}>
      <Panel style={s.filters}>
        <View style={s.two}>
          <DateField label="Desde" value={range.from} today={today} onChange={(from) => setRange({ from, to: range.to < from ? from : range.to })} />
          <DateField label="Hasta" value={range.to} today={today} onChange={(to) => setRange({ from: range.from > to ? to : range.from, to })} />
        </View>
        <Text style={s.small}>Los conteos de clientes, equipos y préstamos activos son los actuales. Los pagos revertidos no se suman.</Text>
      </Panel>
      {current ? <>
        <Metrics four={split} items={[
          ["Clientes", count(current.customers)], ["Dispositivos", count(current.devices)], ["Solicitudes en período", count(current.applications)], ["Financiamientos activos", count(current.activeLoans)],
          ["Saldo de cuotas del período", money(current.openReceivable)], ["Pagos netos en período", money(current.paymentsReceived)], ["Cuotas vencidas en período", count(current.overdueInstallments)], ["Saldo vencido en período", money(current.overdueBalance)],
        ]} />
        <Columns gap={20} weights={[3, 2]}>{check ? (
          <Panel style={{ gap: 12 }}>
            <SectionTitle>Conciliación interna del libro de cobros</SectionTitle>
            <Text style={s.small}>Compara pagos, distribuciones y asientos. No compara depósitos bancarios ni cierra caja.</Text>
            <Line label="Pagos verificados" value={count(check.payments)} /><Line label="Neto esperado" value={money(check.expected)} /><Line label="Neto en libro" value={money(check.actual)} /><Line strong label="Diferencia" value={money(check.difference)} />
            <Line label="Pagos con asiento distinto" value={count(check.receipts)} /><Line label="Distribuciones distintas" value={count(check.allocations)} /><Line label="Reversos distintos" value={count(check.reversals)} />
            {check.clean ? <Notice tone="positive" text="Sin diferencias internas en este período." /> : <Notice text="Hay diferencias internas. Revisa el detalle de cobros antes de tomar acciones; este reporte no corrige registros." />}
          </Panel>
        ) : <Notice text="No se pudo verificar la conciliación interna con tus permisos actuales." />}
        <Panel style={{ gap: 10 }}>
          <SectionTitle>Descargar en CSV (Excel)</SectionTitle>
          <ShareButton label="Resumen" run={csv("Reporte Kredimax", "")} />
          {check ? <><ShareButton label="Detalle de cobros" run={csv("Cobros Kredimax", "payments")} /><ShareButton label="Conciliación interna" run={csv("Conciliacion Kredimax", "reconciliation")} /></> : null}
        </Panel></Columns>
      </> : null}
    </Page>
  );
}
