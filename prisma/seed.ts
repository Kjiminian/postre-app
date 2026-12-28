import { PrismaClient } from "../src/generated/client";
import {
  calcPresentationCost,
  calcPriceByMethod,
  calcRealProfitCents,
  calcMarginOnSale,
} from "../src/types/index";
import {
  SUPPLIERS,
  UNIT_CONVERSIONS,
  PRODUCTO_PRECIOS_ITEMS,
} from "./seed-data/producto-precios";
import { ALL_RECIPES } from "./seed-data/recetas-completas";
import { parseVentasExcel } from "./seed-data/parse-ventas-excel";

const prisma = new PrismaClient();

function toCents(dop: number): number {
  return Math.round(dop * 100);
}

function extractReferenceSize(name: string): string | null {
  const matches: string[] = [];
  const patterns = [
    /\b\d+(?:\.\d+)?\*\d+(?:\.\d+)?(?:\*\d+(?:\.\d+)?)?\b/gi,
    /#\d+\b/g,
    /\b\d+\/\d+\b/g,
    /\b\d+(?:\.\d+)?\s*(?:oz|cm|mm|kg|lbs?|ml|m)\b/gi,
    /\b(?:XL|mini|pequeñit[ao]?|pequeñ[ao]|median[ao]|grande)\b/gi,
  ];
  for (const regex of patterns) {
    const found = name.match(regex);
    if (found) {
      for (const token of found) {
        const clean = token.trim();
        if (clean && !matches.some((m) => m.toLowerCase() === clean.toLowerCase())) {
          matches.push(clean);
        }
      }
    }
  }
  return matches.length > 0 ? matches.join(" · ") : null;
}

async function main() {
  console.log("=== INICIANDO SEED COMPLETO: K_SWEET V2.0 ===");

  // 1. Limpiar datos existentes respetando integridad referencial
  await prisma.quoteItem.deleteMany();
  await prisma.quote.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.saleItem.deleteMany();
  await prisma.sale.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.presentationMaterial.deleteMany();
  await prisma.presentationSubrecipe.deleteMany();
  await prisma.recipePresentation.deleteMany();
  await prisma.recipeIngredient.deleteMany();
  await prisma.subRecipeUse.deleteMany();
  await prisma.recipePriceHistory.deleteMany();
  await prisma.recipe.deleteMany();
  await prisma.ingredient.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.operationalExpense.deleteMany();
  await prisma.expenseCategory.deleteMany();
  await prisma.weeklyClose.deleteMany();
  await prisma.unitConversionRef.deleteMany();

  // 2. Suplidores (11 suplidores de Producto precios)
  console.log(`Insertando ${SUPPLIERS.length} suplidores...`);
  const supplierMap = new Map<string, string>();
  for (const s of SUPPLIERS) {
    const created = await prisma.supplier.create({
      data: {
        name: s.name,
        phone: s.phone || null,
        notes: s.notes || null,
        isActive: true,
      },
    });
    supplierMap.set(s.key, created.id);
  }

  // 3. Todos los 221 ítems de la hoja "Producto precios"
  console.log(`Insertando ${PRODUCTO_PRECIOS_ITEMS.length} ítems de 'Producto precios'...`);
  const ingredientMap = new Map<string, string>();
  for (const item of PRODUCTO_PRECIOS_ITEMS) {
    const baseDivisor =
      item.normalizedBaseQty && item.normalizedBaseQty > 0
        ? item.normalizedBaseQty
        : item.packageQty > 0
        ? item.packageQty
        : 1;

    const costPerBaseUnit = item.packagePriceDOP / baseDivisor;

    const created = await prisma.ingredient.create({
      data: {
        name: item.name,
        category: item.category,
        referenceSize: extractReferenceSize(item.name),
        supplierId: item.supplierKey ? supplierMap.get(item.supplierKey) || null : null,
        packagePriceCents: toCents(item.packagePriceDOP),
        packageQty: item.packageQty,
        packageUnit: item.packageUnit,
        baseUnit: item.baseUnit,
        costPerBaseUnit,
        density: item.density ?? null,
        reviewFlag: Boolean(item.reviewFlag),
        notes: item.notes || null,
        importedFrom: item.importedFrom,
        isActive: true,
      },
    });
    ingredientMap.set(item.key, created.id);
  }

  // Solo los 221 ítems de 'Producto precios' forman el inventario; los insumos adicionales de recetas se almacenan como texto en RecipeIngredient.ingredientName.

  // 4. Insertar Recetas (primero SUBRECIPE para resolver dependencias, luego MOTHER)
  const sortedRecipes = [
    ...ALL_RECIPES.filter((r) => r.recipeType === "SUBRECIPE"),
    ...ALL_RECIPES.filter((r) => r.recipeType === "MOTHER"),
  ];

  console.log(`Insertando ${sortedRecipes.length} recetas y subrecetas...`);
  const recipeMap = new Map<string, { id: string; name: string; batchCostCents: number; costPerYieldUnit: number }>();
  const presentationLookup = new Map<string, { id: string; recipeId: string; name: string; recipeName: string; totalCostCents: number }>();

  for (const r of sortedRecipes) {
    // Resolver ingredientes enlazando solo cuando existen en Producto precios
    let ingredientsCostCents = 0;
    const formattedIngredients: {
      ingredientId: string | null;
      ingredientName: string;
      quantity: number;
      unit: string;
      costCents: number;
      notes: string | null;
    }[] = [];
    for (const ing of r.ingredients) {
      const matchedIngredientId = ing.ingredientKey ? ingredientMap.get(ing.ingredientKey) ?? null : null;
      const costCents = toCents(ing.costDOP);
      ingredientsCostCents += costCents;
      formattedIngredients.push({
        ingredientId: matchedIngredientId,
        ingredientName: ing.fallbackName,
        quantity: ing.quantity,
        unit: ing.unit,
        costCents,
        notes: ing.notes || null,
      });
    }

    // Resolver subrecetas usadas
    const formattedSubRecipes = [];
    for (const sub of r.subRecipes || []) {
      const child = recipeMap.get(sub.childSlug);
      const costCents = toCents(sub.costDOP);
      ingredientsCostCents += costCents;
      if (child) {
        formattedSubRecipes.push({
          childId: child.id,
          quantity: sub.quantity,
          costCents,
        });
      }
    }

    const packageCostCents = toCents(r.packageCostDOP || 0);
    const overheadCents = Math.round((ingredientsCostCents * r.overheadPercent) / 100);
    const laborCents = Math.round((ingredientsCostCents * r.laborPercent) / 100);
    const batchCostCents = ingredientsCostCents + overheadCents + laborCents + packageCostCents;
    const validYield = r.yield > 0 ? r.yield : 1;
    const costPerYieldUnit = batchCostCents / validYield;
    const unitCostCents = Math.round(costPerYieldUnit);

    const safeTargetMargin = r.targetMargin >= 100 ? 90 : Math.max(0, r.targetMargin);
    const suggestedPriceCents = calcPriceByMethod(unitCostCents, safeTargetMargin, "MARGIN");

    const createdRecipe = await prisma.recipe.create({
      data: {
        name: r.name,
        slug: r.slug,
        recipeType: r.recipeType,
        description: r.description || null,
        yield: validYield,
        yieldUnit: r.yieldUnit,
        packageCostCents,
        laborPercent: r.laborPercent,
        overheadPercent: r.overheadPercent,
        targetMargin: r.targetMargin,
        batchCostCents,
        unitCostCents,
        costPerYieldUnit,
        suggestedPriceCents,
        currentPriceCents: suggestedPriceCents,
        status: r.reviewFlag ? "DRAFT" : "ACTIVE",
        reviewFlag: Boolean(r.reviewFlag),
        notes: r.notes || null,
        importedFrom: r.importedFrom || null,
        ingredients: {
          create: formattedIngredients,
        },
        subRecipeUses: {
          create: formattedSubRecipes,
        },
      },
    });

    recipeMap.set(r.slug, {
      id: createdRecipe.id,
      name: createdRecipe.name,
      batchCostCents,
      costPerYieldUnit,
    });

    // Crear Presentaciones Comerciales Derivadas
    for (const p of r.presentations) {
      const formattedMaterials = p.materials.map((m) => ({
        ingredientId: m.ingredientKey ? ingredientMap.get(m.ingredientKey) || null : null,
        name: m.name,
        quantity: m.quantity,
        unit: m.unit,
        unitCostCents: toCents(m.unitCostDOP),
        totalCostCents: toCents(m.totalCostDOP),
      }));

      const packagingCostCents = formattedMaterials.reduce((acc, m) => acc + m.totalCostCents, 0);

      const formattedPresSubrecipes = (p.subrecipes || []).map((s) => {
        const subRef = s.subRecipeSlug ? recipeMap.get(s.subRecipeSlug) : undefined;
        return {
          subRecipeId: subRef?.id || null,
          name: s.name,
          quantity: s.quantity,
          unit: s.unit,
          costCents: toCents(s.costDOP),
        };
      });

      const additionalCostCents = formattedPresSubrecipes.reduce((acc, s) => acc + s.costCents, 0);

      const totalCostCents = calcPresentationCost(
        costPerYieldUnit,
        p.motherRecipeQty,
        packagingCostCents,
        additionalCostCents
      );

      const presentationYield = p.motherRecipeQty > 0 ? validYield / p.motherRecipeQty : 1;
      const method = p.pricingMethod || "MARGIN";
      const safeDesired = method === "MARGIN" && p.desiredMarginPercent >= 100 ? 90 : p.desiredMarginPercent;
      const presSuggestedPriceCents = calcPriceByMethod(totalCostCents, safeDesired, method);
      const finalPriceCents =
        p.finalPriceDOP !== undefined && p.finalPriceDOP > 0
          ? toCents(p.finalPriceDOP)
          : presSuggestedPriceCents;

      const realProfitCents = calcRealProfitCents(finalPriceCents, totalCostCents);
      const realMarginPercent = calcMarginOnSale(finalPriceCents, totalCostCents);

      const createdPres = await prisma.recipePresentation.create({
        data: {
          recipeId: createdRecipe.id,
          name: p.name,
          sizeDescription: p.sizeDescription || null,
          motherRecipeQty: p.motherRecipeQty,
          motherRecipeUnit: p.motherRecipeUnit,
          presentationYield,
          packagingCostCents,
          additionalCostCents,
          totalCostCents,
          pricingMethod: method,
          desiredMarginPercent: p.desiredMarginPercent,
          suggestedPriceCents: presSuggestedPriceCents,
          finalPriceCents,
          realProfitCents,
          realMarginPercent,
          isActive: true,
          isComposite: Boolean(p.isComposite),
          notes: p.notes || null,
          materials: { create: formattedMaterials },
          subrecipes: { create: formattedPresSubrecipes },
        },
      });

      presentationLookup.set(p.name.toLowerCase(), {
        id: createdPres.id,
        recipeId: createdRecipe.id,
        name: createdPres.name,
        recipeName: createdRecipe.name,
        totalCostCents,
      });
    }
  }

  // 5. Importar todas las ventas históricas del Excel (2025–2026)
  const parsedSales = parseVentasExcel();
  console.log(`Importando ${parsedSales.length} ventas históricas del Excel y creando directorio de clientes...`);

  const customerMap = new Map<string, string>();
  async function getOrCreateCustomer(name: string, notes?: string): Promise<string> {
    const key = name.trim().toLowerCase();
    if (customerMap.has(key)) return customerMap.get(key)!;
    const created = await prisma.customer.create({
      data: {
        name: name.trim(),
        notes: notes || null,
        isActive: true,
      },
    });
    customerMap.set(key, created.id);
    return created.id;
  }

  // Fabiola con nota de cotización (no convertida en venta)
  await getOrCreateCustomer("Fabiola", "Cliente con cotización del 24/12/2026 (no convertida en venta).");

  for (const s of parsedSales) {
    const customerId = await getOrCreateCustomer(s.customerName);

    let totalCostCents = 0;
    const saleItemsCreate = s.items.map((it) => {
      const matched = presentationLookup.get(it.presentationHint.toLowerCase());
      const unitPriceCents = toCents(it.unitPriceDOP);
      const lineTotalCents = toCents(it.totalDOP);
      const unitCostCents = matched ? matched.totalCostCents : 0;
      const lineCostCents = Math.round(it.quantity * unitCostCents);
      totalCostCents += lineCostCents;

      const label = matched
        ? `${matched.recipeName} — ${matched.name}`
        : it.rawProduct;

      return {
        recipeId: matched ? matched.recipeId : null,
        presentationId: matched ? matched.id : null,
        productName: label,
        quantity: it.quantity,
        unitPriceCents,
        totalCents: lineTotalCents,
        unitCostCents,
        totalCostCents: lineCostCents,
        notes: it.rawProduct !== label ? `Excel: ${it.rawProduct}` : null,
      };
    });

    const totalCents = toCents(s.totalDOP);
    const collectedCents = toCents(s.collectedDOP);
    const balanceCents = toCents(s.balanceDOP);
    const shippingCents = toCents(s.shippingDOP);
    const discountCents = toCents(s.discountDOP);

    await prisma.sale.create({
      data: {
        saleDate: new Date(`${s.dateISO}T12:00:00Z`),
        customerId,
        customerName: s.customerName,
        saleType: s.saleType,
        shippingCents,
        discountCents,
        productionBatch: s.productionBatch,
        reviewFlag: s.reviewFlag,
        notes: s.notes || null,
        totalCents,
        totalCostCents,
        collectedCents,
        balanceCents,
        paymentMethod: s.paymentMethod,
        status: "ACTIVE",
        items: { create: saleItemsCreate },
        ...(collectedCents > 0 && {
          payments: {
            create: [
              {
                amountCents: collectedCents,
                method: s.paymentMethod === "PENDIENTE" ? "EFECTIVO" : s.paymentMethod,
                paidAt: new Date(`${s.dateISO}T14:00:00Z`),
                notes: "Importado desde Excel de ventas",
              },
            ],
          },
        }),
      },
    });
  }

  // 6. Categorías de Gastos Operativos y Gasto de Ejemplo
  console.log("Creando categorías y gastos operativos...");
  const catServicios = await prisma.expenseCategory.create({ data: { name: "Servicios (Gas, Luz, Agua)" } });
  await prisma.expenseCategory.create({ data: { name: "Transporte y Delivery" } });
  await prisma.expenseCategory.create({ data: { name: "Publicidad y Redes" } });
  await prisma.expenseCategory.create({ data: { name: "Empaques y Materiales" } });

  await prisma.operationalExpense.create({
    data: {
      expenseDate: new Date("2026-11-09T10:00:00Z"),
      categoryId: catServicios.id,
      concept: "Recarga de tanque de gas industrial",
      amountCents: 185000,
      paymentMethod: "EFECTIVO",
      notes: "Consumo de cocina para horneado semanal",
    },
  });

  // 7. Conversiones y Tabla de Medidas del Excel
  console.log(`Creando ${UNIT_CONVERSIONS.length} conversiones y equivalencias...`);
  await prisma.unitConversionRef.createMany({
    data: UNIT_CONVERSIONS,
  });

  // 8. Cotización histórica de ejemplo (Hoja "Cotizaciones" — Fabiola, nunca convertida en venta)
  const fabiolaCustomer = await prisma.customer.findFirst({
    where: { name: "Fabiola" },
  });
  await prisma.quote.create({
    data: {
      quoteNumber: "COT-0001",
      quoteDate: new Date("2026-12-24T12:00:00Z"),
      businessName: "K_Sweetrd",
      businessCity: "Santiago, República Dominicana",
      businessPhone: "849-279-5641",
      logoDataUrl: "/logo.png",
      customerId: fabiolaCustomer?.id ?? null,
      customerName: "Fabiola",
      status: "SENT",
      subtotalCents: 495714,
      discountCents: 0,
      shippingCents: 0,
      totalCents: 495714,
      notes: "Nota: Esta cotización no incluye envío, bases y/o elevadores, ni montaje de los postres.",
      items: {
        create: [
          {
            productName: "Mousse de Chinola",
            sizeLabel: "1 Oz",
            unitPriceCents: 6607,
            quantity: 12,
            totalCents: 79284,
          },
          {
            productName: "Mini flan",
            sizeLabel: null,
            unitPriceCents: 9110,
            quantity: 15,
            totalCents: 136650,
          },
          {
            productName: "Paletas rellenas de bizcocho",
            sizeLabel: null,
            unitPriceCents: 10828,
            quantity: 12,
            totalCents: 129936,
          },
          {
            productName: "Galletas",
            sizeLabel: null,
            unitPriceCents: 12487,
            quantity: 12,
            totalCents: 149844,
          },
        ],
      },
    },
  });

  console.log("=== SEED COMPLETADO EXITOSAMENTE ===");
}

main()
  .catch((e) => {
    console.error("Error en seed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
