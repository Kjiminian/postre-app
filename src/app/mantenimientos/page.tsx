import Link from "next/link";
import {
  UtensilsCrossed,
  ChefHat,
  BadgeDollarSign,
  Receipt,
  Scale,
  Users,
  Building2,
  ArrowRight,
  Database,
  FileText,
  BarChart3,
} from "lucide-react";
import { Header } from "@/components/layout/Header";

const modules = [
  {
    title: "Ingredientes & Insumos",
    description: "Gestión de materias primas, empaques, decoraciones y costos por unidad base.",
    href: "/ingredientes",
    icon: UtensilsCrossed,
    color: "bg-plum-100 text-plum-700",
  },
  {
    title: "Suplidores",
    description: "Directorio de proveedores, teléfonos, especialidades e insumos asociados.",
    href: "/suplidores",
    icon: Building2,
    color: "bg-amber-100 text-amber-700",
  },
  {
    title: "Recetas Madre & Subrecetas",
    description: "Definición de fórmulas base, rendimiento de lote, % de mano de obra y costos indirectos.",
    href: "/recetas",
    icon: ChefHat,
    color: "bg-sage-100 text-sage-700",
  },
  {
    title: "Presentaciones Comerciales & Precios",
    description: "Fijación de precios sugeridos P = C / (1 - M), margen sobre venta y precios finales editables.",
    href: "/costos-precios",
    icon: BadgeDollarSign,
    color: "bg-emerald-100 text-emerald-700",
  },
  {
    title: "Ventas & Cobranzas",
    description: "Registro de pedidos por presentación, cobros parciales y congelación histórica de costos.",
    href: "/ventas",
    icon: Users,
    color: "bg-blue-100 text-blue-700",
  },
  {
    title: "Cotizaciones",
    description: "Generación e impresión de cotizaciones personalizadas con logo, cliente, productos y totales.",
    href: "/cotizaciones",
    icon: FileText,
    color: "bg-plum-100 text-plum-700",
  },
  {
    title: "Conversor de Unidades & Densidades",
    description: "Catálogo de equivalencias exactas NIST y densidades obligatorias de ingredientes.",
    href: "/conversiones",
    icon: Scale,
    color: "bg-amber-100 text-amber-700",
  },
  {
    title: "Gastos y Compras",
    description: "Registro de compras de ingredientes, utensilios, empaques y gastos operativos del negocio.",
    href: "/gastos",
    icon: Receipt,
    color: "bg-rose-100 text-rose-700",
  },
  {
    title: "Contabilidad & Ganancias",
    description: "Comparativa de ingresos vs. gastos, flujo real de caja y veredicto de factibilidad.",
    href: "/contabilidad",
    icon: BarChart3,
    color: "bg-sage-100 text-sage-700",
  },
];

export default function MantenimientosPage() {
  return (
    <div className="min-h-screen bg-cream-100 pb-16">
      <Header
        title="Centro de Mantenimientos K_Sweet"
        subtitle="Acceso directo a todos los catálogos y registros del sistema"
      />

      <div className="p-8 max-w-7xl mx-auto space-y-6">
        <div className="p-5 rounded-2xl bg-white border border-cream-300 shadow-card flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-plum-100 text-plum-600 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <p className="text-xs text-ink-light leading-relaxed">
            Todos los módulos permiten registrar, consultar, editar y desactivar registros con persistencia directa en el sistema. Los históricos de ventas y recetas vinculadas permanecen protegidos contra eliminaciones accidentales.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {modules.map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.title}
                href={m.href}
                className="bg-white rounded-3xl border border-cream-300 shadow-card p-6 flex flex-col justify-between space-y-4 hover:border-plum-400 hover:shadow-lg transition-all group"
              >
                <div className="space-y-3">
                  <div className={`w-12 h-12 rounded-2xl ${m.color} flex items-center justify-center font-bold`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="font-bold text-ink text-base group-hover:text-plum-600 transition-colors">
                    {m.title}
                  </h3>
                  <p className="text-xs text-ink-light leading-relaxed">
                    {m.description}
                  </p>
                </div>

                <div className="flex items-center text-xs font-semibold text-plum-600 pt-2 border-t border-cream-200 group-hover:translate-x-1 transition-transform">
                  <span>Abrir mantenimiento</span>
                  <ArrowRight className="w-4 h-4 ml-1" />
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
