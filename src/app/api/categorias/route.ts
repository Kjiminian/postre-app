import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// GET /api/categorias — Retorna categorías de gastos y categorías de insumos
export async function GET() {
  try {
    const expenseCategories = await prisma.expenseCategory.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
    });

    const itemCategories = [
      { id: "INGREDIENT", name: "Ingredientes Básicos", description: "Harinas, chocolates, frutas, lácteos" },
      { id: "PACKAGING", name: "Empaques & Envases", description: "Cajas, lazos, etiquetas, vasos de shot" },
      { id: "DECORATION", name: "Decoración & Toppings", description: "Grageas, perlas, escarcha comestible" },
      { id: "UTENSIL", name: "Utensilios Desechables", description: "Palitos, moldes descartables" },
    ];

    return NextResponse.json({
      success: true,
      data: {
        expenseCategories,
        itemCategories,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
