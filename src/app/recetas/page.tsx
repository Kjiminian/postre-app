"use client";

import { useState, useEffect, useMemo } from "react";
import {
  ChefHat,
  Plus,
  Search,
  AlertTriangle,
  Edit2,
  Trash2,
  RefreshCw,
  Package,
  X,
  Calculator,
  CheckCircle2,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { formatDOP } from "@/lib/utils";
import { normalizeToBase } from "@/lib/conversions";
import { calcPriceByMethod, PricingMethod } from "@/types";

interface RecipeIngredientLine {
  id: string;
  ingredientId?: string | null;
  ingredientName?: string | null;
  quantity: number;
  unit: string;
  costCents: number;
  ingredient?: {
    id: string;
    name: string;
    referenceSize?: string | null;
    category: string;
    packageUnit: string;
    baseUnit: string;
    costPerBaseUnit: number;
    density?: number | null;
  } | null;
}

interface PresentationMaterialLine {
  id?: string;
  ingredientId?: string | null;
  name: string;
  quantity: number;
  unit: string;
  unitCostCents: number;
  totalCostCents: number;
}

interface PresentationSubrecipeLine {
  id?: string;
  subRecipeId?: string | null;
  name: string;
  quantity: number;
  unit: string;
  costCents: number;
}

interface Presentation {
  id: string;
  recipeId: string;
  name: string;
  sizeDescription?: string | null;
  motherRecipeQty: number;
  motherRecipeUnit: string;
  presentationYield: number;
  packagingCostCents: number;
  additionalCostCents: number;
  totalCostCents: number;
  pricingMethod: PricingMethod;
  desiredMarginPercent: number;
  suggestedPriceCents: number;
  finalPriceCents: number;
  realProfitCents: number;
  realMarginPercent: number;
  isActive: boolean;
  isComposite: boolean;
  notes?: string | null;
  materials?: PresentationMaterialLine[];
  subrecipes?: PresentationSubrecipeLine[];
}

interface Recipe {
  id: string;
  name: string;
  recipeType: "MOTHER" | "SUBRECIPE";
  description?: string | null;
  yield: number;
  yieldUnit: string;
  laborPercent: number;
  overheadPercent: number;
  errorMarginPercent: number;
  packageCostCents: number;
  batchCostCents: number;
  unitCostCents: number;
  costPerYieldUnit: number;
  targetMargin: number;
  suggestedPriceCents: number;
  currentPriceCents: number;
  reviewFlag: boolean;
  notes?: string | null;
  status: string;
  ingredients: RecipeIngredientLine[];
  presentations: Presentation[];
}

interface CatalogIngredient {
  id: string;
  name: string;
  referenceSize?: string | null;
  category: "INGREDIENT" | "PACKAGING" | "DECORATION" | "UTENSIL";
  packagePriceCents: number;
  packageQty: number;
  packageUnit: string;
  baseUnit: string;
  costPerBaseUnit: number;
  density?: number | null;
}

interface EditableRecipeIngredient {
  key: string;
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: string;
  costDOP: number;
  manualNote?: string | null;
}

interface EditablePresItem {
  key: string;
  itemKind: "INGREDIENT" | "DECORATION" | "PACKAGING" | "SUBRECIPE" | "MANUAL";
  ingredientId: string;
  subRecipeId: string;
  name: string;
  quantity: number;
  unit: string;
  unitCostDOP: number;
}

const STANDARD_UNITS = [
  "g",
  "kg",
  "lb",
  "oz",
  "ml",
  "l",
  "unidad",
  "taza",
  "cda",
  "cdita",
  "yarda",
];

function canonicalizeUnit(raw: string): string {
  const low = raw.trim().toLowerCase();
  if (low === "gramo" || low === "gramos" || low === "gr") return "g";
  if (low === "kilo" || low === "kilos" || low === "kilogramo" || low === "kilogramos") return "kg";
  if (low === "libra" || low === "libras" || low === "lbs") return "lb";
  if (low === "onza" || low === "onzas") return "oz";
  if (low === "litro" || low === "litros") return "l";
  if (low === "unidades" || low === "ud" || low === "uds") return "unidad";
  if (low === "cucharada" || low === "cucharadas") return "cda";
  if (low === "cucharadita" || low === "cucharaditas" || low === "cdta") return "cdita";
  return low || "unidad";
}

function computeCatalogLineCostDOP(
  ing: CatalogIngredient,
  quantity: number,
  unit: string
): { ok: true; costDOP: number } | { ok: false; reason: string } {
  const fromUnit = canonicalizeUnit(unit);
  const toUnit = canonicalizeUnit(ing.baseUnit);
  if (fromUnit === toUnit) {
    return { ok: true, costDOP: Math.round(quantity * ing.costPerBaseUnit * 100) / 100 };
  }
  const conv = normalizeToBase(quantity, fromUnit, toUnit, ing.density ?? undefined);
  if (!conv.ok) {
    return { ok: false, reason: "Ajuste manual (unidad no convertible)" };
  }
  return { ok: true, costDOP: Math.round(conv.value * ing.costPerBaseUnit * 100) / 100 };
}

function makeLineKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function RecetasPage() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [catalog, setCatalog] = useState<CatalogIngredient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<"ALL" | "MOTHER" | "SUBRECIPE">("ALL");
  const [onlyReview, setOnlyReview] = useState(false);

  // Modal Crear / Editar Receta Madre o Subreceta
  const [isRecipeModalOpen, setIsRecipeModalOpen] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [recipeError, setRecipeError] = useState<string | null>(null);
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [reviewingRecipeId, setReviewingRecipeId] = useState<string | null>(null);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedCatalogId, setSelectedCatalogId] = useState("");

  const [recipeForm, setRecipeForm] = useState({
    name: "",
    recipeType: "MOTHER" as "MOTHER" | "SUBRECIPE",
    description: "",
    yieldQty: 10,
    yieldUnit: "porciones",
    targetMargin: 40,
    overheadPercent: 10,
    errorMarginPercent: 5,
    laborPercent: 15,
    packageCostDOP: 0,
    notes: "",
    reviewFlag: false,
    status: "ACTIVE" as "DRAFT" | "ACTIVE",
    selectedIngredients: [] as EditableRecipeIngredient[],
  });

  // Modal Derivaciones / Subrecetas de Variedad (estilo Excel)
  const [isPresModalOpen, setIsPresModalOpen] = useState(false);
  const [targetMotherRecipe, setTargetMotherRecipe] = useState<Recipe | null>(null);
  const [editingPres, setEditingPres] = useState<Presentation | null>(null);
  const [presError, setPresError] = useState<string | null>(null);
  const [savingPres, setSavingPres] = useState(false);
  const [itemCatFilter, setItemCatFilter] = useState<
    "ALL" | "INGREDIENT" | "DECORATION" | "PACKAGING"
  >("ALL");
  const [itemCatalogSearch, setItemCatalogSearch] = useState("");
  const [selectedItemCatalogId, setSelectedItemCatalogId] = useState("");
  const [selectedSubRecipeId, setSelectedSubRecipeId] = useState("");

  const [presForm, setPresForm] = useState({
    name: "",
    sizeDescription: "",
    subdivisionCount: 15,
    usedQty: 1,
    motherRecipeUnit: "porciones",
    pricingMethod: "MARKUP" as PricingMethod,
    desiredMarginPercent: 20,
    finalPriceDOP: 100,
    sellDivisor: 1,
    isComposite: false,
    notes: "",
    items: [] as EditablePresItem[],
  });

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [resRec, resIng] = await Promise.all([
        fetch("/api/recetas"),
        fetch("/api/ingredientes?includeInactive=false"),
      ]);
      if (!resRec.ok || !resIng.ok) {
        throw new Error("No se pudieron cargar las recetas e ingredientes");
      }

      const dataRec = await resRec.json();
      const dataIng = await resIng.json();

      if (!dataRec.success) throw new Error(dataRec.error || "Error cargando recetas");
      if (!dataIng.success) throw new Error(dataIng.error || "Error cargando ingredientes");

      setRecipes(dataRec.data);
      setCatalog(dataIng.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error al conectar con el servidor");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("revision") === "1") {
        setOnlyReview(true);
      }
    }
    loadData();
  }, []);

  const catalogMap = useMemo(() => {
    return new Map(catalog.map((c) => [c.id, c]));
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.referenceSize && c.referenceSize.toLowerCase().includes(q))
    );
  }, [catalog, catalogSearch]);

  const subRecipesCatalog = useMemo(() => {
    return recipes.filter((r) => r.recipeType === "SUBRECIPE");
  }, [recipes]);

  const filteredVarietyCatalog = useMemo(() => {
    const q = itemCatalogSearch.trim().toLowerCase();
    return catalog.filter((c) => {
      if (itemCatFilter !== "ALL" && c.category !== itemCatFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.referenceSize && c.referenceSize.toLowerCase().includes(q))
      );
    });
  }, [catalog, itemCatFilter, itemCatalogSearch]);

  const reviewRecipesCount = useMemo(() => {
    return recipes.filter((r) => r.reviewFlag).length;
  }, [recipes]);

  const filteredRecipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes.filter((r) => {
      const matchesSearch =
        !q ||
        r.name.toLowerCase().includes(q) ||
        (r.description && r.description.toLowerCase().includes(q)) ||
        (r.notes && r.notes.toLowerCase().includes(q));
      const matchesType = filterType === "ALL" || r.recipeType === filterType;
      const matchesReview = !onlyReview || r.reviewFlag;
      return matchesSearch && matchesType && matchesReview;
    });
  }, [recipes, search, filterType, onlyReview]);

  // Abrir Modal Crear / Editar Receta
  const handleOpenRecipeModal = (recipe?: Recipe) => {
    setRecipeError(null);
    setCatalogSearch("");
    setSelectedCatalogId(catalog[0]?.id || "");

    if (recipe) {
      setEditingRecipe(recipe);
      setRecipeForm({
        name: recipe.name,
        recipeType: recipe.recipeType,
        description: recipe.description || "",
        yieldQty: recipe.yield,
        yieldUnit: recipe.yieldUnit,
        targetMargin: recipe.targetMargin,
        overheadPercent: recipe.overheadPercent,
        errorMarginPercent: recipe.errorMarginPercent ?? 0,
        laborPercent: recipe.laborPercent,
        packageCostDOP: recipe.packageCostCents / 100,
        notes: recipe.notes || "",
        reviewFlag: recipe.reviewFlag,
        status: recipe.status === "DRAFT" ? "DRAFT" : "ACTIVE",
        selectedIngredients: recipe.ingredients.map((ri) => ({
          key: ri.id || makeLineKey(),
          ingredientId: ri.ingredientId || "",
          ingredientName: ri.ingredient?.name || ri.ingredientName || "Insumo",
          quantity: ri.quantity,
          unit: ri.unit,
          costDOP: ri.costCents / 100,
          manualNote: null,
        })),
      });
    } else {
      setEditingRecipe(null);
      setRecipeForm({
        name: "",
        recipeType: "MOTHER",
        description: "",
        yieldQty: 10,
        yieldUnit: "porciones",
        targetMargin: 40,
        overheadPercent: 10,
        errorMarginPercent: 5,
        laborPercent: 15,
        packageCostDOP: 0,
        notes: "",
        reviewFlag: false,
        status: "ACTIVE",
        selectedIngredients: [],
      });
    }
    setIsRecipeModalOpen(true);
  };

  // Agregar ingrediente desde catálogo Producto precios
  const handleAddCatalogIngredient = () => {
    const chosenId = filteredCatalog.some((c) => c.id === selectedCatalogId)
      ? selectedCatalogId
      : filteredCatalog[0]?.id;
    if (!chosenId) return;
    const ing = catalogMap.get(chosenId);
    if (!ing) return;

    const defaultQty = 1;
    const defaultUnit = canonicalizeUnit(ing.baseUnit);
    const calc = computeCatalogLineCostDOP(ing, defaultQty, defaultUnit);

    setRecipeForm((prev) => ({
      ...prev,
      selectedIngredients: [
        ...prev.selectedIngredients,
        {
          key: makeLineKey(),
          ingredientId: ing.id,
          ingredientName: ing.name,
          quantity: defaultQty,
          unit: defaultUnit,
          costDOP: calc.ok ? calc.costDOP : 0,
          manualNote: calc.ok ? null : calc.reason,
        },
      ],
    }));
  };

  const handleAddManualIngredient = () => {
    setRecipeForm((prev) => ({
      ...prev,
      selectedIngredients: [
        ...prev.selectedIngredients,
        {
          key: makeLineKey(),
          ingredientId: "",
          ingredientName: "",
          quantity: 1,
          unit: "g",
          costDOP: 0,
          manualNote: null,
        },
      ],
    }));
  };

  const handleIngredientLineChange = (
    lineKey: string,
    patch: Partial<EditableRecipeIngredient>,
    recalculate: boolean
  ) => {
    setRecipeForm((prev) => ({
      ...prev,
      selectedIngredients: prev.selectedIngredients.map((line) => {
        if (line.key !== lineKey) return line;
        const updated: EditableRecipeIngredient = { ...line, ...patch };
        if (recalculate && updated.ingredientId) {
          const catIng = catalogMap.get(updated.ingredientId);
          if (catIng) {
            updated.ingredientName = catIng.name;
            const calc = computeCatalogLineCostDOP(catIng, updated.quantity, updated.unit);
            if (calc.ok) {
              updated.costDOP = calc.costDOP;
              updated.manualNote = null;
            } else {
              updated.manualNote = calc.reason;
            }
          }
        } else if (!updated.ingredientId) {
          updated.manualNote = null;
        }
        return updated;
      }),
    }));
  };

  const handleRemoveIngredientLine = (lineKey: string) => {
    setRecipeForm((prev) => ({
      ...prev,
      selectedIngredients: prev.selectedIngredients.filter((line) => line.key !== lineKey),
    }));
  };

  // Guardar Receta Madre / Subreceta
  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecipeError(null);
    setFeedbackSuccess(null);

    const invalidLine = recipeForm.selectedIngredients.find(
      (line) => !line.ingredientId && !line.ingredientName.trim()
    );
    if (invalidLine) {
      setRecipeError("Cada ingrediente debe tener un nombre o estar seleccionado del catálogo.");
      return;
    }

    setSavingRecipe(true);
    try {
      const payload = {
        name: recipeForm.name.trim(),
        recipeType: recipeForm.recipeType,
        description: recipeForm.description.trim() || null,
        yieldQty: Number(recipeForm.yieldQty),
        yieldUnit: recipeForm.yieldUnit.trim() || "porciones",
        laborPercent: Number(recipeForm.laborPercent) || 0,
        overheadPercent: Number(recipeForm.overheadPercent) || 0,
        errorMarginPercent: Number(recipeForm.errorMarginPercent) || 0,
        packageCostCents: Math.round((Number(recipeForm.packageCostDOP) || 0) * 100),
        targetMargin: Number(recipeForm.targetMargin) || 0,
        notes: recipeForm.notes.trim() || null,
        ingredients: recipeForm.selectedIngredients.map((ing) => ({
          ingredientId: ing.ingredientId || null,
          ingredientName: ing.ingredientName.trim() || null,
          quantity: Number(ing.quantity) || 0,
          unit: ing.unit.trim() || "g",
          costCents: Math.round((Number(ing.costDOP) || 0) * 100),
        })),
      };

      const res = await fetch("/api/recetas", {
        method: editingRecipe ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingRecipe
            ? {
                id: editingRecipe.id,
                ...payload,
                reviewFlag: recipeForm.reviewFlag,
                status: recipeForm.status,
              }
            : payload
        ),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Error al guardar la receta");
      }

      setIsRecipeModalOpen(false);
      setFeedbackSuccess(
        editingRecipe
          ? `Receta "${payload.name}" y sus derivaciones recalculadas correctamente.`
          : `Receta "${payload.name}" creada correctamente.`
      );
      await loadData();
    } catch (err: unknown) {
      setRecipeError(err instanceof Error ? err.message : "Error al guardar receta");
    } finally {
      setSavingRecipe(false);
    }
  };

  const handleMarkRecipeReviewed = async (recipe: Recipe) => {
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setReviewingRecipeId(recipe.id);
    try {
      const nextStatus = recipe.status === "DRAFT" ? "ACTIVE" : recipe.status;
      const res = await fetch("/api/recetas", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: recipe.id,
          reviewFlag: false,
          status: nextStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "No se pudo marcar la receta como revisada");
      }
      setFeedbackSuccess(
        `Receta "${recipe.name}" marcada como revisada${nextStatus === "ACTIVE" ? " y activada" : ""}.`
      );
      await loadData();
    } catch (err: unknown) {
      setFeedbackError(err instanceof Error ? err.message : "Error al marcar receta como revisada");
    } finally {
      setReviewingRecipeId(null);
    }
  };

  // Cálculo reactivo de sugerencia en Modal de Variedad (SubTotal + % Ganancia/Decoración)
  const computeSuggestedPresDOP = (
    mother: Recipe,
    subdivisionCount: number,
    usedQty: number,
    items: EditablePresItem[],
    method: PricingMethod,
    desiredPct: number
  ): number => {
    const safeSubdiv = subdivisionCount > 0 ? subdivisionCount : 1;
    const baseCents = Math.round((mother.batchCostCents / safeSubdiv) * usedQty);
    const itemsCents = items.reduce(
      (sum, item) => sum + Math.round((Number(item.quantity) || 0) * (Number(item.unitCostDOP) || 0) * 100),
      0
    );
    const subTotalCents = baseCents + itemsCents;
    const safePct =
      method === "MARGIN" ? Math.min(99.9, Math.max(0, desiredPct)) : Math.max(0, desiredPct);
    const suggestedCents = calcPriceByMethod(subTotalCents, safePct, method);
    return suggestedCents / 100;
  };

  const handleOpenPresModal = (motherRecipe: Recipe, pres?: Presentation) => {
    setTargetMotherRecipe(motherRecipe);
    setPresError(null);
    setItemCatFilter("ALL");
    setItemCatalogSearch("");
    setSelectedItemCatalogId(catalog[0]?.id || "");
    setSelectedSubRecipeId(subRecipesCatalog[0]?.id || "");

    const defaultSubdiv = motherRecipe.yield > 0 ? motherRecipe.yield : 1;

    if (pres) {
      setEditingPres(pres);
      const materialItems: EditablePresItem[] =
        pres.materials && pres.materials.length > 0
          ? pres.materials.map((m) => {
              const cat = m.ingredientId ? catalogMap.get(m.ingredientId) : undefined;
              const kind: EditablePresItem["itemKind"] =
                cat?.category === "DECORATION"
                  ? "DECORATION"
                  : cat?.category === "PACKAGING"
                  ? "PACKAGING"
                  : m.ingredientId
                  ? "INGREDIENT"
                  : "MANUAL";
              const unitDOP =
                m.quantity > 0
                  ? Number((m.totalCostCents / 100 / m.quantity).toFixed(4))
                  : m.unitCostCents / 100;
              return {
                key: m.id || makeLineKey(),
                itemKind: kind,
                ingredientId: m.ingredientId || "",
                subRecipeId: "",
                name: m.name,
                quantity: m.quantity,
                unit: m.unit,
                unitCostDOP: unitDOP,
              };
            })
          : pres.packagingCostCents > 0
          ? [
              {
                key: makeLineKey(),
                itemKind: "PACKAGING",
                ingredientId: "",
                subRecipeId: "",
                name: "Empaque y Decoración",
                quantity: 1,
                unit: "unidad",
                unitCostDOP: pres.packagingCostCents / 100,
              },
            ]
          : [];

      const subrecipeItems: EditablePresItem[] =
        pres.subrecipes && pres.subrecipes.length > 0
          ? pres.subrecipes.map((s) => ({
              key: s.id || makeLineKey(),
              itemKind: "SUBRECIPE",
              ingredientId: "",
              subRecipeId: s.subRecipeId || "",
              name: s.name,
              quantity: s.quantity,
              unit: s.unit,
              unitCostDOP:
                s.quantity > 0 ? Number((s.costCents / 100 / s.quantity).toFixed(4)) : 0,
            }))
          : pres.additionalCostCents > 0
          ? [
              {
                key: makeLineKey(),
                itemKind: "SUBRECIPE",
                ingredientId: "",
                subRecipeId: "",
                name: "Toppings / Subreceta",
                quantity: 1,
                unit: "unidad",
                unitCostDOP: pres.additionalCostCents / 100,
              },
            ]
          : [];

      setPresForm({
        name: pres.name,
        sizeDescription: pres.sizeDescription || `${pres.motherRecipeQty} ${pres.motherRecipeUnit}`,
        subdivisionCount: defaultSubdiv,
        usedQty: pres.motherRecipeQty,
        motherRecipeUnit: pres.motherRecipeUnit,
        pricingMethod: (pres.pricingMethod === "MARKUP" ? "MARKUP" : "MARGIN") as PricingMethod,
        desiredMarginPercent: pres.desiredMarginPercent,
        finalPriceDOP: pres.finalPriceCents / 100,
        sellDivisor: 1,
        isComposite: pres.isComposite,
        notes: pres.notes || "",
        items: [...materialItems, ...subrecipeItems],
      });
    } else {
      setEditingPres(null);
      const initialQty = 1;
      const initialMargin = 20;
      const suggested = computeSuggestedPresDOP(
        motherRecipe,
        defaultSubdiv,
        initialQty,
        [],
        "MARKUP",
        initialMargin
      );

      setPresForm({
        name: "",
        sizeDescription: `1 ${motherRecipe.yieldUnit}`,
        subdivisionCount: defaultSubdiv,
        usedQty: initialQty,
        motherRecipeUnit: motherRecipe.yieldUnit,
        pricingMethod: "MARKUP",
        desiredMarginPercent: initialMargin,
        finalPriceDOP: Math.round(suggested * 100) / 100,
        sellDivisor: 1,
        isComposite: false,
        notes: "",
        items: [],
      });
    }
    setIsPresModalOpen(true);
  };

  const applyDerivationPreset = (
    preset: "UNIT" | "MINI" | "BOX12" | "HALF" | "FULL" | "SHOT"
  ) => {
    if (!targetMotherRecipe) return;
    let name = presForm.name;
    let subdiv = targetMotherRecipe.yield > 0 ? targetMotherRecipe.yield : 1;
    let qty = 1;
    let unit = targetMotherRecipe.yieldUnit;
    let size = presForm.sizeDescription;
    let isComposite = false;
    let sellDivisor = 1;

    if (preset === "UNIT") {
      name = "Porción / Unidad";
      qty = 1;
      size = `1 ${targetMotherRecipe.yieldUnit}`;
    } else if (preset === "MINI") {
      name = "Mini (25 unidades)";
      subdiv = 25;
      qty = 25;
      unit = "mini";
      size = "25 unidades";
      isComposite = true;
      sellDivisor = 25;
    } else if (preset === "BOX12") {
      name = "Box 12 unidades";
      qty = Math.min(12, subdiv);
      size = "Caja x 12";
      isComposite = true;
    } else if (preset === "HALF") {
      name = "Cuadrado Mediano (Medio Lote)";
      subdiv = 1;
      qty = 0.5;
      unit = "lote";
      size = "Medio molde (0.5 lote)";
    } else if (preset === "FULL") {
      name = "Cuadrado Grande / Completo";
      subdiv = 1;
      qty = 1;
      unit = "lote";
      size = "Lote completo";
    } else if (preset === "SHOT") {
      name = "Shot 2 oz";
      qty = 1;
      unit = "shot";
      size = "2 oz";
    }

    const suggested = computeSuggestedPresDOP(
      targetMotherRecipe,
      subdiv,
      qty,
      presForm.items,
      presForm.pricingMethod,
      presForm.desiredMarginPercent
    );
    setPresForm((prev) => ({
      ...prev,
      name,
      subdivisionCount: subdiv,
      usedQty: qty,
      motherRecipeUnit: unit,
      sizeDescription: size,
      isComposite,
      sellDivisor,
      finalPriceDOP: Math.round(suggested * 100) / 100,
    }));
  };

  const handleAddVarietyCatalogItem = () => {
    const chosenId = filteredVarietyCatalog.some((c) => c.id === selectedItemCatalogId)
      ? selectedItemCatalogId
      : filteredVarietyCatalog[0]?.id;
    if (!chosenId) return;
    const ing = catalogMap.get(chosenId);
    if (!ing) return;

    const kind: EditablePresItem["itemKind"] =
      ing.category === "DECORATION"
        ? "DECORATION"
        : ing.category === "PACKAGING"
        ? "PACKAGING"
        : "INGREDIENT";

    setPresForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          key: makeLineKey(),
          itemKind: kind,
          ingredientId: ing.id,
          subRecipeId: "",
          name: ing.referenceSize ? `${ing.name} (${ing.referenceSize})` : ing.name,
          quantity: 1,
          unit: canonicalizeUnit(ing.baseUnit),
          unitCostDOP: Number(ing.costPerBaseUnit.toFixed(4)),
        },
      ],
    }));
  };

  const handleAddVarietySubRecipe = () => {
    const sub = subRecipesCatalog.find((s) => s.id === selectedSubRecipeId) || subRecipesCatalog[0];
    if (!sub) return;
    setPresForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          key: makeLineKey(),
          itemKind: "SUBRECIPE",
          ingredientId: "",
          subRecipeId: sub.id,
          name: sub.name,
          quantity: 1,
          unit: sub.yieldUnit,
          unitCostDOP: Number((sub.costPerYieldUnit / 100).toFixed(4)),
        },
      ],
    }));
  };

  const handleAddVarietyManualItem = () => {
    setPresForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          key: makeLineKey(),
          itemKind: "MANUAL",
          ingredientId: "",
          subRecipeId: "",
          name: "",
          quantity: 1,
          unit: "unidad",
          unitCostDOP: 0,
        },
      ],
    }));
  };

  const handleVarietyItemChange = (
    itemKey: string,
    patch: Partial<EditablePresItem>,
    recalcUnitCost: boolean
  ) => {
    setPresForm((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        if (item.key !== itemKey) return item;
        const next: EditablePresItem = { ...item, ...patch };
        if (recalcUnitCost && next.ingredientId) {
          const catIng = catalogMap.get(next.ingredientId);
          if (catIng) {
            const conv = computeCatalogLineCostDOP(catIng, 1, next.unit);
            if (conv.ok) {
              next.unitCostDOP = Number(conv.costDOP.toFixed(4));
            }
          }
        }
        return next;
      }),
    }));
  };

  const handleSavePresentation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetMotherRecipe) return;
    setPresError(null);
    setFeedbackSuccess(null);

    const missingName = presForm.items.find((i) => !i.name.trim());
    if (missingName) {
      setPresError("Todos los ítems agregados deben tener un nombre.");
      return;
    }

    setSavingPres(true);
    const safeYield = targetMotherRecipe.yield > 0 ? targetMotherRecipe.yield : 1;
    const safeSubdiv = presForm.subdivisionCount > 0 ? presForm.subdivisionCount : safeYield;
    const equivalentMotherQty = (safeYield / safeSubdiv) * (Number(presForm.usedQty) || 0.01);

    const materialItems = presForm.items.filter((i) => i.itemKind !== "SUBRECIPE");
    const subrecipeItems = presForm.items.filter((i) => i.itemKind === "SUBRECIPE");

    const payload = {
      recipeId: targetMotherRecipe.id,
      name: presForm.name.trim(),
      sizeDescription: presForm.sizeDescription.trim() || null,
      motherRecipeQty: equivalentMotherQty,
      motherRecipeUnit: presForm.motherRecipeUnit.trim() || "unidad",
      pricingMethod: presForm.pricingMethod,
      desiredMarginPercent: Number(presForm.desiredMarginPercent),
      finalPriceCents: Math.round(Number(presForm.finalPriceDOP) * 100),
      isComposite: presForm.isComposite,
      notes: presForm.notes.trim() || null,
      materials: materialItems.map((m) => {
        const qty = Number(m.quantity) || 1;
        const unitDOP = Number(m.unitCostDOP) || 0;
        return {
          ingredientId: m.ingredientId || null,
          name: m.name.trim(),
          quantity: qty,
          unit: m.unit.trim() || "unidad",
          unitCostCents: Math.round(unitDOP * 100),
          totalCostCents: Math.round(qty * unitDOP * 100),
        };
      }),
      subrecipes: subrecipeItems.map((s) => {
        const qty = Number(s.quantity) || 1;
        const unitDOP = Number(s.unitCostDOP) || 0;
        return {
          subRecipeId: s.subRecipeId || null,
          name: s.name.trim(),
          quantity: qty,
          unit: s.unit.trim() || "porciones",
          costCents: Math.round(qty * unitDOP * 100),
        };
      }),
    };

    try {
      const res = await fetch("/api/presentaciones", {
        method: editingPres ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingPres ? { id: editingPres.id, ...payload } : payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Error guardando presentación");
      }

      setIsPresModalOpen(false);
      setFeedbackSuccess(
        editingPres
          ? `Derivación "${payload.name}" actualizada correctamente.`
          : `Derivación "${payload.name}" agregada a ${targetMotherRecipe.name}.`
      );
      await loadData();
    } catch (err: unknown) {
      setPresError(err instanceof Error ? err.message : "Error al guardar presentación");
    } finally {
      setSavingPres(false);
    }
  };

  const handleDeactivatePres = async () => {
    if (!editingPres) return;
    setPresError(null);
    setSavingPres(true);
    try {
      const res = await fetch(`/api/presentaciones?id=${encodeURIComponent(editingPres.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "No se pudo desactivar la presentación");
      }
      setIsPresModalOpen(false);
      setFeedbackSuccess(`Presentación "${editingPres.name}" desactivada.`);
      await loadData();
    } catch (err: unknown) {
      setPresError(err instanceof Error ? err.message : "Error al desactivar");
    } finally {
      setSavingPres(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream-100 pb-16">
      <Header
        title="Recetas Madre & Presentaciones"
        subtitle="Gestión editable de recetas base, ingredientes, márgenes y derivaciones comerciales"
      />

      <div className="p-8 max-w-7xl mx-auto space-y-6">
        {feedbackSuccess && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <span>{feedbackSuccess}</span>
            <button
              onClick={() => setFeedbackSuccess(null)}
              className="font-bold hover:text-emerald-950"
            >
              Cerrar
            </button>
          </div>
        )}
        {feedbackError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between">
            <span>{feedbackError}</span>
            <button
              onClick={() => setFeedbackError(null)}
              className="font-bold hover:text-rose-950"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* Barra Superior con Controles */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-cream-300 shadow-card">
          <div className="flex flex-1 items-center gap-3 flex-wrap">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-ink-light absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar receta por nombre o descripción..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-cream-100 border border-cream-300 rounded-xl text-sm focus:outline-none focus:border-plum-500"
              />
            </div>
            <div className="flex items-center gap-1 bg-cream-200 p-1 rounded-xl text-xs font-semibold tabular-nums">
              <button
                onClick={() => setFilterType("ALL")}
                className={`px-3 py-1.5 rounded-lg transition-colors ${
                  filterType === "ALL" ? "bg-white text-plum-600" : "text-ink-light hover:text-ink"
                }`}
              >
                Todas ({recipes.length})
              </button>
              <button
                onClick={() => setFilterType("MOTHER")}
                className={`px-3 py-1.5 rounded-lg transition-colors ${
                  filterType === "MOTHER" ? "bg-white text-plum-600" : "text-ink-light hover:text-ink"
                }`}
              >
                Madre ({recipes.filter((r) => r.recipeType === "MOTHER").length})
              </button>
              <button
                onClick={() => setFilterType("SUBRECIPE")}
                className={`px-3 py-1.5 rounded-lg transition-colors ${
                  filterType === "SUBRECIPE"
                    ? "bg-white text-plum-600"
                    : "text-ink-light hover:text-ink"
                }`}
              >
                Subrecetas ({recipes.filter((r) => r.recipeType === "SUBRECIPE").length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setOnlyReview((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                onlyReview
                  ? "bg-amber-600 text-white"
                  : "bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>En revisión ({reviewRecipesCount})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={loadData}
              className="p-2 text-ink-light hover:text-plum-600 hover:bg-cream-200 rounded-xl transition-colors"
              title="Recargar datos"
            >
              <RefreshCw className="w-5 h-5" />
            </button>
            <button
              onClick={() => handleOpenRecipeModal()}
              className="flex items-center gap-2 bg-plum-600 hover:bg-plum-700 text-white text-sm font-semibold px-4 py-2.5 rounded-xl shadow-md transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" />
              Nueva Receta
            </button>
          </div>
        </div>

        {/* 4 ESTADOS DE INTERFAZ */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="bg-white rounded-2xl p-6 border border-cream-300 shadow-card animate-pulse space-y-4"
              >
                <div className="h-6 bg-cream-200 rounded w-3/4" />
                <div className="h-4 bg-cream-200 rounded w-1/2" />
                <div className="h-20 bg-cream-100 rounded-xl" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="p-8 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-3">
            <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
            <h3 className="text-base font-bold text-rose-800">Error al cargar las recetas</h3>
            <p className="text-xs text-rose-600">{error}</p>
            <button
              onClick={loadData}
              className="inline-flex items-center gap-2 px-4 py-2 bg-rose-600 text-white text-xs font-semibold rounded-xl hover:bg-rose-700"
            >
              <RefreshCw className="w-4 h-4" /> Reintentar
            </button>
          </div>
        ) : filteredRecipes.length === 0 ? (
          <div className="p-12 bg-white border border-cream-300 rounded-2xl text-center space-y-3">
            <ChefHat className="w-12 h-12 text-cream-300 mx-auto" />
            <h3 className="text-base font-bold text-ink">No hay recetas que coincidan</h3>
            <p className="text-xs text-ink-light">
              Ajusta tu búsqueda o crea una nueva receta madre o subreceta.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              {(search.trim() || filterType !== "ALL" || onlyReview) && (
                <button
                  onClick={() => {
                    setSearch("");
                    setFilterType("ALL");
                    setOnlyReview(false);
                  }}
                  className="px-4 py-2 border border-cream-300 text-ink text-xs font-semibold rounded-xl hover:bg-cream-100"
                >
                  Limpiar filtros
                </button>
              )}
              <button
                onClick={() => handleOpenRecipeModal()}
                className="inline-flex items-center gap-2 px-4 py-2 bg-plum-600 text-white text-xs font-semibold rounded-xl hover:bg-plum-700"
              >
                <Plus className="w-4 h-4" /> Crear Receta
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {filteredRecipes.map((recipe) => (
              <div
                key={recipe.id}
                className="bg-white rounded-2xl border border-cream-300 shadow-card p-6 space-y-5 transition-colors hover:border-plum-200"
              >
                {/* Cabecera de Tarjeta */}
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 border-b border-cream-200 pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                          recipe.recipeType === "MOTHER"
                            ? "bg-plum-100 text-plum-700 border border-plum-200"
                            : "bg-sage-100 text-sage-700 border border-sage-200"
                        }`}
                      >
                        {recipe.recipeType === "MOTHER" ? "Receta Madre" : "Subreceta Base"}
                      </span>
                      <h3 className="text-lg font-bold text-ink">{recipe.name}</h3>
                      {recipe.status === "DRAFT" && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          Borrador
                        </span>
                      )}
                      {recipe.reviewFlag && (
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                          Revisar Excel
                        </span>
                      )}
                    </div>
                    {recipe.description && (
                      <p className="text-xs text-ink-light line-clamp-1">{recipe.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {recipe.recipeType === "MOTHER" && (
                      <button
                        onClick={() => handleOpenPresModal(recipe)}
                        className="flex items-center gap-1 text-xs font-semibold text-plum-600 bg-plum-50 hover:bg-plum-100 px-3 py-1.5 rounded-xl border border-plum-200 transition-colors"
                      >
                        <Package className="w-3.5 h-3.5" />+ Nueva Variedad / Subreceta
                      </button>
                    )}
                    <button
                      onClick={() => handleOpenRecipeModal(recipe)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-ink bg-cream-100 hover:bg-cream-200 border border-cream-300 rounded-xl transition-colors"
                      title="Editar ingredientes y márgenes de la receta"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-plum-600" />
                      <span>Editar</span>
                    </button>
                  </div>
                </div>

                {recipe.reviewFlag && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">Motivo de revisión: </span>
                        <span>
                          {recipe.notes || "Receta importada desde Excel pendiente de verificación."}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleMarkRecipeReviewed(recipe)}
                      disabled={reviewingRecipeId === recipe.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap self-start sm:self-center disabled:opacity-50 transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {reviewingRecipeId === recipe.id ? "Guardando..." : "Marcar revisada"}
                      </span>
                    </button>
                  </div>
                )}

                {/* Métricas Principales de Rendimiento, Costo y Márgenes */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 rounded-xl bg-cream-100 border border-cream-200 text-xs tabular-nums">
                  <div>
                    <span className="text-ink-light block">Rendimiento del Lote:</span>
                    <span className="font-bold text-ink text-sm">
                      {recipe.yield} {recipe.yieldUnit}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-light block">Costo Total del Lote:</span>
                    <span className="font-bold text-ink text-sm">
                      {formatDOP(recipe.batchCostCents)}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-light block">Costo por {recipe.yieldUnit}:</span>
                    <span className="font-bold text-plum-600 text-sm">
                      {formatDOP(Math.round(recipe.costPerYieldUnit))}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-light block">Ganancia / Gastables / Error:</span>
                    <span className="font-bold text-ink">
                      {recipe.targetMargin}% / {recipe.overheadPercent}% / {recipe.errorMarginPercent ?? 0}%
                    </span>
                    {recipe.laborPercent > 0 && (
                      <span className="text-[10px] text-ink-muted block">
                        Mano de obra: {recipe.laborPercent}%
                      </span>
                    )}
                  </div>
                </div>

                {/* Detalle desplegable de ingredientes */}
                <details className="rounded-xl border border-cream-200 bg-cream-50/70 px-4 py-2.5 text-xs">
                  <summary className="cursor-pointer font-semibold text-ink hover:text-plum-600 select-none flex items-center justify-between">
                    <span>
                      Ver ingredientes y costos ({recipe.ingredients?.length || 0} insumos)
                    </span>
                  </summary>
                  <div className="mt-3 space-y-3">
                    {!recipe.ingredients || recipe.ingredients.length === 0 ? (
                      <p className="text-ink-muted">
                        Esta receta no tiene ingredientes cargados todavía.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse tabular-nums">
                          <thead>
                            <tr className="border-b border-cream-200 text-[11px] text-ink-light uppercase">
                              <th className="py-1.5 pr-3">Ingrediente</th>
                              <th className="py-1.5 px-3">Cantidad</th>
                              <th className="py-1.5 px-3">Unidad</th>
                              <th className="py-1.5 pl-3 text-right">Precio / Costo</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-cream-200/70">
                            {recipe.ingredients.map((ri) => (
                              <tr key={ri.id}>
                                <td className="py-1.5 pr-3 font-medium text-ink">
                                  {ri.ingredient?.name || ri.ingredientName || "Insumo"}
                                </td>
                                <td className="py-1.5 px-3 text-ink-light">{ri.quantity}</td>
                                <td className="py-1.5 px-3 text-ink-light">{ri.unit}</td>
                                <td className="py-1.5 pl-3 text-right font-semibold text-ink">
                                  {formatDOP(ri.costCents)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleOpenRecipeModal(recipe)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-plum-50 border border-cream-300 text-plum-600 font-semibold text-[11px]"
                      >
                        <Edit2 className="w-3 h-3" />
                        Editar ingredientes y porcentajes
                      </button>
                    </div>
                  </div>
                </details>

                {/* Lista de Subrecetas Derivadas / Variedades */}
                {recipe.recipeType === "MOTHER" && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-ink-light tabular-nums">
                        Subrecetas Derivadas / Variedades ({recipe.presentations?.length || 0})
                      </h4>
                    </div>

                    {!recipe.presentations || recipe.presentations.length === 0 ? (
                      <div className="p-4 rounded-xl border border-dashed border-cream-300 text-center text-xs text-ink-light">
                        No hay variedades creadas para esta receta madre. Haz clic en{" "}
                        <strong>+ Nueva Variedad / Subreceta</strong> para armar porciones, mini brownies, cajas o letras con toppings y decoraciones.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {recipe.presentations.map((p) => {
                          const extraItemsCount =
                            (p.materials?.length || 0) + (p.subrecipes?.length || 0);
                          return (
                            <div
                              key={p.id}
                              className="p-3.5 rounded-xl border border-cream-300 bg-cream-50/70 hover:border-plum-300 transition-colors space-y-2 text-xs tabular-nums"
                            >
                              <div className="flex items-center justify-between gap-2 font-bold text-ink">
                                <span className="truncate" title={p.name}>
                                  {p.name}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-plum-600 text-sm font-extrabold">
                                    {formatDOP(p.finalPriceCents)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenPresModal(recipe, p)}
                                    className="p-1 text-ink-light hover:text-plum-600 hover:bg-white rounded-md transition-colors"
                                    title="Editar variedad e ítems"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              <div className="text-[11px] text-ink-light space-y-1">
                                <div className="flex justify-between">
                                  <span>Base Madre:</span>
                                  <span className="font-medium text-ink">
                                    {Number(p.motherRecipeQty.toFixed(2))} {p.motherRecipeUnit}
                                  </span>
                                </div>
                                {extraItemsCount > 0 && (
                                  <div className="flex justify-between">
                                    <span>Toppings / Empaques:</span>
                                    <span className="font-medium text-ink">
                                      {extraItemsCount} ítems (
                                      {formatDOP(p.packagingCostCents + p.additionalCostCents)})
                                    </span>
                                  </div>
                                )}
                                <div className="flex justify-between">
                                  <span>SubTotal / Costo:</span>
                                  <span className="font-semibold text-ink">
                                    {formatDOP(p.totalCostCents)}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span>Ganancia Real:</span>
                                  <span className="font-semibold text-emerald-600">
                                    {formatDOP(p.realProfitCents)} ({p.realMarginPercent.toFixed(1)}%)
                                  </span>
                                </div>
                                <div className="flex justify-between text-[10px] text-ink-muted">
                                  <span>Rendimiento/Lote:</span>
                                  <span>~{Math.floor(p.presentationYield)} unidades</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* MODAL COMPLETO CREAR / EDITAR RECETA MADRE O SUBRECETA */}
      {isRecipeModalOpen && (() => {
        const ingredientsCostCents = recipeForm.selectedIngredients.reduce(
          (sum, line) => sum + Math.round((Number(line.costDOP) || 0) * 100),
          0
        );
        const overheadCents = Math.round(
          (ingredientsCostCents * (Number(recipeForm.overheadPercent) || 0)) / 100
        );
        const errorCents = Math.round(
          (ingredientsCostCents * (Number(recipeForm.errorMarginPercent) || 0)) / 100
        );
        const laborCents = Math.round(
          (ingredientsCostCents * (Number(recipeForm.laborPercent) || 0)) / 100
        );
        const packCents = Math.round((Number(recipeForm.packageCostDOP) || 0) * 100);
        const batchCostCents =
          ingredientsCostCents + overheadCents + errorCents + laborCents + packCents;
        const safeYield = recipeForm.yieldQty > 0 ? recipeForm.yieldQty : 1;
        const unitCostCents = Math.round(batchCostCents / safeYield);
        const safeMargin = Math.min(99.9, Math.max(0, Number(recipeForm.targetMargin) || 0));
        const suggestedUnitPriceCents = calcPriceByMethod(unitCostCents, safeMargin, "MARGIN");

        return (
          <div className="fixed inset-0 bg-ink/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl border border-cream-300 space-y-5">
              <div className="flex items-center justify-between border-b border-cream-200 pb-3">
                <div>
                  <h3 className="text-lg font-serif font-bold text-ink">
                    {editingRecipe
                      ? `Editar Receta: ${editingRecipe.name}`
                      : "Nueva Receta Madre o Subreceta"}
                  </h3>
                  <p className="text-xs text-ink-light">
                    Agrega o modifica ingredientes, cantidades, precios y porcentajes de costos y ganancia.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRecipeModalOpen(false)}
                  className="text-ink-light hover:text-ink p-1.5 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {recipeError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {recipeError}
                </div>
              )}

              <form onSubmit={handleSaveRecipe} className="space-y-5 text-xs">
                {/* Datos Generales de la Receta */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="space-y-1 md:col-span-2">
                    <label className="font-bold text-ink block">Nombre de la Receta *</label>
                    <input
                      type="text"
                      required
                      value={recipeForm.name}
                      onChange={(e) => setRecipeForm({ ...recipeForm, name: e.target.value })}
                      className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none text-sm"
                      placeholder="Ej. Quesillo Tradicional, Brownies Artesanales..."
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Tipo</label>
                    <select
                      value={recipeForm.recipeType}
                      onChange={(e) =>
                        setRecipeForm({
                          ...recipeForm,
                          recipeType: e.target.value as "MOTHER" | "SUBRECIPE",
                        })
                      }
                      className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none text-sm"
                    >
                      <option value="MOTHER">Receta Madre</option>
                      <option value="SUBRECIPE">Subreceta</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="font-bold text-ink block">Rendimiento *</label>
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        required
                        value={recipeForm.yieldQty}
                        onChange={(e) =>
                          setRecipeForm({
                            ...recipeForm,
                            yieldQty: parseFloat(e.target.value) || 1,
                          })
                        }
                        className="w-full px-2.5 py-2 bg-cream-50 border border-cream-300 rounded-xl tabular-nums focus:border-plum-500 focus:outline-none text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-ink block">Unidad *</label>
                      <input
                        type="text"
                        required
                        value={recipeForm.yieldUnit}
                        onChange={(e) =>
                          setRecipeForm({ ...recipeForm, yieldUnit: e.target.value })
                        }
                        className="w-full px-2.5 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none text-sm"
                        placeholder="porciones"
                      />
                    </div>
                  </div>
                </div>

                {/* Sección Editable de Ingredientes */}
                <div className="p-4 rounded-2xl bg-cream-50 border border-cream-300 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-ink text-sm">
                        Ingredientes de la Receta ({recipeForm.selectedIngredients.length})
                      </h4>
                      <p className="text-[11px] text-ink-light">
                        Al seleccionar un insumo del catálogo de insumos, el precio se calcula automáticamente según la cantidad y unidad, o puedes ajustarlo manualmente.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddManualIngredient}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-cream-300 hover:border-plum-400 text-ink font-semibold self-start"
                    >
                      <Plus className="w-3.5 h-3.5 text-plum-600" />
                      Ingrediente manual
                    </button>
                  </div>

                  {/* Selector rápido de catálogo */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                    <div className="md:col-span-4 relative">
                      <Search className="w-3.5 h-3.5 text-ink-light absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={catalogSearch}
                        onChange={(e) => setCatalogSearch(e.target.value)}
                        placeholder="Filtrar insumo del catálogo..."
                        className="w-full pl-8 pr-3 py-1.5 bg-white border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                      />
                    </div>
                    <div className="md:col-span-6">
                      <select
                        value={
                          filteredCatalog.some((c) => c.id === selectedCatalogId)
                            ? selectedCatalogId
                            : filteredCatalog[0]?.id || ""
                        }
                        onChange={(e) => setSelectedCatalogId(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                      >
                        {filteredCatalog.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                            {item.referenceSize ? ` (${item.referenceSize})` : ""} —{" "}
                            {formatDOP(item.packagePriceCents)} / {item.packageQty} {item.packageUnit}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <button
                        type="button"
                        onClick={handleAddCatalogIngredient}
                        disabled={filteredCatalog.length === 0}
                        className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-plum-600 hover:bg-plum-700 text-white font-semibold rounded-xl disabled:bg-cream-300"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Agregar
                      </button>
                    </div>
                  </div>

                  {/* Tabla editable */}
                  {recipeForm.selectedIngredients.length === 0 ? (
                    <div className="p-6 text-center bg-white rounded-xl border border-dashed border-cream-300 text-ink-muted">
                      Aún no hay ingredientes en esta receta. Agrega uno desde el catálogo o de forma manual.
                    </div>
                  ) : (
                    <div className="overflow-x-auto bg-white rounded-xl border border-cream-200">
                      <table className="w-full text-left border-collapse tabular-nums">
                        <thead>
                          <tr className="bg-cream-100/80 border-b border-cream-200 text-[11px] font-bold text-ink-light uppercase">
                            <th className="py-2 px-3">Ingrediente (Catálogo o Manual)</th>
                            <th className="py-2 px-2 w-24">Cantidad</th>
                            <th className="py-2 px-2 w-28">Unidad</th>
                            <th className="py-2 px-2 w-32">Precio (RD$)</th>
                            <th className="py-2 px-2 w-10 text-right">Quitar</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-cream-200/70">
                          {recipeForm.selectedIngredients.map((line) => {
                            const unitOptions = STANDARD_UNITS.includes(line.unit)
                              ? STANDARD_UNITS
                              : [line.unit, ...STANDARD_UNITS];
                            return (
                              <tr key={line.key} className="align-top">
                                <td className="py-2 px-3 space-y-1.5">
                                  <select
                                    value={line.ingredientId}
                                    onChange={(e) => {
                                      const nextId = e.target.value;
                                      const catIng = nextId ? catalogMap.get(nextId) : undefined;
                                      handleIngredientLineChange(
                                        line.key,
                                        {
                                          ingredientId: nextId,
                                          ingredientName: catIng ? catIng.name : line.ingredientName,
                                          unit: catIng ? canonicalizeUnit(catIng.baseUnit) : line.unit,
                                        },
                                        Boolean(nextId)
                                      );
                                    }}
                                    className="w-full px-2.5 py-1.5 bg-cream-50 border border-cream-300 rounded-lg focus:border-plum-500 focus:outline-none"
                                  >
                                    <option value="">(Ingrediente manual / texto libre)</option>
                                    {catalog.map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.name}
                                        {c.referenceSize ? ` (${c.referenceSize})` : ""}
                                      </option>
                                    ))}
                                  </select>
                                  {!line.ingredientId && (
                                    <input
                                      type="text"
                                      required
                                      value={line.ingredientName}
                                      onChange={(e) =>
                                        handleIngredientLineChange(
                                          line.key,
                                          { ingredientName: e.target.value },
                                          false
                                        )
                                      }
                                      placeholder="Nombre del ingrediente..."
                                      className="w-full px-2.5 py-1 bg-white border border-cream-300 rounded-lg focus:border-plum-500 focus:outline-none"
                                    />
                                  )}
                                  {line.manualNote && (
                                    <p className="text-[10px] text-amber-700">{line.manualNote}</p>
                                  )}
                                </td>
                                <td className="py-2 px-2">
                                  <input
                                    type="number"
                                    step="any"
                                    min="0"
                                    value={line.quantity}
                                    onChange={(e) =>
                                      handleIngredientLineChange(
                                        line.key,
                                        { quantity: parseFloat(e.target.value) || 0 },
                                        true
                                      )
                                    }
                                    className="w-full px-2 py-1.5 bg-cream-50 border border-cream-300 rounded-lg focus:border-plum-500 focus:outline-none text-right"
                                  />
                                </td>
                                <td className="py-2 px-2">
                                  <select
                                    value={line.unit}
                                    onChange={(e) =>
                                      handleIngredientLineChange(
                                        line.key,
                                        { unit: e.target.value },
                                        true
                                      )
                                    }
                                    className="w-full px-2 py-1.5 bg-cream-50 border border-cream-300 rounded-lg focus:border-plum-500 focus:outline-none"
                                  >
                                    {unitOptions.map((u) => (
                                      <option key={u} value={u}>
                                        {u}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-2 px-2">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={line.costDOP}
                                    onChange={(e) =>
                                      handleIngredientLineChange(
                                        line.key,
                                        { costDOP: parseFloat(e.target.value) || 0 },
                                        false
                                      )
                                    }
                                    className="w-full px-2 py-1.5 bg-cream-50 border border-cream-300 rounded-lg font-semibold text-plum-700 focus:border-plum-500 focus:outline-none text-right"
                                  />
                                </td>
                                <td className="py-2 px-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveIngredientLine(line.key)}
                                    title="Quitar ingrediente"
                                    className="p-1.5 text-ink-light hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Márgenes y Costos Adicionales del Lote */}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3 tabular-nums">
                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Margen de Ganancia (%)</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max="99.9"
                      value={recipeForm.targetMargin}
                      onChange={(e) =>
                        setRecipeForm({
                          ...recipeForm,
                          targetMargin: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-2 bg-cream-50 border border-plum-300 rounded-xl font-semibold text-plum-700 focus:border-plum-500 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Materiales Gastables (%)</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={recipeForm.overheadPercent}
                      onChange={(e) =>
                        setRecipeForm({
                          ...recipeForm,
                          overheadPercent: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Margen de Error (%)</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max="100"
                      value={recipeForm.errorMarginPercent}
                      onChange={(e) =>
                        setRecipeForm({
                          ...recipeForm,
                          errorMarginPercent: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Mano de Obra (%)</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={recipeForm.laborPercent}
                      onChange={(e) =>
                        setRecipeForm({
                          ...recipeForm,
                          laborPercent: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Empaque de Lote (RD$)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={recipeForm.packageCostDOP}
                      onChange={(e) =>
                        setRecipeForm({
                          ...recipeForm,
                          packageCostDOP: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Resumen Financiero Calculado en Vivo */}
                <div className="p-4 rounded-2xl bg-cream-100 border border-cream-300 space-y-2 tabular-nums">
                  <div className="flex items-center gap-2 font-bold text-ink text-xs">
                    <Calculator className="w-4 h-4 text-plum-600" />
                    <span>Cálculo en Vivo de Receta Madre</span>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-[11px]">
                    <div>
                      <span className="text-ink-light block">Subtotal Ingredientes</span>
                      <span className="font-bold text-ink">{formatDOP(ingredientsCostCents)}</span>
                    </div>
                    <div>
                      <span className="text-ink-light block">
                        Mat. Gastables ({recipeForm.overheadPercent}%)
                      </span>
                      <span className="font-bold text-ink">{formatDOP(overheadCents)}</span>
                    </div>
                    <div>
                      <span className="text-ink-light block">
                        Margen Error ({recipeForm.errorMarginPercent}%)
                      </span>
                      <span className="font-bold text-ink">{formatDOP(errorCents)}</span>
                    </div>
                    <div>
                      <span className="text-ink-light block">
                        Mano de Obra + Empaque
                      </span>
                      <span className="font-bold text-ink">{formatDOP(laborCents + packCents)}</span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-cream-300 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="flex justify-between md:block">
                      <span className="text-ink-light block">Costo Total del Lote:</span>
                      <span className="font-extrabold text-ink text-sm">
                        {formatDOP(batchCostCents)}
                      </span>
                    </div>
                    <div className="flex justify-between md:block">
                      <span className="text-ink-light block">
                        Costo por {recipeForm.yieldUnit || "unidad"}:
                      </span>
                      <span className="font-extrabold text-plum-600 text-sm">
                        {formatDOP(unitCostCents)}
                      </span>
                    </div>
                    <div className="flex justify-between md:block">
                      <span className="text-ink-light block">
                        Precio Sugerido ({safeMargin}% ganancia):
                      </span>
                      <span className="font-extrabold text-emerald-700 text-sm">
                        {formatDOP(suggestedUnitPriceCents)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Descripción corta</label>
                    <input
                      type="text"
                      value={recipeForm.description}
                      onChange={(e) =>
                        setRecipeForm({ ...recipeForm, description: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                      placeholder="Resumen de preparación o textura..."
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Notas o Instrucciones</label>
                    <input
                      type="text"
                      value={recipeForm.notes}
                      onChange={(e) => setRecipeForm({ ...recipeForm, notes: e.target.value })}
                      className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                      placeholder="Temperatura de horneado, reposo o detalles..."
                    />
                  </div>
                </div>

                {editingRecipe && (
                  <label
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                      !recipeForm.reviewFlag
                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                        : "bg-amber-50 border-amber-200 text-amber-900"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={!recipeForm.reviewFlag}
                      onChange={(e) => {
                        const reviewed = e.target.checked;
                        setRecipeForm({
                          ...recipeForm,
                          reviewFlag: !reviewed,
                          status: reviewed ? "ACTIVE" : "DRAFT",
                        });
                      }}
                      className="mt-0.5 rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="text-xs">
                      <span className="font-bold block">
                        {!recipeForm.reviewFlag
                          ? "Receta confirmada como revisada (quedará Activa)"
                          : "Marcar receta como revisada al guardar"}
                      </span>
                      <span className="opacity-80">
                        {!recipeForm.reviewFlag
                          ? "Al guardar se limpiará la alerta de Excel y su estado será Activa."
                          : "Aún tiene la alerta pendiente y permanecerá en estado Borrador."}
                      </span>
                    </div>
                  </label>
                )}

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-cream-200">
                  <button
                    type="button"
                    onClick={() => setIsRecipeModalOpen(false)}
                    disabled={savingRecipe}
                    className="px-4 py-2 border border-cream-300 rounded-xl text-ink font-semibold hover:bg-cream-100"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingRecipe}
                    className="px-5 py-2 bg-plum-600 hover:bg-plum-700 text-white font-semibold rounded-xl shadow-md disabled:bg-cream-300"
                  >
                    {savingRecipe ? "Guardando..." : "Guardar Receta"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* MODAL DE SUBRECETA DERIVADA / VARIEDAD ESTILO EXCEL */}
      {isPresModalOpen && targetMotherRecipe && (() => {
        const safeSubdiv =
          presForm.subdivisionCount > 0 ? presForm.subdivisionCount : 1;
        const unitSubdividedCents = targetMotherRecipe.batchCostCents / safeSubdiv;
        const baseCostCents = Math.round(unitSubdividedCents * (Number(presForm.usedQty) || 0));

        const extraMaterialsCents = presForm.items
          .filter((i) => i.itemKind !== "SUBRECIPE")
          .reduce(
            (sum, i) =>
              sum + Math.round((Number(i.quantity) || 0) * (Number(i.unitCostDOP) || 0) * 100),
            0
          );
        const extraSubrecipesCents = presForm.items
          .filter((i) => i.itemKind === "SUBRECIPE")
          .reduce(
            (sum, i) =>
              sum + Math.round((Number(i.quantity) || 0) * (Number(i.unitCostDOP) || 0) * 100),
            0
          );
        const subTotalCents = baseCostCents + extraMaterialsCents + extraSubrecipesCents;

        const safePct =
          presForm.pricingMethod === "MARGIN"
            ? Math.min(99.9, Math.max(0, Number(presForm.desiredMarginPercent) || 0))
            : Math.max(0, Number(presForm.desiredMarginPercent) || 0);
        const suggestedPriceCents = calcPriceByMethod(
          subTotalCents,
          safePct,
          presForm.pricingMethod
        );
        const extraProfitSugCents = suggestedPriceCents - subTotalCents;
        const finalPriceCents = Math.round((Number(presForm.finalPriceDOP) || 0) * 100);
        const estProfitCents = finalPriceCents - subTotalCents;
        const estMarginPct =
          finalPriceCents > 0 ? ((estProfitCents / finalPriceCents) * 100).toFixed(1) : "0.0";
        const yieldPerBatch =
          presForm.usedQty > 0 ? safeSubdiv / presForm.usedQty : 1;
        const perUnitDivisor = presForm.sellDivisor > 0 ? presForm.sellDivisor : 1;
        const perUnitPriceCents = Math.round(finalPriceCents / perUnitDivisor);

        const badgeLabels: Record<EditablePresItem["itemKind"], string> = {
          INGREDIENT: "Topping / Ing.",
          DECORATION: "Decoración",
          PACKAGING: "Empaque",
          SUBRECIPE: "Subreceta",
          MANUAL: "Manual",
        };

        return (
          <div className="fixed inset-0 bg-ink/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl border border-cream-300 space-y-5">
              <div className="flex items-center justify-between border-b border-cream-200 pb-3">
                <div>
                  <h3 className="text-lg font-serif font-bold text-ink">
                    {editingPres
                      ? `Editar Variedad / Subreceta: ${editingPres.name}`
                      : "Nueva Subreceta Derivada / Variedad"}
                  </h3>
                  <p className="text-xs text-ink-light tabular-nums">
                    Receta Original: <strong>{targetMotherRecipe.name}</strong> (Lote:{" "}
                    {formatDOP(targetMotherRecipe.batchCostCents)} • Rinde{" "}
                    {targetMotherRecipe.yield} {targetMotherRecipe.yieldUnit})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPresModalOpen(false)}
                  className="text-ink-light hover:text-ink p-1.5 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {presError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {presError}
                </div>
              )}

              <form onSubmit={handleSavePresentation} className="space-y-4 text-xs">
                {/* Atajos de Variedad estilo Excel */}
                {!editingPres && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-ink-light uppercase">
                      Plantilla rápida:
                    </span>
                    {[
                      { id: "UNIT" as const, label: "Porción / Unidad" },
                      { id: "MINI" as const, label: "Mini (25 uds)" },
                      { id: "BOX12" as const, label: "Box / Caja 12" },
                      { id: "HALF" as const, label: "Medio Lote (0.5)" },
                      { id: "FULL" as const, label: "Lote Completo" },
                      { id: "SHOT" as const, label: "Shot 2 oz" },
                    ].map((btn) => (
                      <button
                        key={btn.id}
                        type="button"
                        onClick={() => applyDerivationPreset(btn.id)}
                        className="px-2.5 py-1 rounded-lg bg-cream-100 hover:bg-plum-50 border border-cream-300 text-ink font-semibold transition-colors"
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Nombre de la Variedad *</label>
                    <input
                      type="text"
                      required
                      value={presForm.name}
                      onChange={(e) => setPresForm({ ...presForm, name: e.target.value })}
                      className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none text-sm"
                      placeholder="Ej. Box 12 brownies, Mini Brownies, Letras Brownies..."
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Tamaño / Descripción</label>
                    <input
                      type="text"
                      value={presForm.sizeDescription}
                      onChange={(e) =>
                        setPresForm({ ...presForm, sizeDescription: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none text-sm"
                      placeholder="Ej. Caja x 12, 25 mini, 0.5 lote..."
                    />
                  </div>
                </div>

                {/* Barra de Agregado Rápido Estilo Excel */}
                <div className="p-4 rounded-2xl bg-cream-50 border border-cream-300 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-ink text-sm">
                        Detalle de Subreceta (Base Madre + Toppings + Decoraciones + Empaques)
                      </h4>
                      <p className="text-[11px] text-ink-light">
                        Subdivide el lote de la receta madre en las porciones que necesites y agrega tantos toppings, decoraciones, grageas o empaques como lleve esta variedad.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddVarietyManualItem}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-cream-300 hover:border-plum-400 text-ink font-semibold self-start"
                    >
                      <Plus className="w-3.5 h-3.5 text-plum-600" />
                      Ítem manual
                    </button>
                  </div>

                  {/* Controles para agregar desde Catálogo o desde Subrecetas */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                    <div className="md:col-span-3">
                      <select
                        value={itemCatFilter}
                        onChange={(e) =>
                          setItemCatFilter(
                            e.target.value as "ALL" | "INGREDIENT" | "DECORATION" | "PACKAGING"
                          )
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                      >
                        <option value="ALL">Todo el catálogo</option>
                        <option value="INGREDIENT">Toppings / Ingredientes</option>
                        <option value="DECORATION">Decoraciones / Grageas</option>
                        <option value="PACKAGING">Empaques / Cajas / Bases</option>
                      </select>
                    </div>
                    <div className="md:col-span-3 relative">
                      <Search className="w-3.5 h-3.5 text-ink-light absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={itemCatalogSearch}
                        onChange={(e) => setItemCatalogSearch(e.target.value)}
                        placeholder="Buscar insumo..."
                        className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                      />
                    </div>
                    <div className="md:col-span-4">
                      <select
                        value={
                          filteredVarietyCatalog.some((c) => c.id === selectedItemCatalogId)
                            ? selectedItemCatalogId
                            : filteredVarietyCatalog[0]?.id || ""
                        }
                        onChange={(e) => setSelectedItemCatalogId(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                      >
                        {filteredVarietyCatalog.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                            {item.referenceSize ? ` (${item.referenceSize})` : ""} — RD${" "}
                            {item.costPerBaseUnit.toFixed(4)}/{item.baseUnit}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <button
                        type="button"
                        onClick={handleAddVarietyCatalogItem}
                        disabled={filteredVarietyCatalog.length === 0}
                        className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-plum-600 hover:bg-plum-700 text-white font-semibold rounded-xl disabled:bg-cream-300"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Agregar
                      </button>
                    </div>
                  </div>

                  {subRecipesCatalog.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center pt-1">
                      <div className="md:col-span-3 text-[11px] font-semibold text-ink-light">
                        Agregar subreceta preparada:
                      </div>
                      <div className="md:col-span-7">
                        <select
                          value={selectedSubRecipeId || subRecipesCatalog[0]?.id || ""}
                          onChange={(e) => setSelectedSubRecipeId(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-white border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                        >
                          {subRecipesCatalog.map((sub) => (
                            <option key={sub.id} value={sub.id}>
                              {sub.name} — {formatDOP(Math.round(sub.costPerYieldUnit))}/{sub.yieldUnit}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <button
                          type="button"
                          onClick={handleAddVarietySubRecipe}
                          className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-sage-600 hover:bg-sage-700 text-white font-semibold rounded-xl"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Subreceta
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Tabla Estilo Excel */}
                  <div className="overflow-x-auto bg-white rounded-xl border border-cream-200">
                    <table className="w-full text-left border-collapse tabular-nums">
                      <thead>
                        <tr className="bg-cream-100/90 border-b border-cream-200 text-[11px] font-bold text-ink-light uppercase">
                          <th className="py-2 px-3">Ítem / Elemento</th>
                          <th className="py-2 px-2">Subdivisión / Tipo</th>
                          <th className="py-2 px-2 w-28 text-right">Precio Unit.</th>
                          <th className="py-2 px-2 w-24 text-right">Cantidad</th>
                          <th className="py-2 px-2 w-24">Unidad</th>
                          <th className="py-2 px-3 w-28 text-right">Total</th>
                          <th className="py-2 px-2 w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-200/70">
                        {/* FILA 1 FIJA: RECETA MADRE SUBDIVIDIDA */}
                        <tr className="bg-plum-50/40">
                          <td className="py-2.5 px-3 font-bold text-ink">
                            {targetMotherRecipe.name}
                            <span className="block text-[10px] font-normal text-ink-light">
                              Receta Madre Base (Lote {formatDOP(targetMotherRecipe.batchCostCents)})
                            </span>
                          </td>
                          <td className="py-2.5 px-2">
                            <label className="text-[10px] text-ink-light block mb-0.5">
                              Dividir lote en:
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0.01"
                              required
                              value={presForm.subdivisionCount}
                              onChange={(e) =>
                                setPresForm({
                                  ...presForm,
                                  subdivisionCount: parseFloat(e.target.value) || 1,
                                })
                              }
                              className="w-24 px-2 py-1 bg-white border border-plum-300 rounded-lg font-bold text-plum-700 text-right focus:outline-none"
                              title="Ej. 15 porciones, 25 mini brownies, 1 lote completo"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-right font-semibold text-ink">
                            {formatDOP(Math.round(unitSubdividedCents))}
                          </td>
                          <td className="py-2.5 px-2">
                            <input
                              type="number"
                              step="any"
                              min="0.01"
                              required
                              value={presForm.usedQty}
                              onChange={(e) =>
                                setPresForm({
                                  ...presForm,
                                  usedQty: parseFloat(e.target.value) || 0.01,
                                })
                              }
                              className="w-full px-2 py-1 bg-white border border-cream-300 rounded-lg font-bold text-ink text-right focus:border-plum-500 focus:outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-2">
                            <input
                              type="text"
                              required
                              value={presForm.motherRecipeUnit}
                              onChange={(e) =>
                                setPresForm({
                                  ...presForm,
                                  motherRecipeUnit: e.target.value,
                                })
                              }
                              className="w-full px-2 py-1 bg-white border border-cream-300 rounded-lg focus:border-plum-500 focus:outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right font-extrabold text-plum-700">
                            {formatDOP(baseCostCents)}
                          </td>
                          <td className="py-2.5 px-2 text-center text-[10px] text-ink-muted">
                            Base
                          </td>
                        </tr>

                        {/* FILAS DINÁMICAS: TOPPINGS, DECORACIONES, EMPAQUES, SUBRECETAS */}
                        {presForm.items.map((item) => {
                          const lineTotalCents = Math.round(
                            (Number(item.quantity) || 0) * (Number(item.unitCostDOP) || 0) * 100
                          );
                          const unitOpts = STANDARD_UNITS.includes(item.unit)
                            ? STANDARD_UNITS
                            : [item.unit, ...STANDARD_UNITS];

                          return (
                            <tr key={item.key}>
                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  required
                                  value={item.name}
                                  onChange={(e) =>
                                    handleVarietyItemChange(
                                      item.key,
                                      { name: e.target.value },
                                      false
                                    )
                                  }
                                  placeholder="Nombre del topping, gragea o empaque..."
                                  className="w-full px-2 py-1 bg-cream-50 border border-cream-300 rounded-lg focus:border-plum-500 focus:outline-none"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cream-100 border border-cream-300 text-ink-light">
                                  {badgeLabels[item.itemKind]}
                                </span>
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  value={item.unitCostDOP}
                                  onChange={(e) =>
                                    handleVarietyItemChange(
                                      item.key,
                                      { unitCostDOP: parseFloat(e.target.value) || 0 },
                                      false
                                    )
                                  }
                                  className="w-full px-2 py-1 bg-cream-50 border border-cream-300 rounded-lg text-right focus:border-plum-500 focus:outline-none"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  type="number"
                                  step="any"
                                  min="0.01"
                                  value={item.quantity}
                                  onChange={(e) =>
                                    handleVarietyItemChange(
                                      item.key,
                                      { quantity: parseFloat(e.target.value) || 0 },
                                      false
                                    )
                                  }
                                  className="w-full px-2 py-1 bg-cream-50 border border-cream-300 rounded-lg text-right focus:border-plum-500 focus:outline-none"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <select
                                  value={item.unit}
                                  onChange={(e) =>
                                    handleVarietyItemChange(
                                      item.key,
                                      { unit: e.target.value },
                                      Boolean(item.ingredientId)
                                    )
                                  }
                                  className="w-full px-1.5 py-1 bg-cream-50 border border-cream-300 rounded-lg focus:border-plum-500 focus:outline-none"
                                >
                                  {unitOpts.map((u) => (
                                    <option key={u} value={u}>
                                      {u}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2 px-3 text-right font-bold text-ink">
                                {formatDOP(lineTotalCents)}
                              </td>
                              <td className="py-2 px-2 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPresForm((prev) => ({
                                      ...prev,
                                      items: prev.items.filter((i) => i.key !== item.key),
                                    }))
                                  }
                                  className="p-1 text-ink-light hover:text-rose-600 rounded-md"
                                  title="Quitar ítem"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Bloque de Ganancia / Decoración Dependiente de la Variedad */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 tabular-nums">
                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Tipo de Ganancia</label>
                    <select
                      value={presForm.pricingMethod}
                      onChange={(e) =>
                        setPresForm({
                          ...presForm,
                          pricingMethod: e.target.value as PricingMethod,
                        })
                      }
                      className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                    >
                      <option value="MARKUP">% Sobre SubTotal (Excel)</option>
                      <option value="MARGIN">% Margen s/ Venta P=C/(1-M)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-ink block">% Ganancia / Decoración</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max={presForm.pricingMethod === "MARGIN" ? "99.9" : "500"}
                      value={presForm.desiredMarginPercent}
                      onChange={(e) =>
                        setPresForm({
                          ...presForm,
                          desiredMarginPercent: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-ink">Precio Final (RD$) *</label>
                      <button
                        type="button"
                        onClick={() =>
                          setPresForm({
                            ...presForm,
                            finalPriceDOP: Number((suggestedPriceCents / 100).toFixed(2)),
                          })
                        }
                        className="text-[10px] font-bold text-plum-600 underline hover:text-plum-800"
                      >
                        Aplicar sugerido
                      </button>
                    </div>
                    <input
                      type="number"
                      step="any"
                      min="1"
                      required
                      value={presForm.finalPriceDOP}
                      onChange={(e) =>
                        setPresForm({
                          ...presForm,
                          finalPriceDOP: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-2 bg-cream-50 border border-plum-300 font-bold text-plum-700 rounded-xl focus:border-plum-500 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-ink block">Dividir en (uds venta)</label>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      value={presForm.sellDivisor}
                      onChange={(e) =>
                        setPresForm({
                          ...presForm,
                          sellDivisor: Math.max(1, parseInt(e.target.value, 10) || 1),
                        })
                      }
                      className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                      title="Opcional: calcula el precio por unidad si estás cotizando una tanda completa"
                    />
                  </div>
                </div>

                {/* Resumen Estilo Excel */}
                <div className="p-4 bg-cream-100 rounded-2xl border border-cream-300 space-y-1.5 text-ink-light tabular-nums">
                  <div className="flex justify-between">
                    <span>
                      Base Receta Madre ({presForm.usedQty} {presForm.motherRecipeUnit} de{" "}
                      {safeSubdiv}):
                    </span>
                    <span className="font-semibold text-ink">{formatDOP(baseCostCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Toppings, Decoraciones y Empaques ({presForm.items.filter((i) => i.itemKind !== "SUBRECIPE").length}):</span>
                    <span className="font-semibold text-ink">{formatDOP(extraMaterialsCents)}</span>
                  </div>
                  {extraSubrecipesCents > 0 && (
                    <div className="flex justify-between">
                      <span>Subrecetas Complementarias:</span>
                      <span className="font-semibold text-ink">
                        {formatDOP(extraSubrecipesCents)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-1 border-t border-cream-300 font-bold text-ink">
                    <span>SubTotal de la Variedad (Rinde ~{Math.floor(yieldPerBatch)} por lote):</span>
                    <span>{formatDOP(subTotalCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>
                      Ganancia / Decoración Sugerida ({safePct}%): +{formatDOP(extraProfitSugCents)}
                    </span>
                    <span className="font-bold text-plum-600">
                      Total Sugerido: {formatDOP(suggestedPriceCents)}
                    </span>
                  </div>
                  {perUnitDivisor > 1 && (
                    <div className="flex justify-between text-ink font-semibold">
                      <span>Precio Unitario Referencia (entre {perUnitDivisor} uds):</span>
                      <span className="text-plum-700">{formatDOP(perUnitPriceCents)} / ud</span>
                    </div>
                  )}
                  <div className="flex justify-between text-emerald-700 font-extrabold pt-1 border-t border-cream-300">
                    <span>Ganancia Real sobre Precio Final:</span>
                    <span>
                      {formatDOP(estProfitCents)} ({estMarginPct}%)
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-3 border-t border-cream-200">
                  <div>
                    {editingPres && (
                      <button
                        type="button"
                        onClick={handleDeactivatePres}
                        disabled={savingPres}
                        className="px-3 py-2 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-xl font-semibold"
                      >
                        Desactivar
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setIsPresModalOpen(false)}
                      disabled={savingPres}
                      className="px-4 py-2 border border-cream-300 rounded-xl text-ink font-semibold hover:bg-cream-100"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={savingPres}
                      className="px-5 py-2 bg-plum-600 hover:bg-plum-700 text-white font-semibold rounded-xl shadow-md disabled:bg-cream-300"
                    >
                      {savingPres
                        ? "Guardando..."
                        : editingPres
                        ? "Actualizar Variedad"
                        : "Guardar Variedad"}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
