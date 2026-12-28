import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isSupplyPurchase } from "@/lib/services/accounting";

const DEFAULT_CASH_FUND_CENTS = 300000;

const closeWeekSchema = z.object({
  weekStart: z.string().trim().optional().nullable(),
  weekEnd: z.string().trim().optional().nullable(),
  date: z.string().trim().optional().nullable(),
  cashFundCents: z.coerce.number().int().min(0, "El fondo de caja no puede ser negativo").default(0),
  countedCashCents: z.coerce.number().int().min(0, "El conteo físico no puede ser negativo").default(0),
  notes: z.string().trim().max(500).optional().nullable(),
});

function parseReferenceDate(dateParam?: string | null): Date | null {
  if (!dateParam) return new Date();
  const normalized = dateParam.includes("T") ? dateParam : `${dateParam}T12:00:00`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getWeekBounds(date: Date) {
  const d = new Date(date);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);
  monday.setHours(0, 0, 0, 0);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);

  return { weekStart: monday, weekEnd: sunday };
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Error inesperado en cuadre semanal";
}

// GET /api/cuadre — Resumen de la semana actual o específica
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const dateParam = searchParams.get("date");
    const targetDate = parseReferenceDate(dateParam);
    if (!targetDate) {
      return NextResponse.json({ success: false, error: "Fecha de referencia inválida" }, { status: 400 });
    }

    const { weekStart, weekEnd } = getWeekBounds(targetDate);

    const [sales, expenses, closedRecord] = await Promise.all([
      prisma.sale.findMany({
        where: {
          status: "ACTIVE",
          saleDate: { gte: weekStart, lte: weekEnd },
        },
        include: {
          items: true,
          payments: true,
        },
      }),
      prisma.operationalExpense.findMany({
        where: {
          expenseDate: { gte: weekStart, lte: weekEnd },
        },
        include: { category: true },
      }),
      prisma.weeklyClose.findFirst({
        where: {
          weekStart: {
            gte: new Date(weekStart.getTime() - 1000),
            lte: new Date(weekStart.getTime() + 1000),
          },
        },
      }),
    ]);

    let invoicedCents = 0;
    let collectedCents = 0;
    let costOfGoodsCents = 0;
    let cashCollectedCents = 0;
    let giftOrInternalCount = 0;

    for (const s of sales) {
      costOfGoodsCents += s.totalCostCents;
      if (s.saleType === "SALE") {
        invoicedCents += s.totalCents;
        collectedCents += s.collectedCents;
        for (const p of s.payments) {
          if (p.method === "EFECTIVO") {
            cashCollectedCents += p.amountCents;
          }
        }
      } else {
        giftOrInternalCount += 1;
      }
    }

    let operationalExpCents = 0;
    let cashExpensesCents = 0;

    for (const e of expenses) {
      // RF-020: compras de ingredientes/empaques ya están en COGS de recetas
      if (!isSupplyPurchase(e)) {
        operationalExpCents += e.amountCents;
      }
      if (e.paymentMethod === "EFECTIVO") {
        cashExpensesCents += e.amountCents;
      }
    }

    const pendingCents = Math.max(0, invoicedCents - collectedCents);
    const netResultCents = invoicedCents - costOfGoodsCents - operationalExpCents;
    const cashFundCents = closedRecord ? closedRecord.cashFundCents : DEFAULT_CASH_FUND_CENTS;
    const expectedCashCents = cashFundCents + cashCollectedCents - cashExpensesCents;

    return NextResponse.json({
      success: true,
      data: {
        weekStart: weekStart.toISOString(),
        weekEnd: weekEnd.toISOString(),
        invoicedCents,
        collectedCents,
        pendingCents,
        costOfGoodsCents,
        operationalExpCents,
        netResultCents,
        cashFundCents,
        cashCollectedCents,
        cashExpensesCents,
        expectedCashCents,
        salesCount: sales.length,
        giftOrInternalCount,
        expensesCount: expenses.length,
        closedRecord,
      },
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// POST /api/cuadre — Registrar arqueo físico y cerrar semana
export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = closeWeekSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos de cierre inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const refSource = input.date || input.weekStart || null;
    const refDate = parseReferenceDate(refSource);
    if (!refDate) {
      return NextResponse.json({ success: false, error: "Fecha de cierre inválida" }, { status: 400 });
    }

    const { weekStart, weekEnd } = getWeekBounds(refDate);

    const existingClose = await prisma.weeklyClose.findFirst({
      where: {
        weekStart: {
          gte: new Date(weekStart.getTime() - 1000),
          lte: new Date(weekStart.getTime() + 1000),
        },
        isClosed: true,
      },
    });

    if (existingClose) {
      return NextResponse.json(
        { success: false, error: "Esta semana ya fue cerrada y auditada" },
        { status: 409 }
      );
    }

    const [sales, expenses] = await Promise.all([
      prisma.sale.findMany({
        where: { status: "ACTIVE", saleDate: { gte: weekStart, lte: weekEnd } },
        include: { payments: true },
      }),
      prisma.operationalExpense.findMany({
        where: { expenseDate: { gte: weekStart, lte: weekEnd } },
      }),
    ]);

    let invoicedCents = 0;
    let collectedCents = 0;
    let costOfGoodsCents = 0;
    let cashCollectedCents = 0;

    for (const s of sales) {
      costOfGoodsCents += s.totalCostCents;
      if (s.saleType === "SALE") {
        invoicedCents += s.totalCents;
        collectedCents += s.collectedCents;
        for (const p of s.payments) {
          if (p.method === "EFECTIVO") cashCollectedCents += p.amountCents;
        }
      }
    }

    let operationalExpCents = 0;
    let cashExpensesCents = 0;
    for (const e of expenses) {
      if (!isSupplyPurchase(e)) {
        operationalExpCents += e.amountCents;
      }
      if (e.paymentMethod === "EFECTIVO") cashExpensesCents += e.amountCents;
    }

    const expectedCashCents = input.cashFundCents + cashCollectedCents - cashExpensesCents;
    const cashDifferenceCents = input.countedCashCents - expectedCashCents;
    const pendingCents = Math.max(0, invoicedCents - collectedCents);

    const saved = await prisma.weeklyClose.upsert({
      where: { weekStart },
      create: {
        weekStart,
        weekEnd,
        invoicedCents,
        collectedCents,
        pendingCents,
        costOfGoodsCents,
        operationalExpCents,
        netResultCents: invoicedCents - costOfGoodsCents - operationalExpCents,
        cashFundCents: input.cashFundCents,
        expectedCashCents,
        countedCashCents: input.countedCashCents,
        cashDifferenceCents,
        isClosed: true,
        closedAt: new Date(),
        notes: input.notes || null,
      },
      update: {
        invoicedCents,
        collectedCents,
        pendingCents,
        costOfGoodsCents,
        operationalExpCents,
        netResultCents: invoicedCents - costOfGoodsCents - operationalExpCents,
        cashFundCents: input.cashFundCents,
        expectedCashCents,
        countedCashCents: input.countedCashCents,
        cashDifferenceCents,
        isClosed: true,
        closedAt: new Date(),
        notes: input.notes || null,
      },
    });

    return NextResponse.json({ success: true, data: saved });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
