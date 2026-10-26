# Santander local

Lee Santander Personas en un navegador visible del computador. La versión fijada
de Fintself es 1.5.0; el adaptador de FinSys agrega estados de facturación,
verificación de filas y transmisión autenticada al dashboard.

## Preparación (Windows con WSL o Linux)

1. Levanta el dashboard con Docker. Abre el archivo privado `.env.santander` en
   la raíz y completa `SANTANDER_RUT` y `SANTANDER_PASSWORD`. Está excluido de Git.
   No uses la clave de transferencias; es la clave del sitio privado del banco.
   Como alternativa, deja esos campos vacíos y configura
   `SANTANDER_MANUAL_LOGIN=true` para escribirlos directamente en el navegador.
2. Desde WSL, en la carpeta del proyecto:

   ```bash
   bash bank-sync/start.sh --setup
   bash bank-sync/start.sh --check
   bash bank-sync/start.sh --watch
   ```

3. El conector comienza pausado. Para autorizar un único ingreso y conservar
   la sesión en un navegador local:

   ```bash
   bash bank-sync/start.sh --login --watch
   ```

   Si Santander pide una validación, complétala en esa ventana (hasta 180 segundos,
   configurable). Después, **Actualizar Santander** consulta la sesión existente.
   El conector permite como máximo un intento de ingreso explícito cada 24 horas,
   incluyendo intentos fallidos. Es una protección local, no una regla del banco.

Después de la preparación, también puedes abrir `bank-sync/Actualizar-Santander.cmd`
con doble clic en Windows. Mantén esa ventana abierta para que el botón del
dashboard y las lecturas diarias funcionen.

El modo `--watch` escucha solicitudes y programa la siguiente consulta a las 06:00
de Chile usando la misma sesión. Requiere computador, Docker y conector encendidos.
Un error detiene las consultas automáticas; una sesión vencida requiere un nuevo
ingreso explícito. Editar el `.env`, pulsar Actualizar o reiniciar el conector
**no autoriza otro ingreso**. Para consultar una sesión ya existente una sola vez,
ejecuta `bash bank-sync/start.sh`. Para pausar sin contactar al banco:

```bash
bash bank-sync/start.sh --pause
```

## Qué se guarda

- Compras facturadas y por facturar de la tarjeta CLP ya registrada: se contrastan
  por cuenta, fecha, descripción, importe, signo y ocurrencia. Se conservan las
  categorías manuales y los gastos divididos.
- Coincidencias ambiguas quedan pendientes de revisión, sin añadirse al gasto.
- Nuevos cargos facturados sin coincidencia también quedan en revisión: pueden
  ser cuotas de una compra cuyo total ya está registrado. Las filas de saldo
  inicial y los pagos se conservan como evidencia y se excluyen del consumo.
- Movimientos de cuenta y pagos quedan visibles en el detalle de lectura directa.
  No se suman otra vez a movimientos sincronizados por Fintoc.
- Los USD quedan visibles en su moneda; no se convierten ni mezclan con CLP.
- Deuda pendiente, total facturado y pago mínimo se extraen solo de rótulos
  explícitos. Un campo no reconocido se muestra **sin confirmar**. Una cartola
  antigua no confirma una deuda actual.
- La lectura se guarda cifrada en PostgreSQL. Las claves bancarias permanecen
  en el archivo local: no se envían a FinSys ni a Fintoc. El envío de datos al
  dashboard usa HMAC con la clave existente de `.env.dashboard` y marcas de tiempo.

El adaptador usa páginas de consulta y no implementa transferencias, pagos ni
contratación de productos. No guarda capturas, HTML ni trazas del banco. Conserva
el perfil del navegador y sus cookies en `~/.local/state/finsys/santander/`, con
acceso limitado al usuario local, fuera de OneDrive y del repositorio. La sesión
se reutiliza mientras Santander la mantenga válida; no se evade su expiración.
El `.env` contiene texto legible: limita el acceso a tu usuario y evita copias
compartidas de la carpeta. Si prefieres no almacenarlo, usa el inicio manual.

## Verificación y límites

```bash
python3 -m unittest discover -s bank-sync -p 'test_*.py'
cd dashboard && npm run check
```

Los selectores provienen del portal soportado por Fintself. Una actualización de
Santander puede requerir ajustar el adaptador. Hasta ejecutar una sesión real,
la compatibilidad con tu cuenta y las etiquetas de deuda quedan por verificar.
Las secciones que el banco no permita leer no deben considerarse saldo cero.

Fuente: https://github.com/jorgeortizfuentes/fintself
