import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getErrorMessage } from "@/lib/utils";
import {
  DuplicateStrategy,
  ImportValidationError,
  MAX_EXCEL_BYTES,
  commitDessertsImport,
  commitRecipesImport,
  isValidExcelBuffer,
  parseDessertsWorkbook,
  parseRecipesWorkbook,
} from "@/lib/services/excel-import";

const kindSchema = z.enum(["recetas", "postres"]);
const modeSchema = z.enum(["preview", "commit"]);
const strategySchema = z.enum(["SKIP", "UPDATE"]);
const MAX_MULTIPART_BYTES = MAX_EXCEL_BYTES + 256 * 1024;
const ALLOWED_EXT_RE = /\.(xlsx|xls)$/i;

function sanitizeFileName(raw: string, fallback: string): string {
  const base = path.basename(raw).replace(/[^a-zA-Z0-9._\-\s]/g, "_").trim();
  return (base || fallback).slice(0, 120);
}

async function loadImportCatalogs(kind: "recetas" | "postres") {
  const [ingredients, existingRecipes, existingPresentations] = await Promise.all([
    prisma.ingredient.findMany({
      where: { isActive: true },
      select: { id: true, name: true, packageUnit: true, baseUnit: true, costPerBaseUnit: true, density: true },
    }),
    prisma.recipe.findMany({
      where: { status: { not: "ARCHIVED" } },
      select: { id: true, name: true, recipeType: true, yield: true, yieldUnit: true, costPerYieldUnit: true },
    }),
    kind === "postres"
      ? prisma.recipePresentation.findMany({ select: { id: true, recipeId: true, name: true } })
      : Promise.resolve([]),
  ]);
  return { ingredients, existingRecipes, existingPresentations };
}

async function executeImportByKind(params: {
  kind: "recetas" | "postres";
  mode: "preview" | "commit";
  strategy: DuplicateStrategy;
  buffer: Buffer;
  fileName: string;
  fileSizeKb: number;
}) {
  const catalogs = await loadImportCatalogs(params.kind);

  if (params.kind === "recetas") {
    const parsed = parseRecipesWorkbook(params.buffer, {
      ingredients: catalogs.ingredients,
      existingRecipes: catalogs.existingRecipes,
    });
    if (params.mode === "preview") return NextResponse.json({ success: true, data: parsed });
    if (parsed.formulaIssues.length > 0) {
      throw new ImportValidationError("Corrige los errores de fórmula antes de confirmar la importación.", 400);
    }
    const actionable = params.strategy === "SKIP" ? parsed.summary.createCount : parsed.summary.valid;
    if (actionable === 0) {
      throw new ImportValidationError("No hay recetas nuevas o válidas para importar con la opción seleccionada.", 400);
    }
    const result = await commitRecipesImport(parsed, {
      fileName: params.fileName,
      fileSizeKb: params.fileSizeKb,
      duplicateStrategy: params.strategy,
    });
    return NextResponse.json({ success: true, data: result }, { status: 201 });
  }

  const parsed = parseDessertsWorkbook(params.buffer, {
    recipes: catalogs.existingRecipes,
    ingredients: catalogs.ingredients,
    existingPresentations: catalogs.existingPresentations,
  });
  if (params.mode === "preview") return NextResponse.json({ success: true, data: parsed });
  if (parsed.formulaIssues.length > 0) {
    throw new ImportValidationError("Corrige los errores de fórmula antes de confirmar la importación.", 400);
  }
  const actionable = params.strategy === "SKIP" ? parsed.summary.createCount : parsed.summary.valid;
  if (actionable === 0) {
    throw new ImportValidationError("No hay postres nuevos o válidos para importar con la opción seleccionada.", 400);
  }
  const result = await commitDessertsImport(parsed, {
    fileName: params.fileName,
    fileSizeKb: params.fileSizeKb,
    duplicateStrategy: params.strategy,
  });
  return NextResponse.json({ success: true, data: result }, { status: 201 });
}

// POST /api/importar/excel — Vista previa o importación atómica de Recetas o Postres (.xlsx / .xls)
export async function POST(request: Request) {
  try {
    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_BYTES) {
      return NextResponse.json({ success: false, error: "El archivo supera el tamaño máximo (5 MB)." }, { status: 413 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const parsedKind = kindSchema.safeParse(formData.get("tipo"));
    const parsedMode = modeSchema.safeParse(formData.get("mode") ?? "preview");
    const parsedStrategy = strategySchema.safeParse(formData.get("duplicateStrategy") ?? "SKIP");

    if (!parsedKind.success) {
      return NextResponse.json({ success: false, error: "Tipo inválido. Usa 'recetas' o 'postres'." }, { status: 400 });
    }
    if (!parsedMode.success || !parsedStrategy.success) {
      return NextResponse.json({ success: false, error: "Parámetros de importación inválidos." }, { status: 400 });
    }
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ success: false, error: "Selecciona un archivo Excel válido (.xlsx o .xls)." }, { status: 400 });
    }
    if (file.size > MAX_EXCEL_BYTES) {
      return NextResponse.json({ success: false, error: "El archivo supera el tamaño máximo (5 MB)." }, { status: 413 });
    }
    if (!ALLOWED_EXT_RE.test(file.name)) {
      return NextResponse.json({ success: false, error: "Extensión inválida. Usa únicamente .xlsx o .xls." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!isValidExcelBuffer(buffer)) {
      return NextResponse.json({ success: false, error: "El contenido no corresponde a un Excel válido (.xlsx o .xls)." }, { status: 400 });
    }

    return await executeImportByKind({
      kind: parsedKind.data,
      mode: parsedMode.data,
      strategy: parsedStrategy.data,
      buffer,
      fileName: sanitizeFileName(file.name, `${parsedKind.data}.xlsx`),
      fileSizeKb: Number((file.size / 1024).toFixed(1)),
    });
  } catch (error: unknown) {
    if (error instanceof ImportValidationError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { success: false, error: getErrorMessage(error, "Error procesando el archivo Excel") },
      { status: 500 }
    );
  }
}
