"use client";

import { Download, FileSpreadsheet } from "lucide-react";
import type { TemplateSpec } from "@/lib/services/excel-templates";

interface FormatGuideCardProps {
  spec: TemplateSpec;
}

export function FormatGuideCard({ spec }: FormatGuideCardProps) {
  return (
    <section className="bg-white rounded-2xl border border-cream-300 shadow-card p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-cream-200 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-sage-100 text-sage-700 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-serif font-bold text-ink text-base">{spec.title}</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Descarga la plantilla lista con ejemplos y hoja de instrucciones, llénala en Excel y súbela arriba.
            </p>
          </div>
        </div>

        <a
          href={`/api/importar/plantilla?tipo=${spec.kind}`}
          download={spec.fileName}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sage-600 hover:bg-sage-700 text-white text-xs font-semibold transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 focus-visible:ring-offset-2"
        >
          <Download className="w-4 h-4" />
          <span>Descargar Formato (.xlsx)</span>
        </a>
      </div>

      <div className="space-y-5">
        {spec.sheets.map((sheet) => (
          <div key={sheet.sheetName} className="space-y-2">
            <div>
              <h4 className="text-sm font-bold text-plum-700">
                Hoja: <span className="font-mono text-xs bg-plum-50 px-2 py-0.5 rounded border border-plum-200">{sheet.sheetName}</span>
              </h4>
              <p className="text-xs text-ink-light mt-1">{sheet.description}</p>
            </div>

            <div className="overflow-x-auto rounded-xl border border-cream-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-cream-50 border-b border-cream-200 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    <th className="py-2.5 px-3">Columna</th>
                    <th className="py-2.5 px-3">Obligatoria</th>
                    <th className="py-2.5 px-3">Tipo</th>
                    <th className="py-2.5 px-3">Ejemplo</th>
                    <th className="py-2.5 px-3">Descripción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-200/70">
                  {sheet.columns.map((col) => (
                    <tr key={col.name} className="hover:bg-cream-50/60">
                      <td className="py-2 px-3 font-mono font-semibold text-ink whitespace-nowrap">
                        {col.name}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {col.required ? (
                          <span className="px-2 py-0.5 rounded-full bg-plum-100 text-plum-800 text-[10px] font-bold">
                            Sí
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-cream-200 text-ink-muted text-[10px] font-semibold">
                            Opcional
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-ink-light whitespace-nowrap">{col.type}</td>
                      <td className="py-2 px-3 text-ink font-medium whitespace-nowrap">
                        {col.example || "—"}
                      </td>
                      <td className="py-2 px-3 text-ink-light">{col.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
