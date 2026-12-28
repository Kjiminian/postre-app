"use client";

import { Trash2 } from "lucide-react";
import type { ExpenseType } from "@/lib/services/accounting";
import {
  CatalogIngredientItem,
  EXPENSE_TYPE_META,
  ExpenseCategoryItem,
  calcLineTotalDOP,
  getSuggestedCategoryId,
} from "./types";

export interface DraftInvoiceLine {
  key: string;
  selected: boolean;
  concept: string;
  expenseType: ExpenseType;
  categoryId: string;
  ingredientId: string;
  quantity: string;
  unit: string;
  unitPriceDOP: string;
  amountDOP: string;
  updateCatalogPrice: boolean;
}

interface InvoiceLineRowProps {
  line: DraftInvoiceLine;
  categories: ExpenseCategoryItem[];
  catalogItems: CatalogIngredientItem[];
  disabled: boolean;
  onUpdate: (key: string, patch: Partial<DraftInvoiceLine>) => void;
  onRemove: (key: string) => void;
}

export function InvoiceLineRow({
  line,
  categories,
  catalogItems,
  disabled,
  onUpdate,
  onRemove,
}: InvoiceLineRowProps) {
  return (
    <div
      className={`p-3 rounded-xl border text-xs space-y-2 ${
        line.selected ? "bg-white border-cream-300" : "bg-cream-50 border-cream-200 opacity-65"
      }`}
    >
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          disabled={disabled}
          checked={line.selected}
          onChange={(e) => onUpdate(line.key, { selected: e.target.checked })}
          aria-label={`Incluir ${line.concept || "línea"}`}
          className="rounded border-cream-300 text-plum-600 focus:ring-plum-500 disabled:opacity-60"
        />
        <input
          type="text"
          disabled={disabled}
          value={line.concept}
          onChange={(e) => onUpdate(line.key, { concept: e.target.value })}
          placeholder="Concepto / producto..."
          className="flex-1 px-2.5 py-1.5 rounded-lg border border-cream-300 font-semibold text-ink disabled:bg-cream-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => onRemove(line.key)}
          aria-label="Quitar línea"
          className="p-1 text-ink-muted hover:text-rose-600 rounded disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 pl-6">
        <select
          disabled={disabled}
          value={line.expenseType}
          onChange={(e) => {
            const nextType = e.target.value as ExpenseType;
            onUpdate(line.key, {
              expenseType: nextType,
              categoryId: getSuggestedCategoryId(categories, nextType),
              ingredientId: nextType === "OPERATIONAL" ? "" : line.ingredientId,
              updateCatalogPrice: nextType === "OPERATIONAL" ? false : line.updateCatalogPrice,
            });
          }}
          className="px-2 py-1 rounded-lg border border-cream-300 bg-cream-50/50 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
        >
          {(Object.keys(EXPENSE_TYPE_META) as ExpenseType[]).map((t) => (
            <option key={t} value={t}>
              {EXPENSE_TYPE_META[t].shortLabel}
            </option>
          ))}
        </select>

        <select
          disabled={disabled}
          value={line.categoryId}
          onChange={(e) => onUpdate(line.key, { categoryId: e.target.value })}
          className="sm:col-span-2 px-2 py-1 rounded-lg border border-cream-300 bg-cream-50/50 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
        >
          <option value="">Categoría...</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>

        <input
          type="number"
          step="0.01"
          min="0.01"
          disabled={disabled}
          value={line.quantity}
          onChange={(e) => {
            const nextQty = e.target.value;
            const auto = calcLineTotalDOP(nextQty, line.unitPriceDOP);
            onUpdate(line.key, { quantity: nextQty, amountDOP: auto ?? line.amountDOP });
          }}
          placeholder="Cant."
          aria-label="Cantidad"
          className="px-2 py-1 rounded-lg border border-cream-300 text-right disabled:bg-cream-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
        />

        <input
          type="text"
          disabled={disabled}
          value={line.unit}
          onChange={(e) => onUpdate(line.key, { unit: e.target.value })}
          placeholder="Unidad"
          aria-label="Unidad"
          className="px-2 py-1 rounded-lg border border-cream-300 disabled:bg-cream-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
        />

        <input
          type="number"
          step="0.01"
          min="0.01"
          disabled={disabled}
          value={line.unitPriceDOP}
          onChange={(e) => {
            const nextPrice = e.target.value;
            const auto = calcLineTotalDOP(line.quantity, nextPrice);
            onUpdate(line.key, { unitPriceDOP: nextPrice, amountDOP: auto ?? line.amountDOP });
          }}
          placeholder="P. Unit."
          aria-label="Precio unitario"
          className="px-2 py-1 rounded-lg border border-cream-300 text-right disabled:bg-cream-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
        />

        <input
          type="number"
          step="0.01"
          min="0.01"
          disabled={disabled}
          value={line.amountDOP}
          onChange={(e) => onUpdate(line.key, { amountDOP: e.target.value })}
          placeholder="Total"
          aria-label="Total línea"
          className="px-2 py-1 rounded-lg border border-plum-400 bg-plum-50/40 font-bold text-right text-ink disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
        />
      </div>

      {line.expenseType !== "OPERATIONAL" && catalogItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 pl-6 pt-1">
          <select
            disabled={disabled}
            value={line.ingredientId}
            onChange={(e) =>
              onUpdate(line.key, {
                ingredientId: e.target.value,
                updateCatalogPrice: e.target.value ? line.updateCatalogPrice : false,
              })
            }
            aria-label="Vincular con catálogo"
            className="flex-1 min-w-[180px] px-2 py-1 rounded-lg border border-cream-200 bg-cream-50/60 text-[11px] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
          >
            <option value="">— Sin vincular al catálogo —</option>
            {catalogItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.referenceSize ? ` (${item.referenceSize})` : ""}
              </option>
            ))}
          </select>
          {line.ingredientId && (
            <label className="inline-flex items-center gap-1.5 text-[11px] text-sage-800 cursor-pointer">
              <input
                type="checkbox"
                disabled={disabled}
                checked={line.updateCatalogPrice}
                onChange={(e) => onUpdate(line.key, { updateCatalogPrice: e.target.checked })}
                className="rounded border-sage-400 text-plum-600 focus:ring-plum-500 disabled:opacity-60"
              />
              <span>Actualizar precio catálogo</span>
            </label>
          )}
        </div>
      )}
    </div>
  );
}
