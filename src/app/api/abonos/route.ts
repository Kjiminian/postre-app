import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const createPaymentSchema = z.object({
  saleId: z.string().trim().min(1, "Venta requerida"),
  amountCents: z.number().int().positive("El monto del abono debe ser mayor a 0"),
  method: z.enum(["EFECTIVO", "TRANSFERENCIA", "TARJETA"]).default("EFECTIVO"),
  reference: z.string().trim().max(150).optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
});

// POST /api/abonos — Registrar abono o cobro a una venta existente
export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = createPaymentSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const { saleId, amountCents, method, reference, notes } = parsed.data;
    const sale = await prisma.sale.findUnique({ where: { id: saleId } });
    if (!sale) {
      return NextResponse.json({ success: false, error: "Venta no encontrada" }, { status: 404 });
    }
    if (sale.status !== "ACTIVE") {
      return NextResponse.json(
        { success: false, error: "No se pueden registrar abonos en una venta anulada" },
        { status: 400 }
      );
    }
    if (sale.saleType !== "SALE") {
      return NextResponse.json(
        { success: false, error: "Los regalos o consumos internos no admiten cobros" },
        { status: 400 }
      );
    }
    if (amountCents > sale.balanceCents) {
      return NextResponse.json(
        { success: false, error: "El abono no puede superar el saldo pendiente de la venta" },
        { status: 400 }
      );
    }

    const newCollectedCents = sale.collectedCents + amountCents;
    const newBalanceCents = Math.max(0, sale.totalCents - newCollectedCents);

    const [payment, updatedSale] = await prisma.$transaction([
      prisma.payment.create({
        data: {
          saleId,
          amountCents,
          method,
          reference: reference || null,
          notes: notes || null,
        },
      }),
      prisma.sale.update({
        where: { id: saleId },
        data: {
          collectedCents: newCollectedCents,
          balanceCents: newBalanceCents,
        },
        include: { payments: true, customer: true, items: true },
      }),
    ]);

    return NextResponse.json({ success: true, data: { payment, sale: updatedSale } });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Error inesperado al registrar abono";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
