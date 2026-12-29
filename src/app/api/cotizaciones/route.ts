import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/client";
import { prisma } from "@/lib/prisma";
import { getErrorMessage, getPrismaErrorCode, parseCalendarDateRD } from "@/lib/utils";
import {
  INVOICE_STATUSES,
  QUOTE_INCLUDE,
  QUOTE_STATUSES,
  QuoteServiceError,
  buildQuoteItems,
  cancelQuoteAtomic,
  convertQuoteToInvoiceTx,
  generateNextQuoteNumber,
  isQuoteInvoiced,
  resolveCustomerIdChecked,
  updateInvoiceStatusAtomic,
  updateQuoteAtomic,
} from "@/lib/services/quotes";

const quoteStatusSchema = z.enum(QUOTE_STATUSES);
const invoiceStatusSchema = z.enum(INVOICE_STATUSES);

const updateInvoiceStatusSchema = z.object({
  id: z.string().trim().min(1, "ID requerido"),
  invoiceStatus: invoiceStatusSchema,
});

const quoteItemSchema = z.object({
  presentationId: z.string().trim().min(1).optional().nullable(),
  productName: z.string().trim().min(1, "El nombre del producto es requerido").max(200),
  sizeLabel: z.string().trim().max(80).optional().nullable(),
  unitPriceCents: z.coerce.number().int().min(0, "El precio no puede ser negativo"),
  quantity: z.coerce.number().finite().positive("La cantidad debe ser mayor a 0").max(100000),
});

const logoDataUrlSchema = z
  .string()
  .max(2_000_000, "El logo supera el tamaño máximo permitido")
  .refine(
    (val) =>
      val === "" ||
      val === "/logo.png" ||
      /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(val),
    "Formato de logo inválido (usa PNG, JPG o WEBP)"
  )
  .optional()
  .nullable();

const createQuoteSchema = z.object({
  quoteDate: z.string().trim().optional().nullable(),
  businessName: z.string().trim().min(1).max(120).default("K_Sweetrd"),
  businessCity: z.string().trim().max(150).default("Santiago, República Dominicana"),
  businessPhone: z.string().trim().max(60).default("849-279-5641"),
  logoDataUrl: logoDataUrlSchema,
  customerId: z.string().trim().min(1).optional().nullable(),
  customerName: z.string().trim().min(1, "El nombre del cliente es requerido").max(180),
  status: quoteStatusSchema.default("DRAFT"),
  discountCents: z.coerce.number().int().min(0).default(0),
  shippingCents: z.coerce.number().int().min(0).default(0),
  notes: z.string().trim().max(1000).optional().nullable(),
  receivedBy: z.string().trim().max(120).optional().nullable(),
  deliveredBy: z.string().trim().max(120).optional().nullable(),
  items: z.array(quoteItemSchema).min(1, "Agrega al menos un producto a la cotización"),
});

const updateQuoteSchema = z.object({
  id: z.string().trim().min(1, "ID requerido"),
  quoteDate: z.string().trim().optional().nullable(),
  businessName: z.string().trim().min(1).max(120).optional(),
  businessCity: z.string().trim().max(150).optional(),
  businessPhone: z.string().trim().max(60).optional(),
  logoDataUrl: logoDataUrlSchema,
  customerId: z.string().trim().min(1).optional().nullable(),
  customerName: z.string().trim().min(1).max(180).optional(),
  status: quoteStatusSchema.optional(),
  discountCents: z.coerce.number().int().min(0).optional(),
  shippingCents: z.coerce.number().int().min(0).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
  receivedBy: z.string().trim().max(120).optional().nullable(),
  deliveredBy: z.string().trim().max(120).optional().nullable(),
  items: z.array(quoteItemSchema).min(1).optional(),
});

async function parseJsonSafe(request: Request): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try {
    return { ok: true, body: await request.json() };
  } catch {
    return { ok: false };
  }
}

function mapQuoteError(error: unknown, fallback: string) {
  if (error instanceof QuoteServiceError) {
    return NextResponse.json({ success: false, error: error.message }, { status: error.status });
  }
  const code = getPrismaErrorCode(error);
  if (code === "P2002") {
    return NextResponse.json(
      { success: false, error: "Conflicto de numeración o factura ya generada" },
      { status: 409 }
    );
  }
  if (code === "P2003") {
    return NextResponse.json({ success: false, error: "Referencia inválida" }, { status: 400 });
  }
  if (code === "P2025") {
    return NextResponse.json({ success: false, error: "Cotización no encontrada" }, { status: 404 });
  }
  return NextResponse.json({ success: false, error: getErrorMessage(error, fallback) }, { status: 500 });
}

// GET /api/cotizaciones
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");

    const where: Prisma.QuoteWhereInput = {};
    if (status && status !== "ALL") {
      const parsedStatus = quoteStatusSchema.safeParse(status);
      if (!parsedStatus.success) {
        return NextResponse.json({ success: false, error: "Estado inválido" }, { status: 400 });
      }
      where.status = parsedStatus.data;
    } else {
      where.status = { not: "CANCELLED" };
    }

    const quotes = await prisma.quote.findMany({
      where,
      include: { ...QUOTE_INCLUDE },
      orderBy: [{ quoteDate: "desc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({ success: true, data: quotes });
  } catch (error: unknown) {
    return mapQuoteError(error, "Error al cargar cotizaciones");
  }
}

// POST /api/cotizaciones
export async function POST(request: Request) {
  try {
    const jsonResult = await parseJsonSafe(request);
    if (!jsonResult.ok) {
      return NextResponse.json({ success: false, error: "Cuerpo JSON inválido" }, { status: 400 });
    }

    const parsed = createQuoteSchema.safeParse(jsonResult.body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const validDate = input.quoteDate ? parseCalendarDateRD(input.quoteDate, "noon") : new Date();
    if (!validDate) {
      return NextResponse.json({ success: false, error: "Fecha de cotización inválida" }, { status: 400 });
    }

    const { formattedItems, subtotalCents } = buildQuoteItems(input.items);
    if (input.discountCents > subtotalCents + input.shippingCents) {
      return NextResponse.json(
        { success: false, error: "El descuento no puede superar el subtotal más el envío" },
        { status: 400 }
      );
    }
    const totalCents = subtotalCents + input.shippingCents - input.discountCents;

    const created = await prisma.$transaction(async (tx) => {
      const [quoteNumber, resolvedCustomerId] = await Promise.all([
        generateNextQuoteNumber(tx),
        resolveCustomerIdChecked(tx, input.customerId, input.customerName),
      ]);

      const quote = await tx.quote.create({
        data: {
          quoteNumber,
          quoteDate: validDate,
          businessName: input.businessName,
          businessCity: input.businessCity,
          businessPhone: input.businessPhone,
          logoDataUrl: input.logoDataUrl === "" ? null : input.logoDataUrl ?? "/logo.png",
          customerId: resolvedCustomerId,
          customerName: input.customerName,
          status: input.status,
          subtotalCents,
          discountCents: input.discountCents,
          shippingCents: input.shippingCents,
          totalCents,
          notes: input.notes || null,
          receivedBy: input.receivedBy || null,
          deliveredBy: input.deliveredBy || null,
          items: { create: formattedItems },
        },
        include: { ...QUOTE_INCLUDE },
      });

      return input.status === "APPROVED" ? convertQuoteToInvoiceTx(tx, quote.id) : quote;
    });

    return NextResponse.json(
      { success: true, data: created, invoiced: isQuoteInvoiced(created) },
      { status: 201 }
    );
  } catch (error: unknown) {
    return mapQuoteError(error, "Error al crear cotización");
  }
}

// PUT /api/cotizaciones
export async function PUT(request: Request) {
  try {
    const jsonResult = await parseJsonSafe(request);
    if (!jsonResult.ok) {
      return NextResponse.json({ success: false, error: "Cuerpo JSON inválido" }, { status: 400 });
    }

    const parsed = updateQuoteSchema.safeParse(jsonResult.body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const updated = await updateQuoteAtomic(parsed.data);
    return NextResponse.json({
      success: true,
      data: updated,
      invoiced: isQuoteInvoiced(updated),
    });
  } catch (error: unknown) {
    return mapQuoteError(error, "Error al actualizar cotización");
  }
}

// PATCH /api/cotizaciones — Cambiar estado de factura generada (GENERATED | VOIDED | RETURNED)
export async function PATCH(request: Request) {
  try {
    const jsonResult = await parseJsonSafe(request);
    if (!jsonResult.ok) {
      return NextResponse.json({ success: false, error: "Cuerpo JSON inválido" }, { status: 400 });
    }

    const parsed = updateInvoiceStatusSchema.safeParse(jsonResult.body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Estado de factura inválido" },
        { status: 400 }
      );
    }

    const updated = await updateInvoiceStatusAtomic(parsed.data.id, parsed.data.invoiceStatus);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: unknown) {
    return mapQuoteError(error, "Error al cambiar estado de la factura");
  }
}

// DELETE /api/cotizaciones — Cancelación lógica únicamente para cotizaciones no facturadas
export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json({ success: false, error: "ID requerido" }, { status: 400 });
    }

    const cancelled = await cancelQuoteAtomic(id);
    return NextResponse.json({ success: true, data: cancelled });
  } catch (error: unknown) {
    return mapQuoteError(error, "Error al cancelar cotización");
  }
}
