"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Plus,
  Receipt,
  Search,
  BarChart3,
  AlertCircle,
  CheckCircle2,
  Wrench,
  ShoppingBasket,
  Zap,
  X,
  FolderPlus,
  FileUp,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { formatDOP } from "@/lib/utils";
import type { ExpenseType } from "@/lib/services/accounting";
import {
  CatalogIngredientItem,
  ExpenseCategoryItem,
  ExpenseFormState,
  ExpenseRecord,
  ExpenseSummary,
  SupplierItem,
  createEmptyExpenseForm,
  toISODateRD,
} from "@/components/gastos/types";
import { ExpensesTable } from "@/components/gastos/ExpensesTable";
import { ExpenseFormModal } from "@/components/gastos/ExpenseFormModal";
import { CategoryFormModal } from "@/components/gastos/CategoryFormModal";
import { InvoiceUploadModal } from "@/components/gastos/InvoiceUploadModal";

const FILTER_TABS: Array<{ value: "ALL" | ExpenseType; label: string }> = [
  { value: "ALL", label: "Todos" },
  { value: "INGREDIENT", label: "Ingredientes" },
  { value: "UTENSIL", label: "Utensilios" },
  { value: "PACKAGING", label: "Empaques" },
  { value: "OPERATIONAL", label: "Operativos" },
];

export default function GastosPage() {
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [categories, setCategories] = useState<ExpenseCategoryItem[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierItem[]>([]);
  const [catalogItems, setCatalogItems] = useState<CatalogIngredientItem[]>([]);
  const [catalogWarning, setCatalogWarning] = useState<string | null>(null);
  const [summary, setSummary] = useState<ExpenseSummary>({
    totalCents: 0,
    ingredientCents: 0,
    utensilCents: 0,
    packagingCents: 0,
    operationalCents: 0,
    count: 0,
  });

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const [typeFilter, setTypeFilter] = useState<"ALL" | ExpenseType>("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [form, setForm] = useState<ExpenseFormState>(createEmptyExpenseForm([]));
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [viewingReceipt, setViewingReceipt] = useState<{ url: string; title: string } | null>(null);

  useEffect(() => {
    if (!viewingReceipt) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setViewingReceipt(null);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [viewingReceipt]);

  const fetchExpenses = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== "ALL") params.set("type", typeFilter);
      if (categoryFilter !== "ALL") params.set("categoryId", categoryFilter);
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (dateFrom) params.set("from", dateFrom);
      if (dateTo) params.set("to", dateTo);

      const res = await fetch(`/api/gastos?${params.toString()}`);
      const json = (await res.json()) as {
        success: boolean;
        error?: string;
        data?: { expenses: ExpenseRecord[]; categories: ExpenseCategoryItem[]; summary: ExpenseSummary };
      };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "No se pudieron cargar los gastos y compras");
      }

      setExpenses(json.data.expenses);
      setCategories(json.data.categories);
      setSummary(json.data.summary);
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : "Error de conexión al cargar gastos");
    } finally {
      setLoading(false);
    }
  }, [typeFilter, categoryFilter, searchQuery, dateFrom, dateTo]);

  useEffect(() => {
    void fetchExpenses();
  }, [fetchExpenses]);

  useEffect(() => {
    async function loadCatalogs() {
      const warnings: string[] = [];
      const [supResult, ingResult] = await Promise.allSettled([
        fetch("/api/proveedores").then(async (res) => {
          if (!res.ok) throw new Error(`Proveedores HTTP ${res.status}`);
          return (await res.json()) as { success: boolean; data?: SupplierItem[] };
        }),
        fetch("/api/ingredientes").then(async (res) => {
          if (!res.ok) throw new Error(`Ingredientes HTTP ${res.status}`);
          return (await res.json()) as { success: boolean; data?: CatalogIngredientItem[] };
        }),
      ]);

      if (supResult.status === "fulfilled" && supResult.value.success && supResult.value.data) {
        setSuppliers(supResult.value.data);
      } else {
        console.warn("No se pudo cargar la lista de suplidores en /gastos", supResult);
        warnings.push("suplidores");
      }

      if (ingResult.status === "fulfilled" && ingResult.value.success && ingResult.value.data) {
        setCatalogItems(ingResult.value.data);
      } else {
        console.warn("No se pudo cargar el catálogo de ingredientes en /gastos", ingResult);
        warnings.push("artículos del catálogo");
      }

      setCatalogWarning(
        warnings.length > 0
          ? `No se pudieron cargar: ${warnings.join(" y ")}. Aún puedes registrar el gasto de forma libre.`
          : null
      );
    }
    void loadCatalogs();
  }, []);

  function openCreateModal(initialType: ExpenseType = "INGREDIENT") {
    setForm(createEmptyExpenseForm(categories, initialType));
    setFormError(null);
    setShowExpenseModal(true);
  }

  function openEditModal(record: ExpenseRecord) {
    setForm({
      id: record.id,
      expenseType: record.expenseType,
      expenseDate: toISODateRD(record.expenseDate),
      categoryId: record.categoryId,
      supplierId: record.supplierId ?? "",
      ingredientId: record.ingredientId ?? "",
      concept: record.concept,
      quantity: record.quantity !== null ? String(record.quantity) : "",
      unit: record.unit ?? "",
      unitPriceDOP: record.unitPriceCents !== null ? (record.unitPriceCents / 100).toFixed(2) : "",
      amountDOP: (record.amountCents / 100).toFixed(2),
      paymentMethod: record.paymentMethod,
      notes: record.notes ?? "",
      invoiceRef: record.invoiceRef ?? "",
      updateCatalogPrice: false,
    });
    setFormError(null);
    setShowExpenseModal(true);
  }

  async function handleSaveExpense(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const amountFloat = parseFloat(form.amountDOP);
    if (!form.categoryId) return setFormError("Selecciona una categoría.");
    if (form.concept.trim().length < 2) return setFormError("Describe el concepto o producto comprado.");
    if (!Number.isFinite(amountFloat) || amountFloat <= 0) {
      return setFormError("El monto total debe ser mayor a RD$ 0.00.");
    }

    const qtyFloat = form.quantity.trim() ? parseFloat(form.quantity) : null;
    if (qtyFloat !== null && (!Number.isFinite(qtyFloat) || qtyFloat <= 0)) {
      return setFormError("La cantidad debe ser un número mayor a 0.");
    }
    const unitPriceFloat = form.unitPriceDOP.trim() ? parseFloat(form.unitPriceDOP) : null;
    if (unitPriceFloat !== null && (!Number.isFinite(unitPriceFloat) || unitPriceFloat <= 0)) {
      return setFormError("El precio unitario debe ser mayor a RD$ 0.00.");
    }

    setSaving(true);
    try {
      const payload = {
        ...(form.id ? { id: form.id } : {}),
        expenseType: form.expenseType,
        expenseDate: form.expenseDate,
        categoryId: form.categoryId,
        supplierId: form.supplierId || null,
        ingredientId: form.ingredientId || null,
        concept: form.concept.trim(),
        quantity: qtyFloat,
        unit: form.unit.trim() || null,
        unitPriceCents: unitPriceFloat !== null ? Math.round(unitPriceFloat * 100) : null,
        amountCents: Math.round(amountFloat * 100),
        paymentMethod: form.paymentMethod,
        notes: form.notes.trim() || null,
        invoiceRef: form.invoiceRef.trim() || null,
        ...(form.id ? {} : { updateCatalogPrice: Boolean(form.ingredientId && form.updateCatalogPrice) }),
      };

      const res = await fetch("/api/gastos", {
        method: form.id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { success: boolean; error?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo guardar el registro");
      }

      setShowExpenseModal(false);
      setFeedback({
        kind: "success",
        text: form.id
          ? "Registro actualizado correctamente."
          : form.ingredientId && form.updateCatalogPrice
          ? "Compra registrada y precio de catálogo actualizado."
          : "Compra / gasto registrado correctamente.",
      });
      await fetchExpenses();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Error al guardar el registro");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteExpense(id: string) {
    setDeletingId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/gastos?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const json = (await res.json()) as { success: boolean; error?: string };
      if (!res.ok || !json.success) throw new Error(json.error || "No se pudo eliminar el registro");
      setConfirmDeleteId(null);
      setFeedback({ kind: "success", text: "Registro eliminado." });
      await fetchExpenses();
    } catch (err: unknown) {
      setFeedback({ kind: "error", text: err instanceof Error ? err.message : "Error al eliminar el registro" });
    } finally {
      setDeletingId(null);
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    setCategoryError(null);
    if (newCategoryName.trim().length < 2) {
      return setCategoryError("Escribe un nombre de al menos 2 caracteres.");
    }

    setSavingCategory(true);
    try {
      const res = await fetch("/api/gastos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CREATE_CATEGORY", categoryName: newCategoryName.trim() }),
      });
      const json = (await res.json()) as { success: boolean; error?: string; data?: ExpenseCategoryItem };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "No se pudo crear la categoría");
      }
      setNewCategoryName("");
      setShowCategoryModal(false);
      setFeedback({ kind: "success", text: `Categoría "${json.data.name}" creada.` });
      await fetchExpenses();
    } catch (err: unknown) {
      setCategoryError(err instanceof Error ? err.message : "Error al crear la categoría");
    } finally {
      setSavingCategory(false);
    }
  }

  function clearFilters() {
    setTypeFilter("ALL");
    setCategoryFilter("ALL");
    setSearchQuery("");
    setDateFrom("");
    setDateTo("");
  }

  const hasActiveFilters =
    typeFilter !== "ALL" || categoryFilter !== "ALL" || Boolean(searchQuery.trim()) || Boolean(dateFrom) || Boolean(dateTo);

  return (
    <div className="min-h-screen bg-cream-100 pb-16">
      <Header
        title="Gastos y Compras"
        subtitle="Registra tus compras de ingredientes, utensilios, empaques y gastos operativos"
      />

      <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-6">
        {feedback && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-medium ${
              feedback.kind === "success"
                ? "bg-sage-50 border-sage-200 text-sage-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            <span className="flex items-center gap-2">
              {feedback.kind === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              {feedback.text}
            </span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1 rounded hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              aria-label="Cerrar notificación"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
          <div className="p-5 rounded-xl bg-white border border-cream-300 shadow-card">
            <div className="flex items-center justify-between text-xs font-medium text-ink-muted mb-2">
              <span>Total Desembolsado</span>
              <Receipt className="w-4 h-4 text-plum-500" />
            </div>
            <p className="text-2xl font-bold font-serif text-ink">{formatDOP(summary.totalCents)}</p>
            <p className="mt-1.5 text-xs text-ink-muted">{summary.count} registros mostrados</p>
          </div>

          <div className="p-5 rounded-xl bg-white border border-cream-300 shadow-card">
            <div className="flex items-center justify-between text-xs font-medium text-ink-muted mb-2">
              <span>Ingredientes y Empaques</span>
              <ShoppingBasket className="w-4 h-4 text-sage-600" />
            </div>
            <p className="text-2xl font-bold font-serif text-sage-700">
              {formatDOP(summary.ingredientCents + summary.packagingCents)}
            </p>
            <p className="mt-1.5 text-xs text-ink-muted">
              Ingred.: {formatDOP(summary.ingredientCents)} · Emp.: {formatDOP(summary.packagingCents)}
            </p>
          </div>

          <div className="p-5 rounded-xl bg-white border border-cream-300 shadow-card">
            <div className="flex items-center justify-between text-xs font-medium text-ink-muted mb-2">
              <span>Utensilios y Equipos</span>
              <Wrench className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-bold font-serif text-amber-700">{formatDOP(summary.utensilCents)}</p>
            <p className="mt-1.5 text-xs text-ink-muted">Inversión en moldes y herramientas</p>
          </div>

          <div className="p-5 rounded-xl bg-white border border-cream-300 shadow-card">
            <div className="flex items-center justify-between text-xs font-medium text-ink-muted mb-2">
              <span>Gastos Operativos</span>
              <Zap className="w-4 h-4 text-plum-500" />
            </div>
            <p className="text-2xl font-bold font-serif text-ink">{formatDOP(summary.operationalCents)}</p>
            <p className="mt-1.5 text-xs text-ink-muted">Gas, luz, delivery y otros fijos</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openCreateModal("INGREDIENT")}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-plum-600 text-white text-sm font-semibold hover:bg-plum-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 focus-visible:ring-offset-2"
            >
              <Plus className="w-4 h-4" />
              <span>Registrar Compra / Gasto</span>
            </button>
            <button
              type="button"
              onClick={() => setShowInvoiceModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sage-600 text-white text-sm font-semibold hover:bg-sage-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 focus-visible:ring-offset-2"
            >
              <FileUp className="w-4 h-4" />
              <span>Cargar Factura</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setNewCategoryName("");
                setCategoryError(null);
                setShowCategoryModal(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-white border border-cream-300 text-ink text-sm font-medium hover:bg-cream-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
            >
              <FolderPlus className="w-4 h-4 text-plum-500" />
              <span>Nueva Categoría</span>
            </button>
          </div>

          <Link
            href="/contabilidad"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-plum-300 text-plum-700 text-sm font-semibold hover:bg-plum-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
          >
            <BarChart3 className="w-4 h-4" />
            <span>Ver Contabilidad y Ganancias</span>
          </Link>
        </div>

        <div className="bg-white rounded-xl border border-cream-300 shadow-card p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-1.5 border-b border-cream-200 pb-3">
            {FILTER_TABS.map((tab) => {
              const active = typeFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setTypeFilter(tab.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 ${
                    active
                      ? "bg-plum-600 text-white"
                      : "bg-cream-100 text-ink-light hover:bg-cream-200 hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar concepto, suplidor o ingrediente..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-cream-300 text-sm bg-cream-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filtrar por categoría"
              className="px-3 py-2 rounded-lg border border-cream-300 text-sm bg-cream-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
            >
              <option value="ALL">Todas las categorías</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Fecha desde"
              className="px-3 py-2 rounded-lg border border-cream-300 text-sm bg-cream-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
            />

            <div className="flex gap-2">
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Fecha hasta"
                className="w-full px-3 py-2 rounded-lg border border-cream-300 text-sm bg-cream-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              />
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="px-2.5 py-2 rounded-lg border border-cream-300 text-xs font-medium text-ink-muted hover:text-ink hover:bg-cream-200 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                  title="Limpiar filtros"
                >
                  Limpiar
                </button>
              )}
            </div>
          </div>
        </div>

        <ExpensesTable
          expenses={expenses}
          loading={loading}
          loadError={loadError}
          hasActiveFilters={hasActiveFilters}
          confirmDeleteId={confirmDeleteId}
          deletingId={deletingId}
          onRetry={() => void fetchExpenses()}
          onClearFilters={clearFilters}
          onOpenCreate={() => openCreateModal("INGREDIENT")}
          onOpenEdit={openEditModal}
          onRequestDelete={(id) => setConfirmDeleteId(id)}
          onConfirmDelete={(id) => void handleDeleteExpense(id)}
          onCancelDelete={() => setConfirmDeleteId(null)}
          onViewReceipt={(url, title) => setViewingReceipt({ url, title })}
        />

        <div className="p-4 rounded-xl bg-cream-50 border border-cream-300 text-xs text-ink-light leading-relaxed">
          <strong className="text-ink">Cómo se refleja en tu contabilidad:</strong> Las compras de{" "}
          <strong>ingredientes y empaques</strong> se registran para controlar cuánto dinero sale
          realmente de tu bolsillo (Flujo de Caja), pero al calcular la ganancia contable de tus
          ventas <strong>no se restan dos veces</strong> junto al costo de las recetas ya vendidas.
          Los <strong>utensilios, equipos y gastos operativos</strong> sí se descuentan directamente
          en ambos reportes.
        </div>
      </div>

      {showExpenseModal && (
        <ExpenseFormModal
          form={form}
          categories={categories}
          suppliers={suppliers}
          catalogItems={catalogItems}
          catalogWarning={catalogWarning}
          formError={formError}
          saving={saving}
          onChange={setForm}
          onClose={() => setShowExpenseModal(false)}
          onSubmit={handleSaveExpense}
        />
      )}

      {showCategoryModal && (
        <CategoryFormModal
          name={newCategoryName}
          error={categoryError}
          saving={savingCategory}
          onNameChange={setNewCategoryName}
          onClose={() => setShowCategoryModal(false)}
          onSubmit={handleCreateCategory}
        />
      )}

      {showInvoiceModal && (
        <InvoiceUploadModal
          categories={categories}
          suppliers={suppliers}
          catalogItems={catalogItems}
          onClose={() => setShowInvoiceModal(false)}
          onSaved={async (count) => {
            setShowInvoiceModal(false);
            setFeedback({
              kind: "success",
              text: `${count} ${count === 1 ? "gasto registrado" : "gastos registrados"} desde la factura cargada.`,
            });
            await fetchExpenses();
          }}
        />
      )}

      {viewingReceipt && (
        <div
          className="fixed inset-0 z-50 bg-ink/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={viewingReceipt.title}
          onClick={() => setViewingReceipt(null)}
        >
          <div
            className="bg-white rounded-2xl border border-cream-300 max-w-3xl w-full max-h-[90vh] overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-cream-200">
              <h3 className="font-serif font-bold text-base text-ink truncate">
                {viewingReceipt.title}
              </h3>
              <button
                type="button"
                onClick={() => setViewingReceipt(null)}
                aria-label="Cerrar imagen de factura"
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-cream-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-cream-50 overflow-auto flex items-center justify-center">
              <img
                src={viewingReceipt.url}
                alt={viewingReceipt.title}
                className="max-h-[75vh] w-auto object-contain rounded-lg border border-cream-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
