"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChefHat,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Package,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import {
  DESSERTS_TEMPLATE_SPEC,
  ImportKind,
  RECIPES_TEMPLATE_SPEC,
} from "@/lib/services/excel-templates";
import type {
  DessertsParseResult,
  DuplicateStrategy,
  RecipesParseResult,
} from "@/lib/services/excel-import";
import { FormatGuideCard } from "@/components/importar/FormatGuideCard";
import { ImportPreviewPanel } from "@/components/importar/ImportPreviewPanel";

interface ImportCommitResult {
  sessionId: string;
  created: number;
  updated: number;
  skipped: number;
  errorsCount: number;
}

export default function ImportarPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeKind, setActiveKind] = useState<ImportKind>("recetas");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateStrategy, setDuplicateStrategy] = useState<DuplicateStrategy>("SKIP");
  const [preview, setPreview] = useState<RecipesParseResult | DessertsParseResult | null>(null);
  const [commitResult, setCommitResult] = useState<ImportCommitResult | null>(null);

  const activeSpec = activeKind === "recetas" ? RECIPES_TEMPLATE_SPEC : DESSERTS_TEMPLATE_SPEC;

  function resetCurrentFlow(nextKind?: ImportKind) {
    if (nextKind) setActiveKind(nextKind);
    setSelectedFile(null);
    setPreview(null);
    setCommitResult(null);
    setError(null);
    setDuplicateStrategy("SKIP");
  }

  async function handleFileSelect(file: File) {
    setError(null);
    setCommitResult(null);
    setPreview(null);

    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".xlsx") && !lower.endsWith(".xls")) {
      setError("Selecciona un archivo de Excel con extensión .xlsx o .xls.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("El archivo supera el tamaño máximo permitido (5 MB).");
      return;
    }

    setSelectedFile(file);
    setAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("tipo", activeKind);
      formData.append("mode", "preview");

      const res = await fetch("/api/importar/excel", { method: "POST", body: formData });
      const json = (await res.json()) as {
        success: boolean;
        error?: string;
        data?: RecipesParseResult | DessertsParseResult;
      };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "No se pudo leer el archivo Excel");
      }
      setPreview(json.data);
    } catch (err: unknown) {
      setSelectedFile(null);
      setError(err instanceof Error ? err.message : "Error analizando el archivo");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleConfirmCommit() {
    if (!selectedFile || !preview) return;
    setError(null);
    setCommitting(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("tipo", activeKind);
      formData.append("mode", "commit");
      formData.append("duplicateStrategy", duplicateStrategy);

      const res = await fetch("/api/importar/excel", { method: "POST", body: formData });
      const json = (await res.json()) as {
        success: boolean;
        error?: string;
        data?: ImportCommitResult;
      };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "No se pudo completar la importación");
      }
      setCommitResult(json.data);
      setPreview(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error guardando los datos importados");
    } finally {
      setCommitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-cream-100 pb-16">
      <Header
        title="Carga de Excel: Recetas y Postres"
        subtitle="Descarga la plantilla oficial, llena tus datos, revisa la vista previa e importa con seguridad"
      />

      <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-6">
        {/* Aviso y respaldo */}
        <div className="p-5 rounded-2xl bg-white border border-cream-300 shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-plum-100 text-plum-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="text-xs text-ink-light space-y-0.5 leading-relaxed max-w-2xl">
              <h2 className="font-bold text-ink text-sm">Importación segura con vista previa</h2>
              <p>
                Primero carga las <strong>Recetas (madre o subrecetas)</strong> y luego los{" "}
                <strong>Postres (presentaciones derivadas)</strong>. Ningún registro existente se sobrescribe sin que
                elijas explícitamente <em>Actualizar existentes</em>.
              </p>
            </div>
          </div>

          <a
            href="/api/importar/respaldo"
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-cream-100 hover:bg-cream-200 text-ink text-xs font-semibold border border-cream-300 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500"
          >
            <Download className="w-4 h-4 text-plum-600" />
            <span>Exportar Respaldo JSON</span>
          </a>
        </div>

        {/* Selector de tipo de carga */}
        <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-cream-300 shadow-card w-fit">
          <button
            type="button"
            aria-pressed={activeKind === "recetas"}
            disabled={analyzing || committing}
            onClick={() => resetCurrentFlow("recetas")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 ${
              activeKind === "recetas"
                ? "bg-plum-600 text-white"
                : "text-ink-light hover:bg-cream-100 hover:text-ink"
            }`}
          >
            <ChefHat className="w-4 h-4" />
            <span>1. Cargar Recetas</span>
          </button>

          <button
            type="button"
            aria-pressed={activeKind === "postres"}
            disabled={analyzing || committing}
            onClick={() => resetCurrentFlow("postres")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 ${
              activeKind === "postres"
                ? "bg-plum-600 text-white"
                : "text-ink-light hover:bg-cream-100 hover:text-ink"
            }`}
          >
            <Package className="w-4 h-4" />
            <span>2. Cargar Postres / Variedades</span>
          </button>
        </div>

        {error && (
          <div role="alert" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {commitResult && (
          <div className="p-5 rounded-2xl bg-sage-50 border border-sage-300 text-sage-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 text-xs">
              <p className="font-bold text-sm flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-sage-700" />
                <span>Importación completada</span>
              </p>
              <p className="tabular-nums">
                Creados: <strong>{commitResult.created}</strong> · Actualizados:{" "}
                <strong>{commitResult.updated}</strong> · Omitidos:{" "}
                <strong>{commitResult.skipped}</strong> · Con error no importados:{" "}
                <strong>{commitResult.errorsCount}</strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Link
                href={activeKind === "recetas" ? "/recetas" : "/costos-precios"}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sage-600 hover:bg-sage-700 text-white font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
              >
                <span>{activeKind === "recetas" ? "Ver Recetas" : "Ver Postres y Precios"}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => resetCurrentFlow()}
                className="px-4 py-2 rounded-xl bg-white border border-sage-300 text-sage-900 font-semibold hover:bg-sage-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
              >
                Cargar otro archivo
              </button>
            </div>
          </div>
        )}

        {/* Zona de carga Excel */}
        {!preview && (
          <section className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void handleFileSelect(file);
              }}
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!analyzing) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file && !analyzing) void handleFileSelect(file);
              }}
              onClick={() => !analyzing && fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              aria-disabled={analyzing}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !analyzing) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`border-2 border-dashed rounded-2xl p-10 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 ${
                analyzing ? "cursor-wait border-plum-300 bg-plum-50/40" : "cursor-pointer"
              } ${
                dragging
                  ? "border-plum-500 bg-plum-50"
                  : !analyzing
                  ? "border-cream-300 bg-cream-50/70 hover:border-plum-400 hover:bg-cream-100/80"
                  : ""
              }`}
            >
              {analyzing ? (
                <div className="space-y-2.5">
                  <Loader2 className="w-9 h-9 text-plum-600 mx-auto animate-spin" />
                  <p className="text-sm font-bold text-ink">Validando archivo Excel...</p>
                  <p className="text-xs text-ink-muted">
                    Revisando hojas, columnas, fórmulas y enlaces con tu catálogo actual.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="w-12 h-12 rounded-2xl bg-plum-100 text-plum-600 flex items-center justify-center mx-auto">
                    {selectedFile ? <FileSpreadsheet className="w-6 h-6" /> : <Upload className="w-6 h-6" />}
                  </div>
                  <p className="text-sm font-bold text-ink">
                    Sube tu archivo Excel de{" "}
                    <span className="text-plum-700">
                      {activeKind === "recetas" ? "Recetas" : "Postres / Variedades"}
                    </span>
                  </p>
                  <p className="text-xs text-ink-muted">
                    Haz clic o arrastra un archivo <strong>.xlsx</strong> o <strong>.xls</strong> (máximo 5 MB)
                  </p>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Vista previa cuando hay archivo validado */}
        {preview && selectedFile && (
          <ImportPreviewPanel
            preview={preview}
            fileName={selectedFile.name}
            duplicateStrategy={duplicateStrategy}
            committing={committing}
            onStrategyChange={setDuplicateStrategy}
            onCancel={() => resetCurrentFlow()}
            onConfirm={() => void handleConfirmCommit()}
          />
        )}

        {/* Guía exacta de formato + botón de descarga de plantilla */}
        <FormatGuideCard spec={activeSpec} />
      </div>
    </div>
  );
}
