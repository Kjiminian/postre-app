"use client";

import { useState, useEffect } from "react";
import {
  UtensilsCrossed,
  Plus,
  Search,
  AlertTriangle,
  Scale,
  Sparkles,
  X,
  Package,
  Edit2,
  Trash2,
  RefreshCw,
  CheckCircle2,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { formatDOP } from "@/lib/utils";
import { normalizeToBase } from "@/lib/conversions";
import { ItemCategory } from "@/types";

interface IngredientItem {
  id: string;
  name: string;
  category: ItemCategory;
  referenceSize?: string | null;
  supplierId?: string | null;
  supplierName?: string | null;
  packagePriceCents: number;
  packageQty: number;
  packageUnit: string;
  baseUnit: string;
  costPerBaseUnit: number;
  density?: number | null;
  reviewFlag: boolean;
  isActive: boolean;
  notes?: string | null;
  importedFrom?: string | null;
}

interface SupplierItem {
  id: string;
  name: string;
}

export default function IngredientesPage() {
  const [ingredients, setIngredients] = useState<IngredientItem[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [onlyReview, setOnlyReview] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<IngredientItem | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    category: "INGREDIENT" as ItemCategory,
    referenceSize: "",
    supplierId: "",
    packagePriceDOP: 100,
    packageQty: 1,
    packageUnit: "unidad",
    baseUnit: "unidad",
    density: "",
    notes: "",
    reviewFlag: false,
  });

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [resIng, resSup] = await Promise.all([
        fetch("/api/ingredientes?includeInactive=true"),
        fetch("/api/proveedores"),
      ]);
      if (!resIng.ok || !resSup.ok) {
        throw new Error("No se pudieron cargar los datos de insumos");
      }

      const dataIng = await resIng.json();
      const dataSup = await resSup.json();

      if (dataIng.success) setIngredients(dataIng.data);
      else throw new Error(dataIng.error || "Error cargando ingredientes");

      if (dataSup.success) setSuppliers(dataSup.data);
      else throw new Error(dataSup.error || "Error cargando suplidores");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al conectar con la base de datos");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("revision") === "1") {
        setOnlyReview(true);
      }
    }
    loadData();
  }, []);

  // Cálculo en vivo del costo por unidad base
  const calcLiveCost = () => {
    const priceCents = Math.round((Number(formData.packagePriceDOP) || 0) * 100);
    const qty = Number(formData.packageQty) || 1;
    const densityVal = formData.density ? Number(formData.density) : undefined;

    const baseResult = normalizeToBase(qty, formData.packageUnit, formData.baseUnit, densityVal);

    if (!baseResult.ok) {
      return { costFormatted: "—", error: baseResult.error };
    }

    const costPerBaseDOP = (priceCents / 100) / baseResult.value;
    return {
      costFormatted: `RD$ ${costPerBaseDOP.toFixed(4)} por ${formData.baseUnit}`,
      costRaw: costPerBaseDOP,
      error: null,
    };
  };

  const livePreview = calcLiveCost();

  const handleOpenCreate = () => {
    setEditingItem(null);
    setModalError(null);
    setFeedbackError(null);
    setFormData({
      name: "",
      category: (selectedCategory !== "ALL" ? selectedCategory : "INGREDIENT") as ItemCategory,
      referenceSize: "",
      supplierId: "",
      packagePriceDOP: 100,
      packageQty: 1,
      packageUnit: "unidad",
      baseUnit: "unidad",
      density: "",
      notes: "",
      reviewFlag: false,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: IngredientItem) => {
    setEditingItem(item);
    setModalError(null);
    setFeedbackError(null);
    setFormData({
      name: item.name,
      category: item.category,
      referenceSize: item.referenceSize || "",
      supplierId: item.supplierId || "",
      packagePriceDOP: item.packagePriceCents / 100,
      packageQty: item.packageQty,
      packageUnit: item.packageUnit,
      baseUnit: item.baseUnit,
      density: item.density ? String(item.density) : "",
      notes: item.notes || "",
      reviewFlag: item.reviewFlag,
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || saving) return;
    setModalError(null);
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setSaving(true);

    const payload = {
      name: formData.name,
      category: formData.category,
      referenceSize: formData.referenceSize.trim() || null,
      supplierId: formData.supplierId || null,
      packagePriceCents: Math.round(Number(formData.packagePriceDOP) * 100),
      packageQty: Number(formData.packageQty) || 1,
      packageUnit: formData.packageUnit,
      baseUnit: formData.baseUnit,
      density: formData.density ? Number(formData.density) : null,
      notes: formData.notes,
    };

    try {
      const res = await fetch("/api/ingredientes", {
        method: editingItem ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingItem ? { id: editingItem.id, ...payload, reviewFlag: formData.reviewFlag } : payload
        ),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo guardar el registro");
      }

      setIsModalOpen(false);
      setFeedbackSuccess(
        editingItem
          ? `Insumo "${formData.name}" actualizado correctamente.`
          : `Insumo "${formData.name}" creado correctamente.`
      );
      loadData();
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  const handleMarkReviewed = async (item: IngredientItem) => {
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setReviewingId(item.id);
    try {
      const res = await fetch("/api/ingredientes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, reviewFlag: false }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo marcar como revisado");
      }
      setFeedbackSuccess(`Insumo "${item.name}" marcado como revisado.`);
      await loadData();
    } catch (err: unknown) {
      setFeedbackError(err instanceof Error ? err.message : "Error al marcar como revisado");
    } finally {
      setReviewingId(null);
    }
  };

  const handleToggleActive = async (item: IngredientItem) => {
    setFeedbackError(null);
    try {
      const res = await fetch("/api/ingredientes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, isActive: !item.isActive }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Error al actualizar estado");
      }
      loadData();
    } catch (err: unknown) {
      setFeedbackError(err instanceof Error ? err.message : "Error al actualizar estado");
    }
  };

  const reviewCount = ingredients.filter((i) => i.reviewFlag).length;

  const filtered = ingredients.filter((ing) => {
    const q = search.toLowerCase();
    const matchesSearch =
      ing.name.toLowerCase().includes(q) ||
      (ing.referenceSize && ing.referenceSize.toLowerCase().includes(q)) ||
      (ing.supplierName && ing.supplierName.toLowerCase().includes(q)) ||
      (ing.notes && ing.notes.toLowerCase().includes(q));
    const matchesCategory = selectedCategory === "ALL" || ing.category === selectedCategory;
    const matchesReview = !onlyReview || ing.reviewFlag;
    return matchesSearch && matchesCategory && matchesReview;
  });

  return (
    <div className="min-h-screen bg-[#FAF8F6]">
      <Header />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Cabecera del módulo */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#9C4266] mb-1">
              <UtensilsCrossed className="w-4 h-4" />
              <span>Inventario y Mantenimiento</span>
            </div>
            <h1 className="text-2xl font-serif font-bold text-[#4A3B32]">
              Insumos, Empaques y Decoración
            </h1>
            <p className="text-sm text-[#7D6E65] mt-1">
              Administra precios de compra, cantidades de empaque y cálculo exacto de costo por unidad base.
            </p>
          </div>

          <button
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#9C4266] text-white text-sm font-medium hover:bg-[#833554] shadow-sm transition-all self-start md:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Registro</span>
          </button>
        </div>

        {/* Barra de Filtros y Búsqueda */}
        <div className="bg-white rounded-xl p-4 border border-[#E8E2D9] shadow-sm mb-6 flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#7D6E65]" />
            <input
              type="text"
              placeholder="Buscar por nombre, referencia/tamaño o suplidor..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-[#E8E2D9] bg-[#FAF8F6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#9C4266] transition-colors"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            {[
              { id: "ALL", label: `Todos (${ingredients.length})` },
              {
                id: "INGREDIENT",
                label: `Ingredientes (${ingredients.filter((i) => i.category === "INGREDIENT").length})`,
              },
              {
                id: "PACKAGING",
                label: `Empaques (${ingredients.filter((i) => i.category === "PACKAGING").length})`,
              },
              {
                id: "DECORATION",
                label: `Decoración (${ingredients.filter((i) => i.category === "DECORATION").length})`,
              },
              {
                id: "UTENSIL",
                label: `Utensilios (${ingredients.filter((i) => i.category === "UTENSIL").length})`,
              },
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  selectedCategory === cat.id
                    ? "bg-[#9C4266] text-white"
                    : "bg-[#FAF8F6] text-[#7D6E65] hover:bg-[#F3EFEA]"
                }`}
              >
                {cat.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setOnlyReview((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                onlyReview
                  ? "bg-amber-600 text-white"
                  : "bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>En revisión ({reviewCount})</span>
            </button>
          </div>
        </div>

        {/* Barra de Éxito / Error Operativo Inline */}
        {feedbackSuccess && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <span>{feedbackSuccess}</span>
            <button onClick={() => setFeedbackSuccess(null)} className="text-emerald-700 hover:text-emerald-950 font-bold">
              Cerrar
            </button>
          </div>
        )}
        {feedbackError && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between">
            <span>{feedbackError}</span>
            <button onClick={() => setFeedbackError(null)} className="text-rose-500 hover:text-rose-700 font-bold">
              Cerrar
            </button>
          </div>
        )}

        {/* 4 ESTADOS DE INTERFAZ: LOADING, ERROR, EMPTY, DATA */}
        {loading ? (
          <div className="bg-white rounded-xl p-12 border border-[#E8E2D9] text-center">
            <RefreshCw className="w-8 h-8 text-[#9C4266] animate-spin mx-auto mb-3" />
            <p className="text-sm font-medium text-[#4A3B32]">Cargando inventario persistente...</p>
          </div>
        ) : error ? (
          <div className="bg-[#FFF5F5] rounded-xl p-8 border border-[#FED7D7] text-center">
            <AlertTriangle className="w-8 h-8 text-[#E53E3E] mx-auto mb-2" />
            <p className="text-sm font-semibold text-[#9B2C2C]">{error}</p>
            <button
              onClick={loadData}
              className="mt-4 px-4 py-2 bg-[#E53E3E] text-white text-xs font-semibold rounded-lg hover:bg-[#C53030]"
            >
              Reintentar Conexión
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-xl p-12 border border-[#E8E2D9] text-center">
            <Package className="w-10 h-10 text-[#C4B5A5] mx-auto mb-3" />
            <h3 className="text-base font-semibold text-[#4A3B32]">No se encontraron registros</h3>
            <p className="text-xs text-[#7D6E65] max-w-sm mx-auto mt-1">
              No hay elementos que coincidan con los criterios de búsqueda o categoría seleccionada.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              {(search.trim() || selectedCategory !== "ALL" || onlyReview) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setSelectedCategory("ALL");
                    setOnlyReview(false);
                  }}
                  className="px-3 py-2 border border-[#E8E2D9] text-[#4A3B32] text-xs font-medium rounded-lg hover:bg-[#FAF8F6]"
                >
                  Limpiar filtros
                </button>
              )}
              <button
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#9C4266] text-white text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Crear Nuevo</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-[#E8E2D9] shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FAF8F6] border-b border-[#E8E2D9] text-xs font-semibold text-[#7D6E65] uppercase tracking-wider">
                    <th className="py-3 px-4">Nombre / Insumo</th>
                    <th className="py-3 px-4">Categoría</th>
                    <th className="py-3 px-4">Referencia / Tamaño</th>
                    <th className="py-3 px-4">Suplidor</th>
                    <th className="py-3 px-4">Presentación Compra</th>
                    <th className="py-3 px-4">Costo x Unidad Base</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E2D9] text-sm">
                  {filtered.map((item) => (
                    <tr
                      key={item.id}
                      className={`hover:bg-[#FAF8F6]/80 transition-colors ${
                        !item.isActive ? "opacity-60 bg-gray-50" : ""
                      }`}
                    >
                      <td className="py-3.5 px-4 font-medium text-[#4A3B32]">
                        <div className="flex items-center gap-2">
                          <span>{item.name}</span>
                          {item.reviewFlag && (
                            <span
                              title={item.notes || "Dato importado con alerta"}
                              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#FEFCBF] text-[#744210]"
                            >
                              Revisión
                            </span>
                          )}
                        </div>
                        {item.reviewFlag && (
                          <div className="mt-1 px-2 py-1 rounded bg-amber-50 border border-amber-200 text-[11px] font-normal text-amber-900 max-w-md">
                            {item.notes || "Dato importado con alerta pendiente de validación."}
                          </div>
                        )}
                        {item.importedFrom && (
                          <span className="text-[10px] text-[#A89F91] block mt-0.5">
                            Origen: {item.importedFrom}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[#F3EFEA] text-[#7D6E65]">
                          {item.category === "INGREDIENT"
                            ? "Ingrediente"
                            : item.category === "PACKAGING"
                            ? "Empaque"
                            : item.category === "DECORATION"
                            ? "Decoración"
                            : "Utensilio"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#4A3B32] font-medium tabular-nums">
                        {item.referenceSize ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#FAF8F6] border border-[#E8E2D9]">
                            {item.referenceSize}
                          </span>
                        ) : (
                          <span className="text-[#A89F91]">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[#7D6E65]">
                        {item.supplierName || "—"}
                      </td>
                      <td className="py-3.5 px-4 text-[#4A3B32] tabular-nums">
                        <div className="font-medium">{formatDOP(item.packagePriceCents)}</div>
                        <div className="text-xs text-[#7D6E65]">
                          por {item.packageQty} {item.packageUnit}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[#9C4266] font-semibold tabular-nums">
                        RD$ {(item.costPerBaseUnit).toFixed(4)} / {item.baseUnit}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            item.isActive
                              ? "bg-[#C6F6D5] text-[#22543D]"
                              : "bg-[#FED7D7] text-[#742A2A]"
                          }`}
                        >
                          {item.isActive ? "Activo" : "Inactivo"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {item.reviewFlag && (
                            <button
                              type="button"
                              onClick={() => handleMarkReviewed(item)}
                              disabled={reviewingId === item.id}
                              title="Marcar insumo como revisado"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 transition-colors"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{reviewingId === item.id ? "..." : "Revisado"}</span>
                            </button>
                          )}
                          <button
                            onClick={() => handleOpenEdit(item)}
                            title="Editar insumo"
                            className="p-1.5 text-[#7D6E65] hover:text-[#9C4266] rounded hover:bg-[#F3EFEA] transition-colors"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleToggleActive(item)}
                            title={item.isActive ? "Desactivar" : "Reactivar"}
                            className="p-1.5 text-[#7D6E65] hover:text-[#C53030] rounded hover:bg-[#F3EFEA] transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* MODAL CREAR / EDITAR */}
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-[#E8E2D9] relative max-h-[90vh] overflow-y-auto">
              <button
                onClick={() => setIsModalOpen(false)}
                className="absolute top-4 right-4 p-1.5 rounded-full text-[#7D6E65] hover:bg-[#FAF8F6] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              <h2 className="text-xl font-serif font-bold text-[#4A3B32] mb-1">
                {editingItem ? "Editar Insumo" : "Nuevo Insumo o Empaque"}
              </h2>
              <p className="text-xs text-[#7D6E65] mb-5">
                Ingresa el costo del empaque comercial para calcular automáticamente el costo por unidad base.
              </p>

              <form onSubmit={handleSubmit} className="space-y-4">
                {modalError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                    {modalError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#4A3B32] mb-1">Nombre</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Ej. Cobertura de chocolate blanca"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E2D9] focus:outline-none focus:ring-2 focus:ring-[#9C4266]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#4A3B32] mb-1">
                    Referencia / Tamaño <span className="text-[#A89F91] font-normal">(opcional)</span>
                  </label>
                  <input
                    type="text"
                    value={formData.referenceSize}
                    onChange={(e) => setFormData({ ...formData, referenceSize: e.target.value })}
                    placeholder="Ej. 8*8*4, #9, 2 oz, 12.5 lbs, XL"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E2D9] focus:outline-none focus:ring-2 focus:ring-[#9C4266]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#4A3B32] mb-1">Categoría</label>
                    <select
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value as ItemCategory })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E2D9] focus:outline-none focus:ring-2 focus:ring-[#9C4266] bg-white"
                    >
                      <option value="INGREDIENT">Ingrediente</option>
                      <option value="PACKAGING">Empaque</option>
                      <option value="DECORATION">Decoración</option>
                      <option value="UTENSIL">Utensilio</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4A3B32] mb-1">Suplidor</label>
                    <select
                      value={formData.supplierId}
                      onChange={(e) => setFormData({ ...formData, supplierId: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E2D9] focus:outline-none focus:ring-2 focus:ring-[#9C4266] bg-white"
                    >
                      <option value="">(Sin suplidor asignado)</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#FAF8F6] border border-[#E8E2D9] space-y-3">
                  <div className="text-xs font-semibold text-[#4A3B32] flex items-center gap-1.5">
                    <Scale className="w-3.5 h-3.5 text-[#9C4266]" />
                    <span>Presentación Comercial de Compra</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-[#7D6E65] mb-1">Precio (RD$)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={formData.packagePriceDOP}
                        onChange={(e) => setFormData({ ...formData, packagePriceDOP: parseFloat(e.target.value) || 0 })}
                        className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-[#E8E2D9] bg-white focus:outline-none focus:ring-2 focus:ring-[#9C4266]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#7D6E65] mb-1">Cantidad</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={formData.packageQty}
                        onChange={(e) => setFormData({ ...formData, packageQty: parseFloat(e.target.value) || 1 })}
                        className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-[#E8E2D9] bg-white focus:outline-none focus:ring-2 focus:ring-[#9C4266]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#7D6E65] mb-1">Unidad</label>
                      <select
                        value={formData.packageUnit}
                        onChange={(e) => setFormData({ ...formData, packageUnit: e.target.value })}
                        className="w-full px-2 py-1.5 text-sm rounded-lg border border-[#E8E2D9] bg-white focus:outline-none focus:ring-2 focus:ring-[#9C4266]"
                      >
                        <option value="unidad">unidad</option>
                        <option value="g">gramos (g)</option>
                        <option value="kg">kilos (kg)</option>
                        <option value="lb">libras (lb)</option>
                        <option value="oz">onzas (oz)</option>
                        <option value="ml">mililitros (ml)</option>
                        <option value="l">litros (l)</option>
                        <option value="yarda">yarda</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[11px] text-[#7D6E65] mb-1">Unidad Base para Recetas</label>
                      <select
                        value={formData.baseUnit}
                        onChange={(e) => setFormData({ ...formData, baseUnit: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-[#E8E2D9] bg-white focus:outline-none focus:ring-2 focus:ring-[#9C4266]"
                      >
                        <option value="unidad">unidad</option>
                        <option value="g">gramo (g)</option>
                        <option value="ml">mililitro (ml)</option>
                        <option value="yarda">yarda</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#7D6E65] mb-1">
                        Densidad (g/ml) <span className="text-[#A89F91]">opcional</span>
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Ej. 1.07"
                        value={formData.density}
                        onChange={(e) => setFormData({ ...formData, density: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-[#E8E2D9] bg-white focus:outline-none focus:ring-2 focus:ring-[#9C4266]"
                      />
                    </div>
                  </div>
                </div>

                {/* Previsualización en vivo */}
                <div className="p-3 rounded-lg bg-[#FAF5F7] border border-[#F3D5E2] flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] text-[#7D6E65] block font-medium">Costo unitario calculado:</span>
                    <span className="text-sm font-bold text-[#9C4266]">{livePreview.costFormatted}</span>
                    {livePreview.error && (
                      <span className="text-[11px] text-amber-800 block mt-0.5">{livePreview.error}</span>
                    )}
                  </div>
                  <Sparkles className="w-5 h-5 text-[#9C4266] shrink-0" />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#4A3B32] mb-1">Notas u observaciones</label>
                  <textarea
                    rows={2}
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="Detalles sobre presentación o conservación..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E2D9] focus:outline-none focus:ring-2 focus:ring-[#9C4266]"
                  />
                </div>

                {editingItem && (
                  <label
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                      !formData.reviewFlag
                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                        : "bg-amber-50 border-amber-200 text-amber-900"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={!formData.reviewFlag}
                      onChange={(e) => setFormData({ ...formData, reviewFlag: !e.target.checked })}
                      className="mt-0.5 rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="text-xs">
                      <span className="font-semibold block">
                        {!formData.reviewFlag ? "Dato confirmado como revisado" : "Marcar como revisado al guardar"}
                      </span>
                      <span className="opacity-80">
                        {!formData.reviewFlag
                          ? "Al guardar se limpiará la alerta de revisión de este insumo."
                          : "Aún tiene la alerta de revisión pendiente."}
                      </span>
                    </div>
                  </label>
                )}

                <div className="flex items-center justify-end gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    disabled={saving}
                    className="px-4 py-2 text-sm font-medium text-[#7D6E65] hover:bg-[#FAF8F6] rounded-lg transition-colors disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-sm font-medium bg-[#9C4266] text-white rounded-lg hover:bg-[#833554] shadow-sm transition-all disabled:opacity-50"
                  >
                    {saving ? "Guardando..." : editingItem ? "Actualizar" : "Guardar Insumo"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
