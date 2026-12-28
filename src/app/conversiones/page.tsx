"use client";

import { useState, useEffect } from "react";
import {
  Scale,
  ArrowRightLeft,
  Info,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Edit2,
  Plus,
  RefreshCw,
  X,
  Trash2,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { convertUnit } from "@/lib/conversions";

interface ConversionRef {
  id: string;
  name: string;
  category: string;
  fromUnit: string;
  toUnit: string;
  factor: number;
  ingredient?: string | null;
  notes?: string | null;
  isEditable: boolean;
}

export default function ConversionesPage() {
  const [conversions, setConversions] = useState<ConversionRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Conversor interactivo rápido
  const [testAmount, setTestAmount] = useState<number>(1);
  const [testFromUnit, setTestFromUnit] = useState<string>("lb");
  const [testToUnit, setTestToUnit] = useState<string>("g");
  const [testDensity, setTestDensity] = useState<string>("");

  // Modales
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRef, setEditingRef] = useState<ConversionRef | null>(null);

  // Formulario nuevo/editar
  const [form, setForm] = useState({
    name: "",
    category: "EXACT",
    fromUnit: "taza",
    toUnit: "g",
    factor: 150,
    ingredient: "",
    notes: "",
  });

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/conversiones");
      const json = await res.json();
      if (json.success) {
        setConversions(json.data);
      } else {
        throw new Error(json.error);
      }
    } catch (err: any) {
      setError(err.message || "Error al cargar conversiones");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const testResult = convertUnit(
    testAmount,
    testFromUnit,
    testToUnit,
    testDensity ? parseFloat(testDensity) : undefined
  );

  const handleOpenModal = (ref?: ConversionRef) => {
    if (ref) {
      setEditingRef(ref);
      setForm({
        name: ref.name,
        category: ref.category,
        fromUnit: ref.fromUnit,
        toUnit: ref.toUnit,
        factor: ref.factor,
        ingredient: ref.ingredient || "",
        notes: ref.notes || "",
      });
    } else {
      setEditingRef(null);
      setForm({
        name: "",
        category: "DENSITY",
        fromUnit: "ml",
        toUnit: "g",
        factor: 1.0,
        ingredient: "",
        notes: "",
      });
    }
    setIsModalOpen(true);
  };

  const handleSaveConversion = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        name: form.name,
        category: form.category,
        fromUnit: form.fromUnit,
        toUnit: form.toUnit,
        factor: Number(form.factor),
        ingredient: form.ingredient || undefined,
        notes: form.notes || undefined,
      };

      let res;
      if (editingRef) {
        res = await fetch("/api/conversiones", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: editingRef.id, ...payload }),
        });
      } else {
        res = await fetch("/api/conversiones", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }

      const json = await res.json();
      if (!json.success) throw new Error(json.error);

      setIsModalOpen(false);
      loadData();
    } catch (err: any) {
      alert("Error al guardar conversión: " + err.message);
    }
  };

  return (
    <div className="min-h-screen bg-cream-100 pb-16">
      <Header
        title="Unidades & Conversor de Densidades"
        subtitle="Masa exacta, volumen con densidad obligatoria y equivalencias artesanales dominicanas"
      />

      <div className="p-8 max-w-7xl mx-auto space-y-6">
        {/* Banner de Regla de Negocio */}
        <div className="p-5 rounded-2xl bg-white border border-plum-200 shadow-card flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-plum-100 text-plum-600 flex items-center justify-center shrink-0">
            <Info className="w-5 h-5" />
          </div>
          <div className="text-xs text-ink-light space-y-1.5 leading-relaxed">
            <h4 className="font-bold text-ink text-sm">
              Reglas Métricas y Conversiones Deterministas (RF-021 / RF-022)
            </h4>
            <p>
              • <strong>Masa Exacta:</strong> 1 lb dominicana/internacional = <strong>453.59237 g</strong>. 1 oz de masa = <strong>28.3495 g</strong>.
            </p>
            <p>
              • <strong>Prohibición Estricta:</strong> Nunca se convierte volumen (ml, tazas, oz fl) a masa (g, lb) sin la densidad específica del ingrediente. Por ejemplo, 1 taza de azúcar ≈ 200g, pero 1 taza de harina ≈ 120-150g.
            </p>
            <p>
              • Si falta una equivalencia, el sistema indicará <strong>&quot;Pendiente de completar&quot;</strong> en lugar de inventar números.
            </p>
          </div>
        </div>

        {/* PROBADOR INTERACTIVO DE CONVERSIÓN */}
        <div className="bg-white rounded-3xl border border-cream-300 shadow-card p-6 space-y-5">
          <h3 className="font-bold text-ink text-sm flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-plum-600" />
            Probador Interactivo de Conversión
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
            <div>
              <label className="font-bold text-ink block mb-1">Cantidad a Convertir:</label>
              <input
                type="number"
                step="any"
                min="0.01"
                value={testAmount}
                onChange={(e) => setTestAmount(parseFloat(e.target.value) || 0)}
                className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="font-bold text-ink block mb-1">Unidad Origen:</label>
              <select
                value={testFromUnit}
                onChange={(e) => setTestFromUnit(e.target.value)}
                className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
              >
                <option value="g">Gramos (g)</option>
                <option value="kg">Kilogramos (kg)</option>
                <option value="lb">Libras (lb)</option>
                <option value="oz">Onzas de masa (oz)</option>
                <option value="ml">Mililitros (ml)</option>
                <option value="l">Litros (l)</option>
                <option value="oz_fl">Onzas fluidas (oz fl)</option>
                <option value="taza">Taza</option>
                <option value="cda">Cucharada (cda)</option>
                <option value="cdta">Cucharadita (cdta)</option>
              </select>
            </div>

            <div>
              <label className="font-bold text-ink block mb-1">Unidad Destino:</label>
              <select
                value={testToUnit}
                onChange={(e) => setTestToUnit(e.target.value)}
                className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
              >
                <option value="g">Gramos (g)</option>
                <option value="kg">Kilogramos (kg)</option>
                <option value="lb">Libras (lb)</option>
                <option value="oz">Onzas de masa (oz)</option>
                <option value="ml">Mililitros (ml)</option>
                <option value="l">Litros (l)</option>
              </select>
            </div>

            <div>
              <label className="font-bold text-ink block mb-1">
                Densidad (g/ml) <span className="text-[10px] text-ink-light">(si cruza masa/volumen)</span>:
              </label>
              <input
                type="number"
                step="any"
                placeholder="Ej. 1.07 (leche)"
                value={testDensity}
                onChange={(e) => setTestDensity(e.target.value)}
                className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="p-4 bg-cream-100 rounded-2xl border border-cream-200 flex items-center justify-between">
            <span className="text-xs font-bold text-ink">Resultado Calculado:</span>
            {testResult.ok ? (
              <span className="text-base font-extrabold text-emerald-700">
                {testAmount} {testFromUnit} = {testResult.value.toFixed(4)} {testToUnit}
              </span>
            ) : (
              <span className="text-xs font-semibold text-rose-600 flex items-center gap-1">
                <AlertTriangle className="w-4 h-4" />
                {testResult.error}
              </span>
            )}
          </div>
        </div>

        {/* TABLA DE EQUIVALENCIAS Y DENSIDADES */}
        <div className="bg-white rounded-3xl border border-cream-300 shadow-card p-6 space-y-6">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-ink flex items-center gap-2">
                <Scale className="w-5 h-5 text-plum-600" />
                Catálogo de Equivalencias y Densidades Persistentes
              </h3>
              <p className="text-xs text-ink-light">
                Tabla de factores almacenados en base de datos para ingredientes y medidas de repostería.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={loadData}
                className="p-2 text-ink-light hover:text-plum-600 hover:bg-cream-100 rounded-xl transition-all"
                title="Recargar"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
              <button
                onClick={() => handleOpenModal()}
                className="flex items-center gap-2 bg-plum-600 hover:bg-plum-700 text-white text-xs font-semibold px-4 py-2 rounded-xl shadow-md transition-all active:scale-95"
              >
                <Plus className="w-4 h-4" />
                Nueva Equivalencia
              </button>
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 bg-cream-200 rounded-xl animate-pulse"></div>
              ))}
            </div>
          ) : error ? (
            <div className="p-6 bg-rose-50 border border-rose-200 rounded-2xl text-center text-xs text-rose-700 space-y-2">
              <p>Error: {error}</p>
              <button
                onClick={loadData}
                className="px-3 py-1.5 bg-rose-600 text-white rounded-lg font-semibold"
              >
                Reintentar
              </button>
            </div>
          ) : conversions.length === 0 ? (
            <div className="p-8 text-center text-xs text-ink-light">
              No hay equivalencias registradas.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-cream-200 text-ink-light font-bold">
                    <th className="py-3 px-4">Nombre / Concepto</th>
                    <th className="py-3 px-4">Categoría</th>
                    <th className="py-3 px-4">De</th>
                    <th className="py-3 px-4">A</th>
                    <th className="py-3 px-4">Factor</th>
                    <th className="py-3 px-4">Ingrediente Asociado</th>
                    <th className="py-3 px-4 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {conversions.map((ref) => (
                    <tr key={ref.id} className="hover:bg-cream-50 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-ink">{ref.name}</td>
                      <td className="py-3.5 px-4">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-cream-200 text-plum-700">
                          {ref.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-ink-light">1 {ref.fromUnit}</td>
                      <td className="py-3.5 px-4 text-ink-light">{ref.toUnit}</td>
                      <td className="py-3.5 px-4 font-bold text-plum-600">{ref.factor}</td>
                      <td className="py-3.5 px-4 text-ink-light">
                        {ref.ingredient || "Universal"}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {ref.isEditable && (
                          <button
                            onClick={() => handleOpenModal(ref)}
                            className="p-1 text-ink-light hover:text-plum-600 rounded-lg"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* MODAL NUEVA EQUIVALENCIA */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-ink/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-cream-300 space-y-5">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <h3 className="text-base font-bold text-ink">
                {editingRef ? "Editar Equivalencia" : "Nueva Equivalencia de Unidad"}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-ink-light hover:text-ink p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveConversion} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-ink">Nombre de Referencia *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Taza de Harina Especial, Leche Condensada..."
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-bold text-ink">Unidad Origen *</label>
                  <input
                    type="text"
                    required
                    placeholder="taza, cda, ml, envase..."
                    value={form.fromUnit}
                    onChange={(e) => setForm({ ...form, fromUnit: e.target.value })}
                    className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-ink">Unidad Destino *</label>
                  <input
                    type="text"
                    required
                    placeholder="g, ml, oz..."
                    value={form.toUnit}
                    onChange={(e) => setForm({ ...form, toUnit: e.target.value })}
                    className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-bold text-ink">Factor Numérico *</label>
                  <input
                    type="number"
                    step="any"
                    min="0.0001"
                    required
                    value={form.factor}
                    onChange={(e) => setForm({ ...form, factor: parseFloat(e.target.value) || 1 })}
                    className="w-full px-3 py-2 bg-cream-100 border border-cream-300 font-bold text-plum-600 rounded-xl focus:border-plum-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-ink">Categoría</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                  >
                    <option value="DENSITY">Densidad de Ingrediente</option>
                    <option value="EXACT">Conversión de Masa/Volumen</option>
                    <option value="APPROX">Aproximación Gastronómica</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-ink">Ingrediente Específico (Opcional)</label>
                <input
                  type="text"
                  placeholder="Ej. Harina de Trigo Blanquita"
                  value={form.ingredient}
                  onChange={(e) => setForm({ ...form, ingredient: e.target.value })}
                  className="w-full px-3 py-2 bg-cream-100 border border-cream-300 rounded-xl focus:border-plum-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-cream-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-cream-300 rounded-xl text-ink font-semibold hover:bg-cream-200 transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-plum-600 hover:bg-plum-700 text-white font-semibold rounded-xl shadow-md transition-all"
                >
                  Guardar Equivalencia
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
