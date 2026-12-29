"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  ShoppingCart,
  Plus,
  Search,
  AlertCircle,
  X,
  CreditCard,
  RefreshCw,
  Edit2,
  Trash2,
  Gift,
  Truck,
  Tag,
  AlertTriangle,
  FileText,
  Check,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { formatDOP } from "@/lib/utils";
import {
  buildSalesTxtFilename,
  formatSalesSummaryByCustomerTxt,
} from "@/lib/services/sales-txt-export";

interface PaymentItem {
  id: string;
  amountCents: number;
  method: string;
  reference?: string | null;
  paidAt: string;
}

interface SaleItemData {
  id: string;
  recipeId?: string | null;
  presentationId?: string | null;
  productName: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
  unitCostCents: number;
  totalCostCents: number;
  notes?: string | null;
}

interface SaleData {
  id: string;
  saleDate: string;
  customerId?: string | null;
  customerName?: string | null;
  customer?: { id: string; name: string } | null;
  saleType: string;
  shippingCents: number;
  discountCents: number;
  productionBatch?: string | null;
  reviewFlag: boolean;
  items: SaleItemData[];
  payments: PaymentItem[];
  totalCents: number;
  collectedCents: number;
  balanceCents: number;
  totalCostCents: number;
  paymentMethod: string;
  status: string;
  notes?: string | null;
  sourceQuote?: {
    id: string;
    quoteNumber: string;
    invoiceNumber: string | null;
  } | null;
}

interface PresentationOption {
  id: string;
  recipeId: string;
  name: string;
  recipeName: string;
  finalPriceCents: number;
  totalCostCents: number;
}

interface CustomerOption {
  id: string;
  name: string;
}

interface CartLine {
  presentationId: string;
  recipeId?: string | null;
  productName: string;
  quantity: number;
  unitPriceDOP: number;
  unitCostDOP: number;
}

export default function VentasPage() {
  const [sales, setSales] = useState<SaleData[]>([]);
  const [presentations, setPresentations] = useState<PresentationOption[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [batchFilter, setBatchFilter] = useState<string>("ALL");
  const [page, setPage] = useState<number>(1);
  const PAGE_SIZE = 40;

  const [isSaleModalOpen, setIsSaleModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<SaleData | null>(null);
  const [saleError, setSaleError] = useState<string | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedSaleForPayment, setSelectedSaleForPayment] = useState<SaleData | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [txtExported, setTxtExported] = useState(false);
  const exportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (exportTimerRef.current) clearTimeout(exportTimerRef.current);
    };
  }, []);

  // Formulario de Venta (Crear / Editar)
  const [saleForm, setSaleForm] = useState({
    customerId: "",
    newCustomerName: "",
    saleDate: new Date().toISOString().split("T")[0],
    saleType: "SALE" as "SALE" | "GIFT" | "INTERNAL",
    shippingDOP: 0,
    discountDOP: 0,
    productionBatch: "",
    collectedDOP: 0,
    paymentMethod: "EFECTIVO",
    notes: "",
  });
  const [cartItems, setCartItems] = useState<CartLine[]>([]);
  const [presSearch, setPresSearch] = useState("");
  const [selectedPresToAdd, setSelectedPresToAdd] = useState("");

  // Formulario de Abono
  const [paymentForm, setPaymentForm] = useState({
    amountDOP: 0,
    method: "EFECTIVO",
    reference: "",
    notes: "",
  });

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [resSales, resPres, resCust] = await Promise.all([
        fetch("/api/ventas?status=ACTIVE"),
        fetch("/api/presentaciones?includeInactive=false"),
        fetch("/api/clientes"),
      ]);

      if (!resSales.ok || !resPres.ok || !resCust.ok) {
        throw new Error("No se pudieron cargar los datos de ventas");
      }

      const dataSales = await resSales.json();
      const dataPres = await resPres.json();
      const dataCust = await resCust.json();

      if (dataSales.success) setSales(dataSales.data);
      else throw new Error(dataSales.error || "Error cargando ventas");

      if (dataPres.success) setPresentations(dataPres.data);
      else throw new Error(dataPres.error || "Error cargando catálogo");

      if (dataCust.success) setCustomers(dataCust.data);
      else throw new Error(dataCust.error || "Error cargando clientes");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al cargar las ventas");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Lista única de jornadas / producciones
  const batches = useMemo(() => {
    const set = new Set<string>();
    sales.forEach((s) => {
      if (s.productionBatch) set.add(s.productionBatch);
    });
    return Array.from(set);
  }, [sales]);

  // Métricas diferenciando ventas reales de regalos/consumo
  const regularSales = sales.filter((s) => s.saleType === "SALE");
  const giftOrInternal = sales.filter((s) => s.saleType === "GIFT" || s.saleType === "INTERNAL");
  const totalInvoicedCents = regularSales.reduce((acc, s) => acc + s.totalCents, 0);
  const totalCollectedCents = regularSales.reduce((acc, s) => acc + s.collectedCents, 0);
  const totalBalanceCents = regularSales.reduce((acc, s) => acc + s.balanceCents, 0);
  const totalCostCents = sales.reduce((acc, s) => acc + s.totalCostCents, 0);
  const giftCostCents = giftOrInternal.reduce((acc, s) => acc + s.totalCostCents, 0);

  // Filtrado
  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      const custName = s.customer?.name || s.customerName || "Consumidor Final";
      const itemNames = s.items.map((i) => i.productName).join(" ");
      const batchName = s.productionBatch || "";
      const matchesSearch =
        custName.toLowerCase().includes(search.toLowerCase()) ||
        itemNames.toLowerCase().includes(search.toLowerCase()) ||
        batchName.toLowerCase().includes(search.toLowerCase()) ||
        s.id.toLowerCase().includes(search.toLowerCase());

      if (!matchesSearch) return false;
      if (batchFilter !== "ALL" && s.productionBatch !== batchFilter) return false;

      if (statusFilter === "PAID") return s.saleType === "SALE" && s.balanceCents === 0;
      if (statusFilter === "PARTIAL") return s.saleType === "SALE" && s.collectedCents > 0 && s.balanceCents > 0;
      if (statusFilter === "PENDING") return s.saleType === "SALE" && s.balanceCents > 0;
      if (statusFilter === "GIFT_INTERNAL") return s.saleType === "GIFT" || s.saleType === "INTERNAL";
      if (statusFilter === "REVIEW") return s.reviewFlag;

      return true;
    });
  }, [sales, search, statusFilter, batchFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredSales.length / PAGE_SIZE));
  const paginatedSales = filteredSales.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, batchFilter]);

  const filteredPresOptions = useMemo(() => {
    if (!presSearch.trim()) return presentations;
    const q = presSearch.toLowerCase();
    return presentations.filter(
      (p) => p.name.toLowerCase().includes(q) || p.recipeName.toLowerCase().includes(q)
    );
  }, [presentations, presSearch]);

  const cartSubtotalDOP = cartItems.reduce((s, i) => s + i.quantity * i.unitPriceDOP, 0);
  const cartNetTotalDOP =
    saleForm.saleType === "SALE"
      ? Math.max(0, cartSubtotalDOP + saleForm.shippingDOP - saleForm.discountDOP)
      : 0;

  // Abrir Modal Nueva Venta
  const handleOpenNewSale = () => {
    setSaleError(null);
    setEditingSale(null);
    setPresSearch("");
    const first = presentations[0];
    const initialItems: CartLine[] = first
      ? [
          {
            presentationId: first.id,
            recipeId: first.recipeId,
            productName: `${first.recipeName} — ${first.name}`,
            quantity: 1,
            unitPriceDOP: first.finalPriceCents / 100,
            unitCostDOP: first.totalCostCents / 100,
          },
        ]
      : [];
    setCartItems(initialItems);
    setSelectedPresToAdd(first?.id || "");
    setSaleForm({
      customerId: "",
      newCustomerName: "",
      saleDate: new Date().toISOString().split("T")[0],
      saleType: "SALE",
      shippingDOP: 0,
      discountDOP: 0,
      productionBatch: "",
      collectedDOP: initialItems[0]?.unitPriceDOP || 0,
      paymentMethod: "EFECTIVO",
      notes: "",
    });
    setIsSaleModalOpen(true);
  };

  // Abrir Modal Editar Venta
  const handleOpenEditSale = (sale: SaleData) => {
    setSaleError(null);
    setEditingSale(sale);
    setPresSearch("");
    setCartItems(
      sale.items.map((it) => ({
        presentationId: it.presentationId || "",
        recipeId: it.recipeId || null,
        productName: it.productName,
        quantity: it.quantity,
        unitPriceDOP: it.unitPriceCents / 100,
        unitCostDOP: it.unitCostCents / 100,
      }))
    );
    setSaleForm({
      customerId: sale.customerId || "",
      newCustomerName: sale.customer?.name || sale.customerName || "",
      saleDate: new Date(sale.saleDate).toISOString().split("T")[0],
      saleType: (sale.saleType as "SALE" | "GIFT" | "INTERNAL") || "SALE",
      shippingDOP: sale.shippingCents / 100,
      discountDOP: sale.discountCents / 100,
      productionBatch: sale.productionBatch || "",
      collectedDOP: sale.collectedCents / 100,
      paymentMethod: sale.paymentMethod || "EFECTIVO",
      notes: sale.notes || "",
    });
    setIsSaleModalOpen(true);
  };

  const handleAddCartLine = () => {
    const pres = presentations.find((p) => p.id === selectedPresToAdd);
    if (!pres) return;
    setCartItems((prev) => [
      ...prev,
      {
        presentationId: pres.id,
        recipeId: pres.recipeId,
        productName: `${pres.recipeName} — ${pres.name}`,
        quantity: 1,
        unitPriceDOP: pres.finalPriceCents / 100,
        unitCostDOP: pres.totalCostCents / 100,
      },
    ]);
  };

  const handleSaveSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaleError(null);
    if (cartItems.length === 0) {
      setSaleError("Agrega al menos un producto al pedido.");
      return;
    }

    try {
      const payload = {
        ...(editingSale && { id: editingSale.id }),
        customerId: saleForm.customerId || null,
        customerName: !saleForm.customerId ? saleForm.newCustomerName || "Consumidor Final" : undefined,
        saleDate: saleForm.saleDate,
        saleType: saleForm.saleType,
        shippingCents: Math.round(Number(saleForm.shippingDOP) * 100),
        discountCents: Math.round(Number(saleForm.discountDOP) * 100),
        productionBatch: saleForm.productionBatch || null,
        paymentMethod: saleForm.paymentMethod,
        collectedCents: Math.round(Number(saleForm.collectedDOP) * 100),
        notes: saleForm.notes,
        items: cartItems.map((line) => ({
          presentationId: line.presentationId || null,
          recipeId: line.recipeId || null,
          productName: line.productName,
          quantity: Number(line.quantity) || 1,
          unitPriceCents: Math.round(Number(line.unitPriceDOP) * 100),
          unitCostCents: Math.round(Number(line.unitCostDOP) * 100),
        })),
      };

      const res = await fetch("/api/ventas", {
        method: editingSale ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Error al guardar venta");
      }

      setIsSaleModalOpen(false);
      loadData();
    } catch (err: unknown) {
      setSaleError(err instanceof Error ? err.message : "Error al guardar venta");
    }
  };

  const handleOpenPaymentModal = (sale: SaleData) => {
    setPaymentError(null);
    setSelectedSaleForPayment(sale);
    setPaymentForm({
      amountDOP: sale.balanceCents / 100,
      method: "EFECTIVO",
      reference: "",
      notes: "",
    });
    setIsPaymentModalOpen(true);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSaleForPayment) return;
    setPaymentError(null);
    try {
      const payload = {
        saleId: selectedSaleForPayment.id,
        amountCents: Math.round(Number(paymentForm.amountDOP) * 100),
        method: paymentForm.method,
        reference: paymentForm.reference,
        notes: paymentForm.notes,
      };

      const res = await fetch("/api/abonos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Error al registrar abono");
      }

      setIsPaymentModalOpen(false);
      loadData();
    } catch (err: unknown) {
      setPaymentError(err instanceof Error ? err.message : "Error al registrar abono");
    }
  };

  const handleExportTxt = () => {
    if (filteredSales.length === 0) return;
    const statusLabels: Record<string, string> = {
      ALL: "Todas",
      PAID: "Pagadas",
      PARTIAL: "Abono Parcial",
      PENDING: "Pendientes",
      GIFT_INTERNAL: "Regalos / Consumo",
      REVIEW: "Por Revisar",
    };
    const content = formatSalesSummaryByCustomerTxt(filteredSales, {
      statusLabel: statusLabels[statusFilter] ?? "Todas",
      batchLabel: batchFilter === "ALL" ? "Todas las jornadas" : batchFilter,
      searchQuery: search,
    });
    const filename = buildSalesTxtFilename({ batchFilter, statusFilter });
    const blob = new Blob(["\uFEFF" + content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    setTxtExported(true);
    if (exportTimerRef.current) clearTimeout(exportTimerRef.current);
    exportTimerRef.current = setTimeout(() => setTxtExported(false), 2500);
  };

  return (
    <div className="min-h-screen bg-cream-100 pb-16">
      <Header
        title="Ventas & Cobranzas"
        subtitle="Historial completo K_Sweet • Carrito multi-producto, envíos, descuentos, regalos y abonos"
      />

      <div className="p-8 max-w-7xl mx-auto space-y-6">
        {/* Métricas Principales */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 tabular-nums">
          <div className="p-4 bg-white rounded-2xl border border-cream-300 shadow-card">
            <span className="text-[11px] font-semibold text-ink-light block">Total Facturado ({regularSales.length})</span>
            <span className="text-lg font-bold text-ink">{formatDOP(totalInvoicedCents)}</span>
          </div>

          <div className="p-4 bg-white rounded-2xl border border-cream-300 shadow-card">
            <span className="text-[11px] font-semibold text-ink-light block">Total Cobrado</span>
            <span className="text-lg font-bold text-emerald-600">{formatDOP(totalCollectedCents)}</span>
          </div>

          <div className="p-4 bg-white rounded-2xl border border-cream-300 shadow-card">
            <span className="text-[11px] font-semibold text-ink-light block">Saldo Pendiente</span>
            <span className="text-lg font-bold text-amber-600">{formatDOP(totalBalanceCents)}</span>
          </div>

          <div className="p-4 bg-white rounded-2xl border border-cream-300 shadow-card">
            <span className="text-[11px] font-semibold text-ink-light block">Costo de Ventas (COGS)</span>
            <span className="text-lg font-bold text-plum-600">{formatDOP(totalCostCents)}</span>
          </div>

          <div className="p-4 bg-white rounded-2xl border border-cream-300 shadow-card">
            <span className="text-[11px] font-semibold text-ink-light block">
              Regalos / Consumo ({giftOrInternal.length})
            </span>
            <span className="text-lg font-bold text-ink-light">{formatDOP(giftCostCents)}</span>
          </div>
        </div>

        {/* Barra de Filtros y Búsqueda */}
        <div className="flex flex-col gap-3 bg-white p-4 rounded-2xl border border-cream-300 shadow-card">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-ink-light absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar por cliente, producto o jornada..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-cream-100 border border-cream-300 rounded-xl text-xs focus:outline-none focus:border-plum-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
                className="px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl text-xs max-w-[260px]"
              >
                <option value="ALL">Todas las jornadas ({batches.length})</option>
                {batches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <button
                onClick={loadData}
                className="p-2 text-ink-light hover:text-plum-600 hover:bg-cream-100 rounded-xl transition-all"
                title="Recargar"
              >
                <RefreshCw className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={handleExportTxt}
                disabled={loading || filteredSales.length === 0}
                title="Exportar archivo TXT con las ventas visibles resumidas por cliente"
                aria-label="Exportar TXT de ventas resumidas por cliente"
                className="flex items-center gap-2 border border-plum-300 bg-white hover:bg-plum-50 text-plum-700 text-xs font-semibold px-3.5 py-2.5 rounded-xl transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-white"
              >
                {txtExported ? <Check className="w-4 h-4 text-emerald-600" /> : <FileText className="w-4 h-4" />}
                {txtExported ? "TXT generado" : "Exportar TXT"}
              </button>

              <button
                onClick={handleOpenNewSale}
                className="flex items-center gap-2 bg-plum-600 hover:bg-plum-700 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-md transition-all active:scale-95"
              >
                <Plus className="w-4 h-4" />
                Nueva Venta
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-cream-200 p-1 rounded-xl text-xs font-semibold w-fit">
            {[
              { id: "ALL", label: `Todas (${sales.length})` },
              { id: "PAID", label: "Pagadas" },
              { id: "PARTIAL", label: "Abono Parcial" },
              { id: "PENDING", label: `Pendientes (${regularSales.filter((s) => s.balanceCents > 0).length})` },
              { id: "GIFT_INTERNAL", label: `Regalos / Consumo (${giftOrInternal.length})` },
              { id: "REVIEW", label: `Por Revisar (${sales.filter((s) => s.reviewFlag).length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  statusFilter === tab.id ? "bg-white text-plum-600 shadow-sm" : "text-ink-light hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* TABLA DE VENTAS CON 4 ESTADOS */}
        {loading ? (
          <div className="bg-white rounded-3xl p-6 border border-cream-300 shadow-card space-y-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-14 bg-cream-200 rounded-2xl animate-pulse"></div>
            ))}
          </div>
        ) : error ? (
          <div className="p-8 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-3">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
            <h3 className="text-base font-bold text-rose-800">Error al cargar ventas</h3>
            <p className="text-xs text-rose-600">{error}</p>
            <button
              onClick={loadData}
              className="px-4 py-2 bg-rose-600 text-white text-xs font-semibold rounded-xl hover:bg-rose-700"
            >
              Reintentar
            </button>
          </div>
        ) : filteredSales.length === 0 ? (
          <div className="p-12 bg-white border border-cream-300 rounded-2xl text-center space-y-3">
            <ShoppingCart className="w-12 h-12 text-cream-300 mx-auto" />
            <h3 className="text-base font-bold text-ink">No hay ventas que coincidan</h3>
            <p className="text-xs text-ink-light">
              Prueba cambiando los filtros activos o registra una nueva venta.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                onClick={() => {
                  setSearch("");
                  setStatusFilter("ALL");
                  setBatchFilter("ALL");
                }}
                className="px-3.5 py-2 border border-cream-300 rounded-xl text-xs font-semibold text-ink hover:bg-cream-100"
              >
                Limpiar filtros
              </button>
              <button
                onClick={handleOpenNewSale}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-plum-600 hover:bg-plum-700 text-white rounded-xl text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" /> Nueva Venta
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-3xl border border-cream-300 shadow-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-cream-200 bg-cream-50 text-ink-light font-bold">
                    <th className="py-3 px-4">Fecha / Jornada</th>
                    <th className="py-3 px-4">Cliente</th>
                    <th className="py-3 px-4">Presentación / Productos</th>
                    <th className="py-3 px-4">Total</th>
                    <th className="py-3 px-4">Cobrado</th>
                    <th className="py-3 px-4">Saldo</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {paginatedSales.map((sale) => {
                    const isPaid = sale.saleType === "SALE" && sale.balanceCents === 0;
                    const isPartial = sale.saleType === "SALE" && sale.collectedCents > 0 && sale.balanceCents > 0;
                    const isGift = sale.saleType === "GIFT";
                    const isInternal = sale.saleType === "INTERNAL";

                    return (
                      <tr key={sale.id} className="hover:bg-cream-50 transition-colors">
                        <td className="py-3.5 px-4">
                          <span className="font-bold text-ink block">
                            {new Date(sale.saleDate).toLocaleDateString("es-DO")}
                          </span>
                          {sale.productionBatch && (
                            <span className="text-[10px] text-ink-light block truncate max-w-[160px]" title={sale.productionBatch}>
                              {sale.productionBatch}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="font-semibold text-ink block">
                            {sale.customer?.name || sale.customerName || "Consumidor Final"}
                          </span>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {sale.sourceQuote?.invoiceNumber && (
                              <span
                                title={`Origen: ${sale.sourceQuote.quoteNumber}`}
                                aria-label={`Factura ${sale.sourceQuote.invoiceNumber} desde cotización ${sale.sourceQuote.quoteNumber}`}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold"
                              >
                                {sale.sourceQuote.invoiceNumber}
                              </span>
                            )}
                            {isGift && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[10px] font-bold">
                                <Gift className="w-2.5 h-2.5" /> Regalo
                              </span>
                            )}
                            {isInternal && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                                Consumo
                              </span>
                            )}
                            {sale.shippingCents > 0 && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 text-[10px] font-semibold">
                                <Truck className="w-2.5 h-2.5" /> +{formatDOP(sale.shippingCents)}
                              </span>
                            )}
                            {sale.discountCents > 0 && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-semibold">
                                <Tag className="w-2.5 h-2.5" /> -{formatDOP(sale.discountCents)}
                              </span>
                            )}
                            {sale.reviewFlag && (
                              <span
                                title={sale.notes || "Requiere revisión del Excel"}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold"
                              >
                                <AlertTriangle className="w-2.5 h-2.5" /> Revisar
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="space-y-1">
                            {sale.items.map((it) => (
                              <div key={it.id}>
                                <span className="font-medium text-ink block">
                                  {it.quantity}x {it.productName}
                                </span>
                                <span className="text-[10px] text-ink-light">
                                  a {formatDOP(it.unitPriceCents)} c/u
                                </span>
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-ink">
                          {formatDOP(sale.totalCents)}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-emerald-600">
                          {formatDOP(sale.collectedCents)}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-amber-600">
                          {sale.balanceCents > 0 ? formatDOP(sale.balanceCents) : "RD$ 0.00"}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                              isGift || isInternal
                                ? "bg-purple-50 text-purple-700 border border-purple-200"
                                : isPaid
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : isPartial
                                ? "bg-amber-50 text-amber-700 border border-amber-200"
                                : "bg-rose-50 text-rose-700 border border-rose-200"
                            }`}
                          >
                            {isGift ? "Regalo" : isInternal ? "Consumo" : isPaid ? "Pagado" : isPartial ? "Parcial" : "Pendiente"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {sale.saleType === "SALE" && sale.balanceCents > 0 && (
                              <button
                                onClick={() => handleOpenPaymentModal(sale)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-cream-200 hover:bg-emerald-100 text-emerald-700 font-semibold rounded-lg transition-all"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                Abonar
                              </button>
                            )}
                            <button
                              onClick={() => handleOpenEditSale(sale)}
                              title="Editar venta"
                              className="p-1.5 text-ink-light hover:text-plum-600 hover:bg-cream-200 rounded-lg transition-all"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Paginación */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 bg-cream-50 border-t border-cream-200 text-xs">
                <span className="text-ink-light">
                  Mostrando {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filteredSales.length)} de{" "}
                  {filteredSales.length} registros
                </span>
                <div className="flex items-center gap-2">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-cream-300 bg-white disabled:opacity-40 font-semibold"
                  >
                    Anterior
                  </button>
                  <span className="font-bold text-ink">
                    Página {page} de {totalPages}
                  </span>
                  <button
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1 rounded-lg border border-cream-300 bg-white disabled:opacity-40 font-semibold"
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODAL CREAR / EDITAR VENTA CON CARRITO MULTI-PRODUCTO */}
      {isSaleModalOpen && (
        <div className="fixed inset-0 bg-ink/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl border border-cream-300 space-y-5">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <h3 className="text-base font-bold text-ink flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-plum-600" />
                {editingSale ? "Editar Pedido / Venta" : "Registrar Nueva Venta"}
              </h3>
              <button
                onClick={() => setIsSaleModalOpen(false)}
                className="text-ink-light hover:text-ink p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSale} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-ink">Fecha *</label>
                  <input
                    type="date"
                    required
                    value={saleForm.saleDate}
                    onChange={(e) => setSaleForm({ ...saleForm, saleDate: e.target.value })}
                    className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-ink">Tipo de Movimiento</label>
                  <select
                    value={saleForm.saleType}
                    onChange={(e) =>
                      setSaleForm({ ...saleForm, saleType: e.target.value as "SALE" | "GIFT" | "INTERNAL" })
                    }
                    className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                  >
                    <option value="SALE">Venta Comercial</option>
                    <option value="GIFT">Regalo / Cortesía</option>
                    <option value="INTERNAL">Consumo Interno</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-ink">Cliente Registrado</label>
                  <select
                    value={saleForm.customerId}
                    onChange={(e) => setSaleForm({ ...saleForm, customerId: e.target.value })}
                    className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                  >
                    <option value="">-- Escribir nombre nuevo --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {!saleForm.customerId && (
                  <div className="space-y-1">
                    <label className="font-bold text-ink">Nombre del Cliente</label>
                    <input
                      type="text"
                      placeholder="Ej. María Fernández"
                      value={saleForm.newCustomerName}
                      onChange={(e) => setSaleForm({ ...saleForm, newCustomerName: e.target.value })}
                      className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-bold text-ink">Jornada de Producción (Opcional)</label>
                  <input
                    type="text"
                    placeholder="Ej. Producción Viernes 06/03/2026"
                    value={saleForm.productionBatch}
                    onChange={(e) => setSaleForm({ ...saleForm, productionBatch: e.target.value })}
                    className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Carrito Multi-Producto */}
              <div className="p-4 rounded-2xl border border-cream-300 bg-cream-50/70 space-y-3">
                <h4 className="font-bold text-ink">Productos / Presentaciones del Pedido ({cartItems.length})</h4>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    placeholder="Filtrar presentación..."
                    value={presSearch}
                    onChange={(e) => setPresSearch(e.target.value)}
                    className="sm:w-44 px-2.5 py-1.5 bg-white border border-cream-300 rounded-lg"
                  />
                  <select
                    value={selectedPresToAdd}
                    onChange={(e) => setSelectedPresToAdd(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 bg-white border border-cream-300 rounded-lg"
                  >
                    <option value="">-- Seleccionar presentación --</option>
                    {filteredPresOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.recipeName} — {p.name} ({formatDOP(p.finalPriceCents)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddCartLine}
                    className="px-3 py-1.5 bg-plum-600 text-white rounded-lg font-semibold hover:bg-plum-700"
                  >
                    + Agregar
                  </button>
                </div>

                <div className="space-y-2">
                  {cartItems.map((line, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded-xl border border-cream-200">
                      <span className="col-span-6 font-medium text-ink truncate" title={line.productName}>
                        {line.productName}
                      </span>
                      <input
                        type="number"
                        step="any"
                        min="0.1"
                        value={line.quantity}
                        onChange={(e) => {
                          const next = [...cartItems];
                          next[idx] = { ...next[idx], quantity: parseFloat(e.target.value) || 1 };
                          setCartItems(next);
                        }}
                        className="col-span-2 px-2 py-1 bg-cream-50 border border-cream-200 rounded-lg"
                        title="Cantidad"
                      />
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={line.unitPriceDOP}
                        onChange={(e) => {
                          const next = [...cartItems];
                          next[idx] = { ...next[idx], unitPriceDOP: parseFloat(e.target.value) || 0 };
                          setCartItems(next);
                        }}
                        className="col-span-3 px-2 py-1 bg-cream-50 border border-cream-200 rounded-lg font-semibold text-plum-700"
                        title="Precio unitario RD$"
                      />
                      <button
                        type="button"
                        onClick={() => setCartItems(cartItems.filter((_, i) => i !== idx))}
                        className="col-span-1 text-rose-500 hover:text-rose-700 flex justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Envío, Descuento y Pago Inicial */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-ink">Envío (RD$)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    disabled={saleForm.saleType !== "SALE"}
                    value={saleForm.shippingDOP}
                    onChange={(e) => setSaleForm({ ...saleForm, shippingDOP: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-ink">Descuento (RD$)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    disabled={saleForm.saleType !== "SALE"}
                    value={saleForm.discountDOP}
                    onChange={(e) => setSaleForm({ ...saleForm, discountDOP: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl"
                  />
                </div>

                {!editingSale && (
                  <>
                    <div className="space-y-1">
                      <label className="font-bold text-ink">Cobro Hoy (RD$)</label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        disabled={saleForm.saleType !== "SALE"}
                        value={saleForm.collectedDOP}
                        onChange={(e) => setSaleForm({ ...saleForm, collectedDOP: parseFloat(e.target.value) || 0 })}
                        className="w-full px-3 py-2 bg-cream-100 border border-cream-300 font-bold text-emerald-700 rounded-xl"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-ink">Método</label>
                      <select
                        value={saleForm.paymentMethod}
                        onChange={(e) => setSaleForm({ ...saleForm, paymentMethod: e.target.value })}
                        className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl"
                      >
                        <option value="EFECTIVO">Efectivo</option>
                        <option value="TRANSFERENCIA">Transferencia</option>
                        <option value="TARJETA">Tarjeta</option>
                      </select>
                    </div>
                  </>
                )}
              </div>

              <div className="space-y-1">
                <label className="font-bold text-ink">Notas</label>
                <input
                  type="text"
                  value={saleForm.notes}
                  onChange={(e) => setSaleForm({ ...saleForm, notes: e.target.value })}
                  className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl"
                  placeholder="Observaciones de entrega o pago..."
                />
              </div>

              <div className="p-3 bg-cream-100 rounded-xl border border-cream-200 flex flex-wrap justify-between gap-2 text-xs font-bold tabular-nums">
                <span>Subtotal Productos: {formatDOP(Math.round(cartSubtotalDOP * 100))}</span>
                <span className="text-plum-700">Total Neto: {formatDOP(Math.round(cartNetTotalDOP * 100))}</span>
                {!editingSale && (
                  <span className="text-amber-600">
                    Saldo Pendiente: {formatDOP(Math.round(Math.max(0, cartNetTotalDOP - saleForm.collectedDOP) * 100))}
                  </span>
                )}
              </div>

              {saleError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {saleError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-cream-200">
                <button
                  type="button"
                  onClick={() => setIsSaleModalOpen(false)}
                  className="px-4 py-2 border border-cream-300 rounded-xl text-ink font-semibold hover:bg-cream-200 transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-plum-600 hover:bg-plum-700 text-white font-semibold rounded-xl shadow-md transition-all"
                >
                  {editingSale ? "Guardar Cambios" : "Confirmar Venta"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL REGISTRAR ABONO */}
      {isPaymentModalOpen && selectedSaleForPayment && (
        <div className="fixed inset-0 bg-ink/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-cream-300 space-y-5">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-ink">Registrar Abono o Cobro</h3>
                <p className="text-xs text-ink-light">
                  Venta: {selectedSaleForPayment.customer?.name || selectedSaleForPayment.customerName || "Consumidor Final"}
                </p>
              </div>
              <button
                onClick={() => setIsPaymentModalOpen(false)}
                className="text-ink-light hover:text-ink p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePayment} className="space-y-4 text-xs">
              <div className="p-3 bg-cream-100 rounded-xl border border-cream-200 flex justify-between">
                <span>Saldo Pendiente Actual:</span>
                <span className="font-bold text-amber-600">
                  {formatDOP(selectedSaleForPayment.balanceCents)}
                </span>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-ink">Monto a Cobrar (RD$) *</label>
                <input
                  type="number"
                  step="any"
                  min="1"
                  max={selectedSaleForPayment.balanceCents / 100}
                  required
                  value={paymentForm.amountDOP}
                  onChange={(e) =>
                    setPaymentForm({ ...paymentForm, amountDOP: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 bg-cream-100 border border-cream-300 font-bold text-emerald-600 rounded-xl focus:border-plum-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-ink">Método de Pago</label>
                <select
                  value={paymentForm.method}
                  onChange={(e) => setPaymentForm({ ...paymentForm, method: e.target.value })}
                  className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                >
                  <option value="EFECTIVO">Efectivo en Caja</option>
                  <option value="TRANSFERENCIA">Transferencia Bancaria</option>
                  <option value="TARJETA">Tarjeta de Débito/Crédito</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-ink">Referencia / Comprobante (Opcional)</label>
                <input
                  type="text"
                  placeholder="Ej. Transf #189382 Banco Popular"
                  value={paymentForm.reference}
                  onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })}
                  className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                />
              </div>

              {paymentError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {paymentError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-cream-200">
                <button
                  type="button"
                  onClick={() => setIsPaymentModalOpen(false)}
                  className="px-4 py-2 border border-cream-300 rounded-xl text-ink font-semibold hover:bg-cream-200 transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl shadow-md transition-all"
                >
                  Guardar Abono
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
