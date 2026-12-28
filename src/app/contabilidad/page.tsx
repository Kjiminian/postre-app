"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  TrendingUp,
  TrendingDown,
  Scale,
  Wallet,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
  ShoppingBasket,
  Wrench,
  Package,
  Zap,
  Info,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { formatDOP, formatMonthKey } from "@/lib/utils";
import type { AccountingSummary, ExpenseType, FeasibilityStatus } from "@/lib/services/accounting";

type PresetKey = "ALL" | "MONTH" | "QUARTER" | "YEAR" | "CUSTOM";

interface AccountingResponse extends AccountingSummary {
  period: { preset: PresetKey; from: string | null; to: string | null };
}

const PRESET_OPTIONS: Array<{ key: PresetKey; label: string }> = [
  { key: "ALL", label: "Todo el historial" },
  { key: "MONTH", label: "Este mes" },
  { key: "QUARTER", label: "Últimos 3 meses" },
  { key: "YEAR", label: "Este año" },
  { key: "CUSTOM", label: "Personalizado" },
];

const TYPE_DISPLAY: Record<ExpenseType, { label: string; barColor: string; icon: typeof ShoppingBasket }> = {
  INGREDIENT: { label: "Ingredientes e Insumos", barColor: "bg-sage-600", icon: ShoppingBasket },
  PACKAGING: { label: "Empaques y Decoración", barColor: "bg-plum-500", icon: Package },
  UTENSIL: { label: "Utensilios y Equipos", barColor: "bg-amber-500", icon: Wrench },
  OPERATIONAL: { label: "Gastos Operativos", barColor: "bg-rose-500", icon: Zap },
};

function getVerdictStyles(status: FeasibilityStatus) {
  if (status === "FEASIBLE") {
    return { container: "bg-sage-50 border-sage-300 text-sage-900", badge: "bg-sage-600 text-white", iconColor: "text-sage-700", Icon: CheckCircle2 };
  }
  if (status === "BREAK_EVEN") {
    return { container: "bg-amber-50 border-amber-300 text-amber-900", badge: "bg-amber-600 text-white", iconColor: "text-amber-700", Icon: Scale };
  }
  if (status === "UNFEASIBLE") {
    return { container: "bg-rose-50 border-rose-300 text-rose-900", badge: "bg-rose-600 text-white", iconColor: "text-rose-700", Icon: TrendingDown };
  }
  return { container: "bg-white border-cream-300 text-ink", badge: "bg-cream-200 text-ink", iconColor: "text-plum-500", Icon: Info };
}

function getCurrentMonthBounds(): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const first = `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const lastDay = new Date(y, m + 1, 0).getDate();
  const last = `${y}-${String(m + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return { from: first, to: last };
}

export default function ContabilidadPage() {
  const [preset, setPreset] = useState<PresetKey>("ALL");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [data, setData] = useState<AccountingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAccounting = useCallback(async (nextPreset: PresetKey, from?: string, to?: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ preset: nextPreset });
      if (nextPreset === "CUSTOM") {
        if (from) params.set("from", from);
        if (to) params.set("to", to);
      }
      const res = await fetch(`/api/contabilidad?${params.toString()}`);
      const json = (await res.json()) as { success: boolean; error?: string; data?: AccountingResponse };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "No se pudo calcular el resumen contable");
      }
      setData(json.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error de conexión");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (preset !== "CUSTOM") {
      void fetchAccounting(preset);
    }
  }, [preset, fetchAccounting]);

  function handlePresetSelect(nextPreset: PresetKey) {
    setPreset(nextPreset);
    if (nextPreset === "CUSTOM") {
      if (!customFrom && !customTo) {
        const bounds = getCurrentMonthBounds();
        setCustomFrom(bounds.from);
        setCustomTo(bounds.to);
        void fetchAccounting("CUSTOM", bounds.from, bounds.to);
      } else {
        void fetchAccounting("CUSTOM", customFrom, customTo);
      }
    }
  }

  const verdict = data ? getVerdictStyles(data.feasibility.status) : null;
  const VerdictIcon = verdict?.Icon ?? Info;

  return (
    <div className="min-h-screen bg-cream-100 pb-16">
      <Header
        title="Contabilidad: Gastos y Ganancias"
        subtitle="Compara tus ingresos contra compras de utensilios, ingredientes y gastos para saber si tu negocio es factible"
      />

      <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-6 tabular-nums">
        <div className="bg-white rounded-xl border border-cream-300 shadow-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESET_OPTIONS.map((opt) => {
              const active = preset === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => handlePresetSelect(opt.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 ${
                    active ? "bg-plum-600 text-white" : "bg-cream-100 text-ink-light hover:bg-cream-200 hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {preset === "CUSTOM" && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                aria-label="Fecha inicial"
                className="px-3 py-1.5 rounded-lg border border-cream-300 text-xs bg-cream-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              />
              <span className="text-xs text-ink-muted">a</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                aria-label="Fecha final"
                className="px-3 py-1.5 rounded-lg border border-cream-300 text-xs bg-cream-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              />
              <button
                type="button"
                disabled={loading}
                onClick={() => void fetchAccounting("CUSTOM", customFrom, customTo)}
                className="px-3 py-1.5 rounded-lg bg-plum-600 text-white text-xs font-semibold hover:bg-plum-700 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              >
                {loading ? "Calculando..." : "Aplicar"}
              </button>
            </div>
          )}

          <Link
            href="/gastos"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cream-300 text-xs font-semibold text-ink hover:bg-cream-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
          >
            <span>Registrar Gasto o Compra</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="space-y-4" aria-busy="true">
            <div className="h-32 rounded-xl bg-cream-200/70 animate-pulse" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="h-64 rounded-xl bg-cream-200/70 animate-pulse" />
              <div className="h-64 rounded-xl bg-cream-200/70 animate-pulse" />
            </div>
          </div>
        ) : error ? (
          <div className="p-10 rounded-xl bg-rose-50 border border-rose-200 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
            <p className="text-sm font-bold text-rose-900">No se pudo cargar el análisis contable</p>
            <p className="text-xs text-rose-700">{error}</p>
            <button
              type="button"
              onClick={() => void fetchAccounting(preset, customFrom, customTo)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reintentar</span>
            </button>
          </div>
        ) : !data || (data.salesCount === 0 && data.nonSaleCount === 0 && data.expensesCount === 0) ? (
          <div className="p-12 rounded-xl bg-white border border-cream-300 shadow-card text-center space-y-3">
            <Scale className="w-9 h-9 text-plum-300 mx-auto" />
            <h2 className="font-serif font-bold text-ink text-lg">Sin movimientos en este período</h2>
            <p className="text-xs text-ink-muted max-w-md mx-auto">
              Registra ventas y compras de ingredientes, utensilios o gastos operativos para conocer si tu negocio genera
              ganancia neta.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <Link
                href="/gastos"
                className="px-4 py-2 rounded-lg bg-plum-600 text-white text-xs font-semibold hover:bg-plum-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              >
                Registrar compras y gastos
              </Link>
              <Link
                href="/ventas"
                className="px-4 py-2 rounded-lg bg-cream-200 text-ink text-xs font-semibold hover:bg-cream-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              >
                Ir a Ventas
              </Link>
            </div>
          </div>
        ) : (
          <>
            <section
              className={`rounded-xl border p-6 shadow-card flex flex-col lg:flex-row lg:items-center justify-between gap-6 ${verdict?.container ?? ""}`}
            >
              <div className="space-y-2 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <VerdictIcon className={`w-5 h-5 shrink-0 ${verdict?.iconColor ?? ""}`} />
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${verdict?.badge ?? ""}`}>
                    {data.feasibility.label}
                  </span>
                </div>
                <p className="text-sm font-medium leading-relaxed">{data.feasibility.summary}</p>
              </div>

              <div className="grid grid-cols-3 gap-4 shrink-0 border-t lg:border-t-0 lg:border-l border-current/15 pt-4 lg:pt-0 lg:pl-6">
                <div>
                  <p className="text-[11px] font-medium opacity-75">Margen Neto</p>
                  <p className="text-xl font-bold font-serif">{data.feasibility.accrualMarginPct}%</p>
                </div>
                <div>
                  <p className="text-[11px] font-medium opacity-75">Retorno (ROI)</p>
                  <p className="text-xl font-bold font-serif">{data.feasibility.roiPct}%</p>
                </div>
                <div>
                  <p className="text-[11px] font-medium opacity-75">Punto Equilibrio</p>
                  <p className="text-xl font-bold font-serif">
                    {data.feasibility.breakEvenSalesCents !== null
                      ? formatDOP(data.feasibility.breakEvenSalesCents)
                      : "N/D"}
                  </p>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white rounded-xl border border-cream-300 shadow-card p-6 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-serif font-bold text-ink text-base">
                      Rentabilidad Contable (Sin duplicar insumos)
                    </h2>
                    <p className="text-xs text-ink-muted">
                      Mide si vender tus postres deja ganancia real después de costos y utensilios
                    </p>
                  </div>
                  <TrendingUp className="w-5 h-5 text-plum-500 shrink-0" />
                </div>

                <div className="space-y-2.5 text-sm border-t border-cream-200 pt-3">
                  <div className="flex justify-between">
                    <span className="text-ink-light">Ventas Facturadas ({data.salesCount} pedidos)</span>
                    <span className="font-semibold text-ink">{formatDOP(data.invoicedCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-light">− Costo de Recetas Vendidas</span>
                    <span className="font-medium text-rose-700">− {formatDOP(data.cogsCents)}</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-dashed border-cream-300 font-semibold">
                    <span className="text-ink">Utilidad Bruta ({data.grossMarginPct}%)</span>
                    <span className="text-ink">{formatDOP(data.grossProfitCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-light">− Utensilios y Equipos</span>
                    <span className="font-medium text-rose-700">− {formatDOP(data.utensilPurchasesCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-light">− Gastos Operativos Fijos</span>
                    <span className="font-medium text-rose-700">− {formatDOP(data.operationalExpCents)}</span>
                  </div>
                  <div className="flex justify-between pt-3 border-t border-cream-300 text-base font-bold">
                    <span className="text-ink">Ganancia Neta Operativa</span>
                    <span className={data.accrualNetProfitCents >= 0 ? "text-sage-700" : "text-rose-700"}>
                      {formatDOP(data.accrualNetProfitCents)}
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-cream-50 border border-cream-200 text-[11px] text-ink-light space-y-1">
                  <p>
                    Compras de insumos/empaques registradas:{" "}
                    <strong className="text-ink">{formatDOP(data.totalSupplyPurchasesCents)}</strong> vs. costo de
                    recetas consumidas: <strong className="text-ink">{formatDOP(data.cogsCents)}</strong>.
                  </p>
                  <p>
                    Diferencia (inventario o merma estimada):{" "}
                    <strong className={data.supplyPurchaseVsCogsDeltaCents > 0 ? "text-amber-700" : "text-ink"}>
                      {formatDOP(data.supplyPurchaseVsCogsDeltaCents)}
                    </strong>
                    {data.nonSaleCount > 0 && (
                      <>
                        {" "}· Incluye {data.nonSaleCount} regalo(s)/consumo interno por {formatDOP(data.nonSaleCogsCents)}.
                      </>
                    )}
                  </p>
                </div>
              </section>

              <section className="bg-white rounded-xl border border-cream-300 shadow-card p-6 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-serif font-bold text-ink text-base">
                      Flujo Real de Caja (Dinero Entrado vs. Gastado)
                    </h2>
                    <p className="text-xs text-ink-muted">
                      Dinero efectivamente cobrado menos todo lo desembolsado en el período
                    </p>
                  </div>
                  <Wallet className="w-5 h-5 text-sage-600 shrink-0" />
                </div>

                <div className="space-y-2.5 text-sm border-t border-cream-200 pt-3">
                  <div className="flex justify-between">
                    <span className="text-ink-light">Total Cobrado de Clientes</span>
                    <span className="font-semibold text-sage-700">{formatDOP(data.collectedCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-light">− Compras de Ingredientes</span>
                    <span className="font-medium text-rose-700">− {formatDOP(data.ingredientPurchasesCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-light">− Compras de Empaques</span>
                    <span className="font-medium text-rose-700">− {formatDOP(data.packagingPurchasesCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-light">− Utensilios y Equipos</span>
                    <span className="font-medium text-rose-700">− {formatDOP(data.utensilPurchasesCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-light">− Gastos Operativos Fijos</span>
                    <span className="font-medium text-rose-700">− {formatDOP(data.operationalExpCents)}</span>
                  </div>
                  <div className="flex justify-between pt-3 border-t border-cream-300 text-base font-bold">
                    <span className="text-ink">Balance Neto de Caja</span>
                    <span className={data.cashFlowNetCents >= 0 ? "text-sage-700" : "text-rose-700"}>
                      {formatDOP(data.cashFlowNetCents)}
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-cream-50 border border-cream-200 text-[11px] text-ink-light flex items-center justify-between gap-2">
                  <span>Cuentas por cobrar pendientes de clientes:</span>
                  <strong className={data.pendingCents > 0 ? "text-amber-700" : "text-ink"}>
                    {formatDOP(data.pendingCents)}
                  </strong>
                </div>
              </section>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white rounded-xl border border-cream-300 shadow-card p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-serif font-bold text-ink text-base">Distribución de Egresos</h2>
                  <span className="text-xs font-semibold text-ink-muted">
                    Total: {formatDOP(data.totalCashOutflowsCents)}
                  </span>
                </div>

                {data.totalCashOutflowsCents === 0 ? (
                  <p className="py-8 text-center text-xs text-ink-muted">
                    No hay compras ni gastos registrados en este período.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {(["INGREDIENT", "PACKAGING", "UTENSIL", "OPERATIONAL"] as ExpenseType[]).map((type) => {
                      const amount =
                        type === "INGREDIENT"
                          ? data.ingredientPurchasesCents
                          : type === "PACKAGING"
                          ? data.packagingPurchasesCents
                          : type === "UTENSIL"
                          ? data.utensilPurchasesCents
                          : data.operationalExpCents;
                      const pct =
                        data.totalCashOutflowsCents > 0
                          ? Number(((amount / data.totalCashOutflowsCents) * 100).toFixed(1))
                          : 0;
                      const meta = TYPE_DISPLAY[type];
                      const Icon = meta.icon;
                      return (
                        <div key={type} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="flex items-center gap-1.5 font-medium text-ink">
                              <Icon className="w-3.5 h-3.5 text-plum-500" />
                              {meta.label}
                            </span>
                            <span className="font-semibold text-ink">
                              {formatDOP(amount)} ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-2.5 rounded-full bg-cream-200 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${meta.barColor}`}
                              style={{ width: `${Math.max(amount > 0 ? 3 : 0, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}

                    {data.byCategory.length > 0 && (
                      <div className="pt-3 border-t border-cream-200 space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                          Por categoría
                        </p>
                        {data.byCategory.map((cat) => (
                          <div
                            key={`${cat.expenseType}-${cat.categoryName}`}
                            className="flex items-center justify-between text-xs"
                          >
                            <span className="text-ink-light truncate pr-2">
                              {cat.categoryName} ({cat.count})
                            </span>
                            <span className="font-semibold text-ink whitespace-nowrap">
                              {formatDOP(cat.totalCents)} · {cat.sharePct}%
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>

              <section className="bg-white rounded-xl border border-cream-300 shadow-card p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-serif font-bold text-ink text-base">Mayores Compras y Gastos</h2>
                  <Link
                    href="/gastos"
                    className="text-xs font-semibold text-plum-600 hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                  >
                    Ver todo
                  </Link>
                </div>

                {data.topPurchases.length === 0 ? (
                  <p className="py-8 text-center text-xs text-ink-muted">
                    Aún no hay compras registradas en este período.
                  </p>
                ) : (
                  <div className="divide-y divide-cream-200">
                    {data.topPurchases.map((item) => {
                      const meta = TYPE_DISPLAY[item.expenseType];
                      return (
                        <div key={item.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-semibold text-ink truncate" title={item.concept}>
                              {item.concept}
                            </p>
                            <p className="text-[11px] text-ink-muted truncate">
                              {meta.label}
                              {item.supplierName ? ` · ${item.supplierName}` : ""}
                              {item.quantity !== null ? ` · ${item.quantity} ${item.unit || "ud."}` : ""}
                            </p>
                          </div>
                          <span className="font-bold text-ink whitespace-nowrap">{formatDOP(item.amountCents)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            <section className="bg-white rounded-xl border border-cream-300 shadow-card overflow-hidden">
              <div className="px-6 py-4 border-b border-cream-200">
                <h2 className="font-serif font-bold text-ink text-base">Evolución Mensual</h2>
                <p className="text-xs text-ink-muted">
                  Comparativa mes a mes entre ventas, gastos y resultado neto
                </p>
              </div>
              {data.monthlySeries.length === 0 ? (
                <p className="p-8 text-center text-xs text-ink-muted">Sin datos mensuales disponibles.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs tabular-nums">
                    <thead>
                      <tr className="bg-cream-50 border-b border-cream-200 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        <th className="py-3 px-4">Mes</th>
                        <th className="py-3 px-4 text-right">Facturado</th>
                        <th className="py-3 px-4 text-right">Costo Recetas</th>
                        <th className="py-3 px-4 text-right">Utensilios + Op.</th>
                        <th className="py-3 px-4 text-right">Ganancia Contable</th>
                        <th className="py-3 px-4 text-right">Flujo de Caja</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cream-200/80">
                      {data.monthlySeries.map((row) => (
                        <tr key={row.monthKey} className="hover:bg-cream-50/70">
                          <td className="py-3 px-4 font-semibold text-ink whitespace-nowrap">
                            {formatMonthKey(row.monthKey)}
                          </td>
                          <td className="py-3 px-4 text-right text-ink whitespace-nowrap">
                            {formatDOP(row.invoicedCents)}
                          </td>
                          <td className="py-3 px-4 text-right text-ink-light whitespace-nowrap">
                            {formatDOP(row.cogsCents)}
                          </td>
                          <td className="py-3 px-4 text-right text-ink-light whitespace-nowrap">
                            {formatDOP(row.utensilPurchasesCents + row.operationalExpCents)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-bold whitespace-nowrap ${
                              row.accrualNetProfitCents >= 0 ? "text-sage-700" : "text-rose-700"
                            }`}
                          >
                            {formatDOP(row.accrualNetProfitCents)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-semibold whitespace-nowrap ${
                              row.cashFlowNetCents >= 0 ? "text-sage-700" : "text-rose-700"
                            }`}
                          >
                            {formatDOP(row.cashFlowNetCents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
