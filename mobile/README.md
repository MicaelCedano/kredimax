# Kredimax ADM (app Android de administración)

El aspecto y los textos son los mismos de la web en el teléfono: colores y modo oscuro en `src/theme.tsx`
(copiados de `src/app/globals.css`), piezas en `src/ui.tsx`, barra y menú en `src/Shell.tsx`. Si cambia el diseño de la web, se cambia aquí también.
Dentro de la app: Inicio, Solicitudes, Clientes, Cobros, Cotizador, Financiamientos, Avisos WhatsApp, Recibos, Catálogo, Reportes y Mi perfil.
Cada una usa su ruta `/api/movil/*`, con los mismos permisos y la misma lógica que la web (los cálculos y escrituras están en módulos compartidos, no copiados).
Es solo consulta para el dinero: registrar, saldar o revertir pagos, promesas, gestiones y editar expedientes se hace en la web.
Cuadre de cajas, Dispositivos, MDM, Auditoría, Usuarios y Configuración se abren en el navegador desde «Más».
Los PDF (cotización, estado de cuenta, recibo) se generan en el teléfono y los CSV se descargan; ambos se envían con el menú de compartir (`src/share.ts`).

Además recibe un aviso cuando llega una solicitud de financiamiento nueva,
muestra las solicitudes pendientes y evaluadas y permite **aprobar, rechazar o pedir documentos**.

- Las pantallas van dentro del APK; solo viajan los datos (por eso responde rápido).
- Habla únicamente con el servidor Kredimax (`/api/movil/*`), con el mismo usuario, permisos
  (`financing.approve`) y auditoría que la web. Las reglas de aprobación son las mismas
  (`src/modules/financing/review.ts` + función SQL `review_credit_application`).
- La dirección del servidor se cambia en la pantalla de acceso (sirve para pasar al VPS local con Cloudflare Tunnel sin recompilar).

También compila para iPhone, sin widget y con avisos menos puntuales: ver [docs/iphone.md](../docs/iphone.md).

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

## Pantallas anchas

`src/layout.tsx` decide la distribución según el ancho disponible, y `App.tsx` la aplica al abrir o cerrar un plegable sin perder la ficha ni la búsqueda:

- Menos de 600 dp: teléfono, con la barra flotante abajo.
- Desde 600 dp: menú al costado (`SideRail`) y bloques lado a lado (`Columns`).
- Desde 720 dp: además, la ficha al lado de su lista (`Split`) y las filas en dos columnas (`RowGrid`).
