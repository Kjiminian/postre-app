import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/client";
import { prisma } from "@/lib/prisma";
import { normalizeToBase } from "@/lib/conversions";

const categorySchema = z.enum(["INGREDIENT", "PACKAGING", "DECORATION", "UTENSIL"]);

const createIngredientSchema = z.object({
  name: z.string().trim().min(1, "El nombre es requerido").max(200),
  category: categorySchema.default("INGREDIENT"),
  referenceSize: z.string().trim().max(120).optional().nullable(),
  supplierId: z.string().trim().min(1).optional().nullable(),
  packagePriceCents: z.number().int().positive("El precio de empaque debe ser mayor a 0"),
  packageQty: z.number().positive("La cantidad de empaque debe ser mayor a 0"),
  packageUnit: z.string().trim().min(1).default("unidad"),
  baseUnit: z.string().trim().min(1).default("unidad"),
  density: z.number().positive().optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

const updateIngredientSchema = z.object({
  id: z.string().trim().min(1, "ID de ingrediente requerido"),
  name: z.string().trim().min(1).max(200).optional(),
  category: categorySchema.optional(),
  referenceSize: z.string().trim().max(120).optional().nullable(),
  supplierId: z.string().trim().min(1).optional().nullable(),
  packagePriceCents: z.number().int().positive().optional(),
  packageQty: z.number().positive().optional(),
  packageUnit: z.string().trim().min(1).optional(),
  baseUnit: z.string().trim().min(1).optional(),
  density: z.number().positive().optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().optional(),
  reviewFlag: z.boolean().optional(),
});

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Error inesperado en ingredientes";
}

// GET /api/ingredientes — Lista insumos, empaques y decoraciones
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category");
    const includeInactive = searchParams.get("includeInactive") === "true";

    const where: Prisma.IngredientWhereInput = {};
    if (!includeInactive) where.isActive = true;
    if (category && category !== "ALL") where.category = category;

    const items = await prisma.ingredient.findMany({
      where,
      include: { supplier: true },
      orderBy: { name: "asc" },
    });

    const dtos = items.map((i) => ({
      id: i.id,
      name: i.name,
      category: i.category,
      referenceSize: i.referenceSize,
      supplierId: i.supplierId,
      supplierName: i.supplier ? i.supplier.name : null,
      packagePriceCents: i.packagePriceCents,
      packageQty: i.packageQty,
      packageUnit: i.packageUnit,
      baseUnit: i.baseUnit,
      costPerBaseUnit: i.costPerBaseUnit,
      density: i.density,
      reviewFlag: i.reviewFlag,
      isActive: i.isActive,
      notes: i.notes,
      importedFrom: i.importedFrom,
    }));

    return NextResponse.json({ success: true, data: dtos });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// POST /api/ingredientes — Crear nuevo ingrediente / empaque / decoración
export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = createIngredientSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const pUnit = input.packageUnit || input.baseUnit || "unidad";
    const bUnit = input.baseUnit || "unidad";
    const densityVal = input.density ?? undefined;
    const norm = normalizeToBase(input.packageQty, pUnit, bUnit, densityVal);
    const divisor = norm.ok && norm.value > 0 ? norm.value : input.packageQty;
    const costPerBaseUnit = input.packagePriceCents / 100 / divisor;

    const created = await prisma.ingredient.create({
      data: {
        name: input.name,
        category: input.category,
        referenceSize: input.referenceSize || null,
        supplierId: input.supplierId || null,
        packagePriceCents: input.packagePriceCents,
        packageQty: input.packageQty,
        packageUnit: pUnit,
        baseUnit: bUnit,
        costPerBaseUnit,
        density: densityVal ?? null,
        notes: input.notes || null,
        isActive: true,
      },
      include: { supplier: true },
    });

    return NextResponse.json({ success: true, data: created });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// PUT /api/ingredientes — Actualizar ingrediente existente
export async function PUT(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = updateIngredientSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const existing = await prisma.ingredient.findUnique({ where: { id: input.id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Ingrediente no encontrado" }, { status: 404 });
    }

    const data: Prisma.IngredientUncheckedUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.category !== undefined) data.category = input.category;
    if (input.referenceSize !== undefined) data.referenceSize = input.referenceSize || null;
    if (input.supplierId !== undefined) data.supplierId = input.supplierId || null;
    if (input.packagePriceCents !== undefined) data.packagePriceCents = input.packagePriceCents;
    if (input.packageQty !== undefined) data.packageQty = input.packageQty;
    if (input.packageUnit !== undefined) data.packageUnit = input.packageUnit;
    if (input.baseUnit !== undefined) data.baseUnit = input.baseUnit;
    if (input.density !== undefined) data.density = input.density ?? null;
    if (input.notes !== undefined) data.notes = input.notes || null;
    if (input.isActive !== undefined) data.isActive = input.isActive;
    if (input.reviewFlag !== undefined) data.reviewFlag = input.reviewFlag;

    const effPriceCents = input.packagePriceCents ?? existing.packagePriceCents;
    const effQty = input.packageQty ?? existing.packageQty;
    const effPUnit = input.packageUnit ?? existing.packageUnit;
    const effBUnit = input.baseUnit ?? existing.baseUnit;
    const effDensity =
      input.density !== undefined ? input.density ?? undefined : existing.density ?? undefined;

    if (
      effQty > 0 &&
      (input.packagePriceCents !== undefined ||
        input.packageQty !== undefined ||
        input.packageUnit !== undefined ||
        input.baseUnit !== undefined ||
        input.density !== undefined)
    ) {
      const norm = normalizeToBase(effQty, effPUnit, effBUnit, effDensity);
      const divisor = norm.ok && norm.value > 0 ? norm.value : effQty;
      data.costPerBaseUnit = effPriceCents / 100 / divisor;
    }

    const updated = await prisma.ingredient.update({
      where: { id: input.id },
      data,
      include: { supplier: true },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// DELETE /api/ingredientes — Soft delete para preservar histórico
export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ success: false, error: "ID requerido" }, { status: 400 });

    const existing = await prisma.ingredient.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Ingrediente no encontrado" }, { status: 404 });
    }

    const deactivated = await prisma.ingredient.update({
      where: { id },
      data: { isActive: false },
    });

    return NextResponse.json({ success: true, data: deactivated });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
