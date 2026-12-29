export type QuoteStatus = "DRAFT" | "SENT" | "APPROVED" | "REJECTED" | "CANCELLED";
export type InvoiceStatus = "GENERATED" | "VOIDED" | "RETURNED";

export interface QuoteItemRecord {
  id: string;
  presentationId?: string | null;
  productName: string;
  sizeLabel?: string | null;
  unitPriceCents: number;
  quantity: number;
  totalCents: number;
}

export interface ConvertedSaleSummary {
  id: string;
  saleDate: string;
  totalCents: number;
  collectedCents: number;
  balanceCents: number;
  paymentMethod: string;
  status: string;
}

export interface QuoteRecord {
  id: string;
  quoteNumber: string;
  quoteDate: string;
  businessName: string;
  businessCity: string;
  businessPhone: string;
  logoDataUrl?: string | null;
  customerId?: string | null;
  customerName: string;
  status: QuoteStatus;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
  notes?: string | null;
  receivedBy?: string | null;
  deliveredBy?: string | null;
  invoiceNumber?: string | null;
  invoicedAt?: string | null;
  invoiceStatus?: InvoiceStatus | null;
  invoiceStatusUpdatedAt?: string | null;
  convertedSaleId?: string | null;
  convertedSale?: ConvertedSaleSummary | null;
  items: QuoteItemRecord[];
}

export const STATUS_META: Record<QuoteStatus, { label: string; className: string }> = {
  DRAFT: {
    label: "Borrador",
    className: "bg-cream-200 text-ink border border-cream-300",
  },
  SENT: {
    label: "Enviada",
    className: "bg-amber-50 text-amber-800 border border-amber-200",
  },
  APPROVED: {
    label: "Aprobada (Factura)",
    className: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  },
  REJECTED: {
    label: "Rechazada",
    className: "bg-rose-50 text-rose-700 border border-rose-200",
  },
  CANCELLED: {
    label: "Cancelada",
    className: "bg-cream-200 text-ink-muted border border-cream-300",
  },
};

export const INVOICE_STATUS_META: Record<
  InvoiceStatus,
  { label: string; shortLabel: string; className: string; badgeClassName: string }
> = {
  GENERATED: {
    label: "Generada",
    shortLabel: "Generada",
    className: "bg-emerald-50 text-emerald-800 border border-emerald-200",
    badgeClassName: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  },
  VOIDED: {
    label: "Anulada",
    shortLabel: "Anulada",
    className: "bg-rose-50 text-rose-800 border border-rose-200",
    badgeClassName: "bg-rose-50 text-rose-700 border border-rose-200",
  },
  RETURNED: {
    label: "Devuelta",
    shortLabel: "Devuelta",
    className: "bg-amber-50 text-amber-800 border border-amber-200",
    badgeClassName: "bg-amber-50 text-amber-800 border border-amber-200",
  },
};

export function getEffectiveInvoiceStatus(quote: {
  convertedSaleId?: string | null;
  invoiceNumber?: string | null;
  invoiceStatus?: string | null;
}): InvoiceStatus | null {
  if (!quote.invoiceNumber && !quote.convertedSaleId) return null;
  if (quote.invoiceStatus === "VOIDED" || quote.invoiceStatus === "RETURNED") {
    return quote.invoiceStatus;
  }
  return "GENERATED";
}

export function formatQuoteDateES(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("es-DO", {
    timeZone: "America/Santo_Domingo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function getPaymentBadge(
  sale?: ConvertedSaleSummary | null,
  invoiceStatus?: InvoiceStatus | null
): {
  label: string;
  className: string;
} {
  if (invoiceStatus === "VOIDED") {
    return {
      label: "Factura anulada",
      className: "bg-rose-50 text-rose-700 border border-rose-200",
    };
  }
  if (invoiceStatus === "RETURNED") {
    return {
      label: "Factura devuelta",
      className: "bg-amber-50 text-amber-800 border border-amber-200",
    };
  }
  if (!sale) {
    return {
      label: "Pendiente de cobro",
      className: "bg-amber-50 text-amber-800 border border-amber-200",
    };
  }
  if (sale.status === "CANCELLED") {
    return {
      label: "Venta anulada",
      className: "bg-rose-50 text-rose-700 border border-rose-200",
    };
  }
  if (sale.balanceCents <= 0) {
    return {
      label: "Pagada",
      className: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    };
  }
  if (sale.collectedCents > 0) {
    return {
      label: "Abono parcial",
      className: "bg-amber-50 text-amber-800 border border-amber-200",
    };
  }
  return {
    label: "Pendiente de cobro",
    className: "bg-amber-50 text-amber-800 border border-amber-200",
  };
}
