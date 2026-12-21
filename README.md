# FinSys

Dashboard financiero personal con Fintoc y PostgreSQL. Todo se ejecuta mediante
Docker; no requiere instalar dependencias globales en el equipo anfitrión, y toda
la automatización (sincronización diaria, pagos programados) corre en un cron
local dentro del propio contenedor del dashboard — sin plataformas externas.

> [!IMPORTANT]
> FinSys es un proyecto comunitario y no oficial. No está afiliado, patrocinado
> ni mantenido por Fintoc. Cada instalación utiliza las credenciales y productos
> habilitados en la organización Fintoc de su titular.

## Qué resuelve

FinSys convierte movimientos bancarios en un flujo de caja personal que se puede
mantener en el tiempo: sincroniza historial, conserva correcciones, aprende reglas
de categorización, separa cuentas por propósito, prepara el próximo sueldo y
mantiene respaldo diario. Los datos bancarios y credenciales permanecen en la
instancia self-hosted; el repositorio no incluye datos de demostración personales.

## Arquitectura

```mermaid
flowchart LR
  Browser[Navegador] --> Web[FinSys · Node.js]
  Web --> Fintoc[Fintoc API]
  Web --> DB[(PostgreSQL)]
  Scheduler[Cron interno] --> Web
  Web -. opcional .-> Telegram[Telegram]
  Backup[Respaldo diario] --> DB
```

La interfaz y la API HTTP viven en el mismo contenedor Node.js. PostgreSQL guarda
movimientos, reglas y configuración; Docker Compose aísla una instalación por
persona. La aplicación se publica en `127.0.0.1` por defecto y no debe exponerse
a Internet sin HTTPS y autenticación.

## Dashboard FinSys con PostgreSQL

- PostgreSQL como base histórica persistente.
- Sincronización directa y paginada con Fintoc.
- Descarga retroactiva configurable y corte de análisis independiente mediante
  `FINTOC_HISTORY_START_DATE` y `SYNC_START_DATE`.
- Regla de sueldo reutilizable: reconoce descripciones de remuneración y abonos
  cercanos al sueldo configurado en Perfil y Metas, sin nombres, RUT ni bancos
  personales escritos en el código.
- Filtro por remitente: al clasificar manualmente un ingreso desde el detalle del movimiento, la categoría puede aplicarse a todas las transferencias de la misma persona (y a las futuras). Los gastos hacia esa misma persona no se ven afectados.
- Meta de Cobertura del 70%: Seguimiento del porcentaje de gastos categorizados con alerta y sugerencias en la web para clasificar movimientos dudosos.
- Análisis de Fugas de Dinero: Identificación de compras discrecionales en delivery, tiendas, entretenimiento y suscripciones para maximizar el ahorro.
- Sincronización completa todos los días mediante cron interno (`SYNC_CRON`, por defecto `0 6 * * *`, `America/Santiago`).
- Monitor de salud Fintoc cada hora: detecta enlaces atrasados, interrumpidos o que
  requieren autenticación, intenta `Refresh On Demand` con control de frecuencia y
  evita repetir la misma alerta de Telegram.
- Clasificación de sueldo, otros ingresos y categorías de gastos.
- Bandeja **Por clasificar** para los gastos que no se reconocen con certeza.
- Historial independiente de clasificaciones: cada cambio manual, automático o
  proveniente de una regla queda registrado para poder auditarlo y recuperarlo.
- Reglas aprendidas: una categoría manual puede aplicarse a movimientos con la
  misma descripción y se reutiliza en las próximas sincronizaciones.
- Detalle mensual de ingresos, gastos, resultado y cantidad de movimientos.
- Plan del próximo sueldo con gasto promedio, meta de ahorro editable, ahorro
  sugerido y límite de gasto.
- Mes financiero configurable: puede comenzar el día 1 o con el sueldo del
  antepenúltimo día hábil. El calendario considera feriados de Chile, usa el abono
  observado por Fintoc cuando existe y estima la fecha siguiente cuando aún no llega.
- Presupuesto "Estilo de Vida" por ciclo: monto configurable en Perfil y Metas;
  la tarjeta del resumen muestra cuánto queda, el día del ciclo y si el ritmo de
  gasto va adelantado o atrasado. La categoría `Aporte familiar` no descuenta de
  este presupuesto (es un compromiso del día de pago, no consumo).
- Resumen diario por Telegram con la sincronización programada: gastos de ayer,
  top 3 de la semana, presupuesto restante con ritmo, y pendientes por clasificar.
  Las sincronizaciones manuales no envían mensajes.
- Pestaña **Flujo de Caja**: matriz mes a mes con ingresos, gastos fijos
  (Aporte familiar, Servicios, Suscripciones, Vivienda), gastos variables con
  desglose por categoría, ahorro e inversión netos, y resultado del mes, más un
  gráfico de barras comparando ingresos contra salidas apiladas. Incluye seis
  meses futuros, valores **plan/real**, sueldo y ahorro esperado, compromisos,
  pago de tarjeta, compras planificadas y exceso final. El plan mensual se puede
  repetir como base durante doce meses.
- Centro de pagos con destinatarios cifrados, pagos únicos o mensuales, agenda
  revisada por cron interno (`PAYMENT_CRON`), estados, reintentos y enlaces de
  confirmación Fintoc.
- Solicitud de actualización bancaria bajo demanda cuando el plan de Fintoc la
  tiene habilitada, además de la sincronización diaria.
- Procesamiento idempotente de webhooks de refresco: una confirmación exitosa de
  Fintoc dispara la importación inmediatamente; rechazos o cambios de credenciales
  activan el diagnóstico y la alerta de reconexión.
- Dashboard web con totales, gráficos, cuentas, búsqueda y filtros.
- Secret Key y Link Token cifrados con AES-256-GCM en la base de datos.
- Varias conexiones Fintoc y roles editables por cuenta: principal, secundaria,
  ahorro, transporte, ahorro/transporte o solo archivo.
- Tarjetas de crédito con carga CSV/manual, catálogo por comercio y conciliación
  del pago para no contar dos veces el mismo gasto.
- Estados de movimientos conservados (`confirmed`, `processing`, `reversed` y
  eliminados) para que una reversa bancaria no siga contando como gasto.
- Migraciones versionadas, pruebas de fórmulas financieras y respaldo PostgreSQL
  automático diario con 30 días de retención.

El sistema queda disponible en <http://localhost:3001>. En el primer acceso,
seleccione **Conectar Fintoc** y complete:

- La Secret Key `sk_live_...` del Dashboard Fintoc. Una `pk_live_...` no permite
  consultar la API bancaria.
- El Link Token completo `link_..._token_...` de la conexión bancaria.
- El uso inicial de las cuentas incluidas en ese Link. Después puede cambiar el
  rol de cada cuenta desde **Cuentas → Posición bancaria**.

La aplicación valida ambos valores directamente con Fintoc antes de guardarlos y
realiza inmediatamente la primera sincronización histórica. No escriba estos
valores en archivos del repositorio; ingréselos únicamente desde la interfaz web.

Para agregar cualquier institución compatible, use **Agregar cuenta bancaria** y
pegue el Link Token de esa conexión. FinSys detecta el banco desde Fintoc; no confía
únicamente en el selector visual. Las transferencias coincidentes entre cuentas
propias se concilian automáticamente y no inflan ingresos ni gastos.

La guía [Cuentas bancarias y roles](docs/ACCOUNT_ROLES.md) explica cómo se trata
cada tipo de cuenta. Para instalar copias separadas para una pareja, familiares o
amigos, siga [Instalación aislada por persona](docs/DEPLOYMENT.md).

### Tarjetas de crédito no entregadas por el banco

Cada conexión se inspecciona automáticamente. Si Fintoc entrega un producto
`credit_card`, FinSys lo crea y sincroniza sin configuración adicional. Cuando el
banco solo entrega cuentas corrientes o vista, la tarjeta puede mantenerse por
cartola.

En ese caso, abra **Tarjetas** y arrastre uno o varios estados de cuenta a la
casilla de importación. Acepta CSV y PDF, detecta y crea la tarjeta cuando el
documento trae sus datos, y procesa los archivos localmente. El importador reconoce
fecha, comercio, cargos, abonos, devoluciones, cuotas, total facturado y fecha de
vencimiento; repetir una misma cartola no duplica las compras.

FinSys contrasta el total de la cartola con el pago detectado en la cuenta
corriente y mantiene visible cualquier monto **por explicar**. La compra original
se considera gasto; el pago bancario se presenta como pago de deuda y nunca se
vuelve a sumar como consumo. Para Santander personas, el producto Movements de
Fintoc entrega cuentas corrientes y vista, por lo que este flujo de cartola es el
mecanismo para incorporar el detalle de la tarjeta.

La vista **Tarjetas** separa además los movimientos **facturados** de los **por
facturar**. Las compras recientes se pueden registrar inmediatamente con
**Registrar compra por facturar** o importar desde un CSV. Cuando llegue el PDF
del banco, FinSys reconoce los mismos movimientos, los mueve a facturados y evita
duplicarlos. Así, una compra grande afecta el presupuesto desde el día en que se
realiza, aunque todavía no aparezca en el estado de cuenta cerrado.

En **Tarjetas → Historial por cierre** se conserva cada cartola PDF con su
fecha de cierre, vencimiento, total, detalle neto y número de cuota cuando el
documento lo indica. La clave tarjeta/cierre/moneda evita duplicar el archivo;
una cartola antigua no reemplaza el último cierre conocido. Los períodos no
cargados son información faltante, no meses con gasto cero. Un total histórico
no prueba deuda pendiente ni acredita que ya esté pagado.

Para recuperar documentación de compras que ya están registradas sin tocar sus
montos o clasificaciones, `POST /api/cards/import` admite `archiveOnly: true`,
`cardId`, `statementDate`, `statementDueDate`, `statementBalance` y `transactions`
(la salida de `/api/cards/parse-statement`). Este modo solo archiva; no crea gastos,
no altera la última cartola de la tarjeta y no accede al banco. El historial se
consulta en `GET /api/cards/statements`. Los archivos quedan en PostgreSQL y se
incluyen en sus respaldos; no se guardan los PDF originales.

También está disponible la [lectura local de Santander](bank-sync/README.md):
consulta facturados, por facturar y movimientos bancarios desde un navegador
local y conserva evidencia de pagos. Las claves se configuran en el archivo
privado `.env.santander`; la interfaz muestra cuándo se consultó el banco y
distingue la deuda pendiente confirmada del total de una cartola importada.

### Pagos directos y programados

La pestaña **Pagos** permite guardar una cuenta destinataria, crear una obligación
por única vez o mensual y preparar automáticamente el checkout cuando llega la
fecha. El RUT y el número de cuenta quedan cifrados con AES-256-GCM; la interfaz
solo muestra los últimos cuatro dígitos.

En Chile, Fintoc Payment Initiation no autoriza a una aplicación local a transferir
dinero silenciosamente desde una cuenta bancaria. FinSys automatiza la preparación,
pero el titular debe revisar y confirmar cada pago en el checkout seguro de Fintoc.
Esto evita que una regla errónea o una credencial comprometida envíe dinero sola.

Para operar pagos reales, la organización de Fintoc debe tener habilitado el
producto **Pagos Directos**. La Public Key se configura desde la misma pestaña y la
Secret Key existente se mantiene únicamente en el backend. Si el producto no está
habilitado, FinSys conserva la programación y muestra el rechazo sin mover dinero.

Al publicar el servicio con HTTPS, registre el endpoint
`POST /api/webhooks/fintoc` en Fintoc y guarde el secreto entregado en
`FINTOC_WEBHOOK_SECRET`. El endpoint verifica `Fintoc-Signature`, rechaza eventos
con más de cinco minutos y actualiza la conciliación del pago. En `localhost`, use
el botón **Verificar** después de completar el checkout porque Fintoc no puede
alcanzar una dirección privada.

### Operación del dashboard

Levantar o reconstruir:

```bash
docker compose --env-file .env.dashboard -f docker-compose.dashboard.yml up -d --build
```

Estado y logs:

```bash
docker compose --env-file .env.dashboard -f docker-compose.dashboard.yml ps
docker compose --env-file .env.dashboard -f docker-compose.dashboard.yml logs -f web
```

Detener sin borrar movimientos:

```bash
docker compose --env-file .env.dashboard -f docker-compose.dashboard.yml down
```

Crear un respaldo SQL:

```bash
docker compose --env-file .env.dashboard -f docker-compose.dashboard.yml \
  exec -T db pg_dump -U finsys -d finsys -Fc > finsys-backup.dump
```

Además, el servicio `backup` crea una copia diaria en el volumen Docker
`finsys_backups` y elimina las que superen `BACKUP_RETENTION_DAYS` (30 por
defecto). Ver las copias disponibles:

```bash
docker compose --env-file .env.dashboard -f docker-compose.dashboard.yml exec backup ls -lh /backups
```

Exportar la última copia fuera de Docker:

```bash
docker compose --env-file .env.dashboard -f docker-compose.dashboard.yml exec -T backup sh -c 'cat "$(ls -1t /backups/finsys-*.dump | head -1)"' > finsys-latest.dump
```

No use `down -v`: la opción `-v` elimina el volumen de PostgreSQL y todos los
movimientos guardados. Preserve también `.env.dashboard`, porque contiene la clave
local necesaria para descifrar las credenciales Fintoc almacenadas.

## Estructura

```text
Finanzas/
├── docker-compose.dashboard.yml
├── .env.dashboard.example
├── .gitignore
├── README.md
├── docs/
│   ├── ACCOUNT_ROLES.md
│   └── DEPLOYMENT.md
└── dashboard/
    ├── Dockerfile
    ├── package.json
    ├── db/init.sql
    ├── public/
    └── src/server.js
```

## Requisitos

- Docker Desktop (Windows/macOS) o Docker Engine (Linux).
- Docker Compose v2, disponible mediante el comando `docker compose`.
- Credenciales activas de Fintoc (Secret Key y Link Token por cada conexión bancaria).

Las versiones y responsabilidades de Node.js, PostgreSQL y paquetes npm están
detalladas en [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#componentes-y-paquetes).

## Inicio rápido

1. Cree el archivo local de configuración:

   ```bash
   cp .env.dashboard.example .env.dashboard
   ```

2. Genere una clave de cifrado y copie el resultado en `APP_ENCRYPTION_KEY`:

   ```bash
   docker run --rm node:22-alpine node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   Esta clave cifra las credenciales Fintoc y los datos sensibles de pagos
   almacenados en PostgreSQL. Consérvela en un gestor de secretos y no la cambie
   después del primer uso: los valores ya cifrados dejarían de poder descifrarse.

3. Edite `.env.dashboard` y reemplace `POSTGRES_PASSWORD` y `APP_ENCRYPTION_KEY`.

4. Levante el servicio:

   ```bash
   docker compose --env-file .env.dashboard -f docker-compose.dashboard.yml up -d --build
   docker compose --env-file .env.dashboard -f docker-compose.dashboard.yml ps
   ```

5. Abra <http://localhost:3001> y conecte Fintoc desde la interfaz web.

## Variables principales

| Variable | Uso |
| --- | --- |
| `APP_ENCRYPTION_KEY` | Cifra credenciales Fintoc y datos de pagos en PostgreSQL. Debe ser estable. |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Credenciales de la base de datos. |
| `TZ` | Zona horaria del contenedor y de los cron internos. |
| `COMPOSE_PROJECT_NAME` | Identificador único de la instancia y sus volúmenes. Debe cambiar por persona. |
| `DASHBOARD_BIND` | Interfaz de red; por seguridad queda en `127.0.0.1`. |
| `DASHBOARD_PORT` | Puerto expuesto en el host (por defecto `3001`). Debe ser único si conviven varias instancias. |
| `SYNC_START_DATE` | Corte estricto para métricas, flujo, presupuesto, movimientos y revisión. Los registros anteriores se conservan solo como archivo. |
| `FINTOC_HISTORY_START_DATE` | Fecha desde la que se descarga historial retroactivo. |
| `SYNC_CRON` | Expresión cron de la sincronización diaria (interna, sin servicios externos). |
| `FINTOC_HEALTH_CRON` | Revisión de salud de conexiones; por defecto, al minuto 15 de cada hora. |
| `FINTOC_STALE_HOURS` | Antigüedad máxima antes de considerar que Fintoc está atrasado (24 h). |
| `FINTOC_ALERT_REPEAT_HOURS` | Intervalo mínimo para repetir una alerta idéntica (72 h). |
| `PAYMENT_CRON` | Expresión cron de revisión de pagos programados. |
| `BACKUP_INTERVAL_SECONDS`, `BACKUP_RETENTION_DAYS` | Frecuencia y retención de respaldos automáticos. |
| `FINTOC_WEBHOOK_SECRET` | Verifica la firma `Fintoc-Signature` en el webhook de pagos. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Notificaciones opcionales (si se configuran en el backend). |

Cuando una conexión queda interrumpida, FinSys crea un **Link Intent** nuevo con
la Secret Key cifrada y abre el Widget oficial. Al terminar la autenticación, el
frontend entrega únicamente el Exchange Token temporal al backend; FinSys lo
intercambia por el nuevo Link Token, conserva el historial anterior y sincroniza
la nueva conexión. El formulario manual queda como alternativa si el Widget no
puede cargarse. Si el banco exige clave o segundo factor, esa autenticación sigue
siendo necesariamente manual.

La recuperación completamente automática requiere que la organización de Fintoc
tenga habilitada la política **Refresh On Demand**. Sin ella, el monitor sigue
detectando y avisando el problema, pero respeta el rechazo de la API y solo vuelve
a comprobar esa capacidad una vez por semana.

Las credenciales Fintoc (Secret Key, Link Token) **no** se configuran por variable
de entorno: se ingresan desde la interfaz web y se guardan cifradas en
PostgreSQL con `APP_ENCRYPTION_KEY`.

## Operación y mantenimiento

Ver logs:

```bash
docker compose --env-file .env.dashboard -f docker-compose.dashboard.yml logs -f web
```

Detener sin borrar los datos:

```bash
docker compose --env-file .env.dashboard -f docker-compose.dashboard.yml down
```

No use `down -v` ni elimine el volumen `finsys_pg_data` salvo que quiera borrar
todo el historial de movimientos. Preserve también `.env.dashboard`: sin
`APP_ENCRYPTION_KEY` las credenciales Fintoc y los datos de pago guardados no
pueden descifrarse.

La aplicación se niega a iniciar si falta `APP_ENCRYPTION_KEY`. Guarde una copia
de esa clave separada del respaldo SQL. Si el repositorio está dentro de una
carpeta OneDrive corporativa, muévalo a una carpeta personal local: `.gitignore`
evita commits accidentales, pero no impide la sincronización de OneDrive.

Validar código y fórmulas antes de reconstruir:

```bash
cd dashboard
npm ci
npm run check
```
