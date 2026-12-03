"use client";


import { LocalizedText , useLanguage } from '@/components/LanguageProvider';import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { addDays, endOfMonth, format, startOfMonth, startOfWeek } from "date-fns";
import { es } from "date-fns/locale";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ScheduledTask } from "@/lib/types";
import { getLineSpeedsForDate, type LineSpeedHistory } from "@/lib/planner-utils";

type PeriodoReporte = "dia" | "semana" | "mes";
type Parada = Record<string, unknown>;
type CategoriaDesglose = "averia" | "operacional" | "programada" | "servicio";
type DesgloseEquipo = {
  linea: string;
  equipo: string;
  tipo?: string;
  nombre: string;
  horas: number;
  paradas: Parada[];
};
type ConsultaDetalleParadas = {
  startDate: string;
  endDate: string;
};
type OrdenSap = {
  linea?: number | string;
  dias?: Array<Record<string, unknown>>;
};

type Props = {
  tasks: ScheduledTask[];
  lineSpeeds: Record<string, number>;
  lineSpeedHistory: LineSpeedHistory;
  ordenesSap: OrdenSap[];
  loadResumenParadas: (query: ConsultaDetalleParadas, signal: AbortSignal) => Promise<Parada[]>;
  loadParadasDetalle: (query: ConsultaDetalleParadas, signal: AbortSignal) => Promise<Parada[]>;
  isLoading?: boolean;
};

const LINEAS = Array.from({ length: 7 }, (_, index) => `Línea ${index + 1}`);
const CHART_COLORS = ["#2563eb", "#f97316", "#10b981", "#8b5cf6"];
const TIPOS_SERVICIOS = new Map([
  ["SALA DE MAQUINAS", "Sala de máquinas"],
  ["SALA DE JARABE", "Sala de jarabe"],
  ["PTAB", "PTAB"],
  ["CALIDAD", "Calidad"],
  ["INSUMOS", "Insumos"],
]);
const normalizar = (value: unknown) =>
  String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
const getTipoServicio = (tipo: unknown) => TIPOS_SERVICIOS.get(normalizar(tipo)) ?? null;
const getTipoProgramado = (falla: unknown) => {
  const texto = normalizar(falla);
  if (texto.includes("INVENTARIO")) return "Inventario";
  if (texto.includes("MANTENIMIENTO") || texto.includes("MTTO")) return "Mtto";
  if (texto.includes("CAMBIO DE SABOR")) return "Cambio de sabor";
  if (texto.includes("CIP")) return "CIP";
  return "Otros programados";
};
const numero = (value: unknown) => {
  const parsed = Number(String(value ?? 0).replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
};
const redondear = (value: number) => Number(value.toFixed(2));

function getFechasPeriodo(fecha: Date, periodo: PeriodoReporte) {
  const inicio = periodo === "semana"
    ? startOfWeek(fecha, { weekStartsOn: 1 })
    : periodo === "mes" ? startOfMonth(fecha) : new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  const fin = periodo === "semana"
    ? addDays(inicio, 6)
    : periodo === "mes" ? endOfMonth(fecha) : inicio;
  return { inicio, fin };
}

function getHorasPlanificadasPorFecha(tasks: ScheduledTask[], fechas: Set<string>) {
  const resultado = new Map<string, { horas: number[]; cp: number[] }>();
  fechas.forEach((fecha) => {
    resultado.set(fecha, { horas: Array(7).fill(0), cp: Array(7).fill(0) });
  });
  const vistos = new Set<string>();

  tasks.forEach((task) => {
    const linea = Number(task.lineId);
    const inicio = new Date(task.startTime);
    const fin = new Date(task.endTime);
    if (!Number.isInteger(linea) || linea < 1 || linea > 7 || !Number.isFinite(inicio.getTime()) || !Number.isFinite(fin.getTime()) || fin <= inicio) return;
    const key = `${inicio.getTime()}|${fin.getTime()}|${task.name}|${task.lineId}|${task.quantity}`;
    if (vistos.has(key)) return;
    vistos.add(key);

    const diaActual = new Date(inicio);
    diaActual.setHours(0, 0, 0, 0);
    if (inicio.getHours() < 7) diaActual.setDate(diaActual.getDate() - 1);
    const ultimoDia = new Date(fin);
    ultimoDia.setHours(0, 0, 0, 0);
    if (fin.getHours() < 7) ultimoDia.setDate(ultimoDia.getDate() - 1);

    while (diaActual <= ultimoDia) {
      const fechaKey = format(diaActual, "yyyy-MM-dd");
      const horasDia = resultado.get(fechaKey);
      if (horasDia) {
        const inicioDia = new Date(diaActual);
        inicioDia.setHours(7, 0, 0, 0);
        const finDia = addDays(inicioDia, 1);
        const inicioParte = inicio > inicioDia ? inicio : inicioDia;
        const finParte = fin < finDia ? fin : finDia;
        if (inicioParte < finParte) {
          const horas = (finParte.getTime() - inicioParte.getTime()) / 3_600_000;
          horasDia.horas[linea - 1] += horas;
          if (normalizar(task.name).includes("CP") && !normalizar(task.name).includes("CIP")) {
            horasDia.cp[linea - 1] += horas;
          }
        }
      }
      diaActual.setDate(diaActual.getDate() + 1);
    }
  });

  resultado.forEach((item) => {
    item.horas = item.horas.map((horas, index) => Math.max(0, horas - item.cp[index]));
  });
  return resultado;
}

function getPlanificado(tasks: ScheduledTask[], fechas: Set<string>) {
  const resultado = Array.from({ length: 7 }, () => 0);
  const vistos = new Set<string>();

  tasks.forEach((task) => {
    const linea = Number(task.lineId);
    const inicio = new Date(task.startTime);
    const fin = new Date(task.endTime);
    const cantidad = numero(task.quantity);
    if (!Number.isInteger(linea) || linea < 1 || linea > 7 || !Number.isFinite(inicio.getTime()) || !Number.isFinite(fin.getTime()) || fin <= inicio || cantidad <= 0) return;
    const key = `${inicio.getTime()}|${fin.getTime()}|${task.name}|${task.lineId}|${task.quantity}`;
    if (vistos.has(key)) return;
    vistos.add(key);
    const duracion = fin.getTime() - inicio.getTime();

    const diaActual = new Date(inicio);
    diaActual.setHours(0, 0, 0, 0);
    if (inicio.getHours() < 7) diaActual.setDate(diaActual.getDate() - 1);
    const ultimoDia = new Date(fin);
    ultimoDia.setHours(0, 0, 0, 0);
    if (fin.getHours() < 7) ultimoDia.setDate(ultimoDia.getDate() - 1);

    while (diaActual <= ultimoDia) {
      if (fechas.has(format(diaActual, "yyyy-MM-dd"))) {
        const inicioDia = new Date(diaActual);
        inicioDia.setHours(7, 0, 0, 0);
        const finDia = addDays(inicioDia, 1);
        const inicioParte = inicio > inicioDia ? inicio : inicioDia;
        const finParte = fin < finDia ? fin : finDia;
        if (inicioParte < finParte) {
          resultado[linea - 1] += cantidad * ((finParte.getTime() - inicioParte.getTime()) / duracion);
        }
      }
      diaActual.setDate(diaActual.getDate() + 1);
    }
  });

  return resultado;
}

function esTipoParada(tipo: unknown, categoria: "averia" | "operacional" | "electrica" | "adecuaciones" | "ausentismo") {
  const valor = normalizar(tipo);
  if (categoria === "averia") return valor.includes("AVERIA") || valor === "OT";
  if (categoria === "operacional") return valor.includes("OPERACIONAL");
  if (categoria === "electrica") return valor.includes("FALLA DE E/E") || valor.includes("ELECTRICA");
  return valor.includes(categoria.toUpperCase());
}

function horasParada(registros: Parada[]) {
  return registros.reduce((total, registro) => total + numero(registro.totalMin), 0) / 60;
}

function paradasDelDesglose(
  registros: Parada[],
  fechas: Set<string>,
  item: DesgloseEquipo,
  categoria: CategoriaDesglose,
) {
  return registros.filter((registro) => {
    if (!fechas.has(String(registro.fecha ?? ""))) return false;
    if (categoria === "averia" || categoria === "operacional") {
      return (String(registro.linea ?? "").trim() || "Sin línea") === item.linea &&
        (String(registro.equipo ?? "").trim() || "Sin equipo") === item.equipo &&
        esTipoParada(registro.tipoParada, categoria);
    }
    if (categoria === "programada") {
      return normalizar(registro.tipoParada) === "PROGRAMADA" &&
        (String(registro.linea ?? "").trim() || "Sin línea") === item.linea &&
        getTipoProgramado(registro.falla) === item.tipo;
    }
    return (String(registro.linea ?? "").trim() || "Sin línea") === item.linea &&
      getTipoServicio(registro.tipoParada) === item.tipo;
  });
}

function getCategoriaDesglose(key: "averia" | "operacional" | "programadas" | "servicios"): CategoriaDesglose {
  if (key === "programadas") return "programada";
  if (key === "servicios") return "servicio";
  return key;
}

function TarjetaGrafica({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="mb-3 text-xs font-black uppercase tracking-wide text-slate-700"><LocalizedText text={titulo} /></h3>
      {children}
    </section>
  );
}

function Tabla({
  filas,
  columnas,
  onRowClick,
}: {
  filas: Array<Record<string, string | number>>;
  columnas: Array<{ key: string; label: string }>;
  onRowClick?: (index: number) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full border-collapse text-left text-xs">
        <thead className="bg-slate-100 text-[10px] uppercase text-slate-600">
          <tr>{columnas.map((columna) => <th key={columna.key} className="px-3 py-2 font-black"><LocalizedText text={columna.label} /></th>)}</tr>
        </thead>
        <tbody>
          {filas.map((fila, index) => (
            <tr
              key={`${String(fila.nombre ?? fila.linea ?? index)}-${index}`}
              className={`border-t border-slate-100 even:bg-slate-50/70${onRowClick ? " cursor-pointer hover:bg-blue-50 focus-visible:bg-blue-50 focus-visible:outline-none" : ""}`}
              onClick={onRowClick ? () => onRowClick(index) : undefined}
              onKeyDown={onRowClick ? (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onRowClick(index);
                }
              } : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              role={onRowClick ? "button" : undefined}
              aria-label={onRowClick ? `Ver paradas de ${String(fila.nombre ?? "")}` : undefined}
            >
              {columnas.map((columna) => (
                <td key={columna.key} className="px-3 py-2 tabular-nums text-slate-700">{fila[columna.key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Grafica({
  data,
  bars,
  height = 260,
  onBarClick,
}: {
  data: Array<Record<string, string | number>>;
  bars: Array<{ key: string; label: string }>;
  height?: number;
  onBarClick?: (index: number) => void;
}) {
  return (
    <div className="mt-3 w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="nombre" interval={0} angle={-15} textAnchor="end" height={48} tick={{ fontSize: 10 }} />
          <YAxis tick={{ fontSize: 10 }} />
          <Tooltip />
          {bars.length > 1 && <Legend />}
          {bars.map((bar, index) => (
            <Bar
              key={bar.key}
              dataKey={bar.key}
              name={bar.label}
              fill={CHART_COLORS[index % CHART_COLORS.length]}
              onClick={onBarClick ? (_item, rowIndex) => onBarClick(rowIndex) : undefined}
              cursor={onBarClick ? "pointer" : undefined}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function PlantaReporteResumen({
  tasks,
  lineSpeeds,
  lineSpeedHistory,
  ordenesSap,
  loadResumenParadas,
  loadParadasDetalle,
  isLoading = false,
}: Props) {
  const { dateLocale } = useLanguage();
  const [periodo, setPeriodo] = useState<PeriodoReporte>("dia");
  const [fecha, setFecha] = useState(() => new Date());
  const [lineaDesglose, setLineaDesglose] = useState("Todas");
  const [informesPeriodo, setInformesPeriodo] = useState<Parada[]>([]);
  const [cargandoInformesPeriodo, setCargandoInformesPeriodo] = useState(true);
  const [errorInformesPeriodo, setErrorInformesPeriodo] = useState<string | null>(null);
  const [informesOperacionalesDetalle, setInformesOperacionalesDetalle] = useState<Parada[]>([]);
  const [isLoadingStopDetails, setIsLoadingStopDetails] = useState(false);
  const [stopDetailsLoaded, setStopDetailsLoaded] = useState(false);
  const [errorStopDetails, setErrorStopDetails] = useState<string | null>(null);
  const [paradaSeleccionada, setParadaSeleccionada] = useState<(DesgloseEquipo & {
    categoria: CategoriaDesglose;
    cargando: boolean;
    error: string | null;
  }) | null>(null);
  const solicitudDetalle = useRef(0);
  const { inicio, fin } = useMemo(() => getFechasPeriodo(fecha, periodo), [fecha, periodo]);
  const fechaInicioKey = format(inicio, "yyyy-MM-dd");
  const fechaFinKey = format(fin, "yyyy-MM-dd");
  const fechas = useMemo(() => {
    const result = new Set<string>();
    for (let current = new Date(inicio); current <= fin; current = addDays(current, 1)) {
      result.add(format(current, "yyyy-MM-dd"));
    }
    return result;
  }, [inicio, fin]);

  useEffect(() => {
    const controller = new AbortController();
    setCargandoInformesPeriodo(true);
    setErrorInformesPeriodo(null);
    setInformesPeriodo([]);
    setInformesOperacionalesDetalle([]);
    setStopDetailsLoaded(false);
    setErrorStopDetails(null);
    setIsLoadingStopDetails(false);

    loadResumenParadas({ startDate: fechaInicioKey, endDate: fechaFinKey }, controller.signal)
      .then((informes) => {
        if (!controller.signal.aborted) setInformesPeriodo(informes);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("No se pudieron cargar las paradas del período", error);
        setErrorInformesPeriodo(error instanceof Error ? error.message : "No se pudieron cargar los datos del período.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setCargandoInformesPeriodo(false);
      });

    return () => controller.abort();
  }, [fechaInicioKey, fechaFinKey, loadResumenParadas]);

  useEffect(() => {
    if (cargandoInformesPeriodo || errorInformesPeriodo) return;
    const controller = new AbortController();
    setIsLoadingStopDetails(true);
    setErrorStopDetails(null);

    loadParadasDetalle({ startDate: fechaInicioKey, endDate: fechaFinKey }, controller.signal)
      .then((informes) => {
        if (controller.signal.aborted) return;
        setInformesOperacionalesDetalle(informes);
        setStopDetailsLoaded(true);
        setParadaSeleccionada((actual) => {
          if (!actual?.cargando) return actual;
          const paradas = paradasDelDesglose(informes, fechas, actual, actual.categoria);
          return { ...actual, paradas, cargando: false, error: null };
        });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("No se pudieron cargar los detalles de paradas en segundo plano", error);
        const message = error instanceof Error ? error.message : "No se pudieron cargar los detalles de paradas.";
        setErrorStopDetails(message);
        setParadaSeleccionada((actual) => actual?.cargando ? { ...actual, cargando: false, error: message } : actual);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingStopDetails(false);
      });

    return () => controller.abort();
  }, [cargandoInformesPeriodo, errorInformesPeriodo, fechaInicioKey, fechaFinKey, fechas, loadParadasDetalle]);

  const datos = useMemo(() => {
    const registros = informesPeriodo.filter((registro) => fechas.has(String(registro.fecha ?? "")));
    const planificados = getPlanificado(tasks, fechas);
    const horasPlanificadasPorFecha = getHorasPlanificadasPorFecha(tasks, fechas);
    const velocidadesPorFecha = new Map(
      Array.from(fechas, (fecha) => [fecha, getLineSpeedsForDate(fecha, lineSpeeds, lineSpeedHistory)] as const)
    );
    const rows = LINEAS.map((linea, index) => {
      const lineaRegistros = registros.filter((registro) => String(registro.linea ?? "").trim() === linea);
      const paradasMinutos = (categoria: Parameters<typeof esTipoParada>[1]) =>
        lineaRegistros.filter((registro) => esTipoParada(registro.tipoParada, categoria));
      const alcance = ordenesSap.reduce((total, orden) => {
        if (Number(orden.linea) !== index + 1) return total;
        return total + (orden.dias ?? []).reduce((subtotal, dia) => {
          if (!fechas.has(String(dia.fechaInicio ?? ""))) return subtotal;
          return subtotal + ["cajas1", "cajas2", "cajas3", "cajas4"].reduce((suma, key) => suma + numero(dia[key]), 0);
        }, 0);
      }, 0);
      let disponibilidadHoras = 0;
      let capacidad = 0;
      fechas.forEach((fecha) => {
        const horasProgramadas = horasPlanificadasPorFecha.get(fecha)?.horas[index] ?? 0;
        const registrosDia = lineaRegistros.filter((registro) => String(registro.fecha ?? "") === fecha);
        const horasDisponibles = Math.max(0, horasProgramadas - horasParada(registrosDia));
        const velocidad = numero(velocidadesPorFecha.get(fecha)?.[String(index + 1)]);
        disponibilidadHoras += horasDisponibles;
        capacidad += horasDisponibles * velocidad;
      });
      return {
        linea,
        planificado: planificados[index],
        alcance,
        cumplimiento: planificados[index] > 0 ? alcance / planificados[index] * 100 : 0,
        disponibilidadHoras,
        capacidad,
        cumplimientoCapacidad: capacidad > 0 ? alcance / capacidad * 100 : 0,
        averia: paradasMinutos("averia"),
        operacional: paradasMinutos("operacional"),
        electrica: paradasMinutos("electrica"),
        adecuaciones: paradasMinutos("adecuaciones"),
        ausentismo: paradasMinutos("ausentismo"),
        programadas: lineaRegistros.filter((registro) => normalizar(registro.tipoParada) === "PROGRAMADA"),
        servicios: lineaRegistros.filter((registro) => getTipoServicio(registro.tipoParada) !== null),
      };
    });
    const paradasPorEquipo = (tipo: "averia" | "operacional") => {
      const agrupado = new Map<string, { linea: string; equipo: string; minutos: number; paradas: Parada[] }>();
      registros.filter((registro) => esTipoParada(registro.tipoParada, tipo)).forEach((registro) => {
        const equipo = String(registro.equipo ?? "").trim() || "Sin equipo";
        const linea = String(registro.linea ?? "").trim() || "Sin línea";
        const key = `${linea} · ${equipo}`;
        const actual = agrupado.get(key);
        agrupado.set(key, {
          linea,
          equipo,
          minutos: (actual?.minutos ?? 0) + numero(registro.totalMin),
          paradas: [...(actual?.paradas ?? []), registro],
        });
      });
      return Array.from(agrupado.values(), ({ linea, equipo, minutos, paradas }) => ({
        linea,
        equipo,
        nombre: `${linea} · ${equipo}`,
        horas: redondear(minutos / 60),
        paradas,
      }))
        .sort((a, b) => b.horas - a.horas);
    };
    const paradasPorTipo = (categoria: "programada" | "servicio") => {
      const agrupado = new Map<string, { linea: string; tipo: string; minutos: number; paradas: Parada[] }>();
      registros.forEach((registro) => {
        const linea = String(registro.linea ?? "").trim() || "Sin línea";
        const tipo = categoria === "programada"
          ? normalizar(registro.tipoParada) === "PROGRAMADA" ? getTipoProgramado(registro.falla) : null
          : getTipoServicio(registro.tipoParada);
        if (!tipo) return;
        const key = `${linea} · ${tipo}`;
        const actual = agrupado.get(key);
        agrupado.set(key, {
          linea,
          tipo,
          minutos: (actual?.minutos ?? 0) + numero(registro.totalMin),
          paradas: [...(actual?.paradas ?? []), registro],
        });
      });
      return Array.from(agrupado.values(), ({ linea, tipo, minutos, paradas }) => ({
        linea,
        equipo: "",
        tipo,
        nombre: `${linea} · ${tipo}`,
        horas: redondear(minutos / 60),
        paradas,
      })).sort((a, b) => b.horas - a.horas);
    };
    return {
      rows,
      equiposAveria: paradasPorEquipo("averia"),
      equiposOperacional: paradasPorEquipo("operacional"),
      tiposProgramados: paradasPorTipo("programada"),
      tiposServicios: paradasPorTipo("servicio"),
      total: {
        planificado: rows.reduce((total, row) => total + row.planificado, 0),
        alcance: rows.reduce((total, row) => total + row.alcance, 0),
        capacidad: rows.reduce((total, row) => total + row.capacidad, 0),
      },
    };
  }, [informesPeriodo, tasks, lineSpeeds, lineSpeedHistory, ordenesSap, fechas]);

  const porLinea = datos.rows.map((row) => ({
    nombre: row.linea,
    planificado: redondear(row.planificado),
    alcance: redondear(row.alcance),
    cumplimiento: `${redondear(row.cumplimiento)}%`,
    capacidad: redondear(row.capacidad),
    disponibilidad: redondear(row.disponibilidadHoras),
    cumplimientoCapacidad: `${redondear(row.cumplimientoCapacidad)}%`,
    averia: redondear(horasParada(row.averia)),
    operacional: redondear(horasParada(row.operacional)),
    electrica: redondear(horasParada(row.electrica)),
    adecuaciones: redondear(horasParada(row.adecuaciones)),
    ausentismo: redondear(horasParada(row.ausentismo)),
    programadas: redondear(horasParada(row.programadas)),
    servicios: redondear(horasParada(row.servicios)),
  }));
  const etiquetaPeriodo = periodo === "dia"
    ? format(fecha, "dd 'de' MMMM yyyy", { locale: dateLocale })
    : periodo === "semana"
      ? `${format(inicio, "dd MMM", { locale: dateLocale })} – ${format(fin, "dd MMM yyyy", { locale: dateLocale })}`
      : format(fecha, "MMMM yyyy", { locale: dateLocale });
  const cifrasProduccion = (value: number) => redondear(value).toLocaleString("es-MX");
  const tablaParadas = (key: "averia" | "operacional" | "electrica" | "adecuaciones" | "ausentismo" | "programadas" | "servicios") =>
    [
      ...porLinea.map((row) => ({ nombre: row.nombre, horas: row[key] })),
      { nombre: "Total", horas: redondear(porLinea.reduce((total, row) => total + row[key], 0)) },
    ];
  const equiposAveria = useMemo(
    () => lineaDesglose === "Todas" ? datos.equiposAveria : datos.equiposAveria.filter((row) => row.linea === lineaDesglose),
    [datos.equiposAveria, lineaDesglose]
  );
  const equiposOperacional = useMemo(
    () => lineaDesglose === "Todas" ? datos.equiposOperacional : datos.equiposOperacional.filter((row) => row.linea === lineaDesglose),
    [datos.equiposOperacional, lineaDesglose]
  );
  const tiposProgramados = useMemo(
    () => lineaDesglose === "Todas" ? datos.tiposProgramados : datos.tiposProgramados.filter((row) => row.linea === lineaDesglose),
    [datos.tiposProgramados, lineaDesglose]
  );
  const tiposServicios = useMemo(
    () => lineaDesglose === "Todas" ? datos.tiposServicios : datos.tiposServicios.filter((row) => row.linea === lineaDesglose),
    [datos.tiposServicios, lineaDesglose]
  );
  const abrirDetalleParadas = (equipo: DesgloseEquipo, categoria: CategoriaDesglose) => {
    if (stopDetailsLoaded) {
      const paradas = paradasDelDesglose(informesOperacionalesDetalle, fechas, equipo, categoria);
      if (paradas.length > 0 || equipo.paradas.length === 0) {
        setParadaSeleccionada({ ...equipo, paradas, categoria, cargando: false, error: null });
        return;
      }
    }

    setParadaSeleccionada({
      ...equipo,
      paradas: [],
      categoria,
      cargando: isLoadingStopDetails,
      error: stopDetailsLoaded ? null : errorStopDetails,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3">
        <label className="flex items-center gap-2 text-[10px] font-black uppercase text-slate-500">
          <LocalizedText text={"Período"} />
          <select value={periodo} onChange={(event) => setPeriodo(event.target.value as PeriodoReporte)} className="h-9 rounded-full border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 pointer-events-auto">
            <option value="dia"><LocalizedText text={"Día"} /></option>
            <option value="semana"><LocalizedText text={"Semana"} /></option>
            <option value="mes"><LocalizedText text={"Mes"} /></option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-[10px] font-black uppercase text-slate-500">
          <LocalizedText text={"Fecha de referencia"} />
          <input type="date" value={format(fecha, "yyyy-MM-dd")} onChange={(event) => {
            if (!event.target.value) return;
            const [year, month, day] = event.target.value.split("-").map(Number);
            setFecha(new Date(year, month - 1, day));
          }} className="h-9 rounded-full border border-slate-200 px-3 text-xs font-bold text-slate-700 pointer-events-auto" />
        </label>
        <span className="ml-auto text-xs font-bold capitalize text-slate-600">{etiquetaPeriodo}</span>
      </div>

      {isLoading || cargandoInformesPeriodo ? (
        <div role="status" aria-live="polite" className="flex min-h-48 items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white text-sm font-bold text-slate-500">
          <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          <LocalizedText text={"Cargando datos del reporte..."} />
        </div>
      ) : errorInformesPeriodo ? (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">
          {errorInformesPeriodo}
        </p>
      ) : (
      <>
      <TarjetaGrafica titulo="1. Planificado vs. alcance y cumplimiento (%)">
        <Tabla filas={[
          ...porLinea.map((row) => ({ nombre: row.nombre, planificado: cifrasProduccion(row.planificado), alcance: cifrasProduccion(row.alcance), cumplimiento: row.cumplimiento })),
          { nombre: "Total", planificado: cifrasProduccion(datos.total.planificado), alcance: cifrasProduccion(datos.total.alcance), cumplimiento: `${datos.total.planificado > 0 ? cifrasProduccion(datos.total.alcance / datos.total.planificado * 100) : "0"}%` },
        ]} columnas={[{ key: "nombre", label: "Línea" }, { key: "planificado", label: "Planificado (cajas)" }, { key: "alcance", label: "Alcance (cajas)" }, { key: "cumplimiento", label: "Cumplimiento" }]} />
        <Grafica data={porLinea} bars={[{ key: "planificado", label: "Planificado" }, { key: "alcance", label: "Alcance" }]} />
        <p className="mt-2 text-right text-xs font-bold text-slate-600"><LocalizedText text={"Cumplimiento total:"} /> {datos.total.planificado > 0 ? cifrasProduccion(datos.total.alcance / datos.total.planificado * 100) : "0"}%</p>
      </TarjetaGrafica>

      <TarjetaGrafica titulo="2. Capacidad según disponibilidad real vs. alcance">
        <Tabla filas={[
          ...porLinea.map((row) => ({ nombre: row.nombre, disponibilidad: `${cifrasProduccion(row.disponibilidad)} h`, capacidad: cifrasProduccion(row.capacidad), alcance: cifrasProduccion(row.alcance), cumplimiento: row.cumplimientoCapacidad })),
          { nombre: "Total", disponibilidad: `${cifrasProduccion(datos.rows.reduce((total, row) => total + row.disponibilidadHoras, 0))} h`, capacidad: cifrasProduccion(datos.total.capacidad), alcance: cifrasProduccion(datos.total.alcance), cumplimiento: `${datos.total.capacidad > 0 ? cifrasProduccion(datos.total.alcance / datos.total.capacidad * 100) : "0"}%` },
        ]} columnas={[{ key: "nombre", label: "Línea" }, { key: "disponibilidad", label: "Disponibilidad real" }, { key: "capacidad", label: "Cajas/h × horas" }, { key: "alcance", label: "Alcance (cajas)" }, { key: "cumplimiento", label: "% de capacidad alcanzada" }]} />
        <Grafica data={porLinea} bars={[{ key: "capacidad", label: "Capacidad disponible" }, { key: "alcance", label: "Alcance" }]} />
        <p className="mt-2 text-right text-xs font-bold text-slate-600"><LocalizedText text={"Alcance / capacidad total:"} /> {datos.total.capacidad > 0 ? cifrasProduccion(datos.total.alcance / datos.total.capacidad * 100) : "0"}%</p>
      </TarjetaGrafica>

      {([
        { key: "averia", title: "3. Paradas por Avería (OT)", equipment: equiposAveria },
        { key: "operacional", title: "4. Paradas Operacionales", equipment: equiposOperacional },
      ] as const).map(({ key, title, equipment }) => (
        <TarjetaGrafica key={key} titulo={`${title} (horas)`}>
          <Tabla filas={tablaParadas(key)} columnas={[{ key: "nombre", label: "Línea" }, { key: "horas", label: "Horas" }]} />
          <Grafica data={porLinea} bars={[{ key, label: "Horas" }]} />
          <div className="mb-2 mt-5 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[10px] font-black uppercase text-slate-600"><LocalizedText text={"Desglose por línea y equipo"} /></h4>
            <div className="flex flex-wrap items-center gap-3">
              {isLoadingStopDetails && (
                <span role="status" aria-live="polite" className="text-[10px] font-semibold text-slate-400">
                  <LocalizedText text={"Cargando paradas asociadas..."} />
                </span>
              )}
              <label className="flex items-center gap-2 text-[10px] font-black uppercase text-slate-500">
                <LocalizedText text={"Filtrar por línea"} />
                <select
                  value={lineaDesglose}
                  onChange={(event) => setLineaDesglose(event.target.value)}
                  className="h-8 rounded-full border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 pointer-events-auto"
                >
                  <option value="Todas"><LocalizedText text={"Todas las líneas"} /></option>
                  {LINEAS.map((linea) => <option key={linea} value={linea}>{linea}</option>)}
                </select>
              </label>
            </div>
          </div>
          <Tabla
            filas={equipment.map((row) => ({ nombre: row.nombre, horas: row.horas }))}
            columnas={[{ key: "nombre", label: "Línea · Equipo" }, { key: "horas", label: "Horas" }]}
            onRowClick={(index) => {
              const item = equipment[index];
              if (item) abrirDetalleParadas(item, getCategoriaDesglose(key));
            }}
          />
          {equipment.length > 0 && (
            <Grafica
              data={equipment.map(({ nombre, horas }) => ({ nombre, horas }))}
              bars={[{ key: "horas", label: "Horas" }]}
              height={300}
              onBarClick={(index) => {
                const item = equipment[index];
                if (item) abrirDetalleParadas(item, getCategoriaDesglose(key));
              }}
            />
          )}
        </TarjetaGrafica>
      ))}

      <TarjetaGrafica titulo="5. Paradas por fallas eléctricas y adecuaciones (horas)">
        <Tabla filas={porLinea.map((row) => ({ nombre: row.nombre, electrica: row.electrica, adecuaciones: row.adecuaciones }))} columnas={[{ key: "nombre", label: "Línea" }, { key: "electrica", label: "Fallas eléctricas (h)" }, { key: "adecuaciones", label: "Adecuaciones (h)" }]} />
        <Grafica data={porLinea} bars={[{ key: "electrica", label: "Fallas eléctricas" }, { key: "adecuaciones", label: "Adecuaciones" }]} />
      </TarjetaGrafica>

      <TarjetaGrafica titulo="6. Paradas por ausentismo (horas)">
        <Tabla filas={tablaParadas("ausentismo")} columnas={[{ key: "nombre", label: "Línea" }, { key: "horas", label: "Horas" }]} />
        <Grafica data={porLinea} bars={[{ key: "ausentismo", label: "Horas" }]} />
      </TarjetaGrafica>

      {([
        { key: "programadas", title: "7. Paradas programadas", equipment: tiposProgramados },
        { key: "servicios", title: "8. Paradas por servicios", equipment: tiposServicios },
      ] as const).map(({ key, title, equipment }) => (
        <TarjetaGrafica key={key} titulo={`${title} (horas)`}>
          <Tabla filas={tablaParadas(key)} columnas={[{ key: "nombre", label: "Línea" }, { key: "horas", label: "Horas" }]} />
          <Grafica data={porLinea} bars={[{ key, label: "Horas" }]} />
          <div className="mb-2 mt-5 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[10px] font-black uppercase text-slate-600"><LocalizedText text={"Desglose por tipo de parada"} /></h4>
            <div className="flex flex-wrap items-center gap-3">
              {isLoadingStopDetails && (
                <span role="status" aria-live="polite" className="text-[10px] font-semibold text-slate-400">
                  <LocalizedText text={"Cargando paradas asociadas..."} />
                </span>
              )}
              <label className="flex items-center gap-2 text-[10px] font-black uppercase text-slate-500">
                <LocalizedText text={"Filtrar por línea"} />
                <select
                  value={lineaDesglose}
                  onChange={(event) => setLineaDesglose(event.target.value)}
                  className="h-8 rounded-full border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 pointer-events-auto"
                >
                  <option value="Todas"><LocalizedText text={"Todas las líneas"} /></option>
                  {LINEAS.map((linea) => <option key={linea} value={linea}>{linea}</option>)}
                </select>
              </label>
            </div>
          </div>
          <Tabla
            filas={equipment.map((row) => ({ nombre: row.nombre, horas: row.horas }))}
            columnas={[{ key: "nombre", label: "Línea · Tipo de parada" }, { key: "horas", label: "Horas" }]}
            onRowClick={(index) => {
              const item = equipment[index];
              if (item) abrirDetalleParadas(item, getCategoriaDesglose(key));
            }}
          />
          {equipment.length > 0 && (
            <Grafica
              data={equipment.map(({ nombre, horas }) => ({ nombre, horas }))}
              bars={[{ key: "horas", label: "Horas" }]}
              height={300}
              onBarClick={(index) => {
                const item = equipment[index];
                if (item) abrirDetalleParadas(item, getCategoriaDesglose(key));
              }}
            />
          )}
        </TarjetaGrafica>
      ))}

      <Dialog open={paradaSeleccionada !== null} onOpenChange={(open) => {
        if (!open) {
          solicitudDetalle.current += 1;
          setParadaSeleccionada(null);
        }
      }}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle><LocalizedText text={"Paradas asociadas"} /></DialogTitle>
            <DialogDescription>
              {paradaSeleccionada && `${paradaSeleccionada.nombre} · ${
                paradaSeleccionada.categoria === "averia" ? "Avería (OT)" :
                  paradaSeleccionada.categoria === "operacional" ? "Parada operacional" :
                    paradaSeleccionada.categoria === "programada" ? "Parada programada" : "Parada por servicios"
              } · ${paradaSeleccionada.horas} h`}
            </DialogDescription>
          </DialogHeader>
          {paradaSeleccionada && (
            <div className="max-h-[62vh] space-y-3 overflow-y-auto pr-1">
              {paradaSeleccionada.cargando ? (
                <div role="status" aria-live="polite" className="flex items-center justify-center gap-3 rounded-xl border border-slate-200 p-8 text-sm font-bold text-slate-500">
                  <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                  <LocalizedText text={"Cargando paradas asociadas..."} />
                </div>
              ) : paradaSeleccionada.error ? (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">
                  {paradaSeleccionada.error}
                </p>
              ) : paradaSeleccionada.paradas.length === 0 ? (
                <p className="rounded-xl border border-slate-200 p-4 text-sm text-slate-500">
                  <LocalizedText text={"No se encontraron paradas asociadas."} />
                </p>
              ) : paradaSeleccionada.paradas.map((parada, index) => (
                <article key={`${String(parada.id ?? parada.fecha ?? "parada")}-${index}`} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                    <p><span className="font-bold text-slate-500"><LocalizedText text={"Fecha"} />:</span> {String(parada.fecha ?? "—")}</p>
                    <p><span className="font-bold text-slate-500"><LocalizedText text={"Turno"} />:</span> {String(parada.turno ?? "—")}</p>
                    <p><span className="font-bold text-slate-500"><LocalizedText text={"Tipo de parada"} />:</span> {String(parada.tipoParada ?? "—")}</p>
                    <p><span className="font-bold text-slate-500"><LocalizedText text={"Horario"} />:</span> {String(parada.inicioParada ?? "—")} – {String(parada.finParada ?? "—")}</p>
                    <p><span className="font-bold text-slate-500"><LocalizedText text={"Duración"} />:</span> {String(parada.totalMin ?? "0")} min</p>
                    <p><span className="font-bold text-slate-500"><LocalizedText text={"Orden"} />:</span> {String(parada.orden ?? "—")}</p>
                    <p><span className="font-bold text-slate-500"><LocalizedText text={"Motivo"} />:</span> {String(parada.falla ?? "—")}</p>
                    <p><span className="font-bold text-slate-500"><LocalizedText text={"Operador"} />:</span> {String(parada.operador ?? "—")}</p>
                    <p className="sm:col-span-2 lg:col-span-3"><span className="font-bold text-slate-500"><LocalizedText text={"Observaciones"} />:</span> {String(parada.observaciones ?? "—")}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
      </>
      )}
    </div>
  );
}
