import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/client";
import { prisma } from "@/lib/prisma";
import { getErrorMessage, parseCalendarDateRD } from "@/lib/utils";
import { calculateAccountingSummary } from "@/lib/services/accounting";

const presetSchema = z.enum(["ALL", "MONTH", "QUARTER", "YEAR", "CUSTOM"]);

function toISODateLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function resolvePeriodBounds(
  preset: z.infer<typeof presetSchema>,
  fromParam: string | null,
  toParam: string | null
):
  | { ok: true; from: Date | null; to: Date | null; fromStr: string | null; toStr: string | null }
  | { ok: false; error: string } {
  const now = new Date();

  if (preset === "ALL") {
    return { ok: true, from: null, to: null, fromStr: null, toStr: null };
  }
  if (preset === "MONTH") {
    const startStr = toISODateLocal(new Date(now.getFullYear(), now.getMonth(), 1));
    const endStr = toISODateLocal(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    return {
      ok: true,
      from: parseCalendarDateRD(startStr, "start"),
      to: parseCalendarDateRD(endStr, "end"),
      fromStr: startStr,
      toStr: endStr,
    };
  }
  if (preset === "QUARTER") {
    const startStr = toISODateLocal(new Date(now.getFullYear(), now.getMonth() - 2, 1));
    const endStr = toISODateLocal(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    return {
      ok: true,
      from: parseCalendarDateRD(startStr, "start"),
      to: parseCalendarDateRD(endStr, "end"),
      fromStr: startStr,
      toStr: endStr,
    };
  }
  if (preset === "YEAR") {
    const startStr = `${now.getFullYear()}-01-01`;
    const endStr = `${now.getFullYear()}-12-31`;
    return {
      ok: true,
      from: parseCalendarDateRD(startStr, "start"),
      to: parseCalendarDateRD(endStr, "end"),
      fromStr: startStr,
      toStr: endStr,
    };
  }

  const from = fromParam ? parseCalendarDateRD(fromParam, "start") : null;
  const to = toParam ? parseCalendarDateRD(toParam, "end") : null;

  if (fromParam && !from) {
    return { ok: false, error: "Fecha inicial inválida (use formato YYYY-MM-DD real)" };
  }
  if (toParam && !to) {
    return { ok: false, error: "Fecha final inválida (use formato YYYY-MM-DD real)" };
  }
  if (from && to && from > to) {
    return { ok: false, error: "La fecha inicial no puede ser posterior a la fecha final" };
  }

  return { ok: true, from, to, fromStr: fromParam, toStr: toParam };
}

// GET /api/contabilidad — Estado contable de gastos, ganancias y factibilidad
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const parsedPreset = presetSchema.safeParse(searchParams.get("preset") ?? "ALL");
    if (!parsedPreset.success) {
      return NextResponse.json({ success: false, error: "Preset de período inválido" }, { status: 400 });
    }

    const bounds = resolvePeriodBounds(
      parsedPreset.data,
      searchParams.get("from"),
      searchParams.get("to")
    );
    if (!bounds.ok) {
      return NextResponse.json({ success: false, error: bounds.error }, { status: 400 });
    }

    const dateRange: Prisma.DateTimeFilter = {};
    if (bounds.from) dateRange.gte = bounds.from;
    if (bounds.to) dateRange.lte = bounds.to;
    const hasDateFilter = Boolean(bounds.from || bounds.to);

    const [sales, expenses] = await Promise.all([
      prisma.sale.findMany({
        where: { status: "ACTIVE", ...(hasDateFilter ? { saleDate: dateRange } : {}) },
        select: {
          saleDate: true,
          saleType: true,
          totalCents: true,
          collectedCents: true,
          balanceCents: true,
          totalCostCents: true,
        },
      }),
      prisma.operationalExpense.findMany({
        where: hasDateFilter ? { expenseDate: dateRange } : {},
        include: { category: { select: { name: true } }, supplier: { select: { name: true } } },
        orderBy: { expenseDate: "desc" },
      }),
    ]);

    const summary = calculateAccountingSummary(sales, expenses);

    return NextResponse.json({
      success: true,
      data: {
        period: { preset: parsedPreset.data, from: bounds.fromStr, to: bounds.toStr },
        ...summary,
      },
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(error, "Error al calcular contabilidad") },
      { status: 500 }
    );
  }
}
