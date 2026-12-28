import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/client";
import { prisma } from "@/lib/prisma";
import { normalizeToBase } from "@/lib/conversions";
import { getErrorMessage, getPrismaErrorCode, parseCalendarDateRD } from "@/lib/utils";
import { EXPENSE_TYPES, isSupplyPurchase, normalizeExpenseType } from "@/lib/services/accounting";
import { createExpense, getExpenses, getOrCreateExpenseCategories } from "@/lib/services/expenses";
import { deleteReceiptFile, isValidReceiptUrl } from "@/lib/services/receipt-storage";

const expenseTypeSchema = z.enum(EXPENSE_TYPES);
const paymentMethodSchema = z.enum(["EFECTIVO", "TRANSFERENCIA", "TARJETA"]);
const receiptUrlSchema = z
  .string()
  .trim()
  .max(200)
  .refine((val) => isValidReceiptUrl(val), "URL de factura inválida")
  .optional()
  .nullable();

const createCategorySchema = z.object({
  action: z.literal("CREATE_CATEGORY"),
  categoryName: z.string().trim().min(2, "El nombre debe tener al menos 2 caracteres").max(80),
});

const createExpenseSchema = z.object({
  action: z.literal("CREATE_EXPENSE").optional(),
  expenseType: expenseTypeSchema.default("OPERATIONAL"),
  expenseDate: z.string().trim().min(1, "La fecha es requerida"),
  categoryId: z.string().trim().min(1, "La categoría es requerida"),
  supplierId: z.string().trim().min(1).optional().nullable(),
  ingredientId: z.string().trim().min(1).optional().nullable(),
  concept: z.string().trim().min(2, "El concepto es requerido").max(200),
  quantity: z.number().finite().positive("La cantidad debe ser mayor a 0").optional().nullable(),
  unit: z.string().trim().max(40).optional().nullable(),
  unitPriceCents: z.number().int().positive("El precio unitario debe ser mayor a 0").optional().nullable(),
  amountCents: z.number().int().positive("El monto debe ser mayor a RD$ 0.00"),
  paymentMethod: paymentMethodSchema.default("EFECTIVO"),
  notes: z.string().trim().max(500).optional().nullable(),
  invoiceRef: z.string().trim().max(80).optional().nullable(),
  receiptImageUrl: receiptUrlSchema,
  updateCatalogPrice: z.boolean().optional().default(false),
});

const batchExpenseItemSchema = z.object({
  expenseType: expenseTypeSchema,
  categoryId: z.string().trim().min(1, "La categoría es requerida"),
  ingredientId: z.string().trim().min(1).optional().nullable(),
  concept: z.string().trim().min(2, "El concepto es requerido").max(200),
  quantity: z.number().finite().positive("La cantidad debe ser mayor a 0").optional().nullable(),
  unit: z.string().trim().max(40).optional().nullable(),
  unitPriceCents: z.number().int().positive().optional().nullable(),
  amountCents: z.number().int().positive("El monto debe ser mayor a RD$ 0.00"),
  notes: z.string().trim().max(500).optional().nullable(),
  updateCatalogPrice: z.boolean().optional().default(false),
});

const createBatchSchema = z.object({
  action: z.literal("CREATE_BATCH"),
  expenseDate: z.string().trim().min(1, "La fecha es requerida"),
  supplierId: z.string().trim().min(1).optional().nullable(),
  paymentMethod: paymentMethodSchema.default("EFECTIVO"),
  invoiceRef: z.string().trim().max(80).optional().nullable(),
  receiptImageUrl: receiptUrlSchema,
  items: z.array(batchExpenseItemSchema).min(1, "Selecciona al menos un gasto").max(100),
});

const updateExpenseSchema = z.object({
  id: z.string().trim().min(1, "ID del gasto requerido"),
  expenseType: expenseTypeSchema.optional(),
  expenseDate: z.string().trim().min(1).optional(),
  categoryId: z.string().trim().min(1).optional(),
  supplierId: z.string().trim().min(1).optional().nullable(),
  ingredientId: z.string().trim().min(1).optional().nullable(),
  concept: z.string().trim().min(2).max(200).optional(),
  quantity: z.number().finite().positive().optional().nullable(),
  unit: z.string().trim().max(40).optional().nullable(),
  unitPriceCents: z.number().int().positive().optional().nullable(),
  amountCents: z.number().int().positive("El monto debe ser mayor a RD$ 0.00").optional(),
  paymentMethod: paymentMethodSchema.optional(),
  notes: z.string().trim().max(500).optional().nullable(),
  invoiceRef: z.string().trim().max(80).optional().nullable(),
  receiptImageUrl: receiptUrlSchema,
});

async function parseJsonSafe(request: Request): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try {
    return { ok: true, body: await request.json() };
  } catch {
    return { ok: false };
  }
}

function mapPrismaErrorResponse(error: unknown, fallback: string) {
  const code = getPrismaErrorCode(error);
  if (code === "P2002") return NextResponse.json({ success: false, error: "El registro ya existe" }, { status: 409 });
  if (code === "P2003") {
    return NextResponse.json({ success: false, error: "Referencia inválida (categoría, suplidor o insumo)" }, { status: 400 });
  }
  if (code === "P2025") return NextResponse.json({ success: false, error: "Registro no encontrado" }, { status: 404 });
  return NextResponse.json({ success: false, error: getErrorMessage(error, fallback) }, { status: 500 });
}

function buildExpenseSummary(
  expenses: Array<{ expenseType: string; isIngredientPurchase: boolean; amountCents: number }>
) {
  let totalCents = 0;
  let ingredientCents = 0;
  let utensilCents = 0;
  let packagingCents = 0;
  let operationalCents = 0;

  for (const exp of expenses) {
    const type = normalizeExpenseType(exp);
    totalCents += exp.amountCents;
    if (type === "INGREDIENT") ingredientCents += exp.amountCents;
    else if (type === "UTENSIL") utensilCents += exp.amountCents;
    else if (type === "PACKAGING") packagingCents += exp.amountCents;
    else operationalCents += exp.amountCents;
  }

  return { totalCents, ingredientCents, utensilCents, packagingCents, operationalCents, count: expenses.length };
}

async function validateForeignKeysBatch(
  db: Prisma.TransactionClient | typeof prisma,
  refs: { categoryIds: string[]; supplierIds: string[]; ingredientIds: string[]; requireActive?: boolean }
): Promise<string | null> {
  const uniqCats = Array.from(new Set(refs.categoryIds.filter(Boolean)));
  const uniqSups = Array.from(new Set(refs.supplierIds.filter(Boolean)));
  const uniqIngs = Array.from(new Set(refs.ingredientIds.filter(Boolean)));
  const activeFilter = refs.requireActive ? { isActive: true } : {};

  const [foundCats, foundSups, foundIngs] = await Promise.all([
    uniqCats.length > 0
      ? db.expenseCategory.findMany({ where: { id: { in: uniqCats }, ...activeFilter }, select: { id: true } })
      : Promise.resolve([]),
    uniqSups.length > 0
      ? db.supplier.findMany({ where: { id: { in: uniqSups }, ...activeFilter }, select: { id: true } })
      : Promise.resolve([]),
    uniqIngs.length > 0
      ? db.ingredient.findMany({ where: { id: { in: uniqIngs }, ...activeFilter }, select: { id: true } })
      : Promise.resolve([]),
  ]);

  if (foundCats.length !== uniqCats.length) return "Una o más categorías seleccionadas no existen o están inactivas";
  if (foundSups.length !== uniqSups.length) return "El suplidor seleccionado no existe o está inactivo";
  if (foundIngs.length !== uniqIngs.length) return "Uno o más artículos del catálogo no existen o están inactivos";
  return null;
}

interface CatalogPriceUpdateOptions {
  tx: Prisma.TransactionClient;
  ingredient: { id: string; packageQty: number; packageUnit: string; baseUnit: string; density: number | null };
  unitPriceCents: number | null | undefined;
  amountCents: number;
  quantity: number | null | undefined;
  purchaseUnit: string | null | undefined;
}

async function applyIngredientCatalogPrice(opts: CatalogPriceUpdateOptions): Promise<void> {
  const { tx, ingredient, unitPriceCents, amountCents, quantity, purchaseUnit } = opts;
  if (purchaseUnit && purchaseUnit.trim()) {
    const cleanPurchase = purchaseUnit.trim().toLowerCase();
    const cleanPkg = ingredient.packageUnit.trim().toLowerCase();
    if (cleanPurchase !== cleanPkg && cleanPurchase !== "lote") {
      return;
    }
  }
  const derivedUnitPriceCents =
    unitPriceCents ?? (quantity && quantity > 0 ? Math.round(amountCents / quantity) : amountCents);
  if (derivedUnitPriceCents <= 0 || ingredient.packageQty <= 0) return;

  const norm = normalizeToBase(
    ingredient.packageQty,
    ingredient.packageUnit,
    ingredient.baseUnit,
    ingredient.density ?? undefined
  );
  const divisor = norm.ok && norm.value > 0 ? norm.value : ingredient.packageQty;
  if (divisor <= 0) return;

  await tx.ingredient.update({
    where: { id: ingredient.id },
    data: { packagePriceCents: derivedUnitPriceCents, costPerBaseUnit: derivedUnitPriceCents / 100 / divisor },
  });
}

async function handleCreateCategory(rawBody: unknown) {
  const parsed = createCategorySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || "Nombre de categoría inválido" },
      { status: 400 }
    );
  }
  const targetLower = parsed.data.categoryName.toLowerCase();
  const existing = await prisma.expenseCategory.findMany({ select: { name: true } });
  if (existing.some((c) => c.name.trim().toLowerCase() === targetLower)) {
    return NextResponse.json({ success: false, error: "Ya existe una categoría con ese nombre" }, { status: 409 });
  }
  const createdCat = await prisma.expenseCategory.create({
    data: { name: parsed.data.categoryName, isActive: true },
  });
  return NextResponse.json({ success: true, data: createdCat }, { status: 201 });
}

async function handleCreateBatch(rawBody: unknown) {
  const parsed = createBatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || "Datos del lote inválidos" },
      { status: 400 }
    );
  }
  const input = parsed.data;
  const expenseDate = parseCalendarDateRD(input.expenseDate, "noon");
  if (!expenseDate) {
    return NextResponse.json({ success: false, error: "Fecha de factura inválida" }, { status: 400 });
  }
  if (input.items.some((it) => it.expenseType === "OPERATIONAL" && (it.ingredientId || it.updateCatalogPrice))) {
    return NextResponse.json(
      { success: false, error: "Un gasto operativo no puede vincularse al catálogo ni actualizar precios" },
      { status: 400 }
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const fkError = await validateForeignKeysBatch(tx, {
      categoryIds: input.items.map((it) => it.categoryId),
      supplierIds: input.supplierId ? [input.supplierId] : [],
      ingredientIds: input.items.map((it) => it.ingredientId ?? "").filter(Boolean),
      requireActive: true,
    });
    if (fkError) return { error: fkError };

    const updateIds = Array.from(
      new Set(
        input.items
          .filter((it) => it.ingredientId && it.updateCatalogPrice)
          .map((it) => it.ingredientId as string)
      )
    );
    const ingredientsToUpdate =
      updateIds.length > 0
        ? await tx.ingredient.findMany({
            where: { id: { in: updateIds } },
            select: { id: true, packageQty: true, packageUnit: true, baseUnit: true, density: true },
          })
        : [];
    const ingMap = new Map(ingredientsToUpdate.map((ing) => [ing.id, ing]));

    const saved = [];
    for (const item of input.items) {
      const expense = await createExpense(
        {
          expenseDate,
          expenseType: item.expenseType,
          categoryId: item.categoryId,
          supplierId: input.supplierId || null,
          ingredientId: item.ingredientId || null,
          concept: item.concept,
          quantity: item.quantity ?? null,
          unit: item.unit || null,
          unitPriceCents: item.unitPriceCents ?? null,
          amountCents: item.amountCents,
          paymentMethod: input.paymentMethod,
          notes: item.notes || null,
          invoiceRef: input.invoiceRef || null,
          receiptImageUrl: input.receiptImageUrl || null,
        },
        tx
      );
      const ing = item.ingredientId && item.updateCatalogPrice ? ingMap.get(item.ingredientId) : undefined;
      if (ing) {
        await applyIngredientCatalogPrice({
          tx,
          ingredient: ing,
          unitPriceCents: item.unitPriceCents,
          amountCents: item.amountCents,
          quantity: item.quantity,
          purchaseUnit: item.unit,
        });
      }
      saved.push(expense);
    }
    return { saved };
  });

  if ("error" in result) {
    return NextResponse.json({ success: false, error: result.error }, { status: 404 });
  }
  return NextResponse.json({ success: true, data: result.saved, count: result.saved.length }, { status: 201 });
}

// GET /api/gastos — Lista compras y gastos con filtros y resumen por tipo
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const typeParam = searchParams.get("type");
    const categoryId = searchParams.get("categoryId");
    const fromParam = searchParams.get("from");
    const toParam = searchParams.get("to");
    const query = searchParams.get("q");
    const limitParam = Number(searchParams.get("limit") ?? "200");
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(500, Math.floor(limitParam)) : 200;

    let expenseType: z.infer<typeof expenseTypeSchema> | undefined;
    if (typeParam && typeParam !== "ALL") {
      const parsedType = expenseTypeSchema.safeParse(typeParam);
      if (!parsedType.success) {
        return NextResponse.json({ success: false, error: "Tipo de gasto inválido" }, { status: 400 });
      }
      expenseType = parsedType.data;
    }

    const parsedFrom = fromParam ? parseCalendarDateRD(fromParam, "start") : null;
    const parsedTo = toParam ? parseCalendarDateRD(toParam, "end") : null;
    if (fromParam && !parsedFrom) return NextResponse.json({ success: false, error: "Fecha inicial inválida" }, { status: 400 });
    if (toParam && !parsedTo) return NextResponse.json({ success: false, error: "Fecha final inválida" }, { status: 400 });
    if (parsedFrom && parsedTo && parsedFrom > parsedTo) {
      return NextResponse.json({ success: false, error: "La fecha inicial no puede ser posterior a la final" }, { status: 400 });
    }

    const [categories, expenses] = await Promise.all([
      getOrCreateExpenseCategories(),
      getExpenses({ startDate: fromParam, endDate: toParam, expenseType, categoryId, searchQuery: query, limit }),
    ]);

    return NextResponse.json({ success: true, data: { expenses, categories, summary: buildExpenseSummary(expenses) } });
  } catch (error: unknown) {
    return mapPrismaErrorResponse(error, "Error al cargar gastos y compras");
  }
}

// POST /api/gastos — Crear categoría, gasto individual o lote desde factura
export async function POST(request: Request) {
  try {
    const jsonResult = await parseJsonSafe(request);
    if (!jsonResult.ok) return NextResponse.json({ success: false, error: "Cuerpo JSON inválido" }, { status: 400 });

    const rawBody = jsonResult.body;
    const action =
      typeof rawBody === "object" && rawBody !== null && "action" in rawBody
        ? (rawBody as { action?: unknown }).action
        : undefined;
    if (action === "CREATE_CATEGORY") return await handleCreateCategory(rawBody);
    if (action === "CREATE_BATCH") return await handleCreateBatch(rawBody);

    const parsed = createExpenseSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos del gasto inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const expenseDate = parseCalendarDateRD(input.expenseDate, "noon");
    if (!expenseDate) return NextResponse.json({ success: false, error: "Fecha de gasto inválida" }, { status: 400 });
    if (input.expenseType === "OPERATIONAL" && (input.ingredientId || input.updateCatalogPrice)) {
      return NextResponse.json(
        { success: false, error: "Un gasto operativo no puede vincularse al catálogo ni actualizar precios" },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const fkError = await validateForeignKeysBatch(tx, {
        categoryIds: [input.categoryId],
        supplierIds: input.supplierId ? [input.supplierId] : [],
        ingredientIds: input.ingredientId ? [input.ingredientId] : [],
        requireActive: true,
      });
      if (fkError) return { error: fkError };

      const expense = await createExpense({ ...input, expenseDate }, tx);
      if (input.ingredientId && input.updateCatalogPrice) {
        const ing = await tx.ingredient.findUnique({
          where: { id: input.ingredientId },
          select: { id: true, packageQty: true, packageUnit: true, baseUnit: true, density: true },
        });
        if (ing) {
          await applyIngredientCatalogPrice({
            tx,
            ingredient: ing,
            unitPriceCents: input.unitPriceCents,
            amountCents: input.amountCents,
            quantity: input.quantity,
            purchaseUnit: input.unit,
          });
        }
      }
      return { expense };
    });

    if ("error" in result) return NextResponse.json({ success: false, error: result.error }, { status: 404 });
    return NextResponse.json({ success: true, data: result.expense }, { status: 201 });
  } catch (error: unknown) {
    return mapPrismaErrorResponse(error, "Error al registrar gasto o compra");
  }
}

// PUT /api/gastos — Editar compra o gasto existente
export async function PUT(request: Request) {
  try {
    const jsonResult = await parseJsonSafe(request);
    if (!jsonResult.ok) return NextResponse.json({ success: false, error: "Cuerpo JSON inválido" }, { status: 400 });

    const parsed = updateExpenseSchema.safeParse(jsonResult.body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos de actualización inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.operationalExpense.findUnique({ where: { id: input.id } });
      if (!existing) return { status: 404, error: "Registro no encontrado" };

      const nextType = input.expenseType ?? normalizeExpenseType(existing);
      const nextIngId = input.ingredientId !== undefined ? input.ingredientId : existing.ingredientId;
      if (nextType === "OPERATIONAL" && nextIngId) {
        return { status: 400, error: "Un gasto operativo no puede vincularse al catálogo" };
      }

      const fkError = await validateForeignKeysBatch(tx, {
        categoryIds: input.categoryId ? [input.categoryId] : [],
        supplierIds: input.supplierId ? [input.supplierId] : [],
        ingredientIds: input.ingredientId ? [input.ingredientId] : [],
      });
      if (fkError) return { status: 404, error: fkError };

      const updateData: Prisma.OperationalExpenseUncheckedUpdateInput = {};
      if (input.expenseDate !== undefined) {
        const parsedDate = parseCalendarDateRD(input.expenseDate, "noon");
        if (!parsedDate) return { status: 400, error: "Fecha inválida" };
        updateData.expenseDate = parsedDate;
      }
      if (input.expenseType !== undefined) {
        updateData.expenseType = input.expenseType;
        updateData.isIngredientPurchase = isSupplyPurchase({ expenseType: input.expenseType });
      }
      if (input.categoryId !== undefined) updateData.categoryId = input.categoryId;
      if (input.supplierId !== undefined) updateData.supplierId = input.supplierId || null;
      if (input.ingredientId !== undefined) updateData.ingredientId = input.ingredientId || null;
      if (input.concept !== undefined) updateData.concept = input.concept;
      if (input.quantity !== undefined) updateData.quantity = input.quantity ?? null;
      if (input.unit !== undefined) updateData.unit = input.unit || null;
      if (input.unitPriceCents !== undefined) updateData.unitPriceCents = input.unitPriceCents ?? null;
      if (input.amountCents !== undefined) updateData.amountCents = input.amountCents;
      if (input.paymentMethod !== undefined) updateData.paymentMethod = input.paymentMethod;
      if (input.notes !== undefined) updateData.notes = input.notes || null;
      if (input.invoiceRef !== undefined) updateData.invoiceRef = input.invoiceRef || null;
      if (input.receiptImageUrl !== undefined) updateData.receiptImageUrl = input.receiptImageUrl || null;

      const updated = await tx.operationalExpense.update({
        where: { id: input.id },
        data: updateData,
        include: { category: true, supplier: true, ingredient: true },
      });
      return { updated };
    });

    if ("error" in outcome) {
      return NextResponse.json({ success: false, error: outcome.error }, { status: outcome.status });
    }
    return NextResponse.json({ success: true, data: outcome.updated });
  } catch (error: unknown) {
    return mapPrismaErrorResponse(error, "Error al actualizar gasto o compra");
  }
}

// DELETE /api/gastos — Eliminar gasto y limpiar imagen de factura huérfana si nadie más la usa
export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    if (!id) return NextResponse.json({ success: false, error: "ID de gasto requerido" }, { status: 400 });

    const deleted = await prisma.operationalExpense.delete({ where: { id } });
    if (deleted.receiptImageUrl && isValidReceiptUrl(deleted.receiptImageUrl)) {
      const remainingRefs = await prisma.operationalExpense.count({
        where: { receiptImageUrl: deleted.receiptImageUrl },
      });
      if (remainingRefs === 0) {
        await deleteReceiptFile(path.basename(deleted.receiptImageUrl));
      }
    }

    return NextResponse.json({ success: true, message: "Registro eliminado" });
  } catch (error: unknown) {
    return mapPrismaErrorResponse(error, "Error al eliminar registro");
  }
}
