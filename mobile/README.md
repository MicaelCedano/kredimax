# Kredimax Solicitudes (app Android)

App pequeña para el administrador: recibe un aviso cuando llega una solicitud de financiamiento nueva,
muestra la lista de pendientes con su evaluación y permite **aprobar, rechazar o pedir documentos**.

- Las pantallas van dentro del APK; solo viajan los datos (por eso responde rápido).
- Habla únicamente con el servidor Kredimax (`/api/movil/*`), con el mismo usuario, permisos
  (`financing.approve`) y auditoría que la web. Las reglas de aprobación son las mismas
  (`src/modules/financing/review.ts` + función SQL `review_credit_application`).
- La dirección del servidor se cambia en la pantalla de acceso (sirve para pasar al VPS local con Cloudflare Tunnel sin recompilar).

## Avisos push (Firebase, gratis)
1. Crear un proyecto en Firebase y agregar una app Android con el paquete `com.kredimax.solicitudes`.
2. Descargar `google-services.json` → secreto de GitHub `GOOGLE_SERVICES_JSON` (en base64: `base64 -w0 google-services.json`).
3. Ajustes del proyecto > Cuentas de servicio > Generar clave privada → variable `FIREBASE_SERVICE_ACCOUNT` del servidor Kredimax (el JSON tal cual o en base64).
4. Aplicar `drizzle/0103_mobile_push_tokens.sql` en la base.

## Generar el APK
GitHub > Actions > "Android APK (Solicitudes)" > Run workflow. Al terminar, descargar el artefacto `kredimax-solicitudes-apk`.

## Desarrollo
```
cd mobile && npm ci && npx expo start
```
