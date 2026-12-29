import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/lib/prisma";
import {
  cancelQuoteAtomic,
  getEffectiveInvoiceStatus,
  updateInvoiceStatusAtomic,
  updateQuoteAtomic,
} from "../../src/lib/services/quotes";
import {
  INVOICE_STATUS_META,
  getPaymentBadge,
} from "../../src/components/cotizaciones/types";

const createdQuoteIds: string[] = [];
const createdSaleIds: string[] = [];
const createdCustomerIds: string[] = [];
const createdWeeklyCloseIds: string[] = [];

async function seedDraftQuote(customerName: string, totalCents = 150000) {
  const customer = await prisma.customer.create({
    data: { name: customerName, isActive: true },
  });
  createdCustomerIds.push(customer.id);

  const uniqueNum = `COT-TEST-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const quote = await prisma.quote.create({
    data: {
      quoteNumber: uniqueNum,
      customerId: customer.id,
      customerName: customer.name,
      status: "SENT",
      subtotalCents: totalCents,
      discountCents: 0,
      shippingCents: 0,
      totalCents,
      items: {
        create: [
          {
            productName: "Brownie Caja 12 Test",
            sizeLabel: "12 uds",
            unitPriceCents: totalCents,
            quantity: 1,
            totalCents,
          },
        ],
      },
    },
  });
  createdQuoteIds.push(quote.id);
  return { quote, customer };
}

afterAll(async () => {
  for (const qId of createdQuoteIds) {
    await prisma.quote.deleteMany({ where: { id: qId } });
  }
  for (const sId of createdSaleIds) {
    await prisma.sale.deleteMany({ where: { id: sId } });
  }
  for (const wcId of createdWeeklyCloseIds) {
    await prisma.weeklyClose.deleteMany({ where: { id: wcId } });
  }
  for (const cId of createdCustomerIds) {
    await prisma.customer.deleteMany({ where: { id: cId } });
  }
  await prisma.$disconnect();
});

describe("quotes-invoice-lifecycle", () => {
  it("calcula estado efectivo y badges correctamente para GENERATED, VOIDED y RETURNED", () => {
    expect(getEffectiveInvoiceStatus({ invoiceNumber: null, convertedSaleId: null })).toBeNull();
    expect(getEffectiveInvoiceStatus({ invoiceNumber: "FAC-0001", invoiceStatus: null })).toBe(
      "GENERATED"
    );
    expect(getEffectiveInvoiceStatus({ invoiceNumber: "FAC-0001", invoiceStatus: "VOIDED" })).toBe(
      "VOIDED"
    );
    expect(getEffectiveInvoiceStatus({ invoiceNumber: "FAC-0001", invoiceStatus: "RETURNED" })).toBe(
      "RETURNED"
    );

    expect(INVOICE_STATUS_META.GENERATED.label).toBe("Generada");
    expect(INVOICE_STATUS_META.VOIDED.label).toBe("Anulada");
    expect(INVOICE_STATUS_META.RETURNED.label).toBe("Devuelta");

    expect(getPaymentBadge(null, "VOIDED").label).toBe("Factura anulada");
    expect(getPaymentBadge(null, "RETURNED").label).toBe("Factura devuelta");
    expect(
      getPaymentBadge(
        {
          id: "s1",
          saleDate: "2026-12-29T12:00:00Z",
          totalCents: 10000,
          collectedCents: 10000,
          balanceCents: 0,
          paymentMethod: "EFECTIVO",
          status: "ACTIVE",
        },
        "GENERATED"
      ).label
    ).toBe("Pagada");
  });

  it("edita items y emite factura final atomicamente, y sincroniza VOIDED/RETURNED/GENERATED con la venta", async () => {
    const { quote } = await seedDraftQuote("__TEST_LIFECYCLE_A__", 100000);

    const invoiced = await updateQuoteAtomic({
      id: quote.id,
      status: "APPROVED",
      discountCents: 10000,
      items: [
        {
          productName: "Quesillo Grande Test",
          sizeLabel: "8 pulg",
          unitPriceCents: 180000,
          quantity: 1,
        },
      ],
    });
    expect(invoiced.invoiceNumber).toMatch(/^FAC-\d+$/);
    expect(invoiced.invoiceStatus).toBe("GENERATED");
    expect(invoiced.totalCents).toBe(170000);
    expect(invoiced.convertedSaleId).toBeTruthy();
    if (invoiced.convertedSaleId) createdSaleIds.push(invoiced.convertedSaleId);

    // Bloqueo 409 al intentar editar items de factura ya emitida
    await expect(
      updateQuoteAtomic({
        id: quote.id,
        discountCents: 5000,
      })
    ).rejects.toMatchObject({ status: 409 });

    // GENERATED -> VOIDED cancela la venta vinculada
    const voided = await updateInvoiceStatusAtomic(quote.id, "VOIDED");
    expect(voided.invoiceStatus).toBe("VOIDED");
    expect(voided.convertedSale?.status).toBe("CANCELLED");

    // VOIDED -> RETURNED mantiene la venta cancelada
    const returned = await updateInvoiceStatusAtomic(quote.id, "RETURNED");
    expect(returned.invoiceStatus).toBe("RETURNED");
    expect(returned.convertedSale?.status).toBe("CANCELLED");

    // RETURNED -> GENERATED reactiva la venta
    const reactivated = await updateInvoiceStatusAtomic(quote.id, "GENERATED");
    expect(reactivated.invoiceStatus).toBe("GENERATED");
    expect(reactivated.convertedSale?.status).toBe("ACTIVE");
  });

  it("impide eliminar cualquier factura (solo anular o devolver) y permite cancelar cotizaciones no facturadas", async () => {
    // 1. Cotizacion no facturada si puede cancelarse
    const { quote: qDraft } = await seedDraftQuote("__TEST_CANCEL_DRAFT__", 50000);
    await expect(updateInvoiceStatusAtomic(qDraft.id, "VOIDED")).rejects.toMatchObject({
      status: 409,
    });
    const cancelledDraft = await cancelQuoteAtomic(qDraft.id);
    expect(cancelledDraft.status).toBe("CANCELLED");

    // 2. Factura GENERATED sin cobros NO puede eliminarse
    const { quote: qGen } = await seedDraftQuote("__TEST_NO_DELETE_GEN__", 80000);
    const invGen = await updateQuoteAtomic({ id: qGen.id, status: "APPROVED" });
    createdSaleIds.push(invGen.convertedSaleId!);
    await expect(cancelQuoteAtomic(qGen.id)).rejects.toMatchObject({ status: 409 });

    // 3. Factura VOIDED tampoco puede eliminarse
    const voided = await updateInvoiceStatusAtomic(qGen.id, "VOIDED");
    expect(voided.invoiceStatus).toBe("VOIDED");
    await expect(cancelQuoteAtomic(qGen.id)).rejects.toMatchObject({ status: 409 });

    // 4. Factura RETURNED tampoco puede eliminarse
    const returned = await updateInvoiceStatusAtomic(qGen.id, "RETURNED");
    expect(returned.invoiceStatus).toBe("RETURNED");
    await expect(cancelQuoteAtomic(qGen.id)).rejects.toMatchObject({ status: 409 });

    // 5. Factura en cuadre semanal cerrado bloquea cambios de estado
    const closedStart = new Date("2020-01-06T00:00:00.000Z");
    const closedEnd = new Date("2020-01-12T23:59:59.999Z");
    const closedWeek = await prisma.weeklyClose.create({
      data: {
        weekStart: closedStart,
        weekEnd: closedEnd,
        isClosed: true,
        closedAt: new Date(),
      },
    });
    createdWeeklyCloseIds.push(closedWeek.id);

    const { quote: qClosed } = await seedDraftQuote("__TEST_GUARD_CLOSED__", 40000);
    const invClosed = await updateQuoteAtomic({ id: qClosed.id, status: "APPROVED" });
    const saleClosedId = invClosed.convertedSaleId!;
    createdSaleIds.push(saleClosedId);

    await prisma.sale.update({
      where: { id: saleClosedId },
      data: {
        saleDate: new Date("2020-01-08T16:00:00.000Z"),
        weeklyCloseId: closedWeek.id,
      },
    });

    await expect(updateInvoiceStatusAtomic(qClosed.id, "VOIDED")).rejects.toMatchObject({
      status: 409,
    });
    await expect(cancelQuoteAtomic(qClosed.id)).rejects.toMatchObject({
      status: 409,
    });
  });
});
