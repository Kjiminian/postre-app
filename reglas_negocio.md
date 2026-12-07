# CATÁLOGO DE REGLAS DE NEGOCIO — K_SWEET (`postres-app`)

Fuente canónica de políticas, fórmulas e invariantes (`RN-xxx`) bajo **GEM V3 (P-05)**.

---

### RN-001: Precisión Monetaria en Centavos RD$
* **Categoría:** Finanzas | **Estado:** VIGENTE
* **Fórmula:** `SI` se registra o calcula cualquier monto en `RD$` `ENTONCES` se almacena como entero en centavos (`Math.round(rd * 100)`), conservando precisión flotante interna (`batchCostExactCents`, `unitTotalCostExactCents`) al dividir lotes entre `N` porciones `A MENOS QUE` se trate de visualización o cierre contable final.

### RN-002: Ventana Semanal Lunes a Domingo (Santo Domingo)
* **Categoría:** Operación | **Estado:** VIGENTE
* **Fórmula:** `SI` se calculan totales semanales, dashboard o arqueos `ENTONCES` los límites corresponden exactamente de Lunes `00:00:00` a Domingo `23:59:59.999` en zona horaria `America/Santo_Domingo`.

### RN-003: Inmutabilidad de Ventas Históricas y Cuadres Cerrados
* **Categoría:** Integridad Contable | **Estado:** VIGENTE
* **Fórmula:** `SI` se aprueba un cambio de costo/precio de insumo, receta o presentación `ENTONCES` nunca se alteran `Sale`, `SaleItem`, `Payment` ni `WeeklyClose` históricos; cualquier modificación explícita de venta en una semana ya cerrada activa `modifiedAfterClose = true`.

### RN-004: Separación de Variantes de Insumos y No Fusión Silenciosa
* **Categoría:** Inventario | **Estado:** VIGENTE
* **Fórmula:** `SI` existen presentaciones o marcas distintas de un insumo (ej. importadas del Excel o de portales) `ENTONCES` se mantienen como registros separados sin fusionarse automáticamente sin confirmación explícita del Supervisor.

### RN-005: Compatibilidad de Unidades y Densidad Obligatoria
* **Categoría:** Conversiones | **Estado:** VIGENTE
* **Fórmula:** `SI` se convierte entre masa (`g`, `kg`, `lb`, `oz`) y volumen (`ml`, `l`, `fl_oz`, `taza`, `cda`) `ENTONCES` se exige una densidad específica positiva (`g/ml`) del ingrediente `A MENOS QUE` ambas unidades pertenezcan a la misma magnitud física o exista un factor de conversión explícito del catálogo.

### RN-006: Margen sobre Venta vs Recargo sobre Costo
* **Categoría:** Precios | **Estado:** VIGENTE
* **Fórmula:** `SI` el método es margen sobre venta `MARGIN` `ENTONCES` $P = \lceil C / (1 - M) \rceil$ con $0 \le M < 100\%$; `SI` el método es recargo sobre costo `MARKUP` `ENTONCES` $P = \lceil C \times (1 + R) \rceil$; el precio de referencia comercial del Excel (ej. `RD$786.36` con `40%` de recargo sobre `RD$561.68`) se conserva separado del costo base sin contingencia.

### RN-007: Protección Anti-Doble Conteo en Gastos Operativos
* **Categoría:** Contabilidad | **Estado:** VIGENTE
* **Fórmula:** `SI` un gasto operativo corresponde a compra de insumos (`isIngredientPurchase = true` o categoría `"Compra de Insumos"`) `ENTONCES` queda excluido de la deducción operativa del Cuadre Semanal para no restar dos veces el costo ya absorbido vía COGS de recetas vendidas.

### RN-008: Trazabilidad Intacta del Excel Histórico
* **Categoría:** Auditoría Excel | **Estado:** VIGENTE
* **Fórmula:** `SI` se inspecciona o importa desde `data/costos_postres_original.xlsx` `ENTONCES` se preservan las inconsistencias originales (`#REF!`, multiplicación errónea de Harina 5 lb, celdas vacías) señalándolas para revisión humana y evitando duplicados en re-importaciones.

### RN-009: Costeo de Receta Madre, Contingencia Única y Definición Única de Consumo
* **Categoría:** Producción | **Estado:** VIGENTE
* **Fórmula:** `SI` se costea una receta madre `ENTONCES` la contingencia editable se aplica una sola vez sobre `(ingredientes + indirectos + mano de obra + empaque de lote)`; cada variante define su consumo mediante una única modalidad (`YIELD_PER_BATCH` o `BATCH_FRACTION`), y las presentaciones agrupadas suman el empaque adicional una sola vez por presentación.

### RN-010: Preservación del Precio de Venta Vigente Manual
* **Categoría:** Precios | **Estado:** VIGENTE
* **Fórmula:** `SI` cambia el costo de un ingrediente o receta madre en cascada `ENTONCES` se recalculan costos y `suggestedPriceCents` siguiendo orden topológico (sin `$transaction` anidados en SQLite), manteniendo intactos `Recipe.currentPriceCents` y `RecipePresentation.finalPriceCents` fijados manualmente por el usuario.

### RN-011: Seguridad SSRF y Política Anti-WAF/CAPTCHA en Portales
* **Categoría:** Seguridad | **Estado:** VIGENTE
* **Fórmula:** `SI` se consulta un portal externo `ENTONCES` se exige protocolo `https:`, dominio autorizado de la fuente, verificación DNS anti-IP privada/reservada (`RFC1918`, loopback, `[::1]`, `fe80::/10`), máx. 3 redirecciones manuales verificadas y tope de `2 MB`; ante HTTP `403`/`429` o challenges Cloudflare/CAPTCHA se degrada a estado `BLOCKED` derivando al Plan B sin intentos de evasión.

### RN-012: Guardrails de Empaque, ITBIS RD y Aprobación Atómica CAS
* **Categoría:** Aprobación de Precios | **Estado:** VIGENTE
* **Fórmula:** `SI` una propuesta difiere de empaque (`PACK_MISMATCH`) `ENTONCES` no puede aprobarse bajo `STRICT_SAME_PACK` sino eligiendo `REBASE_UNIT_COST` o `ADOPT_SOURCE_PACK` (limpiando `factorId` legado si cambia la unidad); la aprobación ejecuta bloqueo optimista CAS (`PENDING -> APPROVED`), *drift check* contra `Ingredient.updatedAt`, expiración de propuestas competidoras e inserción en `RecipePriceHistory` con `reason = "portal_price_approval"`, tras aplicar ITBIS RD (`0%`, `16%` o `18%`).

### RN-013: Códigos Secuenciales Legibles Tolerantes a Huecos
* **Categoría:** Datos | **Estado:** VIGENTE
* **Fórmula:** `SI` se crea un producto (`PROD-`), proveedor (`SUP-`), categoría (`CAT-`) o propuesta (`PRP-`) `ENTONCES` el generador calcula `max(código numérico existente) + 1` en formato 3 dígitos evitando colisiones cuando existan registros eliminados o saltos en la secuencia.

### RN-014: Validación Empírica Canónica del Quesillo Redondo
* **Categoría:** Regresión Matemática | **Estado:** VIGENTE
* **Fórmula:** `SI` se evalúa la receta madre `"Producción de Quesillo Redondo"` `ENTONCES` su costo de lote sin contingencia es `RD$561.68` (`56168` centavos), sus variantes derivan exactamente `1/8` (`RD$70.21`), `1/2` (`RD$280.84`) y `1/15` (`RD$37.45`, manteniendo suma interna exacta `15 × base = RD$561.68`), y al variar el rendimiento de minis de `15` a `18` se actualizan únicamente los minis y su caja agrupada sin alterar la receta madre ni las demás variantes.
