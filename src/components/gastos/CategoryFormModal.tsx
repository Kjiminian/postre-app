"use client";

import { X } from "lucide-react";

interface CategoryFormModalProps {
  name: string;
  error: string | null;
  saving: boolean;
  onNameChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function CategoryFormModal({
  name,
  error,
  saving,
  onNameChange,
  onClose,
  onSubmit,
}: CategoryFormModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-modal-title"
    >
      <div className="bg-white rounded-2xl border border-cream-300 w-full max-w-md shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-cream-200">
          <h2 id="category-modal-title" className="font-serif font-bold text-base text-ink">
            Nueva Categoría de Gasto
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-cream-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
            aria-label="Cerrar ventana"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={onSubmit} className="p-6 space-y-4">
          {error && (
            <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
              {error}
            </p>
          )}
          <div className="space-y-1.5">
            <label htmlFor="new-category-name" className="text-xs font-semibold text-ink">
              Nombre de la categoría
            </label>
            <input
              id="new-category-name"
              type="text"
              required
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Ej: Moldes y Bandejas, Cursos de Repostería"
              className="w-full px-3 py-2 rounded-lg border border-cream-300 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-cream-300 text-sm font-medium text-ink hover:bg-cream-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-plum-600 text-white text-sm font-semibold hover:bg-plum-700 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
            >
              {saving ? "Creando..." : "Crear Categoría"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
