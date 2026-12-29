# FIERROMODS

Aplicación web Node.js para publicar archivos, mostrar un catálogo y desbloquear descargas mediante misiones.

## Incluye
- Catálogo público adaptable a móvil y escritorio.
- Panel privado con autenticación.
- Subida de archivos y portadas.
- Enlaces individuales por archivo.
- Misiones administrables con enlaces externos.
- Descarga protegida por sesión y token temporal.
- Estadísticas básicas.
- SQLite y almacenamiento local de archivos.

## Ejecutar localmente
1. Instala Node.js 20 o superior.
2. Copia `.env.example` a `.env`.
3. Cambia `ADMIN_PASSWORD` y `SESSION_SECRET` por valores largos y únicos.
4. En la terminal, dentro de esta carpeta:
   ```bash
   npm install
   npm start
   ```
5. Abre `http://localhost:3000`.
6. Panel: `http://localhost:3000/admin.html`.

Usuario inicial: `admin` (puedes cambiarlo con `ADMIN_USER`).
La contraseña es la que configures en `ADMIN_PASSWORD`.

## Publicar en internet
Puedes desplegarlo en un servicio que soporte Node.js y almacenamiento persistente (por ejemplo, Render con Persistent Disk).
- Build command: `npm install`
- Start command: `npm start`
- Variables: `ADMIN_USER`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `NODE_ENV=production`, `DATA_DIR=/var/data`
- Monta un disco persistente en `/var/data`. Sin disco persistente, SQLite y los archivos subidos pueden perderse al reiniciar o desplegar.
- Usa HTTPS. Cambia todos los secretos antes de publicar.

## Importante sobre las misiones
La web registra que el visitante marcó cada tarea como completada. Abrir una URL externa no demuestra que haya seguido una cuenta, dado like o se haya suscrito. Para verificar acciones sociales reales se necesitaría una integración oficial compatible y permisos de la plataforma. No prometas una verificación automática si no existe.

## Seguridad y límites
- La sesión de administrador está protegida con contraseña y límite de intentos de inicio de sesión.
- El token de descarga vence en 10 minutos y se consume al descargar.
- Archivos admitidos: ZIP, 7Z, RAR, PDF, TXT, PNG, JPG, JPEG, WEBP y APK. Máximo 300 MB por archivo.
- Configura una contraseña robusta, secreto de sesión único y almacenamiento persistente.
- Para un uso comercial o tráfico alto, añade un proveedor de almacenamiento de objetos y un almacén de sesiones compartido.
