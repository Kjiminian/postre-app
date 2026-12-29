// Servicio de Cotizaciones y Conversión a Factura — K_Sweet (RF-014 congelación histórica)
import { Prisma } from "@/generated/client";
import { prisma } from "@/lib/prisma";
import { getPrismaErrorCode, parseCalendarDateRD } from "@/lib/utils";

export const QUOTE_STATUSES = ["DRAFT", "SENT", "APPROVED", "REJECTED", "CANCELLED"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const INVOICE_STATUSES = ["GENERATED", "VOIDED", "RETURNED"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

type DbClient = Prisma.TransactionClient | typeof prisma;

export class QuoteServiceError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const QUOTE_INCLUDE = {
  customer: true,
  items: true,
  convertedSale: {
    select: {
      id: true,
      saleDate: true,
      totalCents: true,
      collectedCents: true,
      balanceCents: true,
      paymentMethod: true,
      status: true,
    },
  },
} as const;

export interface QuoteItemInput {
  presentationId?: string | null;
  productName: string;
  sizeLabel?: string | null;
  unitPriceCents: number;
  quantity: number;
}

export interface UpdateQuoteServiceInput {
  id: string;
  quoteDate?: string | null;
  businessName?: string;
  businessCity?: string;
  businessPhone?: string;
  logoDataUrl?: string | null;
  customerId?: string | null;
  customerName?: string;
  status?: QuoteStatus;
  discountCents?: number;
  shippingCents?: number;
  notes?: string | null;
  receivedBy?: string | null;
  deliveredBy?: string | null;
  items?: QuoteItemInput[];
}

export function isQuoteInvoiced(quote: {
  convertedSaleId?: string | null;
  invoiceNumber?: string | null;
}): boolean {
  return Boolean(quote.convertedSaleId || quote.invoiceNumber);
}

export function getEffectiveInvoiceStatus(quote: {
  convertedSaleId?: string | null;
  invoiceNumber?: string | null;
  invoiceStatus?: string | null;
}): InvoiceStatus | null {
  if (!isQuoteInvoiced(quote)) return null;
  if (quote.invoiceStatus === "VOIDED" || quote.invoiceStatus === "RETURNED") {
    return quote.invoiceStatus;
  }
  return "GENERATED";
}

export function formatSequenceNumber(prefix: "COT" | "FAC", sequence: number): string {
  return `${prefix}-${String(Math.max(1, sequence)).padStart(4, "0")}`;
}

export function extractMaxSequence(prefix: "COT" | "FAC", values: Array<string | null>): number {
  const regex = new RegExp(`^${prefix}-(\\d+)$`, "i");
  let maxNum = 0;
  for (const val of values) {
    if (!val) continue;
    const match = regex.exec(val.trim());
    if (!match) continue;
    const parsed = Number.parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed > maxNum) maxNum = parsed;
  }
  return maxNum;
}

export async function generateNextQuoteNumber(db: DbClient = prisma): Promise<string> {
  const existing = await db.quote.findMany({ select: { quoteNumber: true } });
  const maxNum = extractMaxSequence("COT", existing.map((q) => q.quoteNumber));
  return formatSequenceNumber("COT", maxNum + 1);
}

export async function generateNextInvoiceNumber(db: DbClient = prisma): Promise<string> {
  const existing = await db.quote.findMany({
    where: { invoiceNumber: { not: null } },
    select: { invoiceNumber: true },
  });
  const maxNum = extractMaxSequence("FAC", existing.map((q) => q.invoiceNumber));
  return formatSequenceNumber("FAC", maxNum + 1);
}

export async function resolveCustomerIdChecked(
  db: DbClient,
  customerId?: string | null,
  customerName?: string | null
): Promise<string | null> {
  if (customerId) {
    const found = await db.customer.findUnique({ where: { id: customerId }, select: { id: true } });
    if (!found) {
      throw new QuoteServiceError("El cliente seleccionado no existe", 404);
    }
    return found.id;
  }
  const cleanName = customerName?.trim();
  if (!cleanName) return null;
  const targetLower = cleanName.toLowerCase();
  const customers = await db.customer.findMany({ select: { id: true, name: true } });
  return customers.find((c) => c.name.trim().toLowerCase() === targetLower)?.id ?? null;
}

async function resolveOrCreateCustomer(
  db: DbClient,
  customerId: string | null,
  customerName: string
): Promise<{ customerId: string; customerName: string }> {
  const existingId = await resolveCustomerIdChecked(db, customerId, customerName);
  if (existingId) {
    return { customerId: existingId, customerName: customerName.trim() };
  }
  const created = await db.customer.create({
    data: { name: customerName.trim(), isActive: true },
    select: { id: true, name: true },
  });
  return { customerId: created.id, customerName: created.name };
}

export function buildQuoteItems(items: QuoteItemInput[]) {
  let subtotalCents = 0;
  const formattedItems = items.map((item) => {
    const lineTotal = Math.round(item.unitPriceCents * item.quantity);
    subtotalCents += lineTotal;
    return {
      presentationId: item.presentationId || null,
      productName: item.productName,
      sizeLabel: item.sizeLabel || null,
      unitPriceCents: item.unitPriceCents,
      quantity: item.quantity,
      totalCents: lineTotal,
    };
  });
  return { formattedItems, subtotalCents };
}

export async function buildSaleItemsFromQuote(
  db: DbClient,
  quoteItems: Array<{
    presentationId: string | null;
    productName: string;
    sizeLabel: string | null;
    unitPriceCents: number;
    quantity: number;
  }>
) {
  const presIds = Array.from(
    new Set(quoteItems.map((i) => i.presentationId).filter((id): id is string => Boolean(id)))
  );
  const presentations =
    presIds.length > 0
      ? await db.recipePresentation.findMany({
          where: { id: { in: presIds } },
          select: { id: true, recipeId: true, totalCostCents: true },
        })
      : [];
  const presMap = new Map(presentations.map((p) => [p.id, p]));

  let totalCostCents = 0;
  let manualItemsCount = 0;
  const formattedItems = quoteItems.map((item) => {
    const pres = item.presentationId ? presMap.get(item.presentationId) : undefined;
    if (!pres) manualItemsCount += 1;
    const unitCostCents = pres ? pres.totalCostCents : 0;
    const lineTotalCents = Math.round(item.quantity * item.unitPriceCents);
    const lineCostCents = Math.round(item.quantity * unitCostCents);
    totalCostCents += lineCostCents;

    return {
      recipeId: pres?.recipeId ?? null,
      presentationId: pres?.id ?? null,
      productName: item.sizeLabel ? `${item.productName} (${item.sizeLabel})` : item.productName,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      totalCents: lineTotalCents,
      unitCostCents,
      totalCostCents: lineCostCents,
      notes: null,
    };
  });

  return { formattedItems, totalCostCents, manualItemsCount };
}

function hasAnyInvoiceMutation(input: UpdateQuoteServiceInput): boolean {
  if (input.status !== undefined && input.status !== "APPROVED") return true;
  if (
    input.quoteDate !== undefined ||
    input.businessName !== undefined ||
    input.businessCity !== undefined ||
    input.businessPhone !== undefined ||
    input.logoDataUrl !== undefined ||
    input.customerId !== undefined ||
    input.customerName !== undefined ||
    input.discountCents !== undefined ||
    input.shippingCents !== undefined ||
    input.notes !== undefined ||
    input.receivedBy !== undefined ||
    input.deliveredBy !== undefined ||
    input.items !== undefined
  ) {
    return true;
  }
  return false;
}

export async function convertQuoteToInvoiceTx(tx: Prisma.TransactionClient, quoteId: string) {
  const quote = await tx.quote.findUnique({
    where: { id: quoteId },
    include: { ...QUOTE_INCLUDE },
  });
  if (!quote) throw new QuoteServiceError("Cotización no encontrada", 404);
  if (isQuoteInvoiced(quote)) return quote;
  if (quote.status === "CANCELLED") {
    throw new QuoteServiceError("Una cotización cancelada no puede convertirse en factura", 409);
  }

  const invoiceNumber = await generateNextInvoiceNumber(tx);
  const resolvedCustomer = await resolveOrCreateCustomer(tx, quote.customerId, quote.customerName);
  const { formattedItems, totalCostCents } = await buildSaleItemsFromQuote(tx, quote.items);
  const invoicedAt = new Date();
  const noteParts = [`Factura ${invoiceNumber} generada desde cotización ${quote.quoteNumber}`];
  if (quote.notes) noteParts.push(quote.notes);

  const sale = await tx.sale.create({
    data: {
      saleDate: invoicedAt,
      customerId: resolvedCustomer.customerId,
      customerName: resolvedCustomer.customerName,
      saleType: "SALE",
      shippingCents: quote.shippingCents,
      discountCents: quote.discountCents,
      productionBatch: `Cotización ${quote.quoteNumber}`,
      reviewFlag: false,
      notes: noteParts.join(" — ").slice(0, 500),
      totalCents: quote.totalCents,
      totalCostCents,
      collectedCents: 0,
      balanceCents: quote.totalCents,
      paymentMethod: "PENDIENTE",
      status: "ACTIVE",
      items: { create: formattedItems },
    },
    select: { id: true },
  });

  // Guard atómico impide doble facturación concurrente antes de vincular la venta
  const lock = await tx.quote.updateMany({
    where: { id: quote.id, convertedSaleId: null, invoiceNumber: null, status: { not: "CANCELLED" } },
    data: {
      status: "APPROVED",
      invoiceNumber,
      invoicedAt,
      invoiceStatus: "GENERATED",
      invoiceStatusUpdatedAt: invoicedAt,
      convertedSaleId: sale.id,
      customerId: resolvedCustomer.customerId,
    },
  });
  if (lock.count === 0) {
    throw new QuoteServiceError("La cotización fue modificada concurrentemente", 409);
  }

  return tx.quote.findUniqueOrThrow({ where: { id: quote.id }, include: { ...QUOTE_INCLUDE } });
}

async function runUpdateQuoteTx(input: UpdateQuoteServiceInput) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.quote.findUnique({ where: { id: input.id }, include: { ...QUOTE_INCLUDE } });
    if (!existing) throw new QuoteServiceError("Cotización no encontrada", 404);

    if (isQuoteInvoiced(existing)) {
      if (hasAnyInvoiceMutation(input)) {
        throw new QuoteServiceError(
          `Esta cotización ya fue convertida en factura (${existing.invoiceNumber ?? "emitida"}) y no puede modificarse ni revertirse.`,
          409
        );
      }
      return existing;
    }
    if (existing.status === "CANCELLED") {
      throw new QuoteServiceError("No se puede modificar ni aprobar una cotización cancelada.", 409);
    }

    let validDate: Date | undefined;
    if (input.quoteDate) {
      const checked = parseCalendarDateRD(input.quoteDate, "noon");
      if (!checked) throw new QuoteServiceError("Fecha de cotización inválida", 400);
      validDate = checked;
    }

    const builtItems = input.items ? buildQuoteItems(input.items) : null;
    const subtotalCents = builtItems ? builtItems.subtotalCents : existing.subtotalCents;
    const effShipping = input.shippingCents ?? existing.shippingCents;
    const effDiscount = input.discountCents ?? existing.discountCents;
    if (effDiscount > subtotalCents + effShipping) {
      throw new QuoteServiceError("El descuento no puede superar el subtotal más el envío", 400);
    }

    const effCustomerName = input.customerName ?? existing.customerName;
    const resolvedCustomerId =
      input.customerId !== undefined || input.customerName !== undefined
        ? await resolveCustomerIdChecked(tx, input.customerId, effCustomerName)
        : existing.customerId;

    const guard = await tx.quote.updateMany({
      where: { id: input.id, convertedSaleId: null, invoiceNumber: null, status: { not: "CANCELLED" } },
      data: {
        ...(validDate && { quoteDate: validDate }),
        ...(input.businessName !== undefined && { businessName: input.businessName }),
        ...(input.businessCity !== undefined && { businessCity: input.businessCity }),
        ...(input.businessPhone !== undefined && { businessPhone: input.businessPhone }),
        ...(input.logoDataUrl !== undefined && {
          logoDataUrl: input.logoDataUrl === "" ? null : input.logoDataUrl,
        }),
        customerId: resolvedCustomerId,
        customerName: effCustomerName,
        ...(input.status !== undefined && { status: input.status }),
        ...(input.discountCents !== undefined && { discountCents: input.discountCents }),
        ...(input.shippingCents !== undefined && { shippingCents: input.shippingCents }),
        ...(input.notes !== undefined && { notes: input.notes || null }),
        ...(input.receivedBy !== undefined && { receivedBy: input.receivedBy || null }),
        ...(input.deliveredBy !== undefined && { deliveredBy: input.deliveredBy || null }),
        subtotalCents,
        totalCents: subtotalCents + effShipping - effDiscount,
      },
    });
    if (guard.count === 0) {
      throw new QuoteServiceError("La cotización fue modificada concurrentemente", 409);
    }

    if (builtItems) {
      await tx.quoteItem.deleteMany({ where: { quoteId: input.id } });
      await tx.quoteItem.createMany({
        data: builtItems.formattedItems.map((fi) => ({ ...fi, quoteId: input.id })),
      });
    }

    if (input.status === "APPROVED") {
      return convertQuoteToInvoiceTx(tx, input.id);
    }
    return tx.quote.findUniqueOrThrow({ where: { id: input.id }, include: { ...QUOTE_INCLUDE } });
  });
}

export async function updateQuoteAtomic(input: UpdateQuoteServiceInput) {
  const MAX_RETRIES = 3;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      return await runUpdateQuoteTx(input);
    } catch (error: unknown) {
      if (getPrismaErrorCode(error) === "P2002" && input.status === "APPROVED") {
        const latest = await prisma.quote.findUnique({ where: { id: input.id }, include: { ...QUOTE_INCLUDE } });
        if (latest && isQuoteInvoiced(latest)) return latest;
        if (attempt < MAX_RETRIES - 1) continue;
      }
      throw error;
    }
  }
  throw new QuoteServiceError("Conflicto de numeración concurrente. Intenta nuevamente.", 409);
}

export async function cancelQuoteAtomic(id: string) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.quote.updateMany({
      where: { id, convertedSaleId: null, invoiceNumber: null, status: { not: "CANCELLED" } },
      data: { status: "CANCELLED" },
    });
    if (updated.count > 0) {
      return tx.quote.findUniqueOrThrow({ where: { id }, include: { ...QUOTE_INCLUDE } });
    }
    const existing = await tx.quote.findUnique({ where: { id } });
    if (!existing) throw new QuoteServiceError("Cotización no encontrada", 404);
    if (isQuoteInvoiced(existing)) {
      throw new QuoteServiceError(
        `Las facturas no pueden eliminarse (${existing.invoiceNumber ?? ""}). Cambia su estado a Anulada o Devuelta si corresponde.`,
        409
      );
    }
    return existing;
  });
}

export async function assertSaleWeeklyCloseOpen(
  tx: Prisma.TransactionClient,
  sale: { saleDate: Date; weeklyCloseId: string | null }
): Promise<void> {
  if (sale.weeklyCloseId) {
    const directClose = await tx.weeklyClose.findUnique({
      where: { id: sale.weeklyCloseId },
      select: { isClosed: true },
    });
    if (directClose?.isClosed) {
      throw new QuoteServiceError(
        "No se puede modificar ni eliminar una factura de una semana con cuadre cerrado.",
        409
      );
    }
  }

  const coveringClose = await tx.weeklyClose.findFirst({
    where: {
      isClosed: true,
      weekStart: { lte: sale.saleDate },
      weekEnd: { gte: sale.saleDate },
    },
    select: { id: true },
  });
  if (coveringClose) {
    throw new QuoteServiceError(
      "No se puede modificar ni eliminar una factura cuya fecha pertenece a un cuadre semanal cerrado.",
      409
    );
  }
}

export function syncInvoiceStatusNote(existingNotes: string | null | undefined, status: InvoiceStatus): string | null {
  const cleaned = (existingNotes ?? "")
    .replace(/\s*\[Estado factura:\s*(?:ANULADA|DEVUELTA)\]/gi, "")
    .trim();
  const suffix =
    status === "VOIDED"
      ? " [Estado factura: ANULADA]"
      : status === "RETURNED"
      ? " [Estado factura: DEVUELTA]"
      : "";
  if (!suffix) return cleaned ? cleaned.slice(0, 500) : null;
  const maxBase = 500 - suffix.length;
  return `${cleaned.slice(0, Math.max(0, maxBase))}${suffix}`.trim();
}

export async function updateInvoiceStatusAtomic(id: string, nextInvoiceStatus: InvoiceStatus) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.quote.findUnique({
      where: { id },
      include: {
        ...QUOTE_INCLUDE,
        convertedSale: {
          select: {
            id: true,
            saleDate: true,
            notes: true,
            weeklyCloseId: true,
            status: true,
          },
        },
      },
    });
    if (!existing) throw new QuoteServiceError("Cotización no encontrada", 404);
    if (!isQuoteInvoiced(existing)) {
      throw new QuoteServiceError("Esta cotización aún no ha sido convertida en factura.", 409);
    }

    const currentStatus = getEffectiveInvoiceStatus(existing);
    if (currentStatus === nextInvoiceStatus) {
      return tx.quote.findUniqueOrThrow({ where: { id }, include: { ...QUOTE_INCLUDE } });
    }
    if (nextInvoiceStatus === "GENERATED" && !existing.convertedSaleId) {
      throw new QuoteServiceError(
        "No se puede reactivar la factura porque no tiene una venta asociada.",
        409
      );
    }
    if (existing.convertedSale) {
      await assertSaleWeeklyCloseOpen(tx, existing.convertedSale);
    }

    const prevCondition: Prisma.QuoteWhereInput =
      currentStatus === "GENERATED"
        ? { OR: [{ invoiceStatus: "GENERATED" }, { invoiceStatus: null }] }
        : { invoiceStatus: currentStatus };

    const guard = await tx.quote.updateMany({
      where: {
        id,
        invoiceNumber: { not: null },
        ...prevCondition,
      },
      data: {
        invoiceStatus: nextInvoiceStatus,
        invoiceStatusUpdatedAt: new Date(),
      },
    });
    if (guard.count === 0) {
      throw new QuoteServiceError("La factura fue modificada concurrentemente.", 409);
    }

    if (existing.convertedSaleId) {
      await tx.sale.update({
        where: { id: existing.convertedSaleId },
        data: {
          status: nextInvoiceStatus === "GENERATED" ? "ACTIVE" : "CANCELLED",
          notes: syncInvoiceStatusNote(existing.convertedSale?.notes, nextInvoiceStatus),
        },
      });
    }

    return tx.quote.findUniqueOrThrow({ where: { id }, include: { ...QUOTE_INCLUDE } });
  });
}
