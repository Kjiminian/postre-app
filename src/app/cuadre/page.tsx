"use client";

import { useState, useEffect } from "react";
import {
  CalendarDays,
  Lock,
  TrendingUp,
  Clock,
  RefreshCw,
  Wallet,
  ShieldCheck,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { formatDOP } from "@/lib/utils";

const DEFAULT_WEEK_REFERENCE_DATE = "2026-03-06";
const DEFAULT_CASH_FUND_DOP = 3000;

interface ClosedRecordInfo {
  id: string;
  closedAt?: string | null;
  cashFundCents: number;
}

interface WeeklyCloseData {
  weekStart: string;
  weekEnd: string;
  invoicedCents: number;
  collectedCents: number;
  pendingCents: number;
  costOfGoodsCents: number;
  operationalExpCents: number;
  netResultCents: number;
  cashCollectedCents: number;
  cashExpensesCents: number;
  cashFundCents: number;
  expectedCashCents: number;
  closedRecord?: ClosedRecordInfo | null;
}

export default function CuadrePage() {
  const [data, setData] = useState<WeeklyCloseData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [selectedDate, setSelectedDate] = useState<string>(DEFAULT_WEEK_REFERENCE_DATE);
  const [cashFundDOP, setCashFundDOP] = useState<number>(DEFAULT_CASH_FUND_DOP);
  const [countedCashDOP, setCountedCashDOP] = useState<number>(0);
  const [closing, setClosing] = useState(false);
  const [confirmingClose, setConfirmingClose] = useState(false);
  const [closeSuccess, setCloseSuccess] = useState(false);

  const loadCuadre = async (targetDate = selectedDate) => {
    setLoading(true);
    setError(null);
    setActionError(null);
    try {
      const res = await fetch(`/api/cuadre?date=${encodeURIComponent(targetDate)}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Error al cargar cuadre semanal");
      }
      setData(json.data);
      const fundCents = json.data.cashFundCents ?? DEFAULT_CASH_FUND_DOP * 100;
      const expectedDOP =
        (fundCents + json.data.cashCollectedCents - json.data.cashExpensesCents) / 100;
      setCountedCashDOP(expectedDOP);
      setCashFundDOP(fundCents / 100);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al cargar cuadre semanal");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCuadre(selectedDate);
  }, [selectedDate]);

  const cashFundCents = Math.round(cashFundDOP * 100);
  const countedCashCents = Math.round(countedCashDOP * 100);
  const expectedCashCents = data
    ? cashFundCents + data.cashCollectedCents - data.cashExpensesCents
    : 0;
  const cashDiffCents = countedCashCents - expectedCashCents;

  const handleCloseWeek = async () => {
    setClosing(true);
    setActionError(null);
    try {
      const res = await fetch("/api/cuadre", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weekStart: data?.weekStart,
          weekEnd: data?.weekEnd,
          date: selectedDate,
          cashFundCents,
          countedCashCents,
          notes: "Cierre semanal auditado K_Sweet",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Error al cerrar semana");
      }

      setConfirmingClose(false);
      setCloseSuccess(true);
      loadCuadre(selectedDate);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Error al cerrar semana");
    } finally {
      setClosing(false);
    }
  };

  const isClosed = Boolean(data?.closedRecord);

  return (
    <div className="min-h-screen bg-cream-100 pb-16">
      <Header
        title="Cuadre Semanal (Lunes a Domingo)"
        subtitle="Separación estricta entre ganancia estimada y dinero disponible en caja física"
      />

      <div className="p-8 max-w-7xl mx-auto space-y-6">
        {/* Cabecera de Semana */}
        <div className="p-5 rounded-2xl bg-white border border-cream-300 shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-plum-100 text-plum-600 flex items-center justify-center font-bold">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-ink text-base">
                Semana Seleccionada K_Sweet
              </h3>
              <p className="text-xs text-ink-light">
                {data
                  ? `${new Date(data.weekStart).toLocaleDateString("es-DO")} al ${new Date(
                      data.weekEnd
                    ).toLocaleDateString("es-DO")}`
                  : "Cargando fechas..."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) {
                    setCloseSuccess(false);
                    setSelectedDate(e.target.value);
                  }
                }}
                className="px-2.5 py-1.5 rounded-xl border border-cream-300 bg-cream-50 text-xs text-ink font-medium"
                aria-label="Fecha de referencia para semana"
              />
              <button
                type="button"
                onClick={() => {
                  setCloseSuccess(false);
                  setSelectedDate(new Date().toISOString().slice(0, 10));
                }}
                className="px-2.5 py-1.5 rounded-xl border border-cream-300 hover:bg-cream-100 text-xs font-medium text-ink-light"
              >
                Hoy
              </button>
            </div>
            <button
              onClick={() => loadCuadre(selectedDate)}
              className="p-2 text-ink-light hover:text-plum-600 hover:bg-cream-100 rounded-xl transition-all"
              title="Recargar datos"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            {isClosed ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 font-semibold text-xs border border-emerald-200">
                <Lock className="w-3.5 h-3.5" /> Semana Cerrada y Auditada
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-700 font-semibold text-xs border border-amber-200">
                <Clock className="w-3.5 h-3.5" /> En Curso (Abierta)
              </span>
            )}

            {!isClosed && !confirmingClose && (
              <button
                onClick={() => setConfirmingClose(true)}
                disabled={closing || loading}
                className="flex items-center gap-2 px-4 py-2 bg-plum-600 hover:bg-plum-700 text-white rounded-xl text-xs font-semibold shadow-md transition-all active:scale-95 disabled:bg-cream-300"
              >
                <Lock className="w-3.5 h-3.5" />
                Realizar Cierre de Semana
              </button>
            )}
            {!isClosed && confirmingClose && (
              <div className="flex items-center gap-2 bg-plum-50 border border-plum-200 px-3 py-1.5 rounded-xl text-xs">
                <span className="font-semibold text-plum-900">¿Confirmar cierre?</span>
                <button
                  onClick={handleCloseWeek}
                  disabled={closing}
                  className="px-2.5 py-1 bg-plum-600 text-white rounded-lg font-semibold hover:bg-plum-700"
                >
                  {closing ? "Cerrando..." : "Sí, cerrar"}
                </button>
                <button
                  onClick={() => setConfirmingClose(false)}
                  disabled={closing}
                  className="px-2 py-1 text-ink-light hover:text-ink"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>

        {closeSuccess && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <span>Cierre semanal registrado y bloqueado correctamente.</span>
            <button onClick={() => setCloseSuccess(false)} className="font-bold hover:text-emerald-950">
              Cerrar
            </button>
          </div>
        )}

        {actionError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between">
            <span>{actionError}</span>
            <button onClick={() => setActionError(null)} className="font-bold hover:text-rose-900">
              Cerrar
            </button>
          </div>
        )}

        {/* 4 ESTADOS */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-44 bg-white rounded-2xl border border-cream-300 animate-pulse"></div>
            ))}
          </div>
        ) : error ? (
          <div className="p-8 bg-rose-50 border border-rose-200 rounded-2xl text-center text-xs text-rose-700 space-y-2">
            <p>Error: {error}</p>
            <button
              onClick={() => loadCuadre(selectedDate)}
              className="px-4 py-2 bg-rose-600 text-white rounded-xl font-semibold"
            >
              Reintentar
            </button>
          </div>
        ) : data ? (
          <div className="space-y-6">
            {/* 1. Métricas de Rendimiento Operativo */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
              <div className="p-5 bg-white rounded-2xl border border-cream-300 shadow-card">
                <span className="text-xs font-semibold text-ink-light block">Facturado de la Semana</span>
                <span className="text-xl font-bold text-ink">{formatDOP(data.invoicedCents)}</span>
              </div>

              <div className="p-5 bg-white rounded-2xl border border-cream-300 shadow-card">
                <span className="text-xs font-semibold text-ink-light block">Total Cobrado (Flujo)</span>
                <span className="text-xl font-bold text-emerald-600">{formatDOP(data.collectedCents)}</span>
              </div>

              <div className="p-5 bg-white rounded-2xl border border-cream-300 shadow-card">
                <span className="text-xs font-semibold text-ink-light block">Costo de Insumos (COGS)</span>
                <span className="text-xl font-bold text-plum-600">{formatDOP(data.costOfGoodsCents)}</span>
              </div>

              <div className="p-5 bg-white rounded-2xl border border-cream-300 shadow-card">
                <span className="text-xs font-semibold text-ink-light block">Gastos Operativos</span>
                <span className="text-xl font-bold text-rose-600">{formatDOP(data.operationalExpCents)}</span>
              </div>
            </div>

            {/* 2. Reconciliación de Caja Física vs Ganancia Estimada */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Arqueo de Efectivo Físico */}
              <div className="bg-white rounded-3xl border border-cream-300 shadow-card p-6 space-y-5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-plum-100 text-plum-600 flex items-center justify-center font-bold">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-ink text-sm">Arqueo de Efectivo Físico en Caja</h3>
                    <p className="text-xs text-ink-light">Control de billetes y monedas reales (sin transferencias)</p>
                  </div>
                </div>

                <div className="space-y-3 text-xs tabular-nums">
                  <div className="flex justify-between items-center py-2 border-b border-cream-200">
                    <span className="text-ink-light font-medium">Fondo Inicial de Caja:</span>
                    <div className="w-32">
                      <input
                        type="number"
                        disabled={isClosed}
                        value={cashFundDOP}
                        onChange={(e) => setCashFundDOP(parseFloat(e.target.value) || 0)}
                        className="w-full text-right px-2 py-1 bg-cream-50 border border-cream-300 rounded-lg font-bold text-ink"
                      />
                    </div>
                  </div>

                  <div className="flex justify-between items-center py-2 border-b border-cream-200">
                    <span className="text-ink-light font-medium">(+) Cobros en Efectivo:</span>
                    <span className="font-bold text-emerald-600">
                      {formatDOP(data.cashCollectedCents)}
                    </span>
                  </div>

                  <div className="flex justify-between items-center py-2 border-b border-cream-200">
                    <span className="text-ink-light font-medium">(-) Salidas en Efectivo:</span>
                    <span className="font-bold text-rose-600">
                      {formatDOP(data.cashExpensesCents)}
                    </span>
                  </div>

                  <div className="flex justify-between items-center py-2 bg-cream-100 px-3 rounded-xl font-bold">
                    <span className="text-ink">(=) Efectivo Físico Esperado:</span>
                    <span className="text-plum-700 text-sm">{formatDOP(expectedCashCents)}</span>
                  </div>

                  <div className="flex justify-between items-center py-2 border-b border-cream-200">
                    <span className="text-ink-light font-medium">Efectivo Físico Contado:</span>
                    <div className="w-32">
                      <input
                        type="number"
                        disabled={isClosed}
                        value={countedCashDOP}
                        onChange={(e) => setCountedCashDOP(parseFloat(e.target.value) || 0)}
                        className="w-full text-right px-2 py-1 bg-cream-50 border border-plum-300 rounded-lg font-extrabold text-plum-700"
                      />
                    </div>
                  </div>

                  <div className="flex justify-between items-center p-3 rounded-xl border font-bold text-xs">
                    <span>Diferencia de Caja:</span>
                    <span
                      className={
                        cashDiffCents === 0
                          ? "text-emerald-700"
                          : cashDiffCents > 0
                          ? "text-blue-700"
                          : "text-rose-700"
                      }
                    >
                      {cashDiffCents === 0
                        ? "Cuadrada exacta (RD$ 0.00)"
                        : cashDiffCents > 0
                        ? `Sobrante: ${formatDOP(cashDiffCents)}`
                        : `Faltante: ${formatDOP(Math.abs(cashDiffCents))}`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Resultado Operativo vs Flujo */}
              <div className="bg-white rounded-3xl border border-cream-300 shadow-card p-6 space-y-5 flex flex-col justify-between">
                <div className="space-y-4 text-xs">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                      <TrendingUp className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-ink text-sm">Estado de Resultados Semanal</h3>
                      <p className="text-xs text-ink-light">Diferenciación entre utilidad contable y liquidez real</p>
                    </div>
                  </div>

                  <div className="space-y-2 leading-relaxed tabular-nums">
                    <div className="flex justify-between py-1.5 border-b border-cream-200">
                      <span className="text-ink-light">Ventas Facturadas:</span>
                      <span className="font-bold text-ink">{formatDOP(data.invoicedCents)}</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-cream-200">
                      <span className="text-ink-light">(-) Costo de Ventas (COGS):</span>
                      <span className="font-bold text-plum-600">-{formatDOP(data.costOfGoodsCents)}</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-cream-200">
                      <span className="text-ink-light">(=) Ganancia Bruta:</span>
                      <span className="font-bold text-ink">
                        {formatDOP(data.invoicedCents - data.costOfGoodsCents)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-cream-200">
                      <span className="text-ink-light">(-) Gastos Operativos:</span>
                      <span className="font-bold text-rose-600">-{formatDOP(data.operationalExpCents)}</span>
                    </div>
                    <div className="flex justify-between p-3 bg-emerald-50 border border-emerald-200 rounded-xl font-extrabold text-sm text-emerald-900">
                      <span>Resultado Neto de la Semana:</span>
                      <span>{formatDOP(data.netResultCents)}</span>
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-cream-100 rounded-xl border border-cream-200 text-[11px] text-ink-light space-y-1">
                  <div className="flex items-center gap-1 font-bold text-ink">
                    <ShieldCheck className="w-3.5 h-3.5 text-plum-600" />
                    Regla de Negocio Gastronómica
                  </div>
                  <p>
                    El dinero disponible en caja no es ganancia neta. Para asegurar la reposición de inventario y pagar servicios, separa semanalmente el costo de lo vendido (COGS).
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-10 bg-white border border-cream-300 rounded-2xl text-center space-y-3 text-xs">
            <CalendarDays className="w-10 h-10 text-cream-300 mx-auto" />
            <h3 className="font-bold text-ink text-sm">No hay datos de cuadre disponibles</h3>
            <p className="text-ink-light">
              Selecciona otra fecha de referencia o vuelve a cargar la semana actual.
            </p>
            <button
              onClick={() => loadCuadre(selectedDate)}
              className="px-4 py-2 bg-plum-600 text-white rounded-xl font-semibold hover:bg-plum-700"
            >
              Cargar semana
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
