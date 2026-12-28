"use client";

import { useEffect, useMemo } from "react";
import { AlertCircle, X } from "lucide-react";
import { formatDOP } from "@/lib/utils";
import type { ExpenseType } from "@/lib/services/accounting";
import {
  CatalogIngredientItem,
  EXPENSE_TYPE_META,
  ExpenseCategoryItem,
  ExpenseFormState,
  SupplierItem,
  calcLineTotalDOP,
  getSuggestedCategoryId,
} from "./types";

interface ExpenseFormModalProps {
  form: ExpenseFormState;
  categories: ExpenseCategoryItem[];
  suppliers: SupplierItem[];
  catalogItems: CatalogIngredientItem[];
  catalogWarning: string | null;
  formError: string | null;
  saving: boolean;
  onChange: (updater: (prev: ExpenseFormState) => ExpenseFormState) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function ExpenseFormModal({
  form,
  categories,
  suppliers,
  catalogItems,
  catalogWarning,
  formError,
  saving,
  onChange,
  onClose,
  onSubmit,
}: ExpenseFormModalProps) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !saving) onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, saving]);
  const filteredCatalogItems = useMemo(() => {
    if (form.expenseType === "UTENSIL") {
      const utensils = catalogItems.filter((item) => item.category === "UTENSIL");
      return utensils.length > 0 ? utensils : catalogItems;
    }
    if (form.expenseType === "PACKAGING") {
      return catalogItems.filter(
        (item) => item.category === "PACKAGING" || item.category === "DECORATION"
      );
    }
    if (form.expenseType === "INGREDIENT") {
      return catalogItems.filter((item) => item.category === "INGREDIENT");
    }
    return [];
  }, [catalogItems, form.expenseType]);

  function handleTypeChange(nextType: ExpenseType) {
    onChange((prev) => ({
      ...prev,
      expenseType: nextType,
      categoryId: prev.id ? prev.categoryId : getSuggestedCategoryId(categories, nextType),
      ingredientId: "",
      updateCatalogPrice: false,
    }));
  }

  function handleCatalogSelect(ingredientId: string) {
    if (!ingredientId) {
      onChange((prev) => ({ ...prev, ingredientId: "", updateCatalogPrice: false }));
      return;
    }
    const item = catalogItems.find((entry) => entry.id === ingredientId);
    if (!item) return;
    const unitPrice = item.packagePriceCents / 100;
    const qtyNum = parseFloat(form.quantity);
    const validQty = Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 1;
    onChange((prev) => ({
      ...prev,
      ingredientId: item.id,
      concept: prev.concept.trim() ? prev.concept : item.name,
      unit: item.packageUnit || "unidad",
      supplierId: item.supplierId ?? prev.supplierId,
      unitPriceDOP: unitPrice.toFixed(2),
      quantity: String(validQty),
      amountDOP: (validQty * unitPrice).toFixed(2),
    }));
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-modal-title"
    >
      <div className="bg-white rounded-2xl border border-cream-300 w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-cream-200 sticky top-0 bg-white z-10">
          <h2 id="expense-modal-title" className="font-serif font-bold text-lg text-ink">
            {form.id ? "Editar Compra o Gasto" : "Registrar Compra o Gasto"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-cream-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
            aria-label="Cerrar ventana"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-6 space-y-5">
          {catalogWarning && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{catalogWarning}</span>
            </div>
          )}

          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="space-y-2">
            <label className="text-xs font-semibold text-ink">¿Qué estás registrando?</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(Object.keys(EXPENSE_TYPE_META) as ExpenseType[]).map((type) => {
                const meta = EXPENSE_TYPE_META[type];
                const Icon = meta.icon;
                const active = form.expenseType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleTypeChange(type)}
                    className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 ${
                      active
                        ? "bg-plum-600 text-white border-plum-600"
                        : "bg-cream-50 text-ink border-cream-300 hover:bg-cream-100"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{meta.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {form.expenseType !== "OPERATIONAL" && filteredCatalogItems.length > 0 && (
            <div className="space-y-1.5">
              <label htmlFor="catalog-select" className="text-xs font-semibold text-ink">
                Vincular con artículo del catálogo (opcional)
              </label>
              <select
                id="catalog-select"
                value={form.ingredientId}
                onChange={(e) => handleCatalogSelect(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-cream-300 text-sm bg-cream-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              >
                <option value="">— Compra libre (sin vincular) —</option>
                {filteredCatalogItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.referenceSize ? ` (${item.referenceSize})` : ""} — Ref.{" "}
                    {formatDOP(item.packagePriceCents)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="expense-concept" className="text-xs font-semibold text-ink">
                Concepto / Producto *
              </label>
              <input
                id="expense-concept"
                type="text"
                required
                value={form.concept}
                onChange={(e) => onChange((prev) => ({ ...prev, concept: e.target.value }))}
                placeholder="Ej: Molde cuadrado 8 pulgadas, Harina Blanquita 5 lb, Cilindro de gas"
                className="w-full px-3 py-2 rounded-lg border border-cream-300 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="expense-date" className="text-xs font-semibold text-ink">
                Fecha *
              </label>
              <input
                id="expense-date"
                type="date"
                required
                value={form.expenseDate}
                onChange={(e) => onChange((prev) => ({ ...prev, expenseDate: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-cream-300 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="expense-category" className="text-xs font-semibold text-ink">
                Categoría *
              </label>
              <select
                id="expense-category"
                required
                value={form.categoryId}
                onChange={(e) => onChange((prev) => ({ ...prev, categoryId: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-cream-300 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              >
                <option value="">Selecciona una categoría</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="expense-supplier" className="text-xs font-semibold text-ink">
                Suplidor / Tienda (opcional)
              </label>
              <select
                id="expense-supplier"
                value={form.supplierId}
                onChange={(e) => onChange((prev) => ({ ...prev, supplierId: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-cream-300 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              >
                <option value="">— No especificado —</option>
                {suppliers.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="expense-payment" className="text-xs font-semibold text-ink">
                Método de Pago
              </label>
              <select
                id="expense-payment"
                value={form.paymentMethod}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    paymentMethod: e.target.value as "EFECTIVO" | "TRANSFERENCIA" | "TARJETA",
                  }))
                }
                className="w-full px-3 py-2 rounded-lg border border-cream-300 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              >
                <option value="EFECTIVO">Efectivo</option>
                <option value="TRANSFERENCIA">Transferencia</option>
                <option value="TARJETA">Tarjeta</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-cream-200 tabular-nums">
            <div className="space-y-1.5">
              <label htmlFor="expense-qty" className="text-xs font-semibold text-ink">
                Cantidad
              </label>
              <input
                id="expense-qty"
                type="number"
                step="0.01"
                min="0.01"
                value={form.quantity}
                onChange={(e) => {
                  const nextQty = e.target.value;
                  const autoTotal = calcLineTotalDOP(nextQty, form.unitPriceDOP);
                  onChange((prev) => ({
                    ...prev,
                    quantity: nextQty,
                    amountDOP: autoTotal ?? prev.amountDOP,
                  }));
                }}
                placeholder="1"
                className="w-full px-3 py-2 rounded-lg border border-cream-300 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="expense-unit" className="text-xs font-semibold text-ink">
                Unidad
              </label>
              <input
                id="expense-unit"
                type="text"
                value={form.unit}
                onChange={(e) => onChange((prev) => ({ ...prev, unit: e.target.value }))}
                placeholder="unidad, lb, kg"
                className="w-full px-3 py-2 rounded-lg border border-cream-300 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="expense-unit-price" className="text-xs font-semibold text-ink">
                Precio Unit. (RD$)
              </label>
              <input
                id="expense-unit-price"
                type="number"
                step="0.01"
                min="0.01"
                value={form.unitPriceDOP}
                onChange={(e) => {
                  const nextPrice = e.target.value;
                  const autoTotal = calcLineTotalDOP(form.quantity, nextPrice);
                  onChange((prev) => ({
                    ...prev,
                    unitPriceDOP: nextPrice,
                    amountDOP: autoTotal ?? prev.amountDOP,
                  }));
                }}
                placeholder="0.00"
                className="w-full px-3 py-2 rounded-lg border border-cream-300 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="expense-total" className="text-xs font-semibold text-ink">
                Total Pagado (RD$) *
              </label>
              <input
                id="expense-total"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.amountDOP}
                onChange={(e) => onChange((prev) => ({ ...prev, amountDOP: e.target.value }))}
                placeholder="0.00"
                className="w-full px-3 py-2 rounded-lg border border-plum-400 bg-plum-50/40 text-sm font-bold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              />
            </div>
          </div>

          {!form.id && form.ingredientId && (
            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-sage-50 border border-sage-200 text-xs text-sage-900 cursor-pointer">
              <input
                type="checkbox"
                checked={form.updateCatalogPrice}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, updateCatalogPrice: e.target.checked }))
                }
                className="mt-0.5 rounded border-sage-400 text-plum-600 focus:ring-plum-500"
              />
              <span>
                Actualizar también el precio de referencia en el catálogo de Ingredientes con el
                precio unitario pagado en esta compra.
              </span>
            </label>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="expense-invoice-ref" className="text-xs font-semibold text-ink">
                Factura / NCF (opcional)
              </label>
              <input
                id="expense-invoice-ref"
                type="text"
                value={form.invoiceRef}
                onChange={(e) => onChange((prev) => ({ ...prev, invoiceRef: e.target.value }))}
                placeholder="Ej: B0100001234 o #452"
                className="w-full px-3 py-2 rounded-lg border border-cream-300 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="expense-notes" className="text-xs font-semibold text-ink">
                Notas (opcional)
              </label>
              <input
                id="expense-notes"
                type="text"
                value={form.notes}
                onChange={(e) => onChange((prev) => ({ ...prev, notes: e.target.value }))}
                placeholder="Observaciones adicionales..."
                className="w-full px-3 py-2 rounded-lg border border-cream-300 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-cream-200">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-cream-300 text-sm font-medium text-ink hover:bg-cream-100 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-plum-600 text-white text-sm font-semibold hover:bg-plum-700 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
            >
              {saving ? "Guardando..." : form.id ? "Guardar Cambios" : "Registrar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
