# GOBERNANZA DEL PROYECTO — K_SWEET (GEM V3.7)

Regido por la skill global `gem-v3` (Supervisor humano + Antigravity + auditoría Themis).
* **Stack:** Next.js 14 + TypeScript + Prisma + SQLite + Tailwind CSS + Vitest | **Tipo:** brownfield | **Tier por defecto:** `auto`

## Reglas Locales
* **Tier 0** (`<=5` archivos y `<=120` LOC, sin DDL/auth/pagos/concurrencia/deps): directo + `themis_fast_scan.py` + tests dirigidos.
* **Tier 1** (estándar): plan inline + `themis_fast_scan.py` + `themis_fiscal_codigo` (Hydrogen/`flash`).
* **Tier 2** (DDL/auth/pagos/concurrencia/`DEC`/release): `P-34` + `themis_fiscal_planes` + `themis_fast_scan.py` + `themis_fiscal_codigo` (`inherit`/`pro`) + `themis_auditor_antislop` (`flash`).
* **Invariantes:** No Code First, Anti-Juez-y-Parte, Triple Capa Anti-Slop (`anti-slop-gem`) y `NODE_OPTIONS="-r ./scripts/fix_unc_realpath.js"` al ejecutar Node/Vitest/TSC en shares Windows UNC.

## Fuentes de Verdad Locales
`GEM_ESTADO.json` | `context.md` | `estado_actual.md` | `roadmap.md` | `requisitos.md` | `reglas_negocio.md` | `decisiones.md` | `lecciones.md`

## Comandos
* Instalar: `npm install` | Dev: `npm run dev` | Build: `npm run build`
* Typecheck: `npm run typecheck` (o `node ./node_modules/typescript/bin/tsc --noEmit --incremental false`)
* Tests: `npm test` (`vitest run`, 32 tests) y `node scripts/run_domain_tests.mjs` (18 tests)
