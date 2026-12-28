"use client";

import { useState, useEffect } from "react";
import {
  BadgeDollarSign,
  Calculator,
  Percent,
  TrendingUp,
  AlertTriangle,
  Info,
  Sparkles,
  Save,
  CheckCircle2,
  RefreshCw,
  Search,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { formatDOP } from "@/lib/utils";
import { calcSuggestedPrice, calcMarginOnSale, calcMarkupOnCost } from "@/types";

interface PresentationItem {
  id: string;
  recipeId: string;
  recipeName: string;
  recipeYieldUnit: string;
  name: string;
  sizeDescription?: string | null;
  motherRecipeQty: number;
  motherRecipeUnit: string;
  presentationYield: number;
  packagingCostCents: number;
  additionalCostCents: number;
  totalCostCents: number;
  pricingMethod: string;
  desiredMarginPercent: number;
  suggestedPriceCents: number;
  finalPriceCents: number;
  realProfitCents: number;
  realMarginPercent: number;
  isActive: boolean;
}

export default function CostosPreciosPage() {
  // Simulador rápido interactivo (RF-017, RF-018)
  const [costDOP, setCostDOP] = useState<number>(67.2);
  const [targetMargin, setTargetMargin] = useState<number>(50);
  const [manualPriceDOP, setManualPriceDOP] = useState<number>(135);

  const marginFraction = Math.min(0.999, Math.max(0, targetMargin / 100));
  const costCents = Math.round(costDOP * 100);
  const suggestedPriceCents = targetMargin < 100 ? calcSuggestedPrice(costCents, marginFraction) : 0;
  const suggestedPriceDOP = suggestedPriceCents / 100;

  const currentPriceCents = Math.round(manualPriceDOP * 100);
  const actualMarginOnSale = calcMarginOnSale(currentPriceCents, costCents);
  const actualMarkupOnCost = calcMarkupOnCost(currentPriceCents, costCents);
  const profitPerUnitCents = currentPriceCents - costCents;

  // Lista de Presentaciones Reales de Base de Datos
  const [presentations, setPresentations] = useState<PresentationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [editedPrices, setEditedPrices] = useState<Record<string, number>>({});
  const [saveSuccessId, setSaveSuccessId] = useState<string | null>(null);

  const loadPresentations = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/presentaciones?includeInactive=false");
      const json = await res.json();
      if (json.success) {
        setPresentations(json.data);
        const prices: Record<string, number> = {};
        json.data.forEach((p: PresentationItem) => {
          prices[p.id] = p.finalPriceCents / 100;
        });
        setEditedPrices(prices);
      } else {
        throw new Error(json.error);
      }
    } catch (err: any) {
      setError(err.message || "Error al cargar presentaciones");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPresentations();
  }, []);

  const handlePriceChange = (id: string, val: number) => {
    setEditedPrices((prev) => ({ ...prev, [id]: val }));
  };

  const handleSavePrice = async (p: PresentationItem) => {
    const newPriceDOP = editedPrices[p.id];
    if (newPriceDOP === undefined || newPriceDOP <= 0) return;
    setSavingId(p.id);
    try {
      const res = await fetch("/api/presentaciones", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: p.id,
          finalPriceCents: Math.round(newPriceDOP * 100),
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);

      setSaveSuccessId(p.id);
      setTimeout(() => setSaveSuccessId(null), 3000);
      loadPresentations();
    } catch (err: any) {
      alert("Error al actualizar precio: " + err.message);
    } finally {
      setSavingId(null);
    }
  };

  const filteredPresentations = presentations.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.recipeName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-cream-100 pb-16">
      <Header
        title="Costos y Precios de Venta"
        subtitle="Fórmula P = C / (1 - M) • Administración y Fijación de Precios de Presentaciones"
      />

      <div className="p-8 max-w-7xl mx-auto space-y-8">
        {/* Banner Pedagógico de Negocio (RF-018) */}
        <div className="p-5 rounded-2xl bg-white border border-plum-200 shadow-card flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-plum-100 text-plum-600 flex items-center justify-center shrink-0">
            <Info className="w-5 h-5" />
          </div>
          <div className="text-xs text-ink-light space-y-1.5 leading-relaxed">
            <h4 className="font-bold text-ink text-sm">
              Reglas Matemáticas de Fijación de Precios (RN-014 / RF-017 / RF-018)
            </h4>
            <p>
              • <strong>Margen sobre Venta:</strong> Utilidad neta sobre el precio final:{" "}
              <code className="bg-cream-200 px-1.5 py-0.5 rounded text-plum-600 font-mono">
                M = ((Precio - Costo) / Precio) * 100
              </code>
              . Nunca puede ser ≥ 100%.
            </p>
            <p>
              • <strong>Precio Sugerido Riguroso:</strong>{" "}
              <code className="bg-cream-200 px-1.5 py-0.5 rounded text-emerald-700 font-bold font-mono">
                P = Costo / (1 - M/100)
              </code>
              . Se calcula sobre el costo unitario real de la presentación (preparación consumida + empaques).
            </p>
            <p>
              • <strong>Inmutabilidad del Precio Final:</strong> Puedes ajustar el precio final manualmente; el sistema recalculará la ganancia neta y el margen real automáticamente sin alterar recetas madre ni ventas históricas.
            </p>
          </div>
        </div>

        {/* TABLA DE PRESENTACIONES COMERCIALES Y FIJACIÓN DE PRECIOS */}
        <div className="bg-white rounded-3xl border border-cream-300 shadow-card p-6 space-y-6">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-ink flex items-center gap-2">
                <BadgeDollarSign className="w-5 h-5 text-plum-600" />
                Presentaciones Comerciales & Fijación de Precios
              </h3>
              <p className="text-xs text-ink-light">
                Administra el precio de venta final de cada presentación y supervisa el margen y ganancia en tiempo real.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-ink-light absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar presentación o receta..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 pr-4 py-2 bg-cream-100 border border-cream-300 rounded-xl text-xs focus:outline-none focus:border-plum-500"
                />
              </div>
              <button
                onClick={loadPresentations}
                className="p-2 text-ink-light hover:text-plum-600 hover:bg-cream-100 rounded-xl transition-all"
                title="Actualizar"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 bg-cream-200 rounded-xl animate-pulse"></div>
              ))}
            </div>
          ) : error ? (
            <div className="p-6 bg-rose-50 border border-rose-200 rounded-2xl text-center text-xs text-rose-700 space-y-2">
              <p>Error: {error}</p>
              <button
                onClick={loadPresentations}
                className="px-3 py-1.5 bg-rose-600 text-white rounded-lg font-semibold hover:bg-rose-700"
              >
                Reintentar
              </button>
            </div>
          ) : filteredPresentations.length === 0 ? (
            <div className="p-8 text-center text-xs text-ink-light">
              No hay presentaciones registradas. Ve al módulo de Recetas para crear presentaciones comerciales.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-cream-200 text-ink-light font-bold">
                    <th className="py-3 px-3">Presentación</th>
                    <th className="py-3 px-3">Receta Madre</th>
                    <th className="py-3 px-3">Costo Total</th>
                    <th className="py-3 px-3">Margen Obj.</th>
                    <th className="py-3 px-3">Precio Sugerido</th>
                    <th className="py-3 px-3">Precio Final (RD$)</th>
                    <th className="py-3 px-3">Ganancia Real</th>
                    <th className="py-3 px-3">Margen Real</th>
                    <th className="py-3 px-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {filteredPresentations.map((p) => {
                    const currentPrice = editedPrices[p.id] ?? p.finalPriceCents / 100;
                    const costDopItem = p.totalCostCents / 100;
                    const profitItem = currentPrice - costDopItem;
                    const marginRealItem = currentPrice > 0 ? (profitItem / currentPrice) * 100 : 0;
                    const isChanged = currentPrice !== p.finalPriceCents / 100;

                    return (
                      <tr key={p.id} className="hover:bg-cream-50 transition-colors">
                        <td className="py-3.5 px-3">
                          <span className="font-bold text-ink">{p.name}</span>
                          {p.sizeDescription && (
                            <span className="block text-[10px] text-ink-light">{p.sizeDescription}</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-ink-light font-medium">
                          {p.recipeName}
                          <span className="block text-[10px] text-ink-lighter">
                            {p.motherRecipeQty} {p.motherRecipeUnit}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 font-semibold text-ink">
                          {formatDOP(p.totalCostCents)}
                        </td>
                        <td className="py-3.5 px-3 text-ink-light">
                          {p.desiredMarginPercent}%
                        </td>
                        <td className="py-3.5 px-3 font-semibold text-ink-light">
                          {formatDOP(p.suggestedPriceCents)}
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="relative w-28">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-light font-bold">
                              RD$
                            </span>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={currentPrice}
                              onChange={(e) =>
                                handlePriceChange(p.id, parseFloat(e.target.value) || 0)
                              }
                              className={`w-full pl-9 pr-2 py-1.5 rounded-lg border font-bold text-xs ${
                                isChanged
                                  ? "border-amber-400 bg-amber-50 text-amber-900"
                                  : "border-cream-300 bg-cream-50 text-plum-700"
                              } focus:outline-none focus:border-plum-500`}
                            />
                          </div>
                        </td>
                        <td className="py-3.5 px-3 font-semibold text-emerald-700">
                          RD$ {profitItem.toFixed(2)}
                        </td>
                        <td className="py-3.5 px-3 font-bold">
                          <span
                            className={`px-2 py-0.5 rounded-md ${
                              marginRealItem >= 40
                                ? "bg-emerald-50 text-emerald-700"
                                : marginRealItem >= 20
                                ? "bg-amber-50 text-amber-700"
                                : "bg-rose-50 text-rose-700"
                            }`}
                          >
                            {marginRealItem.toFixed(1)}%
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-right">
                          <button
                            onClick={() => handleSavePrice(p)}
                            disabled={savingId === p.id || !isChanged}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold text-xs shadow-sm transition-all ${
                              saveSuccessId === p.id
                                ? "bg-emerald-600 text-white"
                                : isChanged
                                ? "bg-plum-600 text-white hover:bg-plum-700 active:scale-95"
                                : "bg-cream-200 text-ink-lighter cursor-not-allowed"
                            }`}
                          >
                            {saveSuccessId === p.id ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" /> Guardado
                              </>
                            ) : (
                              <>
                                <Save className="w-3.5 h-3.5" /> Guardar
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* SIMULADOR RÁPIDO INTERACTIVO */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-cream-300 shadow-card space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-plum-100 text-plum-600 flex items-center justify-center font-bold">
                <Calculator className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-ink text-sm">Simulador de Precio Rápido</h3>
                <p className="text-xs text-ink-light">Ajusta variables para evaluar escenarios de pricing</p>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-ink block mb-1">Costo Unitario de Producción (RD$):</label>
                <input
                  type="number"
                  step="any"
                  value={costDOP}
                  onChange={(e) => setCostDOP(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="font-bold text-ink block mb-1">Margen Deseado sobre Venta (%):</label>
                <input
                  type="number"
                  min="0"
                  max="99.9"
                  step="any"
                  value={targetMargin}
                  onChange={(e) => setTargetMargin(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="font-bold text-ink block mb-1">Precio de Venta a Evaluar (RD$):</label>
                <input
                  type="number"
                  step="any"
                  value={manualPriceDOP}
                  onChange={(e) => setManualPriceDOP(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-cream-300 shadow-card flex flex-col justify-between space-y-5">
            <div className="space-y-4 text-xs">
              <h3 className="font-bold text-ink text-sm flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-plum-600" />
                Resultados del Escenario Simulado
              </h3>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-cream-100 rounded-xl border border-cream-200">
                  <span className="text-ink-light text-[11px] block">Precio Sugerido P = C/(1-M):</span>
                  <span className="text-base font-extrabold text-plum-600">
                    RD$ {suggestedPriceDOP.toFixed(2)}
                  </span>
                </div>

                <div className="p-3 bg-cream-100 rounded-xl border border-cream-200">
                  <span className="text-ink-light text-[11px] block">Ganancia Unitaria Neta:</span>
                  <span className="text-base font-extrabold text-emerald-700">
                    RD$ {(profitPerUnitCents / 100).toFixed(2)}
                  </span>
                </div>

                <div className="p-3 bg-cream-100 rounded-xl border border-cream-200">
                  <span className="text-ink-light text-[11px] block">Margen Real s/ Venta:</span>
                  <span className="text-sm font-bold text-ink">
                    {actualMarginOnSale.toFixed(1)}%
                  </span>
                </div>

                <div className="p-3 bg-cream-100 rounded-xl border border-cream-200">
                  <span className="text-ink-light text-[11px] block">Recargo s/ Costo (Markup):</span>
                  <span className="text-sm font-bold text-ink">
                    {actualMarkupOnCost.toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-ink-light italic">
              Nota: En el negocio de repostería artesanal dominicana se recomienda mantener un margen sobre venta superior al 40% para absorber merma, transporte y comisiones.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
