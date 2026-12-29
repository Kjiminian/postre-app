import { formatDOP, toSlug } from "@/lib/utils";

export interface SaleItemForTxt {
  productName: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
}

export interface SaleForTxt {
  id: string;
  saleDate: string;
  customerId?: string | null;
  customerName?: string | null;
  customer?: { id: string; name: string } | null;
  saleType: string;
  shippingCents: number;
  discountCents: number;
  productionBatch?: string | null;
  items: SaleItemForTxt[];
  totalCents: number;
  collectedCents: number;
  balanceCents: number;
  sourceQuote?: {
    quoteNumber: string;
    invoiceNumber: string | null;
  } | null;
}

export interface SalesTxtFilterMeta {
  statusLabel?: string;
  batchLabel?: string;
  searchQuery?: string;
  generatedAt?: Date;
}

export interface CustomerProductSummary {
  productName: string;
  saleType: string;
  quantity: number;
  totalCents: number;
}

export interface CustomerSalesSummary {
  customerName: string;
  ordersCount: number;
  commercialOrdersCount: number;
  giftInternalCount: number;
  totalCents: number;
  collectedCents: number;
  balanceCents: number;
  shippingCents: number;
  discountCents: number;
  products: CustomerProductSummary[];
}

export interface AggregatedSalesReport {
  customers: CustomerSalesSummary[];
  globalProducts: CustomerProductSummary[];
  totalOrders: number;
  commercialOrders: number;
  giftInternalOrders: number;
  totalUnits: number;
  totalInvoicedCents: number;
  totalCollectedCents: number;
  totalBalanceCents: number;
}

const CRLF = "\r\n";
const DIVIDER = "============================================================";
const THIN_DIVIDER = "------------------------------------------------------------";

function sanitizeLine(value: string): string {
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim();
}

function formatQty(qty: number): string {
  const rounded = Math.round(qty * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0+$/, "");
}

function formatDateTimeRD(date: Date): string {
  return date.toLocaleString("es-DO", {
    timeZone: "America/Santo_Domingo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function getDateISORD(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santo_Domingo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

function formatSaleTypeTag(saleType: string): string {
  if (saleType === "GIFT") return " [Regalo]";
  if (saleType === "INTERNAL") return " [Consumo]";
  return "";
}

function compareProducts(a: CustomerProductSummary, b: CustomerProductSummary): number {
  if (b.totalCents !== a.totalCents) return b.totalCents - a.totalCents;
  if (b.quantity !== a.quantity) return b.quantity - a.quantity;
  const nameCmp = a.productName.localeCompare(b.productName, "es-DO");
  if (nameCmp !== 0) return nameCmp;
  return a.saleType.localeCompare(b.saleType, "es-DO");
}

function normalizeSaleType(raw: string): string {
  if (raw === "GIFT" || raw === "INTERNAL") return raw;
  return "SALE";
}

function accumulateProduct(
  target: Map<string, CustomerProductSummary>,
  productName: string,
  saleType: string,
  quantity: number,
  lineTotalCents: number
): void {
  const safeName = sanitizeLine(productName) || "Producto sin nombre";
  const key = `${safeName.toLocaleLowerCase("es-DO")}::${saleType}`;
  const current = target.get(key);
  if (current) {
    current.quantity = Math.round((current.quantity + quantity) * 100) / 100;
    current.totalCents += lineTotalCents;
    return;
  }
  target.set(key, {
    productName: safeName,
    saleType,
    quantity: Math.round(quantity * 100) / 100,
    totalCents: lineTotalCents,
  });
}

function formatProductLine(item: CustomerProductSummary): string {
  const tag = formatSaleTypeTag(item.saleType);
  const amountText = item.saleType === "SALE" ? formatDOP(item.totalCents) : formatDOP(0);
  return `  - ${formatQty(item.quantity)}x ${item.productName}${tag} — ${amountText}`;
}

interface CustomerBucket {
  summary: CustomerSalesSummary;
  products: Map<string, CustomerProductSummary>;
}

interface ReportAccumulator {
  customerMap: Map<string, CustomerBucket>;
  globalProductMap: Map<string, CustomerProductSummary>;
  commercialOrders: number;
  giftInternalOrders: number;
  totalUnits: number;
  totalInvoicedCents: number;
  totalCollectedCents: number;
  totalBalanceCents: number;
}

function getOrCreateCustomerBucket(
  customerMap: Map<string, CustomerBucket>,
  customerName: string
): CustomerBucket {
  const key = customerName.toLocaleLowerCase("es-DO");
  const existing = customerMap.get(key);
  if (existing) return existing;
  const created: CustomerBucket = {
    summary: {
      customerName,
      ordersCount: 0,
      commercialOrdersCount: 0,
      giftInternalCount: 0,
      totalCents: 0,
      collectedCents: 0,
      balanceCents: 0,
      shippingCents: 0,
      discountCents: 0,
      products: [],
    },
    products: new Map<string, CustomerProductSummary>(),
  };
  customerMap.set(key, created);
  return created;
}

function applySaleToReport(acc: ReportAccumulator, sale: SaleForTxt): void {
  const rawCustomer = sale.customer?.name || sale.customerName || "";
  const customerName = sanitizeLine(rawCustomer) || "Consumidor Final";
  const saleType = normalizeSaleType(sale.saleType);
  const isCommercial = saleType === "SALE";
  const bucket = getOrCreateCustomerBucket(acc.customerMap, customerName);

  bucket.summary.ordersCount += 1;
  if (isCommercial) {
    acc.commercialOrders += 1;
    bucket.summary.commercialOrdersCount += 1;
    bucket.summary.totalCents += sale.totalCents;
    bucket.summary.collectedCents += sale.collectedCents;
    bucket.summary.balanceCents += sale.balanceCents;
    bucket.summary.shippingCents += sale.shippingCents;
    bucket.summary.discountCents += sale.discountCents;
    acc.totalInvoicedCents += sale.totalCents;
    acc.totalCollectedCents += sale.collectedCents;
    acc.totalBalanceCents += sale.balanceCents;
  } else {
    acc.giftInternalOrders += 1;
    bucket.summary.giftInternalCount += 1;
  }

  for (const item of sale.items) {
    const qty = Number.isFinite(item.quantity) ? item.quantity : 0;
    const lineTotal = isCommercial ? item.totalCents : 0;
    acc.totalUnits = Math.round((acc.totalUnits + qty) * 100) / 100;
    accumulateProduct(bucket.products, item.productName, saleType, qty, lineTotal);
    accumulateProduct(acc.globalProductMap, item.productName, saleType, qty, lineTotal);
  }
}

export function aggregateSalesByCustomer(sales: readonly SaleForTxt[]): AggregatedSalesReport {
  const acc: ReportAccumulator = {
    customerMap: new Map<string, CustomerBucket>(),
    globalProductMap: new Map<string, CustomerProductSummary>(),
    commercialOrders: 0,
    giftInternalOrders: 0,
    totalUnits: 0,
    totalInvoicedCents: 0,
    totalCollectedCents: 0,
    totalBalanceCents: 0,
  };

  for (const sale of sales) {
    applySaleToReport(acc, sale);
  }

  const customers = Array.from(acc.customerMap.values())
    .map(({ summary, products }) => ({
      ...summary,
      products: Array.from(products.values()).sort(compareProducts),
    }))
    .sort((a, b) => {
      if (b.totalCents !== a.totalCents) return b.totalCents - a.totalCents;
      if (b.ordersCount !== a.ordersCount) return b.ordersCount - a.ordersCount;
      return a.customerName.localeCompare(b.customerName, "es-DO");
    });

  return {
    customers,
    globalProducts: Array.from(acc.globalProductMap.values()).sort(compareProducts),
    totalOrders: sales.length,
    commercialOrders: acc.commercialOrders,
    giftInternalOrders: acc.giftInternalOrders,
    totalUnits: acc.totalUnits,
    totalInvoicedCents: acc.totalInvoicedCents,
    totalCollectedCents: acc.totalCollectedCents,
    totalBalanceCents: acc.totalBalanceCents,
  };
}

function buildHeaderLines(report: AggregatedSalesReport, meta: SalesTxtFilterMeta): string[] {
  const generatedAt = meta.generatedAt ?? new Date();
  const statusLabel = sanitizeLine(meta.statusLabel || "Todas");
  const batchLabel = sanitizeLine(meta.batchLabel || "Todas las jornadas");
  const searchQuery = sanitizeLine(meta.searchQuery || "");

  const lines = [
    DIVIDER,
    "K_SWEET - REPORTE DE VENTAS RESUMIDO POR CLIENTE",
    DIVIDER,
    `Generado: ${formatDateTimeRD(generatedAt)} (RD)`,
    `Filtro Estado: ${statusLabel} | Jornada: ${batchLabel}`,
  ];

  if (searchQuery) {
    lines.push(`Filtro Busqueda: ${searchQuery}`);
  }

  const saleWord = report.commercialOrders === 1 ? "venta" : "ventas";
  lines.push(
    `Clientes: ${report.customers.length} | Pedidos: ${report.totalOrders} | Unidades: ${formatQty(report.totalUnits)}`,
    THIN_DIVIDER,
    "RESUMEN GENERAL",
    `Total Facturado (${report.commercialOrders} ${saleWord}): ${formatDOP(report.totalInvoicedCents)}`,
    `Total Cobrado: ${formatDOP(report.totalCollectedCents)}`,
    `Saldo Pendiente: ${formatDOP(report.totalBalanceCents)}`
  );

  if (report.giftInternalOrders > 0) {
    lines.push(`Regalos / Consumo Interno (no facturados): ${report.giftInternalOrders}`);
  }

  return lines;
}

function buildCustomerSectionLines(customer: CustomerSalesSummary, index: number): string[] {
  const orderWord = customer.ordersCount === 1 ? "pedido" : "pedidos";
  const lines = [
    `${index + 1}. ${customer.customerName} (${customer.ordersCount} ${orderWord})`,
    `   Total: ${formatDOP(customer.totalCents)} | Cobrado: ${formatDOP(customer.collectedCents)} | Saldo: ${formatDOP(customer.balanceCents)}`,
  ];

  const adjustments: string[] = [];
  if (customer.shippingCents > 0) adjustments.push(`Envios: +${formatDOP(customer.shippingCents)}`);
  if (customer.discountCents > 0) adjustments.push(`Descuentos: -${formatDOP(customer.discountCents)}`);
  if (customer.giftInternalCount > 0) {
    adjustments.push(`Regalos/Consumo: ${customer.giftInternalCount}`);
  }
  if (adjustments.length > 0) {
    lines.push(`   ${adjustments.join(" | ")}`);
  }

  if (customer.products.length === 0) {
    lines.push("  - Sin productos registrados");
  } else {
    for (const product of customer.products) {
      lines.push(formatProductLine(product));
    }
  }

  return lines;
}

export function formatSalesSummaryByCustomerTxt(
  sales: readonly SaleForTxt[],
  meta: SalesTxtFilterMeta = {}
): string {
  const report = aggregateSalesByCustomer(sales);
  const lines = buildHeaderLines(report, meta);

  lines.push("", THIN_DIVIDER, "DETALLE RESUMIDO POR CLIENTE", THIN_DIVIDER);

  if (report.customers.length === 0) {
    lines.push("No hay ventas para los filtros seleccionados.");
    return lines.join(CRLF) + CRLF;
  }

  report.customers.forEach((customer, idx) => {
    lines.push(...buildCustomerSectionLines(customer, idx), "");
  });

  lines.push(THIN_DIVIDER, "RESUMEN GENERAL DE PRODUCTOS", THIN_DIVIDER);
  for (const product of report.globalProducts) {
    lines.push(formatProductLine(product));
  }

  lines.push(DIVIDER);
  return lines.join(CRLF) + CRLF;
}

export function buildSalesTxtFilename(meta?: {
  batchFilter?: string;
  statusFilter?: string;
  date?: Date;
}): string {
  const dateStr = getDateISORD(meta?.date ?? new Date());
  const parts = ["ksweet_ventas_por_cliente"];

  if (meta?.batchFilter && meta.batchFilter !== "ALL") {
    const slug = toSlug(sanitizeLine(meta.batchFilter)).slice(0, 32);
    if (slug) parts.push(slug);
  }

  parts.push(dateStr);
  return `${parts.join("_")}.txt`;
}
