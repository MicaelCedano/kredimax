# Kredimax ADM (app Android de administración)

El aspecto y los textos son los mismos de la web en el teléfono: colores y modo oscuro en `src/theme.tsx`
(copiados de `src/app/globals.css`), piezas en `src/ui.tsx`, barra y menú en `src/Shell.tsx`. Si cambia el diseño de la web, se cambia aquí también.
Clientes y Cobros están dentro de la app para consulta (`/api/movil/clientes`, `/api/movil/cobros`); registrar pagos, promesas o gestiones y editar expedientes se hace en la web.
Las demás secciones (Financiamientos, Recibos, etc.) se abren en el navegador desde «Más».

App pequeña para el administrador: recibe un aviso cuando llega una solicitud de financiamiento nueva,
muestra las solicitudes pendientes y evaluadas y permite **aprobar, rechazar o pedir documentos**.

- Las pantallas van dentro del APK; solo viajan los datos (por eso responde rápido).
- Habla únicamente con el servidor Kredimax (`/api/movil/*`), con el mismo usuario, permisos
  (`financing.approve`) y auditoría que la web. Las reglas de aprobación son las mismas
  (`src/modules/financing/review.ts` + función SQL `review_credit_application`).
- La dirección del servidor se cambia en la pantalla de acceso (sirve para pasar al VPS local con Cloudflare Tunnel sin recompilar).

## Avisos de solicitudes nuevas (sin Firebase)
La app revisa el servidor en segundo plano (Android la despierta cada ~15 minutos o más, según el ahorro de batería)
y muestra una notificación local si hay solicitudes nuevas; al tocarla abre esa solicitud. Con la app abierta se actualiza cada 45 segundos.
No hace falta ninguna cuenta externa. Importante: en el teléfono, desactiva la optimización de batería para la app
para que Android no la deje dormida. Si algún día se quiere aviso instantáneo, el servidor ya soporta Firebase
(`google-services.json` + variable `FIREBASE_SERVICE_ACCOUNT`), pero no es necesario.

## Generar el APK
GitHub > Actions > "Android APK (Solicitudes)" > Run workflow. Al terminar, descargar el artefacto `kredimax-solicitudes-apk`.

## Desarrollo
```
cd mobile && npm ci && npx expo start
```

## Widget de ganancias
Mantén presionada la pantalla de inicio > Widgets > "Kredimax Ganancias". Muestra la gráfica de los últimos 7 días, la ganancia de hoy
y el capital más el interés generado (mismos datos que el inicio web, `/api/movil/ganancias`, requiere el permiso `reports.read`). Se actualiza al abrir la app y cada ~30 min; sin internet conserva los últimos datos con su fecha; al tocarlo abre la app.
