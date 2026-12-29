# Llaves de seguridad (YubiKey)

Una llave física FIDO2 confirma las acciones sensibles. El inicio de sesión no cambia. **La exigencia nace apagada** y se controla en Configuración > Llaves de seguridad (`/perfil/llaves`).

## Cuando llegue la llave

1. Entra por `https://kredimax.com.do` (no por `vercel.app`) y abre Configuración > Llaves de seguridad.
2. Registra la llave y pulsa **Probar**. Registra también la de respaldo.
3. Cada empleado que apruebe, revierta o administre registra la suya en `/perfil/llaves`, **antes** de activar.
4. Marca las acciones, activa **Exigir la llave** y guarda tocando la llave.

## Cómo funciona

- El servidor verifica la firma y deja una autorización de un solo uso, válida 2 minutos para esa persona y esa acción.
- Los triggers de `drizzle/0127_security_keys.sql` la exigen y la gastan en la misma transacción, así que llamar a la API de datos directamente no la salta. Dos acciones se exigen en la acción del servidor, con `authorize_sensitive_action`: crear usuarios (usa la credencial del servidor) y saldar (para la base es un pago normal por el total).
- Con la exigencia activa, cambiarla, registrar otra llave o eliminar una también pide la llave. Una persona sin llave no puede registrar la primera por su cuenta: un administrador apaga la exigencia un momento.
- Con la exigencia activa siempre debe quedar un administrador activo con llave: no se puede borrar su última llave (`0127`) ni suspenderlo, eliminarlo o cambiarle el rol (`0128`).
- Las prórrogas de caja (`/cajas/horarios`, `drizzle/0131_cash_hours.sql`) piden la llave **siempre**, aunque la exigencia general esté apagada.
- La app Android de administración recibe un aviso para aprobar desde el navegador del teléfono, que sí lee la llave por NFC o USB.
- Para agregar o quitar acciones posibles: `src/modules/security-keys/catalog.ts` y la restricción de la tabla `security_key_policies`.

## Mudanza a servidor propio

Las llaves quedan ligadas al dominio, no al servidor. Si se conserva `kredimax.com.do` y se migra la base, siguen sirviendo. Si cambia el dominio: apaga la exigencia **antes** de mudarte, define `SECURITY_KEY_RP_ID` (y `SECURITY_KEY_ORIGINS` si hace falta) y registra las llaves de nuevo.

## Emergencia: se perdieron todas las llaves

En el SQL Editor de Supabase:

```sql
UPDATE public.security_key_policies SET enforced = false;
```
