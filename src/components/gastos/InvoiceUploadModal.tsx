"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Plus,
  Upload,
  X,
} from "lucide-react";
import { formatDOP, getTodayISORD } from "@/lib/utils";
import type { ExpenseType } from "@/lib/services/accounting";
import {
  CatalogIngredientItem,
  ExpenseCategoryItem,
  SupplierItem,
  getSuggestedCategoryId,
} from "./types";
import { DraftInvoiceLine, InvoiceLineRow } from "./InvoiceLineRow";

interface AnalyzedReceiptResponse {
  receiptImageUrl: string;
  engine: "local-ocr" | "gemini-vision";
  rawText: string;
  supplierId: string | null;
  supplierName: string;
  invoiceDate: string;
  invoiceRef: string | null;
  paymentMethod: "EFECTIVO" | "TRANSFERENCIA" | "TARJETA";
  detectedTotalCents: number | null;
  items: Array<{
    concept: string;
    expenseType: ExpenseType;
    ingredientId: string | null;
    quantity: number;
    unit: string;
    unitPriceCents: number;
    amountCents: number;
  }>;
  warnings: string[];
}

interface InvoiceUploadModalProps {
  categories: ExpenseCategoryItem[];
  suppliers: SupplierItem[];
  catalogItems: CatalogIngredientItem[];
  onClose: () => void;
  onSaved: (count: number) => Promise<void>;
}

function makeKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function InvoiceUploadModal({
  categories,
  suppliers,
  catalogItems,
  onClose,
  onSaved,
}: InvoiceUploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [showRawText, setShowRawText] = useState(false);

  const [receiptImageUrl, setReceiptImageUrl] = useState<string | null>(null);
  const [rawText, setRawText] = useState("");
  const [engineUsed, setEngineUsed] = useState<string | null>(null);
  const [supplierId, setSupplierId] = useState("");
  const [detectedSupplierName, setDetectedSupplierName] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(getTodayISORD());
  const [invoiceRef, setInvoiceRef] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"EFECTIVO" | "TRANSFERENCIA" | "TARJETA">("EFECTIVO");
  const [detectedTotalCents, setDetectedTotalCents] = useState<number | null>(null);
  const [lines, setLines] = useState<DraftInvoiceLine[]>([]);

  const isBusy = analyzing || saving;

  const updateLine = useCallback((key: string, patch: Partial<DraftInvoiceLine>) => {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }, []);

  const processFile = useCallback(
    async (file: File) => {
      setError(null);
      setWarnings([]);
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
        setError("Selecciona una imagen válida en formato PNG, JPG o WEBP.");
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setError("La imagen supera el tamaño máximo permitido (5 MB).");
        return;
      }

      setAnalyzing(true);
      try {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/gastos/analizar-factura", { method: "POST", body: formData });
        const json = (await res.json()) as {
          success: boolean;
          error?: string;
          data?: AnalyzedReceiptResponse;
        };
        if (!res.ok || !json.success || !json.data) {
          throw new Error(json.error || "No se pudo leer la factura");
        }

        const d = json.data;
        setReceiptImageUrl(d.receiptImageUrl);
        setEngineUsed(d.engine);
        setRawText(d.rawText || "");
        setSupplierId(d.supplierId ?? "");
        setDetectedSupplierName(d.supplierName || "");
        setInvoiceDate(d.invoiceDate || getTodayISORD());
        setInvoiceRef(d.invoiceRef || "");
        setPaymentMethod(d.paymentMethod || "EFECTIVO");
        setDetectedTotalCents(d.detectedTotalCents);
        setWarnings(d.warnings || []);

        setLines(
          d.items.map((it) => ({
            key: makeKey(),
            selected: true,
            concept: it.concept,
            expenseType: it.expenseType,
            categoryId: getSuggestedCategoryId(categories, it.expenseType),
            ingredientId: it.ingredientId ?? "",
            quantity: String(it.quantity),
            unit: it.unit || "unidad",
            unitPriceDOP: it.unitPriceCents > 0 ? (it.unitPriceCents / 100).toFixed(2) : "",
            amountDOP: it.amountCents > 0 ? (it.amountCents / 100).toFixed(2) : "",
            updateCatalogPrice: false,
          }))
        );
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Error al analizar la imagen");
      } finally {
        setAnalyzing(false);
      }
    },
    [categories]
  );

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !isBusy) onClose();
    }
    function handleWindowPaste(e: ClipboardEvent) {
      if (isBusy || !e.clipboardData) return;
      const imgItem = Array.from(e.clipboardData.items).find((i) => i.type.startsWith("image/"));
      if (!imgItem) return;
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        void processFile(file);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("paste", handleWindowPaste);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("paste", handleWindowPaste);
    };
  }, [onClose, isBusy, processFile]);

  function handleAddLine() {
    setLines((prev) => [
      ...prev,
      {
        key: makeKey(),
        selected: true,
        concept: "",
        expenseType: "INGREDIENT",
        categoryId: getSuggestedCategoryId(categories, "INGREDIENT"),
        ingredientId: "",
        quantity: "1",
        unit: "unidad",
        unitPriceDOP: "",
        amountDOP: "",
        updateCatalogPrice: false,
      },
    ]);
  }

  function handleMergeIntoSingle() {
    const selected = lines.filter((l) => l.selected);
    const totalCents = selected.reduce(
      (sum, l) => sum + Math.round((parseFloat(l.amountDOP) || 0) * 100),
      0
    );
    const useTotalCents = totalCents > 0 ? totalCents : detectedTotalCents ?? 0;
    setLines([
      {
        key: makeKey(),
        selected: true,
        concept: detectedSupplierName ? `Compra en ${detectedSupplierName}` : "Compra según factura",
        expenseType: "INGREDIENT",
        categoryId: getSuggestedCategoryId(categories, "INGREDIENT"),
        ingredientId: "",
        quantity: "1",
        unit: "lote",
        unitPriceDOP: useTotalCents > 0 ? (useTotalCents / 100).toFixed(2) : "",
        amountDOP: useTotalCents > 0 ? (useTotalCents / 100).toFixed(2) : "",
        updateCatalogPrice: false,
      },
    ]);
  }

  const selectedLines = lines.filter((l) => l.selected);
  const selectedSumCents = selectedLines.reduce((sum, l) => {
    const val = parseFloat(l.amountDOP);
    return sum + (Number.isFinite(val) && val > 0 ? Math.round(val * 100) : 0);
  }, 0);

  async function handleSaveBatch() {
    setError(null);
    if (selectedLines.length === 0) {
      setError("Selecciona al menos una línea para guardar.");
      return;
    }

    const payloadItems = [];
    for (const line of selectedLines) {
      const amountCents = Math.round((parseFloat(line.amountDOP) || 0) * 100);
      if (line.concept.trim().length < 2) {
        setError("Cada línea seleccionada debe tener un concepto descriptivo.");
        return;
      }
      if (!line.categoryId) {
        setError("Cada línea seleccionada debe tener una categoría.");
        return;
      }
      if (!Number.isFinite(amountCents) || amountCents <= 0) {
        setError(`Revisa el monto de "${line.concept.trim()}" (debe ser mayor a RD$ 0.00).`);
        return;
      }
      const qty = line.quantity.trim() ? parseFloat(line.quantity) : null;
      const unitPriceCents = line.unitPriceDOP.trim()
        ? Math.round((parseFloat(line.unitPriceDOP) || 0) * 100)
        : null;
      payloadItems.push({
        expenseType: line.expenseType,
        categoryId: line.categoryId,
        ingredientId: line.expenseType !== "OPERATIONAL" ? line.ingredientId || null : null,
        concept: line.concept.trim(),
        quantity: qty !== null && Number.isFinite(qty) && qty > 0 ? qty : null,
        unit: line.unit.trim() || null,
        unitPriceCents: unitPriceCents && unitPriceCents > 0 ? unitPriceCents : null,
        amountCents,
        notes: detectedSupplierName && !supplierId ? `Suplidor en factura: ${detectedSupplierName}` : null,
        updateCatalogPrice: Boolean(
          line.expenseType !== "OPERATIONAL" && line.ingredientId && line.updateCatalogPrice
        ),
      });
    }

    setSaving(true);
    try {
      const res = await fetch("/api/gastos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_BATCH",
          expenseDate: invoiceDate,
          supplierId: supplierId || null,
          paymentMethod,
          invoiceRef: invoiceRef.trim() || null,
          receiptImageUrl,
          items: payloadItems,
        }),
      });
      const json = (await res.json()) as { success: boolean; error?: string; count?: number };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudieron guardar los gastos de la factura");
      }
      await onSaved(json.count ?? payloadItems.length);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al guardar el lote");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-upload-title"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void processFile(file);
        }}
      />

      <div className="bg-white rounded-2xl border border-cream-300 w-full max-w-6xl max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-cream-200 sticky top-0 bg-white z-10">
          <div>
            <h2 id="invoice-upload-title" className="font-serif font-bold text-lg text-ink">
              Cargar Factura o Recibo
            </h2>
            <p className="text-xs text-ink-muted">
              Sube o pega (Ctrl+V) una foto de la factura para extraer y revisar los gastos antes de guardarlos
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Cerrar cargador de factura"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-cream-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {warnings.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
              {warnings.map((w, idx) => (
                <p key={idx} className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          {!receiptImageUrl ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!analyzing) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file && !analyzing) void processFile(file);
              }}
              onClick={() => !analyzing && fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              aria-disabled={analyzing}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !analyzing) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`border-2 border-dashed rounded-2xl p-12 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 ${
                analyzing ? "cursor-wait border-plum-300 bg-plum-50/40" : "cursor-pointer"
              } ${
                dragging
                  ? "border-plum-500 bg-plum-50"
                  : !analyzing
                  ? "border-cream-300 bg-cream-50/70 hover:border-plum-400 hover:bg-cream-100/80"
                  : ""
              }`}
            >
              {analyzing ? (
                <div className="space-y-3">
                  <Loader2 className="w-10 h-10 text-plum-600 mx-auto animate-spin" />
                  <p className="text-sm font-bold text-ink">Analizando la imagen de la factura...</p>
                  <p className="text-xs text-ink-muted">
                    Leyendo productos, montos, fecha y suplidor automáticamente.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <Upload className="w-10 h-10 text-plum-500 mx-auto" />
                  <div>
                    <p className="text-sm font-bold text-ink">
                      Haz clic para seleccionar la foto de tu factura
                    </p>
                    <p className="text-xs text-ink-muted mt-1">
                      También puedes arrastrarla aquí o pegarla con Ctrl+V (PNG, JPG o WEBP, máx. 5 MB)
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-4 space-y-3">
                <div className="rounded-xl border border-cream-300 bg-cream-50 overflow-hidden">
                  <img
                    src={receiptImageUrl}
                    alt="Factura cargada"
                    className="w-full max-h-[380px] object-contain bg-white"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isBusy}
                    className="px-3 py-1.5 rounded-lg border border-cream-300 bg-white font-semibold text-ink hover:bg-cream-100 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                  >
                    {analyzing ? "Leyendo..." : "Cambiar imagen"}
                  </button>
                  {engineUsed && (
                    <span className="text-[11px] text-ink-muted">
                      {engineUsed === "gemini-vision" ? "Lectura avanzada" : "Lectura local"}
                    </span>
                  )}
                </div>

                {rawText && (
                  <div className="rounded-xl border border-cream-200 bg-cream-50 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowRawText((prev) => !prev)}
                      className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold text-ink hover:bg-cream-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                    >
                      <span>Ver texto detectado</span>
                      {showRawText ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                    {showRawText && (
                      <pre className="p-3 text-[11px] text-ink-light whitespace-pre-wrap max-h-40 overflow-y-auto border-t border-cream-200 font-sans">
                        {rawText}
                      </pre>
                    )}
                  </div>
                )}
              </div>

              <div className="lg:col-span-8 space-y-4 tabular-nums">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-xl bg-cream-50 border border-cream-200 text-xs">
                  <div className="space-y-1">
                    <label htmlFor="inv-supplier" className="font-bold text-ink block">
                      Suplidor
                    </label>
                    <select
                      id="inv-supplier"
                      disabled={isBusy}
                      value={supplierId}
                      onChange={(e) => setSupplierId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-cream-300 bg-white disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                    >
                      <option value="">
                        {detectedSupplierName ? `Sin vincular (${detectedSupplierName})` : "— No especificado —"}
                      </option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="inv-date" className="font-bold text-ink block">
                      Fecha
                    </label>
                    <input
                      id="inv-date"
                      type="date"
                      disabled={isBusy}
                      value={invoiceDate}
                      onChange={(e) => setInvoiceDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-cream-300 bg-white disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="inv-ref" className="font-bold text-ink block">
                      Factura / NCF
                    </label>
                    <input
                      id="inv-ref"
                      type="text"
                      disabled={isBusy}
                      value={invoiceRef}
                      onChange={(e) => setInvoiceRef(e.target.value)}
                      placeholder="Opcional"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-cream-300 bg-white disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="inv-pay" className="font-bold text-ink block">
                      Pago
                    </label>
                    <select
                      id="inv-pay"
                      disabled={isBusy}
                      value={paymentMethod}
                      onChange={(e) =>
                        setPaymentMethod(e.target.value as "EFECTIVO" | "TRANSFERENCIA" | "TARJETA")
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-cream-300 bg-white disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                    >
                      <option value="EFECTIVO">Efectivo</option>
                      <option value="TRANSFERENCIA">Transferencia</option>
                      <option value="TARJETA">Tarjeta</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-ink">
                    Líneas detectadas ({selectedLines.length} de {lines.length} seleccionadas)
                  </span>
                  <div className="flex items-center gap-2">
                    {lines.length > 1 && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={handleMergeIntoSingle}
                        className="px-2.5 py-1 rounded-lg border border-cream-300 text-ink hover:bg-cream-100 font-medium disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                      >
                        Unificar en 1 gasto
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleAddLine}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cream-100 border border-cream-300 text-plum-700 font-semibold hover:bg-cream-200 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar línea</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                  {lines.map((line) => (
                    <InvoiceLineRow
                      key={line.key}
                      line={line}
                      categories={categories}
                      catalogItems={catalogItems}
                      disabled={isBusy}
                      onUpdate={updateLine}
                      onRemove={(key) => setLines((prev) => prev.filter((l) => l.key !== key))}
                    />
                  ))}
                </div>

                <div className="p-3.5 rounded-xl bg-cream-100 border border-cream-300 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <p className="text-ink-light">
                      Total seleccionado:{" "}
                      <strong className="text-sm text-plum-700">{formatDOP(selectedSumCents)}</strong>
                    </p>
                    {detectedTotalCents !== null && (
                      <p className="text-[11px] text-ink-muted">
                        Total leído en factura: <strong>{formatDOP(detectedTotalCents)}</strong>
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onClose}
                      className="px-4 py-2 rounded-lg border border-cream-300 bg-white text-ink font-semibold hover:bg-cream-50 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || selectedLines.length === 0}
                      onClick={() => void handleSaveBatch()}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-plum-600 hover:bg-plum-700 text-white font-semibold disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {saving
                          ? "Guardando..."
                          : `Guardar ${selectedLines.length} ${selectedLines.length === 1 ? "gasto" : "gastos"}`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
