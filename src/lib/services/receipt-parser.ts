import { getTodayISORD } from "@/lib/utils";
import type { ExpenseType } from "./accounting";

export interface OcrWord {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ReceiptCatalogSupplier {
  id: string;
  name: string;
}

export interface ReceiptCatalogIngredient {
  id: string;
  name: string;
  category: string;
  packageUnit: string;
}

export interface ParsedReceiptItem {
  concept: string;
  expenseType: ExpenseType;
  ingredientId: string | null;
  quantity: number;
  unit: string;
  unitPriceCents: number;
  amountCents: number;
}

export interface ParsedReceiptResult {
  supplierId: string | null;
  supplierName: string;
  invoiceDate: string;
  invoiceRef: string | null;
  paymentMethod: "EFECTIVO" | "TRANSFERENCIA" | "TARJETA";
  detectedTotalCents: number | null;
  items: ParsedReceiptItem[];
  warnings: string[];
}

const SKIP_LINE_NORM_RE =
  /\b(sub\s*total|itbis|i\s*t\s*b\s*i\s*s|iva|tax|total|cambio|devuelta|efectivo|cash|tarjeta|card|visa|mastercard|pago|pagado|rnc|ncf|autoriz(?:acion)?|aprobaci(?:on)?|terminal|cajero|caja\s+registradora|caja\s*(?:no|num)?\s*\d+|telefono|tel|direccion|gracias|cliente|consumidor|final|fecha|hora|factura|recibo|ticket|comprobante|descuento|propina|saldo|vuelto|cantidad|precio|descripcion|importe|articulo|producto)\b/;

const TOTAL_EXCLUDE_NORM_RE =
  /\b(sub\s*total|itbis|iva|tax|ahorro|descuento|articulos|items|cantidad|cambio|devuelta|efectivo)\b/;

const UTENSIL_KW_RE =
  /\b(molde|batidora|espatula|espátula|rodillo|manga|duya|boquilla|bandeja|báscula|bascula|balanza|taza\s*medidora|medidor|termometro|termómetro|rejilla|brocha|colador|tamiz|cortador|cuchillo|bowl|bol|olla|sarten|sartén|horno|licuadora|plato\s*giratorio|base\s*giratoria|utensilio|herramienta|pinza|raspa|cuchara|tenedor|tijera|pelador)\b/i;

const PACKAGING_KW_RE =
  /\b(caja|cajas|capacillo|capacillos|lazo|cinta|domo|vaso|vasos|tapa|tapas|etiqueta|sticker|servilleta|funda|bolsa|empaque|embalaje|papel\s*(encerado|aluminio|film|plastico|plástico)|envase|bandejita|base\s*carton|base\s*cartón|portacupcake|tarjetica|cajita)\b/i;

const OPERATIONAL_KW_RE =
  /\b(gas|electricidad|edeeste|edenorte|edesur|luz|agua|coraasan|internet|claro|altice|telefono|teléfono|delivery|envio|envío|transporte|uber|gasolina|combustible|limpieza|cloro|detergente|jabon|jabón|desinfectante|publicidad|instagram|meta\s*ads|alquiler|renta|mantenimiento)\b/i;

const UNIT_PREFIX_RE = /^(lb|lbs|kg|g|gr|oz|ml|l|lt|lts|gal)\b/i;

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isSummaryOrMetaLine(line: string): boolean {
  return SKIP_LINE_NORM_RE.test(normalizeText(line));
}

/**
 * Agrupa palabras OCR por fila visual (banda vertical Y) y ordena izquierda -> derecha.
 */
export function reconstructVisualRows(words: OcrWord[]): string[] {
  const validWords = words.filter((w) => w.text.trim().length > 0);
  if (validWords.length === 0) return [];

  const sorted = [...validWords].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: Array<{ avgY: number; avgH: number; words: OcrWord[] }> = [];

  for (const word of sorted) {
    const centerY = word.y + word.h / 2;
    let matchedRow = rows.find((row) => {
      const tol = Math.max(8, Math.min(row.avgH, word.h || row.avgH) * 0.65);
      return Math.abs(centerY - row.avgY) <= tol;
    });
    if (!matchedRow) {
      matchedRow = { avgY: centerY, avgH: word.h || 14, words: [] };
      rows.push(matchedRow);
    }
    matchedRow.words.push(word);
    const n = matchedRow.words.length;
    matchedRow.avgY = (matchedRow.avgY * (n - 1) + centerY) / n;
    matchedRow.avgH = (matchedRow.avgH * (n - 1) + (word.h || 14)) / n;
  }

  return rows
    .sort((a, b) => a.avgY - b.avgY)
    .map((row) =>
      row.words
        .sort((a, b) => a.x - b.x)
        .map((w) => w.text.trim())
        .join(" ")
    )
    .filter((line) => line.length > 0);
}

/** Convierte texto monetario RD/US ("1,245.50", "245,00", "12,5") a centavos enteros. */
export function parseMoneyToCents(raw: string): number | null {
  const cleaned = raw.replace(/[^0-9.,]/g, "").trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  const hasComma = cleaned.includes(",");
  const hasDot = cleaned.includes(".");
  if (hasComma && hasDot) {
    normalized =
      cleaned.lastIndexOf(".") > cleaned.lastIndexOf(",")
        ? cleaned.replace(/,/g, "")
        : cleaned.replace(/\./g, "").replace(",", ".");
  } else if (hasComma) {
    const parts = cleaned.split(",");
    const decLen = parts[parts.length - 1].length;
    normalized = decLen === 1 || decLen === 2 ? cleaned.replace(",", ".") : cleaned.replace(/,/g, "");
  }

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 10_000_000) return null;
  return Math.round(parsed * 100);
}

function isReasonableReceiptDate(year: number, month: number, day: number): boolean {
  const maxYear = new Date().getFullYear() + 1;
  if (year < 2015 || year > maxYear) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export function extractReceiptDate(lines: string[]): string | null {
  for (const line of lines) {
    const isoMatch = /\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/.exec(line);
    if (isoMatch) {
      const [y, m, d] = [Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3])];
      if (isReasonableReceiptDate(y, m, d)) {
        return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      }
    }
    const dmyMatch = /\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2}|\d{2})\b/.exec(line);
    if (dmyMatch) {
      const d = Number(dmyMatch[1]);
      const m = Number(dmyMatch[2]);
      const rawYear = Number(dmyMatch[3]);
      const y = rawYear < 100 ? 2000 + rawYear : rawYear;
      if (isReasonableReceiptDate(y, m, d)) {
        return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      }
    }
  }
  return null;
}

export function extractInvoiceRef(lines: string[]): string | null {
  // Primera pasada: prioriza siempre NCF / e-CF dominicano real
  for (const line of lines) {
    const ncfMatch = /\b((?:B0[1-4]|B1[1-7]|E3[1-4]|E4[1-7])[0-9]{8,10})\b/i.exec(line);
    if (ncfMatch) return ncfMatch[1].toUpperCase();
  }
  // Segunda pasada: factura/recibo exigiendo frontera de palabra (no captura "TELEFONO:")
  for (const line of lines) {
    if (/\b(?:tel(?:efono)?|cel(?:ular)?|rnc)\b/i.test(normalizeText(line))) continue;
    const facMatch = /\b(?:factura|fact\.?|recibo|no\.?)\s*:?\s*#?\s*([A-Z0-9-]{3,20})/i.exec(line);
    if (facMatch && /\d/.test(facMatch[1])) return facMatch[1].toUpperCase();
  }
  return null;
}

export function detectPaymentMethod(lines: string[]): "EFECTIVO" | "TRANSFERENCIA" | "TARJETA" {
  const joined = normalizeText(lines.join(" "));
  if (/\b(transferencia|ach|bhd|banreservas|popular|scotiabank)\b/.test(joined)) return "TRANSFERENCIA";
  if (/\b(tarjeta|visa|mastercard|debito|credito|card|pos)\b/.test(joined)) return "TARJETA";
  return "EFECTIVO";
}

function matchSupplier(
  lines: string[],
  suppliers: ReceiptCatalogSupplier[]
): { supplierId: string | null; supplierName: string } {
  const topLines = lines.slice(0, 6);
  const topJoined = normalizeText(topLines.join(" "));

  for (const sup of suppliers) {
    const normSup = normalizeText(sup.name);
    if (normSup.length >= 3 && topJoined.includes(normSup)) {
      return { supplierId: sup.id, supplierName: sup.name };
    }
  }

  const candidate = topLines.find((line) => {
    const norm = normalizeText(line);
    if (norm.length < 3) return false;
    if (/\b(rnc|ncf|fecha|factura|tel|telefono|direccion|santiago|santo domingo|consumidor)\b/.test(norm)) {
      return false;
    }
    return /[a-z]/i.test(line);
  });

  return { supplierId: null, supplierName: candidate ? candidate.slice(0, 120) : "" };
}

export function extractTotalCents(lines: string[]): number | null {
  let lastTotal: number | null = null;
  for (const line of lines) {
    const norm = normalizeText(line);
    if (TOTAL_EXCLUDE_NORM_RE.test(norm)) continue;
    if (/\b(total|neto\s*a\s*pagar|monto\s*total|a\s*pagar)\b/.test(norm)) {
      const amounts = line.match(/\b\d{1,3}(?:[.,]\d{3})+[.,]\d{2}\b|\b\d+(?:[.,]\d{1,2})\b/g);
      if (amounts && amounts.length > 0) {
        const cents = parseMoneyToCents(amounts[amounts.length - 1]);
        if (cents !== null) lastTotal = cents;
      }
    }
  }
  return lastTotal;
}

export function classifyExpenseItem(
  concept: string,
  ingredients: ReceiptCatalogIngredient[]
): { expenseType: ExpenseType; ingredientId: string | null; unit: string } {
  const normConcept = normalizeText(concept);
  const conceptTokens = normConcept.split(" ").filter((t) => t.length >= 3);

  let bestMatch: { ing: ReceiptCatalogIngredient; score: number } | null = null;
  for (const ing of ingredients) {
    const normIng = normalizeText(ing.name);
    if (normIng.length < 3) continue;
    if (normConcept.includes(normIng) || normIng.includes(normConcept)) {
      const score = Math.min(normIng.length, normConcept.length) + 10;
      if (!bestMatch || score > bestMatch.score) bestMatch = { ing, score };
      continue;
    }
    const ingTokens = normIng.split(" ").filter((t) => t.length >= 3);
    const shared = conceptTokens.filter((t) => ingTokens.includes(t)).length;
    if (shared >= 2 || (shared === 1 && ingTokens.length === 1 && conceptTokens[0] === ingTokens[0])) {
      const score = shared * 5;
      if (!bestMatch || score > bestMatch.score) bestMatch = { ing, score };
    }
  }

  if (bestMatch) {
    const cat = bestMatch.ing.category;
    const mappedType: ExpenseType =
      cat === "UTENSIL"
        ? "UTENSIL"
        : cat === "PACKAGING" || cat === "DECORATION"
        ? "PACKAGING"
        : "INGREDIENT";
    return {
      expenseType: mappedType,
      ingredientId: bestMatch.ing.id,
      unit: bestMatch.ing.packageUnit || "unidad",
    };
  }

  if (UTENSIL_KW_RE.test(concept)) return { expenseType: "UTENSIL", ingredientId: null, unit: "unidad" };
  if (PACKAGING_KW_RE.test(concept)) return { expenseType: "PACKAGING", ingredientId: null, unit: "unidad" };
  if (OPERATIONAL_KW_RE.test(concept)) return { expenseType: "OPERATIONAL", ingredientId: null, unit: "servicio" };
  return { expenseType: "INGREDIENT", ingredientId: null, unit: "unidad" };
}

function parseLineItem(
  line: string,
  ingredients: ReceiptCatalogIngredient[]
): ParsedReceiptItem | null {
  const trimmed = line.replace(/\s+/g, " ").trim();
  if (trimmed.length < 4 || isSummaryOrMetaLine(trimmed)) return null;

  const trailingAmountMatch = /(?:^|\s)(?:RD\$|\$)?\s*(\d{1,3}(?:[.,]\d{3})+[.,]\d{2}|\d+(?:[.,]\d{2}))\s*[A-Z]?\s*$/i.exec(
    trimmed
  );
  if (!trailingAmountMatch) return null;

  const amountCents = parseMoneyToCents(trailingAmountMatch[1]);
  if (amountCents === null || amountCents < 100) return null;

  let leftPart = trimmed.slice(0, trailingAmountMatch.index).replace(/(?:RD\$|\$)\s*$/i, "").trim();
  if (!leftPart || !/[a-zA-Z]{2,}/.test(leftPart)) return null;

  let quantity = 1;
  let unitPriceCents = amountCents;

  const qtyMulMatch = /^(\d+(?:[.,]\d+)?)\s*[xX*]\s*(?:RD\$|\$)?\s*(\d+(?:[.,]\d{2})?)\s+(.+)$/.exec(
    leftPart
  );
  if (qtyMulMatch) {
    const q = Number.parseFloat(qtyMulMatch[1].replace(",", "."));
    const up = parseMoneyToCents(qtyMulMatch[2]);
    if (Number.isFinite(q) && q > 0 && up) {
      quantity = q;
      unitPriceCents = up;
      leftPart = qtyMulMatch[3].trim();
    }
  } else {
    const leadingQtyMatch = /^(\d+(?:[.,]\d+)?)\s+(?:x\s+)?(.+)$/i.exec(leftPart);
    if (leadingQtyMatch && !UNIT_PREFIX_RE.test(leadingQtyMatch[2])) {
      const q = Number.parseFloat(leadingQtyMatch[1].replace(",", "."));
      if (Number.isFinite(q) && q > 0 && q <= 500) {
        quantity = q;
        unitPriceCents = Math.round(amountCents / q);
        leftPart = leadingQtyMatch[2].trim();
      }
    }
  }

  const concept = leftPart.replace(/^[-–—:•\s]+|[-–—:•\s]+$/g, "").slice(0, 180);
  if (concept.length < 2 || !/[a-zA-Z]{2,}/.test(concept)) return null;

  const classified = classifyExpenseItem(concept, ingredients);
  return {
    concept,
    expenseType: classified.expenseType,
    ingredientId: classified.ingredientId,
    quantity,
    unit: classified.unit,
    unitPriceCents,
    amountCents,
  };
}

export function parseReceiptFromRows(
  rows: string[],
  catalogs: {
    suppliers: ReceiptCatalogSupplier[];
    ingredients: ReceiptCatalogIngredient[];
  }
): ParsedReceiptResult {
  const warnings: string[] = [];
  const { supplierId, supplierName } = matchSupplier(rows, catalogs.suppliers);
  const invoiceDate = extractReceiptDate(rows) ?? getTodayISORD();
  const invoiceRef = extractInvoiceRef(rows);
  const paymentMethod = detectPaymentMethod(rows);
  const detectedTotalCents = extractTotalCents(rows);

  const items: ParsedReceiptItem[] = [];
  for (const row of rows) {
    const parsed = parseLineItem(row, catalogs.ingredients);
    if (!parsed) continue;
    if (detectedTotalCents !== null && parsed.amountCents > detectedTotalCents * 1.05) continue;
    items.push(parsed);
  }

  if (items.length === 0) {
    warnings.push(
      "No se pudieron separar las líneas automáticamente. Revisa la imagen y completa los datos antes de guardar."
    );
    items.push({
      concept: supplierName ? `Compra en ${supplierName}` : "Compra según factura",
      expenseType: "INGREDIENT",
      ingredientId: null,
      quantity: 1,
      unit: "unidad",
      unitPriceCents: detectedTotalCents ?? 0,
      amountCents: detectedTotalCents ?? 0,
    });
  } else if (detectedTotalCents !== null) {
    const sum = items.reduce((acc, it) => acc + it.amountCents, 0);
    if (Math.abs(sum - detectedTotalCents) > 200) {
      warnings.push(
        "La suma de las líneas detectadas difiere del total leído. Verifica cantidades, ITBIS o descuentos."
      );
    }
  }

  return {
    supplierId,
    supplierName,
    invoiceDate,
    invoiceRef,
    paymentMethod,
    detectedTotalCents,
    items: items.slice(0, 80),
    warnings,
  };
}
