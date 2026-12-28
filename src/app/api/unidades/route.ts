import { NextResponse } from "next/server";

// GET /api/unidades — Catálogo oficial de unidades de medida y magnitudes
export async function GET() {
  const units = [
    { code: "g", name: "Gramo", type: "MASS", baseRatio: 1, standard: "NIST" },
    { code: "kg", name: "Kilogramo", type: "MASS", baseRatio: 1000, standard: "NIST" },
    { code: "lb", name: "Libra Dominicana", type: "MASS", baseRatio: 453.59237, standard: "NIST (Exacto)" },
    { code: "oz", name: "Onza de masa", type: "MASS", baseRatio: 28.349523, standard: "NIST (Exacto)" },
    { code: "ml", name: "Mililitro", type: "VOLUME", baseRatio: 1, standard: "NIST" },
    { code: "l", name: "Litro", type: "VOLUME", baseRatio: 1000, standard: "NIST" },
    { code: "oz_fl", name: "Onza fluida", type: "VOLUME", baseRatio: 29.5735, standard: "NIST" },
    { code: "taza", name: "Taza de repostería", type: "VOLUME", baseRatio: 236.588, standard: "Artesanal" },
    { code: "cda", name: "Cucharada sopera (15 ml)", type: "VOLUME", baseRatio: 15, standard: "Artesanal" },
    { code: "cdita", name: "Cucharadita (5 ml)", type: "VOLUME", baseRatio: 5, standard: "Artesanal" },
    { code: "unidad", name: "Unidad Contable", type: "COUNT", baseRatio: 1, standard: "Discreto" },
    { code: "porcion", name: "Porción de postre", type: "COUNT", baseRatio: 1, standard: "Discreto" },
    { code: "caja", name: "Caja de presentación", type: "COUNT", baseRatio: 1, standard: "Discreto" },
  ];

  return NextResponse.json({
    success: true,
    data: units,
  });
}
