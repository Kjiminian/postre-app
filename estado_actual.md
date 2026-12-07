# ESTADO ACTUAL — K_SWEET (GEM PROYECTOS SOFTWARE V3.7)

Última actualización: 2026-12-07 (Zona: `America/Santo_Domingo`)

---

## 1. SITUACIÓN ACTUAL Y HITOS ALCANZADOS
- **Gobernanza GEM V3.7:** `AGENTS.md`, `GEM_ESTADO.json` (`tier_default: "auto"`), `DEC-001`–`DEC-005`, `RN-001`–`RN-014`, `RF-001`–`RF-026`, `lecciones.md` (`LES-001`–`LES-003`) y carpetas `docs/fases/` / `docs/evidencias/` alineados con el código real (`FASE_ACTUAL: F04 — LISTA_PARA_PLANIFICAR`).
- **Base de Datos Persistente:** SQLite (`prisma/ksweet.db`) sincronizada con Prisma Schema completo cubriendo los 11 módulos funcionales (incluyendo `PriceSource`, `ProductSourceLink`, `PriceSyncRun`, `PriceUpdateProposal`, `RecipePresentation` topológico y respaldos previos).
- **Preservación del Excel Original:** Archivo histórico respaldado en `data/costos_postres_original.xlsx` con trazabilidad completa (`RF-024`, `RN-008`) señalando inconsistencias (`#REF!`, Harina 5 lb, unidades ambiguas) sin corrección silenciosa.
- **Diseño de Interfaz:** Paleta Crema & Rosa Ciruela (`#FAF8F6`, `#9C4266`, `#831843`, `#302B32`, `#3B7865`), navegación lateral responsive, BottomNav móvil, y los 4 estados Anti-Slop (Loading, Error, Empty, Success).
- **Módulos Implementados (11 rutas UI + APIs):**
  1. `Ventas & Cobranzas` (`/ventas`): Selección de variante o presentación exacta, cobros parciales, abonos y costos/precios históricos congelados.
  2. `Cuadre Semanal (L-D)` (`/cuadre`): Facturado, cobrado, COGS, gastos operativos (excluyendo compras de insumos), arqueo físico y alerta `modifiedAfterClose`.
  3. `Ingredientes & Insumos` (`/ingredientes`): Proveedores, empaques, factor explícito vs conversión estándar, densidad, categorización y cascada reactiva al editar.
  4. `Recetas Madre, Variantes & Subrecetas` (`/recetas`): Contingencia única sobre subtotal, definición única de consumo, presentaciones agrupadas, historial `RecipePriceHistory` y validación Quesillo Redondo (`RD$561.68`).
  5. `Costos y Precios` (`/costos-precios`): Fórmula $P = C / (1 - M)$, diferenciación margen sobre venta vs recargo sobre costo, y simulador.
  6. `Gastos Operativos` (`/gastos`): Registro por monto fijo o porcentaje base y protección anti-duplicidad con `Compra de Insumos` (`RF-020`).
  7. `Conversor de Unidades` (`/conversiones`): `1 lb = 453.59237 g`, `1 oz = 28.349523125 g`, `fl_oz`, exigencia de densidad volumen↔masa y catálogo editable.
  8. `Mantenimientos Maestros` (`/mantenimientos`): Proveedores, categorías, unidades y factores con IDs secuenciales tolerantes a huecos.
  9. `Importación XLSX & Respaldos` (`/importar`): Auditoría de 34 hojas, mapeo, prevención de duplicados y respaldos SQLite/JSON.
  10. `Panel Principal (Dashboard)` (`/`): Métricas semanales L-D reales, ventas por día y alertas de revisión.
  11. `Actualización de Precios` (`/actualizacion-precios`): Portales RD (`La Sirena`, `NTD Ingredientes`, `Empaketería RD`, `Dumé Papelería`) + Plan B asistido, SSRF + degradación `BLOCKED` sin bypass anti-bot, guardrails de empaque, ITBIS RD (`0%`/`16%`/`18%`), simulador *read-only* y aprobación CAS (`159df49`).
- **Suites de Pruebas Automatizadas (última ejecución verificada de cierre `F03`):**
  - `node scripts/run_domain_tests.mjs`: `18/18` pruebas aprobadas (exit code `0`).
  - `vitest run`: `3` archivos (`price-adapters.test.ts`: 12, `price-approval.test.ts`: 5, `ksweet_domain.test.ts`: 15) = `32/32` pruebas aprobadas (exit code `0`).

---

## 2. COMPUERTAS DE AUDITORÍA Y BLOQUEOS
- **Auditoría de Cierre `F03` (P-15, 2026-11-20):**
  - `themis_fiscal_codigo`: **APROBADO (`APROBADA CON OBSERVACIONES`)** — 0 hallazgos bloqueantes (`HAL-001`–`HAL-006` y `OBS-001` resueltos).
  - `themis_auditor_antislop`: **CUMPLIMIENTO APROBADO** — Triple Capa Anti-Slop limpia.
- **Bloqueos Activos:** Ninguno.
