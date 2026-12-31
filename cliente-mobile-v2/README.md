# KrediMax Cliente

Esta es la **aplicación Android principal para clientes** de KrediMax. Los nuevos cambios se hacen en `cliente-mobile-v2/`. Se instala como **KrediMax** con el identificador `com.kredimax.cliente.v2`, independiente de la versión anterior.

## Desarrollo

Usa Node 24, Java 17 y Android SDK. Desde esta carpeta ejecuta lo siguiente.

```sh
npm ci
npm test
npm run typecheck
npm run android
```

La app consulta https://kredimax.com.do. Usa una cuenta de prueba autorizada. El token se conserva en SecureStore en Android. Las claves solo se usan durante el acceso y el cambio de clave. La vista web de Expo sirve para revisar la interfaz y mantiene la sesión en memoria.

## Decisiones de producto

- Inicio muestra el calendario mensual de todos los equipos y destaca la cuota pendiente más antigua sin mostrar la deuda total. Para pagar se propone únicamente el saldo de la cuota elegida.
- El calendario de cada equipo abre en la primera cuota sin saldar. Las flechas recorren los meses del contrato y al tocar una fecha marcada se ven sus cuotas.
- WhatsApp abre el borrador con la cédula, el contrato y el saldo. El cliente confirma el envío en WhatsApp. Si no hay número de contrato se identifica el equipo.
- Cada descarga o envío solicita un enlace nuevo con `POST /api/cliente/recibos/:id/enlace`. El navegador descarga el PDF. Para compartir se utiliza un archivo temporal y el selector de Android.
- Las [capturas](./capturas) corresponden a la vista móvil de Expo Web con datos simulados. No se incluyen credenciales de prueba ni una API simulada en la aplicación.

## APK de prueba

Ejecuta **Android APK (Cliente)** manualmente en GitHub Actions. El resultado se guarda como artefacto y se publica con la etiqueta `cliente-v2-N` y `--latest=false`. La compilación utiliza la firma de prueba de la plantilla de Expo. Para distribución comercial configura una clave de firma propia.

### Compilación local en Windows

Si Ninja informa rutas demasiado largas, usa una copia en una ruta corta. En la prueba local, tras el prebuild, se configuró en el bloque `android` del archivo generado `android/app/build.gradle` una ruta corta de trabajo mediante `externalNativeBuild { cmake { buildStagingDirectory "C:/kmv2-a14320f/c" } }` y se agregó `externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=230" } }` dentro de `defaultConfig`. Adapta el directorio a tu copia. El workflow usa Linux y el prebuild estándar.

[Acceso en Android](./capturas/android.png) muestra el APK release en el emulador KrediMax_Ligero.

### Variante para el servidor local

**Android APK (Servidor local)** arma esta app y Kredimax ADM con `APP_VARIANT=local` y `EXPO_PUBLIC_API_URL=https://app.kredimax.com.do`. Salen como **KrediMax Local** (`com.kredimax.cliente.v2.local`) y **Kredimax ADM Local** (`com.kredimax.solicitudes.local`), se instalan junto a las normales y se publican como prerelease `local-N` que nunca queda como la más reciente.
