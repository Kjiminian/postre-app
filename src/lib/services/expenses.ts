// Servicio de Gastos y Compras — K_Sweet (RF-019, RF-020)
import { Prisma } from "@/generated/client";
import { prisma } from "@/lib/prisma";
import { getPrismaErrorCode, parseCalendarDateRD } from "@/lib/utils";
import { PaymentMethod } from "@/types";
import { ExpenseType, isSupplyPurchase } from "./accounting";

export const DEFAULT_EXPENSE_CATEGORIES = [
  "Compra de Ingredientes",
  "Utensilios y Equipos",
  "Empaques y Decoración",
  "Gas y Electricidad",
  "Transporte y Delivery",
  "Publicidad y Redes",
  "Mantenimiento y Limpieza",
  "Otros Gastos",
] as const;

export interface CreateExpenseInput {
  expenseDate: Date | string;
  expenseType: ExpenseType;
  categoryId: string;
  supplierId?: string | null;
  ingredientId?: string | null;
  concept: string;
  quantity?: number | null;
  unit?: string | null;
  unitPriceCents?: number | null;
  amountCents: number;
  paymentMethod: PaymentMethod;
  notes?: string | null;
  invoiceRef?: string | null;
  receiptImageUrl?: string | null;
}

export interface ExpenseQueryFilters {
  startDate?: string | null;
  endDate?: string | null;
  expenseType?: ExpenseType;
  categoryId?: string | null;
  searchQuery?: string | null;
  limit?: number;
}

/**
 * Registra un gasto o compra dentro del cliente Prisma o transacción dada.
 * Las compras de ingredientes y empaques se marcan para evitar doble conteo con COGS (RF-020).
 */
export async function createExpense(
  input: CreateExpenseInput,
  db: Prisma.TransactionClient | typeof prisma = prisma
) {
  if (input.amountCents <= 0) {
    throw new Error("El importe del gasto debe ser mayor a RD$ 0.00");
  }

  const parsedDate =
    input.expenseDate instanceof Date
      ? input.expenseDate
      : parseCalendarDateRD(input.expenseDate, "noon");
  if (!parsedDate) {
    throw new Error("La fecha del gasto es inválida");
  }

  return db.operationalExpense.create({
    data: {
      expenseDate: parsedDate,
      expenseType: input.expenseType,
      categoryId: input.categoryId,
      supplierId: input.supplierId || null,
      ingredientId: input.ingredientId || null,
      concept: input.concept,
      quantity: input.quantity ?? null,
      unit: input.unit || null,
      unitPriceCents: input.unitPriceCents ?? null,
      amountCents: input.amountCents,
      paymentMethod: input.paymentMethod,
      notes: input.notes || null,
      invoiceRef: input.invoiceRef || null,
      receiptImageUrl: input.receiptImageUrl || null,
      isIngredientPurchase: isSupplyPurchase({ expenseType: input.expenseType }),
    },
    include: {
      category: true,
      supplier: true,
      ingredient: true,
    },
  });
}

/**
 * Asegura de forma idempotente que existan las categorías base de gastos y compras.
 */
export async function getOrCreateExpenseCategories() {
  const existing = await prisma.expenseCategory.findMany({
    orderBy: { name: "asc" },
  });

  const existingNames = new Set(existing.map((c) => c.name.trim().toLowerCase()));
  const missing = DEFAULT_EXPENSE_CATEGORIES.filter(
    (name) => !existingNames.has(name.toLowerCase())
  );

  if (missing.length > 0) {
    try {
      await prisma.expenseCategory.createMany({
        data: missing.map((name) => ({ name, isActive: true })),
      });
    } catch (error: unknown) {
      if (getPrismaErrorCode(error) !== "P2002") throw error;
    }
    return prisma.expenseCategory.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
    });
  }

  return existing.filter((c) => c.isActive);
}

/**
 * Lista gastos y compras filtrados con sus relaciones tipadas.
 */
export async function getExpenses(filters?: ExpenseQueryFilters) {
  const where: Prisma.OperationalExpenseWhereInput = {};

  if (filters?.startDate || filters?.endDate) {
    const dateFilter: Prisma.DateTimeFilter = {};
    if (filters.startDate) {
      const start = parseCalendarDateRD(filters.startDate, "start");
      if (start) dateFilter.gte = start;
    }
    if (filters.endDate) {
      const end = parseCalendarDateRD(filters.endDate, "end");
      if (end) dateFilter.lte = end;
    }
    where.expenseDate = dateFilter;
  }

  if (filters?.expenseType) where.expenseType = filters.expenseType;
  if (filters?.categoryId && filters.categoryId !== "ALL") where.categoryId = filters.categoryId;

  const query = filters?.searchQuery?.trim();
  if (query) {
    where.OR = [
      { concept: { contains: query } },
      { notes: { contains: query } },
      { supplier: { name: { contains: query } } },
      { ingredient: { name: { contains: query } } },
    ];
  }

  return prisma.operationalExpense.findMany({
    where,
    include: {
      category: true,
      supplier: true,
      ingredient: true,
    },
    orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
    ...(filters?.limit ? { take: filters.limit } : {}),
  });
}
