# App de clientes en Google Play

La app que va a Play es `cliente-mobile-v2/` (paquete `com.kredimax.cliente.v2`). La ADM (`mobile/`) no va a Play.

## Compilar el AAB

El workflow **Android AAB (Cliente, Play Store)** compila `bundleRelease` y deja el AAB como artefacto del run (14 días). No publica releases. El `versionCode` es `100 + número de run`, para que cada subida a Play sea mayor que la anterior.

## Firma

- Play usa **Play App Signing**: Google guarda la clave con la que se firma la app que reciben los usuarios. Nosotros firmamos cada AAB con una **clave de subida**.
- La clave de subida no está en este repositorio ni en los secretos de GitHub (el repositorio es público). El AAB del workflow sale con la firma de prueba de la plantilla de Expo; antes de subirlo se le quita esa firma y se firma con la clave de subida:

```sh
zip -d kredimax-cliente-play-N.aab 'META-INF/*'
jarsigner -keystore kredimax-subida.jks -sigalg SHA256withRSA -digestalg SHA-256 kredimax-cliente-play-N.aab kredimax-subida
jarsigner -verify kredimax-cliente-play-N.aab
```

- Si la clave de subida se pierde, se pide un cambio de clave de subida en Play Console (Configuración > Integridad de la app). La clave de la app la guarda Google.
- Los APK que hoy se instalan por enlace usan la firma de prueba de la plantilla. Play no acepta esa firma, así que quien tenga instalado ese APK debe desinstalarlo antes de instalar la app desde Play.

## Páginas públicas que pide Play

- Política de privacidad: `/privacidad/app-clientes`
- Eliminar la cuenta: `/eliminar-cuenta`

Ambas se abren desde Perfil en la app. Los textos entre corchetes los completa KrediMax antes de publicar.
