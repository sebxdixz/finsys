# Cuentas bancarias y roles

FinSys obtiene las cuentas incluidas en cada `Link` de Fintoc. Un Link representa
la conexión de una persona con una institución y puede contener más de una cuenta.
El banco se verifica con la respuesta de Fintoc; el selector de la interfaz es
solo una ayuda y no determina la identidad real del Link.

## Agregar la primera conexión

1. Crear un Link de producto **Movements** en Fintoc.
2. Abrir FinSys y seleccionar **Conectar Fintoc**.
3. Ingresar la Secret Key y el Link Token del mismo ambiente (`live` o `test`).
4. Elegir el uso inicial de las cuentas encontradas.
5. Revisar en **Cuentas → Posición bancaria** el rol de cada cuenta individual.

Para agregar otro banco se usa **Agregar cuenta bancaria**. FinSys valida el token,
detecta la institución, importa sus cuentas y conserva cada conexión por separado.

## Roles disponibles

| Rol | Uso en FinSys |
| --- | --- |
| **Principal** | Forma el saldo disponible principal. Sus ingresos y gastos participan normalmente en el análisis. Puede haber más de una. |
| **Secundaria / uso diario** | Participa en ingresos y gastos, pero no forma el KPI de saldo principal mientras exista una cuenta marcada como Principal. |
| **Ahorro** | Sus abonos se interpretan como ahorro y no como ingreso disponible. Participa en la fila de ahorro del flujo de caja. |
| **Transporte** | Participa normalmente en el presupuesto y refuerza la detección de Metro, Bip!, RED, buses y trenes. |
| **Ahorro y transporte** | Combina el tratamiento de ahorro para abonos con la detección de transporte para cargos. |
| **Solo archivo** | Conserva saldos y movimientos sincronizados, pero los excluye de métricas, presupuesto, flujo y revisión. |

El rol elegido al crear un Link es un valor inicial. Cambiar el selector de una
cuenta en la posición bancaria crea una decisión explícita que las próximas
sincronizaciones no sobrescriben.

## Sueldo y transferencias propias

FinSys no contiene nombres de empleadores, RUT ni bancos personales. Reconoce un
sueldo cuando la descripción indica remuneración o cuando el abono está dentro de
un 15% del sueldo líquido configurado en **Perfil y Metas**. Una corrección manual
crea una regla reutilizable.

En **Perfil y Metas** también se define cuándo comienza el mes financiero. La
opción de antepenúltimo día hábil usa fines de semana y feriados públicos de Chile
para proyectar el pago siguiente. Cuando Fintoc ya informó el sueldo real, esa fecha
observada reemplaza la estimación y pasa a ser el inicio efectivo del ciclo.

Cuando encuentra un egreso y un abono del mismo monto y fecha entre dos cuentas
conectadas, los concilia como transferencia propia. Si uno de los extremos es una
cuenta de ahorro, el movimiento se presenta como ahorro y no infla ingresos o
gastos.

## Qué instituciones funcionan

La interfaz consulta el catálogo de instituciones de Fintoc para el producto
Movements y mantiene un listado local como respaldo. La compatibilidad real depende
del banco, tipo de titular, producto contratado y permisos del usuario bancario.
Una institución puede aparecer en Fintoc para pagos y no necesariamente entregar
movimientos.

Fintoc puede devolver cuentas `checking_account`, `savings_account`,
`sight_account`, `line_of_credit` y, cuando la institución lo soporta,
`credit_card`. FinSys crea automáticamente las cuentas entregadas por el Link.

Referencias oficiales: [instituciones](https://docs.fintoc.com/reference/institutions),
[compatibilidad de Movements](https://docs.fintoc.com/docs/products-and-institutions-movements),
[objeto Account](https://docs.fintoc.com/reference/accounts-object) y
[objeto Link](https://docs.fintoc.com/reference/link-object).

## Reconexiones

Si el banco solicita autenticación nuevamente, FinSys abre el Widget oficial y
reemplaza el Link Token mediante un Exchange Token temporal. La reconexión conserva
cuentas, movimientos, roles manuales y clasificaciones. El formulario con Link
Token completo queda disponible como alternativa.
