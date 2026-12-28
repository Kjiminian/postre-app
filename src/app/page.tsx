import Link from "next/link";
import {
  TrendingUp,
  DollarSign,
  Receipt,
  ChefHat,
  ArrowRight,
  CalendarCheck2,
  Sparkles,
  Clock,
  AlertTriangle,
  Wallet,
  Gift,
  ShoppingBag,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { prisma } from "@/lib/prisma";
import { formatDOP, formatMonthKey } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  let dashboardError: string | null = null;
  let sales: {
    id: string;
    saleDate: Date;
    saleType: string;
    totalCents: number;
    collectedCents: number;
    balanceCents: number;
    totalCostCents: number;
    items: {
      productName: string;
      quantity: number;
      totalCents: number;
      totalCostCents: number;
    }[];
  }[] = [];
  let operationalExpCents = 0;
  let flaggedIngredientsCount = 0;
  let flaggedRecipesCount = 0;
  let flaggedSalesCount = 0;
  let ingredientsCount = 0;
  let recipesCount = 0;
  let presentationsCount = 0;

  try {
    const [
      loadedSales,
      operationalAgg,
      ingFlagged,
      recFlagged,
      saleFlagged,
      ingCount,
      recCount,
      presCount,
    ] = await Promise.all([
      prisma.sale.findMany({
        where: { status: "ACTIVE" },
        select: {
          id: true,
          saleDate: true,
          saleType: true,
          totalCents: true,
          collectedCents: true,
          balanceCents: true,
          totalCostCents: true,
          items: {
            select: {
              productName: true,
              quantity: true,
              totalCents: true,
              totalCostCents: true,
            },
          },
        },
      }),
      prisma.operationalExpense.aggregate({
        // RF-020: excluye compras de ingredientes/empaques ya reflejadas en COGS
        where: {
          isIngredientPurchase: false,
          expenseType: { notIn: ["INGREDIENT", "PACKAGING"] },
        },
        _sum: { amountCents: true },
      }),
      prisma.ingredient.count({ where: { isActive: true, reviewFlag: true } }),
      prisma.recipe.count({ where: { status: { not: "ARCHIVED" }, reviewFlag: true } }),
      prisma.sale.count({ where: { status: "ACTIVE", reviewFlag: true } }),
      prisma.ingredient.count({ where: { isActive: true } }),
      prisma.recipe.count({ where: { status: { not: "ARCHIVED" }, recipeType: "MOTHER" } }),
      prisma.recipePresentation.count({ where: { isActive: true } }),
    ]);

    sales = loadedSales;
    operationalExpCents = operationalAgg._sum.amountCents ?? 0;
    flaggedIngredientsCount = ingFlagged;
    flaggedRecipesCount = recFlagged;
    flaggedSalesCount = saleFlagged;
    ingredientsCount = ingCount;
    recipesCount = recCount;
    presentationsCount = presCount;
  } catch (err: unknown) {
    dashboardError =
      err instanceof Error ? err.message : "No se pudo consultar el resumen financiero";
  }

  if (dashboardError) {
    return (
      <div className="min-h-screen bg-cream-100 pb-16">
        <Header
          title="Dashboard Financiero y Operativo"
          subtitle="Resumen histórico real de K_Sweet (ventas, cobros, costos y alertas)"
        />
        <div className="p-8 max-w-4xl mx-auto">
          <div className="p-8 rounded-2xl bg-rose-50 border border-rose-200 text-center space-y-2">
            <AlertTriangle className="w-8 h-8 text-rose-600 mx-auto" />
            <h2 className="font-bold text-rose-900 text-base">
              No se pudo cargar el tablero financiero
            </h2>
            <p className="text-xs text-rose-700">{dashboardError}</p>
          </div>
        </div>
      </div>
    );
  }

  let totalInvoicedCents = 0;
  let totalCollectedCents = 0;
  let totalPendingCents = 0;
  let totalCostOfGoodsCents = 0;
  let comercialSalesCount = 0;
  let nonSaleCount = 0;

  const monthlyMap = new Map<
    string,
    { monthKey: string; amountCents: number; collectedCents: number; count: number }
  >();
  const productMap = new Map<
    string,
    { name: string; sold: number; totalCents: number; costCents: number }
  >();

  for (const sale of sales) {
    totalCostOfGoodsCents += sale.totalCostCents;

    if (sale.saleType === "SALE") {
      comercialSalesCount += 1;
      totalInvoicedCents += sale.totalCents;
      totalCollectedCents += sale.collectedCents;
      totalPendingCents += Math.max(0, sale.balanceCents);

      const d = new Date(sale.saleDate);
      const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const existingMonth = monthlyMap.get(monthKey) ?? {
        monthKey,
        amountCents: 0,
        collectedCents: 0,
        count: 0,
      };
      existingMonth.amountCents += sale.totalCents;
      existingMonth.collectedCents += sale.collectedCents;
      existingMonth.count += 1;
      monthlyMap.set(monthKey, existingMonth);

      for (const item of sale.items) {
        const displayName = item.productName;
        const existingProd = productMap.get(displayName) ?? {
          name: displayName,
          sold: 0,
          totalCents: 0,
          costCents: 0,
        };
        existingProd.sold += item.quantity;
        existingProd.totalCents += item.totalCents;
        existingProd.costCents += item.totalCostCents;
        productMap.set(displayName, existingProd);
      }
    } else {
      nonSaleCount += 1;
    }
  }

  const netResultCents = totalInvoicedCents - totalCostOfGoodsCents - operationalExpCents;
  const netMarginPct =
    totalInvoicedCents > 0 ? ((netResultCents / totalInvoicedCents) * 100).toFixed(1) : "0.0";
  const collectionPct =
    totalInvoicedCents > 0 ? Math.round((totalCollectedCents / totalInvoicedCents) * 100) : 0;

  const recentMonths = Array.from(monthlyMap.values())
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .slice(-8);
  const maxMonthCents = recentMonths.reduce(
    (max, item) => (item.amountCents > max ? item.amountCents : max),
    1
  );

  const topProducts = Array.from(productMap.values())
    .sort((a, b) => b.totalCents - a.totalCents)
    .slice(0, 6);

  const totalFlags = flaggedIngredientsCount + flaggedRecipesCount + flaggedSalesCount;

  return (
    <div className="min-h-screen bg-cream-100 pb-16">
      <Header
        title="Dashboard Financiero y Operativo"
        subtitle="Resumen histórico real de K_Sweet (ventas, cobros, costos y alertas)"
      />

      <div className="p-8 max-w-7xl mx-auto space-y-6">
        {/* Resumen de Catálogo y Alertas de Revisión */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 tabular-nums">
          <div className="lg:col-span-2 p-4 rounded-xl bg-white border border-cream-300 shadow-card flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-plum-100 text-plum-600 flex items-center justify-center">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-ink">Catálogo Operativo Cargado</p>
                <p className="text-xs text-ink-muted">
                  {ingredientsCount} insumos ({'"Producto precios"'}) • {recipesCount} recetas madre •{" "}
                  {presentationsCount} presentaciones activas
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-cream-100 border border-cream-300 text-ink font-medium">
                <Gift className="w-3.5 h-3.5 text-plum-500" />
                {nonSaleCount} regalos / consumo interno (costo incluido)
              </span>
            </div>
          </div>

          <div
            className={`p-4 rounded-xl border shadow-card flex items-center justify-between gap-3 ${
              totalFlags > 0
                ? "bg-amber-50 border-amber-200 text-amber-900"
                : "bg-white border-cream-300 text-ink"
            }`}
          >
            <div className="flex items-center gap-3">
              <AlertTriangle
                className={`w-5 h-5 shrink-0 ${
                  totalFlags > 0 ? "text-amber-600" : "text-sage-600"
                }`}
              />
              <div>
                <p className="text-xs font-bold uppercase tracking-wider">
                  Bandeja de Revisión ({totalFlags})
                </p>
                <p className="text-xs mt-0.5">
                  <Link
                    href={flaggedIngredientsCount > 0 ? "/ingredientes?revision=1" : "/ingredientes"}
                    className="underline hover:text-plum-700"
                  >
                    {flaggedIngredientsCount} ingred.
                  </Link>{" "}
                  •{" "}
                  <Link
                    href={flaggedRecipesCount > 0 ? "/recetas?revision=1" : "/recetas"}
                    className="underline hover:text-plum-700"
                  >
                    {flaggedRecipesCount} recetas
                  </Link>{" "}
                  •{" "}
                  <Link href="/ventas" className="underline hover:text-plum-700">
                    {flaggedSalesCount} ventas
                  </Link>
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 5 KPIs Principales Reales */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 tabular-nums">
          <div className="p-5 rounded-xl bg-white border border-cream-300 shadow-card">
            <div className="flex items-center justify-between text-ink-muted text-xs font-medium uppercase tracking-wider mb-2">
              <span>Facturado Histórico</span>
              <ShoppingBag className="w-4 h-4 text-plum-500" />
            </div>
            <p className="text-2xl font-bold font-serif text-ink">
              {formatDOP(totalInvoicedCents)}
            </p>
            <p className="mt-2 text-xs text-ink-muted">
              {comercialSalesCount} ventas comerciales activas
            </p>
          </div>

          <div className="p-5 rounded-xl bg-white border border-cream-300 shadow-card">
            <div className="flex items-center justify-between text-ink-muted text-xs font-medium uppercase tracking-wider mb-2">
              <span>Cobrado Real</span>
              <Wallet className="w-4 h-4 text-sage-600" />
            </div>
            <p className="text-2xl font-bold font-serif text-sage-600">
              {formatDOP(totalCollectedCents)}
            </p>
            <p className="mt-2 text-xs text-ink-muted">
              Efectividad de cobro: {collectionPct}%
            </p>
          </div>

          <div className="p-5 rounded-xl bg-white border border-cream-300 shadow-card">
            <div className="flex items-center justify-between text-ink-muted text-xs font-medium uppercase tracking-wider mb-2">
              <span>Por Cobrar</span>
              <Receipt className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-bold font-serif text-amber-700">
              {formatDOP(totalPendingCents)}
            </p>
            <p className="mt-2 text-xs text-ink-muted">
              Saldo pendiente en cuentas por cobrar
            </p>
          </div>

          <div className="p-5 rounded-xl bg-white border border-cream-300 shadow-card">
            <div className="flex items-center justify-between text-ink-muted text-xs font-medium uppercase tracking-wider mb-2">
              <span>Costo Recetas + Gastos</span>
              <DollarSign className="w-4 h-4 text-plum-500" />
            </div>
            <p className="text-2xl font-bold font-serif text-ink">
              {formatDOP(totalCostOfGoodsCents + operationalExpCents)}
            </p>
            <p className="mt-2 text-xs text-ink-muted">
              Insumos: {formatDOP(totalCostOfGoodsCents)}
            </p>
          </div>

          <div className="p-5 rounded-xl bg-white border border-sage-500/30 shadow-card bg-gradient-to-br from-white to-sage-500/5">
            <div className="flex items-center justify-between text-sage-600 text-xs font-semibold uppercase tracking-wider mb-2">
              <span>Utilidad Estimada</span>
              <TrendingUp className="w-4 h-4 text-sage-500" />
            </div>
            <p
              className={`text-2xl font-bold font-serif ${
                netResultCents >= 0 ? "text-sage-600" : "text-red-600"
              }`}
            >
              {formatDOP(netResultCents)}
            </p>
            <p className="mt-2 text-xs text-sage-600 font-medium">
              Margen Neto: {netMarginPct}%
            </p>
          </div>
        </div>

        {/* Sección: Ventas Mensuales & Productos Más Vendidos */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 tabular-nums">
          <div className="lg:col-span-2 p-6 rounded-xl bg-white border border-cream-300 shadow-card">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-serif font-bold text-ink">
                  Evolución Mensual de Ventas (Últimos {recentMonths.length} Meses Activos)
                </h3>
                <p className="text-xs text-ink-muted">
                  Basado únicamente en ventas comerciales registradas
                </p>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-cream-200 text-ink-light font-medium">
                {recentMonths.reduce((acc, m) => acc + m.count, 0)} pedidos
              </span>
            </div>

            {recentMonths.length === 0 ? (
              <div className="py-12 text-center text-sm text-ink-muted space-y-2">
                <p>Aún no hay ventas registradas en el sistema.</p>
                <Link
                  href="/ventas"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-plum-600 underline"
                >
                  Registrar primera venta
                </Link>
              </div>
            ) : (
              <div className="space-y-3 pt-2">
                {recentMonths.map((item) => {
                  const percentage = Math.max(
                    4,
                    Math.min(100, Math.round((item.amountCents / maxMonthCents) * 100))
                  );
                  return (
                    <div key={item.monthKey} className="flex items-center gap-4 text-xs">
                      <span className="w-20 font-medium text-ink shrink-0">
                        {formatMonthKey(item.monthKey)}
                      </span>
                      <div className="flex-1 bg-cream-200/80 rounded-full h-3 overflow-hidden">
                        <div
                          className="bg-plum-500 h-full rounded-full transition-all duration-500"
                          style={{ width: `${percentage}%` }}
                        ></div>
                      </div>
                      <span className="w-28 text-right font-semibold text-ink">
                        {formatDOP(item.amountCents)}
                      </span>
                      <span className="w-16 text-right text-ink-muted">({item.count} ped.)</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="p-6 rounded-xl bg-white border border-cream-300 shadow-card flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-serif font-bold text-ink">Postres Más Vendidos</h3>
                <ChefHat className="w-4 h-4 text-plum-500" />
              </div>

              {topProducts.length === 0 ? (
                <div className="py-10 text-center text-xs text-ink-muted">
                  Sin productos vendidos todavía.
                </div>
              ) : (
                <div className="space-y-3.5">
                  {topProducts.map((p) => {
                    const marginPct =
                      p.totalCents > 0
                        ? `${Math.round(((p.totalCents - p.costCents) / p.totalCents) * 100)}%`
                        : "N/A";
                    return (
                      <div
                        key={p.name}
                        className="flex items-center justify-between gap-2 text-xs pb-3 border-b border-cream-200 last:border-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-ink truncate" title={p.name}>
                            {p.name}
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            {p.sold} vendidos • Margen est.: {marginPct}
                          </p>
                        </div>
                        <span className="font-bold text-plum-600 shrink-0">
                          {formatDOP(p.totalCents)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <Link
              href="/ventas"
              className="mt-6 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-cream-100 hover:bg-cream-200 text-plum-600 font-semibold text-xs transition-colors border border-cream-300"
            >
              <span>Ver reporte detallado de ventas</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Acceso Rápido con Jerarquía Visual */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-5">
          <Link
            href="/cuadre"
            className="lg:col-span-2 p-6 rounded-xl bg-plum-600 text-white hover:bg-plum-700 shadow-card transition-all flex items-center justify-between gap-4 group"
          >
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-semibold text-plum-100">
                <CalendarCheck2 className="w-4 h-4" /> Acción Principal de Cierre
              </div>
              <h4 className="font-serif font-bold text-lg">Cuadre Semanal (L-D)</h4>
              <p className="text-xs text-plum-100 max-w-md">
                Arqueo de efectivo contado vs esperado, control de cobranzas, separación de costos y cierre dominical.
              </p>
            </div>
            <ArrowRight className="w-5 h-5 shrink-0 text-white/80 group-hover:translate-x-1 transition-transform" />
          </Link>

          <Link
            href="/costos-precios"
            className="p-5 rounded-xl bg-white border border-cream-300 hover:border-plum-400 shadow-card transition-all group"
          >
            <div className="flex items-center gap-2 text-plum-600 mb-2">
              <Sparkles className="w-4 h-4" />
              <h4 className="font-bold text-ink text-sm">Simulador P = C / (1 - M)</h4>
            </div>
            <p className="text-xs text-ink-muted">
              Margen sobre venta vs recargo sobre costo.
            </p>
          </Link>

          <Link
            href="/contabilidad"
            className="p-5 rounded-xl bg-white border border-cream-300 hover:border-plum-400 shadow-card transition-all group"
          >
            <div className="flex items-center gap-2 text-plum-600 mb-2">
              <TrendingUp className="w-4 h-4" />
              <h4 className="font-bold text-ink text-sm">Contabilidad y Factibilidad</h4>
            </div>
            <p className="text-xs text-ink-muted">
              Compara ingresos, compras de utensilios e insumos y rentabilidad real.
            </p>
          </Link>

          <Link
            href="/conversiones"
            className="p-5 rounded-xl bg-white border border-cream-300 hover:border-plum-400 shadow-card transition-all group"
          >
            <div className="flex items-center gap-2 text-plum-600 mb-2">
              <Clock className="w-4 h-4" />
              <h4 className="font-bold text-ink text-sm">Conversiones de Medidas</h4>
            </div>
            <p className="text-xs text-ink-muted">
              Equivalencias exactas (1 lb = 453.59 g) y densidades.
            </p>
          </Link>
        </div>
      </div>
    </div>
  );
}
