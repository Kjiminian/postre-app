# ESTADO ACTUAL — K_SWEET (GEM PROYECTOS SOFTWARE V3.0)

Última actualización: 29 de diciembre de 2026 (Zona: `America/Santo_Domingo`)

---

## 1. ESTADO OPERATIVO VERIFICADO
- **Gobernanza GEM V3:** `AGENTS.md`, `GEM_ESTADO.json` (`tier_default: "auto"`) y compuertas Themis operativas.
- **Servidor local:** Activo en `http://localhost:3000` (HTTP `200` verificado en `/`, `/gastos`, `/contabilidad`, `/cuadre`, `/api/proveedores`, `/api/ingredientes`, `/api/gastos`, `/api/contabilidad`).
- **Compilación y Pruebas:**
  - `npx tsc --noEmit` -> `exit code 0`.
  - `node scripts/run_domain_tests.mjs` -> `18/18 PASS` (`exit code 0`).
  - `npx vitest run` -> `37/37 PASS` (`exit code 0`: `quotes-invoice-lifecycle.test.ts` 3, `sales-txt-export.test.ts` 4, `excel-import.test.ts` 7, `receipt-and-storage.test.ts` 8, `ksweet_domain.test.ts` 15).
  - Verificación Regla No Eliminación de Facturas (`/cotizaciones`): `DeleteInvoiceModal.tsx` y `deleteInvoiceAtomic` eliminados (`NONE` refs); `DELETE /api/cotizaciones?id=...` y `?mode=DELETE_ALL` responden `409` sobre `FAC-0001`; `PAGE_HAS_ELIMINAR_FACTURA: false`.
  - Verificación `/ventas` Exportar TXT: `HTTP 200` (`HAS_EXPORT_BTN=True`), `themis_fast_scan.py` `0` hallazgos `CRITICO`/`ALTO`.
  - Pruebas E2E en vivo Carga Excel (Recetas y Postres): `PASS` (`xlsx@0.20.3`, HTTP `200` en `/importar`, plantillas `recetas`/`postres` y respaldo JSON; `.zip -> 400`, `#REF! commit -> 400`, `SKIP` sin nuevos -> `400` sin `ImportSession`, cascada `PRE-002` `totalCostCents: 4000` preservando `finalPriceCents: 50000`, limpieza `recipes: 64, pres: 169, sessions: 0`).
  - Pruebas E2E en vivo Cargar Factura OCR: `PASS` (imagen PNG sintética dominicana leída con WinRT OCR local, proveedor `"La Sirena"`, fecha `2026-12-28`, total `RD$ 595.00`, separación `INGREDIENT`/`UTENSIL`, rechazo `400` a SVG disfrazado y path traversal, `400` a `ingredientId` en `OPERATIONAL`, headers `CSP: sandbox` / `inline` / `nosniff`, `CREATE_BATCH` con delta `RF-020` exacto y limpieza automática de imagen huérfana al borrar última referencia).
  - Pruebas E2E en vivo Cotización → Factura: `PASS` (`DRAFT -> SENT -> APPROVED`, factura `FAC-XXXX` y `Sale` con costo congelado `RF-014`, concurrencia `[200, 200]` idempotente, bloqueos `409` en `CANCELLED -> APPROVED` y mutaciones de factura/venta vinculada, `400` en descuento excesivo/fecha rollover `T`, `404` en `customerId` inexistente, limpieza confirmada `quotes: 1, sales: 13`).
  - `themis_fast_scan.py`: `0` hallazgos `CRITICO`/`ALTO` en `src/app/`, `src/lib/` y `src/components/` (`11` avisos en runtime generado por Prisma y `1` en `prisma/seed.ts:72`).
  - Pruebas en vivo HTTP/CRUD/abuso: `PASS` (`400` JSON inválido, fecha `2026-02-31`, rango invertido y `updateCatalogPrice` en `OPERATIONAL`; `404` FK inexistentes en `POST`/`PUT` y `DELETE`; `409` categoría duplicada case-insensitive; delta `RF-020` exacto en `/api/contabilidad` con limpieza verificada).
- **Datos actuales en `prisma/ksweet.db` (verificados en vivo el 2026-12-21):**
  - `12` suplidores
  - `221` ingredientes/insumos (`89` con `referenceSize`)
  - `64` recetas (`45` madre, `19` subrecetas, con `errorMarginPercent`)
  - `169` variedades / presentaciones derivadas
  - `13` ventas (`SALE: 13`) — *nota: difiere del total histórico importado previamente (`514`); revisar si fue intencional o si se desea re-importar `Ventas_2025.xlsx`.*
  - `1` cotización (`COT-0001` — Fabiola)

## 2. MÓDULOS ACTIVOS
1. **Panel Principal** (`/`) — KPIs reales, alertas y evolución mensual.
2. **Ventas & Cobros** (`/ventas`) — Carrito multi-producto, envíos, descuentos, regalos/consumo, abonos y botón **Exportar TXT** (ventas visibles resumidas por cliente, productos y totales en UTF-8 BOM + CRLF).
3. **Cotizaciones & Facturación** (`/cotizaciones`) — Cambio de estados (`Borrador`, `Enviada`, `Aprobada → Factura`, `Rechazada`), revisión/edición previa antes de emitir factura final (**"Editar antes"** / **"Facturar"** / **"Solo guardar cotización"**), ciclo de vida de facturas (**`Generada`**, **`Anulada`**, **`Devuelta`**) sincronizado atómicamente con `/ventas` (y `weeklyClose` cerrado), impresión segura y **bloqueo `409` total contra eliminación de facturas** (las facturas emitidas solo pueden anularse o marcarse devueltas; las cotizaciones no facturadas sí admiten cancelación).
4. **Cuadre Semanal (L-D)** (`/cuadre`) — Arqueo de efectivo, separación de COGS y bloqueo `409` post-cierre.
5. **Ingredientes & Insumos** (`/ingredientes`) — Catálogo de `Producto precios` con casilla editable `Referencia / Tamaño`.
6. **Suplidores** (`/suplidores`) — Directorio CRUD con prevención de duplicados e insumos asociados.
7. **Recetas Madre & Variedades** (`/recetas`) — Editor completo de ingredientes/márgenes/margen de error y subrecetas derivadas estilo hoja `Brownie`.
8. **Costos y Precios** (`/costos-precios`) — Simulador `P = C / (1 - M)` y Markup.
9. **Gastos y Compras** (`/gastos`) — Registro CRUD de compras de ingredientes, utensilios/equipos, empaques y gastos operativos con vínculo a `/api/proveedores` y catálogo (`/api/ingredientes`), opción **"Cargar Factura"** con OCR nativo local (y soporte opcional Gemini Vision), guardado en lote atómico (`CREATE_BATCH`), visor seguro de la imagen adjunta, cálculo automático `cantidad × precio unitario` y actualización opcional del precio de referencia en catálogo.
10. **Contabilidad: Gastos y Ganancias** (`/contabilidad`) — Comparativa por período entre rentabilidad contable (sin duplicar insumos contra COGS) y flujo real de caja, distribución por tipo/categoría, mayores compras, evolución mensual y veredicto de factibilidad con punto de equilibrio.
11. **Conversor de Unidades** (`/conversiones`).
12. **Carga de Excel: Recetas y Postres** (`/importar`) — Descarga de plantillas oficiales `.xlsx` (`Recetas` y `Postres`), guía visual de columnas, carga real con vista previa, validación de errores de fórmula y unidades, manejo explícito `SKIP`/`UPDATE` con cascada `PRE-002` y respaldo JSON completo (sin `users`).
13. **Centro de Mantenimientos** (`/mantenimientos`).

## 3. COMPUERTAS DE AUDITORÍA
- Entrega Ciclo de Vida Facturas en Cotizaciones (GEM V3 Tier 2 — 2026-12-29): **APROBADA** por `themis_fiscal_codigo` y `themis_auditor_antislop` (`APROBADO CON OBSERVACIONES`, `0` `CRÍTICO` / `0` `ALTO`; corregidos TOCTOU/sync `PUT`/`DELETE /api/ventas`, guarda anti-carrera `deleteMany` en pagos, error inline en `QuotePreviewModal`, `?mode=` vacío `400`, `formatDOP` y accesibilidad de modales).
- Entrega Exportar TXT Ventas por Cliente (GEM V3 Tier 1 — 2026-12-29): **APROBADA** por `themis_fiscal_codigo` (`APROBADO CON OBSERVACIONES`, 0 `CRÍTICO` / 0 `ALTO`).
- Entrega Carga de Excel Recetas y Postres (GEM V3 Tier 2, Ronda 2 — 2026-12-28): **APROBADA** por `themis_fiscal_codigo` (`APROBADO CON OBSERVACIONES`, 0 `CRÍTICO` / 0 `ALTO`) y `themis_auditor_antislop` (`APROBADO / LIMPIO`). `xlsx` parcheado a `0.20.3`.
- Entrega Cargar Factura OCR en Gastos (GEM V3 Tier 2, Ronda 2 — 2026-12-28): **APROBADA** por `themis_fiscal_codigo` (`APROBADO CON OBSERVACIONES`, 0 `CRÍTICO` / 0 `ALTO` / 0 `MEDIO` bloqueantes) y `themis_auditor_antislop` (`APROBADO / LIMPIO`).
- Entrega Cotizaciones → Factura (GEM V3 Tier 2, Ronda 2 — 2026-12-28): **APROBADA** por `themis_fiscal_codigo` (`APROBADO CON OBSERVACIONES`, 0 `CRÍTICO` / 0 `ALTO`) y `themis_auditor_antislop` (`APROBADO / LIMPIO`).
- Entrega Gastos y Compras + Contabilidad (GEM V3 Tier 2, Ronda 2): **APROBADA** por `themis_fiscal_codigo` (`APROBADO CON OBSERVACIONES`, 0 `CRÍTICO` / 0 `ALTO`) y `themis_auditor_antislop` (`APROBADO / LIMPIO`).
