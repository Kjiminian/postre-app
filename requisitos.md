# CATÁLOGO DE REQUISITOS — K_SWEET (`postres-app`)

Fuente canónica de Requisitos Funcionales (`RF-xxx`) y No Funcionales (`RNF-xxx`) bajo **GEM V3 (P-04)**, alineada al sistema real en producción local (`11` módulos).

---

## 1. REQUISITOS FUNCIONALES (`RF`)

| ID | Título | Prioridad | Estado | Módulo / Actor | Criterio / Descripción |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **RF-001** | Registro de Ventas y Cobros Parciales | Crítico | IMPLEMENTADO | `/ventas` · Admin | Registrar ventas con monto cobrado inicial, abonos posteriores y cálculo exacto de saldo pendiente en centavos `RD$`. |
| **RF-002** | Selección de Variante o Presentación Exacta | Alto | IMPLEMENTADO | `/ventas` · Admin | Cargar en la línea de venta el precio vigente y costo histórico de la variante o presentación agrupada seleccionada. |
| **RF-003** | Congelación Histórica en Ventas | Crítico | IMPLEMENTADO | `/ventas` · Sistema | Persistir `unitPriceCents` y `unitCostCents` al vender para que cambios futuros de precios o costos no alteren ventas pasadas. |
| **RF-004** | Filtros y Totales por Fecha y Producto | Medio | IMPLEMENTADO | `/ventas` · Admin | Agrupar y consultar ventas por rango de fechas, cliente y producto/presentación. |
| **RF-005** | Separación Cotización vs Venta | Alto | IMPLEMENTADO | `/ventas` · Admin | Prohibir convertir cotizaciones en ventas reales para proteger la integridad del cuadre y cobranzas. |
| **RF-006** | Cuadre Semanal Lunes a Domingo | Crítico | IMPLEMENTADO | `/cuadre` · Admin | Calcular facturado, cobrado, pendiente, COGS, gastos operativos y utilidad neta en límites Lunes–Domingo (`America/Santo_Domingo`). |
| **RF-007** | Arqueo de Caja Física | Alto | IMPLEMENTADO | `/cuadre` · Admin | Registrar fondo inicial, efectivo esperado, efectivo contado y diferencia/descuadre semanal. |
| **RF-008** | Cierre Formal de Semana | Alto | IMPLEMENTADO | `/cuadre` · Admin | Consolidar y cerrar el período semanal en `WeeklyClose`. |
| **RF-009** | Detección de Cambios Post-Cierre | Alto | IMPLEMENTADO | `/cuadre` · Sistema | Marcar `modifiedAfterClose = true` si se registra o altera una venta/abono dentro de una semana ya cerrada. |
| **RF-010** | Catálogo de Ingredientes y Empaques | Crítico | IMPLEMENTADO | `/ingredientes` · Admin | Gestionar insumos con código `PROD-xxx`, proveedor, categoría, presentación comercial, factor de conversión, densidad y costo por unidad base. |
| **RF-011** | No Fusión Silenciosa de Variantes | Alto | IMPLEMENTADO | `/ingredientes` · Admin | Conservar variantes de insumos separadas y seccionadas por categoría sin fusionarlas automáticamente sin revisión humana. |
| **RF-012** | Recetas Madre con Contingencia Única | Crítico | IMPLEMENTADO | `/recetas` · Admin | Calcular costo de lote sumando ingredientes, subrecetas, mano de obra y gastos indirectos, aplicando el `%` de contingencia una sola vez sobre el subtotal. |
| **RF-013** | Variantes y Presentaciones Agrupadas | Crítico | IMPLEMENTADO | `/recetas` · Admin | Definir consumo por rendimiento por lote o fracción única del lote y crear cajas/combos que cobran su empaque adicional una sola vez. |
| **RF-014** | Cascada Reactiva sin Afectar Ventas | Crítico | IMPLEMENTADO | `/recetas`, `/ingredientes` · Sistema | Recalcular recetas madre, subrecetas, variantes y presentaciones en orden topológico preservando precios vigentes manuales y ventas históricas. |
| **RF-015** | Subrecetas Reutilizables | Alto | IMPLEMENTADO | `/recetas` · Admin | Anidar subrecetas dentro de recetas madre o presentaciones evitando dependencias circulares. |
| **RF-016** | Historial de Costos y Precios de Receta | Medio | IMPLEMENTADO | `/recetas`, `/actualizacion-precios` · Sistema | Registrar instantáneas en `RecipePriceHistory` indicando motivo (`ingredient_update`, `portal_price_approval`, etc.). |
| **RF-017** | Fórmula de Precio Sugerido (Margen) | Crítico | IMPLEMENTADO | `/costos-precios` · Sistema | Calcular precio sugerido sobre precio de venta mediante $P = \frac{C}{1 - M}$ con validación $0 \le M < 100\%$. |
| **RF-018** | Diferenciación Margen vs Recargo | Alto | IMPLEMENTADO | `/costos-precios` · Admin | Distinguir margen sobre venta de recargo sobre costo $P = C \times (1 + R)$, conservando la referencia comercial del Excel. |
| **RF-019** | Gastos Operativos (Monto y Porcentaje) | Medio | IMPLEMENTADO | `/gastos` · Admin | Registrar egresos diarios por categoría y medio de pago aceptando monto directo o cálculo porcentual sobre un monto base. |
| **RF-020** | Protección Anti-Doble Conteo COGS | Crítico | IMPLEMENTADO | `/gastos`, `/cuadre`, `/precios/asistido` · Sistema | Marcar compras de insumos (`isIngredientPurchase = true` / `"Compra de Insumos"`) para excluirlas del gasto operativo del cuadre y no duplicar COGS. |
| **RF-021** | Conversiones Científicas Exactas | Alto | IMPLEMENTADO | `/conversiones` · Sistema | Soportar conversiones exactas (`1 lb = 453.59237 g`, `1 oz = 28.349523125 g`, `fl_oz`, `ml`, `l`, `taza`, `cda`) y alias de unidades. |
| **RF-022** | Densidad Obligatoria Volumen ↔ Masa | Alto | IMPLEMENTADO | `/conversiones` · Sistema | Exigir densidad específica del ingrediente (`g/ml`) antes de convertir entre unidades de volumen y masa. |
| **RF-023** | Mantenimientos Maestros e IDs Secuenciales | Medio | IMPLEMENTADO | `/mantenimientos` · Admin | Administrar proveedores (`SUP-xxx`), categorías (`CAT-xxx`), unidades y factores con generación secuencial tolerante a huecos. |
| **RF-024** | Inspección XLSX, Importación y Respaldos | Alto | IMPLEMENTADO | `/importar` · Admin | Preservar intacto `data/costos_postres_original.xlsx`, señalar inconsistencias (`#REF!`, harina 5 lb), importar sin duplicados y ejecutar respaldos SQLite/JSON. |
| **RF-025** | Panel Ejecutivo Semanal | Medio | IMPLEMENTADO | `/` · Admin | Mostrar métricas de la semana L-D en curso, ingresos diarios, productos líderes y alertas de revisión. |
| **RF-026** | Actualización de Precios desde Portales RD y Plan B | Crítico | IMPLEMENTADO | `/actualizacion-precios` · Admin | Vincular productos con portales RD, ejecutar consultas SSRF-seguras o Plan B asistido, simular impacto *read-only* y aprobar atómicamente cambios válidos. |

---

## 2. REQUISITOS NO FUNCIONALES (`RNF`)

| ID | Título | Dimensión | Estado | Estándar / Restricción |
| :--- | :--- | :--- | :--- | :--- |
| **RNF-001** | Estándar Triple Capa Cero AI-Slop | Calidad / UX | IMPLEMENTADO | Paleta Crema & Rosa Ciruela (`#FAF8F6`, `#9C4266`, `#3B7865`), 4 estados de UI obligatorios (Loading, Error, Empty, Success) y código sin modos LLM. |
| **RNF-002** | Mobile-First & Responsividad | Usabilidad | IMPLEMENTADO | Vistas adaptables a móvil (`cards` apiladas + despeje inferior `pb-24` / FAB) y escritorio (`tables` con `tabular-nums`). |
| **RNF-003** | Integridad Transaccional SQLite/Prisma | Fiabilidad | IMPLEMENTADO | Transacciones atómicas (`CAS` optimista, *drift check*, sin `$transaction` anidados en SQLite WAL). |
| **RNF-004** | Validación Zero-Trust y Seguridad SSRF | Seguridad | IMPLEMENTADO | Validación Zod en fronteras API, HTTPS obligatorio, bloqueo de IPs privadas/DNS SSRF y degradación limpia ante WAF/CAPTCHA sin evasión. |
| **RNF-005** | Precisión Monetaria RD$ y Exactitud Interna | Finanzas | IMPLEMENTADO | Almacenamiento en centavos enteros `RD$` y conservación de `batchCostExactCents` / `unitTotalCostExactCents` antes del redondeo final. |
| **RNF-006** | Pruebas Automatizadas Zero-State | Verificabilidad | IMPLEMENTADO | Suites independientes sin mutar la BD productiva: `32` pruebas Vitest (`price-adapters`, `price-approval`, `ksweet_domain`) y `18` pruebas de dominio (`scripts/run_domain_tests.mjs`). |
