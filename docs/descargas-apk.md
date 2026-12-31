# Descargas de las apps Android desde el servidor

Las apps Android se reparten desde el servidor Kredimax, no desde GitHub Releases. Así el repositorio puede ser privado.

| Dirección | Qué da |
| --- | --- |
| `https://app.kredimax.com.do/descargas/adm` | APK vigente de Kredimax ADM (QR del personal) |
| `https://app.kredimax.com.do/descargas/cliente` | APK vigente de KrediMax Cliente (QR de clientes) |
| `https://app.kredimax.com.do/api/apps/version` | Compilación vigente de cada app. ADM la consulta para avisar de versiones nuevas |
| `POST /api/apps/subir?app=adm\|cliente&build=N` | Sube un APK nuevo. Exige `Authorization: Bearer <KREDIMAX_APK_UPLOAD_TOKEN>` |

Las tres primeras son públicas. La subida no pasa por `proxy.ts`, para que Next.js no copie el archivo en memoria ni lo corte a 10 MB.
Solo se acepta un APK (zip) de hasta 95 MB y con una compilación mayor que la publicada. La versión anterior se queda en la carpeta.

## Configuración en el servidor (VM)

En el `.env` de la app:

```
KREDIMAX_APK_DIR=/home/kredimax/apk
KREDIMAX_APK_UPLOAD_TOKEN=<al menos 32 caracteres al azar, por ejemplo: openssl rand -hex 32>
```

Sin `KREDIMAX_APK_DIR` (como en Vercel), las descargas dan 404 y `/api/apps/version` responde `{}`. En ese caso ADM sigue preguntando a GitHub.
El mismo token va como secreto `KREDIMAX_APK_UPLOAD_TOKEN` del repositorio. Con él, los flujos "Android APK (Solicitudes)" y "Android APK (Cliente)" suben el APK al servidor al terminar.

Para publicar a mano un APK que ya está en la VM:

```
curl --fail-with-body -X POST -H "Authorization: Bearer $KREDIMAX_APK_UPLOAD_TOKEN" \
  --data-binary @kredimax-adm.apk "http://127.0.0.1:3001/api/apps/subir?app=adm&build=21"
```

En `versiones.json`, dentro de la carpeta, está la compilación vigente de cada app. Para volver atrás, edítalo para que apunte al archivo anterior (`adm-20.apk`).

## Orden para poner el repositorio privado sin dejar teléfonos sin actualizar

1. Desplegar este cambio en la VM y configurar las dos variables.
2. Publicar en el servidor el APK de ADM actual, como semilla.
3. Compilar con "Android APK (Solicitudes)" una ADM nueva que incluya este cambio. Mientras el repo es público, sale también en GitHub Releases como `latest`, así que los teléfonos actuales la ven y se actualizan. Desde esa versión, ADM busca en el servidor.
4. Cambiar los QR y enlaces a `/descargas/adm` y `/descargas/cliente`.
5. Esperar a que los teléfonos del personal tengan la ADM nueva. Se ve en Ajustes > Apps > Kredimax ADM, o en el número de descargas del release.
6. Poner el repositorio privado. Los flujos de GitHub Actions siguen funcionando, con 2,000 minutos gratis al mes en cuentas personales.

Una ADM anterior al paso 3 no sabe buscar en el servidor. Si se queda sin actualizar cuando el repo ya es privado, hay que instalarle la nueva desde el QR.
