// Especificación única y generadores de plantillas Excel (.xlsx) — K_Sweet (RF-024)
import * as XLSX from "xlsx";

export type ImportKind = "recetas" | "postres";

export interface TemplateColumnSpec {
  name: string;
  required: boolean;
  type: string;
  example: string;
  description: string;
}

export interface TemplateSheetSpec {
  sheetName: string;
  description: string;
  columns: TemplateColumnSpec[];
}

export interface TemplateSpec {
  kind: ImportKind;
  title: string;
  fileName: string;
  sheets: TemplateSheetSpec[];
}

export const RECIPES_TEMPLATE_SPEC: TemplateSpec = {
  kind: "recetas",
  title: "Formato de Carga — Recetas (Madre y Subrecetas)",
  fileName: "plantilla_carga_recetas_ksweet.xlsx",
  sheets: [
    {
      sheetName: "Recetas",
      description: "Una fila por cada receta madre o subreceta (ej. Producción de Brownie, Crema de Mantequilla).",
      columns: [
        { name: "Nombre_Receta", required: true, type: "Texto", example: "Brownie Clásico K_Sweet", description: "Nombre único de la receta." },
        { name: "Tipo", required: false, type: "MOTHER | SUBRECIPE", example: "MOTHER", description: "Por defecto MOTHER (receta base)." },
        { name: "Rendimiento", required: true, type: "Número > 0", example: "15", description: "Cantidad producida por lote." },
        { name: "Unidad_Rendimiento", required: false, type: "Texto", example: "porciones", description: "porciones, unidades, g, ml." },
        { name: "Porcentaje_Gastos_Indirectos", required: false, type: "Número >= 0", example: "30", description: "% gas, luz, agua y gastables." },
        { name: "Porcentaje_Mano_Obra", required: false, type: "Número >= 0", example: "40", description: "% mano de obra sobre ingredientes." },
        { name: "Porcentaje_Margen_Error", required: false, type: "Número 0-100", example: "5", description: "% merma o margen de error." },
        { name: "Costo_Empaque_Lote_RD", required: false, type: "RD$ >= 0", example: "0", description: "Costo de empaque del lote completo." },
        { name: "Margen_Ganancia_Pct", required: false, type: "Número 0-99.9", example: "60", description: "Margen objetivo sobre venta %." },
        { name: "Precio_Venta_Actual_RD", required: false, type: "RD$ >= 0", example: "", description: "Opcional; vacío usa el sugerido." },
        { name: "Notas", required: false, type: "Texto", example: "Hornear a 180 C por 25 min", description: "Observaciones opcionales." },
      ],
    },
    {
      sheetName: "Ingredientes_Receta",
      description: "Una fila por cada ingrediente usado en cada receta. Se enlaza por Nombre_Receta.",
      columns: [
        { name: "Nombre_Receta", required: true, type: "Texto", example: "Brownie Clásico K_Sweet", description: "Debe coincidir con la hoja Recetas." },
        { name: "Ingrediente", required: true, type: "Texto", example: "Harina", description: "Nombre del insumo (ideal igual al catálogo)." },
        { name: "Cantidad", required: true, type: "Número > 0", example: "120", description: "Cantidad usada en el lote." },
        { name: "Unidad", required: true, type: "Texto", example: "g", description: "g, kg, lb, oz, ml, l, taza, cda, unidad." },
        { name: "Costo_Linea_RD", required: false, type: "RD$ >= 0", example: "63.58", description: "Opcional; vacío se calcula del catálogo." },
        { name: "Notas", required: false, type: "Texto", example: "Tamizada", description: "Observación opcional." },
      ],
    },
  ],
};

export const DESSERTS_TEMPLATE_SPEC: TemplateSpec = {
  kind: "postres",
  title: "Formato de Carga — Postres (Presentaciones / Variedades)",
  fileName: "plantilla_carga_postres_ksweet.xlsx",
  sheets: [
    {
      sheetName: "Postres",
      description: "Una fila por cada postre o presentación comercial derivada de una receta madre existente.",
      columns: [
        { name: "Nombre_Postre", required: true, type: "Texto", example: "Caja 12 Brownies San Valentín", description: "Nombre comercial del postre." },
        { name: "Receta_Madre", required: true, type: "Texto", example: "Brownie Clásico K_Sweet", description: "Debe existir previamente en Recetas." },
        { name: "Tamano_Presentacion", required: false, type: "Texto", example: "Caja x 12", description: "Tamaño, calibre o porción." },
        { name: "Cantidad_Receta_Madre", required: true, type: "Número > 0", example: "12", description: "Unidades/porciones de la receta base." },
        { name: "Unidad_Receta_Madre", required: false, type: "Texto", example: "porciones", description: "Unidad consumida de la receta base." },
        { name: "Metodo_Precio", required: false, type: "MARGIN | MARKUP", example: "MARGIN", description: "MARGIN (sobre venta) o MARKUP (recargo)." },
        { name: "Margen_Deseado_Pct", required: false, type: "Número >= 0", example: "45", description: "Porcentaje deseado (MARGIN < 100)." },
        { name: "Precio_Final_RD", required: false, type: "RD$ >= 0", example: "1600", description: "Precio en carta; vacío usa sugerido." },
        { name: "Es_Compuesto", required: false, type: "SI | NO", example: "SI", description: "SI si agrupa varias unidades (ej. caja)." },
        { name: "Notas", required: false, type: "Texto", example: "Incluye lazo y tarjeta", description: "Observaciones opcionales." },
      ],
    },
    {
      sheetName: "Empaques_y_Toppings",
      description: "Empaques, decoraciones o toppings adicionales de cada postre. Se enlaza por Nombre_Postre.",
      columns: [
        { name: "Nombre_Postre", required: true, type: "Texto", example: "Caja 12 Brownies San Valentín", description: "Debe coincidir con la hoja Postres." },
        { name: "Tipo_Extra", required: true, type: "EMPAQUE | TOPPING", example: "EMPAQUE", description: "EMPAQUE (caja, lazo) o TOPPING (crema, grageas)." },
        { name: "Nombre_Extra", required: true, type: "Texto", example: "Caja 8x8", description: "Nombre del empaque o topping." },
        { name: "Cantidad", required: true, type: "Número > 0", example: "1", description: "Cantidad usada por presentación." },
        { name: "Unidad", required: false, type: "Texto", example: "unidad", description: "unidad, g, ml, etc." },
        { name: "Costo_Unitario_RD", required: false, type: "RD$ >= 0", example: "150", description: "Opcional; vacío se busca en catálogo." },
        { name: "Costo_Total_RD", required: false, type: "RD$ >= 0", example: "150", description: "Opcional; vacío = Cantidad × Costo Unitario." },
      ],
    },
  ],
};

function buildInstructionsRows(spec: TemplateSpec): string[][] {
  const rows: string[][] = [
    [spec.title],
    ["Reglas generales de carga para K_Sweet:"],
    ["1. No cambies los nombres de las hojas ni los encabezados de la fila 1."],
    ["2. Los valores monetarios van en pesos dominicanos (RD$), sin símbolo $ (ej: 245.50)."],
    ["3. No incluyas fórmulas rotas (#REF!, #DIV/0!, #VALUE!, #NAME?, #N/A, #NUM!, #NULL!, #SPILL!, #CALC!)."],
    ["4. Si dejas vacío Costo_Linea_RD / Costo_Unitario_RD, el sistema intentará calcularlo usando tu catálogo de Ingredientes."],
    ["5. Las filas de ejemplo pueden editarse o reemplazarse por tus datos reales antes de subir el archivo."],
    [],
    ["Hoja", "Columna", "Obligatoria", "Formato", "Descripción"],
  ];

  for (const sheet of spec.sheets) {
    for (const col of sheet.columns) {
      rows.push([
        sheet.sheetName,
        col.name,
        col.required ? "SÍ" : "NO",
        col.type,
        col.description,
      ]);
    }
  }
  return rows;
}

function autoFitColumns(sheet: XLSX.WorkSheet, widths: number[]) {
  sheet["!cols"] = widths.map((wch) => ({ wch }));
}

export function buildRecipesTemplateBuffer(): Buffer {
  const wb = XLSX.utils.book_new();

  const recipesRows = [
    RECIPES_TEMPLATE_SPEC.sheets[0].columns.map((c) => c.name),
    ["Brownie Clásico K_Sweet", "MOTHER", 15, "porciones", 30, 40, 5, 0, 60, "", "Ejemplo de receta madre"],
    ["Crema de Dulce de Leche", "SUBRECIPE", 500, "g", 10, 20, 0, 0, 45, "", "Ejemplo de subreceta para rellenos"],
  ];
  const wsRecipes = XLSX.utils.aoa_to_sheet(recipesRows);
  autoFitColumns(wsRecipes, [28, 13, 13, 18, 26, 22, 22, 22, 18, 20, 32]);
  XLSX.utils.book_append_sheet(wb, wsRecipes, "Recetas");

  const ingRows = [
    RECIPES_TEMPLATE_SPEC.sheets[1].columns.map((c) => c.name),
    ["Brownie Clásico K_Sweet", "Harina", 120, "g", 63.58, "Tamizada"],
    ["Brownie Clásico K_Sweet", "Mantequilla", 200, "g", 43.65, "Sin sal"],
    ["Brownie Clásico K_Sweet", "Huevos", 6, "unidad", 50, ""],
    ["Crema de Dulce de Leche", "Dulce de leche", 500, "g", "", "Vacío se calcula desde catálogo si existe"],
  ];
  const wsIng = XLSX.utils.aoa_to_sheet(ingRows);
  autoFitColumns(wsIng, [28, 24, 12, 12, 16, 36]);
  XLSX.utils.book_append_sheet(wb, wsIng, "Ingredientes_Receta");

  const wsGuide = XLSX.utils.aoa_to_sheet(buildInstructionsRows(RECIPES_TEMPLATE_SPEC));
  autoFitColumns(wsGuide, [22, 28, 12, 20, 58]);
  XLSX.utils.book_append_sheet(wb, wsGuide, "Instrucciones");

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export function buildDessertsTemplateBuffer(): Buffer {
  const wb = XLSX.utils.book_new();

  const dessertsRows = [
    DESSERTS_TEMPLATE_SPEC.sheets[0].columns.map((c) => c.name),
    [
      "Caja 12 Brownies San Valentín",
      "Brownie Clásico K_Sweet",
      "Caja x 12",
      12,
      "porciones",
      "MARGIN",
      45,
      1600,
      "SI",
      "Ejemplo de presentación compuesta",
    ],
    [
      "Brownie Individual con Topping",
      "Brownie Clásico K_Sweet",
      "1 porción",
      1,
      "porciones",
      "MARGIN",
      40,
      "",
      "NO",
      "Precio final vacío usa el sugerido",
    ],
  ];
  const wsDesserts = XLSX.utils.aoa_to_sheet(dessertsRows);
  autoFitColumns(wsDesserts, [30, 26, 18, 20, 18, 14, 18, 16, 14, 34]);
  XLSX.utils.book_append_sheet(wb, wsDesserts, "Postres");

  const extrasRows = [
    DESSERTS_TEMPLATE_SPEC.sheets[1].columns.map((c) => c.name),
    ["Caja 12 Brownies San Valentín", "EMPAQUE", "Caja 8x8", 1, "unidad", 150, 150],
    ["Caja 12 Brownies San Valentín", "EMPAQUE", "Capacillo", 12, "unidad", 0.3, 3.6],
    ["Caja 12 Brownies San Valentín", "TOPPING", "Dulce de leche", 50, "g", "", ""],
    ["Brownie Individual con Topping", "EMPAQUE", "Capacillo", 1, "unidad", 0.3, 0.3],
    ["Brownie Individual con Topping", "TOPPING", "Grageas", 10, "g", "", ""],
  ];
  const wsExtras = XLSX.utils.aoa_to_sheet(extrasRows);
  autoFitColumns(wsExtras, [30, 14, 22, 12, 12, 18, 16]);
  XLSX.utils.book_append_sheet(wb, wsExtras, "Empaques_y_Toppings");

  const wsGuide = XLSX.utils.aoa_to_sheet(buildInstructionsRows(DESSERTS_TEMPLATE_SPEC));
  autoFitColumns(wsGuide, [22, 26, 12, 20, 58]);
  XLSX.utils.book_append_sheet(wb, wsGuide, "Instrucciones");

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
