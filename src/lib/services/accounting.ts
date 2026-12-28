// Dominio Contable — K_Sweet (RN-001 centavos enteros, RF-020 anti-duplicación de insumos)
import { formatDOP } from "@/lib/utils";

export const EXPENSE_TYPES = ["INGREDIENT", "UTENSIL", "PACKAGING", "OPERATIONAL"] as const;
export type ExpenseType = (typeof EXPENSE_TYPES)[number];

export type FeasibilityStatus = "NO_DATA" | "FEASIBLE" | "BREAK_EVEN" | "UNFEASIBLE";

export interface AccountingSaleInput {
  saleDate: Date | string;
  saleType: string;
  totalCents: number;
  collectedCents: number;
  balanceCents: number;
  totalCostCents: number;
}

export interface AccountingExpenseInput {
  id?: string;
  expenseDate: Date | string;
  expenseType?: string | null;
  categoryName?: string | null;
  category?: { name: string } | null;
  concept: string;
  amountCents: number;
  isIngredientPurchase?: boolean;
  paymentMethod?: string;
  supplier?: { name: string } | null;
  quantity?: number | null;
  unit?: string | null;
}

export interface MonthlyAccountingPoint {
  monthKey: string;
  invoicedCents: number;
  collectedCents: number;
  cogsCents: number;
  ingredientPurchasesCents: number;
  packagingPurchasesCents: number;
  utensilPurchasesCents: number;
  operationalExpCents: number;
  totalCashOutflowsCents: number;
  accrualNetProfitCents: number;
  cashFlowNetCents: number;
  salesCount: number;
}

export interface CategoryBreakdownItem {
  categoryName: string;
  expenseType: ExpenseType;
  totalCents: number;
  count: number;
  sharePct: number;
}

export interface TopPurchaseItem {
  id: string;
  concept: string;
  expenseType: ExpenseType;
  expenseDate: string;
  supplierName: string | null;
  quantity: number | null;
  unit: string | null;
  amountCents: number;
}

export interface FeasibilityResult {
  status: FeasibilityStatus;
  label: string;
  summary: string;
  accrualMarginPct: number;
  cashFlowMarginPct: number;
  roiPct: number;
  breakEvenSalesCents: number | null;
  salesGapToBreakEvenCents: number | null;
}

export interface AccountingSummary {
  invoicedCents: number;
  collectedCents: number;
  pendingCents: number;
  salesCount: number;
  nonSaleCount: number;
  nonSaleCogsCents: number;
  cogsCents: number;
  grossProfitCents: number;
  grossMarginPct: number;
  ingredientPurchasesCents: number;
  packagingPurchasesCents: number;
  utensilPurchasesCents: number;
  operationalExpCents: number;
  totalSupplyPurchasesCents: number;
  totalCashOutflowsCents: number;
  accrualTotalCostsCents: number;
  accrualNetProfitCents: number;
  cashFlowNetCents: number;
  supplyPurchaseVsCogsDeltaCents: number;
  expensesCount: number;
  feasibility: FeasibilityResult;
  monthlySeries: MonthlyAccountingPoint[];
  byCategory: CategoryBreakdownItem[];
  topPurchases: TopPurchaseItem[];
}

export function normalizeExpenseType(expense: {
  expenseType?: string | null;
  isIngredientPurchase?: boolean;
}): ExpenseType {
  if (
    expense.expenseType === "INGREDIENT" ||
    expense.expenseType === "UTENSIL" ||
    expense.expenseType === "PACKAGING" ||
    expense.expenseType === "OPERATIONAL"
  ) {
    return expense.expenseType;
  }
  return expense.isIngredientPurchase ? "INGREDIENT" : "OPERATIONAL";
}

/**
 * Señala compras de ingredientes o empaques ya reflejadas en el costo de recetas (RF-020).
 * Se excluyen del gasto operativo contable para no duplicar contra COGS.
 */
export function isSupplyPurchase(expense: {
  expenseType?: string | null;
  isIngredientPurchase?: boolean;
}): boolean {
  const normalized = normalizeExpenseType(expense);
  return Boolean(expense.isIngredientPurchase) || normalized === "INGREDIENT" || normalized === "PACKAGING";
}

function toMonthKey(dateInput: Date | string): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santo_Domingo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(d);
  const year = parts.find((p) => p.type === "year")?.value ?? String(d.getFullYear());
  const month = parts.find((p) => p.type === "month")?.value ?? String(d.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function toPercent(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Number(((numerator / denominator) * 100).toFixed(1));
}

export function evaluateFeasibility(params: {
  invoicedCents: number;
  collectedCents: number;
  cogsCents: number;
  grossProfitCents: number;
  fixedAndUtensilCents: number;
  accrualTotalCostsCents: number;
  accrualNetProfitCents: number;
  cashFlowNetCents: number;
  totalCashOutflowsCents: number;
  salesCount: number;
  nonSaleCount?: number;
  expensesCount: number;
}): FeasibilityResult {
  const {
    invoicedCents,
    collectedCents,
    grossProfitCents,
    fixedAndUtensilCents,
    accrualTotalCostsCents,
    accrualNetProfitCents,
    cashFlowNetCents,
    totalCashOutflowsCents,
    salesCount,
    nonSaleCount = 0,
    expensesCount,
  } = params;

  if (salesCount === 0 && nonSaleCount === 0 && expensesCount === 0) {
    return {
      status: "NO_DATA",
      label: "Sin movimientos registrados",
      summary:
        "Registra ventas y compras de ingredientes, utensilios o gastos operativos para evaluar si el negocio es rentable.",
      accrualMarginPct: 0,
      cashFlowMarginPct: 0,
      roiPct: 0,
      breakEvenSalesCents: null,
      salesGapToBreakEvenCents: null,
    };
  }

  const accrualMarginPct = toPercent(accrualNetProfitCents, invoicedCents);
  const cashFlowMarginPct = toPercent(cashFlowNetCents, collectedCents);
  const roiBase = accrualTotalCostsCents > 0 ? accrualTotalCostsCents : totalCashOutflowsCents;
  const roiPct = toPercent(accrualNetProfitCents, roiBase);

  // Multiplicación entera previa evita errores IEEE-754 al aplicar Math.ceil
  const breakEvenSalesCents =
    invoicedCents > 0 && grossProfitCents > 0
      ? Math.ceil((fixedAndUtensilCents * invoicedCents) / grossProfitCents)
      : null;
  const salesGapToBreakEvenCents =
    breakEvenSalesCents !== null ? invoicedCents - breakEvenSalesCents : null;

  if (invoicedCents === 0 && accrualNetProfitCents === 0 && totalCashOutflowsCents > 0) {
    return {
      status: "NO_DATA",
      label: "Inversión sin ventas aún",
      summary: `Has registrado ${formatDOP(totalCashOutflowsCents)} en compras de inventario o insumos sin ventas facturadas todavía en este período.`,
      accrualMarginPct: 0,
      cashFlowMarginPct: 0,
      roiPct: 0,
      breakEvenSalesCents: null,
      salesGapToBreakEvenCents: null,
    };
  }

  if (accrualNetProfitCents < 0) {
    const gapText =
      salesGapToBreakEvenCents !== null && salesGapToBreakEvenCents < 0
        ? ` Necesitas vender ${formatDOP(Math.abs(salesGapToBreakEvenCents))} adicionales para cubrir costos fijos y utensilios.`
        : " Revisa precios de venta, costos de recetas o reduce gastos no esenciales.";
    return {
      status: "UNFEASIBLE",
      label: "No factible — En pérdida",
      summary: `El período cierra con una pérdida operativa de ${formatDOP(Math.abs(accrualNetProfitCents))}.${gapText}`,
      accrualMarginPct,
      cashFlowMarginPct,
      roiPct,
      breakEvenSalesCents,
      salesGapToBreakEvenCents,
    };
  }

  if (accrualMarginPct < 5) {
    return {
      status: "BREAK_EVEN",
      label: "En punto de equilibrio",
      summary: `La operación cubre sus costos con un margen neto ajustado (${accrualMarginPct}%). Conviene optimizar costos de insumos o revisar precios de venta.`,
      accrualMarginPct,
      cashFlowMarginPct,
      roiPct,
      breakEvenSalesCents,
      salesGapToBreakEvenCents,
    };
  }

  const cashNote =
    cashFlowNetCents < 0
      ? ` Nota de caja: el flujo real está en ${formatDOP(cashFlowNetCents)} por compras de inventario, utensilios o cobros pendientes.`
      : ` El flujo real de caja también es positivo (${formatDOP(cashFlowNetCents)}).`;

  return {
    status: "FEASIBLE",
    label: "Factible y rentable",
    summary: `El negocio genera una ganancia neta contable de ${formatDOP(accrualNetProfitCents)} (${accrualMarginPct}% sobre ventas).${cashNote}`,
    accrualMarginPct,
    cashFlowMarginPct,
    roiPct,
    breakEvenSalesCents,
    salesGapToBreakEvenCents,
  };
}

function getOrCreateMonthPoint(
  monthlyMap: Map<string, MonthlyAccountingPoint>,
  monthKey: string
): MonthlyAccountingPoint {
  const existing = monthlyMap.get(monthKey);
  if (existing) return existing;
  const created: MonthlyAccountingPoint = {
    monthKey,
    invoicedCents: 0,
    collectedCents: 0,
    cogsCents: 0,
    ingredientPurchasesCents: 0,
    packagingPurchasesCents: 0,
    utensilPurchasesCents: 0,
    operationalExpCents: 0,
    totalCashOutflowsCents: 0,
    accrualNetProfitCents: 0,
    cashFlowNetCents: 0,
    salesCount: 0,
  };
  monthlyMap.set(monthKey, created);
  return created;
}

function aggregateSalesMetrics(
  sales: AccountingSaleInput[],
  monthlyMap: Map<string, MonthlyAccountingPoint>
) {
  let invoicedCents = 0;
  let collectedCents = 0;
  let pendingCents = 0;
  let salesCount = 0;
  let nonSaleCount = 0;
  let nonSaleCogsCents = 0;
  let cogsCents = 0;

  for (const sale of sales) {
    const point = getOrCreateMonthPoint(monthlyMap, toMonthKey(sale.saleDate));
    cogsCents += sale.totalCostCents;
    point.cogsCents += sale.totalCostCents;

    if (sale.saleType === "SALE") {
      salesCount += 1;
      invoicedCents += sale.totalCents;
      collectedCents += sale.collectedCents;
      pendingCents += Math.max(0, sale.balanceCents);
      point.salesCount += 1;
      point.invoicedCents += sale.totalCents;
      point.collectedCents += sale.collectedCents;
    } else {
      nonSaleCount += 1;
      nonSaleCogsCents += sale.totalCostCents;
    }
  }

  return { invoicedCents, collectedCents, pendingCents, salesCount, nonSaleCount, nonSaleCogsCents, cogsCents };
}

function aggregateExpenseMetrics(
  expenses: AccountingExpenseInput[],
  monthlyMap: Map<string, MonthlyAccountingPoint>
) {
  let ingredientPurchasesCents = 0;
  let packagingPurchasesCents = 0;
  let utensilPurchasesCents = 0;
  let operationalExpCents = 0;
  const categoryMap = new Map<
    string,
    { categoryName: string; expenseType: ExpenseType; totalCents: number; count: number }
  >();

  for (const exp of expenses) {
    const type = normalizeExpenseType(exp);
    const point = getOrCreateMonthPoint(monthlyMap, toMonthKey(exp.expenseDate));
    const catName = exp.categoryName ?? exp.category?.name ?? "Sin categoría";

    point.totalCashOutflowsCents += exp.amountCents;
    if (type === "INGREDIENT") {
      ingredientPurchasesCents += exp.amountCents;
      point.ingredientPurchasesCents += exp.amountCents;
    } else if (type === "PACKAGING") {
      packagingPurchasesCents += exp.amountCents;
      point.packagingPurchasesCents += exp.amountCents;
    } else if (type === "UTENSIL") {
      utensilPurchasesCents += exp.amountCents;
      point.utensilPurchasesCents += exp.amountCents;
    } else {
      operationalExpCents += exp.amountCents;
      point.operationalExpCents += exp.amountCents;
    }

    const catKey = `${type}::${catName}`;
    const existingCat = categoryMap.get(catKey) ?? {
      categoryName: catName,
      expenseType: type,
      totalCents: 0,
      count: 0,
    };
    existingCat.totalCents += exp.amountCents;
    existingCat.count += 1;
    categoryMap.set(catKey, existingCat);
  }

  return { ingredientPurchasesCents, packagingPurchasesCents, utensilPurchasesCents, operationalExpCents, categoryMap };
}

function buildTopPurchases(expenses: AccountingExpenseInput[]): TopPurchaseItem[] {
  return [...expenses]
    .sort((a, b) => b.amountCents - a.amountCents)
    .slice(0, 8)
    .map((exp, idx) => {
      const dateVal = exp.expenseDate instanceof Date ? exp.expenseDate : new Date(exp.expenseDate);
      return {
        id: exp.id ?? `exp-${idx}`,
        concept: exp.concept,
        expenseType: normalizeExpenseType(exp),
        expenseDate: dateVal.toISOString(),
        supplierName: exp.supplier?.name ?? null,
        quantity: exp.quantity ?? null,
        unit: exp.unit ?? null,
        amountCents: exp.amountCents,
      };
    });
}

export function calculateAccountingSummary(
  sales: AccountingSaleInput[],
  expenses: AccountingExpenseInput[]
): AccountingSummary {
  const monthlyMap = new Map<string, MonthlyAccountingPoint>();
  const salesMetrics = aggregateSalesMetrics(sales, monthlyMap);
  const expMetrics = aggregateExpenseMetrics(expenses, monthlyMap);

  const totalSupplyPurchasesCents =
    expMetrics.ingredientPurchasesCents + expMetrics.packagingPurchasesCents;
  const fixedAndUtensilCents =
    expMetrics.utensilPurchasesCents + expMetrics.operationalExpCents;
  const totalCashOutflowsCents = totalSupplyPurchasesCents + fixedAndUtensilCents;
  const grossProfitCents = salesMetrics.invoicedCents - salesMetrics.cogsCents;
  const grossMarginPct = toPercent(grossProfitCents, salesMetrics.invoicedCents);
  const accrualTotalCostsCents = salesMetrics.cogsCents + fixedAndUtensilCents;
  const accrualNetProfitCents = salesMetrics.invoicedCents - accrualTotalCostsCents;
  const cashFlowNetCents = salesMetrics.collectedCents - totalCashOutflowsCents;
  const supplyPurchaseVsCogsDeltaCents = totalSupplyPurchasesCents - salesMetrics.cogsCents;

  const monthlySeries = Array.from(monthlyMap.values())
    .map((point) => ({
      ...point,
      accrualNetProfitCents:
        point.invoicedCents -
        point.cogsCents -
        point.utensilPurchasesCents -
        point.operationalExpCents,
      cashFlowNetCents: point.collectedCents - point.totalCashOutflowsCents,
    }))
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey));

  const byCategory: CategoryBreakdownItem[] = Array.from(expMetrics.categoryMap.values())
    .map((item) => ({ ...item, sharePct: toPercent(item.totalCents, totalCashOutflowsCents) }))
    .sort((a, b) => b.totalCents - a.totalCents);

  const feasibility = evaluateFeasibility({
    invoicedCents: salesMetrics.invoicedCents,
    collectedCents: salesMetrics.collectedCents,
    cogsCents: salesMetrics.cogsCents,
    grossProfitCents,
    fixedAndUtensilCents,
    accrualTotalCostsCents,
    accrualNetProfitCents,
    cashFlowNetCents,
    totalCashOutflowsCents,
    salesCount: salesMetrics.salesCount,
    nonSaleCount: salesMetrics.nonSaleCount,
    expensesCount: expenses.length,
  });

  return {
    ...salesMetrics,
    grossProfitCents,
    grossMarginPct,
    ingredientPurchasesCents: expMetrics.ingredientPurchasesCents,
    packagingPurchasesCents: expMetrics.packagingPurchasesCents,
    utensilPurchasesCents: expMetrics.utensilPurchasesCents,
    operationalExpCents: expMetrics.operationalExpCents,
    totalSupplyPurchasesCents,
    totalCashOutflowsCents,
    accrualTotalCostsCents,
    accrualNetProfitCents,
    cashFlowNetCents,
    supplyPurchaseVsCogsDeltaCents,
    expensesCount: expenses.length,
    feasibility,
    monthlySeries,
    byCategory,
    topPurchases: buildTopPurchases(expenses),
  };
}
