"""Variante para el simulador: servidor simulado, avisos a los 30 y 60 segundos, y un informe de lo que quedó puesto."""
def cambiar(p, a, b):
    s = open(p).read(); assert s.count(a) == 1, (p, a); open(p, "w").write(s.replace(a, b))
cambiar("api.ts", "https://app.kredimax.com.do", "http://localhost:8787")
cambiar("recordatorios.ts", "date: a.at,", 'date: Date.now() + (a.id.endsWith("hoy") ? 120000 : 90000),')
cambiar("recordatorios.ts", "const lista = Platform.OS", "const informe: unknown[] = [];\n  const lista = Platform.OS")
cambiar("recordatorios.ts", "    for (const key of a.keys)", "    informe.push({ id: a.id, body: a.body, at: new Date(a.at ?? 0).toISOString() });\n    for (const key of a.keys)")
cambiar("recordatorios.ts", "async function registrar()", '''async function informar(informe: unknown[]) {
  const puestos = await Notifications.getAllScheduledNotificationsAsync();
  const vistos = await Notifications.getPresentedNotificationsAsync();
  await fetch("http://localhost:8787/informe", { method: "POST", body: JSON.stringify({ informe, puestos: puestos.length, vistos: vistos.length }) });
}
async function registrar()''')
cambiar("recordatorios.ts", "    ENVIADOS,\n    JSON.stringify(enviados),\n    LEGIBLE_BLOQUEADO,\n  );", "    ENVIADOS,\n    JSON.stringify(enviados),\n    LEGIBLE_BLOQUEADO,\n  );\n  await informar(informe);")
cambiar("recordatorios.ts", "      await quitar();\n    });\n  },", "      await quitar();\n      await informar([]);\n    });\n  },")
