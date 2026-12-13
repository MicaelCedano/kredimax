# Kredimax Solicitudes (app Android)

App pequeña para el administrador: recibe un aviso cuando llega una solicitud de financiamiento nueva,
muestra la lista de pendientes con su evaluación y permite **aprobar, rechazar o pedir documentos**.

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
y el total invertido (mismos datos que el inicio web, `/api/movil/ganancias`, requiere el permiso `reports.read`). Se actualiza cada ~30 min; al tocarlo abre la app.
