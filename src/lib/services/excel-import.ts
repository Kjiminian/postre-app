// Servicio de Importación XLSX y Respaldos — K_Sweet (RF-024, RF-025, RF-026)
import { randomUUID } from "node:crypto";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { convertUnit, normalizeToBase } from "@/lib/conversions";
import { toSlug } from "@/lib/utils";
import { calculateMotherRecipeCosts, calculatePresentationValues } from "./presentations";
import type { PricingMethod } from "@/types";

export const MAX_EXCEL_BYTES = 5 * 1024 * 1024;
const MAX_SHEETS = 10;
const MAX_ROWS_PER_SHEET = 5000;
const MAX_COLS_PER_SHEET = 60;
const MAX_CELLS_PER_SHEET = 100000;
const FORMULA_ERROR_TOKENS = ["#REF!", "#DIV/0!", "#VALUE!", "#NAME?", "#N/A", "#NUM!", "#NULL!", "#SPILL!", "#CALC!"];

export type DuplicateStrategy = "SKIP" | "UPDATE";

export class ImportValidationError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface CatalogIngredientRef {
  id: string;
  name: string;
  packageUnit: string;
  baseUnit: string;
  costPerBaseUnit: number;
  density: number | null;
}

export interface ExistingRecipeRef {
  id: string;
  name: string;
  recipeType?: string;
  yield: number;
  yieldUnit: string;
  costPerYieldUnit: number;
}

export interface ExistingPresentationRef {
  id: string;
  recipeId: string;
  name: string;
}

export interface ParsedRecipeIngredientDraft {
  ingredientId: string | null;
  ingredientName: string;
  quantity: number;
  unit: string;
  costCents: number;
  notes: string | null;
  autoPriced: boolean;
  reviewFlag: boolean;
}

export interface ParsedRecipeRow {
  rowNumber: number;
  name: string;
  recipeType: "MOTHER" | "SUBRECIPE";
  yieldQty: number;
  yieldUnit: string;
  overheadPercent: number;
  laborPercent: number;
  errorMarginPercent: number;
  packageCostCents: number;
  targetMargin: number;
  batchCostCents: number;
  unitCostCents: number;
  costPerYieldUnit: number;
  suggestedPriceCents: number;
  currentPriceCents: number;
  notes: string | null;
  reviewFlag: boolean;
  ingredients: ParsedRecipeIngredientDraft[];
  action: "CREATE" | "UPDATE";
  existingId: string | null;
  errors: string[];
  warnings: string[];
}

export interface ParsedDessertMaterialDraft {
  ingredientId: string | null;
  name: string;
  quantity: number;
  unit: string;
  unitCostCents: number;
  totalCostCents: number;
}

export interface ParsedDessertToppingDraft {
  subRecipeId: string | null;
  name: string;
  quantity: number;
  unit: string;
  costCents: number;
}

export interface ParsedDessertRow {
  rowNumber: number;
  name: string;
  motherRecipeName: string;
  recipeId: string | null;
  sizeDescription: string | null;
  motherRecipeQty: number;
  motherRecipeUnit: string;
  pricingMethod: PricingMethod;
  desiredMarginPercent: number;
  isComposite: boolean;
  packagingCostCents: number;
  additionalCostCents: number;
  totalCostCents: number;
  presentationYield: number;
  suggestedPriceCents: number;
  finalPriceCents: number;
  realProfitCents: number;
  realMarginPercent: number;
  notes: string | null;
  materials: ParsedDessertMaterialDraft[];
  subrecipes: ParsedDessertToppingDraft[];
  action: "CREATE" | "UPDATE";
  existingId: string | null;
  errors: string[];
  warnings: string[];
}

export interface ImportSummary {
  total: number;
  valid: number;
  createCount: number;
  updateCount: number;
  errorCount: number;
}

export interface RecipesParseResult {
  kind: "recetas";
  sheetNames: string[];
  formulaIssues: string[];
  orphanWarnings: string[];
  rows: ParsedRecipeRow[];
  summary: ImportSummary;
}

export interface DessertsParseResult {
  kind: "postres";
  sheetNames: string[];
  formulaIssues: string[];
  orphanWarnings: string[];
  rows: ParsedDessertRow[];
  summary: ImportSummary;
}

/** Valida magic bytes reales de archivos .xlsx (ZIP) o .xls (OLE2). */
export function isValidExcelBuffer(buffer: Buffer): boolean {
  if (buffer.length < 8) return false;
  const isZipXlsx = buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
  const isOleXls =
    buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0 &&
    buffer[4] === 0xa1 && buffer[5] === 0xb1 && buffer[6] === 0x1a && buffer[7] === 0xe1;
  return isZipXlsx || isOleXls;
}

function normKey(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function normName(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}

const UNIT_ALIASES: Record<string, string> = {
  gr: "g", grs: "g", gramo: "g", gramos: "g",
  kilo: "kg", kilos: "kg", kgs: "kg",
  lbs: "lb", libra: "lb", libras: "lb",
  onza: "oz", onzas: "oz",
  lt: "l", lts: "l", litro: "l", litros: "l",
  mls: "ml",
  ud: "unidad", uds: "unidad", und: "unidad", unidades: "unidad",
  porciones: "porcion",
  tazas: "taza", cdas: "cda", cditas: "cdita",
};

export function normalizeUnitAlias(raw: string): string {
  const clean = normName(raw);
  return UNIT_ALIASES[clean] ?? clean;
}

function toStringCell(val: unknown): string {
  return val === null || val === undefined ? "" : String(val).trim();
}

function toNumberCell(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  const cleaned = String(val).replace(/RD\$/gi, "").replace(/\$/g, "").replace(/,/g, "").trim();
  if (!cleaned) return null;
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

function toCentsCell(val: unknown): number | null {
  const n = toNumberCell(val);
  return n === null ? null : Math.round(n * 100);
}

function isYesFlag(val: unknown): boolean {
  const normalized = normName(toStringCell(val));
  return normalized === "si" || normalized === "yes" || normalized === "true" || normalized === "1";
}

function buildImportSummary<T extends { errors: string[]; action: "CREATE" | "UPDATE" }>(rows: T[]): ImportSummary {
  const validRows = rows.filter((r) => r.errors.length === 0);
  return {
    total: rows.length,
    valid: validRows.length,
    createCount: validRows.filter((r) => r.action === "CREATE").length,
    updateCount: validRows.filter((r) => r.action === "UPDATE").length,
    errorCount: rows.length - validRows.length,
  };
}

function readWorkbookSafe(buffer: Buffer): { workbook: XLSX.WorkBook; formulaIssues: string[] } {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer", cellFormula: true, cellDates: true });
  } catch {
    throw new ImportValidationError("El archivo Excel está dañado o no se pudo leer.", 400);
  }
  if (workbook.SheetNames.length > MAX_SHEETS) {
    throw new ImportValidationError(`El archivo supera el máximo permitido de ${MAX_SHEETS} hojas.`, 400);
  }

  const formulaIssues: string[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (sheet["!ref"]) {
      const range = XLSX.utils.decode_range(sheet["!ref"]);
      const rowCount = range.e.r - range.s.r + 1;
      const colCount = range.e.c - range.s.c + 1;
      if (rowCount > MAX_ROWS_PER_SHEET || colCount > MAX_COLS_PER_SHEET) {
        throw new ImportValidationError(
          `La hoja "${sheetName}" supera el límite permitido (${MAX_ROWS_PER_SHEET} filas × ${MAX_COLS_PER_SHEET} columnas).`,
          400
        );
      }
    }

    const keys = Object.keys(sheet).filter((k) => !k.startsWith("!"));
    if (keys.length > MAX_CELLS_PER_SHEET) {
      throw new ImportValidationError(`La hoja "${sheetName}" supera el máximo de ${MAX_CELLS_PER_SHEET} celdas.`, 400);
    }

    for (const addr of keys) {
      const cell = sheet[addr] as XLSX.CellObject | undefined;
      if (!cell) continue;
      if (cell.t === "e") {
        formulaIssues.push(`Hoja "${sheetName}" celda ${addr}: error de fórmula (${String(cell.w ?? cell.v ?? "ERROR")}).`);
        continue;
      }
      const textCheck = `${cell.f ?? ""} ${cell.w ?? ""} ${typeof cell.v === "string" ? cell.v : ""}`;
      const hit = FORMULA_ERROR_TOKENS.find((tok) => textCheck.includes(tok));
      if (hit) formulaIssues.push(`Hoja "${sheetName}" celda ${addr}: error de fórmula ${hit}.`);
    }
  }

  return { workbook, formulaIssues: formulaIssues.slice(0, 40) };
}

function findSheetByNames(workbook: XLSX.WorkBook, candidates: string[]): XLSX.WorkSheet | null {
  const targetNorms = candidates.map(normKey);
  const foundName = workbook.SheetNames.find((name) => targetNorms.includes(normKey(name)));
  return foundName ? workbook.Sheets[foundName] : null;
}

function sheetToNormalizedRecords(sheet: XLSX.WorkSheet): Array<{ rowNumber: number; data: Map<string, unknown> }> {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
  if (matrix.length < 2) return [];
  const headers = (matrix[0] ?? []).map((h) => normKey(toStringCell(h)));
  const out: Array<{ rowNumber: number; data: Map<string, unknown> }> = [];

  for (let i = 1; i < matrix.length; i++) {
    const rawRow = matrix[i] ?? [];
    if (!rawRow.some((cell) => toStringCell(cell).length > 0)) continue;
    const data = new Map<string, unknown>();
    headers.forEach((key, colIdx) => {
      if (key) data.set(key, rawRow[colIdx]);
    });
    out.push({ rowNumber: i + 1, data });
  }
  return out;
}

function calcCatalogCostCents(ing: CatalogIngredientRef, quantity: number, unit: string): number | null {
  const fromNorm = normalizeUnitAlias(unit);
  const baseNorm = normalizeUnitAlias(ing.baseUnit);
  const conv = normalizeToBase(quantity, fromNorm, baseNorm, ing.density ?? undefined);
  if (conv.ok && conv.value > 0) return Math.round(conv.value * ing.costPerBaseUnit * 100);
  if (fromNorm === baseNorm) return Math.round(quantity * ing.costPerBaseUnit * 100);
  return null;
}

function parseRecipeIngredientGroups(
  sheet: XLSX.WorkSheet | null,
  ingMap: Map<string, CatalogIngredientRef>
) {
  const byRecipe = new Map<string, ParsedRecipeIngredientDraft[]>();
  const errorsByRecipe = new Map<string, string[]>();
  const orphanWarnings: string[] = [];
  if (!sheet) return { byRecipe, errorsByRecipe, orphanWarnings };

  for (const { rowNumber, data } of sheetToNormalizedRecords(sheet)) {
    const recName = toStringCell(data.get("nombre_receta") ?? data.get("receta"));
    const ingName = toStringCell(data.get("ingrediente") ?? data.get("insumo"));
    if (!recName || !ingName) {
      orphanWarnings.push(`Ingredientes_Receta fila ${rowNumber}: omitida por faltar Nombre_Receta o Ingrediente.`);
      continue;
    }

    const key = normName(recName);
    const quantity = toNumberCell(data.get("cantidad"));
    const explicitCostCents = toCentsCell(data.get("costo_linea_rd") ?? data.get("costo_rd") ?? data.get("costo"));
    if (quantity === null || quantity <= 0) {
      const errs = errorsByRecipe.get(key) ?? [];
      errs.push(`Ingrediente "${ingName}" (fila ${rowNumber}): Cantidad debe ser mayor a 0`);
      errorsByRecipe.set(key, errs);
      continue;
    }
    if (explicitCostCents !== null && explicitCostCents < 0) {
      const errs = errorsByRecipe.get(key) ?? [];
      errs.push(`Ingrediente "${ingName}" (fila ${rowNumber}): Costo_Linea_RD no puede ser negativo`);
      errorsByRecipe.set(key, errs);
      continue;
    }

    const unit = toStringCell(data.get("unidad")) || "unidad";
    const matchedIng = ingMap.get(normName(ingName));
    let costCents = 0;
    let autoPriced = false;
    let reviewFlag = false;

    if (explicitCostCents !== null) {
      costCents = explicitCostCents;
    } else if (matchedIng) {
      const auto = calcCatalogCostCents(matchedIng, quantity, unit);
      if (auto !== null) {
        costCents = auto;
        autoPriced = true;
      } else {
        reviewFlag = true;
      }
    } else {
      reviewFlag = true;
    }

    const list = byRecipe.get(key) ?? [];
    list.push({
      ingredientId: matchedIng?.id ?? null,
      ingredientName: matchedIng?.name ?? ingName,
      quantity,
      unit,
      costCents,
      notes: toStringCell(data.get("notas")) || null,
      autoPriced,
      reviewFlag,
    });
    byRecipe.set(key, list);
  }
  return { byRecipe, errorsByRecipe, orphanWarnings };
}

function parseSingleRecipeRow(
  rowNumber: number,
  data: Map<string, unknown>,
  ctx: {
    seenNames: Set<string>;
    existingMap: Map<string, ExistingRecipeRef>;
    ingByRecipe: Map<string, ParsedRecipeIngredientDraft[]>;
    ingErrorsByRecipe: Map<string, string[]>;
  }
): ParsedRecipeRow {
  const errors: string[] = [];
  const warnings: string[] = [];
  const name = toStringCell(data.get("nombre_receta") ?? data.get("nombre"));
  const norm = normName(name);
  if (!name) errors.push("Falta Nombre_Receta");
  else if (ctx.seenNames.has(norm)) errors.push("Nombre_Receta duplicado dentro del archivo");
  ctx.seenNames.add(norm);

  const rawType = normName(toStringCell(data.get("tipo"))).toUpperCase();
  let recipeType: "MOTHER" | "SUBRECIPE" = "MOTHER";
  if (rawType && rawType !== "MOTHER" && rawType !== "MADRE") {
    if (rawType === "SUBRECIPE" || rawType === "SUBRECETA") recipeType = "SUBRECIPE";
    else errors.push(`Tipo inválido "${rawType}" (usa MOTHER o SUBRECIPE)`);
  }

  const yieldQty = toNumberCell(data.get("rendimiento")) ?? 0;
  if (yieldQty <= 0) errors.push("Rendimiento debe ser mayor a 0");
  const yieldUnit = toStringCell(data.get("unidad_rendimiento")) || "porciones";

  const overheadPercent = toNumberCell(data.get("porcentaje_gastos_indirectos") ?? data.get("overhead_pct")) ?? 0;
  const laborPercent = toNumberCell(data.get("porcentaje_mano_obra") ?? data.get("mano_obra_pct")) ?? 0;
  const errorMarginPercent = toNumberCell(data.get("porcentaje_margen_error") ?? data.get("margen_error_pct")) ?? 0;
  const packageCostCents = toCentsCell(data.get("costo_empaque_lote_rd")) ?? 0;
  const targetMargin = toNumberCell(data.get("margen_ganancia_pct") ?? data.get("margen_pct")) ?? 40;
  const explicitPrice = toCentsCell(data.get("precio_venta_actual_rd"));

  if (overheadPercent < 0) errors.push("Porcentaje_Gastos_Indirectos no puede ser negativo");
  if (laborPercent < 0) errors.push("Porcentaje_Mano_Obra no puede ser negativo");
  if (errorMarginPercent < 0 || errorMarginPercent > 100) errors.push("Porcentaje_Margen_Error debe estar entre 0 y 100");
  if (packageCostCents < 0) errors.push("Costo_Empaque_Lote_RD no puede ser negativo");
  if (targetMargin < 0 || targetMargin >= 100) errors.push("Margen_Ganancia_Pct debe estar entre 0 y 99.9");
  if (explicitPrice !== null && explicitPrice < 0) errors.push("Precio_Venta_Actual_RD no puede ser negativo");

  const existing = ctx.existingMap.get(norm) ?? null;
  const ingredients = ctx.ingByRecipe.get(norm) ?? [];
  const ingErrors = ctx.ingErrorsByRecipe.get(norm) ?? [];
  errors.push(...ingErrors);

  if (existing && ingredients.length === 0) {
    errors.push("Para actualizar una receta existente debes incluir sus filas en Ingredientes_Receta (evita vaciar costos).");
  } else if (ingredients.length === 0) {
    warnings.push("Sin ingredientes vinculados en hoja Ingredientes_Receta");
  }
  if (ingredients.some((i) => i.reviewFlag)) warnings.push("Hay ingredientes sin costo automático (por revisar)");

  const costs = calculateMotherRecipeCosts({
    ingredientsCostCents: ingredients.reduce((sum, ing) => sum + ing.costCents, 0),
    laborPercent: Math.max(0, laborPercent),
    overheadPercent: Math.max(0, overheadPercent),
    errorMarginPercent: Math.max(0, Math.min(100, errorMarginPercent)),
    packageCostCents: Math.max(0, packageCostCents),
    yieldQty: yieldQty > 0 ? yieldQty : 1,
  });
  const safeMargin = targetMargin >= 0 && targetMargin < 100 ? targetMargin : 0;
  const suggestedPriceCents = Math.ceil(costs.unitCostCents / (1 - safeMargin / 100));

  return {
    rowNumber, name, recipeType, yieldQty, yieldUnit, overheadPercent, laborPercent, errorMarginPercent,
    packageCostCents, targetMargin, batchCostCents: costs.batchCostCents, unitCostCents: costs.unitCostCents,
    costPerYieldUnit: costs.costPerYieldUnit, suggestedPriceCents,
    currentPriceCents: explicitPrice !== null && explicitPrice >= 0 ? explicitPrice : suggestedPriceCents,
    notes: toStringCell(data.get("notas")) || null,
    reviewFlag: ingredients.some((i) => i.reviewFlag) || ingredients.length === 0,
    ingredients, action: existing ? "UPDATE" : "CREATE", existingId: existing?.id ?? null, errors, warnings,
  };
}

export function parseRecipesWorkbook(
  buffer: Buffer,
  catalogs: { ingredients: CatalogIngredientRef[]; existingRecipes: ExistingRecipeRef[] }
): RecipesParseResult {
  const { workbook, formulaIssues } = readWorkbookSafe(buffer);
  const recipesSheet = findSheetByNames(workbook, ["Recetas", "Recipes"]);
  if (!recipesSheet) {
    throw new ImportValidationError('No se encontró la hoja "Recetas" en el archivo Excel. Descarga la plantilla oficial.');
  }

  const ingMap = new Map(catalogs.ingredients.map((i) => [normName(i.name), i]));
  const existingMap = new Map(catalogs.existingRecipes.map((r) => [normName(r.name), r]));
  const ingSheet = findSheetByNames(workbook, ["Ingredientes_Receta", "Ingredientes", "Recipe_Ingredients"]);
  const { byRecipe, errorsByRecipe, orphanWarnings } = parseRecipeIngredientGroups(ingSheet, ingMap);

  const seenNames = new Set<string>();
  const rows = sheetToNormalizedRecords(recipesSheet).map(({ rowNumber, data }) =>
    parseSingleRecipeRow(rowNumber, data, {
      seenNames,
      existingMap,
      ingByRecipe: byRecipe,
      ingErrorsByRecipe: errorsByRecipe,
    })
  );

  for (const key of Array.from(byRecipe.keys())) {
    if (!seenNames.has(key)) orphanWarnings.push(`Ingredientes_Receta: "${key}" no coincide con ninguna receta de la hoja Recetas.`);
  }

  return { kind: "recetas", sheetNames: workbook.SheetNames, formulaIssues, orphanWarnings, rows, summary: buildImportSummary(rows) };
}

function parseDessertExtrasGroups(
  sheet: XLSX.WorkSheet | null,
  ingMap: Map<string, CatalogIngredientRef>,
  subRecipeMap: Map<string, ExistingRecipeRef>
) {
  const materialsByDessert = new Map<string, ParsedDessertMaterialDraft[]>();
  const toppingsByDessert = new Map<string, ParsedDessertToppingDraft[]>();
  const errorsByDessert = new Map<string, string[]>();
  const orphanWarnings: string[] = [];
  if (!sheet) return { materialsByDessert, toppingsByDessert, errorsByDessert, orphanWarnings };

  for (const { rowNumber, data } of sheetToNormalizedRecords(sheet)) {
    const dessertName = toStringCell(data.get("nombre_postre") ?? data.get("postre"));
    const extraName = toStringCell(data.get("nombre_extra") ?? data.get("nombre"));
    if (!dessertName || !extraName) {
      orphanWarnings.push(`Empaques_y_Toppings fila ${rowNumber}: omitida por faltar Nombre_Postre o Nombre_Extra.`);
      continue;
    }

    const key = normName(dessertName);
    const qty = toNumberCell(data.get("cantidad"));
    if (qty === null || qty <= 0) {
      const errs = errorsByDessert.get(key) ?? [];
      errs.push(`Extra "${extraName}" (fila ${rowNumber}): Cantidad debe ser mayor a 0`);
      errorsByDessert.set(key, errs);
      continue;
    }

    const explicitUnitCents = toCentsCell(data.get("costo_unitario_rd"));
    const explicitTotalCents = toCentsCell(data.get("costo_total_rd"));
    if ((explicitUnitCents !== null && explicitUnitCents < 0) || (explicitTotalCents !== null && explicitTotalCents < 0)) {
      const errs = errorsByDessert.get(key) ?? [];
      errs.push(`Extra "${extraName}" (fila ${rowNumber}): los costos no pueden ser negativos`);
      errorsByDessert.set(key, errs);
      continue;
    }

    const rawKind = normName(toStringCell(data.get("tipo_extra") ?? data.get("tipo"))).toUpperCase();
    const unit = toStringCell(data.get("unidad")) || "unidad";
    const isTopping = rawKind === "TOPPING" || rawKind === "SUBRECETA" || rawKind === "DECORACION";
    const matchedSub = isTopping ? subRecipeMap.get(normName(extraName)) : undefined;
    const matchedIng = ingMap.get(normName(extraName));

    let totalCostCents = 0;
    let unitCostCents = 0;
    if (explicitTotalCents !== null) {
      totalCostCents = explicitTotalCents;
      unitCostCents = explicitUnitCents ?? Math.round(totalCostCents / qty);
    } else if (explicitUnitCents !== null) {
      unitCostCents = explicitUnitCents;
      totalCostCents = Math.round(unitCostCents * qty);
    } else if (matchedSub) {
      const conv = convertUnit(qty, normalizeUnitAlias(unit), normalizeUnitAlias(matchedSub.yieldUnit));
      const qtyUsed = conv.ok ? conv.value : qty;
      totalCostCents = Math.round(matchedSub.costPerYieldUnit * qtyUsed);
      unitCostCents = Math.round(totalCostCents / qty);
    } else if (matchedIng) {
      totalCostCents = calcCatalogCostCents(matchedIng, qty, unit) ?? 0;
      unitCostCents = Math.round(totalCostCents / qty);
    }

    if (isTopping) {
      const list = toppingsByDessert.get(key) ?? [];
      list.push({ subRecipeId: matchedSub?.id ?? null, name: extraName, quantity: qty, unit, costCents: totalCostCents });
      toppingsByDessert.set(key, list);
    } else {
      const list = materialsByDessert.get(key) ?? [];
      list.push({ ingredientId: matchedIng?.id ?? null, name: extraName, quantity: qty, unit, unitCostCents, totalCostCents });
      materialsByDessert.set(key, list);
    }
  }
  return { materialsByDessert, toppingsByDessert, errorsByDessert, orphanWarnings };
}

function parseSingleDessertRow(
  rowNumber: number,
  data: Map<string, unknown>,
  ctx: {
    seenKeys: Set<string>;
    recipeMap: Map<string, ExistingRecipeRef>;
    existingPresMap: Map<string, ExistingPresentationRef>;
    materialsByDessert: Map<string, ParsedDessertMaterialDraft[]>;
    toppingsByDessert: Map<string, ParsedDessertToppingDraft[]>;
    errorsByDessert: Map<string, string[]>;
  }
): ParsedDessertRow {
  const errors: string[] = [];
  const warnings: string[] = [];
  const name = toStringCell(data.get("nombre_postre") ?? data.get("nombre"));
  const motherRecipeName = toStringCell(data.get("receta_madre") ?? data.get("receta"));
  if (!name) errors.push("Falta Nombre_Postre");
  if (!motherRecipeName) errors.push("Falta Receta_Madre");

  const mother = motherRecipeName ? ctx.recipeMap.get(normName(motherRecipeName)) ?? null : null;
  if (motherRecipeName && !mother) errors.push(`Receta madre "${motherRecipeName}" no existe en K_Sweet (cárgala primero)`);

  const dupKey = `${normName(motherRecipeName)}::${normName(name)}`;
  if (name && ctx.seenKeys.has(dupKey)) errors.push("Postre duplicado dentro del archivo");
  ctx.seenKeys.add(dupKey);

  const motherRecipeQty = toNumberCell(data.get("cantidad_receta_madre") ?? data.get("cantidad")) ?? 0;
  if (motherRecipeQty <= 0) errors.push("Cantidad_Receta_Madre debe ser mayor a 0");

  const rawUnit = toStringCell(data.get("unidad_receta_madre")) || mother?.yieldUnit || "porciones";
  let effectiveMotherQty = motherRecipeQty > 0 ? motherRecipeQty : 1;
  if (mother && motherRecipeQty > 0) {
    const reqUnit = normalizeUnitAlias(rawUnit);
    const parentUnit = normalizeUnitAlias(mother.yieldUnit);
    if (reqUnit !== parentUnit) {
      const conv = convertUnit(motherRecipeQty, reqUnit, parentUnit);
      if (conv.ok) {
        effectiveMotherQty = conv.value;
      } else {
        errors.push(`Unidad "${rawUnit}" incompatible con rendimiento de receta madre "${mother.yieldUnit}"`);
      }
    }
  }

  const rawMethod = normName(toStringCell(data.get("metodo_precio"))).toUpperCase();
  let pricingMethod: PricingMethod = "MARGIN";
  if (rawMethod && rawMethod !== "MARGIN") {
    if (rawMethod === "MARKUP") pricingMethod = "MARKUP";
    else errors.push(`Metodo_Precio inválido "${rawMethod}" (usa MARGIN o MARKUP)`);
  }

  const desiredMarginPercent = toNumberCell(data.get("margen_deseado_pct") ?? data.get("margen_pct")) ?? 40;
  if (desiredMarginPercent < 0) errors.push("Margen_Deseado_Pct no puede ser negativo");
  if (pricingMethod === "MARGIN" && desiredMarginPercent >= 100) errors.push("Margen sobre venta (MARGIN) debe ser menor a 100%");

  const explicitFinalPrice = toCentsCell(data.get("precio_final_rd") ?? data.get("precio_rd"));
  if (explicitFinalPrice !== null && explicitFinalPrice < 0) errors.push("Precio_Final_RD no puede ser negativo");

  const dKey = normName(name);
  const materials = ctx.materialsByDessert.get(dKey) ?? [];
  const subrecipes = ctx.toppingsByDessert.get(dKey) ?? [];
  errors.push(...(ctx.errorsByDessert.get(dKey) ?? []));

  const packagingCostCents = materials.reduce((sum, m) => sum + m.totalCostCents, 0);
  const additionalCostCents = subrecipes.reduce((sum, s) => sum + s.costCents, 0);
  const safeMargin = pricingMethod === "MARGIN" && desiredMarginPercent >= 100 ? 0 : Math.max(0, desiredMarginPercent);

  const values = calculatePresentationValues({
    motherBatchYield: mother?.yield ?? 1,
    motherCostPerYieldUnit: mother?.costPerYieldUnit ?? 0,
    motherRecipeQty: effectiveMotherQty,
    packagingCostCents,
    additionalCostCents,
    pricingMethod,
    desiredMarginPercent: safeMargin,
    currentFinalPriceCents: explicitFinalPrice !== null && explicitFinalPrice >= 0 ? explicitFinalPrice : undefined,
  });

  if (explicitFinalPrice === null && values.suggestedPriceCents > 0) warnings.push("Precio final asignado al sugerido");
  const existing = mother ? ctx.existingPresMap.get(`${mother.id}::${dKey}`) ?? null : null;

  const convertedUnit = Boolean(mother && motherRecipeQty > 0 && normalizeUnitAlias(rawUnit) !== normalizeUnitAlias(mother.yieldUnit));
  if (convertedUnit && mother) {
    warnings.push(`Convertido de ${motherRecipeQty} ${rawUnit} a ${effectiveMotherQty.toFixed(2)} ${mother.yieldUnit} para mantener exactitud en recálculos.`);
  }

  return {
    rowNumber, name, motherRecipeName, recipeId: mother?.id ?? null,
    sizeDescription: toStringCell(data.get("tamano_presentacion") ?? data.get("tamano")) || null,
    motherRecipeQty: convertedUnit ? effectiveMotherQty : motherRecipeQty,
    motherRecipeUnit: convertedUnit && mother ? mother.yieldUnit : rawUnit,
    pricingMethod, desiredMarginPercent,
    isComposite: isYesFlag(data.get("es_compuesto")), packagingCostCents, additionalCostCents,
    totalCostCents: values.totalCostCents, presentationYield: values.presentationYield,
    suggestedPriceCents: values.suggestedPriceCents, finalPriceCents: values.finalPriceCents,
    realProfitCents: values.realProfitCents, realMarginPercent: values.realMarginPercent,
    notes: toStringCell(data.get("notas")) || null, materials, subrecipes,
    action: existing ? "UPDATE" : "CREATE", existingId: existing?.id ?? null, errors, warnings,
  };
}

export function parseDessertsWorkbook(
  buffer: Buffer,
  catalogs: {
    recipes: ExistingRecipeRef[];
    ingredients: CatalogIngredientRef[];
    existingPresentations: ExistingPresentationRef[];
  }
): DessertsParseResult {
  const { workbook, formulaIssues } = readWorkbookSafe(buffer);
  const dessertsSheet = findSheetByNames(workbook, ["Postres", "Presentaciones", "Desserts"]);
  if (!dessertsSheet) {
    throw new ImportValidationError('No se encontró la hoja "Postres" en el archivo Excel. Descarga la plantilla oficial.');
  }

  const recipeMap = new Map(catalogs.recipes.map((r) => [normName(r.name), r]));
  const subRecipeMap = new Map(
    catalogs.recipes.filter((r) => r.recipeType === "SUBRECIPE").map((r) => [normName(r.name), r])
  );
  const ingMap = new Map(catalogs.ingredients.map((i) => [normName(i.name), i]));
  const existingPresMap = new Map(
    catalogs.existingPresentations.map((p) => [`${p.recipeId}::${normName(p.name)}`, p])
  );
  const extrasSheet = findSheetByNames(workbook, ["Empaques_y_Toppings", "Extras", "Empaques"]);
  const extras = parseDessertExtrasGroups(extrasSheet, ingMap, subRecipeMap);

  const seenKeys = new Set<string>();
  const rows = sheetToNormalizedRecords(dessertsSheet).map(({ rowNumber, data }) =>
    parseSingleDessertRow(rowNumber, data, {
      seenKeys,
      recipeMap,
      existingPresMap,
      materialsByDessert: extras.materialsByDessert,
      toppingsByDessert: extras.toppingsByDessert,
      errorsByDessert: extras.errorsByDessert,
    })
  );

  const dessertNames = new Set(rows.map((r) => normName(r.name)));
  for (const k of Array.from(extras.materialsByDessert.keys())) {
    if (!dessertNames.has(k)) extras.orphanWarnings.push(`Empaques_y_Toppings: "${k}" no coincide con ningún postre.`);
  }
  for (const k of Array.from(extras.toppingsByDessert.keys())) {
    if (!dessertNames.has(k)) extras.orphanWarnings.push(`Empaques_y_Toppings: "${k}" no coincide con ningún postre.`);
  }

  return { kind: "postres", sheetNames: workbook.SheetNames, formulaIssues, orphanWarnings: extras.orphanWarnings, rows, summary: buildImportSummary(rows) };
}

function buildRecipeWriteData(row: ParsedRecipeRow, fileName: string) {
  return {
    recipeType: row.recipeType, yield: row.yieldQty, yieldUnit: row.yieldUnit,
    overheadPercent: row.overheadPercent, laborPercent: row.laborPercent,
    errorMarginPercent: row.errorMarginPercent, packageCostCents: row.packageCostCents,
    targetMargin: row.targetMargin, batchCostCents: row.batchCostCents,
    unitCostCents: row.unitCostCents, costPerYieldUnit: row.costPerYieldUnit,
    suggestedPriceCents: row.suggestedPriceCents, currentPriceCents: row.currentPriceCents,
    notes: row.notes, reviewFlag: row.reviewFlag, importedFrom: fileName,
    ingredients: {
      create: row.ingredients.map((i) => ({
        ingredientId: i.ingredientId, ingredientName: i.ingredientName,
        quantity: i.quantity, unit: i.unit, costCents: i.costCents, notes: i.notes,
      })),
    },
  };
}

function buildPresentationWriteData(row: ParsedDessertRow) {
  return {
    sizeDescription: row.sizeDescription, motherRecipeQty: row.motherRecipeQty,
    motherRecipeUnit: row.motherRecipeUnit, presentationYield: row.presentationYield,
    packagingCostCents: row.packagingCostCents, additionalCostCents: row.additionalCostCents,
    totalCostCents: row.totalCostCents, pricingMethod: row.pricingMethod,
    desiredMarginPercent: row.desiredMarginPercent, suggestedPriceCents: row.suggestedPriceCents,
    finalPriceCents: row.finalPriceCents, realProfitCents: row.realProfitCents,
    realMarginPercent: row.realMarginPercent, isComposite: row.isComposite,
    isActive: true, notes: row.notes,
    materials: { create: row.materials },
    subrecipes: { create: row.subrecipes },
  };
}

export async function commitRecipesImport(
  parsed: RecipesParseResult,
  options: { fileName: string; fileSizeKb: number; duplicateStrategy: DuplicateStrategy }
) {
  const validRows = parsed.rows.filter((r) => r.errors.length === 0);
  const toUpdateIds =
    options.duplicateStrategy === "UPDATE"
      ? validRows.filter((r) => r.action === "UPDATE" && r.existingId).map((r) => r.existingId as string)
      : [];

  return prisma.$transaction(async (tx) => {
    const session = await tx.importSession.create({
      data: { fileName: options.fileName, fileSizeKb: options.fileSizeKb, sheetCount: parsed.sheetNames.length, status: "CONFIRMED" },
    });

    const childPresentations =
      toUpdateIds.length > 0
        ? await tx.recipePresentation.findMany({ where: { recipeId: { in: toUpdateIds } } })
        : [];
    const childrenByRecipe = new Map<string, typeof childPresentations>();
    for (const pres of childPresentations) {
      const list = childrenByRecipe.get(pres.recipeId) ?? [];
      list.push(pres);
      childrenByRecipe.set(pres.recipeId, list);
    }

    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (const row of validRows) {
      if (row.action === "UPDATE" && row.existingId) {
        if (options.duplicateStrategy === "SKIP") {
          skipped += 1;
          continue;
        }
        await tx.recipeIngredient.deleteMany({ where: { recipeId: row.existingId } });
        await tx.recipe.update({ where: { id: row.existingId }, data: buildRecipeWriteData(row, options.fileName) });
        for (const pres of childrenByRecipe.get(row.existingId) ?? []) {
          const calc = calculatePresentationValues({
            motherBatchYield: row.yieldQty,
            motherCostPerYieldUnit: row.costPerYieldUnit,
            motherRecipeQty: pres.motherRecipeQty,
            packagingCostCents: pres.packagingCostCents,
            additionalCostCents: pres.additionalCostCents,
            pricingMethod: pres.pricingMethod as PricingMethod,
            desiredMarginPercent: pres.desiredMarginPercent,
            currentFinalPriceCents: pres.finalPriceCents,
          });
          await tx.recipePresentation.update({
            where: { id: pres.id },
            data: {
              presentationYield: calc.presentationYield, totalCostCents: calc.totalCostCents,
              suggestedPriceCents: calc.suggestedPriceCents, realProfitCents: calc.realProfitCents,
              realMarginPercent: calc.realMarginPercent,
            },
          });
        }
        updated += 1;
      } else {
        const slug = `${toSlug(row.name) || "receta"}-${randomUUID().slice(0, 8)}`;
        await tx.recipe.create({
          data: { name: row.name, slug, status: "ACTIVE", ...buildRecipeWriteData(row, options.fileName) },
        });
        created += 1;
      }
    }

    return { sessionId: session.id, created, updated, skipped, errorsCount: parsed.summary.errorCount };
  }, { timeout: 15000 });
}

export async function commitDessertsImport(
  parsed: DessertsParseResult,
  options: { fileName: string; fileSizeKb: number; duplicateStrategy: DuplicateStrategy }
) {
  const validRows = parsed.rows.filter((r) => r.errors.length === 0 && r.recipeId);
  return prisma.$transaction(async (tx) => {
    const session = await tx.importSession.create({
      data: { fileName: options.fileName, fileSizeKb: options.fileSizeKb, sheetCount: parsed.sheetNames.length, status: "CONFIRMED" },
    });

    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (const row of validRows) {
      if (row.action === "UPDATE" && row.existingId) {
        if (options.duplicateStrategy === "SKIP") {
          skipped += 1;
          continue;
        }
        await tx.presentationMaterial.deleteMany({ where: { presentationId: row.existingId } });
        await tx.presentationSubrecipe.deleteMany({ where: { presentationId: row.existingId } });
        await tx.recipePresentation.update({ where: { id: row.existingId }, data: buildPresentationWriteData(row) });
        updated += 1;
      } else {
        await tx.recipePresentation.create({
          data: { recipeId: row.recipeId as string, name: row.name, ...buildPresentationWriteData(row) },
        });
        created += 1;
      }
    }

    return { sessionId: session.id, created, updated, skipped, errorsCount: parsed.summary.errorCount };
  }, { timeout: 15000 });
}

/** Genera exportación completa de respaldo JSON (excluyendo usuarios/hashes). */
export async function generateJsonBackup() {
  const [customers, suppliers, expenseCategories, ingredients, recipes, presentations, sales, quotes, weeklyCloses, expenses, conversions] =
    await Promise.all([
      prisma.customer.findMany(),
      prisma.supplier.findMany(),
      prisma.expenseCategory.findMany(),
      prisma.ingredient.findMany({ include: { supplier: true } }),
      prisma.recipe.findMany({ include: { ingredients: true, subRecipeUses: true, priceHistory: true } }),
      prisma.recipePresentation.findMany({ include: { materials: true, subrecipes: true } }),
      prisma.sale.findMany({ include: { items: true, payments: true } }),
      prisma.quote.findMany({ include: { items: true } }),
      prisma.weeklyClose.findMany(),
      prisma.operationalExpense.findMany({ include: { category: true } }),
      prisma.unitConversionRef.findMany(),
    ]);

  return {
    appName: "K_Sweet",
    exportedAt: new Date().toISOString(),
    version: "2.0.0",
    data: { customers, suppliers, expenseCategories, ingredients, recipes, presentations, sales, quotes, weeklyCloses, expenses, conversions },
  };
}
