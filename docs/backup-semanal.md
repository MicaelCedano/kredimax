# Backup semanal a Google Drive (gratis)

Cada domingo (3:00 a. m. hora de RD) GitHub Actions saca:

- **Base de datos** (`kredimax-db-AAAA-MM-DD.dump.gpg`): clientes, contratos, pagos, cuotas, usuarios, todo.
- **Archivos de Storage** (`kredimax-storage-AAAA-MM-DD.tar.gz.gpg`): cédulas, contratos firmados, evidencias de pago.

Ambos se cifran con tu clave y se suben a la carpeta `Kredimax-backups` de tu Google Drive. Se conservan 120 días.
No cuesta nada: usa los minutos gratis de GitHub Actions.

## Configuración (una sola vez)

Se hace en GitHub: repo `kredimax` > Settings > Secrets and variables > Actions > New repository secret.
Crea estos 5 secretos:

| Secreto | Qué poner |
|---|---|
| `BACKUP_DB_URL` | Cadena de conexión de Supabase en modo **Session pooler**: Supabase > botón **Connect** > Session pooler > copia la URI y cambia `[YOUR-PASSWORD]` por la clave de la base. (No sirve la "Direct connection": GitHub no tiene IPv6.) |
| `BACKUP_PASSPHRASE` | Una clave larga inventada por ti (20+ caracteres). **Guárdala en tu gestor de claves: sin ella las copias no se pueden abrir.** |
| `SUPABASE_URL` | La misma de `NEXT_PUBLIC_SUPABASE_URL` (https://hcydpjgbvcioorwmbpkw.supabase.co). |
| `SUPABASE_SECRET_KEY` | La misma `SUPABASE_SECRET_KEY` que usa la app (Supabase > Project Settings > API Keys > secret). |
| `GDRIVE_RCLONE_TOKEN` | El token de Google Drive, ver abajo. |

### Sacar el token de Google Drive

1. En tu PC descarga rclone (https://rclone.org/downloads/, Windows 64-bit), descomprime el zip.
2. Abre PowerShell en esa carpeta y ejecuta: `.\rclone.exe authorize "drive"`
3. Se abre el navegador: entra con la cuenta de Google donde quieres las copias y acepta.
4. En PowerShell sale un bloque `{"access_token":"...","refresh_token":"..."...}`. Cópialo completo (con las llaves) y pégalo como valor de `GDRIVE_RCLONE_TOKEN`.

## Probar

Actions > "Backup semanal a Google Drive" > Run workflow. En unos minutos debe aparecer la carpeta `Kredimax-backups` en tu Drive con los dos archivos. Si algo falla, GitHub te manda un correo.

## Restaurar

```
gpg --decrypt kredimax-db-AAAA-MM-DD.dump.gpg > db.dump
pg_restore --no-owner -d "<cadena de conexión destino>" db.dump
gpg --decrypt kredimax-storage-AAAA-MM-DD.tar.gz.gpg | tar -xz
```

El `.dump` restaura las tablas (incluida la lista de archivos de Storage), pero **no los archivos en sí**. Tras extraer el `.tar.gz`, cada carpeta de primer nivel es un bucket y la ruta dentro es el nombre del objeto. Hay que volver a subirlos al proyecto destino conservando bucket y ruta (por ejemplo `supabase storage cp -r ./customer-documents ss:///customer-documents --experimental`, o desde el panel de Supabase > Storage).

## Más adelante (VPS en Proxmox)

El mismo patrón sirve: cambia solo `BACKUP_DB_URL` (o corre `pg_dump` desde el VPS con un cron) y se mantiene la carpeta de Drive y el cifrado.
