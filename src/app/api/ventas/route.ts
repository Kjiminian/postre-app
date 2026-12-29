import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/client";
import { prisma } from "@/lib/prisma";
import {
  QuoteServiceError,
  assertSaleWeeklyCloseOpen,
  syncInvoiceStatusNote,
} from "@/lib/services/quotes";

const saleTypeSchema = z.enum(["SALE", "GIFT", "INTERNAL"]);
const paymentMethodSchema = z.enum(["EFECTIVO", "TRANSFERENCIA", "TARJETA", "PENDIENTE"]);

const saleItemInputSchema = z.object({
  presentationId: z.string().trim().min(1).optional().nullable(),
  recipeId: z.string().trim().min(1).optional().nullable(),
  productName: z.string().trim().max(240).optional(),
  quantity: z.coerce.number().positive("La cantidad debe ser mayor a 0"),
  unitPriceCents: z.coerce.number().int().min(0).optional().nullable(),
  unitCostCents: z.coerce.number().int().min(0).optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
});

const createSaleSchema = z.object({
  customerId: z.string().trim().min(1).optional().nullable(),
  customerName: z.string().trim().max(200).optional().nullable(),
  saleDate: z.string().trim().optional().nullable(),
  saleType: saleTypeSchema.default("SALE"),
  shippingCents: z.coerce.number().int().min(0).default(0),
  discountCents: z.coerce.number().int().min(0).default(0),
  productionBatch: z.string().trim().max(150).optional().nullable(),
  reviewFlag: z.boolean().default(false),
  items: z.array(saleItemInputSchema).min(1, "La venta debe incluir al menos un producto"),
  paymentMethod: paymentMethodSchema.default("EFECTIVO"),
  collectedCents: z.coerce.number().int().min(0).default(0),
  paymentReference: z.string().trim().max(150).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

const updateSaleSchema = z.object({
  id: z.string().trim().min(1, "ID de venta requerido"),
  customerId: z.string().trim().min(1).optional().nullable(),
  customerName: z.string().trim().max(200).optional().nullable(),
  saleDate: z.string().trim().optional().nullable(),
  saleType: saleTypeSchema.optional(),
  shippingCents: z.coerce.number().int().min(0).optional(),
  discountCents: z.coerce.number().int().min(0).optional(),
  productionBatch: z.string().trim().max(150).optional().nullable(),
  reviewFlag: z.boolean().optional(),
  items: z.array(saleItemInputSchema).min(1).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
  status: z.enum(["ACTIVE", "CANCELLED"]).optional(),
});

type SaleItemInput = z.infer<typeof saleItemInputSchema>;

function parseValidDate(raw?: string | null): Date | null {
  if (!raw) return new Date();
  const normalized = raw.includes("T") ? raw : `${raw}T12:00:00`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Error inesperado en ventas";
}

async function resolveItemsSnapshot(items: SaleItemInput[]) {
  const presIds = Array.from(
    new Set(items.map((i) => i.presentationId).filter((v): v is string => Boolean(v)))
  );
  const directRecipeIds = Array.from(
    new Set(
      items
        .filter((i) => !i.presentationId && i.recipeId)
        .map((i) => i.recipeId)
        .filter((v): v is string => Boolean(v))
    )
  );

  const [presentations, recipes] = await Promise.all([
    presIds.length > 0
      ? prisma.recipePresentation.findMany({
          where: { id: { in: presIds } },
          include: { recipe: true },
        })
      : Promise.resolve([]),
    directRecipeIds.length > 0
      ? prisma.recipe.findMany({ where: { id: { in: directRecipeIds } } })
      : Promise.resolve([]),
  ]);

  const presMap = new Map(presentations.map((p) => [p.id, p]));
  const recipeMap = new Map(recipes.map((r) => [r.id, r]));

  let subtotalCents = 0;
  let totalCostCents = 0;

  const formatted = items.map((item) => {
    const hasPrice = item.unitPriceCents !== undefined && item.unitPriceCents !== null;
    const hasCost = item.unitCostCents !== undefined && item.unitCostCents !== null;
    let unitPriceCents = hasPrice ? item.unitPriceCents! : 0;
    let unitCostCents = hasCost ? item.unitCostCents! : 0;
    let productName = item.productName || "Producto K_Sweet";
    let recipeId = item.recipeId || null;
    const presentationId = item.presentationId || null;

    if (presentationId) {
      const pres = presMap.get(presentationId);
      if (pres) {
        recipeId = pres.recipeId;
        productName = `${pres.recipe.name} — ${pres.name}`;
        if (!hasPrice) unitPriceCents = pres.finalPriceCents;
        if (!hasCost) unitCostCents = pres.totalCostCents;
      }
    } else if (recipeId) {
      const rec = recipeMap.get(recipeId);
      if (rec) {
        productName = rec.name;
        if (!hasPrice) unitPriceCents = rec.currentPriceCents;
        if (!hasCost) unitCostCents = rec.unitCostCents;
      }
    }

    const totalLineCents = Math.round(item.quantity * unitPriceCents);
    const totalLineCostCents = Math.round(item.quantity * unitCostCents);

    subtotalCents += totalLineCents;
    totalCostCents += totalLineCostCents;

    return {
      recipeId,
      presentationId,
      productName,
      quantity: item.quantity,
      unitPriceCents,
      totalCents: totalLineCents,
      unitCostCents,
      totalCostCents: totalLineCostCents,
      notes: item.notes || null,
    };
  });

  return { formatted, subtotalCents, totalCostCents };
}

async function resolveCustomerId(customerId?: string | null, customerName?: string | null) {
  if (customerId) return { customerId, customerName: customerName || null };
  if (!customerName || !customerName.trim()) return { customerId: null, customerName: null };

  const clean = customerName.trim();
  const existing = await prisma.customer.findFirst({ where: { name: clean } });
  if (existing) return { customerId: existing.id, customerName: existing.name };

  const created = await prisma.customer.create({
    data: { name: clean, isActive: true },
  });
  return { customerId: created.id, customerName: created.name };
}

// GET /api/ventas — Listar ventas con sus items, cliente y pagos
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "ACTIVE";
    const saleType = searchParams.get("saleType");
    const batch = searchParams.get("batch");

    const where: Prisma.SaleWhereInput = {};
    if (status !== "ALL") where.status = status;
    if (saleType && saleType !== "ALL") where.saleType = saleType;
    if (batch && batch !== "ALL") where.productionBatch = batch;

    const sales = await prisma.sale.findMany({
      where,
      include: {
        customer: true,
        items: {
          include: {
            recipe: true,
            presentation: true,
          },
        },
        payments: {
          orderBy: { paidAt: "asc" },
        },
        sourceQuote: {
          select: {
            id: true,
            quoteNumber: true,
            invoiceNumber: true,
            invoiceStatus: true,
          },
        },
      },
      orderBy: [{ saleDate: "desc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({ success: true, data: sales });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// POST /api/ventas — Registrar nueva venta
export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = createSaleSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos de venta inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const validDate = parseValidDate(input.saleDate);
    if (!validDate) {
      return NextResponse.json({ success: false, error: "Fecha de venta inválida" }, { status: 400 });
    }

    const { formatted, subtotalCents, totalCostCents } = await resolveItemsSnapshot(input.items);
    const resolvedCust = await resolveCustomerId(input.customerId, input.customerName);

    const isNonRevenue = input.saleType === "GIFT" || input.saleType === "INTERNAL";
    const calculatedTotalCents = isNonRevenue
      ? 0
      : Math.max(0, subtotalCents + input.shippingCents - input.discountCents);
    const paidCents = isNonRevenue
      ? 0
      : Math.min(calculatedTotalCents, input.collectedCents);
    const balanceCents = isNonRevenue ? 0 : Math.max(0, calculatedTotalCents - paidCents);

    const created = await prisma.sale.create({
      data: {
        saleDate: validDate,
        customerId: resolvedCust.customerId,
        customerName: resolvedCust.customerName,
        saleType: input.saleType,
        shippingCents: isNonRevenue ? 0 : input.shippingCents,
        discountCents: isNonRevenue ? 0 : input.discountCents,
        productionBatch: input.productionBatch || null,
        reviewFlag: input.reviewFlag,
        totalCents: calculatedTotalCents,
        totalCostCents,
        collectedCents: paidCents,
        balanceCents,
        paymentMethod: paidCents > 0 ? input.paymentMethod : "PENDIENTE",
        status: "ACTIVE",
        notes: input.notes || null,
        items: { create: formatted },
        ...(paidCents > 0 && {
          payments: {
            create: [
              {
                amountCents: paidCents,
                method: input.paymentMethod === "PENDIENTE" ? "EFECTIVO" : input.paymentMethod,
                reference: input.paymentReference || null,
                notes: "Cobro inicial al registrar venta",
              },
            ],
          },
        }),
      },
      include: {
        customer: true,
        items: { include: { presentation: true, recipe: true } },
        payments: true,
      },
    });

    return NextResponse.json({ success: true, data: created });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// PUT /api/ventas — Modificar venta existente
export async function PUT(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = updateSaleSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos de venta inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const existing = await prisma.sale.findUnique({
      where: { id: input.id },
      include: {
        items: true,
        payments: true,
        sourceQuote: { select: { id: true, invoiceNumber: true, invoiceStatus: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Venta no encontrada" }, { status: 404 });
    }

    if (
      existing.sourceQuote?.invoiceNumber &&
      (input.items !== undefined ||
        (input.shippingCents !== undefined && input.shippingCents !== existing.shippingCents) ||
        (input.discountCents !== undefined && input.discountCents !== existing.discountCents) ||
        (input.saleType !== undefined && input.saleType !== existing.saleType))
    ) {
      return NextResponse.json(
        {
          success: false,
          error: `Esta venta proviene de la factura ${existing.sourceQuote.invoiceNumber}. No se pueden modificar sus productos, envío, descuento ni tipo.`,
        },
        { status: 409 }
      );
    }

    let validDate: Date | undefined;
    if (input.saleDate) {
      const checked = parseValidDate(input.saleDate);
      if (!checked) {
        return NextResponse.json({ success: false, error: "Fecha de venta inválida" }, { status: 400 });
      }
      validDate = checked;
    }

    let subtotalCents = existing.items.reduce((s, i) => s + i.totalCents, 0);
    let totalCostCents = existing.totalCostCents;
    let formattedItems: Awaited<ReturnType<typeof resolveItemsSnapshot>>["formatted"] | null = null;

    if (input.items && input.items.length > 0) {
      const snap = await resolveItemsSnapshot(input.items);
      formattedItems = snap.formatted;
      subtotalCents = snap.subtotalCents;
      totalCostCents = snap.totalCostCents;
    }

    const resolvedCust =
      input.customerId !== undefined || input.customerName !== undefined
        ? await resolveCustomerId(input.customerId, input.customerName)
        : { customerId: existing.customerId, customerName: existing.customerName };

    const effType = input.saleType ?? existing.saleType;
    const effShip = input.shippingCents ?? existing.shippingCents;
    const effDisc = input.discountCents ?? existing.discountCents;
    const isNonRevenue = effType === "GIFT" || effType === "INTERNAL";

    const newTotalCents = isNonRevenue ? 0 : Math.max(0, subtotalCents + effShip - effDisc);
    if (!isNonRevenue && newTotalCents < existing.collectedCents) {
      return NextResponse.json(
        {
          success: false,
          error: "El nuevo total neto no puede ser menor al monto ya cobrado en abonos",
        },
        { status: 400 }
      );
    }

    const newCollected = isNonRevenue ? 0 : existing.collectedCents;
    const newBalance = isNonRevenue ? 0 : Math.max(0, newTotalCents - newCollected);

    const updated = await prisma.$transaction(async (tx) => {
      const statusChanged = input.status !== undefined && input.status !== existing.status;
      let nextNotes = input.notes !== undefined ? input.notes : existing.notes;
      if (statusChanged && existing.sourceQuote?.invoiceNumber) {
        await assertSaleWeeklyCloseOpen(tx, existing);
        if (input.status === "ACTIVE" && existing.sourceQuote.invoiceStatus === "RETURNED") {
          throw new QuoteServiceError(
            "Esta venta corresponde a una factura Devuelta. Reactívala desde el módulo de Cotizaciones.",
            409
          );
        }
        const nextInvStatus = input.status === "CANCELLED" ? "VOIDED" : "GENERATED";
        await tx.quote.updateMany({
          where: {
            id: existing.sourceQuote.id,
            convertedSaleId: input.id,
            invoiceNumber: { not: null },
          },
          data: {
            invoiceStatus: nextInvStatus,
            invoiceStatusUpdatedAt: new Date(),
          },
        });
        nextNotes = syncInvoiceStatusNote(nextNotes, nextInvStatus);
      }

      if (formattedItems) {
        await tx.saleItem.deleteMany({ where: { saleId: input.id } });
        await tx.saleItem.createMany({
          data: formattedItems.map((fi) => ({ ...fi, saleId: input.id })),
        });
      }

      return tx.sale.update({
        where: { id: input.id },
        data: {
          ...(validDate && { saleDate: validDate }),
          customerId: resolvedCust.customerId,
          customerName: resolvedCust.customerName,
          saleType: effType,
          shippingCents: isNonRevenue ? 0 : effShip,
          discountCents: isNonRevenue ? 0 : effDisc,
          ...(input.productionBatch !== undefined && {
            productionBatch: input.productionBatch || null,
          }),
          ...(input.reviewFlag !== undefined && { reviewFlag: input.reviewFlag }),
          notes: nextNotes,
          ...(input.status !== undefined && { status: input.status }),
          totalCents: newTotalCents,
          totalCostCents,
          collectedCents: newCollected,
          balanceCents: newBalance,
        },
        include: {
          customer: true,
          items: { include: { presentation: true, recipe: true } },
          payments: true,
        },
      });
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: unknown) {
    if (error instanceof QuoteServiceError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// DELETE /api/ventas — Anular venta (y sincronizar factura vinculada si aplica)
export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ success: false, error: "ID requerido" }, { status: 400 });

    const cancelled = await prisma.$transaction(async (tx) => {
      const existing = await tx.sale.findUnique({
        where: { id },
        include: {
          sourceQuote: {
            select: {
              id: true,
              invoiceNumber: true,
              invoiceStatus: true,
            },
          },
        },
      });
      if (!existing) {
        throw new QuoteServiceError("Venta no encontrada", 404);
      }

      const isLinkedInvoice = Boolean(existing.sourceQuote?.invoiceNumber);
      if (isLinkedInvoice) {
        await assertSaleWeeklyCloseOpen(tx, existing);
      }

      const updatedSale = await tx.sale.update({
        where: { id },
        data: {
          status: "CANCELLED",
          ...(isLinkedInvoice && {
            notes: syncInvoiceStatusNote(existing.notes, "VOIDED"),
          }),
        },
      });

      if (
        existing.sourceQuote?.invoiceNumber &&
        (!existing.sourceQuote.invoiceStatus ||
          existing.sourceQuote.invoiceStatus === "GENERATED")
      ) {
        await tx.quote.updateMany({
          where: {
            id: existing.sourceQuote.id,
            convertedSaleId: id,
            invoiceNumber: { not: null },
            OR: [{ invoiceStatus: "GENERATED" }, { invoiceStatus: null }],
          },
          data: {
            invoiceStatus: "VOIDED",
            invoiceStatusUpdatedAt: new Date(),
          },
        });
      }
      return updatedSale;
    });

    return NextResponse.json({ success: true, data: cancelled });
  } catch (error: unknown) {
    if (error instanceof QuoteServiceError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
