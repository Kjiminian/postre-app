import { ExpenseType } from "@/lib/services/accounting";
import { getTodayISORD } from "@/lib/utils";
import { Package, ShoppingBasket, Wrench, Zap } from "lucide-react";

export { getTodayISORD };

export interface ExpenseCategoryItem {
  id: string;
  name: string;
}

export interface SupplierItem {
  id: string;
  name: string;
}

export interface CatalogIngredientItem {
  id: string;
  name: string;
  category: string;
  referenceSize: string | null;
  supplierId: string | null;
  packagePriceCents: number;
  packageUnit: string;
}

export interface ExpenseRecord {
  id: string;
  expenseDate: string;
  expenseType: ExpenseType;
  categoryId: string;
  category: ExpenseCategoryItem;
  supplierId: string | null;
  supplier: SupplierItem | null;
  ingredientId: string | null;
  ingredient: { id: string; name: string; referenceSize: string | null } | null;
  concept: string;
  quantity: number | null;
  unit: string | null;
  unitPriceCents: number | null;
  amountCents: number;
  paymentMethod: "EFECTIVO" | "TRANSFERENCIA" | "TARJETA";
  notes: string | null;
  invoiceRef: string | null;
  receiptImageUrl: string | null;
  isIngredientPurchase: boolean;
}

export interface ExpenseSummary {
  totalCents: number;
  ingredientCents: number;
  utensilCents: number;
  packagingCents: number;
  operationalCents: number;
  count: number;
}

export interface ExpenseFormState {
  id: string | null;
  expenseType: ExpenseType;
  expenseDate: string;
  categoryId: string;
  supplierId: string;
  ingredientId: string;
  concept: string;
  quantity: string;
  unit: string;
  unitPriceDOP: string;
  amountDOP: string;
  paymentMethod: "EFECTIVO" | "TRANSFERENCIA" | "TARJETA";
  notes: string;
  invoiceRef: string;
  updateCatalogPrice: boolean;
}

export const EXPENSE_TYPE_META: Record<
  ExpenseType,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    defaultCategoryMatch: string;
    icon: typeof ShoppingBasket;
  }
> = {
  INGREDIENT: {
    label: "Ingrediente / Insumo",
    shortLabel: "Ingrediente",
    badgeClass: "bg-sage-100 text-sage-700 border-sage-200",
    defaultCategoryMatch: "ingrediente",
    icon: ShoppingBasket,
  },
  UTENSIL: {
    label: "Utensilio / Equipo",
    shortLabel: "Utensilio",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
    defaultCategoryMatch: "utensilio",
    icon: Wrench,
  },
  PACKAGING: {
    label: "Empaque / Decoración",
    shortLabel: "Empaque",
    badgeClass: "bg-plum-100 text-plum-700 border-plum-200",
    defaultCategoryMatch: "empaque",
    icon: Package,
  },
  OPERATIONAL: {
    label: "Gasto Operativo",
    shortLabel: "Operativo",
    badgeClass: "bg-cream-200 text-ink border-cream-300",
    defaultCategoryMatch: "gas",
    icon: Zap,
  },
};

export const PAYMENT_METHOD_LABELS: Record<ExpenseRecord["paymentMethod"], string> = {
  EFECTIVO: "Efectivo",
  TRANSFERENCIA: "Transferencia",
  TARJETA: "Tarjeta",
};

export function calcLineTotalDOP(qtyStr: string, priceStr: string): string | null {
  const qty = parseFloat(qtyStr);
  const unitPrice = parseFloat(priceStr);
  if (Number.isFinite(qty) && qty > 0 && Number.isFinite(unitPrice) && unitPrice > 0) {
    return (qty * unitPrice).toFixed(2);
  }
  return null;
}

export function getSuggestedCategoryId(categories: ExpenseCategoryItem[], type: ExpenseType): string {
  const matchWord = EXPENSE_TYPE_META[type].defaultCategoryMatch;
  const found = categories.find((c) => c.name.toLowerCase().includes(matchWord));
  return found?.id ?? categories[0]?.id ?? "";
}

export function formatShortDateRD(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("es-DO", {
    timeZone: "America/Santo_Domingo",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function toISODateRD(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santo_Domingo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? iso.slice(0, 4);
  const m = parts.find((p) => p.type === "month")?.value ?? iso.slice(5, 7);
  const day = parts.find((p) => p.type === "day")?.value ?? iso.slice(8, 10);
  return `${y}-${m}-${day}`;
}

export function createEmptyExpenseForm(
  categories: ExpenseCategoryItem[],
  type: ExpenseType = "INGREDIENT"
): ExpenseFormState {
  return {
    id: null,
    expenseType: type,
    expenseDate: getTodayISORD(),
    categoryId: getSuggestedCategoryId(categories, type),
    supplierId: "",
    ingredientId: "",
    concept: "",
    quantity: "1",
    unit: "unidad",
    unitPriceDOP: "",
    amountDOP: "",
    paymentMethod: "EFECTIVO",
    notes: "",
    invoiceRef: "",
    updateCatalogPrice: false,
  };
}
