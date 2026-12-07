# REGISTRO DE LECCIONES Y TRAMPAS TÉCNICAS — K_SWEET (`LES-xxx`)

Memoria operativa de incidentes resueltos bajo **GEM V3.7** para evitar regresiones en ejecuciones futuras y alimentar el briefing automático de `gem_state.py`.

---

### LES-001: Wrapper `fix_unc_realpath.js` en shares de red Windows UNC con Node v22 y Vitest
* **Estado:** VIGENTE | **Fecha:** 2026-11-20
* **Archivos/Modulos:** `scripts/fix_unc_realpath.js, vitest.config.ts, package.json`
* **Síntoma:** Al ejecutar `vitest`, `tsc` o `next` desde un recurso compartido Windows UNC (`Z:\Documents\K\postres-app`), Node v22 lanza `EPERM` en `realpathSync` o Vite falla con `TypeError: fs.realpathSync.native is not a function` en `windowsMappedRealpathSync`.
* **Solución:** Ejecutar Node/Vitest/TSC con `NODE_OPTIONS="-r Z:\Documents\K\postres-app\scripts\fix_unc_realpath.js"` y capturar `originalNative = originalRealpathSync.native` **antes** de sobrescribir `fs.realpathSync`, reasignando `.native` en la función parcheada.

### LES-002: Ubicación real del cliente Prisma generado (`@/generated/client`) y BD SQLite (`prisma/ksweet.db`)
* **Estado:** VIGENTE | **Fecha:** 2026-11-20
* **Archivos/Modulos:** `src/lib/prisma.ts, prisma/schema.prisma, src/lib/services/__tests__/price-approval.test.ts`
* **Síntoma:** Importar `PrismaClient` desde `@prisma/client` falla en `tsc` (`TS2305`) y asumir `data/ksweet.db` provoca `ENOENT` en pruebas aisladas.
* **Solución:** Importar `PrismaClient` desde `@/generated/client` y referenciar siempre `prisma/ksweet.db` (copiando también `-wal` y `-shm` si existen en tests aislados sobre `os.tmpdir()`). Nunca correr `prisma generate` mientras el dev server de Next.js siga activo en Windows.

### LES-003: Prohibición de `$transaction` anidados en SQLite WAL y ciclos en `useCallback`
* **Estado:** VIGENTE | **Fecha:** 2026-11-20
* **Archivos/Modulos:** `src/lib/services/presentations.ts, src/lib/services/price-approval.ts, src/app/actualizacion-precios/page.tsx`
* **Síntoma:** Abrir un `prisma.$transaction` interno dentro de otro bloquea SQLite; incluir estados seleccionados (`syncSourceId`, etc.) en las dependencias de `useCallback(loadAll)` provoca doble fetch y spinner al cambiar `<select>`.
* **Solución:** Exponer helpers `*InTx(tx, ...)` para composición dentro de una única transacción externa y usar actualizadores funcionales (`setState(prev => prev || defaultVal)`) manteniendo `useCallback(..., [])`.
