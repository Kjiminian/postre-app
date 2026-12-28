"use client";

import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2 } from "lucide-react";
import { formatDOP } from "@/lib/utils";
import type {
  DessertsParseResult,
  DuplicateStrategy,
  RecipesParseResult,
} from "@/lib/services/excel-import";

const MAX_VISIBLE_ROWS = 100;

interface ImportPreviewPanelProps {
  preview: RecipesParseResult | DessertsParseResult;
  fileName: string;
  duplicateStrategy: DuplicateStrategy;
  committing: boolean;
  onStrategyChange: (strategy: DuplicateStrategy) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

function RowStatusBadge({
  hasError,
  action,
  duplicateStrategy,
  isNewLabel,
}: {
  hasError: boolean;
  action: "CREATE" | "UPDATE";
  duplicateStrategy: DuplicateStrategy;
  isNewLabel: string;
}) {
  if (hasError) {
    return (
      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold">
        Error
      </span>
    );
  }
  if (action === "UPDATE") {
    return (
      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
        {duplicateStrategy === "SKIP" ? "Se omitirá" : "Actualizar"}
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full bg-sage-100 text-sage-800 text-[10px] font-bold">
      {isNewLabel}
    </span>
  );
}

export function ImportPreviewPanel({
  preview,
  fileName,
  duplicateStrategy,
  committing,
  onStrategyChange,
  onCancel,
  onConfirm,
}: ImportPreviewPanelProps) {
  const { summary, formulaIssues, orphanWarnings } = preview;
  const hasFormulaIssues = formulaIssues.length > 0;
  const actionableCount = duplicateStrategy === "SKIP" ? summary.createCount : summary.valid;
  const visibleRows = preview.rows.slice(0, MAX_VISIBLE_ROWS);
  const hiddenCount = Math.max(0, preview.rows.length - visibleRows.length);

  return (
    <section className="bg-white rounded-2xl border border-cream-300 shadow-card p-6 space-y-5 tabular-nums">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-4">
        <div>
          <h3 className="font-serif font-bold text-ink text-base">
            Vista previa de carga: <span className="text-plum-700">{fileName}</span>
          </h3>
          <p className="text-xs text-ink-muted">
            Hojas leídas: {preview.sheetNames.join(", ")} · Nada se guarda hasta que confirmes abajo.
          </p>
        </div>

        <select
          value={duplicateStrategy}
          disabled={committing}
          onChange={(e) => onStrategyChange(e.target.value as DuplicateStrategy)}
          aria-label="Acción para registros existentes"
          className="px-3 py-2 rounded-xl border border-cream-300 bg-cream-50 text-xs font-semibold text-ink disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
        >
          <option value="SKIP">Omitir existentes (solo crear nuevos)</option>
          <option value="UPDATE">Actualizar existentes con los datos del Excel</option>
        </select>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3.5 rounded-xl bg-cream-50 border border-cream-200">
          <span className="text-ink-muted block">Total filas</span>
          <strong className="text-xl font-serif text-ink">{summary.total}</strong>
        </div>
        <div className="p-3.5 rounded-xl bg-sage-50 border border-sage-200">
          <span className="text-sage-800 block">Nuevos</span>
          <strong className="text-xl font-serif text-sage-700">{summary.createCount}</strong>
        </div>
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
          <span className="text-amber-800 block">Ya existentes</span>
          <strong className="text-xl font-serif text-amber-700">{summary.updateCount}</strong>
        </div>
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200">
          <span className="text-rose-800 block">Con errores</span>
          <strong className="text-xl font-serif text-rose-700">{summary.errorCount}</strong>
        </div>
      </div>

      {hasFormulaIssues && (
        <div role="alert" className="p-4 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-900 space-y-1">
          <p className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              Errores de fórmula detectados ({formulaIssues.length}) — corrige el Excel antes de importar
            </span>
          </p>
          <ul className="list-disc pl-5 space-y-0.5 text-rose-800">
            {formulaIssues.slice(0, 6).map((issue, idx) => (
              <li key={idx}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      {orphanWarnings.length > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
          <p className="font-bold">Advertencias de hojas auxiliares ({orphanWarnings.length}):</p>
          <ul className="list-disc pl-5 space-y-0.5 text-amber-800">
            {orphanWarnings.slice(0, 5).map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {preview.rows.length === 0 ? (
        <div className="p-10 text-center rounded-xl border border-cream-200 bg-cream-50/70 space-y-2">
          <FileSpreadsheet className="w-8 h-8 text-plum-300 mx-auto" />
          <p className="text-sm font-bold text-ink">No se encontraron filas de datos</p>
          <p className="text-xs text-ink-muted">
            El archivo contiene los encabezados pero no tiene registros debajo de la fila 1.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-cream-200">
          {preview.kind === "recetas" ? (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-cream-50 border-b border-cream-200 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  <th className="py-2.5 px-3">Fila</th>
                  <th className="py-2.5 px-3">Receta</th>
                  <th className="py-2.5 px-3">Tipo</th>
                  <th className="py-2.5 px-3 text-right">Rend.</th>
                  <th className="py-2.5 px-3 text-right">Ingred.</th>
                  <th className="py-2.5 px-3 text-right">Costo Lote</th>
                  <th className="py-2.5 px-3 text-right">P. Sugerido</th>
                  <th className="py-2.5 px-3">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200/70">
                {(visibleRows as RecipesParseResult["rows"]).map((row) => {
                  const hasError = row.errors.length > 0;
                  return (
                    <tr key={`${row.rowNumber}-${row.name}`} className={hasError ? "bg-rose-50/50" : "hover:bg-cream-50/60"}>
                      <td className="py-2.5 px-3 text-ink-muted">{row.rowNumber}</td>
                      <td className="py-2.5 px-3 max-w-[240px]">
                        <p className="font-semibold text-ink truncate">{row.name || "(Sin nombre)"}</p>
                        {hasError && <p className="text-[11px] text-rose-700">{row.errors.join(" · ")}</p>}
                        {!hasError && row.warnings.length > 0 && (
                          <p className="text-[11px] text-amber-700">{row.warnings.join(" · ")}</p>
                        )}
                      </td>
                      <td className="py-2.5 px-3">{row.recipeType === "SUBRECIPE" ? "Subreceta" : "Madre"}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {row.yieldQty} {row.yieldUnit}
                      </td>
                      <td className="py-2.5 px-3 text-right">{row.ingredients.length}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">{formatDOP(row.batchCostCents)}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap font-semibold">
                        {formatDOP(row.suggestedPriceCents)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <RowStatusBadge hasError={hasError} action={row.action} duplicateStrategy={duplicateStrategy} isNewLabel="Nueva" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-cream-50 border-b border-cream-200 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  <th className="py-2.5 px-3">Fila</th>
                  <th className="py-2.5 px-3">Postre</th>
                  <th className="py-2.5 px-3">Receta Madre</th>
                  <th className="py-2.5 px-3 text-right">Extras</th>
                  <th className="py-2.5 px-3 text-right">Costo Total</th>
                  <th className="py-2.5 px-3 text-right">P. Final</th>
                  <th className="py-2.5 px-3 text-right">Margen Real</th>
                  <th className="py-2.5 px-3">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200/70">
                {(visibleRows as DessertsParseResult["rows"]).map((row) => {
                  const hasError = row.errors.length > 0;
                  const isLoss = !hasError && row.realProfitCents < 0;
                  return (
                    <tr key={`${row.rowNumber}-${row.name}`} className={hasError ? "bg-rose-50/50" : "hover:bg-cream-50/60"}>
                      <td className="py-2.5 px-3 text-ink-muted">{row.rowNumber}</td>
                      <td className="py-2.5 px-3 max-w-[230px]">
                        <p className="font-semibold text-ink truncate">{row.name || "(Sin nombre)"}</p>
                        {row.sizeDescription && <p className="text-[11px] text-ink-muted">{row.sizeDescription}</p>}
                        {hasError && <p className="text-[11px] text-rose-700">{row.errors.join(" · ")}</p>}
                        {!hasError && row.warnings.length > 0 && (
                          <p className="text-[11px] text-amber-700">{row.warnings.join(" · ")}</p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-ink-light truncate max-w-[170px]">{row.motherRecipeName || "—"}</td>
                      <td className="py-2.5 px-3 text-right">{row.materials.length + row.subrecipes.length}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">{formatDOP(row.totalCostCents)}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap font-semibold">
                        {formatDOP(row.finalPriceCents)}
                      </td>
                      <td className={`py-2.5 px-3 text-right whitespace-nowrap font-semibold ${isLoss ? "text-rose-700" : "text-sage-700"}`}>
                        {row.realMarginPercent.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <RowStatusBadge hasError={hasError} action={row.action} duplicateStrategy={duplicateStrategy} isNewLabel="Nuevo" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {hiddenCount > 0 && (
        <p className="text-[11px] text-ink-muted">
          Mostrando las primeras {MAX_VISIBLE_ROWS} filas ({hiddenCount} adicionales se procesarán al importar).
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-cream-200">
        <button
          type="button"
          disabled={committing}
          onClick={onCancel}
          className="px-4 py-2 rounded-xl border border-cream-300 text-xs font-semibold text-ink hover:bg-cream-100 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={committing || hasFormulaIssues || actionableCount === 0}
          onClick={onConfirm}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-plum-600 hover:bg-plum-700 text-white text-xs font-semibold disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
        >
          {committing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Importando...</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span>
                Confirmar e Importar {actionableCount}{" "}
                {preview.kind === "recetas"
                  ? actionableCount === 1
                    ? "receta"
                    : "recetas"
                  : actionableCount === 1
                  ? "postre"
                  : "postres"}
              </span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
