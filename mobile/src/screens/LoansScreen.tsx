import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { fetchLoans, type LoanSummary } from "../api";
import { count, loanStatusLabels, money } from "../format";
import { ArrowRight } from "../icons";
import { Page, useStyles } from "../page";
import { useNav } from "../nav";
import { useTheme } from "../theme";
import { useRemote } from "../useRemote";
import { CustomerLabel, EmptyState, Pager, Panel, PanelHeading, StatusBadge } from "../ui";

/** Cartera de préstamos, como /financiamientos en la web. */
export function LoansScreen({ selectedId }: { selectedId?: string | null }) {
  const [page, setPage] = useState(1);
  const fetcher = useCallback(() => fetchLoans(page), [page]);
  const { data, error, busy, reload } = useRemote(fetcher, "No se pudo cargar la cartera de financiamientos.");
  const today = data?.items.filter((item) => item.today) ?? [];
  const earlier = data?.items.filter((item) => !item.today) ?? [];
  const rows = (items: LoanSummary[]) => items.map((item, index) => <LoanRow key={item.id} item={item} first={index === 0} selected={item.id === selectedId} />);
  return (
    <Page title="Financiamientos" description="Préstamos activos y estado de sus cuotas." error={error} busy={busy} loaded={Boolean(data)} onReload={reload}>
      {data ? <>
        {today.length ? <Panel flush><PanelHeading title={`Hoy · ${today.length} ${today.length === 1 ? "financiamiento" : "financiamientos"}`} description="Creados hoy, del más reciente al más antiguo." />{rows(today)}</Panel> : null}
        <Panel flush>
          <PanelHeading title={`Cartera · ${count(data.count)} ${data.count === 1 ? "financiamiento" : "financiamientos"}`} />
          {earlier.length ? rows(earlier) : today.length ? null : <EmptyState title="Todavía no hay financiamientos" description="Las solicitudes aprobadas aparecerán aquí." />}
          {data.count > 0 ? <Pager page={data.page} pages={data.pages} onPage={setPage} /> : null}
        </Panel>
      </> : null}
    </Page>
  );
}

function LoanRow({ item, first, selected }: { item: LoanSummary; first: boolean; selected: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const { open } = useNav();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Ver estado de cuenta de ${item.customerName}`} onPress={() => open({ kind: "loan", id: item.id })} style={({ pressed }) => [s.row, !first && s.divider, (pressed || selected) && { backgroundColor: selected ? c.accentSoft : c.subtle }]}>
      <CustomerLabel name={item.customerName} />
      <View style={s.between}><Text style={s.text}>{item.contract}</Text><StatusBadge status={item.status} label={loanStatusLabels[item.status] ?? item.status} /></View>
      <Text style={s.small}>{item.device}</Text>
      <View style={s.between}><Text style={s.amount}>{money(item.salePrice)}</Text><Text style={s.small}>Capital {money(item.principal)} · {item.installmentCount} cuotas</Text></View>
      <View style={s.linkRow}><Text style={s.link}>Ver estado de cuenta</Text><ArrowRight size={14} color={c.accent} /></View>
    </Pressable>
  );
}
