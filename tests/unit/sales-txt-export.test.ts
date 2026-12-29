import { describe, expect, it } from "vitest";
import {
  aggregateSalesByCustomer,
  buildSalesTxtFilename,
  formatSalesSummaryByCustomerTxt,
  SaleForTxt,
} from "../../src/lib/services/sales-txt-export";

function makeSale(overrides: Partial<SaleForTxt> & Pick<SaleForTxt, "id" | "items">): SaleForTxt {
  return {
    saleDate: "2026-12-28T16:00:00.000Z",
    customerId: null,
    customerName: null,
    customer: null,
    saleType: "SALE",
    shippingCents: 0,
    discountCents: 0,
    productionBatch: null,
    totalCents: 0,
    collectedCents: 0,
    balanceCents: 0,
    sourceQuote: null,
    ...overrides,
  };
}

describe("sales-txt-export", () => {
  it("agrupa multiples ventas por cliente (case-insensitive) y usa Consumidor Final como respaldo", () => {
    const sales: SaleForTxt[] = [
      makeSale({
        id: "s1",
        customer: { id: "c1", name: "María Pérez" },
        shippingCents: 15000,
        discountCents: 5000,
        totalCents: 110000,
        collectedCents: 60000,
        balanceCents: 50000,
        items: [
          { productName: "Brownie — Caja de 12", quantity: 1, unitPriceCents: 100000, totalCents: 100000 },
        ],
      }),
      makeSale({
        id: "s2",
        customerName: "  maría pérez ",
        totalCents: 50000,
        collectedCents: 50000,
        balanceCents: 0,
        items: [
          { productName: "Brownie — Caja de 12", quantity: 1, unitPriceCents: 50000, totalCents: 50000 },
        ],
      }),
      makeSale({
        id: "s3",
        customerName: "   ",
        totalCents: 25000,
        collectedCents: 25000,
        balanceCents: 0,
        items: [
          { productName: "Quesillo — Porción", quantity: 2, unitPriceCents: 12500, totalCents: 25000 },
        ],
      }),
    ];

    const report = aggregateSalesByCustomer(sales);
    expect(report.customers).toHaveLength(2);
    expect(report.totalOrders).toBe(3);
    expect(report.totalInvoicedCents).toBe(185000);
    expect(report.totalCollectedCents).toBe(135000);
    expect(report.totalBalanceCents).toBe(50000);

    const maria = report.customers[0];
    expect(maria.customerName).toBe("María Pérez");
    expect(maria.ordersCount).toBe(2);
    expect(maria.shippingCents).toBe(15000);
    expect(maria.discountCents).toBe(5000);
    expect(maria.totalCents).toBe(160000);
    expect(maria.collectedCents).toBe(110000);
    expect(maria.balanceCents).toBe(50000);
    expect(maria.products).toEqual([
      { productName: "Brownie — Caja de 12", saleType: "SALE", quantity: 2, totalCents: 150000 },
    ]);

    expect(report.customers[1].customerName).toBe("Consumidor Final");
  });

  it("acumula productos por cliente y en el resumen general sin mezclar ventas con regalos o consumo", () => {
    const sales: SaleForTxt[] = [
      makeSale({
        id: "s1",
        customer: { id: "c1", name: "Ana" },
        saleType: "SALE",
        totalCents: 70000,
        collectedCents: 70000,
        balanceCents: 0,
        items: [
          { productName: "Tres Leches — Shot", quantity: 3, unitPriceCents: 15000, totalCents: 45000 },
          { productName: "Brownie — Individual", quantity: 1, unitPriceCents: 25000, totalCents: 25000 },
        ],
      }),
      makeSale({
        id: "s2",
        customer: { id: "c1", name: "Ana" },
        saleType: "GIFT",
        totalCents: 99999,
        collectedCents: 99999,
        balanceCents: 0,
        items: [
          { productName: "Tres Leches — Shot", quantity: 2, unitPriceCents: 15000, totalCents: 30000 },
        ],
      }),
      makeSale({
        id: "s3",
        customer: { id: "c2", name: "Luis" },
        saleType: "INTERNAL",
        totalCents: 50000,
        collectedCents: 0,
        balanceCents: 50000,
        items: [
          { productName: "Quesillo — Entero", quantity: 1, unitPriceCents: 50000, totalCents: 50000 },
        ],
      }),
    ];

    const txt = formatSalesSummaryByCustomerTxt(sales, {
      statusLabel: "Todas",
      batchLabel: "Jornada Navidad",
      generatedAt: new Date("2026-12-29T15:30:00.000Z"),
    });

    expect(txt).toContain("Total Facturado (1 venta): RD$ 700.00");
    expect(txt).toContain("Total Cobrado: RD$ 700.00");
    expect(txt).toContain("Saldo Pendiente: RD$ 0.00");
    expect(txt).toContain("Regalos / Consumo Interno (no facturados): 2");
    expect(txt).toContain("- 3x Tres Leches — Shot — RD$ 450.00");
    expect(txt).toContain("- 2x Tres Leches — Shot [Regalo] — RD$ 0.00");
    expect(txt).toContain("- 1x Quesillo — Entero [Consumo] — RD$ 0.00");
    expect(txt).toContain("RESUMEN GENERAL DE PRODUCTOS");
  });

  it("sanitiza saltos de linea y tabulaciones, formatea cantidades decimales y usa CRLF", () => {
    const sales: SaleForTxt[] = [
      makeSale({
        id: "s1",
        customerName: "Carlos\r\n\tGómez",
        totalCents: 37500,
        collectedCents: 37500,
        balanceCents: 0,
        items: [
          { productName: "Flan\nEspecial\tRD", quantity: 1.5, unitPriceCents: 25000, totalCents: 37500 },
        ],
      }),
    ];

    const txt = formatSalesSummaryByCustomerTxt(sales, {
      searchQuery: "Carlos\nGómez",
      generatedAt: new Date("2026-12-29T15:00:00.000Z"),
    });

    expect(txt).toContain("1. Carlos Gómez (1 pedido)");
    expect(txt).toContain("- 1.5x Flan Especial RD — RD$ 375.00");
    expect(txt).toContain("Filtro Busqueda: Carlos Gómez");
    expect(txt).toContain("\r\n");
    expect(txt.replace(/\r\n/g, "")).not.toContain("\n");
    expect(txt.replace(/\r\n/g, "")).not.toContain("\r");
  });

  it("maneja arreglos vacios y genera nombres de archivo seguros con fecha RD", () => {
    const emptyTxt = formatSalesSummaryByCustomerTxt([], {
      generatedAt: new Date("2026-12-29T15:00:00.000Z"),
    });
    expect(emptyTxt).toContain("No hay ventas para los filtros seleccionados.");
    expect(emptyTxt).toContain("Clientes: 0 | Pedidos: 0 | Unidades: 0");

    expect(
      buildSalesTxtFilename({
        batchFilter: "ALL",
        date: new Date("2026-12-29T02:00:00.000Z"), // 2026-12-28 22:00 en RD (UTC-4)
      })
    ).toBe("ksweet_ventas_por_cliente_2026-12-28.txt");

    expect(
      buildSalesTxtFilename({
        batchFilter: "Producción Navidad / 2026!",
        date: new Date("2026-12-29T15:00:00.000Z"),
      })
    ).toBe("ksweet_ventas_por_cliente_produccion-navidad-2026_2026-12-29.txt");
  });
});
