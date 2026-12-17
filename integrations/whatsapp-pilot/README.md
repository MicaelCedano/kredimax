# KrediMax · Piloto de WhatsApp (sin Manychat)

Este Worker aislado responde a «¿Cuánto debo?», «Mi saldo» y «Próxima cuota» con un solo botón «Ver mi saldo». El botón abre una pantalla **ficticia**. El piloto no consulta Supabase, no recibe credenciales de clientes, no envía cobranza y no usa IA. No añade rutas al panel administrativo de KrediMax ni modifica su despliegue.

## Validar localmente

Desde este directorio, con Node.js 24:

```sh
node --test worker.test.mjs
```

Las pruebas simulan la firma y el envío a Meta, la repetición de eventos, el tope y el enlace a la pantalla ficticia. No envían mensajes. Se puede usar Wrangler para previsualizar el Worker y su Durable Object en un ambiente de prueba separado.

## Prueba de punta a punta (pendiente de acceso a Meta y Cloudflare)

1. En [Meta for Developers](https://developers.facebook.com/apps/), usa una app de prueba de KrediMax con el producto WhatsApp y el **número de prueba que asigna Meta** en Configuración de la API. Agrega y verifica solo un destinatario interno autorizado. No registres el número comercial ni uses sus credenciales en este piloto.
2. En Cloudflare, crea un despliegue aislado para este Worker con `wrangler.jsonc`. El piloto viene desactivado. Configura como secretos `META_APP_SECRET`, `META_VERIFY_TOKEN` (aleatorio y propio del webhook), `META_ACCESS_TOKEN` (de la prueba) y `META_TEST_RECIPIENTS` (números de prueba, dígitos internacionales sin +, separados por comas). No cargues secretos al repo ni los compartas en un chat. Añade como variables `META_TEST_PHONE_NUMBER_ID`, `META_GRAPH_VERSION` (la indicada por Meta) y `PILOT_PUBLIC_ORIGIN` (origen HTTPS de este Worker sin ruta).
3. En WhatsApp → Configuración del webhook agrega la URL `<origen>/whatsapp`, con el mismo token de verificación, y suscribe el campo `messages`. Confirma que no estás cambiando el webhook de FLYCDI ni el de otro número activo.
4. Tras verificar que la cuenta, el número y el destinatario son de prueba, activa `PILOT_ENABLED=true` en ese despliegue. Desde el destinatario de prueba envía «¿Cuánto debo?». Debe llegar un único botón; al tocarlo debe decir explícitamente «Datos ficticios». Prueba también «Hola» (sin envío; queda para un humano), un mensaje repetido y un webhook de otro número.
5. Antes de usar un número real: confirmar coexistencia, contar consumo real en WhatsApp Manager y reemplazar la pantalla demo **solo** por un portal autenticado para clientes que verifique acceso a cada cuenta. No enlazar el panel administrativo. Probar que un cliente no puede consultar el saldo de otro. No usar para cobranza.

El tope local reserva hasta 900 intentos mensuales UTC antes de pedir un envío, incluida cualquier respuesta cuyo envío no pueda confirmarse. Solo mide este Worker, no otros flujos con el mismo número. La deduplicación cubre los reintentos durante la ventana aceptada de 24 horas; el Durable Object conserva temporalmente hashes, no números ni textos.
