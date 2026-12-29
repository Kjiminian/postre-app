"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Ban,
  FileText,
  Plus,
  Search,
  AlertTriangle,
  Edit2,
  Trash2,
  RefreshCw,
  Eye,
  Upload,
  X,
  CheckCircle2,
  ExternalLink,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { formatDOP, getTodayISORD } from "@/lib/utils";
import {
  INVOICE_STATUS_META,
  InvoiceStatus,
  QuoteRecord,
  QuoteStatus,
  STATUS_META,
  formatQuoteDateES,
  getEffectiveInvoiceStatus,
  getPaymentBadge,
} from "@/components/cotizaciones/types";
import { QuotePreviewModal } from "@/components/cotizaciones/QuotePreviewModal";

interface PresentationCatalogItem {
  id: string;
  recipeName: string;
  name: string;
  sizeDescription?: string | null;
  finalPriceCents: number;
}

interface CustomerCatalogItem {
  id: string;
  name: string;
}

interface EditableQuoteItem {
  key: string;
  presentationId: string;
  productName: string;
  sizeLabel: string;
  unitPriceDOP: number;
  quantity: number;
}

const DEFAULT_QUOTE_NOTE =
  "Nota: Esta cotización no incluye envío, bases y/o elevadores, ni montaje de los postres.";

function makeLineKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createInitialQuoteForm() {
  return {
    quoteDate: getTodayISORD(),
    businessName: "K_Sweetrd",
    businessCity: "Santiago, República Dominicana",
    businessPhone: "849-279-5641",
    logoDataUrl: "/logo.png",
    customerId: "",
    customerName: "",
    status: "SENT" as QuoteStatus,
    discountDOP: 0,
    shippingDOP: 0,
    notes: DEFAULT_QUOTE_NOTE,
    receivedBy: "",
    deliveredBy: "",
    items: [] as EditableQuoteItem[],
  };
}

export default function CotizacionesPage() {
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [presentations, setPresentations] = useState<PresentationCatalogItem[]>([]);
  const [customers, setCustomers] = useState<CustomerCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "DRAFT" | "SENT" | "APPROVED" | "VOIDED_RETURNED" | "REJECTED"
  >("ALL");
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [confirmApproveId, setConfirmApproveId] = useState<string | null>(null);
  const [confirmInvoiceStatus, setConfirmInvoiceStatus] = useState<{
    quoteId: string;
    nextStatus: InvoiceStatus;
  } | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [lastInvoicedQuote, setLastInvoicedQuote] = useState<QuoteRecord | null>(null);

  // Modal Crear / Editar
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<QuoteRecord | null>(null);
  const [convertingBeforeInvoice, setConvertingBeforeInvoice] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [presSearch, setPresSearch] = useState("");
  const [selectedPresId, setSelectedPresId] = useState("");

  const [quoteForm, setQuoteForm] = useState(createInitialQuoteForm);

  // Modal Vista Previa / Impresión
  const [viewingQuote, setViewingQuote] = useState<QuoteRecord | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [resQ, resPres, resCust] = await Promise.all([
        fetch("/api/cotizaciones"),
        fetch("/api/presentaciones?includeInactive=false"),
        fetch("/api/clientes"),
      ]);
      if (!resQ.ok || !resPres.ok || !resCust.ok) {
        throw new Error("No se pudieron cargar las cotizaciones y catálogos");
      }

      const [jsonQ, jsonPres, jsonCust] = await Promise.all([
        resQ.json(),
        resPres.json(),
        resCust.json(),
      ]);

      if (!jsonQ.success) throw new Error(jsonQ.error || "Error cargando cotizaciones");
      if (!jsonPres.success) throw new Error(jsonPres.error || "Error cargando productos");
      if (!jsonCust.success) throw new Error(jsonCust.error || "Error cargando clientes");

      setQuotes(jsonQ.data);
      setPresentations(jsonPres.data);
      setCustomers(jsonCust.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al cargar cotizaciones");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!isFormModalOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !saving) {
        setIsFormModalOpen(false);
        setConvertingBeforeInvoice(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFormModalOpen, saving]);

  const filteredPresentations = useMemo(() => {
    const q = presSearch.trim().toLowerCase();
    if (!q) return presentations;
    return presentations.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.recipeName.toLowerCase().includes(q) ||
        (p.sizeDescription && p.sizeDescription.toLowerCase().includes(q))
    );
  }, [presentations, presSearch]);

  const filteredQuotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotes.filter((quote) => {
      const invStatus = getEffectiveInvoiceStatus(quote);
      if (statusFilter === "APPROVED") {
        if (!(quote.status === "APPROVED" && invStatus === "GENERATED")) return false;
      } else if (statusFilter === "VOIDED_RETURNED") {
        if (!(invStatus === "VOIDED" || invStatus === "RETURNED")) return false;
      } else if (statusFilter !== "ALL" && quote.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const itemsText = quote.items.map((i) => i.productName).join(" ").toLowerCase();
      return (
        quote.quoteNumber.toLowerCase().includes(q) ||
        (quote.invoiceNumber ?? "").toLowerCase().includes(q) ||
        quote.customerName.toLowerCase().includes(q) ||
        itemsText.includes(q)
      );
    });
  }, [quotes, search, statusFilter]);

  const approvedCount = useMemo(
    () =>
      quotes.filter(
        (q) => q.status === "APPROVED" && getEffectiveInvoiceStatus(q) === "GENERATED"
      ).length,
    [quotes]
  );
  const pendingCount = useMemo(
    () => quotes.filter((q) => q.status === "DRAFT" || q.status === "SENT").length,
    [quotes]
  );
  const totalQuotedCents = useMemo(
    () =>
      quotes
        .filter((q) => {
          if (q.status === "REJECTED" || q.status === "CANCELLED") return false;
          const invStatus = getEffectiveInvoiceStatus(q);
          return invStatus !== "VOIDED" && invStatus !== "RETURNED";
        })
        .reduce((sum, q) => sum + q.totalCents, 0),
    [quotes]
  );

  const handleOpenCreate = () => {
    setEditingQuote(null);
    setConvertingBeforeInvoice(false);
    setFormError(null);
    setPresSearch("");
    setSelectedPresId(presentations[0]?.id || "");
    setQuoteForm({
      ...createInitialQuoteForm(),
      items: [
        {
          key: makeLineKey(),
          presentationId: "",
          productName: "",
          sizeLabel: "",
          unitPriceDOP: 0,
          quantity: 1,
        },
      ],
    });
    setIsFormModalOpen(true);
  };

  const handleOpenEdit = (quote: QuoteRecord, forFinalInvoice = false) => {
    setEditingQuote(quote);
    setConvertingBeforeInvoice(forFinalInvoice);
    setFormError(null);
    setPresSearch("");
    setSelectedPresId(presentations[0]?.id || "");
    setQuoteForm({
      quoteDate: new Date(quote.quoteDate).toISOString().slice(0, 10),
      businessName: quote.businessName,
      businessCity: quote.businessCity,
      businessPhone: quote.businessPhone,
      logoDataUrl: quote.logoDataUrl || "/logo.png",
      customerId: quote.customerId || "",
      customerName: quote.customerName,
      status: forFinalInvoice ? "APPROVED" : quote.status,
      discountDOP: quote.discountCents / 100,
      shippingDOP: quote.shippingCents / 100,
      notes: quote.notes || "",
      receivedBy: quote.receivedBy || "",
      deliveredBy: quote.deliveredBy || "",
      items: quote.items.map((it) => ({
        key: it.id || makeLineKey(),
        presentationId: it.presentationId || "",
        productName: it.productName,
        sizeLabel: it.sizeLabel || "",
        unitPriceDOP: it.unitPriceCents / 100,
        quantity: it.quantity,
      })),
    });
    setIsFormModalOpen(true);
  };

  const handleOpenEditForInvoice = (quote: QuoteRecord) => {
    setConfirmApproveId(null);
    setViewingQuote(null);
    handleOpenEdit(quote, true);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setFormError("El logo debe ser una imagen PNG, JPG o WEBP.");
      return;
    }
    if (file.size > 1_000_000) {
      setFormError("El archivo de logo debe pesar menos de 1 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setFormError(null);
        setQuoteForm((prev) => ({ ...prev, logoDataUrl: reader.result as string }));
      }
    };
    reader.onerror = () => {
      setFormError("No se pudo leer el archivo de imagen. Intenta con otro logo.");
    };
    reader.readAsDataURL(file);
  };

  const handleAddPresentationItem = () => {
    const chosenId = filteredPresentations.some((p) => p.id === selectedPresId)
      ? selectedPresId
      : filteredPresentations[0]?.id;
    const pres = presentations.find((p) => p.id === chosenId);
    if (!pres) return;

    setQuoteForm((prev) => {
      const cleaned =
        prev.items.length === 1 && !prev.items[0].productName.trim() ? [] : prev.items;
      return {
        ...prev,
        items: [
          ...cleaned,
          {
            key: makeLineKey(),
            presentationId: pres.id,
            productName: `${pres.recipeName} — ${pres.name}`,
            sizeLabel: pres.sizeDescription || "",
            unitPriceDOP: pres.finalPriceCents / 100,
            quantity: 1,
          },
        ],
      };
    });
  };

  const handleAddManualItem = () => {
    setQuoteForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          key: makeLineKey(),
          presentationId: "",
          productName: "",
          sizeLabel: "",
          unitPriceDOP: 0,
          quantity: 1,
        },
      ],
    }));
  };

  const submitQuoteForm = async (overrideStatus?: QuoteStatus) => {
    setFormError(null);
    setFeedbackSuccess(null);
    setFeedbackError(null);

    if (!quoteForm.customerName.trim()) {
      setFormError("El nombre del cliente es requerido.");
      return;
    }
    if (quoteForm.items.length === 0) {
      setFormError("Agrega al menos un producto a la cotización.");
      return;
    }
    const invalidItem = quoteForm.items.find((i) => !i.productName.trim() || i.quantity <= 0);
    if (invalidItem) {
      setFormError("Cada producto debe tener nombre y una cantidad mayor a 0.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...(editingQuote && { id: editingQuote.id }),
        quoteDate: quoteForm.quoteDate,
        businessName: quoteForm.businessName.trim() || "K_Sweetrd",
        businessCity: quoteForm.businessCity.trim(),
        businessPhone: quoteForm.businessPhone.trim(),
        logoDataUrl: quoteForm.logoDataUrl || null,
        customerId: quoteForm.customerId || null,
        customerName: quoteForm.customerName.trim(),
        status: overrideStatus ?? quoteForm.status,
        discountCents: Math.round((Number(quoteForm.discountDOP) || 0) * 100),
        shippingCents: Math.round((Number(quoteForm.shippingDOP) || 0) * 100),
        notes: quoteForm.notes.trim() || null,
        receivedBy: quoteForm.receivedBy.trim() || null,
        deliveredBy: quoteForm.deliveredBy.trim() || null,
        items: quoteForm.items.map((item) => ({
          presentationId: item.presentationId || null,
          productName: item.productName.trim(),
          sizeLabel: item.sizeLabel.trim() || null,
          unitPriceCents: Math.round((Number(item.unitPriceDOP) || 0) * 100),
          quantity: Number(item.quantity) || 1,
        })),
      };

      const res = await fetch("/api/cotizaciones", {
        method: editingQuote ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Error guardando cotización");
      }

      setIsFormModalOpen(false);
      setConvertingBeforeInvoice(false);
      const savedQuote = json.data as QuoteRecord;
      if (json.invoiced && savedQuote.invoiceNumber) {
        notifyInvoicedSuccess(savedQuote);
      } else {
        setLastInvoicedQuote(null);
        setFeedbackSuccess(
          editingQuote
            ? `Cotización ${editingQuote.quoteNumber} actualizada.`
            : `Cotización ${savedQuote.quoteNumber} creada para ${savedQuote.customerName}.`
        );
      }
      await loadData();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Error al guardar cotización");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitQuoteForm();
  };

  const handleInvoiceStatusChange = async (quoteId: string, nextInvoiceStatus: InvoiceStatus) => {
    setFeedbackSuccess(null);
    setFeedbackError(null);
    setUpdatingStatusId(quoteId);
    try {
      const res = await fetch("/api/cotizaciones", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: quoteId, invoiceStatus: nextInvoiceStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo cambiar el estado de la factura");
      }
      const updated = json.data as QuoteRecord;
      setConfirmInvoiceStatus(null);
      if (viewingQuote && viewingQuote.id === updated.id) {
        setViewingQuote(updated);
      }
      setLastInvoicedQuote(null);
      setFeedbackSuccess(
        `Factura ${updated.invoiceNumber} actualizada a ${INVOICE_STATUS_META[nextInvoiceStatus].label}.`
      );
      await loadData();
    } catch (err: unknown) {
      setFeedbackError(
        err instanceof Error ? err.message : "Error al actualizar estado de la factura"
      );
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleQuickStatusChange = async (quoteId: string, nextStatus: QuoteStatus) => {
    setFeedbackSuccess(null);
    setFeedbackError(null);
    setUpdatingStatusId(quoteId);
    try {
      const res = await fetch("/api/cotizaciones", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: quoteId, status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo cambiar el estado");
      }
      const updatedQuote = json.data as QuoteRecord;
      setConfirmApproveId(null);
      if (viewingQuote && viewingQuote.id === updatedQuote.id) {
        setViewingQuote(updatedQuote);
      }
      if (json.invoiced && updatedQuote.invoiceNumber) {
        notifyInvoicedSuccess(updatedQuote);
      } else {
        setLastInvoicedQuote(null);
        setFeedbackSuccess(
          `Estado de ${updatedQuote.quoteNumber} actualizado a ${(STATUS_META[updatedQuote.status] || STATUS_META.DRAFT).label}.`
        );
      }
      await loadData();
    } catch (err: unknown) {
      setFeedbackError(err instanceof Error ? err.message : "Error al actualizar estado");
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const notifyInvoicedSuccess = (savedQuote: QuoteRecord) => {
    const hasManualItems = savedQuote.items.some((item) => !item.presentationId);
    const manualHint = hasManualItems
      ? " (Contiene productos manuales sin costo de receta vinculado)."
      : "";
    setLastInvoicedQuote(savedQuote);
    setFeedbackSuccess(
      `Cotización ${savedQuote.quoteNumber} aprobada y convertida en Factura ${savedQuote.invoiceNumber} (registrada en Ventas).${manualHint}`
    );
  };
  const handleCancelQuote = async (quoteId: string) => {
    setFeedbackSuccess(null);
    setFeedbackError(null);
    setCancellingId(quoteId);
    try {
      const res = await fetch(`/api/cotizaciones?id=${encodeURIComponent(quoteId)}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo cancelar la cotización");
      }
      setConfirmCancelId(null);
      setFeedbackSuccess("Cotización cancelada correctamente.");
      await loadData();
    } catch (err: unknown) {
      setFeedbackError(err instanceof Error ? err.message : "Error al cancelar cotización");
    } finally {
      setCancellingId(null);
    }
  };

  const subtotalCents = quoteForm.items.reduce(
    (sum, item) =>
      sum + Math.round(Math.round((Number(item.unitPriceDOP) || 0) * 100) * (Number(item.quantity) || 0)),
    0
  );
  const netTotalCents = Math.max(
    0,
    subtotalCents +
      Math.round((Number(quoteForm.shippingDOP) || 0) * 100) -
      Math.round((Number(quoteForm.discountDOP) || 0) * 100)
  );

  const hasFilters = search.trim().length > 0 || statusFilter !== "ALL";

  return (
    <div className="min-h-screen bg-cream-100 pb-16 print:bg-white print:pb-0">
      <Header
        title="Cotizaciones a Clientes"
        subtitle="Generación de cotizaciones con logo, detalle de postres, totales e impresión"
      />

      <div className="p-8 max-w-7xl mx-auto space-y-6 print:hidden">
        {/* KPIs Superiores */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
          <div className="p-5 bg-white rounded-2xl border border-cream-300 shadow-card">
            <span className="text-xs font-semibold text-ink-muted block">Cotizaciones Activas</span>
            <span className="text-2xl font-bold font-serif text-ink mt-1 block">
              {quotes.length}
            </span>
          </div>
          <div className="p-5 bg-white rounded-2xl border border-cream-300 shadow-card">
            <span className="text-xs font-semibold text-ink-muted block">Monto Cotizado</span>
            <span className="text-2xl font-bold font-serif text-plum-600 mt-1 block">
              {formatDOP(totalQuotedCents)}
            </span>
          </div>
          <div className="p-5 bg-white rounded-2xl border border-cream-300 shadow-card">
            <span className="text-xs font-semibold text-ink-muted block">Aprobadas / Facturadas</span>
            <span className="text-2xl font-bold font-serif text-emerald-600 mt-1 block">
              {approvedCount}
            </span>
          </div>
          <div className="p-5 bg-white rounded-2xl border border-cream-300 shadow-card">
            <span className="text-xs font-semibold text-ink-muted block">Borrador / Enviadas</span>
            <span className="text-2xl font-bold font-serif text-amber-600 mt-1 block">
              {pendingCount}
            </span>
          </div>
        </div>

        {/* Barra de Filtros */}
        <div className="bg-white p-4 rounded-2xl border border-cream-300 shadow-card space-y-3">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-ink-light absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar por número (COT-0001), cliente o producto..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-cream-100 border border-cream-300 rounded-xl text-sm focus:outline-none focus:border-plum-500"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={loadData}
                className="p-2 text-ink-light hover:text-plum-600 hover:bg-cream-200 rounded-xl transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                title="Recargar cotizaciones"
                aria-label="Recargar cotizaciones"
              >
                <RefreshCw className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-plum-600 hover:bg-plum-700 text-white text-sm font-semibold rounded-xl shadow-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 focus-visible:ring-offset-2"
              >
                <Plus className="w-4 h-4" />
                <span>Nueva Cotización</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-cream-200 p-1 rounded-xl text-xs font-semibold w-fit tabular-nums">
            {[
              { id: "ALL" as const, label: `Todas (${quotes.length})` },
              { id: "DRAFT" as const, label: "Borrador" },
              { id: "SENT" as const, label: "Enviadas" },
              { id: "APPROVED" as const, label: "Facturadas" },
              { id: "VOIDED_RETURNED" as const, label: "Anuladas / Devueltas" },
              { id: "REJECTED" as const, label: "Rechazadas" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 ${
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

        {/* Banners Inline */}
        {feedbackSuccess && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedbackSuccess}</span>
            </span>
            <div className="flex items-center gap-2">
              {lastInvoicedQuote && (
                <>
                  <button
                    type="button"
                    onClick={() => setViewingQuote(lastInvoicedQuote)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  >
                    Ver Factura
                  </button>
                  <Link
                    href="/ventas"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 font-semibold hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  >
                    Ir a Ventas
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setFeedbackSuccess(null);
                  setLastInvoicedQuote(null);
                }}
                className="font-bold hover:text-emerald-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded px-1"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}

        {feedbackError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between">
            <span>{feedbackError}</span>
            <button
              type="button"
              onClick={() => setFeedbackError(null)}
              className="font-bold hover:text-rose-900 rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* 4 Estados Obligatorios */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-14 bg-cream-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="p-8 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-3">
            <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
            <h3 className="text-base font-bold text-rose-800">Error al cargar cotizaciones</h3>
            <p className="text-xs text-rose-600">{error}</p>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-2 px-4 py-2 bg-rose-600 text-white text-xs font-semibold rounded-xl hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              <RefreshCw className="w-4 h-4" />
              Reintentar
            </button>
          </div>
        ) : filteredQuotes.length === 0 ? (
          <div className="p-12 bg-white border border-cream-300 rounded-2xl text-center space-y-3">
            <FileText className="w-12 h-12 text-cream-300 mx-auto" />
            <h3 className="text-base font-bold text-ink">No hay cotizaciones registradas</h3>
            <p className="text-xs text-ink-light max-w-md mx-auto">
              {hasFilters
                ? "Ninguna cotización coincide con los filtros actuales."
                : "Crea tu primera cotización con el logo de K_Sweet y compártela o imprímela para tu cliente."}
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("ALL");
                  }}
                  className="px-4 py-2 border border-cream-300 rounded-xl text-xs font-semibold text-ink hover:bg-cream-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                >
                  Limpiar filtros
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-plum-600 hover:bg-plum-700 text-white text-xs font-semibold rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              >
                <Plus className="w-3.5 h-3.5" />
                Crear Cotización
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-cream-300 shadow-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead>
                  <tr className="bg-cream-50 border-b border-cream-200 text-ink-muted font-bold uppercase tracking-wider">
                    <th className="py-3.5 px-4">Número / Fecha</th>
                    <th className="py-3.5 px-4">Cliente</th>
                    <th className="py-3.5 px-4">Productos Cotizados</th>
                    <th className="py-3.5 px-4">Total</th>
                    <th className="py-3.5 px-4">Estado</th>
                    <th className="py-3.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-200">
                  {filteredQuotes.map((q) => {
                    const meta = STATUS_META[q.status] || STATUS_META.DRAFT;
                    const isInvoice = q.status === "APPROVED" && Boolean(q.invoiceNumber);
                    const invoiceStatus = isInvoice
                      ? getEffectiveInvoiceStatus(q) ?? "GENERATED"
                      : null;
                    const invoiceMeta = invoiceStatus ? INVOICE_STATUS_META[invoiceStatus] : null;
                    const paymentBadge = isInvoice
                      ? getPaymentBadge(q.convertedSale, invoiceStatus)
                      : null;
                    const isPendingInvoiceStatus =
                      confirmInvoiceStatus?.quoteId === q.id ? confirmInvoiceStatus.nextStatus : null;
                    const hasPayments = (q.convertedSale?.collectedCents ?? 0) > 0;
                    return (
                      <tr key={q.id} className="hover:bg-cream-50/70 transition-colors">
                        <td className="py-3.5 px-4">
                          <span className="font-bold text-plum-700 block">{q.quoteNumber}</span>
                          {isInvoice && invoiceMeta && (
                            <span
                              className={`text-[11px] font-bold block ${
                                invoiceStatus === "VOIDED"
                                  ? "text-rose-700 line-through"
                                  : invoiceStatus === "RETURNED"
                                  ? "text-amber-700"
                                  : "text-emerald-700"
                              }`}
                            >
                              Factura: {q.invoiceNumber}
                            </span>
                          )}
                          <span className="text-[11px] text-ink-muted">
                            {formatQuoteDateES(q.quoteDate)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-ink">{q.customerName}</td>
                        <td className="py-3.5 px-4 text-ink-light max-w-md">
                          <div className="space-y-0.5">
                            {q.items.slice(0, 3).map((it) => (
                              <div key={it.id} className="truncate">
                                • {it.quantity}× {it.productName}
                                {it.sizeLabel ? ` (${it.sizeLabel})` : ""} —{" "}
                                <span className="font-semibold text-ink">
                                  {formatDOP(it.totalCents)}
                                </span>
                              </div>
                            ))}
                            {q.items.length > 3 && (
                              <span className="text-[11px] text-plum-600 font-semibold">
                                +{q.items.length - 3} productos más
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-extrabold text-ink text-sm">
                          {formatDOP(q.totalCents)}
                        </td>
                        <td className="py-3.5 px-4">
                          {isInvoice && invoiceStatus && invoiceMeta ? (
                            <div className="space-y-1.5">
                              {isPendingInvoiceStatus ? (
                                <div className="inline-flex flex-wrap items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-lg">
                                  <span className="text-[11px] font-semibold text-rose-900">
                                    ¿Marcar {INVOICE_STATUS_META[isPendingInvoiceStatus].label}?
                                    {hasPayments ? " (tiene cobros)" : ""}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={updatingStatusId === q.id}
                                    onClick={() =>
                                      void handleInvoiceStatusChange(q.id, isPendingInvoiceStatus)
                                    }
                                    className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px] font-bold hover:bg-rose-700 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                  >
                                    {updatingStatusId === q.id ? "..." : "Sí"}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={updatingStatusId === q.id}
                                    onClick={() => setConfirmInvoiceStatus(null)}
                                    className="px-1.5 py-0.5 text-ink-light hover:text-ink text-[11px] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <select
                                  value={invoiceStatus}
                                  disabled={updatingStatusId === q.id}
                                  onChange={(e) => {
                                    const next = e.target.value as InvoiceStatus;
                                    if (next === invoiceStatus) return;
                                    if (next === "VOIDED" || next === "RETURNED") {
                                      setConfirmInvoiceStatus({ quoteId: q.id, nextStatus: next });
                                    } else {
                                      void handleInvoiceStatusChange(q.id, next);
                                    }
                                  }}
                                  aria-label={`Estado de factura ${q.invoiceNumber}`}
                                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 ${invoiceMeta.className}`}
                                >
                                  <option value="GENERATED">Generada · {q.invoiceNumber}</option>
                                  <option value="VOIDED">Anulada · {q.invoiceNumber}</option>
                                  <option value="RETURNED">Devuelta · {q.invoiceNumber}</option>
                                </select>
                              )}
                              <div className="flex items-center gap-2 text-[10px]">
                                {paymentBadge && (
                                  <span className={`px-2 py-0.5 rounded-full font-semibold ${paymentBadge.className}`}>
                                    {paymentBadge.label}
                                  </span>
                                )}
                                {invoiceStatus === "GENERATED" && (
                                  <Link
                                    href="/ventas"
                                    className="text-plum-600 hover:underline font-semibold inline-flex items-center gap-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 rounded"
                                  >
                                    Ver venta
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </Link>
                                )}
                              </div>
                            </div>
                          ) : confirmApproveId === q.id ? (
                            <div className="inline-flex flex-wrap items-center gap-1.5 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg">
                              <span className="text-[11px] font-semibold text-emerald-900">
                                ¿Facturar?
                              </span>
                              <button
                                type="button"
                                disabled={updatingStatusId === q.id}
                                onClick={() => handleOpenEditForInvoice(q)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 bg-white text-plum-700 border border-plum-300 rounded text-[11px] font-bold hover:bg-cream-100 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                              >
                                <Edit2 className="w-2.5 h-2.5" />
                                Editar antes
                              </button>
                              <button
                                type="button"
                                disabled={updatingStatusId === q.id}
                                onClick={() => void handleQuickStatusChange(q.id, "APPROVED")}
                                className="px-2 py-0.5 bg-emerald-600 text-white rounded text-[11px] font-bold hover:bg-emerald-700 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                              >
                                {updatingStatusId === q.id ? "..." : "Emitir ya"}
                              </button>
                              <button
                                type="button"
                                disabled={updatingStatusId === q.id}
                                onClick={() => setConfirmApproveId(null)}
                                className="px-1.5 py-0.5 text-ink-light hover:text-ink text-[11px] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <select
                              value={q.status}
                              disabled={updatingStatusId === q.id}
                              onChange={(e) => {
                                const next = e.target.value as QuoteStatus;
                                if (next === "APPROVED") {
                                  setConfirmApproveId(q.id);
                                } else {
                                  void handleQuickStatusChange(q.id, next);
                                }
                              }}
                              aria-label={`Estado de ${q.quoteNumber}`}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 ${meta.className}`}
                            >
                              <option value="DRAFT">Borrador</option>
                              <option value="SENT">Enviada</option>
                              <option value="APPROVED">Aprobada → Factura</option>
                              <option value="REJECTED">Rechazada</option>
                            </select>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {confirmCancelId === q.id ? (
                            <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                              <span className="text-[11px] font-semibold text-rose-800">
                                ¿Anular?
                              </span>
                              <button
                                type="button"
                                disabled={cancellingId === q.id}
                                onClick={() => void handleCancelQuote(q.id)}
                                className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px] font-bold hover:bg-rose-700 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                              >
                                {cancellingId === q.id ? "..." : "Sí"}
                              </button>
                              <button
                                type="button"
                                disabled={cancellingId === q.id}
                                onClick={() => setConfirmCancelId(null)}
                                className="px-1.5 py-0.5 text-ink-light hover:text-ink text-[11px] rounded disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setViewingQuote(q)}
                                title={isInvoice ? "Ver e imprimir factura" : "Ver e imprimir cotización"}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 ${
                                  isInvoice
                                    ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200"
                                    : "bg-plum-50 hover:bg-plum-100 text-plum-700 border-plum-200"
                                }`}
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>{isInvoice ? "Ver / Imprimir Factura" : "Ver / Imprimir"}</span>
                              </button>
                              {isInvoice ? (
                                invoiceStatus === "GENERATED" && (
                                  <button
                                    type="button"
                                    disabled={updatingStatusId === q.id}
                                    onClick={() =>
                                      setConfirmInvoiceStatus({
                                        quoteId: q.id,
                                        nextStatus: "VOIDED",
                                      })
                                    }
                                    title="Anular factura"
                                    aria-label={`Anular factura ${q.invoiceNumber}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                    <span>Anular</span>
                                  </button>
                                )
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditForInvoice(q)}
                                    title="Revisar y convertir en factura"
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Facturar</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEdit(q)}
                                    title="Editar cotización"
                                    aria-label={`Editar cotización ${q.quoteNumber}`}
                                    className="p-1.5 text-ink-light hover:text-plum-600 hover:bg-cream-200 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                                  >
                                    <Edit2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelId(q.id)}
                                    title="Anular cotización"
                                    aria-label={`Anular cotización ${q.quoteNumber}`}
                                    className="p-1.5 text-ink-light hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </>
                              )}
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
        )}
      </div>

      {/* MODAL CREAR / EDITAR COTIZACIÓN */}
      {isFormModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4 print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={editingQuote ? `Editar cotización ${editingQuote.quoteNumber}` : "Nueva cotización"}
        >
          <div className="bg-white rounded-3xl max-w-5xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl border border-cream-300 space-y-5">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <div>
                <h2 className="text-lg font-serif font-bold text-ink">
                  {convertingBeforeInvoice && editingQuote
                    ? `Revisar ${editingQuote.quoteNumber} antes de Facturar`
                    : editingQuote
                    ? `Editar Cotización ${editingQuote.quoteNumber}`
                    : "Nueva Cotización"}
                </h2>
                <p className="text-xs text-ink-light">
                  {convertingBeforeInvoice
                    ? "Ajusta productos, cantidades, precios, descuentos o notas antes de emitir la factura final."
                    : "Personaliza el logo, datos del cliente, productos, cantidades, precios e importe total."}
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (!saving) {
                    setIsFormModalOpen(false);
                    setConvertingBeforeInvoice(false);
                  }
                }}
                aria-label="Cerrar formulario"
                className="p-1.5 text-ink-light hover:text-ink rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {convertingBeforeInvoice && editingQuote && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Revisando <strong>{editingQuote.quoteNumber}</strong> antes de emitir la Factura Final.
                  Al confirmar se generará el número de factura y se registrará en Ventas como pendiente de cobro.
                </span>
              </div>
            )}

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveQuote} className="space-y-5 text-xs">
              {/* Bloque Logo + Encabezado Comercial */}
              <div className="p-4 rounded-2xl bg-cream-50 border border-cream-300 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                <div className="md:col-span-4 flex items-center gap-3">
                  <div className="w-20 h-20 rounded-2xl bg-white border border-cream-300 flex items-center justify-center overflow-hidden shrink-0 p-1">
                    {quoteForm.logoDataUrl ? (
                      <img
                        src={quoteForm.logoDataUrl}
                        alt="Logo de cotización"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-ink-muted text-center">Sin logo</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-cream-300 hover:border-plum-400 font-semibold text-ink cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-plum-600" />
                      <span>Subir Logo</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setQuoteForm((prev) => ({ ...prev, logoDataUrl: "/logo.png" }))
                        }
                        className="text-[11px] text-plum-600 hover:underline font-semibold"
                      >
                        Usar logo K_Sweet
                      </button>
                    </div>
                  </div>
                </div>

                <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Negocio / Marca *</label>
                    <input
                      type="text"
                      required
                      value={quoteForm.businessName}
                      onChange={(e) =>
                        setQuoteForm({ ...quoteForm, businessName: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-white border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Ciudad / Dirección</label>
                    <input
                      type="text"
                      value={quoteForm.businessCity}
                      onChange={(e) =>
                        setQuoteForm({ ...quoteForm, businessCity: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-white border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Teléfono</label>
                    <input
                      type="text"
                      value={quoteForm.businessPhone}
                      onChange={(e) =>
                        setQuoteForm({ ...quoteForm, businessPhone: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-white border border-cream-300 rounded-xl tabular-nums focus:border-plum-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Datos de Cliente, Fecha y Estado */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-ink block">Cliente Registrado (opcional)</label>
                  <select
                    value={quoteForm.customerId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const found = customers.find((c) => c.id === cid);
                      setQuoteForm({
                        ...quoteForm,
                        customerId: cid,
                        customerName: found ? found.name : quoteForm.customerName,
                      });
                    }}
                    className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                  >
                    <option value="">(Cliente nuevo / escribir nombre)</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-ink block">Nombre del Cliente *</label>
                  <input
                    type="text"
                    required
                    value={quoteForm.customerName}
                    onChange={(e) =>
                      setQuoteForm({ ...quoteForm, customerName: e.target.value })
                    }
                    placeholder="Ej. Fabiola, Evento Corporativo..."
                    className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-ink block">Fecha de Cotización</label>
                  <input
                    type="date"
                    value={quoteForm.quoteDate}
                    onChange={(e) =>
                      setQuoteForm({ ...quoteForm, quoteDate: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl tabular-nums focus:border-plum-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-ink block">Estado</label>
                  <select
                    value={quoteForm.status}
                    onChange={(e) =>
                      setQuoteForm({
                        ...quoteForm,
                        status: e.target.value as QuoteStatus,
                      })
                    }
                    className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                  >
                    <option value="DRAFT">Borrador</option>
                    <option value="SENT">Enviada</option>
                    <option value="APPROVED">Aprobada (convierte a Factura)</option>
                    <option value="REJECTED">Rechazada</option>
                  </select>
                  {quoteForm.status === "APPROVED" && (
                    <p className="text-[11px] font-semibold text-emerald-700">
                      Al guardar se emitirá la Factura y se registrará en Ventas como pendiente de cobro.
                    </p>
                  )}
                </div>
              </div>

              {/* Productos Cotizados */}
              <div className="p-4 rounded-2xl bg-cream-50 border border-cream-300 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-ink text-sm">
                      Productos de la Cotización ({quoteForm.items.length})
                    </h4>
                    <p className="text-[11px] text-ink-light">
                      Agrega presentaciones desde tu carta o productos personalizados con su tamaño, precio y cantidad.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddManualItem}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-cream-300 hover:border-plum-400 font-semibold text-ink self-start"
                  >
                    <Plus className="w-3.5 h-3.5 text-plum-600" />
                    Producto manual
                  </button>
                </div>

                {/* Selector rápido desde presentaciones */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <div className="md:col-span-4 relative">
                    <Search className="w-3.5 h-3.5 text-ink-light absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={presSearch}
                      onChange={(e) => setPresSearch(e.target.value)}
                      placeholder="Buscar postre o presentación..."
                      className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                    />
                  </div>
                  <div className="md:col-span-6">
                    <select
                      value={
                        filteredPresentations.some((p) => p.id === selectedPresId)
                          ? selectedPresId
                          : filteredPresentations[0]?.id || ""
                      }
                      onChange={(e) => setSelectedPresId(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                    >
                      {filteredPresentations.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.recipeName} — {p.name}
                          {p.sizeDescription ? ` (${p.sizeDescription})` : ""} •{" "}
                          {formatDOP(p.finalPriceCents)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="button"
                      onClick={handleAddPresentationItem}
                      disabled={filteredPresentations.length === 0}
                      className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-plum-600 hover:bg-plum-700 text-white font-semibold rounded-xl disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Agregar
                    </button>
                  </div>
                </div>

                {/* Tabla Editable Estilo Hoja Cotizaciones */}
                <div className="overflow-x-auto bg-white rounded-xl border border-cream-200">
                  <table className="w-full text-left border-collapse tabular-nums">
                    <thead>
                      <tr className="bg-cream-100/90 border-b border-cream-200 text-[11px] font-bold text-ink-light uppercase">
                        <th className="py-2 px-3">Producto *</th>
                        <th className="py-2 px-2 w-32">Tamaño</th>
                        <th className="py-2 px-2 w-28 text-right">Precio (RD$)</th>
                        <th className="py-2 px-2 w-24 text-right">Cantidad</th>
                        <th className="py-2 px-3 w-28 text-right">Importe</th>
                        <th className="py-2 px-2 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cream-200/70">
                      {quoteForm.items.map((item) => {
                        const lineCents = Math.round(
                          (Number(item.unitPriceDOP) || 0) * 100 * (Number(item.quantity) || 0)
                        );
                        return (
                          <tr key={item.key}>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                required
                                value={item.productName}
                                onChange={(e) =>
                                  setQuoteForm((prev) => ({
                                    ...prev,
                                    items: prev.items.map((it) =>
                                      it.key === item.key
                                        ? { ...it, productName: e.target.value }
                                        : it
                                    ),
                                  }))
                                }
                                placeholder="Ej. Mousse de Chinola, Mini flan..."
                                className="w-full px-2.5 py-1.5 bg-cream-50 border border-cream-300 rounded-lg focus:border-plum-500 focus:outline-none"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={item.sizeLabel}
                                onChange={(e) =>
                                  setQuoteForm((prev) => ({
                                    ...prev,
                                    items: prev.items.map((it) =>
                                      it.key === item.key
                                        ? { ...it, sizeLabel: e.target.value }
                                        : it
                                    ),
                                  }))
                                }
                                placeholder="Ej. 1 Oz, 8&quot;..."
                                className="w-full px-2 py-1.5 bg-cream-50 border border-cream-300 rounded-lg focus:border-plum-500 focus:outline-none"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                required
                                value={item.unitPriceDOP}
                                onChange={(e) =>
                                  setQuoteForm((prev) => ({
                                    ...prev,
                                    items: prev.items.map((it) =>
                                      it.key === item.key
                                        ? { ...it, unitPriceDOP: parseFloat(e.target.value) || 0 }
                                        : it
                                    ),
                                  }))
                                }
                                className="w-full px-2 py-1.5 bg-cream-50 border border-cream-300 rounded-lg text-right focus:border-plum-500 focus:outline-none"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                step="any"
                                min="0.01"
                                required
                                value={item.quantity}
                                onChange={(e) =>
                                  setQuoteForm((prev) => ({
                                    ...prev,
                                    items: prev.items.map((it) =>
                                      it.key === item.key
                                        ? { ...it, quantity: parseFloat(e.target.value) || 1 }
                                        : it
                                    ),
                                  }))
                                }
                                className="w-full px-2 py-1.5 bg-cream-50 border border-cream-300 rounded-lg text-right focus:border-plum-500 focus:outline-none"
                              />
                            </td>
                            <td className="py-2 px-3 text-right font-bold text-ink">
                              {formatDOP(lineCents)}
                            </td>
                            <td className="py-2 px-2 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setQuoteForm((prev) => ({
                                    ...prev,
                                    items: prev.items.filter((it) => it.key !== item.key),
                                  }))
                                }
                                className="p-1 text-ink-light hover:text-rose-600 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                title="Quitar producto"
                                aria-label={`Quitar ${item.productName || "producto"}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Descuento, Envío, Firmas y Nota */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 tabular-nums">
                <div className="space-y-1">
                  <label className="font-bold text-ink block">Descuento (RD$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={quoteForm.discountDOP}
                    onChange={(e) =>
                      setQuoteForm({ ...quoteForm, discountDOP: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-ink block">Envío / Montaje (RD$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={quoteForm.shippingDOP}
                    onChange={(e) =>
                      setQuoteForm({ ...quoteForm, shippingDOP: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-ink block">Recibido por</label>
                  <input
                    type="text"
                    value={quoteForm.receivedBy}
                    onChange={(e) =>
                      setQuoteForm({ ...quoteForm, receivedBy: e.target.value })
                    }
                    placeholder="Opcional..."
                    className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-ink block">Entregado por</label>
                  <input
                    type="text"
                    value={quoteForm.deliveredBy}
                    onChange={(e) =>
                      setQuoteForm({ ...quoteForm, deliveredBy: e.target.value })
                    }
                    placeholder="Opcional..."
                    className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-ink block">Nota al pie</label>
                <textarea
                  rows={2}
                  value={quoteForm.notes}
                  onChange={(e) => setQuoteForm({ ...quoteForm, notes: e.target.value })}
                  className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                />
              </div>

              {/* Resumen Totales en Vivo */}
              <div className="p-4 rounded-2xl bg-cream-100 border border-cream-300 flex flex-wrap items-center justify-between gap-4 tabular-nums">
                <div className="space-y-0.5 text-ink-light">
                  <span>Subtotal productos:</span>
                  <span className="font-bold text-ink ml-2">{formatDOP(subtotalCents)}</span>
                </div>
                <div className="text-base font-extrabold text-plum-700">
                  Total Cotización: {formatDOP(netTotalCents)}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-cream-200">
                <button
                  type="button"
                  onClick={() => {
                    setIsFormModalOpen(false);
                    setConvertingBeforeInvoice(false);
                  }}
                  disabled={saving}
                  className="px-4 py-2 border border-cream-300 rounded-xl text-ink font-semibold hover:bg-cream-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                >
                  Cancelar
                </button>
                {convertingBeforeInvoice && editingQuote && quoteForm.status === "APPROVED" && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      void submitQuoteForm(
                        editingQuote.status === "APPROVED" ? "SENT" : editingQuote.status
                      )
                    }
                    className="px-4 py-2 border border-plum-300 bg-white hover:bg-plum-50 text-plum-700 font-semibold rounded-xl disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                  >
                    Solo guardar cotización
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className={`px-5 py-2 text-white font-semibold rounded-xl shadow-md disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 ${
                    quoteForm.status === "APPROVED"
                      ? "bg-emerald-600 hover:bg-emerald-700 focus-visible:ring-emerald-500"
                      : "bg-plum-600 hover:bg-plum-700 focus-visible:ring-plum-500"
                  }`}
                >
                  {saving
                    ? "Guardando..."
                    : quoteForm.status === "APPROVED"
                    ? "Guardar y Emitir Factura Final"
                    : editingQuote
                    ? "Actualizar Cotización"
                    : "Guardar Cotización"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE VISTA PREVIA E IMPRESIÓN (COTIZACIÓN / FACTURA) */}
      {viewingQuote && (
        <QuotePreviewModal
          quote={viewingQuote}
          updatingStatus={updatingStatusId === viewingQuote.id}
          errorMessage={feedbackError}
          onClose={() => {
            setViewingQuote(null);
            setFeedbackError(null);
          }}
          onStatusChange={handleQuickStatusChange}
          onEditBeforeInvoice={handleOpenEditForInvoice}
          onInvoiceStatusChange={handleInvoiceStatusChange}
        />
      )}
    </div>
  );
}
