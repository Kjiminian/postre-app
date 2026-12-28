import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getErrorMessage, getTodayISORD, parseCalendarDateRD } from "@/lib/utils";
import {
  OcrWord,
  ParsedReceiptItem,
  ParsedReceiptResult,
  classifyExpenseItem,
  isSummaryOrMetaLine,
  parseReceiptFromRows,
  reconstructVisualRows,
} from "@/lib/services/receipt-parser";
import { MAX_RECEIPT_BYTES, saveReceiptBuffer } from "@/lib/services/receipt-storage";

const execFileAsync = promisify(execFile);
const OCR_SCRIPT_PATH = path.join(process.cwd(), "scripts", "ocr_receipt.ps1");
const MAX_MULTIPART_BYTES = MAX_RECEIPT_BYTES + 256 * 1024;

interface WinRtOcrOutput {
  rawText?: string;
  lines?: string[];
  words?: OcrWord[];
}

interface GeminiVisionItem {
  concept?: string;
  quantity?: number;
  unit?: string;
  unitPriceDOP?: number;
  totalDOP?: number;
  expenseType?: string;
}

interface GeminiVisionPayload {
  supplierName?: string;
  invoiceDate?: string;
  invoiceRef?: string | null;
  paymentMethod?: string;
  totalAmountDOP?: number | null;
  items?: GeminiVisionItem[];
}

interface ReceiptCatalogs {
  suppliers: Array<{ id: string; name: string }>;
  ingredients: Array<{ id: string; name: string; category: string; packageUnit: string }>;
}

async function runLocalWinRtOcr(imagePath: string): Promise<{ rows: string[]; rawText: string }> {
  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", OCR_SCRIPT_PATH, "-ImagePath", imagePath],
    { timeout: 25000, maxBuffer: 5 * 1024 * 1024, windowsHide: true }
  );

  const trimmed = stdout.trim();
  if (!trimmed) return { rows: [], rawText: "" };

  const parsed = JSON.parse(trimmed) as WinRtOcrOutput;
  const words = Array.isArray(parsed.words) ? parsed.words : [];
  const reconstructed = reconstructVisualRows(words);
  const rows = reconstructed.length > 0 ? reconstructed : Array.isArray(parsed.lines) ? parsed.lines : [];
  return { rows, rawText: rows.join("\n") || parsed.rawText || "" };
}

function normalizeVisionItems(
  rawItems: GeminiVisionItem[] | undefined,
  ingredients: ReceiptCatalogs["ingredients"]
): ParsedReceiptItem[] {
  const mapped: ParsedReceiptItem[] = [];
  for (const it of rawItems ?? []) {
    const concept = typeof it.concept === "string" ? it.concept.trim().slice(0, 180) : "";
    const totalNum = Number(it.totalDOP);
    if (!concept || isSummaryOrMetaLine(concept) || !Number.isFinite(totalNum) || totalNum <= 0) {
      continue;
    }
    const amountCents = Math.round(totalNum * 100);
    if (amountCents <= 0) continue;
    const rawQty = Number(it.quantity);
    const qty = Number.isFinite(rawQty) && rawQty > 0 && rawQty <= 100000 ? rawQty : 1;
    const rawUnitPrice = Number(it.unitPriceDOP);
    const unitPriceCents =
      Number.isFinite(rawUnitPrice) && rawUnitPrice > 0
        ? Math.round(rawUnitPrice * 100)
        : Math.round(amountCents / qty);
    const classified = classifyExpenseItem(concept, ingredients);
    const expenseType =
      it.expenseType === "INGREDIENT" ||
      it.expenseType === "UTENSIL" ||
      it.expenseType === "PACKAGING" ||
      it.expenseType === "OPERATIONAL"
        ? it.expenseType
        : classified.expenseType;

    mapped.push({
      concept,
      expenseType,
      ingredientId: classified.ingredientId,
      quantity: qty,
      unit: (it.unit || classified.unit || "unidad").slice(0, 40),
      unitPriceCents,
      amountCents,
    });
    if (mapped.length >= 80) break;
  }
  return mapped;
}

async function tryGeminiVision(
  buffer: Buffer,
  mimeType: string,
  catalogs: ReceiptCatalogs
): Promise<ParsedReceiptResult | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const prompt =
      'Extrae los datos de esta factura o recibo de compra en República Dominicana. Devuelve SOLO JSON válido con: {"supplierName": string, "invoiceDate": "YYYY-MM-DD", "invoiceRef": string|null, "paymentMethod": "EFECTIVO"|"TRANSFERENCIA"|"TARJETA", "totalAmountDOP": number|null, "items": [{"concept": string, "quantity": number, "unit": string, "unitPriceDOP": number, "totalDOP": number, "expenseType": "INGREDIENT"|"UTENSIL"|"PACKAGING"|"OPERATIONAL"}]}. No incluyas SUBTOTAL, ITBIS ni TOTAL dentro de items.';

    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType, data: buffer.toString("base64") } }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
        }),
      }
    );

    if (!res.ok) {
      console.warn(`Gemini Vision respondió HTTP ${res.status}; usando OCR local de respaldo`);
      return null;
    }

    const body = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      console.warn("Gemini Vision devolvió respuesta vacía; usando OCR local de respaldo");
      return null;
    }

    const vision = JSON.parse(text) as GeminiVisionPayload;
    const items = normalizeVisionItems(vision.items, catalogs.ingredients);
    if (items.length === 0) return null;

    const supplierName = (vision.supplierName || "").trim();
    const matchedSup = catalogs.suppliers.find(
      (s) => s.name.trim().toLowerCase() === supplierName.toLowerCase()
    );
    const validInvoiceDate =
      vision.invoiceDate && parseCalendarDateRD(vision.invoiceDate, "noon")
        ? vision.invoiceDate
        : getTodayISORD();
    const totalNum = Number(vision.totalAmountDOP);

    return {
      supplierId: matchedSup?.id ?? null,
      supplierName: matchedSup?.name ?? supplierName,
      invoiceDate: validInvoiceDate,
      invoiceRef: vision.invoiceRef ? String(vision.invoiceRef).slice(0, 60) : null,
      paymentMethod:
        vision.paymentMethod === "TARJETA" || vision.paymentMethod === "TRANSFERENCIA"
          ? vision.paymentMethod
          : "EFECTIVO",
      detectedTotalCents: Number.isFinite(totalNum) && totalNum > 0 ? Math.round(totalNum * 100) : null,
      items,
      warnings: [],
    };
  } catch (error: unknown) {
    console.warn("Gemini Vision falló; usando OCR local de respaldo:", getErrorMessage(error));
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// POST /api/gastos/analizar-factura — Sube imagen de factura y extrae gastos sugeridos
export async function POST(request: Request) {
  try {
    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_BYTES) {
      return NextResponse.json(
        { success: false, error: "La imagen supera el tamaño máximo permitido (5 MB)." },
        { status: 413 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "Debes seleccionar una imagen de factura (PNG, JPG o WEBP)." },
        { status: 400 }
      );
    }
    if (file.size === 0) {
      return NextResponse.json({ success: false, error: "La imagen está vacía." }, { status: 400 });
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      return NextResponse.json(
        { success: false, error: "La imagen supera el tamaño máximo permitido (5 MB)." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let saved;
    try {
      saved = await saveReceiptBuffer(buffer);
    } catch (err: unknown) {
      return NextResponse.json(
        { success: false, error: getErrorMessage(err, "Formato de imagen inválido") },
        { status: 400 }
      );
    }

    const [suppliers, ingredients] = await Promise.all([
      prisma.supplier.findMany({ where: { isActive: true }, select: { id: true, name: true } }),
      prisma.ingredient.findMany({
        where: { isActive: true },
        select: { id: true, name: true, category: true, packageUnit: true },
      }),
    ]);

    const catalogs: ReceiptCatalogs = { suppliers, ingredients };
    const visionResult = await tryGeminiVision(buffer, saved.mimeType, catalogs);
    if (visionResult) {
      return NextResponse.json({
        success: true,
        data: { receiptImageUrl: saved.url, engine: "gemini-vision", rawText: "", ...visionResult },
      });
    }

    let ocrData = { rows: [] as string[], rawText: "" };
    const extraWarnings: string[] = [];
    try {
      ocrData = await runLocalWinRtOcr(saved.fullPath);
    } catch (ocrErr: unknown) {
      console.warn("OCR local no pudo procesar la imagen:", getErrorMessage(ocrErr));
      extraWarnings.push(
        "El lector automático no pudo extraer texto claro de esta foto. Completa los datos manualmente mirando la imagen."
      );
    }

    const parsed = parseReceiptFromRows(ocrData.rows, catalogs);
    return NextResponse.json({
      success: true,
      data: {
        receiptImageUrl: saved.url,
        engine: "local-ocr",
        rawText: ocrData.rawText,
        ...parsed,
        warnings: [...extraWarnings, ...parsed.warnings],
      },
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(error, "Error al analizar la factura") },
      { status: 500 }
    );
  }
}
