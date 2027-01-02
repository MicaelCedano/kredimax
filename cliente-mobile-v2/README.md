# KrediMax Cliente

Esta es la **aplicación Android principal para clientes** de KrediMax. Los nuevos cambios se hacen en `cliente-mobile-v2/`. Se instala como **KrediMax** con el identificador `com.kredimax.cliente.v2`, independiente de la versión anterior.

También compila para iPhone: ver [docs/iphone.md](../docs/iphone.md).

## Desarrollo

Usa Node 24, Java 17 y Android SDK. Desde esta carpeta ejecuta lo siguiente.

```sh
npm ci
npm test
npm run typecheck
npm run android
```

La app consulta https://app.kredimax.com.do, el servidor propio. Usa una cuenta de prueba autorizada. El token se conserva en SecureStore en Android. Las claves solo se usan durante el acceso y el cambio de clave. La vista web de Expo sirve para revisar la interfaz y mantiene la sesión en memoria.

## Decisiones de producto

- Inicio muestra el calendario mensual de todos los equipos y destaca la cuota pendiente más antigua sin mostrar la deuda total. Para pagar se propone únicamente el saldo de la cuota elegida.
- El calendario de cada equipo abre en la primera cuota sin saldar. Las flechas recorren los meses del contrato y al tocar una fecha marcada se ven sus cuotas.
- WhatsApp abre el borrador con la cédula, el contrato y el saldo. El cliente confirma el envío en WhatsApp. Si no hay número de contrato se identifica el equipo.
- Cada descarga o envío solicita un enlace nuevo con `POST /api/cliente/recibos/:id/enlace`. El navegador descarga el PDF. Para compartir se utiliza un archivo temporal y el selector de Android.
- Las [capturas](./capturas) corresponden a la vista móvil de Expo Web con datos simulados. No se incluyen credenciales de prueba ni una API simulada en la aplicación.

## Recordatorios de cuota

El cliente los activa desde Inicio o Perfil. Son notificaciones locales, sin Firebase ni push de Apple, y no avisan de cuotas atrasadas ni de mora. No llevan nombre, monto, equipo ni contrato, porque la pantalla bloqueada la ve cualquiera.

### Android

El sistema despierta la app cada 3 horas o más (`expo-background-task`), la app consulta `GET /api/cliente/resumen` y avisa de las cuotas sin saldar.

- **Cuándo:** una vez en los 3 días antes del vencimiento y otra el mismo día, de 8 a. m. a 8 p. m. De noche el aviso queda puesto para las 8 a. m.
- **Qué dice:** «Tu cuota vence mañana».
- **Si ya pagó:** antes de avisar siempre se consulta el servidor. Sin conexión o sin sesión no se avisa. Al registrar el pago se cancela lo programado y se retira lo que siga en pantalla, en la próxima revisión.
- **Límite:** Android decide cuándo despierta la app. Con ahorro de batería fuerte, o si el cliente fuerza el cierre de la app, pueden llegar tarde o no llegar.

### iPhone

iOS puede no despertar la app en días, así que los avisos quedan puestos en el teléfono con fecha.

- **Cuándo:** a las 8 a. m. de 3 días antes y del día que vence, para las cuotas de los próximos 35 días. Salen aunque la app esté cerrada.
- **Qué dice:** «Tienes una cuota con fecha de hoy, 15 de enero. Si ya la pagaste, no tienes que hacer nada.» No afirma que la deba, porque al salir no puede consultar el servidor.
- **Si ya pagó:** se quitan cuando el cliente abre la app o iOS la despierta. Si no pasa ninguna de las dos entre el pago y la fecha, el aviso sale igual.
- **Para consultarlo antes de avisar** como en Android hace falta push de Apple, con la cuenta de desarrollador.

### En los dos

- **Sesión:** dura 14 días y cada consulta de la app la renueva (`renewPortalSession`). Con un servidor sin ese cambio, en Android los recordatorios paran a los 14 días de entrar.
- **Al cerrar sesión** se apagan y se borra lo guardado.

La decisión de qué avisar está en `model.ts` (`avisos`, `programados`, `avisados`, `avisoVigente`) y se prueba con `npm test`. `recordatorios.ts` habla con el teléfono.

## APK de prueba

Ejecuta **Android APK (Cliente)** manualmente en GitHub Actions. El resultado se guarda como artefacto y se publica con la etiqueta `cliente-v2-N` y `--latest=false`. La compilación utiliza la firma de prueba de la plantilla de Expo. Para distribución comercial configura una clave de firma propia.

### Compilación local en Windows

Si Ninja informa rutas demasiado largas, usa una copia en una ruta corta. En la prueba local, tras el prebuild, se configuró en el bloque `android` del archivo generado `android/app/build.gradle` una ruta corta de trabajo mediante `externalNativeBuild { cmake { buildStagingDirectory "C:/kmv2-a14320f/c" } }` y se agregó `externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=230" } }` dentro de `defaultConfig`. Adapta el directorio a tu copia. El workflow usa Linux y el prebuild estándar.

[Acceso en Android](./capturas/android.png) muestra el APK release en el emulador KrediMax_Ligero.
