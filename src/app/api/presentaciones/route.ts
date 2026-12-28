import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/client";
import { prisma } from "@/lib/prisma";
import { calculatePresentationValues } from "@/lib/services/presentations";
import { PricingMethod } from "@/types";

const materialSchema = z.object({
  ingredientId: z.string().optional().nullable(),
  name: z.string().trim().min(1),
  quantity: z.coerce.number().positive().default(1),
  unit: z.string().trim().min(1).default("unidad"),
  unitCostCents: z.coerce.number().int().min(0).default(0),
  totalCostCents: z.coerce.number().int().min(0).optional(),
});

const subrecipeSchema = z.object({
  subRecipeId: z.string().optional().nullable(),
  name: z.string().trim().min(1),
  quantity: z.coerce.number().positive().default(1),
  unit: z.string().trim().min(1).default("porciones"),
  costCents: z.coerce.number().int().min(0).default(0),
});

const createPresentationSchema = z.object({
  recipeId: z.string().trim().min(1, "Receta Madre requerida"),
  name: z.string().trim().min(1, "Nombre de presentación requerido"),
  sizeDescription: z.string().trim().optional().nullable(),
  motherRecipeQty: z.coerce.number().positive("La cantidad consumida debe ser mayor a 0"),
  motherRecipeUnit: z.string().trim().min(1).default("unidad"),
  pricingMethod: z.enum(["MARGIN", "MARKUP"]).default("MARGIN"),
  desiredMarginPercent: z.coerce.number().min(0).default(40),
  finalPriceCents: z.coerce.number().int().min(0).optional(),
  isComposite: z.boolean().default(false),
  notes: z.string().trim().optional().nullable(),
  materials: z.array(materialSchema).default([]),
  subrecipes: z.array(subrecipeSchema).default([]),
});

const updatePresentationSchema = z.object({
  id: z.string().trim().min(1, "ID requerido"),
  name: z.string().trim().min(1).optional(),
  sizeDescription: z.string().trim().optional().nullable(),
  motherRecipeQty: z.coerce.number().positive().optional(),
  motherRecipeUnit: z.string().trim().min(1).optional(),
  pricingMethod: z.enum(["MARGIN", "MARKUP"]).optional(),
  desiredMarginPercent: z.coerce.number().min(0).optional(),
  finalPriceCents: z.coerce.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
  isComposite: z.boolean().optional(),
  notes: z.string().trim().optional().nullable(),
  materials: z.array(materialSchema).optional(),
  subrecipes: z.array(subrecipeSchema).optional(),
});

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Error inesperado en presentaciones";
}

// GET /api/presentaciones — Listar presentaciones (opcional filtro por recipeId)
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const recipeId = searchParams.get("recipeId");
    const includeInactive = searchParams.get("includeInactive") === "true";

    const where: Prisma.RecipePresentationWhereInput = {};
    if (!includeInactive) where.isActive = true;
    if (recipeId) where.recipeId = recipeId;

    const presentations = await prisma.recipePresentation.findMany({
      where,
      include: {
        recipe: true,
        materials: true,
        subrecipes: true,
      },
      orderBy: [{ recipe: { name: "asc" } }, { name: "asc" }],
    });

    const dtos = presentations.map((p) => ({
      id: p.id,
      recipeId: p.recipeId,
      recipeName: p.recipe.name,
      recipeYieldUnit: p.recipe.yieldUnit,
      name: p.name,
      sizeDescription: p.sizeDescription,
      motherRecipeQty: p.motherRecipeQty,
      motherRecipeUnit: p.motherRecipeUnit,
      presentationYield: p.presentationYield,
      packagingCostCents: p.packagingCostCents,
      additionalCostCents: p.additionalCostCents,
      totalCostCents: p.totalCostCents,
      pricingMethod: p.pricingMethod,
      desiredMarginPercent: p.desiredMarginPercent,
      suggestedPriceCents: p.suggestedPriceCents,
      finalPriceCents: p.finalPriceCents,
      realProfitCents: p.realProfitCents,
      realMarginPercent: p.realMarginPercent,
      isActive: p.isActive,
      isComposite: p.isComposite,
      notes: p.notes,
      materials: p.materials,
      subrecipes: p.subrecipes,
    }));

    return NextResponse.json({ success: true, data: dtos });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// POST /api/presentaciones — Crear nueva presentación
export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = createPresentationSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    if (input.pricingMethod === "MARGIN" && input.desiredMarginPercent >= 100) {
      return NextResponse.json(
        { success: false, error: "El margen sobre venta debe ser menor al 100%" },
        { status: 400 }
      );
    }

    const mother = await prisma.recipe.findUnique({ where: { id: input.recipeId } });
    if (!mother) {
      return NextResponse.json({ success: false, error: "Receta madre no existe" }, { status: 404 });
    }

    let packagingCostCents = 0;
    const formattedMaterials = input.materials.map((m) => {
      const lineCost =
        m.totalCostCents !== undefined ? m.totalCostCents : Math.round(m.quantity * m.unitCostCents);
      packagingCostCents += lineCost;
      return {
        ingredientId: m.ingredientId || null,
        name: m.name,
        quantity: m.quantity,
        unit: m.unit,
        unitCostCents: m.unitCostCents,
        totalCostCents: lineCost,
      };
    });

    let additionalCostCents = 0;
    const formattedSubrecipes = input.subrecipes.map((s) => {
      additionalCostCents += s.costCents;
      return {
        subRecipeId: s.subRecipeId || null,
        name: s.name,
        quantity: s.quantity,
        unit: s.unit,
        costCents: s.costCents,
      };
    });

    const values = calculatePresentationValues({
      motherBatchYield: mother.yield,
      motherCostPerYieldUnit: mother.costPerYieldUnit,
      motherRecipeQty: input.motherRecipeQty,
      packagingCostCents,
      additionalCostCents,
      pricingMethod: input.pricingMethod as PricingMethod,
      desiredMarginPercent: input.desiredMarginPercent,
      currentFinalPriceCents: input.finalPriceCents,
    });

    const created = await prisma.recipePresentation.create({
      data: {
        recipeId: input.recipeId,
        name: input.name,
        sizeDescription: input.sizeDescription || null,
        motherRecipeQty: input.motherRecipeQty,
        motherRecipeUnit: input.motherRecipeUnit,
        presentationYield: values.presentationYield,
        packagingCostCents,
        additionalCostCents,
        totalCostCents: values.totalCostCents,
        pricingMethod: input.pricingMethod,
        desiredMarginPercent: input.desiredMarginPercent,
        suggestedPriceCents: values.suggestedPriceCents,
        finalPriceCents: values.finalPriceCents,
        realProfitCents: values.realProfitCents,
        realMarginPercent: values.realMarginPercent,
        isActive: true,
        isComposite: input.isComposite,
        notes: input.notes || null,
        materials: { create: formattedMaterials },
        subrecipes: { create: formattedSubrecipes },
      },
      include: {
        recipe: true,
        materials: true,
        subrecipes: true,
      },
    });

    return NextResponse.json({ success: true, data: created });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// PUT /api/presentaciones — Actualizar presentación
export async function PUT(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = updatePresentationSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const current = await prisma.recipePresentation.findUnique({
      where: { id: input.id },
      include: { recipe: true, materials: true, subrecipes: true },
    });
    if (!current) {
      return NextResponse.json(
        { success: false, error: "Presentación no encontrada" },
        { status: 404 }
      );
    }

    const effMethod = (input.pricingMethod ?? current.pricingMethod) as PricingMethod;
    const effDesiredMargin = input.desiredMarginPercent ?? current.desiredMarginPercent;
    if (effMethod === "MARGIN" && effDesiredMargin >= 100) {
      return NextResponse.json(
        { success: false, error: "El margen sobre venta debe ser menor al 100%" },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      if (Array.isArray(input.materials)) {
        await tx.presentationMaterial.deleteMany({ where: { presentationId: input.id } });
        if (input.materials.length > 0) {
          await tx.presentationMaterial.createMany({
            data: input.materials.map((m) => {
              const lineCost =
                m.totalCostCents !== undefined
                  ? m.totalCostCents
                  : Math.round(m.quantity * m.unitCostCents);
              return {
                presentationId: input.id,
                ingredientId: m.ingredientId || null,
                name: m.name,
                quantity: m.quantity,
                unit: m.unit,
                unitCostCents: m.unitCostCents,
                totalCostCents: lineCost,
              };
            }),
          });
        }
      }

      if (Array.isArray(input.subrecipes)) {
        await tx.presentationSubrecipe.deleteMany({ where: { presentationId: input.id } });
        if (input.subrecipes.length > 0) {
          await tx.presentationSubrecipe.createMany({
            data: input.subrecipes.map((s) => ({
              presentationId: input.id,
              subRecipeId: s.subRecipeId || null,
              name: s.name,
              quantity: s.quantity,
              unit: s.unit,
              costCents: s.costCents,
            })),
          });
        }
      }
    });

    const refreshed = await prisma.recipePresentation.findUnique({
      where: { id: input.id },
      include: { recipe: true, materials: true, subrecipes: true },
    });
    if (!refreshed) {
      return NextResponse.json(
        { success: false, error: "Presentación no encontrada" },
        { status: 404 }
      );
    }

    const packagingCostCents = refreshed.materials.reduce((sum, m) => sum + m.totalCostCents, 0);
    const additionalCostCents = refreshed.subrecipes.reduce((sum, s) => sum + s.costCents, 0);

    const values = calculatePresentationValues({
      motherBatchYield: refreshed.recipe.yield,
      motherCostPerYieldUnit: refreshed.recipe.costPerYieldUnit,
      motherRecipeQty: input.motherRecipeQty ?? refreshed.motherRecipeQty,
      packagingCostCents,
      additionalCostCents,
      pricingMethod: effMethod,
      desiredMarginPercent: effDesiredMargin,
      currentFinalPriceCents: input.finalPriceCents ?? refreshed.finalPriceCents,
    });

    const updated = await prisma.recipePresentation.update({
      where: { id: input.id },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.sizeDescription !== undefined && { sizeDescription: input.sizeDescription }),
        ...(input.motherRecipeQty !== undefined && { motherRecipeQty: input.motherRecipeQty }),
        ...(input.motherRecipeUnit !== undefined && { motherRecipeUnit: input.motherRecipeUnit }),
        ...(input.pricingMethod !== undefined && { pricingMethod: input.pricingMethod }),
        ...(input.desiredMarginPercent !== undefined && {
          desiredMarginPercent: input.desiredMarginPercent,
        }),
        ...(input.isActive !== undefined && { isActive: input.isActive }),
        ...(input.isComposite !== undefined && { isComposite: input.isComposite }),
        ...(input.notes !== undefined && { notes: input.notes }),
        packagingCostCents,
        additionalCostCents,
        totalCostCents: values.totalCostCents,
        presentationYield: values.presentationYield,
        suggestedPriceCents: values.suggestedPriceCents,
        finalPriceCents: values.finalPriceCents,
        realProfitCents: values.realProfitCents,
        realMarginPercent: values.realMarginPercent,
      },
      include: { recipe: true, materials: true, subrecipes: true },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// DELETE /api/presentaciones — Desactivación lógica
export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ success: false, error: "ID requerido" }, { status: 400 });

    const existing = await prisma.recipePresentation.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Presentación no encontrada" },
        { status: 404 }
      );
    }

    const deactivated = await prisma.recipePresentation.update({
      where: { id },
      data: { isActive: false },
    });

    return NextResponse.json({ success: true, data: deactivated });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
