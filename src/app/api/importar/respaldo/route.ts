import { NextResponse } from "next/server";
import { getErrorMessage, getTodayISORD } from "@/lib/utils";
import { generateJsonBackup } from "@/lib/services/excel-import";

// GET /api/importar/respaldo — Genera respaldo completo JSON desde la base de datos real
export async function GET() {
  try {
    const backup = await generateJsonBackup();
    const dateStamp = getTodayISORD();
    return new NextResponse(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="ksweet-respaldo-${dateStamp}.json"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(error, "Error generando respaldo") },
      { status: 500 }
    );
  }
}
