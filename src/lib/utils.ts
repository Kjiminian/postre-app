import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Formatea centavos a RD$ con 2 decimales */
export function formatDOP(cents: number): string {
  return `RD$ ${(cents / 100).toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Formatea un float como RD$ */
export function formatDOPFloat(value: number): string {
  return formatDOP(Math.round(value * 100));
}

/** Convierte valor decimal RD$ a centavos enteros (sin floating point errors) */
export function toCents(dop: number | string): number {
  return Math.round(parseFloat(String(dop)) * 100);
}

/** Convierte centavos a float RD$ */
export function fromCents(cents: number): number {
  return cents / 100;
}

/** Formatea una fecha a dd/mm/aaaa en zona RD */
export function formatDateRD(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("es-DO", {
    timeZone: "America/Santo_Domingo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/** Slug seguro desde nombre */
export function toSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Etiquetas cortas de meses en español */
export const MONTH_LABELS_ES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
] as const;

/** Formatea una clave YYYY-MM a "Dic 2026" */
export function formatMonthKey(key: string): string {
  const [yearStr, monthStr] = key.split("-");
  const monthIdx = Number(monthStr) - 1;
  const label = MONTH_LABELS_ES[monthIdx] ?? monthStr;
  return `${label} ${yearStr}`;
}

/** Extrae mensaje seguro de errores desconocidos */
export function getErrorMessage(error: unknown, fallback = "Error inesperado"): string {
  return error instanceof Error ? error.message : fallback;
}

/** Extrae código de error Prisma si está presente */
export function getPrismaErrorCode(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : null;
  }
  return null;
}

/** Retorna la fecha actual YYYY-MM-DD en zona horaria de República Dominicana */
export function getTodayISORD(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santo_Domingo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

function isRealCalendarDate(year: number, month: number, day: number): boolean {
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Parsea fecha calendario YYYY-MM-DD (o ISO) con offset explícito de RD (-04:00)
 * validando que el día exista realmente (rechaza p. ej. 2026-02-31 y 2026-02-31T12:00:00).
 */
export function parseCalendarDateRD(value?: string | null, mode: "start" | "noon" | "end" = "noon"): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  const datePrefixMatch = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(trimmed);
  if (!datePrefixMatch) return null;

  const year = Number(datePrefixMatch[1]);
  const month = Number(datePrefixMatch[2]);
  const day = Number(datePrefixMatch[3]);
  if (!isRealCalendarDate(year, month, day)) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const timePart =
      mode === "start" ? "00:00:00.000" : mode === "end" ? "23:59:59.999" : "12:00:00.000";
    const parsed = new Date(`${trimmed}T${timePart}-04:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const hasOffset = /(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed);
  const parsed = new Date(hasOffset ? trimmed : `${trimmed}-04:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Genera código de pedido único */
export function generateOrderCode(): string {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, "");
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `PED-${dateStr}-${rand}`;
}
