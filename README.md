# TrickFlow

App para organizar y juzgar competiciones de deportes urbanos (roller freestyle, scooter, skate, BMX):
evento → categorías con formato de puntuación → rondas → series → notas de cada juez por run o truco,
con resultados en vivo.

Stack: **Next.js 16 (App Router) + Supabase (Postgres, Auth, Realtime) + Vercel**.

## Qué incluye

| Parte | Dónde |
|---|---|
| Lógica de puntuación (formato por ronda, escalas de run y truco, media y tamaño del panel, excluir alta/baja, aprobación, DNS/DNF/DSQ, "Gana por / Necesita", tabla de ronda, empates (elegir o clasificar a todos en el corte, puesto compartido en la final), resultado, avisos al juez principal, subcategorías, sorteo en serpiente) | `lib/scoring.ts` + tests en `tests/` |
| Cronograma (días, pistas, pausas, horas fijas, retrasos) y exportación a CSV | `lib/schedule.ts`, `lib/export.ts` + tests en `tests/` |
| Inscripción online (plazo, edades, plazas y lista de espera; los datos personales solo los lee el director) | `lib/registration.ts`, `supabase/migrations/0006_inscripciones.sql`, `0011_dni_en_inscripcion.sql` |
| Notas a prueba de mala cobertura: la nota del juez se guarda primero en su móvil y sale de ahí cuando el servidor la confirma. Si no hay red se reintenta sola; si la serie se cerró, espera a que la reabran; si el juez principal puso otra mientras tanto, vale la suya | `lib/outbox.ts` + tests en `tests/`, `lib/sync.ts` |
| Directo para el público: enlace y código QR, sin cuenta y solo para mirar. El público no abre conexiones de tiempo real (son limitadas y las usan los jueces): pide cada 5 segundos una copia que la CDN comparte entre todos | `app/directo/`, `app/api/directo/`, `lib/live.tsx`, `lib/snapshot.ts` |
| Emails automáticos con Resend: invitación al equipo, inscripción recibida y plaza conseguida después. La base de datos los pone en cola y llama a `/api/emails` (pg_net); los que fallan se reintentan cada 5 minutos (pg_cron). Tope de 80 al día para dejar cupo a los emails de cuentas (`email_config.daily_cap`) | `lib/emails.ts`, `app/api/emails/`, `supabase/migrations/0012_emails.sql` |
| Portada pública para quien entra sin cuenta: eventos y ligas públicos, próximos, en curso o finalizados. El estado sale solo de la fecha, el cronograma, las series y los resultados publicados | `components/landing.tsx`, `lib/phase.ts` |
| Ligas: competiciones asociadas, ranking general publicado o provisional, clubes, ficha única de cada rider y resultados oficiales. Las categorías salen siempre en el mismo orden (`categoryRank`); en un evento, el director puede cambiarlo | `lib/season.ts`, `supabase/migrations/0007_temporada.sql`, `0008_ligas.sql` |
| Campeonatos oficiales con dos rankings, en una competición o en una liga: el de la competición, con todos, y el oficial, solo con riders con DNI español y los puestos recolocados. De cada ficha se guarda sí o no, nunca el número, y es un dato privado | `lib/official.ts`, `components/official.tsx`, `supabase/migrations/0010_ranking_oficial.sql` |
| Abrir la app sin conexión: el service worker guarda las pantallas y `lib/device.ts` la última copia de los eventos de quien tiene cuenta, que se borra al salir. Solo funciona en producción (`npm run build` y `npm start`) | `public/sw.js`, `lib/offline.ts`, `lib/device.ts`, `app/sin-conexion/` |
| Esquema de base de datos, permisos por rol (RLS), validación de notas, invitaciones, tiempo real | `supabase/migrations/` |
| Pruebas de permisos contra Postgres | `supabase/tests/` |
| Pantallas: eventos, nuevo evento, en vivo, pizarra para proyectar, cronograma editable, inscripción pública y su gestión, ligas, ficha e historial de cada rider, imprimir y exportar, categorías (sorteo, riders, tabla de ronda, resultado, formato), hoja de serie, cambios de riders con el sorteo hecho, juez (teclado numérico), juez principal con cronómetro, gestión (equipo e invitaciones, ajustes), cuenta | `app/` |
| Panel principal: evento destacado, resumen, tareas pendientes, líderes de la liga y buscador de riders, eventos y ligas de la cuenta | `components/panel.tsx`, `components/search.tsx`, `lib/panel.ts` |
| Recursos: guías de uso para quien organiza y para quien juzga, sin cuenta. Los botones se nombran como en la app; un test avisa si dejan de existir | `app/recursos/`, `lib/guides.ts`, `tests/guides.test.ts` |
| Sistema visual (colores, logo, navegación, tarjetas), iconos y app instalable en el móvil | `app/globals.css`, `components/icons.tsx`, `app/manifest.ts` |

Roles: **director** (dueño o invitado como director: configura todo), **juez principal** (inicia y cierra series, lleva el cronómetro, aprueba y corrige notas, DNS/DNF/DSQ), **juez** (solo puntúa, solo sus notas, solo en series en marcha y hasta que se aprueban). El público ve resultados si el evento es público; con aprobación obligatoria, solo las notas aprobadas.

## Puesta en marcha

1. Crea un proyecto en [Supabase](https://supabase.com) (el plan gratuito sirve para empezar).
2. En *SQL Editor*, ejecuta en orden los archivos de `supabase/migrations/` (o `supabase db push` con la CLI).
3. En *Authentication → URL Configuration*, añade como *Redirect URL* `http://localhost:3000/login` y, después, la URL de Vercel `https://TU-APP.vercel.app/login`.
4. Copia `.env.example` a `.env.local` y rellena `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (*Project Settings → API Keys*).
5. `npm install` y `npm run dev` → http://localhost:3000

## Despliegue en Vercel

1. Sube este proyecto a un repositorio de GitHub.
2. En Vercel: *Add New → Project*, importa el repositorio (detecta Next.js solo).
3. Añade las dos variables de entorno del paso 4 y despliega.
4. Para los emails automáticos, añade `RESEND_API_KEY` (clave de Resend con permiso solo de envío) y vuelve a desplegar. Si la app no está en `trickflow.vercel.app`, pon `SITE_URL` y cambia `url` en la tabla `email_config`.

## Comandos

- `npm test`: tests de la lógica de puntuación.
- `npm run typecheck` y `npm run build`: comprobaciones de tipos y compilación.
- Pruebas de permisos en un Postgres local: `psql -f supabase/tests/00_stub_local.sql`, después las migraciones, `supabase/tests/01_rls_checks.sql` y `supabase/tests/02_resultado_correcto.sql`. `03_dia_del_evento.sql`, `04_inscripciones.sql`, `05_temporada.sql`, `06_ligas.sql`, `07_traslado.sql`, `08_ranking_oficial.sql`, `09_dni_en_inscripcion.sql`, `10_emails.sql` y `11_equipo_emails.sql` van después de 01, cada una en otra base, porque 02 borra el evento.

## Pendiente (siguientes pasos)

- Probar de punta a punta con un proyecto real de Supabase (auth por email y tiempo real).
- Cobro online de las inscripciones.
- Mover el cálculo de resultados oficiales a una función de base de datos para que sea la única fuente de verdad.

- Trickflow
