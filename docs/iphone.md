# Apps de iPhone

Salen del mismo código que las de Android. Cambia esto:

| | KrediMax (clientes) | Kredimax ADM |
| --- | --- | --- |
| Identificador | `com.kredimax.cliente.v2` | `com.kredimax.solicitudes` |
| iPad | No | Sí |
| Actualizaciones | TestFlight avisa de la versión nueva | Igual: el aviso dentro de la app es solo de Android |
| Documentos y evidencias | – | Abren el menú de compartir de iPhone |
| Widget de ganancias | – | Solo en Android |
| Avisos de solicitudes nuevas | – | Locales. iOS decide cuándo revisar: pueden tardar horas y no llegan si se cerró la app. Con la app abierta se actualiza igual que en Android |
| Recordatorios de cuota | Locales, puestos con fecha para las próximas cuotas. Salen aunque la app esté cerrada, sin consultar antes el servidor ([detalle](../cliente-mobile-v2/README.md#recordatorios-de-cuota)) | – |

Los avisos al instante necesitan la clave de avisos (APNs) de la cuenta de Apple. Cuando exista, hay que quitar `enableRemoteNotifications: false` de `mobile/app.config.js` y enviar el aviso desde el servidor.

## Comprobar que compilan

El flujo **iPhone (compilar y abrir en el simulador)** corre en cada PR que toca las apps. No usa cuenta de Apple, y su resultado no se puede instalar en un iPhone. Con el repositorio privado solo corre a mano, porque los minutos de macOS se cobran.

## Repartir con TestFlight (pendiente)

1. Cuenta de Apple Developer **de organización** (99 USD al año). Pide el número D-U-N-S de la empresa, una web pública y un correo del dominio.
2. En App Store Connect, crear las dos apps con los identificadores de la tabla.
3. Crear una clave de App Store Connect y guardarla como secreto de GitHub. Nunca en el repositorio.
4. Agregar un flujo que firme y suba a TestFlight, con `APP_BUILD` mayor en cada subida.

El personal entra como probador interno (hasta 100, cada uno con usuario en App Store Connect). Los clientes serían probadores externos (hasta 10,000) y Apple revisa la app antes. Cada versión vence a los 90 días.

Apple no acepta apps de préstamos personales que pasen de 36% anual con cargos (regla 3.2.2(ix)). Puede rechazar la de clientes, tanto en la App Store como para probadores externos.
