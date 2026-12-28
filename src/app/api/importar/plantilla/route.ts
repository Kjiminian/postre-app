import { NextResponse } from "next/server";
import { z } from "zod";
import {
  DESSERTS_TEMPLATE_SPEC,
  RECIPES_TEMPLATE_SPEC,
  buildDessertsTemplateBuffer,
  buildRecipesTemplateBuffer,
} from "@/lib/services/excel-templates";

const kindSchema = z.enum(["recetas", "postres"]);

// GET /api/importar/plantilla?tipo=recetas|postres — Descarga plantilla oficial .xlsx
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = kindSchema.safeParse(searchParams.get("tipo"));
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: "Tipo de plantilla inválido. Usa 'recetas' o 'postres'." },
      { status: 400 }
    );
  }

  const isRecipes = parsed.data === "recetas";
  const buffer = isRecipes ? buildRecipesTemplateBuffer() : buildDessertsTemplateBuffer();
  const fileName = isRecipes ? RECIPES_TEMPLATE_SPEC.fileName : DESSERTS_TEMPLATE_SPEC.fileName;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
