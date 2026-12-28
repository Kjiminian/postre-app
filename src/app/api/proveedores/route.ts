import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/client";
import { prisma } from "@/lib/prisma";

const createSupplierSchema = z.object({
  name: z.string().trim().min(1, "El nombre del suplidor es requerido").max(150),
  phone: z.string().trim().max(60).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

const updateSupplierSchema = z.object({
  id: z.string().trim().min(1, "ID de suplidor requerido"),
  name: z.string().trim().min(1, "El nombre del suplidor es requerido").max(150).optional(),
  phone: z.string().trim().max(60).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().optional(),
});

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Error inesperado en suplidores";
}

async function hasDuplicateName(name: string, excludeId?: string): Promise<boolean> {
  const normalized = name.trim().toLowerCase();
  const existing = await prisma.supplier.findMany({
    select: { id: true, name: true },
  });
  return existing.some(
    (s) => s.id !== excludeId && s.name.trim().toLowerCase() === normalized
  );
}

// GET /api/proveedores
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const includeInactive = searchParams.get("includeInactive") === "true";
    const includeIngredients = searchParams.get("includeIngredients") === "true";

    const where: Prisma.SupplierWhereInput = {};
    if (!includeInactive) {
      where.isActive = true;
    }

    const suppliers = await prisma.supplier.findMany({
      where,
      include: {
        _count: { select: { ingredients: true } },
        ...(includeIngredients
          ? {
              ingredients: {
                where: { isActive: true },
                select: {
                  id: true,
                  name: true,
                  referenceSize: true,
                  packagePriceCents: true,
                  packageQty: true,
                  packageUnit: true,
                },
                orderBy: { name: "asc" as const },
              },
            }
          : {}),
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({ success: true, data: suppliers });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// POST /api/proveedores
export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = createSupplierSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    if (await hasDuplicateName(input.name)) {
      return NextResponse.json(
        { success: false, error: "Ya existe un suplidor con ese nombre" },
        { status: 409 }
      );
    }

    const created = await prisma.supplier.create({
      data: {
        name: input.name,
        phone: input.phone || null,
        notes: input.notes || null,
        isActive: true,
      },
      include: {
        _count: { select: { ingredients: true } },
      },
    });

    return NextResponse.json({ success: true, data: created });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// PUT /api/proveedores
export async function PUT(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = updateSupplierSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const existing = await prisma.supplier.findUnique({ where: { id: input.id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Suplidor no encontrado" }, { status: 404 });
    }

    if (input.name && (await hasDuplicateName(input.name, input.id))) {
      return NextResponse.json(
        { success: false, error: "Ya existe un suplidor con ese nombre" },
        { status: 409 }
      );
    }

    const data: Prisma.SupplierUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.phone !== undefined) data.phone = input.phone || null;
    if (input.notes !== undefined) data.notes = input.notes || null;
    if (input.isActive !== undefined) data.isActive = input.isActive;

    const updated = await prisma.supplier.update({
      where: { id: input.id },
      data,
      include: {
        _count: { select: { ingredients: true } },
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// DELETE /api/proveedores — Desactivación lógica
export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ success: false, error: "ID requerido" }, { status: 400 });
    }

    const existing = await prisma.supplier.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Suplidor no encontrado" }, { status: 404 });
    }

    const deactivated = await prisma.supplier.update({
      where: { id },
      data: { isActive: false },
      include: {
        _count: { select: { ingredients: true } },
      },
    });

    return NextResponse.json({ success: true, data: deactivated });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
