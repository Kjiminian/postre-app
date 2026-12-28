import fs from "node:fs";
import path from "node:path";

export interface ParsedSaleItem {
  rawProduct: string;
  presentationHint: string;
  quantity: number;
  unitPriceDOP: number;
  totalDOP: number;
}

export interface ParsedSaleRecord {
  dateISO: string;
  productionBatch: string;
  customerName: string;
  saleType: "SALE" | "GIFT" | "INTERNAL";
  items: ParsedSaleItem[];
  shippingDOP: number;
  discountDOP: number;
  totalDOP: number;
  collectedDOP: number;
  balanceDOP: number;
  paymentMethod: "EFECTIVO" | "TRANSFERENCIA" | "PENDIENTE";
  reviewFlag: boolean;
  notes?: string;
}

interface InternalParsedSaleRecord extends ParsedSaleRecord {
  paidFull?: boolean;
}

// Normaliza CSV simple sin comillas anidadas complejas (soporta campos entre comillas como "cajita mixta (...)")
function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function toNum(v: string | undefined): number | null {
  if (!v) return null;
  const cleaned = v.replace(/,/g, "").trim();
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

const CUSTOMER_ALIASES: Record<string, string> = {
  josue: "Josué",
  "josué": "Josué",
  elaine: "Elaine",
  carolin: "Carolin",
  "carolin beato": "Carolin Beato",
  "carolin cxp": "Carolin CXP",
  lady: "Lady",
  luis: "Luis",
  eduardo: "Eduardo",
  joan: "Joan",
  richard: "Richard",
  belkis: "Belkis",
  yenny: "Yenny",
  glennys: "Glennys",
  glenny: "Glennys",
  glennis: "Glennys",
  melanie: "Melanie",
  heidy: "Heidy",
  milianny: "Milianny",
  miliany: "Milianny",
  marianny: "Marianny",
  "marianny recep": "Marianny Recepcionista",
  "marianny recepción": "Marianny Recepcionista",
  "marianny recepcionista": "Marianny Recepcionista",
  "marianny recepcionista nueva": "Marianny Recepcionista Nueva",
  "katherine cajera": "Katherine Cajera",
  "katherine yo": "Katherine (Consumo Interno)",
  yo: "Katherine (Consumo Interno)",
  casa: "Casa (Consumo Interno)",
  andy: "Andy",
  "andy compras": "Andy",
  "andy centro de servicio": "Andy Centro de Servicio",
  eugenio: "Eugenio",
  yamil: "Yamil",
  junior: "Junior",
  "jose antonio": "José Antonio Mensajero",
  "jose antionio mensajero": "José Antonio Mensajero",
  "jose antonio mensajero": "José Antonio Mensajero",
  "jose mensajero ochoa": "José Mensajero Ochoa",
  lizmery: "Lizmery",
  lizmeiry: "Lizmery",
  ediberto: "Edilberto",
  eddiberto: "Edilberto",
  edilberto: "Edilberto",
  ronaldo: "Ronaldo",
  "yaque cafeteria": "Yaque Cafetería",
  "yaque": "Yaque Cafetería",
  "mujer de la cafeteria": "Mujer Cafetería",
  "mujer cafeteria": "Mujer Cafetería",
  "mujer cafeterial": "Mujer Cafetería",
  "señora de la cafeteria": "Señora Cafetería",
  "señora cafeteria": "Señora Cafetería",
  "marileidy": "Marileidy",
  "mariledy gilberto": "Marileidy Gilberto",
  "sthephania": "Stephania",
  "stephanie": "Stephanie",
  "kenia": "Kenia",
  "kenia sanchez": "Kenia Sánchez",
  "kenia hogar": "Kenia Hogar",
  "ejoan": "Joan",
  "pago": "Cliente Contado",
};

function normalizeCustomerName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  const key = cleaned.toLowerCase();
  if (CUSTOMER_ALIASES[key]) return CUSTOMER_ALIASES[key];
  return cleaned
    .split(" ")
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

function detectSaleType(customerName: string): "SALE" | "GIFT" | "INTERNAL" {
  const low = customerName.toLowerCase();
  if (
    low.includes("regalo") ||
    low.includes("regale") ||
    low.includes("bandeja de frank cumple")
  ) {
    return "GIFT";
  }
  if (low === "yo" || low === "katherine yo" || low === "casa" || low.includes("consumo interno")) {
    return "INTERNAL";
  }
  return "SALE";
}

// Mapea el nombre de producto del Excel de ventas a la Presentación Comercial exacta del catálogo
export function mapProductToPresentationHint(rawProd: string, unitPriceDOP: number): string {
  const p = rawProd.toLowerCase().trim();

  // Charcutería / Desayunos / Mixta
  if (p.includes("charcuteria") && p.includes("cheesecake")) return "Charcutería + Cheesecake";
  if (p.includes("charcuteria")) return unitPriceDOP >= 3200 ? "Charcutería Premium" : "Bandeja Pequeña Redonda";
  if (p.includes("bandeja pequeña redonda")) return "Bandeja Pequeña Redonda";
  if (p.includes("cajita mixta")) return "Cajita Mixta (Cheesecake, Galletas, Alfajor)";
  if (p.includes("desayuno") && p.includes("coraz")) return "Bandeja de Desayuno Corazón";
  if (p.includes("desayuno")) return "Bandeja de Desayuno con Wraps";

  // Beso de Ángel / Bizcocho con Caramelo / Rice Crispy / Cakepop / Tiramisú
  if (p.includes("beso de angel") || p.includes("beso de ángel")) return "Beso de Ángel Completo";
  if (p.includes("bizcocho con caramelo")) return "Shot Bizcocho con Caramelo 1 Oz";
  if (p.includes("rice crispy") || p.includes("toppers de los rice")) return "Rice Crispy (Por Unidad)";
  if (p.includes("cakepop")) return unitPriceDOP >= 400 ? "Cakepops Caja Regalo" : "Cakepop Individual";
  if (p.includes("tiramisu") || p.includes("tiramisú")) {
    return unitPriceDOP <= 100 ? "Tiramisú Shot (Por Unidad)" : "Tiramisú Empacado Redondo";
  }

  // Tres leches
  if (p.includes("tres leche") && p.includes("brownie")) return "Tres Leches de Brownie (Vaso)";
  if (p.includes("tres leche") && (p.includes("1oz") || unitPriceDOP <= 80)) return "Tres Leches Shot 1 Oz (Por Unidad)";
  if (p.includes("tres leche")) return "Tres Leches Vaso 9 Oz";

  // Mousse de Chinola
  if (p.includes("mousse") && (p.includes("1oz") || (unitPriceDOP > 0 && unitPriceDOP <= 60))) {
    return "Shot Mousse de Chinola 1 Oz (Por Unidad)";
  }
  if (p.includes("mousse") && (p.includes("2") || (unitPriceDOP > 60 && unitPriceDOP < 100))) {
    return "Shot Mousse de Chinola 2 Oz (Por Unidad)";
  }
  if (p.includes("mousse")) return "Mousse de Chinola Vaso 4 Oz (Individual)";

  // Carlota de Limón
  if (p.includes("minicarlota") || (p.includes("carlota") && (p.includes("1oz") || unitPriceDOP <= 80))) {
    return "Mini Carlota / Shot 1 Oz (Por Unidad)";
  }
  if (p.includes("carlota")) return "Carlota de Limón Vaso 4 Oz";

  // Dulce Frío
  if (p.includes("dulce") && (p.includes("peque") || unitPriceDOP <= 120)) return "Dulce Frío Pequeño";
  if (p.includes("dulce") && (p.includes("grande") || unitPriceDOP >= 500)) return "Dulce Frío Grande";
  if (p.includes("dulce") && (p.includes("mediano") || unitPriceDOP === 360)) return "Dulce Frío Mediano";
  if (p.includes("dulce")) return "Dulce Frío Individual (Público)";

  // Coco Horneado / Flan de Coco
  if (p.includes("coco") && p.includes("coraz")) return "Coco Horneado Corazón";
  if (p.includes("coco") && (p.includes("mini") || unitPriceDOP <= 65)) return "Mini Coco Horneado (Por Unidad)";
  if (p.includes("coco") && (p.includes("mediano") || unitPriceDOP >= 800)) return "Coco Horneado Mediano";
  if (p.includes("flan de coco")) return "Quesillo de Coco Triangular (Porción)";
  if (p.includes("quesillo de coco") || p.includes("cocohorneado") || p.includes("coco horneado") || p === "coco") {
    if (unitPriceDOP >= 500 && unitPriceDOP < 700) return "Quesillo / Flan de Coco Mediano";
    if (unitPriceDOP >= 700) return "Coco Horneado Corazón";
    return "Cocohorneado Vasito 4 Oz";
  }

  // Chocoflan
  if (p.includes("chocoflan") || p.includes("chochoflan")) {
    if (unitPriceDOP >= 1500) return "Chocoflan Grande Completo";
    if (unitPriceDOP >= 600) return "Chocoflan Mediano";
    if (unitPriceDOP >= 280) return "Chocoflan Personal / Pequeño";
    return "Chocoflan Porción Triangular (1/8)";
  }

  // Cheesecake
  if (p.includes("cheesecake") || p.includes("chessecake")) {
    if (p.includes("mango")) return "Cheesecake de Mango Porción (1/8)";
    if (p.includes("coraz")) return "Cheesecake Corazón Decorado (Set 3 Cajas)";
    if (p.includes("persona")) return "Cheesecake Personal (Chinola/Cherry)";
    if (p.includes("mediano")) return "Cheesecake Cherry Mediano (0.5)";
    if (unitPriceDOP >= 2400) return "Cheesecake Cherry Grande";
    if (unitPriceDOP >= 1200) return "Cheesecake Mediano Especial";
    if (unitPriceDOP >= 500) return "Cheesecake Personal (Chinola/Cherry)";
    return "Cheesecake Cherry Porción (1/12)";
  }

  // Brownies
  if (p.includes("brownie")) {
    if (p.includes("mini")) return "Mini Brownie (Por Unidad)";
    if (p.includes("letra")) return "Brownie Letra Personalizado";
    if (p.includes("redondo")) return "Brownie Redondo Mediano";
    if (p.includes("coraz")) return unitPriceDOP >= 400 ? "Brownie de Corazón" : "Brownie Cajita San Valentín (1 ud)";
    if (p.includes("box")) return "Caja de 4 Brownies con Topping";
    if (p.includes("cajita") || unitPriceDOP === 130 || unitPriceDOP === 169.73) return "Brownie Cajita San Valentín (1 ud)";
    if (p.includes("mediano") || unitPriceDOP >= 700) return "Brownie Redondo Mediano";
    if (p.includes("con topping")) return "Brownie Individual Con Topping";
    return "Brownie Individual Sin Topping";
  }

  // Quesillos
  if (p.includes("quesillo") || p.includes("queisllo")) {
    if (p.includes("mini")) return "Mini Quesillo (Por Unidad)";
    if (p.includes("coraz")) return "Quesillo Corazón Individual";
    if (p.includes("grande") || unitPriceDOP >= 900) return "Quesillo Grande Completo";
    if (p.includes("mediano") || unitPriceDOP >= 550) return "Quesillo Mediano Redondo";
    if (p.includes("personal") || unitPriceDOP === 300) return "Quesillo Personal";
    return "Quesillo Empacado Triangular (Porción)";
  }

  // Alfajores
  if (p.includes("alfajor")) {
    if (unitPriceDOP >= 450) return "Alfajores Caja Regalo";
    if (unitPriceDOP >= 200) return "Alfajores Personal / Medianitos";
    if (unitPriceDOP >= 120) return "Alfajores Mini (Cajita)";
    return "Alfajor Individual";
  }

  // Galletas
  if (p.includes("galleta")) {
    if (p.includes("love")) return "Galletas Love Box";
    if (p.includes("rellena") || p.includes("guayaba")) return "Galletas Rellenas Mermelada de Guayaba";
    return "Galleta Decorada (Por Unidad)";
  }

  // Fresas
  if (p.includes("fresa")) return "Caja de 6 Fresas Bañadas en Chocolate";

  // Flores / otros
  if (p.includes("flor")) return "Caja de 6 Fresas Bañadas en Chocolate";

  return rawProd;
}

const PRODUCT_KEYWORDS = [
  "carlota",
  "minicarlota",
  "quesillo",
  "queisllo",
  "dulce",
  "coco",
  "flan de coco",
  "cheesecake",
  "chessecake",
  "brownie",
  "minibrownie",
  "chocoflan",
  "chochoflan",
  "tres leche",
  "tre leche",
  "mousse",
  "tiramisu",
  "alfajor",
  "galleta",
  "cakepop",
  "rice crispy",
  "charcuteria",
  "desayuno",
  "bandeja pequeña",
  "cajita mixta",
  "beso de angel",
  "mediano",
  "porciones",
  "prociones",
  "shots de",
  "caja de brownies",
  "caja de fresa",
  "miniquesillo",
  "minicocohorneado",
];

function looksLikeProductName(col0: string): boolean {
  const low = col0.toLowerCase().trim();
  if (!low) return false;
  if (low === "yenny" || low === "compras" || low === "yoskaira" || low === "malvin" || low === "bandeja") {
    return false;
  }
  return PRODUCT_KEYWORDS.some((kw) => low.includes(kw));
}

function parsePaymentFields(
  cols: string[],
  totalDOP: number
): {
  collectedDOP: number;
  shippingDOP: number;
  reviewFlag: boolean;
  notes: string[];
} {
  const tail = cols.slice(4).filter((c) => c.length > 0);
  const joined = tail.join(" | ");
  const low = joined.toLowerCase();

  const notes: string[] = [];
  let shippingDOP = 0;
  let collectedDOP = 0;
  let reviewFlag = false;

  const envMatch = low.match(/(\d+(?:\.\d+)?)\s*envio|envio\s*(\d+(?:\.\d+)?)/);
  if (envMatch) {
    shippingDOP = parseFloat(envMatch[1] || envMatch[2] || "0");
    notes.push(`Envío: RD$ ${shippingDOP}`);
  } else if (cols[5] && /^\d+(\.\d+)?$/.test(cols[5]) && cols[6]?.toLowerCase() === "envio") {
    shippingDOP = parseFloat(cols[5]);
    notes.push(`Envío: RD$ ${shippingDOP}`);
  } else if (cols[4] && /^\d+(\.\d+)?$/.test(cols[4]) && cols[5]?.toLowerCase() === "envio") {
    shippingDOP = parseFloat(cols[4]);
    notes.push(`Envío: RD$ ${shippingDOP}`);
  } else if (cols[4] && /^\d+(\.\d+)?$/.test(cols[4]) && cols[5] === "" && totalDOP === 1150) {
    // Jorge en ruta (23/05/2025): Quesillo Grande Feliz Cumpleaños 1150, col4 = 250 bajo cabecera 'envio'
    shippingDOP = parseFloat(cols[4]);
    notes.push(`Envío: RD$ ${shippingDOP}`);
  }

  // Buscar "Ella dijo que pago" o asteriscos / deuda
  if (low.includes("ella dijo que pago") || low.includes("debo") || low.includes("fondo")) {
    reviewFlag = true;
    notes.push(`Nota Excel: ${joined}`);
  }

  const restaMatch = low.match(/resta\s*(\d+(?:\.\d+)?)/);
  const abonoMatch = low.match(/abono\s*(\d+(?:\.\d+)?)/);
  const pagoNumMatch = low.match(/pago\s*(\d+(?:\.\d+)?)/);

  const expectedWithShipping = totalDOP + shippingDOP;

  if (low.includes("no pago")) {
    collectedDOP = 0;
    notes.push("Marcado 'NO pago' en Excel");
  } else if (abonoMatch) {
    collectedDOP = parseFloat(abonoMatch[1]);
    if (low.includes("pago") && restaMatch) {
      // Ej: "Abono 1000 | Resta 800 | Pago" -> saldó después
      collectedDOP = expectedWithShipping;
      notes.push(`Abono inicial RD$ ${abonoMatch[1]} y luego saldado ("Pago")`);
    } else if (low.includes("pago") && !restaMatch) {
      // Ej: "Abono 2000 | Pago"
      collectedDOP = expectedWithShipping;
      notes.push(`Abono RD$ ${abonoMatch[1]} completado con Pago`);
    } else {
      notes.push(`Abono parcial: RD$ ${collectedDOP}`);
    }
  } else if (restaMatch && low.includes("pago")) {
    const resta = parseFloat(restaMatch[1]);
    // Ej: Marileidy "2900, Pago, resta 271" o Richard Chocoflan "2000, Pago, resta 1420, Pago"
    const pagoCount = (low.match(/\bpago\b/g) || []).length;
    if (pagoCount >= 2) {
      collectedDOP = expectedWithShipping;
      notes.push(`Saldado en dos pagos (${joined})`);
    } else {
      collectedDOP = Math.max(0, expectedWithShipping - resta);
      notes.push(`Saldo pendiente según Excel: resta RD$ ${resta}`);
    }
  } else if (pagoNumMatch) {
    const paidAmt = parseFloat(pagoNumMatch[1]);
    // Ej: "Pago 90" sobre 180 -> parcial 90; "Pago 200" sobre 180 -> pagado completo (devuelta 20)
    if (paidAmt < expectedWithShipping) {
      collectedDOP = paidAmt;
      notes.push(`Pago parcial registrado: RD$ ${paidAmt}`);
    } else {
      collectedDOP = expectedWithShipping;
      if (paidAmt > expectedWithShipping) notes.push(`Pagó con RD$ ${paidAmt}`);
    }
  } else if (/\bpago\b/.test(low) || low.includes("ella dijo que pago")) {
    collectedDOP = expectedWithShipping;
  } else {
    collectedDOP = 0;
  }

  return { collectedDOP, shippingDOP, reviewFlag, notes };
}

function parseDateFromHeader(line: string, prevDateISO: string): { dateISO: string; reviewFlag: boolean; dateNote?: string } | null {
  const low = line.toLowerCase().trim();

  if (low.startsWith("ventas de san valent")) {
    return { dateISO: "2025-02-14", reviewFlag: false };
  }
  if (low.startsWith("pedidos san valentin") || low.startsWith("pedidos san valentín")) {
    return { dateISO: "2026-02-14", reviewFlag: false };
  }
  if (low.startsWith("pedidos madres")) {
    return { dateISO: "2025-05-23", reviewFlag: false };
  }
  if (low.includes("producción domingo") && !/\d/.test(low)) {
    return { dateISO: "2025-08-10", reviewFlag: true, dateNote: "Encabezado 'Producción domingo' sin fecha explícita; asignado 10/08/2025." };
  }
  if (low.includes("2025-02-05")) {
    return { dateISO: "2025-02-05", reviewFlag: false };
  }
  if (low.includes("2025-03-25")) {
    return { dateISO: "2025-03-25", reviewFlag: false };
  }
  if (low.includes("24072025")) {
    return { dateISO: "2025-07-24", reviewFlag: false };
  }
  if (low.includes("2/5/02/2025")) {
    return { dateISO: "2025-02-25", reviewFlag: true, dateNote: "Typo de fecha en Excel: '2/5/02/2025' -> corregida a 2025-02-25." };
  }
  if (low.includes("19/03/0225")) {
    return { dateISO: "2025-03-19", reviewFlag: true, dateNote: "Typo de año en Excel: '19/03/0225' -> corregida a 2025-03-19." };
  }

  const m = line.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return null;

  let day = parseInt(m[1], 10);
  let month = parseInt(m[2], 10);
  let year = parseInt(m[3], 10);
  let reviewFlag = false;
  let dateNote: string | undefined;

  const rawDate = `${m[1]}/${m[2]}/${m[3]}`;

  if (rawDate === "13/12/2025" && prevDateISO <= "2025-02-05") {
    month = 1;
    reviewFlag = true;
    dateNote = "Fecha literal '13/12/2025' al inicio de 2025 -> corregida a 2025-01-13.";
  } else if (rawDate === "04/01/2025" && prevDateISO >= "2025-03-25") {
    day = 1;
    month = 4;
    reviewFlag = true;
    dateNote = "Fecha '04/01/2025' en bloque de abril (formato MM/DD) -> corregida a 2025-04-01.";
  } else if (rawDate === "05/04/2025" && prevDateISO >= "2025-04-28") {
    day = 5;
    month = 5;
    reviewFlag = true;
    dateNote = "Fecha '05/04/2025' en bloque de mayo -> corregida a 2025-05-05.";
  } else if (rawDate === "05/07/2025" && prevDateISO >= "2025-07-31") {
    month = 8;
    reviewFlag = true;
    dateNote = "Fecha '05/07/2025' posterior al 31/07/2025 -> corregida a 2025-08-05.";
  } else if (rawDate === "08/07/2025" && prevDateISO >= "2025-07-31") {
    day = 6;
    month = 8;
    reviewFlag = true;
    dateNote = "Fecha '08/07/2025' posterior al 31/07/2025 -> corregida a 2025-08-06.";
  } else if (rawDate === "28/01/2029") {
    year = 2026;
    reviewFlag = true;
    dateNote = "Typo de año en Excel: '28/01/2029' -> corregida a 2026-01-28.";
  }

  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return { dateISO: `${year}-${mm}-${dd}`, reviewFlag, dateNote };
}

export function parseVentasExcel(): ParsedSaleRecord[] {
  const csvPath = path.join(__dirname, "ventas-excel-raw.csv");
  const raw = fs.readFileSync(csvPath, "utf8");
  const lines = raw.split(/\r?\n/);

  const sales: ParsedSaleRecord[] = [];

  let currentDateISO = "2025-01-13";
  let currentDateFlag = true;
  let currentDateNote: string | undefined = "Fecha literal '13/12/2025' al inicio de 2025 -> corregida a 2025-01-13.";
  let currentBatch = "Producción 13/01/2025";
  let currentProduct = "Carlota de limón";

  // Estado para órdenes multi-línea explícitas
  let pendingMultiItems: ParsedSaleItem[] = [];
  let activeNamedOrder: InternalParsedSaleRecord | null = null;
  let expectingNamedOrderItems = false;

  const flushNamedOrder = () => {
    if (activeNamedOrder && activeNamedOrder.items.length > 0) {
      const subtotal = activeNamedOrder.items.reduce((s, i) => s + i.totalDOP, 0);
      const net = Math.max(0, subtotal + activeNamedOrder.shippingDOP - activeNamedOrder.discountDOP);
      activeNamedOrder.totalDOP = net;
      if (activeNamedOrder.saleType !== "SALE") {
        activeNamedOrder.totalDOP = 0;
        activeNamedOrder.collectedDOP = 0;
        activeNamedOrder.balanceDOP = 0;
      } else {
        if (activeNamedOrder.paidFull) {
          activeNamedOrder.collectedDOP = net;
        }
        activeNamedOrder.balanceDOP = Math.max(0, net - activeNamedOrder.collectedDOP);
      }
      const { paidFull: _ignored, ...cleanSale } = activeNamedOrder;
      sales.push(cleanSale);
    }
    activeNamedOrder = null;
    expectingNamedOrderItems = false;
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const cols = splitCsvLine(lines[idx]);
    const c0 = cols[0] || "";
    const c1 = cols[1] || "";
    const c2 = cols[2] || "";
    const c3 = cols[3] || "";
    const c4 = cols[4] || "";
    const c5 = cols[5] || "";
    const c6 = cols[6] || "";

    const isEmpty = cols.every((c) => !c);
    if (isEmpty) {
      // Si estábamos dentro de un pedido con nombre (ej. "Letty" -> items), un espacio vacío suele cerrarlo
      if (activeNamedOrder && activeNamedOrder.items.length > 0 && expectingNamedOrderItems) {
        flushNamedOrder();
      }
      continue;
    }

    // Ignorar encabezados puros y totales globales
    if (
      c0 === "Producto" && c1 === "Cantidad" && !c4.toLowerCase().includes("produccion")
    ) {
      continue;
    }
    if (c0 === "Clientes" || c2 === "SubTotal" || c2 === "Gastos" || c2 === "Total" || c0.startsWith("Cuadrado  hasta") || c0 === "Diciembre") {
      flushNamedOrder();
      pendingMultiItems = [];
      continue;
    }
    if (c0 === "" && c1 === "" && c2 === "" && c3 === "10123.92") continue;
    if (c0 === "" && c1 === "" && c2 === "" && c3 === "12500") continue;

    // 1. Detectar cambio de jornada / fecha
    const lineJoined = cols.join(",");
    const isDateHeader =
      c0.toLowerCase().startsWith("producc") ||
      c0.toLowerCase().startsWith("producion") ||
      c0.toLowerCase().startsWith("porducción") ||
      c0.toLowerCase().startsWith("ventas de san") ||
      c0.toLowerCase().startsWith("pedidos san val") ||
      c0.toLowerCase().startsWith("pedidos madres") ||
      c0.toLowerCase().startsWith("pedido para el") ||
      c0.toLowerCase().startsWith("miercoles quesillo") ||
      c0.toLowerCase().startsWith("cheesecake de mango") ||
      c0.toLowerCase().startsWith("quesillo 11/06") ||
      c0.toLowerCase().startsWith("dulce frio 24072025") ||
      /^\d{4}-\d{2}-\d{2}$/.test(c0) ||
      c4.toLowerCase() === "produccion";

    if (isDateHeader) {
      flushNamedOrder();
      pendingMultiItems = [];
      const parsedDate = parseDateFromHeader(lineJoined, currentDateISO);
      if (parsedDate) {
        currentDateISO = parsedDate.dateISO;
        currentDateFlag = parsedDate.reviewFlag;
        currentDateNote = parsedDate.dateNote;
        currentBatch = (c0 || `Producción ${currentDateISO}`).replace(/\s+/g, " ").trim();
      }
      // Casos especiales donde el encabezado también nombra el producto actual
      if (c0.toLowerCase().startsWith("miercoles quesillo")) currentProduct = "Quesillo";
      if (c0.toLowerCase().startsWith("cheesecake de mango")) currentProduct = "Cheesecake de Mango";
      if (c0.toLowerCase().startsWith("quesillo 11/06")) currentProduct = "Quesillo";
      if (c0.toLowerCase().startsWith("dulce frio 24072025")) currentProduct = "Dulce frío";
      continue;
    }

    // 2. Encabezado de bloque especial multi-línea `Pedido de Boda Sara` (antes de isSingleNameHeader)
    if (c0.toLowerCase().startsWith("pedido de boda")) {
      flushNamedOrder();
      activeNamedOrder = {
        dateISO: currentDateISO,
        productionBatch: currentBatch,
        customerName: "Boda Sara (Ochoa)",
        saleType: "SALE",
        items: [],
        shippingDOP: 0,
        discountDOP: 0,
        totalDOP: 0,
        collectedDOP: 0,
        balanceDOP: 0,
        paymentMethod: "EFECTIVO",
        reviewFlag: false,
        notes: "Descuento Ochoa 30% + Envío RD$ 200",
      };
      expectingNamedOrderItems = true;
      continue;
    }
    if (activeNamedOrder && activeNamedOrder.customerName === "Boda Sara (Ochoa)") {
      if (c0 === "" && c4 === "0.3") {
        const sub = toNum(c3) || 5190;
        activeNamedOrder.discountDOP = Math.round(sub * 0.3 * 100) / 100;
        continue;
      }
      if (c0 === "" && c5 === "envio") {
        activeNamedOrder.shippingDOP = toNum(c4) || 200;
        continue;
      }
    }

    // 2b. Ignorar nota suelta `Yenny,,,,,,` bajo `Coco Horneado` el 08/02/2025 (no es orden multi-ítem)
    if (c0 === "Yenny" && c1 === "" && c2 === "" && c3 === "" && currentDateISO === "2025-02-08") {
      continue;
    }

    // 2c. Bloques especiales multi-producto con encabezado de cliente arriba y total abajo:
    //    Melanie, Shany, Perla ochoa, Pedido J, Pedido Soraya, Pedido Jovanny, Pedido Keiry, Gilberto Paulino, Perla (06/03/2026)
    //    y Pedidos San Valentin 2026 (Letty, Eduardo, Luis, Glennys, Marianny recepción, Stephanie, Joan, Omar, Belkis, Kenia Hogar, Yenny, Compañero de pedro, Christian, Mariela)
    const isSingleNameHeader =
      c0 !== "" &&
      c1 === "" &&
      c2 === "" &&
      c3 === "" &&
      c4 === "" &&
      c5 === "" &&
      !looksLikeProductName(c0) &&
      c0.toLowerCase() !== "pedazos de regalo 4";

    if (isSingleNameHeader) {
      if (c0 === "Heidy" && pendingMultiItems.length > 0) {
        continue;
      }
      if (c0 === "Heidy" && currentDateISO === "2025-06-28" && activeNamedOrder) {
        continue;
      }

      // Iniciar orden nombrada
      flushNamedOrder();
      const cust = normalizeCustomerName(c0);
      const sType = detectSaleType(c0);
      activeNamedOrder = {
        dateISO: currentDateISO,
        productionBatch: currentBatch,
        customerName: cust,
        saleType: sType,
        items: [],
        shippingDOP: 0,
        discountDOP: 0,
        totalDOP: 0,
        collectedDOP: 0,
        balanceDOP: 0,
        paymentMethod: "PENDIENTE",
        reviewFlag: currentDateFlag,
        notes: currentDateNote,
      };
      expectingNamedOrderItems = true;
      continue;
    }

    // 3. Si estamos dentro de una orden nombrada esperando ítems o su fila de total
    if (activeNamedOrder && expectingNamedOrderItems) {
      // Fila de total final: `,,,,3442.94,pago` o `,,,3833,Pago` o `,,,2510,Abono 2000,Pago`
      // En Pedido Jovanny: `,,,,1920,,` (sin pago)
      if (c0 === "" && (toNum(c3) !== null || toNum(c4) !== null)) {
        const subTotalNum = toNum(c3) ?? toNum(c4) ?? 0;
        const sumItems = activeNamedOrder.items.reduce((s, i) => s + i.totalDOP, 0);

        // Revisar descuentos en Soraya (`,,,,225,,` antes del total `3500`)
        if (toNum(c4) !== null && toNum(c3) === null && activeNamedOrder.items.length > 0 && sumItems > subTotalNum && subTotalNum < 500) {
          activeNamedOrder.discountDOP += subTotalNum;
          continue;
        }
        // Revisar subtotal intermedio en Soraya (`,,,,3725,,` antes del descuento `225`)
        if (toNum(c4) !== null && toNum(c3) === null && c5 === "" && c6 === "" && Math.abs(subTotalNum - sumItems) < 1 && activeNamedOrder.customerName.toLowerCase().includes("soraya")) {
          continue;
        }
        if (toNum(c4) !== null && toNum(c3) !== null && activeNamedOrder.customerName.toLowerCase().includes("keiry")) {
          // `,,,250,1400,1380,Pago`
          activeNamedOrder.shippingDOP = toNum(c3) || 0;
          const totalReal = toNum(c4) || 1400;
          const paidAmt = toNum(c5) || totalReal;
          activeNamedOrder.discountDOP = Math.max(0, totalReal - paidAmt);
          activeNamedOrder.collectedDOP = paidAmt;
          activeNamedOrder.paymentMethod = "EFECTIVO";
          flushNamedOrder();
          continue;
        }

        const payInfo = parsePaymentFields(cols, subTotalNum);
        if (payInfo.shippingDOP > 0) activeNamedOrder.shippingDOP += payInfo.shippingDOP;
        if (payInfo.reviewFlag) activeNamedOrder.reviewFlag = true;
        if (payInfo.notes.length > 0) {
          activeNamedOrder.notes = [activeNamedOrder.notes, ...payInfo.notes].filter(Boolean).join("; ");
        }
        if (payInfo.collectedDOP > 0) {
          activeNamedOrder.collectedDOP = payInfo.collectedDOP;
          activeNamedOrder.paymentMethod = "EFECTIVO";
          if (payInfo.collectedDOP >= subTotalNum) {
            activeNamedOrder.paidFull = true;
          }
        }
        if (toNum(c4) !== null && (c5.toLowerCase().includes("pago") || c6.toLowerCase().includes("pago"))) {
          activeNamedOrder.collectedDOP = sumItems;
          activeNamedOrder.paymentMethod = "EFECTIVO";
          activeNamedOrder.paidFull = true;
        }
        flushNamedOrder();
        continue;
      }

      // Fila de envío dentro del bloque nombrado (ej. Gilberto Paulino: `Envio,1,350,,350`)
      if (c0.toLowerCase() === "envio") {
        const envVal = toNum(c2) ?? toNum(c4) ?? 0;
        activeNamedOrder.shippingDOP += envVal;
        continue;
      }

      // Fila de ítem dentro de la orden nombrada
      const n1 = toNum(c1);
      const n2 = toNum(c2);
      const n3 = toNum(c3);

      // Caso especial: `Sthephania,,650,650,Pago` (c0 es el mismo cliente bajo `Cakepop`)
      if (c0 && c0.toLowerCase().startsWith("sthephania")) {
        const amt = n2 ?? n3 ?? 650;
        activeNamedOrder.items.push({
          rawProduct: currentProduct,
          presentationHint: mapProductToPresentationHint(currentProduct, amt),
          quantity: 1,
          unitPriceDOP: amt,
          totalDOP: amt,
        });
        const payInfo = parsePaymentFields(cols, amt);
        if (payInfo.collectedDOP > 0) {
          activeNamedOrder.collectedDOP += payInfo.collectedDOP;
          activeNamedOrder.paymentMethod = "EFECTIVO";
        }
        continue;
      }

      // Caso especial `Heidy,,,,2510,Abono 2000,Pago`
      if (c0 === "Heidy" && toNum(c4) !== null) {
        const payInfo = parsePaymentFields(cols, toNum(c4)!);
        activeNamedOrder.collectedDOP = payInfo.collectedDOP;
        activeNamedOrder.paymentMethod = "EFECTIVO";
        flushNamedOrder();
        continue;
      }

      if (c0 && (n1 !== null || n2 !== null)) {
        // Verificar si columnas 1 y 2 están invertidas: (Precio, Cantidad, Importe)
        // Pistas de inversión: en Melanie/Shany/Soraya/Jovanny/Perla, c1 es precio ~45-120 y c2 es cantidad entera 6..25, o `Math.round(n1*n2*100) === Math.round(n3*100)`
        let qty = n1 ?? 1;
        let price = n2 ?? n3 ?? 0;
        let total = n3 ?? qty * price;

        const isInvertedOrder =
          ["melanie", "shany", "pedido soraya", "pedido jovanny", "perla"].includes(
            activeNamedOrder.customerName.toLowerCase()
          ) ||
          (activeNamedOrder.customerName.toLowerCase() === "keiry" ||
            activeNamedOrder.customerName.toLowerCase() === "pedido keiry");

        if (isInvertedOrder && n1 !== null && n2 !== null && n3 !== null) {
          if (activeNamedOrder.customerName.toLowerCase().includes("keiry")) {
            // `Brownie,1150,1,1150`
            price = n1;
            qty = n2;
            total = n3;
          } else {
            // `Tres leche 1Oz,55,10,550`
            price = n1;
            qty = n2;
            total = n3;
          }
        } else if (n1 === null && n2 !== null) {
          qty = 1;
          price = n2;
          total = n3 ?? n2;
        }

        // Caso especial `Pedidos San valentin` 2026: `1 brownie con topping personal,1,150,150,pago`
        const itemLabel = c0 === "Cajitas" ? "Brownies Cajita" : c0;
        activeNamedOrder.items.push({
          rawProduct: itemLabel,
          presentationHint: mapProductToPresentationHint(itemLabel, price),
          quantity: qty,
          unitPriceDOP: price,
          totalDOP: total,
        });

        const payInfo = parsePaymentFields(cols, total);
        if (payInfo.shippingDOP > 0) activeNamedOrder.shippingDOP += payInfo.shippingDOP;
        if (payInfo.reviewFlag) activeNamedOrder.reviewFlag = true;
        if (payInfo.notes.length > 0) {
          activeNamedOrder.notes = [activeNamedOrder.notes, ...payInfo.notes].filter(Boolean).join("; ");
        }
        if (payInfo.collectedDOP > 0) {
          activeNamedOrder.collectedDOP += payInfo.collectedDOP;
          activeNamedOrder.paymentMethod = "EFECTIVO";
        }
        continue;
      }
    }

    // 5. Encabezados de producto (una sola columna o resumen de lote producido)
    const n1 = toNum(c1);
    const n2 = toNum(c2);
    const n3 = toNum(c3);
    const hasPaymentCol = cols.slice(4).some((c) => /pago|abono|resta/i.test(c));

    // Caso especial `08/05/2025`: combo multi-línea con total `1760.4`
    if (currentDateISO === "2025-05-08" && (c0.startsWith("Mini Brownies") || c0.startsWith("Shots de"))) {
      if (c0.startsWith("Shots de Carlota")) {
        pendingMultiItems.push({
          rawProduct: c0,
          presentationHint: mapProductToPresentationHint(c0, 50),
          quantity: n1 || 12,
          unitPriceDOP: 0,
          totalDOP: 0,
        });
        sales.push({
          dateISO: currentDateISO,
          productionBatch: currentBatch,
          customerName: "Pedido Shots Evento (08/05/2025)",
          saleType: "SALE",
          items: [...pendingMultiItems],
          shippingDOP: 0,
          discountDOP: 0,
          totalDOP: 1760.4,
          collectedDOP: 1760.4,
          balanceDOP: 0,
          paymentMethod: "TRANSFERENCIA",
          reviewFlag: true,
          notes: "Shots de Carlota sin precio unitario en Excel; suma pagada RD$ 1,760.40.",
        });
        pendingMultiItems = [];
        continue;
      }
      pendingMultiItems.push({
        rawProduct: c0,
        presentationHint: mapProductToPresentationHint(c0, n2 || 50),
        quantity: n1 || 12,
        unitPriceDOP: n2 || 0,
        totalDOP: n3 || 0,
      });
      continue;
    }

    // Caso: `MiniBrownies,100,35,3500,Pago` (19/06/2025 - pedido pagado sin nombre de cliente)
    if (looksLikeProductName(c0) && hasPaymentCol && n1 !== null && n2 !== null) {
      const tot = n3 ?? n1 * n2;
      sales.push({
        dateISO: currentDateISO,
        productionBatch: currentBatch,
        customerName: `Pedido Especial (${currentDateISO})`,
        saleType: "SALE",
        items: [
          {
            rawProduct: c0,
            presentationHint: mapProductToPresentationHint(c0, n2),
            quantity: n1,
            unitPriceDOP: n2,
            totalDOP: tot,
          },
        ],
        shippingDOP: 0,
        discountDOP: 0,
        totalDOP: tot,
        collectedDOP: tot,
        balanceDOP: 0,
        paymentMethod: "TRANSFERENCIA",
        reviewFlag: currentDateFlag,
        notes: currentDateNote,
      });
      continue;
    }

    // Caso: ítem de carrito multi-producto que precede a un cliente resumen (San Valentín 2025):
    // `Cheesecake Cherry,1,1500,1500` + `Brownie de corazón,1,600,600` -> `Josue primo,,,2100,Pago`
    // `MiniBrownies,15,58,870` + `MiniBrownies,12,58,696` -> `Maria Alejandra,,,1566,Pago`
    // `Quesillos,1,600,600` + `Chocoflan,1,1000,1000` + `Flor,1,100,100` -> `Chayanne,,,1700,Pago`
    // `CocoHorneado,1,750,750` -> `Lia Junior,1,2950,2950` + `,,,3700,Pago,Envio 200 Pago`
    const isSanValentinCartItem =
      (currentDateISO === "2025-02-14" || currentDateISO === "2025-06-28") &&
      (looksLikeProductName(c0) || c0 === "Flor") &&
      n1 !== null &&
      n2 !== null &&
      !hasPaymentCol &&
      // Excluir resumen de lote en otras fechas
      !(n1 >= 4 && c0.toLowerCase() === "coco horneado");

    if (isSanValentinCartItem) {
      pendingMultiItems.push({
        rawProduct: c0,
        presentationHint: mapProductToPresentationHint(c0, n2!),
        quantity: n1!,
        unitPriceDOP: n2!,
        totalDOP: n3 ?? n1! * n2!,
      });
      continue;
    }

    // Fila de cierre de carrito multi-producto:
    // `Josue primo,,,2100,Pago` / `Maria Alejandra,,,1566,Pago` / `Chayanne,,,1700,Pago`
    if (c0 !== "" && n1 === null && n2 === null && n3 !== null && pendingMultiItems.length > 0) {
      const cust = normalizeCustomerName(c0);
      const payInfo = parsePaymentFields(cols, n3);
      const itemsCopy = [...pendingMultiItems];
      pendingMultiItems = [];
      sales.push({
        dateISO: currentDateISO,
        productionBatch: currentBatch,
        customerName: cust,
        saleType: detectSaleType(c0),
        items: itemsCopy,
        shippingDOP: payInfo.shippingDOP,
        discountDOP: 0,
        totalDOP: n3 + payInfo.shippingDOP,
        collectedDOP: payInfo.collectedDOP,
        balanceDOP: Math.max(0, n3 + payInfo.shippingDOP - payInfo.collectedDOP),
        paymentMethod: payInfo.collectedDOP > 0 ? "EFECTIVO" : "PENDIENTE",
        reviewFlag: currentDateFlag || payInfo.reviewFlag,
        notes: [currentDateNote, ...payInfo.notes].filter(Boolean).join("; ") || undefined,
      });
      continue;
    }

    // Caso especial `Lia Junior,1,2950,2950` seguida de `,,,3700,Pago,Envio 200 Pago`
    if (c0 === "Lia Junior" && n1 !== null && n2 !== null && pendingMultiItems.length > 0) {
      pendingMultiItems.push({
        rawProduct: "Cheesecake",
        presentationHint: mapProductToPresentationHint("Cheesecake", n2),
        quantity: n1,
        unitPriceDOP: n2,
        totalDOP: n3 ?? n1 * n2,
      });
      activeNamedOrder = {
        dateISO: currentDateISO,
        productionBatch: currentBatch,
        customerName: "Lía Junior",
        saleType: "SALE",
        items: [...pendingMultiItems],
        shippingDOP: 0,
        discountDOP: 0,
        totalDOP: 0,
        collectedDOP: 0,
        balanceDOP: 0,
        paymentMethod: "EFECTIVO",
        reviewFlag: false,
      };
      pendingMultiItems = [];
      expectingNamedOrderItems = true;
      continue;
    }

    // Si es un título de producto o fila de resumen de lote (sin pago y coincide con palabra de producto)
    if (looksLikeProductName(c0) && !hasPaymentCol) {
      // Actualizar producto actual (limpiando sufijos como "(8)" o "Sabado")
      currentProduct = c0.replace(/\(\d+\)$/, "").trim();
      if (currentProduct.toLowerCase() === "mediano") currentProduct = "Cheesecake Mediano";
      if (currentProduct.toLowerCase().startsWith("procion") || currentProduct.toLowerCase().startsWith("porcion")) {
        currentProduct = "Cheesecake Porción";
      }
      continue;
    }

    // 6. Fila estándar de venta a cliente: `Cliente, Cantidad, Precio, Importe, [Pago/Notas...]`
    if (c0 !== "" && (n1 !== null || n2 !== null || n3 !== null)) {
      const cust = normalizeCustomerName(c0);
      const sType = detectSaleType(c0);
      const qty = n1 ?? 1;
      const price = n2 ?? (n3 && qty > 0 ? n3 / qty : 0);
      const itemTotal = n3 ?? Math.round(qty * price * 100) / 100;

      // Caso especial: `Pedidos San valentin` 2026 -> si sigue `Bandeja` sin cliente, usar `Bandeja`
      const payInfo = parsePaymentFields(cols, itemTotal);
      const totalWithShip = sType === "SALE" ? itemTotal + payInfo.shippingDOP : 0;
      const collected = sType === "SALE" ? Math.min(totalWithShip, payInfo.collectedDOP) : 0;
      const balance = sType === "SALE" ? Math.max(0, totalWithShip - collected) : 0;

      // Nota especial sobre fila `Pago,1,180,180,Pago` en primer bloque de Dulce Frío
      let extraReview = currentDateFlag || payInfo.reviewFlag;
      const notesList = [currentDateNote, ...payInfo.notes].filter(Boolean) as string[];
      if (c0 === "Pago") {
        extraReview = true;
        notesList.push("Nombre de cliente figuraba como 'Pago' en Excel");
      }
      if (sType === "GIFT") notesList.push(`Cortesía / Regalo (${c0}) — valor comercial ref. RD$ ${itemTotal}`);
      if (sType === "INTERNAL") notesList.push(`Consumo interno (${c0}) — valor comercial ref. RD$ ${itemTotal}`);

      sales.push({
        dateISO: currentDateISO,
        productionBatch: currentBatch,
        customerName: cust,
        saleType: sType,
        items: [
          {
            rawProduct: currentProduct,
            presentationHint: mapProductToPresentationHint(currentProduct, price),
            quantity: qty,
            unitPriceDOP: price,
            totalDOP: itemTotal,
          },
        ],
        shippingDOP: payInfo.shippingDOP,
        discountDOP: 0,
        totalDOP: totalWithShip,
        collectedDOP: collected,
        balanceDOP: balance,
        paymentMethod: collected > 0 ? "EFECTIVO" : "PENDIENTE",
        reviewFlag: extraReview,
        notes: notesList.join("; ") || undefined,
      });
    }
  }

  flushNamedOrder();
  return sales;
}
