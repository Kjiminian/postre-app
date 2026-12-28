import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/client";
import { prisma } from "@/lib/prisma";
import {
  calculateMotherRecipeCosts,
  recalculateRecipeAndPresentations,
} from "@/lib/services/presentations";

const recipeIngredientSchema = z.object({
  ingredientId: z.string().trim().min(1).optional().nullable(),
  ingredientName: z.string().trim().max(200).optional().nullable(),
  quantity: z.coerce.number().min(0).default(0),
  unit: z.string().trim().min(1).default("g"),
  costCents: z.coerce.number().int().min(0).default(0),
});

const createRecipeSchema = z.object({
  name: z.string().trim().min(1, "Nombre de receta requerido").max(200),
  recipeType: z.enum(["MOTHER", "SUBRECIPE"]).default("MOTHER"),
  description: z.string().trim().max(500).optional().nullable(),
  yieldQty: z.coerce.number().positive("El rendimiento debe ser mayor a 0"),
  yieldUnit: z.string().trim().min(1).default("porciones"),
  laborPercent: z.coerce.number().min(0).default(0),
  overheadPercent: z.coerce.number().min(0).default(0),
  errorMarginPercent: z.coerce.number().min(0).max(100).default(0),
  packageCostCents: z.coerce.number().int().min(0).default(0),
  targetMargin: z.coerce.number().min(0).max(99.9).default(40),
  currentPriceCents: z.coerce.number().int().min(0).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
  ingredients: z.array(recipeIngredientSchema).default([]),
});

const updateRecipeSchema = z.object({
  id: z.string().trim().min(1, "ID requerido"),
  name: z.string().trim().min(1).max(200).optional(),
  recipeType: z.enum(["MOTHER", "SUBRECIPE"]).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  yieldQty: z.coerce.number().positive().optional(),
  yieldUnit: z.string().trim().min(1).optional(),
  laborPercent: z.coerce.number().min(0).optional(),
  overheadPercent: z.coerce.number().min(0).optional(),
  errorMarginPercent: z.coerce.number().min(0).max(100).optional(),
  packageCostCents: z.coerce.number().int().min(0).optional(),
  targetMargin: z.coerce.number().min(0).max(99.9).optional(),
  currentPriceCents: z.coerce.number().int().min(0).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
  reviewFlag: z.boolean().optional(),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).optional(),
  ingredients: z.array(recipeIngredientSchema).optional(),
});

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Error inesperado en recetas";
}

// GET /api/recetas — Listar Recetas Madre y Subrecetas
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type");
    const includeInactivePresentations =
      searchParams.get("includeInactivePresentations") === "true";

    const where: Prisma.RecipeWhereInput = {
      status: { not: "ARCHIVED" },
    };
    if (type && type !== "ALL") where.recipeType = type;

    const recipes = await prisma.recipe.findMany({
      where,
      include: {
        ingredients: {
          include: { ingredient: true },
        },
        presentations: {
          where: includeInactivePresentations ? {} : { isActive: true },
          include: {
            materials: true,
            subrecipes: true,
          },
          orderBy: { name: "asc" },
        },
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({ success: true, data: recipes });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// POST /api/recetas — Crear Receta Madre o Subreceta
export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = createRecipeSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const slug =
      input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") +
      "-" +
      Date.now();

    let ingredientsCostCents = 0;
    const formattedIngredients = input.ingredients.map((ing) => {
      ingredientsCostCents += ing.costCents;
      return {
        ingredientId: ing.ingredientId || null,
        ingredientName: ing.ingredientName || null,
        quantity: ing.quantity,
        unit: ing.unit,
        costCents: ing.costCents,
      };
    });

    const costs = calculateMotherRecipeCosts({
      ingredientsCostCents,
      laborPercent: input.laborPercent,
      overheadPercent: input.overheadPercent,
      errorMarginPercent: input.errorMarginPercent,
      packageCostCents: input.packageCostCents,
      yieldQty: input.yieldQty,
    });

    const marginFraction = input.targetMargin / 100;
    const suggestedPriceCents =
      marginFraction < 1
        ? Math.ceil(costs.unitCostCents / (1 - marginFraction))
        : costs.unitCostCents;

    const created = await prisma.recipe.create({
      data: {
        name: input.name,
        slug,
        recipeType: input.recipeType,
        description: input.description || null,
        yield: input.yieldQty,
        yieldUnit: input.yieldUnit,
        laborPercent: input.laborPercent,
        overheadPercent: input.overheadPercent,
        errorMarginPercent: input.errorMarginPercent,
        packageCostCents: input.packageCostCents,
        targetMargin: input.targetMargin,
        batchCostCents: costs.batchCostCents,
        unitCostCents: costs.unitCostCents,
        costPerYieldUnit: costs.costPerYieldUnit,
        suggestedPriceCents,
        currentPriceCents: input.currentPriceCents ?? suggestedPriceCents,
        status: "ACTIVE",
        notes: input.notes || null,
        ingredients: {
          create: formattedIngredients,
        },
      },
      include: {
        ingredients: { include: { ingredient: true } },
        presentations: true,
      },
    });

    return NextResponse.json({ success: true, data: created });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// PUT /api/recetas — Actualizar receta y recalcular en cascada
export async function PUT(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = updateRecipeSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const existing = await prisma.recipe.findUnique({ where: { id: input.id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Receta no encontrada" }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      if (Array.isArray(input.ingredients)) {
        await tx.recipeIngredient.deleteMany({ where: { recipeId: input.id } });
        if (input.ingredients.length > 0) {
          await tx.recipeIngredient.createMany({
            data: input.ingredients.map((ing) => ({
              recipeId: input.id,
              ingredientId: ing.ingredientId || null,
              ingredientName: ing.ingredientName || null,
              quantity: ing.quantity,
              unit: ing.unit,
              costCents: ing.costCents,
            })),
          });
        }
      }

      const updateData: Prisma.RecipeUpdateInput = {};
      if (input.name !== undefined) updateData.name = input.name;
      if (input.description !== undefined) updateData.description = input.description;
      if (input.recipeType !== undefined) updateData.recipeType = input.recipeType;
      if (input.yieldQty !== undefined) updateData.yield = input.yieldQty;
      if (input.yieldUnit !== undefined) updateData.yieldUnit = input.yieldUnit;
      if (input.laborPercent !== undefined) updateData.laborPercent = input.laborPercent;
      if (input.overheadPercent !== undefined) updateData.overheadPercent = input.overheadPercent;
      if (input.errorMarginPercent !== undefined) {
        updateData.errorMarginPercent = input.errorMarginPercent;
      }
      if (input.packageCostCents !== undefined) updateData.packageCostCents = input.packageCostCents;
      if (input.targetMargin !== undefined) updateData.targetMargin = input.targetMargin;
      if (input.currentPriceCents !== undefined) updateData.currentPriceCents = input.currentPriceCents;
      if (input.notes !== undefined) updateData.notes = input.notes;
      if (input.reviewFlag !== undefined) updateData.reviewFlag = input.reviewFlag;
      if (input.status !== undefined) {
        updateData.status = input.status;
      } else if (input.reviewFlag === false && existing.status === "DRAFT") {
        updateData.status = "ACTIVE";
      }

      await tx.recipe.update({
        where: { id: input.id },
        data: updateData,
      });
    });

    const result = await recalculateRecipeAndPresentations(input.id);

    return NextResponse.json({ success: true, data: result });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// DELETE /api/recetas — Desactivación / Archivo
export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ success: false, error: "ID requerido" }, { status: 400 });

    const existing = await prisma.recipe.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Receta no encontrada" }, { status: 404 });
    }

    const archived = await prisma.recipe.update({
      where: { id },
      data: { status: "ARCHIVED" },
    });
    return NextResponse.json({ success: true, data: archived });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
