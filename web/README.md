# Visor de la banda (PWA)

Visor para el celular: letra, acordes y notas por rol, con setlists y modo escenario.
La app de escritorio publica las canciones ya procesadas; **el audio nunca se sube**:
cada dispositivo guarda su propia copia (botón «Cargar audio»). Sin audio, la hoja se sigue en silencio.

## Publicar en Vercel (gratis)

1. En Vercel, importa este repositorio y elige **Root Directory: `web`**.
2. En *Storage* (Marketplace) conecta **Neon Postgres** (plan gratuito). Define `DATABASE_URL` en el proyecto.
3. Variables de entorno:
   - `PUBLISH_KEY` (obligatoria): secreto largo y aleatorio que autoriza publicar desde el escritorio.
   - `BAND_PIN` (obligatoria en producción): PIN o contraseña de la banda. Se pide una vez por dispositivo y
     la sesión dura 30 días. Usa al menos 6 caracteres. Cambiarla cierra todas las sesiones.
     Tras 8 intentos fallidos desde una misma IP, el acceso se bloquea 15 minutos.
4. En la app de escritorio: **Ajustes → Visor de la banda** → dirección + `PUBLISH_KEY`, desactiva «Sin conexión»
   y pulsa **Publicar** en la canción.

## Desarrollo local

```sh
cd web && npm install
PUBLISH_KEY=llave BAND_PIN=123456 npm run dev:api   # API en memoria, puerto 3001
npm run dev                         # visor en http://127.0.0.1:5174
npm test
```

## Roles

| Rol | Acordes | Extra |
| --- | --- | --- |
| Guitarra | completos | cortes, remates, notas |
| Bajo | nota de bajo | cortes, remates, notas |
| Batería | no | número de compás, cortes, remates, notas |
| Voz | no | cortes, remates, notas |
| Teclados / sintes | completos | + número de efecto y banco de sonido |

Cada músico escribe sus notas con **+** en cada línea. Una nota compartida la ven los roles a los que
corresponde su tipo; las no compartidas solo las ve su autor. El rol se elige al abrir y se guarda en el dispositivo.
