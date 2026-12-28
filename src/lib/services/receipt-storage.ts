import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
export const RECEIPTS_DIR = path.join(process.cwd(), "data", "receipts");
export const SAFE_RECEIPT_FILENAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg|webp)$/i;
export const SAFE_RECEIPT_URL_RE =
  /^\/api\/gastos\/factura\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg|webp)$/i;

export interface DetectedImageFormat {
  ext: "png" | "jpg" | "webp";
  mimeType: "image/png" | "image/jpeg" | "image/webp";
}

export interface SavedReceipt {
  filename: string;
  fullPath: string;
  url: string;
  mimeType: DetectedImageFormat["mimeType"];
}

/**
 * Detecta el formato real inspeccionando magic bytes. Rechaza SVG, HTML y binarios arbitrarios.
 */
export function detectImageFormat(buffer: Buffer): DetectedImageFormat | null {
  if (buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: "png", mimeType: "image/png" };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", mimeType: "image/jpeg" };
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mimeType: "image/webp" };
  }

  return null;
}

export function getMimeTypeFromFilename(filename: string): DetectedImageFormat["mimeType"] | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return null;
}

export function isValidReceiptUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  return SAFE_RECEIPT_URL_RE.test(url.trim());
}

export function resolveSafeReceiptPath(filename: string): string | null {
  if (!SAFE_RECEIPT_FILENAME_RE.test(filename)) return null;
  const resolvedBase = path.resolve(RECEIPTS_DIR);
  const resolvedTarget = path.resolve(RECEIPTS_DIR, filename);
  if (!resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)) return null;
  return resolvedTarget;
}

export async function saveReceiptBuffer(buffer: Buffer): Promise<SavedReceipt> {
  if (buffer.length === 0) {
    throw new Error("El archivo está vacío");
  }
  if (buffer.length > MAX_RECEIPT_BYTES) {
    throw new Error("La imagen supera el tamaño máximo permitido (5 MB)");
  }
  const format = detectImageFormat(buffer);
  if (!format) {
    throw new Error("Formato de imagen inválido. Usa únicamente PNG, JPG o WEBP.");
  }

  await mkdir(RECEIPTS_DIR, { recursive: true });
  const filename = `${randomUUID()}.${format.ext}`;
  const fullPath = path.join(RECEIPTS_DIR, filename);
  await writeFile(fullPath, buffer);

  return {
    filename,
    fullPath,
    url: `/api/gastos/factura/${filename}`,
    mimeType: format.mimeType,
  };
}

export async function readReceiptBuffer(filename: string): Promise<{
  buffer: Buffer;
  mimeType: DetectedImageFormat["mimeType"];
} | null> {
  const safePath = resolveSafeReceiptPath(filename);
  const mimeType = getMimeTypeFromFilename(filename);
  if (!safePath || !mimeType) return null;

  try {
    const buffer = await readFile(safePath);
    return { buffer, mimeType };
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export async function deleteReceiptFile(filename: string): Promise<void> {
  const safePath = resolveSafeReceiptPath(filename);
  if (!safePath) return;
  try {
    await unlink(safePath);
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "ENOENT") {
      return;
    }
    throw error;
  }
}
