# CONTEXTO DEL PROYECTO — K_SWEET (REPÚBLICA DOMINICANA)

## 1. IDENTIDAD DEL PROYECTO
* **Nombre:** K_Sweet (`ksweet-app`)
* **Ubicación:** Santiago, República Dominicana
* **Zona Horaria:** `America/Santo_Domingo`
* **Moneda Oficial:** Pesos Dominicanos (`RD$` / `DOP`)
* **Metodología:** GEM PROYECTOS SOFTWARE V3.7 + THEMIS
* **Tipología:** Brownfield Activo (Evolución desde Greenfield + Migración Excel)
* **Versión:** v1.1.0
* **Supervisor:** Katherine Jiminian
* **Antigravity Multi-Agente:** Arquitecto + Fiscal Themis + Ejecutor

---

## 2. RESUMEN EJECUTIVO

### ¿Qué es?
Una aplicación web integral de gestión técnica y comercial para **K_Sweet**, obrador de repostería artesanal en Santiago, República Dominicana. Integra en una única plataforma modular: control de ventas con cobros parciales, arqueo y cuadre semanal de caja (Lunes a Domingo), costeo riguroso de recetas y subrecetas, inventario de insumos/ingredientes con empaques y proveedores, fijación científica de precios con diferenciación entre margen sobre venta y markup sobre costo, registro de gastos operativos sin duplicar costos, calculadora y conversiones de unidades gastronómicas con densidad, e inspección/importación con trazabilidad del archivo histórico «costos postres calciulos totales 2.xlsx».

### ¿Qué problema resuelve?
Sustituye la gestión dispersa e insegura en hojas de cálculo propensas a errores de fórmulas (como referencias circulares, celdas `#REF!`, y mezclas de unidades de masa y volumen) por un sistema centralizado, persistente y transaccional que asegura la rentabilidad real de cada postre, evita la pérdida de cobros y garantiza que los costos históricos no se alteren retroactivamente.

### ¿Quién lo utiliza?
* **Katherine Jiminian / Administrador:** Propietaria y repostera jefa encargada de registrar recetas, verificar compras de insumos, registrar ventas y cuadrar la caja semanal.
* **Equipo de Operación / Taller:** Consulta de fichas técnicas de recetas, porciones y equivalencias.

### Sistema de Diseño y Estética Anti-Slop
* **Paleta Cromática:** Crema cálido (`#FAF8F6`, `#F8EAF0`), Ciruela/Bordeaux suave (`#9C4266`, `#831843`), Tinta oscura (`#302B32`) y Verde salvia para éxitos (`#3B7865`). Cero gradientes IA violeta-azul cliché.
* **Layout:** Navegación lateral estructurada (sidebar responsiva), cabecera con fecha y zona horaria local, y paneles limpios de tarjetas con contraste óptimo.

---

## 3. LOS 11 MÓDULOS DE INGENIERÍA

1. **Ventas (`/ventas`):** Registro transaccional (fecha, producto/variante/presentación agrupada, cliente, cantidad, precio vigente cargado y congelado, importe, costo histórico, medio de pago, monto cobrado, saldo pendiente). Agrupaciones por fecha y producto. Prohibición de convertir cotizaciones en ventas.
2. **Cuadre Semanal Lunes a Domingo (`/cuadre`):** Facturado, cobrado, pendiente, costo de lo vendido (COGS), gastos operativos excluyendo doble conteo de compras de insumos y resultado neto. Arqueo de efectivo con fondo inicial, efectivo esperado, contado y alerta `modifiedAfterClose`.
3. **Ingredientes e Insumos (`/ingredientes`):** Catálogo de insumos y empaques con código secuencial (`PROD-xxx`), proveedor (`SUP-xxx`), categoría (`CAT-xxx`), precio de empaque, factor explícito o conversión estándar, densidad y recálculo en cascada al editar. Prohibición de fusionar variantes sin revisión humana.
4. **Recetas Madre, Variantes y Presentaciones (`/recetas`):** Recetas madre con ingredientes, subrecetas, mano de obra, gastos indirectos y contingencia única sobre el subtotal; variantes individuales por rendimiento o fracción de lote y presentaciones agrupadas (ej. cajas) con ordenamiento topológico e historial `RecipePriceHistory` sin alterar ventas pasadas.
5. **Costos y Precios (`/costos-precios`):** Costo exacto de lote, costo unitario, precio sugerido con margen sobre venta $P = \frac{C}{1 - M}$ y recargo sobre costo $P = C \times (1 + R)$, precio de venta vigente manual y simulador de rentabilidad.
6. **Gastos Operativos (`/gastos`):** Registro de egresos por fecha, categoría, monto fijo o porcentaje sobre monto base y medio de pago, evitando duplicar insumos ya contabilizados en COGS (`isIngredientPurchase`).
7. **Conversiones y Densidad (`/conversiones`):** Conversiones científicas exactas (`g`, `kg`, `lb`, `oz`, `ml`, `l`, `fl_oz`, `taza`, `cda`), exigencia de densidad específica para cruzar volumen y masa, y catálogo editable de equivalencias del Excel.
8. **Mantenimientos Maestros (`/mantenimientos`):** Gestión centralizada de proveedores, categorías de productos y gastos, unidades de medida y factores de conversión con códigos secuenciales tolerantes a huecos.
9. **Importación XLSX/CSV e Inspección Excel (`/importar`):** Visualizador con coordenadas de las 34 hojas del Excel original («costos postres calciulos totales 2.xlsx»), prevención de duplicados, importación controlada y respaldos SQLite/JSON.
10. **Panel Principal / Dashboard (`/`):** Métricas semanales L-D reales, tendencias diarias, postres más vendidos y alertas de recetas pendientes de revisión.
11. **Actualización de Precios desde Portales RD & Plan B (`/actualizacion-precios`):** Consulta SSRF-segura a fuentes RD (`La Sirena`, `NTD Ingredientes`, `Empaketería RD`, `Dumé Papelería`) + Carga Asistida Plan B (WhatsApp/CSV/facturas) con guardrails de empaque, ITBIS RD (`0%`/`16%`/`18%`), simulador de impacto *read-only* y aprobación atómica CAS sin alterar ventas pasadas ni precios vigentes manuales.

---

## 4. AUDITORÍA FORENSE DEL EXCEL ORIGINAL
El libro «costos postres calciulos totales 2.xlsx» cuenta con 34 hojas que han sido conservadas íntegramente con sus coordenadas, valores y fórmulas:
* **Inconsistencias Detectadas (Preservadas sin corrección silenciosa):**
  1. *Fórmulas rotas `#REF!`* en la hoja `Cheesecake` (filas 47 a 51 y 62) por eliminación de filas originales.
  2. *Error en cantidad de Harina:* En `Producto precios` fila 8, paquete dice 5 Libras pero en columna E se multiplicó por 453g en lugar de 2,267.96g, alterando el precio unitario en las fórmulas hijas.
  3. *Mezcla de criterios de margen:* Algunas recetas usan porcentaje como markup sobre ingredientes (`SUM * %`), mientras otras aplican porcentajes acumulados sobre subtotales.
  4. *Referencias a columnas vacías:* Celdas como `='Producto precios'!L66` o `='Producto precios'!G62`.
  5. *Unidades ambiguas:* "unidad según Excel", "palitos", "mm", "framos".
* **Política de Migración:** Todas las recetas importadas desde el Excel quedan marcadas con la bandera `review: true` (Borrador por revisar) y no como costos finales aprobados.
