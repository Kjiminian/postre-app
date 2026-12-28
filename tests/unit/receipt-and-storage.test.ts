import { describe, expect, it } from "vitest";
import {
  extractInvoiceRef,
  extractReceiptDate,
  extractTotalCents,
  isSummaryOrMetaLine,
  parseMoneyToCents,
  parseReceiptFromRows,
  reconstructVisualRows,
} from "@/lib/services/receipt-parser";
import {
  detectImageFormat,
  isValidReceiptUrl,
  resolveSafeReceiptPath,
} from "@/lib/services/receipt-storage";

describe("receipt-parser (funciones productivas)", () => {
  it("reconstruye filas visuales ordenadas por banda Y y coordenada X", () => {
    const lines = reconstructVisualRows([
      { text: "245.00", x: 320, y: 100, w: 60, h: 18 },
      { text: "HARINA", x: 20, y: 102, w: 70, h: 18 },
      { text: "TOTAL", x: 20, y: 180, w: 60, h: 18 },
      { text: "595.00", x: 320, y: 180, w: 60, h: 18 },
    ]);
    expect(lines).toEqual(["HARINA 245.00", "TOTAL 595.00"]);
  });

  it("preserva productos con palabra CAJA y filtra líneas de resumen/tildes", () => {
    expect(isSummaryOrMetaLine("CAJA DE HUEVOS 280.00")).toBe(false);
    expect(isSummaryOrMetaLine("CAJA 8X8 150.00")).toBe(false);
    expect(isSummaryOrMetaLine("CAJA No. 3")).toBe(true);
    expect(isSummaryOrMetaLine("Autorización: 445566")).toBe(true);
    expect(isSummaryOrMetaLine("Teléfono: 809-555-1234")).toBe(true);
  });

  it("prioriza NCF real sobre teléfonos y evita capturar TELEFONO como factura", () => {
    expect(extractInvoiceRef(["TELEFONO: 809-555-1234", "NCF: B0200004512"])).toBe("B0200004512");
    expect(extractInvoiceRef(["TELEFONO: 809-555-1234"])).toBeNull();
    expect(extractInvoiceRef(["Factura: FAC-1042"])).toBe("FAC-1042");
  });

  it("evita que TOTAL ITBIS sobrescriba el total real", () => {
    const total = extractTotalCents(["TOTAL 595.00", "TOTAL ITBIS 35.00", "TOTAL AHORRO 20.00"]);
    expect(total).toBe(59500);
  });

  it("parsea montos RD/US incluyendo coma con 1 decimal y fechas acotadas", () => {
    expect(parseMoneyToCents("1,245.50")).toBe(124550);
    expect(parseMoneyToCents("245,00")).toBe(24500);
    expect(parseMoneyToCents("12,5")).toBe(1250);
    expect(extractReceiptDate(["Fecha: 28/12/2026"])).toBe("2026-12-28");
    expect(extractReceiptDate(["Fecha: 28/12/2099"])).toBeNull();
  });

  it("no confunde '25 LB HARINA' con cantidad 25 y mantiene CAJA DE HUEVOS", () => {
    const parsed = parseReceiptFromRows(
      [
        "LA SIRENA",
        "Fecha: 28/12/2026",
        "NCF: B0200004512",
        "25 LB HARINA 800.00",
        "CAJA DE HUEVOS 280.00",
        "MOLDE CUADRADO 8 PULG 350.00",
        "TOTAL 1430.00",
        "TOTAL ITBIS 0.00",
      ],
      { suppliers: [{ id: "s1", name: "La Sirena" }], ingredients: [] }
    );

    expect(parsed.supplierId).toBe("s1");
    expect(parsed.invoiceRef).toBe("B0200004512");
    expect(parsed.detectedTotalCents).toBe(143000);
    expect(parsed.items).toHaveLength(3);
    expect(parsed.items[0].quantity).toBe(1);
    expect(parsed.items[0].concept).toBe("25 LB HARINA");
    expect(parsed.items[1].concept).toBe("CAJA DE HUEVOS");
    expect(parsed.items[2].expenseType).toBe("UTENSIL");
  });
});

describe("receipt-storage (seguridad de archivos)", () => {
  it("valida magic bytes reales y rechaza SVG", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    expect(detectImageFormat(png)?.ext).toBe("png");
    expect(detectImageFormat(jpg)?.ext).toBe("jpg");
    expect(detectImageFormat(svg)).toBeNull();
  });

  it("bloquea path traversal y acepta solo URLs UUID válidas", () => {
    const validFile = "9c21bbe2-d952-40de-ab77-94c1127479fb.png";
    expect(resolveSafeReceiptPath(validFile)).not.toBeNull();
    expect(resolveSafeReceiptPath("../package.json")).toBeNull();
    expect(resolveSafeReceiptPath("evil.svg")).toBeNull();
    expect(isValidReceiptUrl(`/api/gastos/factura/${validFile}`)).toBe(true);
    expect(isValidReceiptUrl("/api/gastos/factura/../../secret.txt")).toBe(false);
  });
});
