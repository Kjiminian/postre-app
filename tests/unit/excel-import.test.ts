import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import {
  buildDessertsTemplateBuffer,
  buildRecipesTemplateBuffer,
} from "@/lib/services/excel-templates";
import {
  isValidExcelBuffer,
  normalizeUnitAlias,
  parseDessertsWorkbook,
  parseRecipesWorkbook,
} from "@/lib/services/excel-import";

describe("excel-templates & excel-import (módulos productivos)", () => {
  it("genera plantillas .xlsx válidas para Recetas y Postres", () => {
    const recBuf = buildRecipesTemplateBuffer();
    const desBuf = buildDessertsTemplateBuffer();
    expect(isValidExcelBuffer(recBuf)).toBe(true);
    expect(isValidExcelBuffer(desBuf)).toBe(true);
    expect(isValidExcelBuffer(Buffer.from("no soy un excel"))).toBe(false);
  });

  it("normaliza alias y mayúsculas de unidades correctamente", () => {
    expect(normalizeUnitAlias("G")).toBe("g");
    expect(normalizeUnitAlias("grs")).toBe("g");
    expect(normalizeUnitAlias("LBS")).toBe("lb");
    expect(normalizeUnitAlias("Litros")).toBe("l");
    expect(normalizeUnitAlias("Porciones")).toBe("porcion");
  });

  it("parsea la plantilla oficial de Recetas con costos e ingredientes", () => {
    const buffer = buildRecipesTemplateBuffer();
    const parsed = parseRecipesWorkbook(buffer, {
      ingredients: [
        { id: "ing-ddl", name: "Dulce de leche", packageUnit: "g", baseUnit: "g", costPerBaseUnit: 0.65, density: null },
      ],
      existingRecipes: [],
    });

    expect(parsed.summary.total).toBe(2);
    expect(parsed.summary.errorCount).toBe(0);
    expect(parsed.summary.createCount).toBe(2);
    expect(parsed.rows[0].ingredients).toHaveLength(3);
    expect(parsed.rows[1].ingredients[0].costCents).toBe(32500);
    expect(parsed.rows[1].ingredients[0].autoPriced).toBe(true);
  });

  it("detecta #REF!, #NUM!, cell.t='e', rendimiento inválido, negativos y margen >= 100%", () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ["Nombre_Receta", "Tipo", "Rendimiento", "Porcentaje_Gastos_Indirectos", "Margen_Ganancia_Pct"],
      ["Receta Mala 1", "MOTHER", 0, -5, 40],
      ["Receta Mala 2", "INVALIDO", 10, 10, 100],
    ]);
    ws["F2"] = { t: "e", f: "A1+#REF!", w: "#REF!" };
    ws["F3"] = { t: "e", v: 0x24, w: "#NUM!" };
    ws["!ref"] = "A1:F3";
    XLSX.utils.book_append_sheet(wb, ws, "Recetas");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const parsed = parseRecipesWorkbook(buf, { ingredients: [], existingRecipes: [] });
    expect(parsed.formulaIssues.length).toBeGreaterThanOrEqual(2);
    expect(parsed.summary.errorCount).toBe(2);
    expect(parsed.rows[0].errors.some((e) => e.includes("negativo"))).toBe(true);
    expect(parsed.rows[1].errors.some((e) => e.includes("Tipo inválido"))).toBe(true);
  });

  it("bloquea UPDATE de receta existente sin ingredientes y advierte filas huérfanas", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Nombre_Receta", "Tipo", "Rendimiento", "Unidad_Rendimiento"],
        ["Brownie Existente", "MOTHER", 15, "porciones"],
      ]),
      "Recetas"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Nombre_Receta", "Ingrediente", "Cantidad", "Unidad"],
        ["Receta Fantasma", "Harina", 100, "G"],
      ]),
      "Ingredientes_Receta"
    );
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const parsed = parseRecipesWorkbook(buf, {
      ingredients: [{ id: "i1", name: "Harina", packageUnit: "g", baseUnit: "g", costPerBaseUnit: 0.5, density: null }],
      existingRecipes: [{ id: "r1", name: "Brownie Existente", yield: 15, yieldUnit: "porciones", costPerYieldUnit: 3000 }],
    });

    expect(parsed.rows[0].errors.some((e) => e.includes("actualizar una receta existente"))).toBe(true);
    expect(parsed.orphanWarnings.length).toBe(1);
  });

  it("convierte unidades compatibles (lb -> g) y bloquea unidades incompatibles en Postres", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Nombre_Postre", "Receta_Madre", "Cantidad_Receta_Madre", "Unidad_Receta_Madre", "Margen_Deseado_Pct", "Precio_Final_RD"],
        ["Torta 1 lb", "Masa Base", 1, "LB", 40, 1000],
        ["Postre Incompatible", "Masa Base", 2, "unidad", 40, 500],
      ]),
      "Postres"
    );
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const parsed = parseDessertsWorkbook(buf, {
      recipes: [{ id: "r-masa", name: "Masa Base", recipeType: "MOTHER", yield: 1000, yieldUnit: "g", costPerYieldUnit: 1 }],
      ingredients: [],
      existingPresentations: [],
    });

    expect(parsed.rows[0].errors).toHaveLength(0);
    // 1 lb = 453.59237 g * 1 centavo/g ≈ 454 centavos
    expect(parsed.rows[0].totalCostCents).toBe(454);
    expect(parsed.rows[1].errors.some((e) => e.includes("incompatible"))).toBe(true);
  });

  it("parsea correctamente la plantilla de Postres y rechaza Receta_Madre inexistente", () => {
    const buffer = buildDessertsTemplateBuffer();
    const missingParent = parseDessertsWorkbook(buffer, {
      recipes: [],
      ingredients: [],
      existingPresentations: [],
    });
    expect(missingParent.summary.errorCount).toBe(2);

    const valid = parseDessertsWorkbook(buffer, {
      recipes: [{ id: "rec-brownie", name: "Brownie Clásico K_Sweet", recipeType: "MOTHER", yield: 15, yieldUnit: "porciones", costPerYieldUnit: 5000 }],
      ingredients: [{ id: "ing-grageas", name: "Grageas", packageUnit: "g", baseUnit: "g", costPerBaseUnit: 3.35, density: null }],
      existingPresentations: [],
    });

    expect(valid.summary.valid).toBe(2);
    expect(valid.summary.errorCount).toBe(0);
    expect(valid.rows[0].finalPriceCents).toBe(160000);
    expect(valid.rows[0].packagingCostCents).toBe(15360);
    expect(valid.rows[1].additionalCostCents).toBe(3350);
  });
});
