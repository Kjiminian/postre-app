"use client";

import { AlertCircle, FileImage, Pencil, Plus, Receipt, RefreshCw, Trash2 } from "lucide-react";
import { formatDOP } from "@/lib/utils";
import {
  EXPENSE_TYPE_META,
  ExpenseRecord,
  PAYMENT_METHOD_LABELS,
  formatShortDateRD,
} from "./types";

interface ExpensesTableProps {
  expenses: ExpenseRecord[];
  loading: boolean;
  loadError: string | null;
  hasActiveFilters: boolean;
  confirmDeleteId: string | null;
  deletingId: string | null;
  onRetry: () => void;
  onClearFilters: () => void;
  onOpenCreate: () => void;
  onOpenEdit: (record: ExpenseRecord) => void;
  onRequestDelete: (id: string) => void;
  onConfirmDelete: (id: string) => void;
  onCancelDelete: () => void;
  onViewReceipt: (url: string, title: string) => void;
}

export function ExpensesTable({
  expenses,
  loading,
  loadError,
  hasActiveFilters,
  confirmDeleteId,
  deletingId,
  onRetry,
  onClearFilters,
  onOpenCreate,
  onOpenEdit,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
  onViewReceipt,
}: ExpensesTableProps) {
  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-cream-300 shadow-card p-6 space-y-3" aria-busy="true">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="h-12 rounded-lg bg-cream-200/70 animate-pulse" />
        ))}
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="bg-white rounded-xl border border-cream-300 shadow-card p-10 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
        <p className="text-sm font-semibold text-rose-900">No se pudieron cargar los registros</p>
        <p className="text-xs text-rose-700">{loadError}</p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Reintentar</span>
        </button>
      </div>
    );
  }

  if (expenses.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-cream-300 shadow-card p-12 text-center space-y-3">
        <Receipt className="w-9 h-9 text-plum-300 mx-auto" />
        <h3 className="font-serif font-bold text-ink text-base">
          {hasActiveFilters
            ? "Sin resultados para esos filtros"
            : "Aún no hay compras ni gastos registrados"}
        </h3>
        <p className="text-xs text-ink-muted max-w-md mx-auto">
          {hasActiveFilters
            ? "Prueba ajustando el tipo, categoría, búsqueda o rango de fechas."
            : "Empieza registrando los utensilios, ingredientes o gastos fijos que vas comprando para comparar contra tus ventas en Contabilidad."}
        </p>
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={onClearFilters}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cream-200 text-ink text-xs font-semibold hover:bg-cream-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
          >
            Mostrar todos
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-plum-600 text-white text-xs font-semibold hover:bg-plum-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar primera compra o gasto</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-cream-300 shadow-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm tabular-nums">
          <thead>
            <tr className="bg-cream-50 border-b border-cream-200 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              <th className="py-3 px-4">Fecha</th>
              <th className="py-3 px-4">Tipo</th>
              <th className="py-3 px-4">Concepto</th>
              <th className="py-3 px-4 hidden md:table-cell">Suplidor</th>
              <th className="py-3 px-4 hidden lg:table-cell text-right">Cantidad / P. Unit.</th>
              <th className="py-3 px-4 hidden sm:table-cell">Pago</th>
              <th className="py-3 px-4 text-right">Total</th>
              <th className="py-3 px-4 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cream-200/80">
            {expenses.map((exp) => {
              const meta = EXPENSE_TYPE_META[exp.expenseType] ?? EXPENSE_TYPE_META.OPERATIONAL;
              const Icon = meta.icon;
              const isConfirming = confirmDeleteId === exp.id;
              return (
                <tr key={exp.id} className="hover:bg-cream-50/70 transition-colors">
                  <td className="py-3 px-4 text-xs text-ink-light whitespace-nowrap">
                    {formatShortDateRD(exp.expenseDate)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}
                    >
                      <Icon className="w-3 h-3" />
                      {meta.shortLabel}
                    </span>
                  </td>
                  <td className="py-3 px-4 max-w-[260px]">
                    <p className="font-semibold text-ink truncate" title={exp.concept}>
                      {exp.concept}
                    </p>
                    <p className="text-[11px] text-ink-muted truncate">
                      {exp.category.name}
                      {exp.invoiceRef ? ` · Fact.: ${exp.invoiceRef}` : ""}
                      {exp.ingredient ? ` · Catálogo: ${exp.ingredient.name}` : ""}
                    </p>
                  </td>
                  <td className="py-3 px-4 hidden md:table-cell text-xs text-ink-light max-w-[160px] truncate">
                    {exp.supplier?.name ?? "—"}
                  </td>
                  <td className="py-3 px-4 hidden lg:table-cell text-right text-xs text-ink-light whitespace-nowrap">
                    {exp.quantity !== null ? (
                      <>
                        {exp.quantity} {exp.unit || "ud."}
                        {exp.unitPriceCents !== null ? ` × ${formatDOP(exp.unitPriceCents)}` : ""}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-3 px-4 hidden sm:table-cell text-xs text-ink-light whitespace-nowrap">
                    {PAYMENT_METHOD_LABELS[exp.paymentMethod] ?? exp.paymentMethod}
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-ink whitespace-nowrap">
                    {formatDOP(exp.amountCents)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {isConfirming ? (
                      <div className="inline-flex items-center gap-1.5 text-xs">
                        <span className="text-rose-700 font-medium">¿Eliminar?</span>
                        <button
                          type="button"
                          disabled={deletingId === exp.id}
                          onClick={() => onConfirmDelete(exp.id)}
                          className="px-2 py-1 rounded bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                        >
                          Sí
                        </button>
                        <button
                          type="button"
                          onClick={onCancelDelete}
                          className="px-2 py-1 rounded bg-cream-200 text-ink font-medium hover:bg-cream-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        {exp.receiptImageUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              onViewReceipt(
                                exp.receiptImageUrl!,
                                exp.invoiceRef ? `Factura ${exp.invoiceRef}` : exp.concept
                              )
                            }
                            className="p-1.5 rounded-lg text-plum-600 hover:text-plum-800 hover:bg-plum-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                            title="Ver imagen de factura"
                            aria-label={`Ver factura de ${exp.concept}`}
                          >
                            <FileImage className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenEdit(exp)}
                          className="p-1.5 rounded-lg text-ink-muted hover:text-plum-700 hover:bg-plum-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                          title="Editar registro"
                          aria-label={`Editar ${exp.concept}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDelete(exp.id)}
                          className="p-1.5 rounded-lg text-ink-muted hover:text-rose-700 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                          title="Eliminar registro"
                          aria-label={`Eliminar ${exp.concept}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
