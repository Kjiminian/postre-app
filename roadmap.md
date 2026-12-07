# ROADMAP DEL PROYECTO — K_SWEET (`postres-app`)

Descomposición en fases y rebanadas verticales de extremo a extremo bajo **GEM V3.7 (P-09 / P-22)**.

---

## 1. RESUMEN DE FASES

| Fase | Nombre | Objetivo Central | Estado | Dictamen / Evidencia |
| :---: | :--- | :--- | :---: | :--- |
| **F00** | Concepción, Requisitos y Arquitectura | Descubrimiento inicial, stack (`DEC-001`..`DEC-003`) y base de gobernanza. | **COMPLETADA** | `APROBADA` (2026-11-11) |
| **F01** | Núcleo Administrativo, XLSX y Recetas | Esquema SQLite/Prisma, ventas, cuadre L-D, ingredientes, conversiones, importación XLSX y dashboard (`/`, `/ventas`, `/cuadre`, `/ingredientes`, `/recetas`, `/costos-precios`, `/gastos`, `/conversiones`, `/importar`). | **COMPLETADA** | `APROBADA` (2026-11-13 · commits `15c8b89`, `16adf6e`) |
| **F02** | Recetas Madre, Variantes, Gastos % y Mantenimientos | Recetas madre con contingencia única, variantes por rendimiento/fracción, presentaciones agrupadas (validación Quesillo Redondo `RD$561.68`), gastos en `%` y módulo `/mantenimientos`. | **COMPLETADA** | `APROBADA` (2026-11-20 · commits `3e7a410`, `e9433b9`, `9c3529b`) |
| **F03** | Actualización de Precios desde Portales RD y Plan B | Consulta segura SSRF a portales RD + Plan B asistido (`/actualizacion-precios`), ITBIS RD, guardrails de empaque, simulador *read-only* y aprobación CAS transaccional (`DEC-004`). | **COMPLETADA** | `APROBADA CON OBSERVACIONES` (2026-11-20 · commit `159df49`, [cierre F03](docs/fases/F03/cierre.md)) |
| **F04** | Evolución y Mejora Continua bajo GEM V3.7 | Nueva evolución, optimización o mantenimiento priorizado por el Supervisor bajo `tier_default: "auto"` (`DEC-005`). | **LISTA PARA PLANIFICAR** | Pendiente de alcance |
