import { NextResponse } from "next/server";
import { SAFE_RECEIPT_FILENAME_RE, readReceiptBuffer } from "@/lib/services/receipt-storage";

// GET /api/gastos/factura/[filename] — Sirve imágenes de factura validadas
export async function GET(
  _request: Request,
  context: { params: { filename: string } }
) {
  const rawName = context.params?.filename ?? "";
  if (!SAFE_RECEIPT_FILENAME_RE.test(rawName)) {
    return NextResponse.json(
      { success: false, error: "Nombre de archivo inválido" },
      { status: 400 }
    );
  }

  const file = await readReceiptBuffer(rawName);
  if (!file) {
    return NextResponse.json(
      { success: false, error: "Factura no encontrada" },
      { status: 404 }
    );
  }

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(file.buffer.byteLength),
      "Content-Disposition": "inline",
      "Content-Security-Policy": "sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
