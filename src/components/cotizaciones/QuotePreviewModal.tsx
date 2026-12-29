"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Ban, CheckCircle2, Edit2, ExternalLink, Printer, X } from "lucide-react";
import { formatDOP } from "@/lib/utils";
import {
  INVOICE_STATUS_META,
  InvoiceStatus,
  QuoteRecord,
  QuoteStatus,
  STATUS_META,
  formatQuoteDateES,
  getEffectiveInvoiceStatus,
  getPaymentBadge,
} from "./types";

interface QuotePreviewModalProps {
  quote: QuoteRecord;
  updatingStatus: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onStatusChange: (quoteId: string, nextStatus: QuoteStatus) => Promise<void>;
  onEditBeforeInvoice: (quote: QuoteRecord) => void;
  onInvoiceStatusChange: (quoteId: string, nextInvoiceStatus: InvoiceStatus) => Promise<void>;
}

export function QuotePreviewModal({
  quote,
  updatingStatus,
  errorMessage,
  onClose,
  onStatusChange,
  onEditBeforeInvoice,
  onInvoiceStatusChange,
}: QuotePreviewModalProps) {
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [pendingInvoiceStatus, setPendingInvoiceStatus] = useState<InvoiceStatus | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !updatingStatus) onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, updatingStatus]);

  const isInvoice = quote.status === "APPROVED" && Boolean(quote.invoiceNumber);
  const invoiceStatus = isInvoice ? getEffectiveInvoiceStatus(quote) ?? "GENERATED" : null;
  const invoiceStatusMeta = invoiceStatus ? INVOICE_STATUS_META[invoiceStatus] : null;
  const paymentBadge = isInvoice ? getPaymentBadge(quote.convertedSale, invoiceStatus) : null;
  const documentDate = isInvoice && quote.invoicedAt ? quote.invoicedAt : quote.quoteDate;
  const hasCollectedPayments = (quote.convertedSale?.collectedCents ?? 0) > 0;

  async function handleConfirmApprove() {
    await onStatusChange(quote.id, "APPROVED");
    setConfirmApprove(false);
  }

  async function handleConfirmInvoiceStatus() {
    if (!pendingInvoiceStatus) return;
    await onInvoiceStatusChange(quote.id, pendingInvoiceStatus);
    setPendingInvoiceStatus(null);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4 print:static print:inset-auto print:bg-white print:p-0 print:block"
      role="dialog"
      aria-modal="true"
      aria-label={isInvoice ? "Vista previa de factura" : "Vista previa de cotización"}
    >
      <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-cream-300 print:shadow-none print:border-0 print:max-h-none print:overflow-visible print:max-w-none print:rounded-none">
        {/* Barra de controles (oculta al imprimir) */}
        <div className="p-4 border-b border-cream-200 bg-cream-50 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-ink">
              {isInvoice
                ? `Factura ${quote.invoiceNumber} (desde ${quote.quoteNumber})`
                : `Vista Previa • ${quote.quoteNumber}`}
            </span>
            {isInvoice && invoiceStatus && invoiceStatusMeta ? (
              <select
                value={invoiceStatus}
                disabled={updatingStatus}
                onChange={(e) => {
                  const next = e.target.value as InvoiceStatus;
                  if (next === invoiceStatus) return;
                  if (next === "VOIDED" || next === "RETURNED") {
                    setPendingInvoiceStatus(next);
                  } else {
                    setPendingInvoiceStatus(null);
                    void onInvoiceStatusChange(quote.id, next);
                  }
                }}
                aria-label="Cambiar estado de factura"
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 ${invoiceStatusMeta.className}`}
              >
                <option value="GENERATED">Generada</option>
                <option value="VOIDED">Anulada</option>
                <option value="RETURNED">Devuelta</option>
              </select>
            ) : (
              <select
                value={quote.status}
                disabled={updatingStatus}
                onChange={(e) => {
                  const next = e.target.value as QuoteStatus;
                  if (next === "APPROVED") {
                    setConfirmApprove(true);
                  } else {
                    setConfirmApprove(false);
                    void onStatusChange(quote.id, next);
                  }
                }}
                aria-label="Cambiar estado"
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white border border-cream-300 text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
              >
                <option value="DRAFT">Borrador</option>
                <option value="SENT">Enviada</option>
                <option value="APPROVED">Aprobada (Facturar)</option>
                <option value="REJECTED">Rechazada</option>
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isInvoice ? (
              <>
                {pendingInvoiceStatus ? (
                  <div className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 bg-rose-50 border border-rose-200 rounded-xl text-xs">
                    <span className="font-semibold text-rose-900">
                      ¿Marcar como {INVOICE_STATUS_META[pendingInvoiceStatus].label}?
                      {hasCollectedPayments ? " (tiene cobros)" : ""}
                    </span>
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => void handleConfirmInvoiceStatus()}
                      className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                    >
                      {updatingStatus ? "Guardando..." : "Sí"}
                    </button>
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => setPendingInvoiceStatus(null)}
                      className="px-2 py-1 text-ink-light hover:text-ink font-medium rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <>
                    {invoiceStatus === "GENERATED" && (
                      <>
                        <Link
                          href="/ventas"
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Cobrar en Ventas</span>
                        </Link>
                        <button
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => setPendingInvoiceStatus("VOIDED")}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-xl disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Anular factura</span>
                        </button>
                      </>
                    )}
                  </>
                )}
              </>
            ) : confirmApprove ? (
              <div className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs">
                <span className="font-semibold text-emerald-900">¿Convertir en Factura?</span>
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={() => onEditBeforeInvoice(quote)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-cream-100 text-plum-700 border border-plum-300 rounded-lg font-bold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                >
                  <Edit2 className="w-3 h-3" />
                  Editar antes
                </button>
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={() => void handleConfirmApprove()}
                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  {updatingStatus ? "Creando..." : "Emitir Factura Final"}
                </button>
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={() => setConfirmApprove(false)}
                  className="px-2 py-1 text-ink-light hover:text-ink font-medium rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => setConfirmApprove(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Convertir en Factura</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-plum-600 hover:bg-plum-700 text-white text-xs font-semibold rounded-xl shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
            >
              <Printer className="w-4 h-4" />
              <span>{isInvoice ? "Imprimir Factura" : "Imprimir / PDF"}</span>
            </button>

            <button
              type="button"
              disabled={updatingStatus}
              onClick={onClose}
              aria-label="Cerrar vista previa"
              className="p-1.5 text-ink-light hover:text-ink rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {errorMessage && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 print:hidden">
            {errorMessage}
          </div>
        )}

        {/* Documento Imprimible */}
        <div id="printable-quote" className="p-8 space-y-6 text-ink bg-white">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-plum-600 pb-5">
            <div className="flex items-center gap-4">
              {quote.logoDataUrl && (
                <img
                  src={quote.logoDataUrl}
                  alt={quote.businessName}
                  className="w-20 h-20 object-contain rounded-xl border border-cream-200 p-1 bg-white"
                />
              )}
              <div>
                <h2 className="text-2xl font-serif font-bold text-plum-700">
                  {quote.businessName}
                </h2>
                {quote.businessCity && (
                  <p className="text-xs text-ink-light">{quote.businessCity}</p>
                )}
                {quote.businessPhone && (
                  <p className="text-xs text-ink-light tabular-nums">
                    Tel: {quote.businessPhone}
                  </p>
                )}
              </div>
            </div>

            <div className="text-left sm:text-right space-y-1 tabular-nums">
              <div
                className={`inline-block px-3 py-1 rounded-lg font-bold text-xs border ${
                  isInvoice && invoiceStatusMeta
                    ? invoiceStatusMeta.badgeClassName
                    : "bg-plum-50 border-plum-200 text-plum-700"
                }`}
              >
                {isInvoice ? quote.invoiceNumber : quote.quoteNumber}
              </div>
              {isInvoice && (invoiceStatus === "VOIDED" || invoiceStatus === "RETURNED") && (
                <div className="block">
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                      invoiceStatus === "VOIDED"
                        ? "bg-rose-100 text-rose-800 border border-rose-300"
                        : "bg-amber-100 text-amber-900 border border-amber-300"
                    }`}
                  >
                    {invoiceStatus === "VOIDED" ? "ANULADA" : "DEVUELTA"}
                  </span>
                </div>
              )}
              <p className="text-xs font-semibold text-ink">
                Fecha: {formatQuoteDateES(documentDate)}
              </p>
              {isInvoice && (
                <p className="text-[11px] text-ink-muted">
                  Ref. cotización: {quote.quoteNumber}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-cream-50 px-4 py-3 rounded-xl border border-cream-200">
            <div>
              <span
                className={`text-[11px] uppercase tracking-wider font-bold block ${
                  isInvoice ? "text-emerald-700" : "text-plum-600"
                }`}
              >
                {isInvoice ? "Factura" : "Cotización"}
              </span>
              <p className="text-sm font-bold text-ink">Nombre: {quote.customerName}</p>
            </div>
            <div className="text-left sm:text-right space-y-1">
              {isInvoice && paymentBadge ? (
                <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${paymentBadge.className}`}>
                  {paymentBadge.label}
                </span>
              ) : (
                <span className="text-xs font-semibold text-ink-light">
                  Estado: {(STATUS_META[quote.status] || STATUS_META.DRAFT).label}
                </span>
              )}
              {isInvoice && quote.convertedSale && (
                <p className="text-[11px] text-ink-muted tabular-nums">
                  Cobrado: {formatDOP(quote.convertedSale.collectedCents)} · Saldo:{" "}
                  {formatDOP(Math.max(0, quote.convertedSale.balanceCents))}
                </p>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-cream-300">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead>
                <tr className="bg-plum-600 text-white print:bg-cream-100 print:text-ink print:border-b-2 print:border-ink font-bold uppercase tracking-wider">
                  <th className="py-2.5 px-4">Producto</th>
                  <th className="py-2.5 px-3">Tamaño</th>
                  <th className="py-2.5 px-3 text-right">Precio</th>
                  <th className="py-2.5 px-3 text-right">Cantidad</th>
                  <th className="py-2.5 px-4 text-right">Importe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200">
                {quote.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-4 font-semibold text-ink">{item.productName}</td>
                    <td className="py-2.5 px-3 text-ink-light">{item.sizeLabel || "—"}</td>
                    <td className="py-2.5 px-3 text-right text-ink">
                      {formatDOP(item.unitPriceCents)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-ink">{item.quantity}</td>
                    <td className="py-2.5 px-4 text-right font-bold text-ink">
                      {formatDOP(item.totalCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-cream-50 border-t-2 border-cream-300">
                {(quote.discountCents > 0 || quote.shippingCents > 0) && (
                  <tr>
                    <td colSpan={4} className="py-2 px-4 text-right font-semibold text-ink-light">
                      Subtotal
                    </td>
                    <td className="py-2 px-4 text-right font-bold text-ink">
                      {formatDOP(quote.subtotalCents)}
                    </td>
                  </tr>
                )}
                {quote.discountCents > 0 && (
                  <tr>
                    <td colSpan={4} className="py-1.5 px-4 text-right font-semibold text-emerald-700">
                      Descuento
                    </td>
                    <td className="py-1.5 px-4 text-right font-bold text-emerald-700">
                      -{formatDOP(quote.discountCents)}
                    </td>
                  </tr>
                )}
                {quote.shippingCents > 0 && (
                  <tr>
                    <td colSpan={4} className="py-1.5 px-4 text-right font-semibold text-ink-light">
                      Envío / Montaje
                    </td>
                    <td className="py-1.5 px-4 text-right font-bold text-ink">
                      {formatDOP(quote.shippingCents)}
                    </td>
                  </tr>
                )}
                <tr className="bg-plum-50 text-plum-800 font-extrabold text-sm">
                  <td colSpan={4} className="py-3 px-4 text-right uppercase">
                    {isInvoice ? "Total Factura" : "Total Cotización"}
                  </td>
                  <td className="py-3 px-4 text-right">{formatDOP(quote.totalCents)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="grid grid-cols-2 gap-8 pt-6">
            <div className="text-center space-y-1">
              <div className="border-b border-ink-light h-8 flex items-end justify-center pb-1 text-xs font-medium text-ink">
                {quote.receivedBy || ""}
              </div>
              <span className="text-[11px] font-semibold text-ink-light block">
                Recibido por
              </span>
            </div>
            <div className="text-center space-y-1">
              <div className="border-b border-ink-light h-8 flex items-end justify-center pb-1 text-xs font-medium text-ink">
                {quote.deliveredBy || ""}
              </div>
              <span className="text-[11px] font-semibold text-ink-light block">
                Entregado por
              </span>
            </div>
          </div>

          {quote.notes && (
            <div className="p-3 rounded-xl bg-cream-50 border border-cream-200 text-[11px] text-ink-light">
              {isInvoice && quote.notes.startsWith("Nota: Esta cotización")
                ? quote.notes.replace("Esta cotización", "Esta factura")
                : quote.notes}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
