"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Building2,
  Plus,
  Search,
  AlertTriangle,
  Edit2,
  Power,
  RefreshCw,
  Phone,
  Package,
  X,
  ArrowRight,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { formatDOP } from "@/lib/utils";

interface SupplierIngredientSummary {
  id: string;
  name: string;
  referenceSize?: string | null;
  packagePriceCents: number;
  packageQty: number;
  packageUnit: string;
}

interface SupplierItem {
  id: string;
  name: string;
  phone?: string | null;
  notes?: string | null;
  isActive: boolean;
  _count?: {
    ingredients: number;
  };
  ingredients?: SupplierIngredientSummary[];
}

export default function SuplidoresPage() {
  const [suppliers, setSuppliers] = useState<SupplierItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    notes: "",
  });

  const [viewingSupplier, setViewingSupplier] = useState<SupplierItem | null>(null);

  const loadSuppliers = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        "/api/proveedores?includeInactive=true&includeIngredients=true"
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Error cargando suplidores");
      }
      setSuppliers(json.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al conectar con la base de datos");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSuppliers();
  }, []);

  const activeCount = useMemo(
    () => suppliers.filter((s) => s.isActive).length,
    [suppliers]
  );
  const inactiveCount = suppliers.length - activeCount;
  const linkedIngredientsTotal = useMemo(
    () => suppliers.reduce((sum, s) => sum + (s._count?.ingredients ?? 0), 0),
    [suppliers]
  );

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "ACTIVE" && s.isActive) ||
        (statusFilter === "INACTIVE" && !s.isActive);
      if (!matchesStatus) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.phone && s.phone.toLowerCase().includes(q)) ||
        (s.notes && s.notes.toLowerCase().includes(q))
      );
    });
  }, [suppliers, search, statusFilter]);

  const handleOpenCreate = () => {
    setEditingSupplier(null);
    setModalError(null);
    setFormData({ name: "", phone: "", notes: "" });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (supplier: SupplierItem) => {
    setEditingSupplier(supplier);
    setModalError(null);
    setFormData({
      name: supplier.name,
      phone: supplier.phone || "",
      notes: supplier.notes || "",
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setFeedbackSuccess(null);
    setFeedbackError(null);
    setSaving(true);

    try {
      const payload = {
        name: formData.name.trim(),
        phone: formData.phone.trim() || null,
        notes: formData.notes.trim() || null,
      };

      const res = await fetch("/api/proveedores", {
        method: editingSupplier ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingSupplier ? { id: editingSupplier.id, ...payload } : payload
        ),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo guardar el suplidor");
      }

      setIsModalOpen(false);
      setFeedbackSuccess(
        editingSupplier
          ? `Suplidor "${payload.name}" actualizado correctamente.`
          : `Suplidor "${payload.name}" registrado correctamente.`
      );
      await loadSuppliers();
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : "Error al guardar suplidor");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (supplier: SupplierItem) => {
    setFeedbackSuccess(null);
    setFeedbackError(null);
    try {
      const res = supplier.isActive
        ? await fetch(`/api/proveedores?id=${encodeURIComponent(supplier.id)}`, {
            method: "DELETE",
          })
        : await fetch("/api/proveedores", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: supplier.id, isActive: true }),
          });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Error al cambiar el estado del suplidor");
      }

      setFeedbackSuccess(
        supplier.isActive
          ? `Suplidor "${supplier.name}" desactivado (histórico de insumos preservado).`
          : `Suplidor "${supplier.name}" reactivado.`
      );
      await loadSuppliers();
    } catch (err: unknown) {
      setFeedbackError(
        err instanceof Error ? err.message : "Error al actualizar estado del suplidor"
      );
    }
  };

  const hasActiveFilters = search.trim().length > 0 || statusFilter !== "ALL";

  return (
    <div className="min-h-screen bg-cream-100 pb-16">
      <Header
        title="Mantenimiento de Suplidores"
        subtitle="Directorio de proveedores de ingredientes, empaques, decoración y utensilios"
      />

      <div className="p-8 max-w-7xl mx-auto space-y-6">
        {/* Resumen Superior */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
          <div className="p-5 bg-white rounded-2xl border border-cream-300 shadow-card">
            <span className="text-xs font-semibold text-ink-muted block">Total Suplidores</span>
            <span className="text-2xl font-bold font-serif text-ink mt-1 block">
              {suppliers.length}
            </span>
          </div>
          <div className="p-5 bg-white rounded-2xl border border-cream-300 shadow-card">
            <span className="text-xs font-semibold text-ink-muted block">Activos</span>
            <span className="text-2xl font-bold font-serif text-sage-600 mt-1 block">
              {activeCount}
            </span>
          </div>
          <div className="p-5 bg-white rounded-2xl border border-cream-300 shadow-card">
            <span className="text-xs font-semibold text-ink-muted block">Inactivos</span>
            <span className="text-2xl font-bold font-serif text-ink-light mt-1 block">
              {inactiveCount}
            </span>
          </div>
          <div className="p-5 bg-white rounded-2xl border border-cream-300 shadow-card">
            <span className="text-xs font-semibold text-ink-muted block">Insumos Vinculados</span>
            <span className="text-2xl font-bold font-serif text-plum-600 mt-1 block">
              {linkedIngredientsTotal}
            </span>
          </div>
        </div>

        {/* Barra de Búsqueda y Controles */}
        <div className="bg-white rounded-2xl p-4 border border-cream-300 shadow-card flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-ink-light absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar por nombre, teléfono o especialidad..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-cream-100 border border-cream-300 rounded-xl text-sm focus:outline-none focus:border-plum-500"
              />
            </div>

            <div className="flex items-center gap-1 bg-cream-200 p-1 rounded-xl text-xs font-semibold tabular-nums self-start">
              {[
                { id: "ALL" as const, label: `Todos (${suppliers.length})` },
                { id: "ACTIVE" as const, label: `Activos (${activeCount})` },
                { id: "INACTIVE" as const, label: `Inactivos (${inactiveCount})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg transition-colors ${
                    statusFilter === tab.id
                      ? "bg-white text-plum-600"
                      : "text-ink-light hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={loadSuppliers}
              className="p-2 text-ink-light hover:text-plum-600 hover:bg-cream-200 rounded-xl transition-colors"
              title="Recargar suplidores"
            >
              <RefreshCw className="w-5 h-5" />
            </button>
            <button
              onClick={handleOpenCreate}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-plum-600 hover:bg-plum-700 text-white text-sm font-semibold rounded-xl shadow-md transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo Suplidor</span>
            </button>
          </div>
        </div>

        {/* Banners Inline */}
        {feedbackSuccess && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <span>{feedbackSuccess}</span>
            <button
              onClick={() => setFeedbackSuccess(null)}
              className="font-bold hover:text-emerald-950"
            >
              Cerrar
            </button>
          </div>
        )}

        {feedbackError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between">
            <span>{feedbackError}</span>
            <button
              onClick={() => setFeedbackError(null)}
              className="font-bold hover:text-rose-900"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* 4 Estados Obligatorios */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-12 bg-cream-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="p-8 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-3">
            <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
            <h3 className="text-base font-bold text-rose-800">Error al cargar los suplidores</h3>
            <p className="text-xs text-rose-600">{error}</p>
            <button
              onClick={loadSuppliers}
              className="inline-flex items-center gap-2 px-4 py-2 bg-rose-600 text-white text-xs font-semibold rounded-xl hover:bg-rose-700"
            >
              <RefreshCw className="w-4 h-4" />
              Reintentar
            </button>
          </div>
        ) : filteredSuppliers.length === 0 ? (
          <div className="p-12 bg-white border border-cream-300 rounded-2xl text-center space-y-3">
            <Building2 className="w-12 h-12 text-cream-300 mx-auto" />
            <h3 className="text-base font-bold text-ink">No se encontraron suplidores</h3>
            <p className="text-xs text-ink-light max-w-md mx-auto">
              {hasActiveFilters
                ? "Ningún suplidor coincide con la búsqueda o el filtro actual."
                : "Registra tu primer suplidor para asociarlo con tus compras de insumos y empaques."}
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              {hasActiveFilters && (
                <button
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("ALL");
                  }}
                  className="px-4 py-2 border border-cream-300 rounded-xl text-xs font-semibold text-ink hover:bg-cream-100"
                >
                  Limpiar filtros
                </button>
              )}
              <button
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-plum-600 hover:bg-plum-700 text-white text-xs font-semibold rounded-xl"
              >
                <Plus className="w-3.5 h-3.5" />
                Registrar Suplidor
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-cream-300 shadow-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse tabular-nums">
                <thead>
                  <tr className="bg-cream-50 border-b border-cream-200 text-xs font-semibold text-ink-muted uppercase tracking-wider">
                    <th className="py-3.5 px-4">Suplidor</th>
                    <th className="py-3.5 px-4">Teléfono</th>
                    <th className="py-3.5 px-4">Especialidad / Notas</th>
                    <th className="py-3.5 px-4">Insumos</th>
                    <th className="py-3.5 px-4">Estado</th>
                    <th className="py-3.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-200 text-sm">
                  {filteredSuppliers.map((supplier) => {
                    const count = supplier._count?.ingredients ?? 0;
                    return (
                      <tr
                        key={supplier.id}
                        className={`hover:bg-cream-50/70 transition-colors ${
                          !supplier.isActive ? "opacity-60 bg-cream-50" : ""
                        }`}
                      >
                        <td className="py-3.5 px-4 font-semibold text-ink">
                          <div className="flex items-center gap-2">
                            <Building2 className="w-4 h-4 text-plum-500 shrink-0" />
                            <span>{supplier.name}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-ink-light">
                          {supplier.phone ? (
                            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                              <Phone className="w-3.5 h-3.5 text-plum-500" />
                              {supplier.phone}
                            </span>
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-ink-light max-w-md">
                          {supplier.notes || <span className="text-ink-muted">Sin notas registradas</span>}
                        </td>
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => setViewingSupplier(supplier)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-cream-100 hover:bg-plum-50 text-plum-600 border border-cream-300 transition-colors"
                            title="Ver insumos asociados"
                          >
                            <Package className="w-3.5 h-3.5" />
                            <span>{count} insumos</span>
                          </button>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                              supplier.isActive
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {supplier.isActive ? "Activo" : "Inactivo"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(supplier)}
                              title="Editar suplidor"
                              className="p-1.5 text-ink-light hover:text-plum-600 hover:bg-cream-200 rounded-lg transition-colors"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(supplier)}
                              title={supplier.isActive ? "Desactivar suplidor" : "Reactivar suplidor"}
                              className={`p-1.5 rounded-lg transition-colors ${
                                supplier.isActive
                                  ? "text-ink-light hover:text-rose-600 hover:bg-rose-50"
                                  : "text-emerald-700 hover:bg-emerald-50"
                              }`}
                            >
                              <Power className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Modal Crear / Editar Suplidor */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-cream-300 space-y-5">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <div>
                <h2 className="text-lg font-serif font-bold text-ink">
                  {editingSupplier ? "Editar Suplidor" : "Nuevo Suplidor"}
                </h2>
                <p className="text-xs text-ink-light">
                  Mantén actualizados los contactos y especialidades de compra.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-ink-light hover:text-ink hover:bg-cream-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {modalError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-ink block">Nombre del Suplidor *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Ej. Repostería del Caribe"
                  className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-sm focus:outline-none focus:border-plum-500"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-ink block">Teléfono</label>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="Ej. 809-555-0101"
                  className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-sm tabular-nums focus:outline-none focus:border-plum-500"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-ink block">Notas / Dirección / Especialidad</label>
                <textarea
                  rows={3}
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Ej. Cajas, bases doradas, coberturas y horarios de entrega..."
                  className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-sm focus:outline-none focus:border-plum-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-cream-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={saving}
                  className="px-4 py-2 border border-cream-300 rounded-xl text-ink font-semibold hover:bg-cream-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-plum-600 hover:bg-plum-700 text-white font-semibold rounded-xl shadow-md disabled:bg-cream-300"
                >
                  {saving
                    ? "Guardando..."
                    : editingSupplier
                    ? "Actualizar Suplidor"
                    : "Guardar Suplidor"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Insumos Asociados */}
      {viewingSupplier && (
        <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[85vh] flex flex-col p-6 shadow-2xl border border-cream-300 space-y-4">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <div>
                <h2 className="text-lg font-serif font-bold text-ink">
                  Insumos de {viewingSupplier.name}
                </h2>
                <p className="text-xs text-ink-light tabular-nums">
                  {viewingSupplier.ingredients?.length ?? 0} productos activos asociados en catálogo
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingSupplier(null)}
                className="p-1.5 rounded-lg text-ink-light hover:text-ink hover:bg-cream-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 pr-1">
              {!viewingSupplier.ingredients || viewingSupplier.ingredients.length === 0 ? (
                <div className="p-8 text-center text-xs text-ink-muted bg-cream-50 rounded-2xl border border-cream-200">
                  Este suplidor no tiene ingredientes o empaques activos asignados actualmente.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-cream-200 text-ink-muted uppercase">
                      <th className="py-2 pr-3">Insumo</th>
                      <th className="py-2 px-3">Ref. / Tamaño</th>
                      <th className="py-2 px-3">Empaque</th>
                      <th className="py-2 pl-3 text-right">Precio Compra</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200/70">
                    {viewingSupplier.ingredients.map((ing) => (
                      <tr key={ing.id}>
                        <td className="py-2 pr-3 font-semibold text-ink">{ing.name}</td>
                        <td className="py-2 px-3 text-ink-light">
                          {ing.referenceSize || "—"}
                        </td>
                        <td className="py-2 px-3 text-ink-light">
                          {ing.packageQty} {ing.packageUnit}
                        </td>
                        <td className="py-2 pl-3 text-right font-bold text-plum-600">
                          {formatDOP(ing.packagePriceCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-cream-200 text-xs">
              <Link
                href="/ingredientes"
                className="inline-flex items-center gap-1.5 font-semibold text-plum-600 hover:text-plum-700"
              >
                <span>Ir a Ingredientes & Insumos</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setViewingSupplier(null)}
                className="px-4 py-2 border border-cream-300 rounded-xl text-ink font-semibold hover:bg-cream-100"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
