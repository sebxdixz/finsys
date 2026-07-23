# Instalación aislada por persona

FinSys es una aplicación financiera local de un solo titular por instancia. Para
una pareja, familiares o amigos se reutiliza el mismo repositorio, pero cada persona
debe tener su propio proyecto Docker, base PostgreSQL, puerto, clave de cifrado y
credenciales Fintoc. Así no se mezclan datos ni tokens bancarios.

## Componentes y paquetes

| Componente | Versión/paquete | Responsabilidad |
| --- | --- | --- |
| Docker Compose | v2 | Levanta y aísla todos los servicios. |
| Node.js | `node:22-alpine` | Backend HTTP, interfaz y tareas programadas. |
| PostgreSQL | `postgres:16-alpine` | Movimientos, reglas, planes y configuración cifrada. |
| `pg` | `^8.13.1` | Cliente PostgreSQL del backend. |
| `node-cron` | `4.6.0` | Sincronización, salud bancaria y agenda de pagos. |
| `date-holidays` | `3.33.0` | Calendario de feriados de Chile para ciclos de sueldo. |
| Fintoc Widget | `https://js.fintoc.com` | Autenticación bancaria y reconexión en el navegador. |
| Fintoc API | servicio externo | Links, cuentas, movimientos, refresco y pagos habilitados. |

No se instala Node.js, PostgreSQL ni n8n en el computador anfitrión. Las únicas
dependencias locales son Docker y Docker Compose.

## Primera persona

```bash
cp .env.dashboard.example .env.persona-a
docker run --rm node:22-alpine node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

En PowerShell, el primer comando equivalente es
`Copy-Item .env.dashboard.example .env.persona-a`.

Editar `.env.persona-a`:

```dotenv
COMPOSE_PROJECT_NAME=finsys-persona-a
DASHBOARD_PORT=3001
POSTGRES_PASSWORD=una-clave-aleatoria-distinta
APP_ENCRYPTION_KEY=resultado-de-openssl-de-64-caracteres
SYNC_START_DATE=2026-01-01
```

Levantar:

```bash
docker compose --env-file .env.persona-a -f docker-compose.dashboard.yml up -d --build
```

Abrir <http://localhost:3001> y completar el onboarding de Fintoc.

## Segunda persona en el mismo computador

```bash
cp .env.dashboard.example .env.persona-b
```

Usar valores diferentes:

```dotenv
COMPOSE_PROJECT_NAME=finsys-persona-b
DASHBOARD_PORT=3002
POSTGRES_PASSWORD=otra-clave-aleatoria
APP_ENCRYPTION_KEY=otra-clave-hexadecimal-de-64-caracteres
SYNC_START_DATE=2026-01-01
```

```bash
docker compose --env-file .env.persona-b -f docker-compose.dashboard.yml up -d --build
```

La segunda persona abre <http://localhost:3002>. Los volúmenes serán
`finsys-persona-b_finsys_pg_data` y `finsys-persona-b_finsys_backups`, separados
de los de la primera persona.

Esto separa bases y credenciales, pero no agrega control de acceso entre usuarios
del mismo computador: cualquiera que pueda abrir ambos puertos locales podría ver
ambas interfaces. Para privacidad real, use equipos o cuentas de sistema separados,
o agregue autenticación web antes de compartir un servidor.

## Operación de una instancia

Todos los comandos deben usar el archivo de esa persona:

```bash
docker compose --env-file .env.persona-a -f docker-compose.dashboard.yml ps
docker compose --env-file .env.persona-a -f docker-compose.dashboard.yml logs -f web
docker compose --env-file .env.persona-a -f docker-compose.dashboard.yml down
```

Respaldo manual:

```bash
docker compose --env-file .env.persona-a -f docker-compose.dashboard.yml \
  exec -T db pg_dump -U finsys -d finsys -Fc > persona-a.dump
```

No usar `down -v`: elimina la base y los respaldos de esa instancia. La copia de
PostgreSQL debe guardarse junto con la `APP_ENCRYPTION_KEY` correspondiente, pero
en ubicaciones protegidas y separadas.

## Alcance de seguridad

Por defecto `DASHBOARD_BIND=127.0.0.1`, por lo que solo el equipo local puede abrir
la aplicación. FinSys no incluye cuentas de usuario ni autenticación web; no se
debe publicar directamente en Internet ni cambiar el bind a `0.0.0.0` sin agregar
HTTPS, autenticación, control de acceso, gestión de sesiones y protección CSRF.

Una plataforma pública multiusuario es una arquitectura distinta: requiere
aislamiento por `user_id` en cada tabla, credenciales Fintoc por usuario, políticas
de privacidad, recuperación de cuenta, auditoría y despliegue HTTPS. No debe
simularse compartiendo una única instancia local.
