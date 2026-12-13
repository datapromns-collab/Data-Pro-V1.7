"use client";

import React, { useState, useMemo, useEffect, useRef, useCallback, memo } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import { 
  Plus, 
  Trash2, 
  Printer, 
  GanttChartSquare,
  Gauge,
  Calculator as CalculatorIcon,
  ClipboardList,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Shield,
  ShieldCheck,
  User as UserIcon,
  BarChart3,
  CheckCircle2,
  Calendar as CalendarIcon,
  FlaskConical,
  ChevronLeft,
  ChevronRight,
  Box,
  ShoppingCart,
  Copy,
  Package,
  Factory,
  Truck,
  TrendingUp,
  Droplets,
  AlertTriangle,
  Activity,
  Wrench,
  Clock,
  Sun,
  Moon,
  CalendarDays,
  CalendarRange,
  RefreshCw,
  Pencil,
  Check,
  X,
  Save,
  Settings,
  CheckSquare,
  FileDown,
  FileSpreadsheet,
  FileText,
  Upload
} from 'lucide-react';
import { getLineSpeedsForDate, PRODUCT_LIST, SHIFT_SPLIT_HOUR, SHIFT_SPLIT_MINUTE, PRODUCTION_START_HOUR, weekMonthKey } from '@/lib/planner-utils';
import { useRemoteCollection } from '@/hooks/use-remote-collection';
import { useOrdenesSap } from '@/hooks/use-ordenes-sap';
import type { PurchasingSummaryPrintData } from '@/components/planner/PurchasingModule';
import { nuevaTabla, sumarTablas, type ProducidasTabla } from '@/lib/producidas-utils';
import { usePlannerStore, getWeekKey } from '@/hooks/use-planner-store';
import { getWeekDays } from '@/lib/planner-utils';
import { useAuthStore } from '@/hooks/use-auth-store';
import { usePermissionsStore } from '@/hooks/use-permissions-store';
import { LoginForm } from '@/components/auth/LoginForm';
import { MessagesCenter } from '@/components/planner/MessagesCenter';
import { NotificationAlert } from '@/components/NotificationAlert';
import { FcmManager } from '@/components/FcmManager';
import { Toaster } from '@/components/ui/toaster';
import { SidebarProvider, Sidebar, SidebarContent, SidebarMenu, SidebarMenuItem, SidebarMenuButton, SidebarTrigger, useSidebar } from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ProfileImageViewer } from '@/components/planner/ProfileImageViewer';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { WeeklyData } from '@/lib/json-db';
import { ScheduledTask } from '@/lib/types';
import type {
  ProductionProjectionReportInput,
  ProductionProjectionReportOutput,
} from '@/lib/production-projection-report-schema';
import { format, getDay, getISOWeek, getISOWeekYear, addDays, addMonths, subMonths, startOfWeek, startOfMonth, endOfMonth, eachDayOfInterval, startOfDay, endOfDay } from 'date-fns';
import { enUS, es, zhCN } from 'date-fns/locale';
import { LocalizedText, useLanguage } from '@/components/LanguageProvider';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const obtenerClaveSemanaISO = (fecha: Date) =>
  `${getISOWeekYear(fecha)}-W${String(getISOWeek(fecha)).padStart(2, '0')}`;
const obtenerInicioSemanaISO = (clave: string) => {
  const [anio, semana] = clave.split('-W').map(Number);
  const eneroCuatro = new Date(anio, 0, 4);
  return addDays(startOfWeek(eneroCuatro, { weekStartsOn: 1 }), (semana - 1) * 7);
};

const PRODUCTION_PROJECTION_LINES = Array.from({ length: 7 }, (_, index) => `linea-${index + 1}`);
type ProductionProjectionEntry = {
  id: string;
  effectiveDate: string;
  quantities: Record<string, number>;
};

function getEffectiveProductionProjectionForDate(entries: ProductionProjectionEntry[], date: string) {
  return entries.reduce<ProductionProjectionEntry | undefined>((latest, entry) => {
    if (
      typeof entry?.effectiveDate !== 'string' ||
      entry.effectiveDate > date ||
      (latest && latest.effectiveDate >= entry.effectiveDate)
    ) {
      return latest;
    }
    return entry;
  }, undefined);
}

function aggregateProjectionReportLines(
  lines: ProductionProjectionReportInput['line'][],
  lineLabel: string,
): ProductionProjectionReportInput['line'] {
  const dailyValues = lines[0]?.dailyValues.map((period, index) => ({
    date: period.date,
    dayLabel: period.dayLabel,
    plannedBoxes: lines.reduce((total, line) => total + (line.dailyValues[index]?.plannedBoxes ?? 0), 0),
    producedBoxes: lines.reduce((total, line) => total + (line.dailyValues[index]?.producedBoxes ?? 0), 0),
    projectionBoxes: lines.reduce((total, line) => total + (line.dailyValues[index]?.projectionBoxes ?? 0), 0),
  })) ?? [];

  return {
    line: lineLabel,
    plannedBoxes: Math.round(dailyValues.reduce((total, period) => total + period.plannedBoxes, 0)),
    producedBoxes: Math.round(dailyValues.reduce((total, period) => total + period.producedBoxes, 0)),
    projectionBoxes: Math.round(dailyValues.reduce((total, period) => total + period.projectionBoxes, 0)),
    dailyValues,
  };
}

function filterProjectionReportLineToPlannedDays(
  line: ProductionProjectionReportInput['line'],
): ProductionProjectionReportInput['line'] {
  const dailyValues = line.dailyValues.filter((day) => day.plannedBoxes > 0);
  return {
    ...line,
    plannedBoxes: Math.round(dailyValues.reduce((total, day) => total + day.plannedBoxes, 0)),
    producedBoxes: Math.round(dailyValues.reduce((total, day) => total + day.producedBoxes, 0)),
    projectionBoxes: Math.round(dailyValues.reduce((total, day) => total + day.projectionBoxes, 0)),
    dailyValues,
  };
}

function getScheduledHoursForProductionDate(
  tasks: ScheduledTask[],
  lineId: string,
  date: string,
): number {
  const dayStart = new Date(`${date}T07:00:00`);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);
  const intervals = tasks
    .filter((task) => task.lineId === lineId && task.quantity > 0)
    .map((task) => ({
      start: Math.max(new Date(task.startTime).getTime(), dayStart.getTime()),
      end: Math.min(new Date(task.endTime).getTime(), dayEnd.getTime()),
    }))
    .filter((interval) => Number.isFinite(interval.start) && Number.isFinite(interval.end) && interval.end > interval.start)
    .sort((left, right) => left.start - right.start);

  let totalMilliseconds = 0;
  let intervalStart = 0;
  let intervalEnd = 0;
  intervals.forEach((interval, index) => {
    if (index === 0) {
      intervalStart = interval.start;
      intervalEnd = interval.end;
    } else if (interval.start <= intervalEnd) {
      intervalEnd = Math.max(intervalEnd, interval.end);
    } else {
      totalMilliseconds += intervalEnd - intervalStart;
      intervalStart = interval.start;
      intervalEnd = interval.end;
    }
  });
  if (intervals.length > 0) totalMilliseconds += intervalEnd - intervalStart;

  return Math.min(totalMilliseconds / (60 * 60 * 1000), 24);
}

const lazyModule = <Props,>(loader: () => Promise<React.ComponentType<Props>>) =>
  dynamic<Props>(() => loader().then((Component) => ({ default: Component })), {
    loading: () => <div className="p-6 text-center text-xs font-bold text-slate-500"><LocalizedText text={"Cargando módulo..."} /></div>,
  });
const ProducidasTable = lazyModule(() => import('@/components/planner/ProducidasTable').then((module) => module.default));
const ProductionGantt = lazyModule(() => import('@/components/planner/ProductionGantt').then((module) => module.ProductionGantt));
const OrdenesSapModule = lazyModule(() => import('@/components/planner/OrdenesSapModule').then((module) => module.default));
const CorrelativoSelector = lazyModule(() => import('@/components/planner/OrdenesSapModule').then((module) => module.CorrelativoSelector));
const PlantaReporteResumen = lazyModule(() => import('@/components/planner/PlantaReporteResumen').then((module) => module.default));
const PlantaReporteTendencias = lazyModule(() => import('@/components/planner/PlantaReporteTendencias').then((module) => module.default));
const ConsumoAguaChart = lazyModule(() => import('@/components/planner/ConsumoAguaChart').then((module) => module.ConsumoAguaChart));
const LineSpeedsConfig = lazyModule(() => import('@/components/planner/LineSpeedsConfig').then((module) => module.LineSpeedsConfig));
const TaskDialog = lazyModule(() => import('@/components/planner/TaskDialog').then((module) => module.TaskDialog));
const Calculator = lazyModule(() => import('@/components/planner/Calculator').then((module) => module.Calculator));
const KeyboardShortcuts = lazyModule(() => import('@/components/planner/KeyboardShortcuts').then((module) => module.KeyboardShortcuts));
const RequirementSection = lazyModule(() => import('@/components/planner/RequirementSection').then((module) => module.RequirementSection));
const JarabesModule = lazyModule(() => import('@/components/planner/JarabesModule').then((module) => module.JarabesModule));
const ProcesosRechazosDesperdicios = lazyModule(() => import('@/components/planner/ProcesosRechazosDesperdicios').then((module) => module.ProcesosRechazosDesperdicios));
const ProcesosInventarioMateriaPrima = lazyModule(() => import('@/components/planner/ProcesosInventarioMateriaPrima').then((module) => module.ProcesosInventarioMateriaPrima));
const RequirementReport = lazyModule(() => import('@/components/planner/RequirementReport').then((module) => module.RequirementReport));
const CalculationReport = lazyModule(() => import('@/components/planner/CalculationReport').then((module) => module.CalculationReport));
const SummaryReport = lazyModule(() => import('@/components/planner/SummaryReport').then((module) => module.SummaryReport));
const DailyPlanSection = lazyModule(() => import('@/components/planner/DailyPlanSection').then((module) => module.DailyPlanSection));
const WeeklyPlanSection = lazyModule(() => import('@/components/planner/WeeklyPlanSection').then((module) => module.WeeklyPlanSection));
const SeguimientoProdtSection = lazyModule(() => import('@/components/planner/SeguimientoProdtSection').then((module) => module.SeguimientoProdtSection));
const PreparationSection = lazyModule(() => import('@/components/planner/PreparationSection').then((module) => module.PreparationSection));
const AdminReportTool = lazyModule(() => import('@/components/planner/AdminReportTool').then((module) => module.AdminReportTool));
const ProductionEntryDialog = lazyModule(() => import('@/components/planner/ProductionEntryDialog').then((module) => module.ProductionEntryDialog));
const MonthlyReport = lazyModule(() => import('@/components/planner/MonthlyReport').then((module) => module.MonthlyReport));
const WeeklySummaryReport = lazyModule(() => import('@/components/planner/WeeklySummaryReport').then((module) => module.WeeklySummaryReport));
const ComplianceReport = lazyModule(() => import('@/components/planner/ComplianceReport').then((module) => module.ComplianceReport));
const MonthlyComplianceReport = lazyModule(() => import('@/components/planner/MonthlyComplianceReport').then((module) => module.MonthlyComplianceReport));
const RecipeEditor = lazyModule(() => import('@/components/planner/RecipeEditor').then((module) => module.RecipeEditor));
const AdminDataEditor = lazyModule(() => import('@/components/planner/AdminDataEditor').then((module) => module.AdminDataEditor));
const FormulaCatalog = lazyModule(() => import('@/components/planner/FormulaCatalog').then((module) => module.FormulaCatalog));
const ProduccionModule = dynamic(() => import('@/components/planner/ProduccionModule'));
const LogisticaModule = lazyModule(() => import('@/components/planner/LogisticaModule').then((module) => module.LogisticaModule));
const SeguimientoPanel = dynamic(() => import('@/components/planner/SeguimientoPanel'));
const PackagingRecipeEditor = lazyModule(() => import('@/components/planner/PackagingRecipeEditor').then((module) => module.PackagingRecipeEditor));
const RawMaterialModule = lazyModule(() => import('@/components/planner/RawMaterialModule').then((module) => module.RawMaterialModule));
const RawMaterialReport = lazyModule(() => import('@/components/planner/RawMaterialReport').then((module) => module.RawMaterialReport));
const DailyRawMaterialReport = lazyModule(() => import('@/components/planner/DailyRawMaterialReport').then((module) => module.DailyRawMaterialReport));
const PurchasingModule = lazyModule(() => import('@/components/planner/PurchasingModule').then((module) => module.PurchasingModule));
const PurchasingRequirementReport = lazyModule(() => import('@/components/planner/PurchasingRequirementReport').then((module) => module.PurchasingRequirementReport));
const PurchasingSalesProjectionReport = lazyModule(() => import('@/components/planner/PurchasingSalesProjectionReport').then((module) => module.PurchasingSalesProjectionReport));
const InventoryReport = lazyModule(() => import('@/components/planner/InventoryReport').then((module) => module.InventoryReport));
const PlanProduccionReport = lazyModule(() => import('@/components/planner/PlanProduccionReport').then((module) => module.PlanProduccionReport));
const RequisicionReport = lazyModule(() => import('@/components/planner/RequisicionReport').then((module) => module.RequisicionReport));
const MttoModule = dynamic(() => import('@/components/planner/MttoModule'));
const CalidadModule = dynamic(() => import('@/components/planner/CalidadModule'));
const ReportesModule = lazyModule(() => import('@/components/planner/ReportesModule').then((module) => module.ReportesModule));
const PermisosModule = lazyModule(() => import('@/components/planner/PermisosModule').then((module) => module.PermisosModule));
const VentasModule = lazyModule(() => import('@/components/planner/VentasModule').then((module) => module.VentasModule));

const LINES = ["Línea 1", "Línea 2", "Línea 3", "Línea 4", "Línea 5", "Línea 6", "Línea 7", "Línea 8"];
const PLANNING_TABS = [
  'gantt',
  'daily',
  'plan-semana',
  'seguimiento-prodt',
  'preparation',
  'requirement',
  'speeds',
  'calculator',
] as const;

const CONSUMO_UBB_FLAVORS = [
  'GLUP COLA',
  'GLUP FRESH',
  'GLUP UVA',
  'GLUP PIÑA',
  'GLUP NARANJA',
  'GLUP KOLITA',
  'GLUP MANZANA VERDE',
  'GLUP PONCHE',
  'GLUP CHICLE',
  'GLUP PIÑA PARCHITA',
  'GLUP MANZANA ROJA',
  'JUSTY NARANJA',
  'JUSTY DURAZNO',
  'JUSTY MANDARINA',
  'JUSTY SANDIA',
  'JUSTY LIMON',
  'JUSTY TAMARINDO',
  'VITA TEA DURAZNO',
  'VITA TEA LIMON',
] as const;

type ConsumoLineaRow = {
  sourcePrepKey?: string;
  fechaFiltro?: string;
  fecha: string;
  dia: string;
  turno: '' | 'Diurno' | 'Nocturno';
  tanque: string;
  sabor: string;
  horaInicio: string;
  ubbInicial: string;
  volInicialTanque: string;
  ubbFinal?: string;
  volFinalTanque?: string;
  enviarALinea?: number;
};

type SelectedLineaRow =
  | { id: string; type: 'glup' | 'justy' }
  | { type: 'consumo'; linea: number; rowIndex: number };

const dividirVolumenPorUbb = (volumen: string, ubb: string) => {
  const volumenNumero = Number(volumen.replace(',', '.'));
  const ubbNumero = Number(ubb.replace(',', '.'));
  if (!volumen.trim() || !ubb.trim() || !Number.isFinite(volumenNumero) || !Number.isFinite(ubbNumero) || ubbNumero === 0) return '';
  return (volumenNumero / ubbNumero).toLocaleString('es-VE', { maximumFractionDigits: 2 });
};

const calcularConsumo = (inicial: string, final: string) => {
  if (!inicial.trim() || !final.trim()) return '';
  const inicialNumero = Number(inicial.replace(',', '.'));
  const finalNumero = Number(final.replace(',', '.'));
  if (!Number.isFinite(inicialNumero) || !Number.isFinite(finalNumero)) return '';
  return (inicialNumero - finalNumero).toLocaleString('es-VE', { maximumFractionDigits: 2 });
};

const parseNumeroConsumo = (value: string) => {
  const parsed = Number(value.trim().replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
};

const normalizarSaborConsumoUbb = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleUpperCase('es');

const normalizarHora = (valor: string): string => {
  if (!valor) return '';
  const s = String(valor).trim();
  const soloDigitos = s.replace(/[^0-9]/g, '');

  if (soloDigitos.length >= 4) {
    const hh = Math.min(Math.max(parseInt(soloDigitos.slice(0, 2), 10), 0), 23);
    const mm = Math.min(Math.max(parseInt(soloDigitos.slice(2, 4), 10), 0), 59);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  if (soloDigitos.length === 3) {
    const hh = Math.min(Math.max(parseInt(soloDigitos.slice(0, 2), 10), 0), 23);
    const mm = Math.min(Math.max(parseInt(soloDigitos.slice(2), 10), 0), 59);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  const extraerDeFecha = (str: string): string | null => {
    const match = str.match(/(\d{1,2})[:\s](\d{1,2})(?::(\d{1,2}))?/);
    if (match) {
      let h = Math.min(Math.max(parseInt(match[1], 10), 0), 23);
      const m = Math.min(Math.max(parseInt(match[2], 10), 0), 59);
      const ampm = str.match(/\s*(am|pm|a\.m\.|p\.m\.)\s*$/i);
      if (ampm) {
        const isPm = /p/i.test(ampm[1]);
        if (isPm && h < 12) h += 12;
        if (!isPm && h === 12) h = 0;
      }
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
    return null;
  };

  const desdeFecha = extraerDeFecha(s);
  if (desdeFecha) return desdeFecha;

  if (soloDigitos.length <= 2) {
    const h = Math.min(Math.max(parseInt(soloDigitos, 10), 0), 23);
    return String(h).padStart(2, '0');
  }

  return '';
};

const onChangeHora = (setter: (val: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
  const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
  setter(digits.length >= 3 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits);
};

const hora = (valor: string): string => {
  if (!valor) return '';
  return normalizarHora(String(valor));
};

const diferenciaMinutos = (inicio: string, fin: string): number | null => {
  const a = normalizarHora(inicio || '');
  const b = normalizarHora(fin || '');
  if (!a || !b) return null;
  const [h1, m1] = a.split(':').map(Number);
  const [h2, m2] = b.split(':').map(Number);
  const diff = (h2 * 60 + m2) - (h1 * 60 + m1);
  if (diff < 0) return null;
  return diff;
};

const parseFecha = (fecha: string): Date | null => {
  if (!fecha) return null;
  const partes = String(fecha).split('-').map(Number);
  if (partes.length !== 3 || partes.some((p) => isNaN(p))) return null;
  const [y, mo, d] = partes;
  const date = new Date(y, mo - 1, d);
  return isNaN(date.getTime()) ? null : date;
};

const formatearFecha = (fecha: string): string => {
  const date = parseFecha(fecha);
  if (!date) return fecha || '';
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}/${date.getFullYear()}`;
};

const diasEntre = (fechaInicio: string, fechaFin: string): number | null => {
  const a = parseFecha(fechaInicio);
  const b = parseFecha(fechaFin);
  if (!a || !b) return null;
  const diffMs = b.getTime() - a.getTime();
  return Math.round(diffMs / 86400000);
};

const minutosTranscurridos = (fechaInicio: string, horaInicio: string, fechaFin: string, horaFin: string): number | null => {
  if (!horaInicio || !horaFin) return null;
  const hInicio = normalizarHora(horaInicio);
  const hFin = normalizarHora(horaFin);
  if (!hInicio || !hFin) return null;
  const [hi, mi] = hInicio.split(':').map(Number);
  const [hf, mf] = hFin.split(':').map(Number);
  let diff = (hf * 60 + mf) - (hi * 60 + mi);
  const dias = diasEntre(fechaInicio, fechaFin);
  if (dias === null) return diff < 0 ? null : diff;
  if (dias < 0) return null;
  if (dias > 0) diff += dias * 1440;
  else if (diff < 0) return null;
  return diff;
};

const tiempoTranscurrido = (fechaInicio: string, horaInicio: string, fechaFin: string, horaFin: string): string => {
  const diff = minutosTranscurridos(fechaInicio, horaInicio, fechaFin, horaFin);
  return diff === null ? '' : minutosAHorasDecimal(diff);
};

const PARADA_OPCIONES = ["si", "no"];
const MTTO_OPCIONES = ["preventivo", "correctivo", "predictivo", "correctivo planificado", "sin especificar"];
const FALLA_OPCIONES = ["electrica", "electronica", "neumatica", "mecanica", "operativa", "material", "instrumentacion", "multiple", "programable"];

const TIPOS_PARADA = ["MECÁNICO", "ELÉCTRICO", "PROCESO", "CAMBIO DE PRODUCTO", "CAMBIO DE FORMATO", "MANTENIMIENTO PREVENTIVO", "FALLA DE MATERIA PRIMA"];
const TIPOS_PARADA_INFORME_OPERACIONAL = ["PROGRAMADA", "AVERÍA", "OPERACIONAL", "AUSENTISMO", "FALLA DE E/E", "ADECUACIONES", "SALA DE MÁQUINAS", "SALA DE JARABE", "PTAB", "INSUMOS", "CALIDAD"];
const EQUIPO_ACTIVO_POR_TIPO = new Set(["AVERÍA", "OPERACIONAL", "INSUMOS"]);
const ZONAS = ["Llenado", "Etiquetado", "Empaque", "Preforma", "Soplado", "Lavado CIP", "Almacén", "General"];
const EQUIPOS = ["Llenadora", "Etiquetadora", "Empacadora", "Sopladora", "CIP", "Tanque CIP", "Transportador", "Montacargas"];
const EQUIPOS_INFORME_OPERACIONAL = ["CHILLER", "SOPLADORA", "TRANSPORTADOR AÉREO", "MIXER", "LLENADORA", "TAPADORA", "SECADOR DE BOTELLAS", "ETIQUETADORA", "CODIFICADOR", "TRANSPORTADOR DE BOTELLAS", "ENFARDADORA", "TRANSPORTADOR DE CAJAS", "PALETIZADORA", "ENVOLVEDORA", "GENERADORES"];
const TURNOS_INFORME_OPERACIONAL = ["DIURNO", "NOCTURNO"];

const mockOrdenesTrabajo: any[] = [
  {
    id: 1,
    fechaOrden: '2026-06-29',
    orden: 'WO-2026-001',
    fechaEmision: '2026-06-29',
    semana: 26,
    turno: 'T1',
    solicitante: 'Juan Carlos',
    linea: 'Línea 1',
    maquina: 'Llenadora',
    aviso: 'AV-001',
    fechaParada: '2026-06-29',
    inicioMtto: '08:00',
    finMtto: '10:30',
    inicioParada: '07:45',
    finParada: '10:45',
    tMtto: '150',
    tipoParada: 'MECÁNICO',
    mtto: 'CORRECTIVO',
    falla: 'Fuga en sellos',
    mttoEsp: 'MTTO',
    descripcionFalla: 'Fuga de producto en sellos de la llenadora',
    descripcionAccion: 'Cambio de sellos y ajuste de presión',
    observaciones: 'Realizado por equipo de mantenimiento',
  },
  {
    id: 2,
    fechaOrden: '2026-06-29',
    orden: 'WO-2026-002',
    fechaEmision: '2026-06-29',
    semana: 26,
    turno: 'T2',
    solicitante: 'María González',
    linea: 'Línea 3',
    maquina: 'Etiquetadora',
    aviso: 'AV-002',
    fechaParada: '2026-06-29',
    inicioMtto: '14:00',
    finMtto: '15:00',
    inicioParada: '13:50',
    finParada: '15:10',
    tMtto: '80',
    tipoParada: 'ELÉCTRICO',
    mtto: 'CORRECTIVO',
    falla: 'Falla sensor',
    mttoEsp: 'MTTO',
    descripcionFalla: 'Sensor de etiqueta no detecta',
    descripcionAccion: 'Reemplazo de sensor y calibración',
    observaciones: 'Queda pendiente verificación',
  },
];

export default function PlannerPage() {
  const { language, setLanguage, translate } = useLanguage();
  const translateUI = translate;
  const dateLocale = language === 'en' ? enUS : language === 'zh' ? zhCN : es;
  const [activeModule, setActiveModule] = useState('planning');
  const [activeTab, setActiveTab] = useState('gantt');
  const [informeSubTab, setInformeSubTab] = useState<'proyeccion' | 'informe-proyeccion' | 'mensual' | 'global-planta'>('proyeccion');
  const [globalPlantaSubTab, setGlobalPlantaSubTab] = useState<'semanal' | 'mensual'>('semanal');
  const [productionProjectionDate, setProductionProjectionDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [productionProjectionDraft, setProductionProjectionDraft] = useState<Record<string, string>>({});
  const [productionProjectionDirty, setProductionProjectionDirty] = useState(false);
  const [productionProjectionValidationError, setProductionProjectionValidationError] = useState('');
  const [projectionReportWeekStart, setProjectionReportWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [projectionReportMonth, setProjectionReportMonth] = useState(() => format(new Date(), 'yyyy-MM'));
  const [selectedProjectionReportLine, setSelectedProjectionReportLine] = useState('linea-1');
  const [projectionReportResult, setProjectionReportResult] = useState<ProductionProjectionReportOutput | null>(null);
  const [projectionReportResultInput, setProjectionReportResultInput] = useState<{
    periodLabel: string;
    periodType: 'day' | 'week';
    line: ProductionProjectionReportInput['line'];
  } | null>(null);
  const [projectionReportError, setProjectionReportError] = useState('');
  const [isGeneratingProjectionReport, setIsGeneratingProjectionReport] = useState(false);
  const [isDownloadingProjectionReport, setIsDownloadingProjectionReport] = useState(false);
  const [insumosSubTab, setInsumosSubTab] = useState('co2');
  const [procesosSubTab, setProcesosSubTab] = useState('ptab');
  const [ptabTab, setPtabTab] = useState<'agua' | 'insumos' | 'r-semanal' | 'r-mensual'>('agua');
  const [salaJarabeSubTab, setSalaJarabeSubTab] = useState<'preparacion' | 'consumo-lineas' | 'consumo-litros' | 'consumo-ubb' | 'resumen'>('preparacion');
  const { 
    tasks, 
    weekStartDate, 
    weeklyData,
    lineSpeeds,
    lineSpeedHistory,
    realProduction,
    customRecipes,
    customPackagingRecipes,
    rawMaterialStock,
    manualUBB,
    initialUBBTanks,
    finalUBBTanks,
    initialUBBTanksDaily,
    finalUBBTanksDaily,
    salesProjection,
    finishedProductInventory,
    logisticsInventory,
    plantInventory,
    productionPlan,
    salesProjectionAW,
    finishedProductInventoryAW,
    logisticsInventoryAW,
    plantInventoryAW,
    productionPlanAW,
    updateProductionPlan,
    setWeekStartDate, 
    addTask, 
    updateTask, 
    removeTask, 
    clearAll, 
    saveLineSpeedsForDate,
    updateRealProduction,
    updateRecipe,
    removeMaterialFromRecipe,
    updatePackagingRecipe,
    removeMaterialFromPackagingRecipe,
    updateRawMaterialStock,
    updateRawMaterialReception,
    updateRawMaterialDailyPhysical,
    updateRawMaterialDailyInitial,
    updateRawMaterialDailyFinal,
    updateManualUBB,
    updateInitialUBBTanks,
     updateFinalUBBTanks,
     updateInitialUBBTanksDaily,
     updateFinalUBBTanksDaily,
     isLoaded: plannerLoaded,
     refreshFromServer,
     saveError: plannerSaveError,
     clearSaveError: clearPlannerSaveError,
     retrySave: retryPlannerSave
   } = usePlannerStore();

  const {
    user,
    isLoaded: authLoaded,
    isAdmin,
    isDemon,
    isRestrictedInventory,
    isInventory,
    isJarabes,
    login,
    logout
  } = useAuthStore();
  const [isDarkMode, setIsDarkMode] = useState(false);

  useEffect(() => {
    const preferenceKey = `data-pro-theme:${user?.id ?? 'guest'}`;
    try {
      const enabled = window.localStorage.getItem(preferenceKey) === 'dark';
      setIsDarkMode(enabled);
      document.documentElement.classList.toggle('dark', enabled);
    } catch (error) {
      console.error('[Theme] No se pudo cargar la preferencia de apariencia', error);
    }
  }, [user?.id]);

  const toggleDarkMode = () => {
    const enabled = !isDarkMode;
    setIsDarkMode(enabled);
    document.documentElement.classList.toggle('dark', enabled);
    try {
      window.localStorage.setItem(`data-pro-theme:${user?.id ?? 'guest'}`, enabled ? 'dark' : 'light');
    } catch (error) {
      console.error('[Theme] No se pudo guardar la preferencia de apariencia', error);
    }
  };

  const {
    permissions,
    isLoaded: permissionsLoaded,
    hasAccess,
    hasManagementAccess,
    hasReadOnlyModule,
    getModuleLevel,
    getPermissionLevel,
    canSendMessages,
    allModules
  } = usePermissionsStore();

  const { ordenes, isLoaded: ordenesSapLoaded, loadError: ordenesSapLoadError } = useOrdenesSap();
  const mttoCo2Consumption = useRemoteCollection<Record<string, string>>(
    'mtto-co2-consumption',
    {},
    undefined,
    activeModule === 'mtto' || (activeModule === 'insumos' && insumosSubTab === 'co2'),
  );
  const getMttoCo2ConsumptionForDate = (fechaStr: string): number =>
    Array.from({ length: 6 }, (_, index) => {
      const value = mttoCo2Consumption.data[`${fechaStr}-tank-${index + 1}`] || '';
      const parsed = Number(value.replace(',', '.'));
      return Number.isFinite(parsed) ? parsed : 0;
    }).reduce((total, value) => total + value, 0);

  const realProductionAuto = useMemo(() => {
    const result: Record<string, Record<string, Record<string, number>>> = {};
    ordenes.forEach((orden) => {
      const lineId = String(orden.linea);
      orden.dias.forEach((dia) => {
        const dateKey = dia.fechaInicio;
        const total =
          (Number(dia.cajas1) || 0) +
          (Number(dia.cajas2) || 0) +
          (Number(dia.cajas3) || 0) +
          (Number(dia.cajas4) || 0);
        if (total <= 0 || !dateKey) return;
        if (!result[lineId]) result[lineId] = {};
        if (!result[lineId][orden.sabor]) result[lineId][orden.sabor] = {};
        result[lineId][orden.sabor][dateKey] =
          (result[lineId][orden.sabor][dateKey] || 0) + total;
      });
    });
    return result;
  }, [ordenes]);

  const { toast } = useToast();

  const toMin = (t: string) => {
    if (!t) return null;
    const [h, m] = t.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  };

  const seSolapan = (aInicio: string, aFin: string, bInicio: string, bFin: string) => {
    const ai = toMin(aInicio);
    const af = toMin(aFin);
    const bi = toMin(bInicio);
    const bf = toMin(bFin);
    if (ai === null || af === null || bi === null || bf === null) return false;
    return ai < bf && af > bi;
  };

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isPlantaDialogOpen, setIsPlantaDialogOpen] = useState(false);
  const [plantaWeekStartDate, setPlantaWeekStartDate] = useState(() => {
    const d = new Date();
    const jan4 = new Date(d.getFullYear(), 0, 4);
    const start = startOfWeek(jan4, { weekStartsOn: 1 });
    const diff = Math.floor((d.getTime() - start.getTime()) / (7 * 24 * 60 * 60 * 1000));
    return addDays(start, diff * 7);
  });

  const plantaWeekQuery = useMemo(() => {
    const plantaWeekStart = new Date(plantaWeekStartDate);
    plantaWeekStart.setHours(0, 0, 0, 0);
    const plantaWeekEnd = new Date(plantaWeekStart);
    plantaWeekEnd.setDate(plantaWeekEnd.getDate() + 6);
    plantaWeekEnd.setHours(23, 59, 59, 999);
    return {
      startDate: format(plantaWeekStart, 'yyyy-MM-dd'),
      endDate: format(plantaWeekEnd, 'yyyy-MM-dd'),
    };
  }, [plantaWeekStartDate]);

  const informesOperacionalesStore = useRemoteCollection<any[]>(
    'planta-informes-operacionales',
    [],
    plantaWeekQuery,
    activeModule === 'planta' && activeTab === 'paradas-lineas',
  );
  const ordenesTrabajoStore = useRemoteCollection<any[]>(
    'planta-ordenes-trabajo',
    [],
    plantaWeekQuery,
    activeModule === 'planta' && activeTab === 'paradas-lineas',
  );
  const ciclosDiasStore = useRemoteCollection<Record<string, boolean>>(
    'planta-ciclos-dias',
    {},
    undefined,
    activeModule === 'planta' && (activeTab === 'ciclos' || activeTab === 'paradas-lineas'),
  );
  const productionProjectionStore = useRemoteCollection<ProductionProjectionEntry[]>(
    'management-production-projection',
    [],
    undefined,
    activeModule === 'management' && activeTab === 'projection-report',
  );
  const effectiveProductionProjection = useMemo(
    () => getEffectiveProductionProjectionForDate(productionProjectionStore.data, productionProjectionDate),
    [productionProjectionDate, productionProjectionStore.data],
  );
  useEffect(() => {
    if (!productionProjectionStore.isLoaded || productionProjectionDirty) return;
    const quantities = effectiveProductionProjection?.quantities ?? {};
    setProductionProjectionDraft(Object.fromEntries(
      PRODUCTION_PROJECTION_LINES.map((line) => [
        line,
        typeof quantities[line] === 'number' ? String(quantities[line]) : '',
      ]),
    ));
  }, [effectiveProductionProjection, productionProjectionDirty, productionProjectionStore.isLoaded]);
  const saveProductionProjection = () => {
    if (!productionProjectionDate) {
      setProductionProjectionValidationError('Selecciona una fecha para guardar la proyección.');
      return;
    }
    const quantities: Record<string, number> = {};
    for (const line of PRODUCTION_PROJECTION_LINES) {
      const rawValue = productionProjectionDraft[line] ?? '';
      const value = Number(rawValue);
      if (!rawValue.trim() || !Number.isFinite(value) || value < 0) {
        setProductionProjectionValidationError('Ingresa una cantidad válida y no negativa para cada línea.');
        return;
      }
      quantities[line] = value;
    }
    productionProjectionStore.upsertItems([{
      id: productionProjectionDate,
      effectiveDate: productionProjectionDate,
      quantities,
    }]);
    setProductionProjectionDirty(false);
    setProductionProjectionValidationError('');
  };
  const informesOperacionales = informesOperacionalesStore.data;
  const upsertInformesOperacionales = informesOperacionalesStore.upsertItems;
  const setInformesOperacionalesLocal = informesOperacionalesStore.setDataLocal;
  const removeInformeOperacional = informesOperacionalesStore.removeItem;
  const ordenesTrabajo = ordenesTrabajoStore.data;
  const setOrdenesTrabajo = ordenesTrabajoStore.setData;
  const upsertOrdenesTrabajo = ordenesTrabajoStore.upsertItems;
  const ciclosDias = ciclosDiasStore.data;
  const informesLoading = informesOperacionalesStore.isLoading;
  const ordenesLoading = ordenesTrabajoStore.isLoading;
  const canWriteOperationalReports = Boolean(
    user && (isAdmin || getPermissionLevel(user.id, 'planta', 'line-stops.operational-reports') === 'write'),
  );
  const isCicloDateBlocked = (date: string, existingDate?: string) =>
    Boolean(date && ciclosDias?.[date] === true && date !== existingDate);
  const canEditPendingWorkOrders = Boolean(
    user && (isAdmin || getPermissionLevel(user.id, 'planta', 'line-stops.work-orders.edit-pending') === 'write'),
  );
  const migracionPlantaHechaRef = useRef(false);
  const informesOperacionalesRef = useRef<any[]>([]);
  informesOperacionalesRef.current = informesOperacionales;

  useEffect(() => {
    if (migracionPlantaHechaRef.current) return;
    if (!permissionsLoaded || !user) return;
    if (
      !informesOperacionalesStore.isLoaded ||
      informesOperacionalesStore.isLoading ||
      informesOperacionalesStore.loadError ||
      !ordenesTrabajoStore.isLoaded ||
      ordenesTrabajoStore.isLoading ||
      ordenesTrabajoStore.loadError
    ) return;
    migracionPlantaHechaRef.current = true;
    const migrarInformes = (ns: string) => {
      if (!canWriteOperationalReports) return;
      try {
        const raw = localStorage.getItem(ns);
        if (!raw) return;
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length > 0 && informesOperacionalesRef.current.length === 0) {
          informesOperacionalesStore.setData(arr);
        }
        localStorage.removeItem(ns);
      } catch {
        // ignore
      }
    };
    migrarInformes('planta-informes-operacionales');
    if (canWriteOperationalReports) {
      informesOperacionalesStore.setData((prev) => {
        let changed = false;
        const next = prev.map((r: any) => {
          if (r.usuario !== 'Produccion') return r;
          changed = true;
          return { ...r, usuario: 'Ronald Valera' };
        });
        return changed ? next : prev;
      });
    }
  }, [informesOperacionalesStore, ordenesTrabajoStore, permissionsLoaded, user]);

   useEffect(() => {
     if (
       !informesOperacionalesStore.isLoaded ||
       informesOperacionalesStore.isLoading ||
       informesOperacionalesStore.loadError
     ) return;
     const informes = informesOperacionalesStore.data || [];
     const vistos = new Set<string>();
     const limpios = informes.filter((r: any) => {
       const key = String(r.id ?? `${r.fecha}|${r.linea}|${r.equipo}|${r.inicioParada}|${r.finParada}|${r.turno}|${r.tipoParada}|${r.falla}|${r.observaciones}|${r.usuario}`);
       if (vistos.has(key)) return false;
       vistos.add(key);
       return true;
     });
     if (canWriteOperationalReports && limpios.length !== informes.length) {
       console.warn('[DEDUP] informes operacionales duplicados detectados', informes.length, '->', limpios.length);
       informesOperacionalesStore.setData(limpios);
     }
   }, [canWriteOperationalReports, informesOperacionalesStore.data, informesOperacionalesStore.isLoaded, informesOperacionalesStore.isLoading, informesOperacionalesStore.loadError, informesOperacionalesStore.setData]);

   useEffect(() => {
     if (
       !ordenesTrabajoStore.isLoaded ||
       ordenesTrabajoStore.isLoading ||
       ordenesTrabajoStore.loadError
     ) return;
     const ordenes = ordenesTrabajoStore.data || [];
     const vistos = new Set<string>();
     const limpios = ordenes.filter((o: any) => {
       const key = `${o.orden}|${o.fechaOrden}`;
       if (vistos.has(key)) return false;
       vistos.add(key);
       return true;
     });
     if (canEditPendingWorkOrders && limpios.length !== ordenes.length) {
       ordenesTrabajoStore.setData(limpios);
     }
   }, [canEditPendingWorkOrders, ordenesTrabajoStore.data, ordenesTrabajoStore.isLoaded, ordenesTrabajoStore.isLoading, ordenesTrabajoStore.loadError, ordenesTrabajoStore.setData]);

  const informesPrevRef = useRef<any[] | null>(null);
  const informesPrevQueryKeyRef = useRef(JSON.stringify(plantaWeekQuery));
  const informesAwaitingQueryLoadRef = useRef(false);

  useEffect(() => {
    if (
      activeModule !== 'planta' ||
      activeTab !== 'paradas-lineas' ||
      !informesOperacionalesStore.isLoaded ||
      informesOperacionalesStore.isLoading ||
      informesOperacionalesStore.loadError ||
      !ordenesTrabajoStore.isLoaded ||
      ordenesTrabajoStore.isLoading ||
      ordenesTrabajoStore.loadError ||
      !canEditPendingWorkOrders
    ) return;

    const curr = informesOperacionalesStore.data || [];
    const queryKey = JSON.stringify(plantaWeekQuery);
    if (informesPrevQueryKeyRef.current !== queryKey) {
      informesPrevQueryKeyRef.current = queryKey;
      informesAwaitingQueryLoadRef.current = true;
      return;
    }
    if (informesAwaitingQueryLoadRef.current) {
      informesPrevRef.current = curr;
      informesAwaitingQueryLoadRef.current = false;
      return;
    }
    const prev = informesPrevRef.current;

    if (prev === null) {
      informesPrevRef.current = curr;
      return;
    }
    if (prev === curr) return;

    informesPrevRef.current = curr;
    const camposSincronizados = [
      'fecha', 'semana', 'orden', 'turno', 'solicitante', 'linea', 'equipo', 'aviso',
      'inicioMtto', 'finMtto', 'inicioParada', 'finParada', 'totalMin', 'tipoParada',
      'mtto', 'falla', 'mttoEsp', 'descripcionFalla', 'descripcionAccion',
      'observaciones', 'usuario',
    ];
    const getInformeKey = (r: any) => String(r.id ?? `${r.fecha}|${r.linea}|${r.equipo}|${r.inicioParada}|${r.finParada}|${r.turno}|${r.tipoParada}|${r.falla}|${r.observaciones}|${r.usuario}`);
    const informesPreviosPorId = new Map(prev.map((r: any) => [getInformeKey(r), r]));
    const informesConCambios = curr.filter((r: any) => {
      const previo = informesPreviosPorId.get(getInformeKey(r));
      return !previo || camposSincronizados.some((campo) => !Object.is(previo[campo], r[campo]));
    });
    if (informesConCambios.length === 0) return;

    const ordenes = ordenesTrabajoStore.data || [];
    const ordenesExistentes = new Set(ordenes.map((o: any) => `${o.orden}|${o.fechaOrden}`));

    const nuevasOrdenes = informesConCambios
      .filter((r: any) => r.orden && String(r.orden).trim() !== '' && !ordenesExistentes.has(`${r.orden}|${r.fecha}`))
      .map((r: any) => ({
        id: Date.now() + Math.random(),
        fechaOrden: r.fecha || format(new Date(), 'yyyy-MM-dd'),
        orden: r.orden || '',
        fechaEmision: r.fecha || format(new Date(), 'yyyy-MM-dd'),
        semana: r.semana || '',
        turno: r.turno || 'DIURNO',
        solicitante: '',
        linea: r.linea || 'Línea 1',
        maquina: r.equipo || '',
        aviso: '',
        fechaParada: r.fecha || format(new Date(), 'yyyy-MM-dd'),
        inicioMtto: '',
        finMtto: '',
        inicioParada: r.inicioParada || '',
        finParada: r.finParada || '',
        tMtto: r.totalMin || '',
        tipoParada: r.tipoParada || 'PROGRAMADA',
        mtto: '',
        falla: r.falla || '',
        mttoEsp: '',
        descripcionFalla: '',
        descripcionAccion: '',
        observaciones: r.observaciones || '',
        bloqueado: false,
        usuario: r.usuario || '',
      }));

    if (nuevasOrdenes.length > 0) {
      setOrdenesTrabajo((prev) => {
        const combined = [...prev, ...nuevasOrdenes];
        const vistos = new Set<string>();
        const limpios = combined.filter((o: any) => {
          const key = `${o.orden}|${o.fechaOrden}`;
          if (vistos.has(key)) return false;
          vistos.add(key);
          return true;
        });
        return limpios;
      });
    }

    const actualizadas = informesConCambios
      .filter((r: any) => r.orden && String(r.orden).trim() !== '')
      .map((r: any) => {
        const idx = ordenes.findIndex((o: any) => o.orden === r.orden && o.fechaOrden === r.fecha);
        if (idx >= 0) {
          const updated = {
            fechaOrden: r.fecha || ordenes[idx].fechaOrden,
            orden: r.orden || ordenes[idx].orden,
            fechaEmision: r.fecha || ordenes[idx].fechaEmision,
            semana: r.semana || ordenes[idx].semana,
            turno: r.turno || ordenes[idx].turno,
            solicitante: r.solicitante || ordenes[idx].solicitante,
            linea: r.linea || ordenes[idx].linea,
            maquina: r.equipo || ordenes[idx].maquina,
            aviso: r.aviso || ordenes[idx].aviso,
            fechaParada: r.fecha || ordenes[idx].fechaParada,
            inicioMtto: r.inicioMtto || ordenes[idx].inicioMtto,
            finMtto: r.finMtto || ordenes[idx].finMtto,
            inicioParada: r.inicioParada,
            finParada: r.finParada || ordenes[idx].finParada,
            tMtto: r.totalMin || ordenes[idx].tMtto,
            tipoParada: r.tipoParada || ordenes[idx].tipoParada,
            mtto: r.mtto || ordenes[idx].mtto,
            falla: r.falla || ordenes[idx].falla,
            mttoEsp: r.mttoEsp || ordenes[idx].mttoEsp,
            descripcionFalla: r.descripcionFalla || ordenes[idx].descripcionFalla,
            descripcionAccion: r.descripcionAccion || ordenes[idx].descripcionAccion,
            observaciones: r.observaciones || ordenes[idx].observaciones,
            usuario: r.usuario || ordenes[idx].usuario,
          };
          if (Object.keys(updated).every((key) => Object.is(ordenes[idx][key], updated[key as keyof typeof updated]))) {
            return null;
          }
          return { idx, updated };
        }
        return null;
      })
      .filter(Boolean);

    if (actualizadas.length > 0) {
      setOrdenesTrabajo((prev) => {
        const next = [...prev];
        actualizadas.forEach(({ idx, updated }: any) => {
          if (idx >= 0 && idx < next.length) {
            next[idx] = { ...next[idx], ...updated };
          }
        });
        return next;
      });
    }
  }, [activeModule, activeTab, canEditPendingWorkOrders, informesOperacionalesStore.data, informesOperacionalesStore.isLoaded, informesOperacionalesStore.isLoading, informesOperacionalesStore.loadError, ordenesTrabajoStore.data, ordenesTrabajoStore.isLoaded, ordenesTrabajoStore.isLoading, ordenesTrabajoStore.loadError, plantaWeekQuery]);

  const ordenesTrabajoCargadas = useMemo(() => {
    const vistosIds = new Set<string>();
    const vistosOrdenes = new Set<string>();
    return (ordenesTrabajo || [])
      .filter((r) => {
        const orden = r.orden && String(r.orden).trim() !== '';
        if (!orden) return false;
        const start = plantaWeekQuery.startDate;
        const end = plantaWeekQuery.endDate;
        const inWeek = (d: string) => d >= start && d <= end;
        return [r.fechaOrden, r.fechaParada, r.otFechaParada, r.fecha]
          .some((date) => typeof date === 'string' && date.trim() !== '' && inWeek(date));
      })
      .filter((r) => {
        const id = r.id == null ? '' : String(r.id);
        const orderKey = `${String(r.orden).trim()}|${r.fechaOrden || r.fecha || r.fechaParada || r.otFechaParada || ''}`;
        if ((id && vistosIds.has(id)) || vistosOrdenes.has(orderKey)) return false;
        if (id) vistosIds.add(id);
        vistosOrdenes.add(orderKey);
        return true;
      })
      .map((r) => ({
        id: r.id,
        fechaOrden: r.fechaOrden || r.fecha || r.fechaParada || r.otFechaParada || '',
        orden: r.orden || '',
        fechaEmision: r.fechaEmision || r.fecha || r.fechaOrden || '',
        semana: r.semana || '',
        turno: r.turno || '',
        solicitante: r.solicitante || '',
        linea: r.linea || '',
        aviso: r.aviso || '',
        maquina: r.equipo || '',
        fechaParada: r.fechaParada || r.otFechaParada || '',
        inicioMtto: r.inicioMtto || '',
        finMtto: r.finMtto || '',
        inicioParada: r.inicioParada || r.otInicioParada || '',
        tMtto: r.tMtto || '',
        tParada: r.tParada || '',
        finParada: r.finParada || r.otFinParada || '',
        tipoParada: r.tipoParada || '',
        mtto: r.mtto || '',
        falla: r.falla || '',
        mttoEsp: r.mttoEsp || '',
        descripcionFalla: r.descripcionFalla || '',
        descripcionAccion: r.descripcionAccion || '',
        observaciones: r.observaciones || '',
        bloqueado: r.bloqueado,
        usuario: r.usuario || '',
      }));
   }, [informesOperacionalesStore.data, ordenesTrabajo, plantaWeekQuery.startDate, plantaWeekQuery.endDate]);

  const [editingRows, setEditingRows] = useState<Record<string | number, any>>({});
  const [filasNoEditables, setFilasNoEditables] = useState<Record<string | number, boolean>>({});
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<any>({});
  const [errorValidacion, setErrorValidacion] = useState<string>('');
  const handleReactivarInforme = async (row: any) => {
    setErrorValidacion('');
    try {
      const response = await fetch('/api/planta/informes-operacionales', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: row.id, action: 'unlock' }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setErrorValidacion(result.error || `No se pudo habilitar la edición (HTTP ${response.status}).`);
        return;
      }
      setInformesOperacionalesLocal((prev) => prev.map((item: any) =>
        String(item.id) === String(row.id) ? result.item : item
      ));
      setEditingId(row.id);
      setEditForm(result.item);
    } catch (error) {
      console.error('[PLANTA] Failed to unlock operational report', error);
      setErrorValidacion('No se pudo habilitar la edición por un error de conexión.');
    }
  };
  const [planningDatePickerOpen, setPlanningDatePickerOpen] = useState(false);
  const [insumosPeriodoSubTab, setInsumosPeriodoSubTab] = useState('diario');
  const consumoLineasStore = useRemoteCollection<Record<number, ConsumoLineaRow[]>>(
    'sala-jarabe-consumo-lineas',
    {},
    undefined,
    activeModule === 'procesos' && procesosSubTab === 'sala-jarabe',
  );
  const consumoLineasDataPorLinea = consumoLineasStore.data;
  const setConsumoLineasDataPorLinea = (updater: typeof consumoLineasDataPorLinea | ((prev: typeof consumoLineasDataPorLinea) => typeof consumoLineasDataPorLinea)) => {
    if (getProcesosLevel('sala-jarabe.consumo-lineas') !== 'write') return;
    consumoLineasStore.patchData((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const changedLines: Partial<typeof next> = {};
      for (const [lineaKey, rows] of Object.entries(next)) {
        const linea = Number(lineaKey);
        if (prev[linea] !== rows) changedLines[linea] = rows;
      }
      return changedLines;
    });
  };
  const [consumoLineasMonth, setConsumoLineasMonth] = useState(() => startOfMonth(new Date()));
  const [consumoLineasWeekStart, setConsumoLineasWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [consumoLitrosSection, setConsumoLitrosSection] = useState<'diario' | 'semanal' | 'mensual'>('diario');
  const [consumoLitrosDailyDate, setConsumoLitrosDailyDate] = useState(() => new Date());
  const [consumoLitrosWeeklyDate, setConsumoLitrosWeeklyDate] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [consumoLitrosWeeklyMonth, setConsumoLitrosWeeklyMonth] = useState(() => startOfMonth(new Date()));
  const [consumoLitrosMonthlyDate, setConsumoLitrosMonthlyDate] = useState(() => startOfMonth(new Date()));
  const [consumoUbbSection, setConsumoUbbSection] = useState<'diario' | 'semanal' | 'mensual'>('diario');
  const [consumoUbbDailyDate, setConsumoUbbDailyDate] = useState(() => new Date());
  const [consumoUbbWeeklyDate, setConsumoUbbWeeklyDate] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [consumoUbbWeeklyMonth, setConsumoUbbWeeklyMonth] = useState(() => startOfMonth(new Date()));
  const [consumoUbbMonthlyDate, setConsumoUbbMonthlyDate] = useState(() => startOfMonth(new Date()));
  const updateConsumoLineaRow = (linea: number, rowIndex: number, field: keyof ConsumoLineaRow, value: string) => {
    if (getProcesosLevel('sala-jarabe.consumo-lineas') !== 'write') return;
    setConsumoLineasDataPorLinea((prev) => {
      const rows = prev[linea] || [];
      return {
        ...prev,
        [linea]: rows.map((row, index) => {
          if (index !== rowIndex) return row;
          if (field === 'fecha') {
            const date = parseFecha(value);
            if (date) {
              setConsumoLineasMonth(startOfMonth(date));
              setConsumoLineasWeekStart(startOfWeek(date, { weekStartsOn: 1 }));
            }
            return { ...row, fecha: value, dia: date ? format(date, 'EEEE', { locale: dateLocale }) : '' };
          }
          return { ...row, [field]: value };
        }),
      };
    });
  };
  const [salaJarabeLinea, setSalaJarabeLinea] = useState<number>(1);
  const firstConsumoWeekOfMonth = startOfWeek(startOfMonth(consumoLineasMonth), { weekStartsOn: 1 });
  const lastConsumoWeekOfMonth = startOfWeek(endOfMonth(consumoLineasMonth), { weekStartsOn: 1 });
  const consumoLineasWeekEnd = addDays(consumoLineasWeekStart, 6);
  const consumoLineasRowsForSelectedWeek = (consumoLineasDataPorLinea[salaJarabeLinea] || [])
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => {
      const rowDate = parseFecha(row.fecha || row.fechaFiltro || '');
      return rowDate !== null
        && rowDate >= consumoLineasWeekStart
        && rowDate <= consumoLineasWeekEnd;
    });
  const handleConsumoLineasMonthChange = (value: string) => {
    const [year, month] = value.split('-').map(Number);
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return;
    const nextMonth = new Date(year, month - 1, 1);
    setConsumoLineasMonth(nextMonth);
    setConsumoLineasWeekStart(startOfWeek(nextMonth, { weekStartsOn: 1 }));
  };
  const handleConsumoUbbWeeklyMonthChange = (value: string) => {
    const [year, month] = value.split('-').map(Number);
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return;
    const nextMonth = new Date(year, month - 1, 1);
    setConsumoUbbWeeklyMonth(nextMonth);
    setConsumoUbbWeeklyDate(startOfWeek(nextMonth, { weekStartsOn: 1 }));
  };
  const consumoUbbFirstWeekOfMonth = startOfWeek(startOfMonth(consumoUbbWeeklyMonth), { weekStartsOn: 1 });
  const consumoUbbLastWeekOfMonth = startOfWeek(endOfMonth(consumoUbbWeeklyMonth), { weekStartsOn: 1 });
  const consumoUbbSelectedWeekStart = startOfWeek(consumoUbbWeeklyDate, { weekStartsOn: 1 });
  const getConsumoUbbSummary = (periodStart: Date, periodEnd: Date) => {
    const totalsByFlavor = new Map<string, number[]>(
      CONSUMO_UBB_FLAVORS.map((flavor) => [normalizarSaborConsumoUbb(flavor), Array(7).fill(0)])
    );

    for (const [lineaKey, rows] of Object.entries(consumoLineasDataPorLinea)) {
      const linea = Number(lineaKey);
      if (!Number.isInteger(linea) || linea < 1 || linea > 7) continue;
      for (const row of rows) {
        const rowDate = parseFecha(row.fecha);
        if (!rowDate || rowDate < periodStart || rowDate > periodEnd) continue;
        const flavor = normalizarSaborConsumoUbb(row.sabor);
        const flavorTotals = totalsByFlavor.get(flavor);
        const inicial = parseNumeroConsumo(row.ubbInicial);
        const final = parseNumeroConsumo(row.ubbFinal || '');
        if (!flavorTotals || inicial === null || final === null) continue;
        flavorTotals[linea - 1] += inicial - final;
      }
    }

    return CONSUMO_UBB_FLAVORS.map((flavor) => ({
      flavor,
      lines: totalsByFlavor.get(normalizarSaborConsumoUbb(flavor)) || Array(7).fill(0),
    }));
  };
  const formatConsumoUbb = (value: number) => value === 0
    ? ''
    : value.toLocaleString('es-VE', { maximumFractionDigits: 2 });
  const handleConsumoLitrosWeeklyMonthChange = (value: string) => {
    const [year, month] = value.split('-').map(Number);
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return;
    const nextMonth = new Date(year, month - 1, 1);
    setConsumoLitrosWeeklyMonth(nextMonth);
    setConsumoLitrosWeeklyDate(startOfWeek(nextMonth, { weekStartsOn: 1 }));
  };
  const consumoLitrosFirstWeekOfMonth = startOfWeek(startOfMonth(consumoLitrosWeeklyMonth), { weekStartsOn: 1 });
  const consumoLitrosLastWeekOfMonth = startOfWeek(endOfMonth(consumoLitrosWeeklyMonth), { weekStartsOn: 1 });
  const consumoLitrosSelectedWeekStart = startOfWeek(consumoLitrosWeeklyDate, { weekStartsOn: 1 });
  const getConsumoLitrosSummary = (periodStart: Date, periodEnd: Date) => {
    const flavors = new Map<string, string>(
      CONSUMO_UBB_FLAVORS.map((flavor) => [normalizarSaborConsumoUbb(flavor), flavor])
    );
    for (const rows of Object.values(consumoLineasDataPorLinea)) {
      for (const row of rows) {
        const flavor = row.sabor.trim();
        if (flavor) flavors.set(normalizarSaborConsumoUbb(flavor), flavors.get(normalizarSaborConsumoUbb(flavor)) || flavor);
      }
    }

    const totalsByFlavor = new Map<string, number[]>(
      Array.from(flavors.keys(), (flavor) => [flavor, Array(7).fill(0)])
    );
    for (const [lineaKey, rows] of Object.entries(consumoLineasDataPorLinea)) {
      const linea = Number(lineaKey);
      if (!Number.isInteger(linea) || linea < 1 || linea > 7) continue;
      for (const row of rows) {
        const rowDate = parseFecha(row.fecha);
        if (!rowDate || rowDate < periodStart || rowDate > periodEnd || !row.volFinalTanque?.trim()) continue;
        const flavorTotals = totalsByFlavor.get(normalizarSaborConsumoUbb(row.sabor));
        const inicial = parseNumeroConsumo(row.volInicialTanque);
        const final = parseNumeroConsumo(row.volFinalTanque);
        if (!flavorTotals || inicial === null || final === null) continue;
        flavorTotals[linea - 1] += inicial - final;
      }
    }

    return Array.from(flavors, ([key, flavor]) => ({
      flavor,
      lines: totalsByFlavor.get(key) || Array(7).fill(0),
    }));
  };
  const formatConsumoLitros = (value: number) => value === 0
    ? ''
    : value.toLocaleString('es-VE', { maximumFractionDigits: 2 });
  const renderConsumoLitrosTable = (periodStart: Date, periodEnd: Date) => {
    const summary = getConsumoLitrosSummary(periodStart, periodEnd);
    const lineTotals = Array.from({ length: 7 }, (_, lineIndex) =>
      summary.reduce((total, row) => total + row.lines[lineIndex], 0)
    );
    const grandTotal = lineTotals.reduce((total, value) => total + value, 0);

    return (
      <div className="min-w-full overflow-x-auto rounded-xl border border-slate-300 bg-white">
        <table className="w-full min-w-[900px] border-collapse text-[11px]">
          <thead>
            <tr className="bg-[#5b9bd5] text-white">
              <th className="border border-slate-300 px-2 py-1.5 text-left font-black uppercase"><LocalizedText text={"Sabores"} /></th>
              {Array.from({ length: 7 }, (_, index) => (
                <th key={index} className="border border-slate-300 px-2 py-1.5 text-center font-black uppercase"><LocalizedText text={"Línea"} /> {index + 1} <LocalizedText text={"(L)"} /></th>
              ))}
              <th className="border border-slate-300 px-2 py-1.5 text-center font-black uppercase"><LocalizedText text={"Total (L)"} /></th>
            </tr>
          </thead>
          <tbody>
            {summary.map(({ flavor, lines }, rowIndex) => {
              const flavorTotal = lines.reduce((total, value) => total + value, 0);
              return (
                <tr key={flavor} className={rowIndex % 2 === 0 ? 'bg-[#deebf7]' : 'bg-white'}>
                  <td className="border border-slate-300 px-2 py-1 text-left font-bold text-slate-800">{flavor}</td>
                  {lines.map((value, lineIndex) => (
                    <td key={lineIndex} className="border border-slate-300 px-2 py-1 text-right tabular-nums text-slate-800">
                      {formatConsumoLitros(value)}
                    </td>
                  ))}
                  <td className="border border-slate-300 px-2 py-1 text-right font-bold tabular-nums text-slate-800">
                    {formatConsumoLitros(flavorTotal)}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-[#5b9bd5] font-black text-white">
              <td className="border border-slate-300 px-2 py-1.5"><LocalizedText text={"Total"} /></td>
              {lineTotals.map((value, lineIndex) => (
                <td key={lineIndex} className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">{formatConsumoLitros(value)}</td>
              ))}
              <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">{formatConsumoLitros(grandTotal)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    );
  };
  const renderConsumoUbbTable = (periodStart: Date, periodEnd: Date) => {
    const summary = getConsumoUbbSummary(periodStart, periodEnd);
    const lineTotals = Array.from({ length: 7 }, (_, lineIndex) =>
      summary.reduce((total, row) => total + row.lines[lineIndex], 0)
    );
    const grandTotal = lineTotals.reduce((total, value) => total + value, 0);

    return (
      <div className="min-w-full overflow-x-auto rounded-xl border border-slate-300 bg-white">
        <table className="w-full min-w-[900px] border-collapse text-[11px]">
          <thead>
            <tr className="bg-[#5b9bd5] text-white">
              <th className="border border-slate-300 px-2 py-1.5 text-left font-black uppercase"><LocalizedText text={"Sabores"} /></th>
              {Array.from({ length: 7 }, (_, index) => (
                <th key={index} className="border border-slate-300 px-2 py-1.5 text-center font-black uppercase"><LocalizedText text={"Línea"} /> {index + 1}</th>
              ))}
              <th className="border border-slate-300 px-2 py-1.5 text-center font-black uppercase"><LocalizedText text={"Total"} /></th>
            </tr>
          </thead>
          <tbody>
            {summary.map(({ flavor, lines }, rowIndex) => {
              const flavorTotal = lines.reduce((total, value) => total + value, 0);
              return (
                <tr key={flavor} className={rowIndex % 2 === 0 ? 'bg-[#deebf7]' : 'bg-white'}>
                  <td className="border border-slate-300 px-2 py-1 text-left font-bold text-slate-800">{flavor}</td>
                  {lines.map((value, lineIndex) => (
                    <td key={lineIndex} className="border border-slate-300 px-2 py-1 text-right tabular-nums text-slate-800">
                      {formatConsumoUbb(value)}
                    </td>
                  ))}
                  <td className="border border-slate-300 px-2 py-1 text-right font-bold tabular-nums text-slate-800">
                    {formatConsumoUbb(flavorTotal)}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-[#5b9bd5] font-black text-white">
              <td className="border border-slate-300 px-2 py-1.5"><LocalizedText text={"Total"} /></td>
              {lineTotals.map((value, lineIndex) => (
                <td key={lineIndex} className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                  {formatConsumoUbb(value)}
                </td>
              ))}
              <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">{formatConsumoUbb(grandTotal)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    );
  };
  const [salaJarabePrepWeekStartDate, setSalaJarabePrepWeekStartDate] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [salaJarabeNuevaTareaOpen, setSalaJarabeNuevaTareaOpen] = useState(false);
  const [preparacionTab, setPreparacionTab] = useState<'glup' | 'justy'>('glup');
  const [nuevaTarea, setNuevaTarea] = useState({ fecha: '', hora: '', numeroTanques: '', sala: '', sabor: '', litros: '', ubb: '', brix: '' });
  const glupStore = useRemoteCollection<{ id: string; fecha: string; hora: string; numeroTanques: string; sala: string; sabor: string; litros: string; ubb: string; brix: string; estado: 'preparado' | 'enviado a linea' | 'retenido' | 'liberado'; enviarALinea: number | null; editando: boolean; editandoPor: string | null }[]>(
    'sala-jarabe-glup',
    [],
    undefined,
    activeModule === 'procesos' && procesosSubTab === 'sala-jarabe',
  );
  const justyStore = useRemoteCollection<{ id: string; fecha: string; hora: string; numeroTanques: string; sala: string; sabor: string; litros: string; ubb: string; brix: string; estado: 'preparado' | 'enviado a linea' | 'retenido' | 'liberado'; enviarALinea: number | null; editando: boolean; editandoPor: string | null }[]>(
    'sala-jarabe-justy',
    [],
    undefined,
    activeModule === 'procesos' && procesosSubTab === 'sala-jarabe',
  );
  const glupRows = glupStore.data;
  const justyRows = justyStore.data;
  const setGlupRows = (updater: typeof glupRows | ((previous: typeof glupRows) => typeof glupRows)) => {
    if (getProcesosLevel(`sala-jarabe.${salaJarabeSubTab}`) !== 'write') return;
    glupStore.setData(updater);
  };
  const setJustyRows = (updater: typeof justyRows | ((previous: typeof justyRows) => typeof justyRows)) => {
    if (getProcesosLevel(`sala-jarabe.${salaJarabeSubTab}`) !== 'write') return;
    justyStore.setData(updater);
  };
  const removeGlupRow = (id: string) => {
    if (getProcesosLevel(`sala-jarabe.${salaJarabeSubTab}`) !== 'write') return;
    glupStore.removeItem(id);
  };
  const removeJustyRow = (id: string) => {
    if (getProcesosLevel(`sala-jarabe.${salaJarabeSubTab}`) !== 'write') return;
    justyStore.removeItem(id);
  };
  useEffect(() => {
    if (typeof window === 'undefined' || !user?.id || !glupStore.isLoaded || !justyStore.isLoaded) return;
    if (getProcesosLevel('sala-jarabe.preparacion') !== 'write') return;
    const legacyGlup = localStorage.getItem('salaJarabeGlupRows');
    const legacyJusty = localStorage.getItem('salaJarabeJustyRows');
    if (legacyGlup && glupRows.length === 0) {
      try {
        const parsed = JSON.parse(legacyGlup);
        if (Array.isArray(parsed)) {
          const withId = parsed.map((row: any) => ({ ...row, id: row.id || `glup_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, editando: false, editandoPor: null, brix: row.brix || '' }));
          setGlupRows(withId);
        }
      } catch {}
      localStorage.removeItem('salaJarabeGlupRows');
    }
    if (legacyJusty && justyRows.length === 0) {
      try {
        const parsed = JSON.parse(legacyJusty);
        if (Array.isArray(parsed)) {
          const withId = parsed.map((row: any) => ({ ...row, id: row.id || `justy_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, editando: false, editandoPor: null, brix: row.brix || '' }));
          setJustyRows(withId);
        }
      } catch {}
      localStorage.removeItem('salaJarabeJustyRows');
    }
  }, [user?.id, glupStore.isLoaded, justyStore.isLoaded, getPermissionLevel]);
  useEffect(() => {
    if (!glupStore.isLoaded || !justyStore.isLoaded || !consumoLineasStore.isLoaded) return;
    if (
      getProcesosLevel('sala-jarabe.preparacion') !== 'write'
      || getProcesosLevel('sala-jarabe.consumo-lineas') !== 'write'
    ) return;

    const preparationsToTransfer: { linea: number; row: ConsumoLineaRow }[] = [];

    for (const [type, preparations] of [['glup', glupRows], ['justy', justyRows]] as const) {
      for (const preparation of preparations) {
        if (preparation.estado !== 'enviado a linea' || !preparation.enviarALinea) continue;
        const sourcePrepKey = `${type}:${preparation.id}`;
        const preparationDate = parseFecha(preparation.fecha);
        if (!preparationDate) continue;
        preparationsToTransfer.push({
          linea: preparation.enviarALinea,
          row: {
            sourcePrepKey,
            fechaFiltro: preparation.fecha,
            fecha: '',
            dia: '',
            turno: '',
            tanque: preparation.numeroTanques,
            sabor: preparation.sabor,
            horaInicio: '',
            ubbInicial: preparation.ubb,
            volInicialTanque: preparation.litros,
          },
        });
      }
    }

    setConsumoLineasDataPorLinea((previous) => {
      const next: Record<number, ConsumoLineaRow[]> = {};
      const transferredKeys = new Set<string>();
      let changed = false;

      for (const [lineaKey, rows] of Object.entries(previous)) {
        next[Number(lineaKey)] = rows.map((row) => {
          if (!row.sourcePrepKey || row.fechaFiltro) {
            if (row.sourcePrepKey) transferredKeys.add(row.sourcePrepKey);
            return row;
          }
          changed = true;
          transferredKeys.add(row.sourcePrepKey);
          const transferredRow = preparationsToTransfer.find(({ row: transfer }) => transfer.sourcePrepKey === row.sourcePrepKey)?.row;
          return {
            ...row,
            fechaFiltro: row.fecha || transferredRow?.fechaFiltro || '',
            fecha: '',
            dia: '',
          };
        });
      }

      for (const { linea, row } of preparationsToTransfer) {
        if (transferredKeys.has(row.sourcePrepKey!)) continue;
        transferredKeys.add(row.sourcePrepKey!);
        next[linea] = [...(next[linea] || []), row];
        changed = true;
      }

      return changed ? next : previous;
    });
  }, [
    glupRows,
    glupStore.isLoaded,
    justyRows,
    justyStore.isLoaded,
    consumoLineasDataPorLinea,
    consumoLineasStore.isLoaded,
    setConsumoLineasDataPorLinea,
    user?.id,
    getPermissionLevel,
  ]);
  const [lineaModalOpen, setLineaModalOpen] = useState(false);
  const [selectedLineaRow, setSelectedLineaRow] = useState<SelectedLineaRow | null>(null);
   const [selectedLinea, setSelectedLinea] = useState<number | null>(null);
   const [selectedEstadoRow, setSelectedEstadoRow] = useState<{ id: string; type: 'glup' | 'justy' } | null>(null);
  const [estadoModalOpen, setEstadoModalOpen] = useState(false);
  const [revisionEditingRow, setRevisionEditingRow] = useState<{ id: string; type: 'glup' | 'justy'; scope: 'privileged' | 'public' } | null>(null);
  const [revisionEditForm, setRevisionEditForm] = useState<{ fecha: string; hora: string; numeroTanques: string; sala: string; sabor: string; litros: string; ubb: string; brix: string; estado: 'preparado' | 'enviado a linea' | 'retenido' | 'liberado'; enviarALinea: number | null } | null>(null);
  const isRevisionUser = user?.id === 'maria.mds' || user?.id === 'alex.mds' || user?.id === 'demon';
  const canDeleteConsumoLinea = (user?.id === 'demon' || user?.id === 'maria.mds')
    && getPermissionLevel(user?.id ?? '', 'procesos', 'sala-jarabe.consumo-lineas') === 'write'
    && getPermissionLevel(user?.id ?? '', 'procesos', 'sala-jarabe.preparacion') === 'write';
  const isProcjUser = user?.id === 'procj.mds';
  const showRevisionColumn = getPermissionLevel(user?.id ?? '', 'procesos', `sala-jarabe.${salaJarabeSubTab}`) === 'write' && (
    isRevisionUser || glupRows.some((r) => r.editando) || justyRows.some((r) => r.editando)
  );
  const canEditRow = (row: { editando: boolean; editandoPor: string | null }) => {
    if (salaJarabeReadOnly) return false;
    if (!row.editando) return false;
    if (!user?.id) return false;
    return true;
  };
  const updateRow = (type: 'glup' | 'justy', id: string, data: { fecha: string; hora: string; numeroTanques: string; sala: string; sabor: string; litros: string; ubb: string; brix: string; estado: 'preparado' | 'enviado a linea' | 'retenido' | 'liberado'; enviarALinea: number | null }) => {
    if (salaJarabeReadOnly) return;
    if (
      data.estado === 'enviado a linea'
      && getProcesosLevel('sala-jarabe.consumo-lineas') !== 'write'
    ) return;
    if (type === 'glup') {
      setGlupRows((prev) => prev.map((row) => row.id === id ? { ...row, ...data } : row));
    } else {
      setJustyRows((prev) => prev.map((row) => row.id === id ? { ...row, ...data } : row));
    }
  };
  const deleteRow = (type: 'glup' | 'justy', id: string) => {
    if (salaJarabeReadOnly) return;
    if (type === 'glup') {
      removeGlupRow(id);
    } else {
      removeJustyRow(id);
    }
    if (revisionEditingRow && revisionEditingRow.type === type && revisionEditingRow.id === id) {
      setRevisionEditingRow(null);
      setRevisionEditForm(null);
    }
  };
  const [deletingConsumoLineaKey, setDeletingConsumoLineaKey] = useState<string | null>(null);
  const deleteConsumoLineaRow = async (linea: number, rowIndex: number) => {
    if (
      !canDeleteConsumoLinea
      || getProcesosLevel('sala-jarabe.consumo-lineas') !== 'write'
      || getProcesosLevel('sala-jarabe.preparacion') !== 'write'
    ) return;
    const row = (consumoLineasDataPorLinea[linea] || [])[rowIndex];
    if (!row) {
      toast({ title: 'No se encontró el tanque en la línea', variant: 'destructive' });
      return;
    }
    if (!window.confirm('¿Eliminar este tanque de la línea? La preparación asociada volverá al estado Preparado.')) return;

    const deletionKey = `${linea}:${rowIndex}`;
    if (deletingConsumoLineaKey) return;
    setDeletingConsumoLineaKey(deletionKey);

    const [sourceType, ...sourceIdParts] = String(row.sourcePrepKey || '').split(':');
    const sourceId = sourceIdParts.join(':');
    const sourceTypeIsValid = sourceType === 'glup' || sourceType === 'justy';
    const linkedPreparation = sourceTypeIsValid
      ? (sourceType === 'glup' ? glupRows : justyRows).find((preparation) => preparation.id === sourceId)
      : undefined;
    const inferredMatches = ([
      { type: 'glup' as const, rows: glupRows },
      { type: 'justy' as const, rows: justyRows },
    ]).flatMap(({ type, rows }) => rows
      .filter((preparation) => {
        const litrosPrep = parseNumeroConsumo(preparation.litros);
        const litrosLinea = parseNumeroConsumo(row.volInicialTanque);
        const ubbPrep = parseNumeroConsumo(preparation.ubb);
        const ubbLinea = parseNumeroConsumo(row.ubbInicial);
        return preparation.enviarALinea === linea
          && preparation.numeroTanques.trim() === row.tanque.trim()
          && normalizarSaborConsumoUbb(preparation.sabor) === normalizarSaborConsumoUbb(row.sabor)
          && litrosPrep !== null && litrosPrep === litrosLinea
          && ubbPrep !== null && ubbPrep === ubbLinea
          && (!row.fechaFiltro || preparation.fecha === row.fechaFiltro);
      })
      .map((preparation) => ({ type, preparation })));
    const resolvedPreparation = linkedPreparation
      ? { type: sourceType as 'glup' | 'justy', preparation: linkedPreparation }
      : inferredMatches.length === 1 ? inferredMatches[0] : undefined;
    const sourcePreparations = resolvedPreparation?.type === 'glup' ? glupRows : justyRows;
    const sourceStore = resolvedPreparation?.type === 'glup' ? glupStore : justyStore;
    const nextRows = (consumoLineasDataPorLinea[linea] || []).filter((_, index) => index !== rowIndex);
    try {
      if (resolvedPreparation) {
        const correctedPreparations = sourcePreparations.map((preparation) => preparation.id === resolvedPreparation.preparation.id
          ? { ...preparation, estado: 'preparado' as const, enviarALinea: null }
          : preparation);
        await sourceStore.savePatch(correctedPreparations);
      }
      await consumoLineasStore.savePatch({ [linea]: nextRows });
      toast({
        title: resolvedPreparation
          ? 'Tanque eliminado y cambios guardados; preparación disponible para Enviar'
          : inferredMatches.length > 1
            ? 'Tanque eliminado y cambios guardados; no se pudo asociar la preparación porque hay varias coincidencias'
            : 'Tanque eliminado y cambios guardados; no se encontró una preparación asociada',
        variant: resolvedPreparation ? 'default' : 'destructive',
      });
    } catch (error) {
      console.error('[PROCESOS] Failed to delete syrup tank from line', { linea, rowIndex, error });
      toast({
        title: error instanceof Error ? `No se pudo guardar la eliminación: ${error.message}` : 'No se pudo guardar la eliminación del tanque',
        variant: 'destructive',
      });
    } finally {
      setDeletingConsumoLineaKey(null);
    }
  };
  const salaJarabePrepWeekStart = salaJarabePrepWeekStartDate;
  const salaJarabePrepWeekEnd = addDays(salaJarabePrepWeekStart, 6);
  const salaJarabePrepWeekNumber = getISOWeek(salaJarabePrepWeekStart);
  const filteredGlupRows = glupRows.filter((row) => {
    if (!row.fecha) return true;
    const d = new Date(row.fecha + 'T00:00:00');
    return d >= startOfDay(salaJarabePrepWeekStart) && d <= endOfDay(salaJarabePrepWeekEnd);
  });
  const filteredJustyRows = justyRows.filter((row) => {
    if (!row.fecha) return true;
    const d = new Date(row.fecha + 'T00:00:00');
    return d >= startOfDay(salaJarabePrepWeekStart) && d <= endOfDay(salaJarabePrepWeekEnd);
  });
  const salaJarabePrepWeeks = useMemo(() => {
    const year = salaJarabePrepWeekStart.getFullYear();
    const jan4 = new Date(year, 0, 4);
    let current = startOfWeek(jan4, { weekStartsOn: 1 });
    const weeks: { isoWeek: number; start: Date; end: Date }[] = [];
    let week = 1;
    while (current.getFullYear() <= year) {
      const start = new Date(current);
      const end = addDays(current, 6);
      weeks.push({ isoWeek: week, start, end });
      current = addDays(current, 7);
      week++;
      if (start.getFullYear() > year) break;
    }
    return weeks;
  }, [salaJarabePrepWeekStart.getFullYear()]);
  const [procesosInventarioView, setProcesosInventarioView] = useState<'diario' | 'semanal' | 'mensual'>('diario');
  const [ptabWeekStartDate, setPtabWeekStartDate] = useState(new Date());
  const [ptabInsumosFecha, setPtabInsumosFecha] = useState(new Date());
  const [rSemanalSubTab, setRSemanalSubTab] = useState<'s-agua' | 's-insumos'>('s-agua');
  const [rMensualSubTab, setRMensualSubTab] = useState<'m-agua' | 'm-insumos'>('m-agua');
  const [rMensualSelectedMonth, setRMensualSelectedMonth] = useState(new Date().getMonth() + 1);
  const [rMensualSelectedYear, setRMensualSelectedYear] = useState(new Date().getFullYear());
  const getProcesosLevel = (section: string) =>
    user ? getPermissionLevel(user.id, 'procesos', section) : 'none';
  const procesosTabs = [
    { id: 'ptab', label: 'PTAB' },
    { id: 'miteco', label: 'MITECO' },
    { id: 'sala-jarabe', label: 'Sala de jarabe' },
    { id: 'rechazos-desperdicios', label: 'Rechazos y desperdicios' },
    { id: 'inv-materia-prima', label: 'Inv Materia prima' },
  ].filter(({ id }) => getProcesosLevel(id) !== 'none');
  const ptabTabs = (['agua', 'insumos', 'r-semanal', 'r-mensual'] as const)
    .filter((tab) => getProcesosLevel(`ptab.${tab}`) !== 'none');
  const rSemanalTabs = (['s-agua', 's-insumos'] as const)
    .filter((tab) => getProcesosLevel(`ptab.r-semanal.${tab}`) !== 'none');
  const rMensualTabs = (['m-agua', 'm-insumos'] as const)
    .filter((tab) => getProcesosLevel(`ptab.r-mensual.${tab}`) !== 'none');
  const salaJarabeTabs = ([
    'preparacion',
    'consumo-lineas',
    'consumo-litros',
    'consumo-ubb',
    'resumen',
  ] as const).filter((tab) => getProcesosLevel(`sala-jarabe.${tab}`) !== 'none');
  const procesosInventarioViews = (['diario', 'semanal', 'mensual'] as const)
    .filter((view) => getProcesosLevel(`inv-materia-prima.${view}`) !== 'none');
  const ptabAguaReadOnly = getProcesosLevel('ptab.agua') !== 'write';
  const ptabInsumosReadOnly = getProcesosLevel('ptab.insumos') !== 'write';
  const salaJarabeReadOnly = getProcesosLevel(`sala-jarabe.${salaJarabeSubTab}`) !== 'write';
  const ptabAguaStore = useRemoteCollection<Record<string, string>>(
    'ptab-agua',
    {},
    undefined,
    (activeModule === 'procesos' && procesosSubTab === 'ptab' && ptabTab !== 'insumos') ||
      (activeModule === 'insumos' && insumosSubTab === 'agua'),
  );
  const ptabInsumosStore = useRemoteCollection<Record<string, string>>(
    'ptab-insumos',
    {},
    undefined,
    activeModule === 'procesos' && procesosSubTab === 'ptab' && ptabTab === 'insumos',
  );
  const insumosQuimicos = [
    { codigo: 'INSU_0021', nombre: 'LP20' },
    { codigo: 'INSU_0010', nombre: 'Cloro' },
    { codigo: 'INSU_0018', nombre: 'AntiEscalante' },
    { codigo: 'INSU_0020', nombre: 'Sal' },
    { codigo: 'INSU_0002', nombre: 'Alcalino' },
    { codigo: 'INSU_0011', nombre: 'Peracetico' },
    { codigo: 'INSU_0014', nombre: 'Lark Foam Quat' },
    { codigo: 'INSU_0001', nombre: 'Lark Foam IN' },
    { codigo: 'INSU_0012', nombre: 'Lark Desengrasante' },
    { codigo: 'INSU_0024', nombre: 'Soda Caustica' },
    { codigo: 'INSU_0040', nombre: 'GermiQuat' },
    { codigo: 'INSU_0003', nombre: 'Lark Inox' },
    { codigo: 'INSU_0009', nombre: 'TM Smart' },
    { codigo: 'INSU_0036', nombre: 'Gamma Ro-432' },
    { codigo: 'INSU_0042', nombre: 'RO Cleaner' },
    { codigo: 'INSU_0044', nombre: 'Sanitizer' },
    { codigo: 'INSU_0043', nombre: 'LARK CLEAN 21C' },
  ];
  const ptabInsumosInitialMount = useRef(true);
  useEffect(() => {
    if (ptabInsumosInitialMount.current) {
      ptabInsumosInitialMount.current = false;
      return;
    }
    if (getProcesosLevel('ptab.insumos') !== 'write') return;
    if (!ptabInsumosFecha) return;
    if (!ptabInsumosStore.isLoaded) return;
    const ayer = new Date(ptabInsumosFecha);
    ayer.setDate(ayer.getDate() - 1);
    const ayerStr = format(ayer, 'yyyy-MM-dd');
    const hoyStr = format(ptabInsumosFecha, 'yyyy-MM-dd');
    const updates: Record<string, string> = {};
    insumosQuimicos.forEach((item) => {
      const finalNocturnoAyer = ptabInsumosStore.data[`${ayerStr}-${item.nombre}-6`];
      if (finalNocturnoAyer !== undefined && finalNocturnoAyer !== '') {
        updates[`${hoyStr}-${item.nombre}-0`] = finalNocturnoAyer;
      }
    });
    if (Object.keys(updates).length > 0) {
      ptabInsumosStore.patchData(updates);
    }
  }, [ptabInsumosFecha, user?.id, getPermissionLevel]);
  const [rSemanalWeekStartDate, setRSemanalWeekStartDate] = useState(new Date());
  const rSemanalWeeksContainerRef = useRef<HTMLDivElement>(null);
  const rSemanalAguaStore = useRemoteCollection<Record<string, string>>(
    'ptab-agua',
    {},
    undefined,
    activeModule === 'procesos' && procesosSubTab === 'ptab' && ptabTab === 'r-semanal',
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem('ptab-agua-data', JSON.stringify(ptabAguaStore.data || {}));
    } catch (e) {
      // ignore
    }
  }, [ptabAguaStore.data]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!ptabAguaStore.isLoaded) return;
    if (ptabAguaStore.data && Object.keys(ptabAguaStore.data).length > 0) return;
    try {
      const legacyRaw = localStorage.getItem('ptab-agua-data');
      if (!legacyRaw) return;
      const legacy = JSON.parse(legacyRaw);
      if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy) || Object.keys(legacy).length === 0) return;
      ptabAguaStore.setData(legacy);
    } catch (e) {
      // ignore
    }
  }, [ptabAguaStore.isLoaded]);
  const [insumosFecha, setInsumosFecha] = useState<Date | undefined>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('selected-insumos-fecha');
        if (stored) {
          const parsed = JSON.parse(stored);
          const d = new Date(parsed);
          if (!isNaN(d.getTime())) {
            return new Date(d.getFullYear(), d.getMonth(), d.getDate());
          }
        }
      } catch (e) {}
    }
    return new Date();
  });
  const [isAutoUpdating, setIsAutoUpdating] = useState(false);
  const [co2DiarioData, setCo2DiarioData] = useState<Record<string, { cajas2L: string; cajas1L: string; cajas04L: string }>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('co2-diario-data');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (typeof parsed === 'object' && parsed !== null) {
            return parsed;
          }
        }
      } catch (e) {}
    }
    const initial: Record<string, { cajas2L: string; cajas1L: string; cajas04L: string }> = {};
    const sabores = ['GLUP COLA', 'GLUP FRESH', 'GLUP UVA', 'GLUP PIÑA', 'GLUP NARANJA', 'GLUP KOLITA', 'GLUP MANZANA VERDE', 'GLUP PONCHE', 'GLUP CHICLE', 'GLUP PIÑA PARCHITA', 'GLUP MANZANA ROJA'];
    sabores.forEach(sabor => {
      initial[sabor] = { cajas2L: '', cajas1L: '', cajas04L: '' };
    });
    return initial;
  });

  useEffect(() => {
    if (activeModule !== 'procesos') return;
    if (!procesosTabs.some(({ id }) => id === procesosSubTab) && procesosTabs[0]) {
      setProcesosSubTab(procesosTabs[0].id);
    }
    if (procesosSubTab === 'ptab' && !ptabTabs.includes(ptabTab) && ptabTabs[0]) {
      setPtabTab(ptabTabs[0]);
    }
    if (ptabTab === 'r-semanal' && !rSemanalTabs.includes(rSemanalSubTab) && rSemanalTabs[0]) {
      setRSemanalSubTab(rSemanalTabs[0]);
    }
    if (ptabTab === 'r-mensual' && !rMensualTabs.includes(rMensualSubTab) && rMensualTabs[0]) {
      setRMensualSubTab(rMensualTabs[0]);
    }
    if (procesosSubTab === 'sala-jarabe' && !salaJarabeTabs.includes(salaJarabeSubTab) && salaJarabeTabs[0]) {
      setSalaJarabeSubTab(salaJarabeTabs[0]);
    }
    if (procesosSubTab === 'inv-materia-prima' && !procesosInventarioViews.includes(procesosInventarioView) && procesosInventarioViews[0]) {
      setProcesosInventarioView(procesosInventarioViews[0]);
    }
  }, [
    activeModule,
    procesosTabs,
    procesosSubTab,
    ptabTabs,
    ptabTab,
    rSemanalTabs,
    rSemanalSubTab,
    rMensualTabs,
    rMensualSubTab,
    salaJarabeTabs,
    salaJarabeSubTab,
    procesosInventarioViews,
    procesosInventarioView,
  ]);

  useEffect(() => {
    if (!insumosFecha || typeof window === 'undefined' || isNaN(insumosFecha.getTime())) return;
      const fechaStr = format(startOfDay(insumosFecha), 'yyyy-MM-dd');

      const ordenesDelDia = (ordenes || []).filter(orden =>
        orden.dias.some(dia => dia.fechaInicio === fechaStr)
      );

      const tabla: Record<string, { cajas2L: string; cajas1L: string; cajas04L: string }> = {};
    const sabores = ['GLUP COLA', 'GLUP FRESH', 'GLUP UVA', 'GLUP PIÑA', 'GLUP NARANJA', 'GLUP KOLITA', 'GLUP MANZANA VERDE', 'GLUP PONCHE', 'GLUP CHICLE', 'GLUP PIÑA PARCHITA', 'GLUP MANZANA ROJA'];
      sabores.forEach(sabor => {
        tabla[sabor] = { cajas2L: '', cajas1L: '', cajas04L: '' };
      });

      if (ordenesDelDia.length > 0) {
        ordenesDelDia.forEach(orden => {
          orden.dias.forEach(dia => {
            if (dia.fechaInicio !== fechaStr) return;
            const row = tabla[orden.sabor];
            if (!row) return;
            const totalDia = (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0) + (Number(dia.cajas4) || 0);
            if (orden.linea >= 1 && orden.linea <= 4 && totalDia > 0) {
              row.cajas2L = String((Number(row.cajas2L) || 0) + totalDia);
            }
            if (orden.linea === 7 && totalDia > 0) {
              row.cajas1L = String((Number(row.cajas1L) || 0) + totalDia);
            }
            if (orden.linea === 6 && totalDia > 0) {
              row.cajas04L = String((Number(row.cajas04L) || 0) + totalDia);
            }
          });
        });
      }

      const totalKg = Object.values(tabla).reduce((acc, row) => {
        const c2 = Number(row.cajas2L) || 0;
        const c1 = Number(row.cajas1L) || 0;
        const c04 = Number(row.cajas04L) || 0;
        const litros = (c2 * 6 * 2) + (c1 * 12 * 1) + (c04 * 15 * 0.4);
        const sabor = Object.keys(tabla).find(key => tabla[key] === row);
        const factor = sabor ? (CO2_FACTORS[sabor] || 0) : 0;
        return acc + (litros * factor);
      }, 0);

      setIsAutoUpdating(true);
      setCo2DiarioData(tabla);
      setCo2KgPorDia(prev => ({ ...prev, [fechaStr]: totalKg }));
      localStorage.setItem('co2-diario-data', JSON.stringify(tabla));
      localStorage.setItem('co2-kg-por-dia', JSON.stringify({ ...co2KgPorDia, [fechaStr]: totalKg }));
      setIsAutoUpdating(false);
    }, [insumosFecha, ordenes]);

   useEffect(() => {
     if (isAutoUpdating || typeof window === 'undefined') return;
     localStorage.setItem('co2-diario-data', JSON.stringify(co2DiarioData));
   }, [co2DiarioData, isAutoUpdating]);
  const CO2_FACTORS: Record<string, number> = {
    'GLUP COLA': 0.008848,
    'GLUP FRESH': 0.0082445,
    'GLUP UVA': 0.006636,
    'GLUP PIÑA': 0.0060325,
    'GLUP NARANJA': 0.006636,
    'GLUP KOLITA': 0.0082445,
    'GLUP MANZANA VERDE': 0.006435,
    'GLUP PONCHE': 0,
    'GLUP CHICLE': 0,
    'GLUP PIÑA PARCHITA': 0.008848,
    'GLUP MANZANA ROJA': 0.006636,
  };
  const calcularKgCo2ParaFecha = (fechaStr: string): number => {
    const ordenesDelDia = (ordenes || []).filter(orden =>
      orden.dias.some(dia => dia.fechaInicio === fechaStr)
    );
    if (ordenesDelDia.length === 0) return 0;
    const tabla: Record<string, { cajas2L: string; cajas1L: string; cajas04L: string }> = {};
    const sabores = ['GLUP COLA', 'GLUP FRESH', 'GLUP UVA', 'GLUP PIÑA', 'GLUP NARANJA', 'GLUP KOLITA', 'GLUP MANZANA VERDE', 'GLUP PONCHE', 'GLUP CHICLE', 'GLUP PIÑA PARCHITA', 'GLUP MANZANA ROJA'];
    sabores.forEach(sabor => {
      tabla[sabor] = { cajas2L: '', cajas1L: '', cajas04L: '' };
    });
    ordenesDelDia.forEach(orden => {
      orden.dias.forEach(dia => {
        if (dia.fechaInicio !== fechaStr) return;
        const row = tabla[orden.sabor];
        if (!row) return;
        const totalDia = (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0) + (Number(dia.cajas4) || 0);
        if (orden.linea >= 1 && orden.linea <= 4 && totalDia > 0) {
          row.cajas2L = String((Number(row.cajas2L) || 0) + totalDia);
        }
        if (orden.linea === 7 && totalDia > 0) {
          row.cajas1L = String((Number(row.cajas1L) || 0) + totalDia);
        }
        if (orden.linea === 6 && totalDia > 0) {
          row.cajas04L = String((Number(row.cajas04L) || 0) + totalDia);
        }
      });
    });
    return Object.values(tabla).reduce((acc, row) => {
      const c2 = Number(row.cajas2L) || 0;
      const c1 = Number(row.cajas1L) || 0;
      const c04 = Number(row.cajas04L) || 0;
      const litros = (c2 * 6 * 2) + (c1 * 12 * 1) + (c04 * 15 * 0.4);
      const sabor = Object.keys(tabla).find(key => tabla[key] === row);
      const factor = sabor ? (CO2_FACTORS[sabor] || 0) : 0;
      return acc + (litros * factor);
    }, 0);
  };
  const AGUA_FACTORS: Record<string, number> = {
    'GLUP COLA': 0,
    'GLUP FRESH': 0,
    'GLUP UVA': 0,
    'GLUP PIÑA': 0,
    'GLUP NARANJA': 0,
    'GLUP KOLITA': 0,
    'GLUP MANZANA VERDE': 0,
    'GLUP PONCHE': 0,
    'GLUP CHICLE': 0,
    'GLUP PIÑA PARCHITA': 0,
    'GLUP MANZANA ROJA': 0,
    'JUSTY NARANJA': 0,
    'JUSTY DURAZNO': 0,
    'JUSTY MANDARINA': 0,
    'JUSTY SANDIA': 0,
    'JUSTY LIMON': 0,
    'JUSTY TAMARINDO': 0,
    'JUSTY MANZANA': 0,
    'JUSTY PERA': 0,
    'VITA TEA DURAZNO': 0,
    'VITA TEA LIMON': 0,
  };
  const calcularKgAguaParaFecha = (fechaStr: string): number => {
    const ordenesDelDia = (ordenes || []).filter(orden =>
      orden.dias.some(dia => dia.fechaInicio === fechaStr)
    );
    if (ordenesDelDia.length === 0) return 0;
    const tabla: Record<string, { cajas2L: string; cajas1L: string; cajas1_5L: string; cajas04L: string }> = {};
    const sabores = ['GLUP COLA', 'GLUP FRESH', 'GLUP UVA', 'GLUP PIÑA', 'GLUP NARANJA', 'GLUP KOLITA', 'GLUP MANZANA VERDE', 'GLUP PONCHE', 'GLUP CHICLE', 'GLUP PIÑA PARCHITA', 'GLUP MANZANA ROJA', 'JUSTY NARANJA', 'JUSTY DURAZNO', 'JUSTY MANDARINA', 'JUSTY SANDIA', 'JUSTY LIMON', 'JUSTY TAMARINDO', 'JUSTY MANZANA', 'JUSTY PERA', 'VITA TEA DURAZNO', 'VITA TEA LIMON'];
    sabores.forEach(sabor => {
      tabla[sabor] = { cajas2L: '', cajas1L: '', cajas1_5L: '', cajas04L: '' };
    });
    ordenesDelDia.forEach(orden => {
      orden.dias.forEach(dia => {
        if (dia.fechaInicio !== fechaStr) return;
        const row = tabla[orden.sabor];
        if (!row) return;
        const totalDia = (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0) + (Number(dia.cajas4) || 0);
        if (orden.linea >= 1 && orden.linea <= 4 && totalDia > 0) {
          row.cajas2L = String((Number(row.cajas2L) || 0) + totalDia);
        }
        if (orden.linea === 7 && totalDia > 0) {
          row.cajas1L = String((Number(row.cajas1L) || 0) + totalDia);
        }
        if (orden.linea === 6 && totalDia > 0) {
          row.cajas04L = String((Number(row.cajas04L) || 0) + totalDia);
        }
      });
    });
    return Object.values(tabla).reduce((acc, row) => {
      const c2 = Number(row.cajas2L) || 0;
      const c1 = Number(row.cajas1L) || 0;
      const c15 = Number(row.cajas1_5L) || 0;
      const c04 = Number(row.cajas04L) || 0;
      const litros = (c2 * 6 * 2) + (c1 * 12 * 1) + (c15 * 12 * 1.5) + (c04 * 15 * 0.4);
      const sabor = Object.keys(tabla).find(key => tabla[key] === row);
      const factor = sabor ? (AGUA_FACTORS[sabor] || 0) : 0;
      return acc + (litros * factor);
    }, 0);
  };
  const calcularLitrosAguaParaFecha = (fechaStr: string): number => {
    const ordenesDelDia = (ordenes || []).filter(orden =>
      orden.dias.some(dia => dia.fechaInicio === fechaStr)
    );
    if (ordenesDelDia.length === 0) return 0;
    const tabla: Record<string, { cajas2L: string; cajas1L: string; cajas1_5L: string; cajas04L: string }> = {};
    const sabores = ['GLUP COLA', 'GLUP FRESH', 'GLUP UVA', 'GLUP PIÑA', 'GLUP NARANJA', 'GLUP KOLITA', 'GLUP MANZANA VERDE', 'GLUP PONCHE', 'GLUP CHICLE', 'GLUP PIÑA PARCHITA', 'GLUP MANZANA ROJA', 'JUSTY NARANJA', 'JUSTY DURAZNO', 'JUSTY MANDARINA', 'JUSTY SANDIA', 'JUSTY LIMON', 'JUSTY TAMARINDO', 'JUSTY MANZANA', 'JUSTY PERA', 'VITA TEA DURAZNO', 'VITA TEA LIMON'];
    sabores.forEach(sabor => {
      tabla[sabor] = { cajas2L: '', cajas1L: '', cajas1_5L: '', cajas04L: '' };
    });
    ordenesDelDia.forEach(orden => {
      orden.dias.forEach(dia => {
        if (dia.fechaInicio !== fechaStr) return;
        const row = tabla[orden.sabor];
        if (!row) return;
        const totalDia = (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0) + (Number(dia.cajas4) || 0);
        if (orden.linea >= 1 && orden.linea <= 4 && totalDia > 0) {
          row.cajas2L = String((Number(row.cajas2L) || 0) + totalDia);
        }
        if (orden.linea === 7 && totalDia > 0) {
          row.cajas1L = String((Number(row.cajas1L) || 0) + totalDia);
        }
        if (orden.linea === 6 && totalDia > 0) {
          row.cajas04L = String((Number(row.cajas04L) || 0) + totalDia);
        }
      });
    });
    return Object.values(tabla).reduce((acc, row) => {
      const c2 = Number(row.cajas2L) || 0;
      const c1 = Number(row.cajas1L) || 0;
      const c15 = Number(row.cajas1_5L) || 0;
      const c04 = Number(row.cajas04L) || 0;
      return acc + ((c2 * 6 * 2) + (c1 * 12 * 1) + (c15 * 12 * 1.5) + (c04 * 15 * 0.4));
    }, 0);
  };
  const generarExcelCo2Mensual = async () => {
    if (typeof window === 'undefined') return;
    const ExcelJS = (await import('exceljs')).default;
    const baseDate = insumosFecha || new Date();
    const mesSeleccionado = baseDate.getMonth();
    const anioSeleccionado = baseDate.getFullYear();
    const inicioMes = new Date(anioSeleccionado, mesSeleccionado, 1);
    const finMes = endOfMonth(inicioMes);
    const diasMes = eachDayOfInterval({ start: inicioMes, end: finMes });
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet(`CO2 ${format(baseDate, 'MMMM', { locale: dateLocale }).toUpperCase()}`);
    worksheet.columns = [
      { header: 'FECHA', key: 'fecha', width: 12 },
      { header: 'DIA', key: 'dia', width: 12 },
      { header: 'KG.CO2 CONSUMIDO', key: 'consumido', width: 20 },
      { header: 'KG.CO2.VP', key: 'vp', width: 20 },
      { header: 'RENDIMIENTO CO2', key: 'rendimiento', width: 18 },
    ];
    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1e293b' } };
    headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
    headerRow.border = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } };
    let totalConsumido = 0;
    let totalVP = 0;
    diasMes.forEach((dia, idx) => {
      const fechaStr = format(dia, 'yyyy-MM-dd');
      const consumido = getMttoCo2ConsumptionForDate(fechaStr);
      const vp = calcularKgCo2ParaFecha(fechaStr);
      const rendimiento = consumido > 0 && vp > 0 ? (consumido / vp) : 0;
      const diaNombre = format(dia, 'EEEE', { locale: dateLocale }).toUpperCase();
      totalConsumido += consumido;
      totalVP += vp;
      const row = worksheet.addRow({
        fecha: format(dia, 'dd/MM/yyyy'),
        dia: diaNombre,
        consumido: consumido || '',
        vp: vp ? parseFloat(vp.toFixed(2)) : '',
        rendimiento: rendimiento ? parseFloat(rendimiento.toFixed(2)) : '',
      });
      row.border = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } };
      if (idx % 2 === 0) {
        row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFf8fafc' } };
      }
    });
    const totalRow = worksheet.addRow({
      fecha: '',
      dia: 'TOTAL',
      consumido: totalConsumido || '',
      vp: totalVP ? parseFloat(totalVP.toFixed(2)) : '',
      rendimiento: totalConsumido > 0 && totalVP > 0 ? parseFloat((totalConsumido / totalVP).toFixed(2)) : '',
    });
    totalRow.font = { bold: true };
    totalRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFe2e8f0' } };
    totalRow.border = { top: { style: 'medium' }, bottom: { style: 'medium' }, left: { style: 'thin' }, right: { style: 'thin' } };
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `CO2_Mensual_${anioSeleccionado}_${String(mesSeleccionado + 1).padStart(2, '0')}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };
  const generarExcelAguaMensual = async () => {
    if (typeof window === 'undefined') return;
    const ExcelJS = (await import('exceljs')).default;
    const baseDate = insumosFecha || new Date();
    const mesSeleccionado = baseDate.getMonth();
    const anioSeleccionado = baseDate.getFullYear();
    const inicioMes = new Date(anioSeleccionado, mesSeleccionado, 1);
    const finMes = endOfMonth(inicioMes);
    const diasMes = eachDayOfInterval({ start: inicioMes, end: finMes });
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet(`AGUA ${format(baseDate, 'MMMM', { locale: dateLocale }).toUpperCase()}`);
    worksheet.columns = [
      { header: 'FECHA', key: 'fecha', width: 12 },
      { header: 'DIA', key: 'dia', width: 12 },
      { header: 'LITROS.AGUA CONSUMIDO', key: 'consumido', width: 25 },
      { header: 'LITROS.AGUA.VP', key: 'vp', width: 20 },
      { header: 'RENDIMIENTO AGUA', key: 'rendimiento', width: 18 },
    ];
    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1e293b' } };
    headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
    headerRow.border = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } };
    let totalConsumido = 0;
    let totalVP = 0;
    diasMes.forEach((dia, idx) => {
      const fechaStr = format(dia, 'yyyy-MM-dd');
                                                                                            const consumido = getAguaConsumoNumber(fechaStr);
      const vp = calcularLitrosAguaParaFecha(fechaStr);
      const rendimiento = consumido > 0 && vp > 0 ? formatAguaDisplay(consumido / vp) : '0,00';
      const diaNombre = format(dia, 'EEEE', { locale: dateLocale }).toUpperCase();
      totalConsumido += consumido;
      totalVP += vp;
      const row = worksheet.addRow({
        fecha: format(dia, 'dd/MM/yyyy'),
        dia: diaNombre,
        consumido: consumido || '',
        vp: vp ? parseFloat(vp.toFixed(2)) : '',
        rendimiento: rendimiento ? Number(formatAguaDisplay(rendimiento).replace(/\./g, '').replace(',', '.')) : '',
      });
      row.border = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } };
      if (idx % 2 === 0) {
        row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFf8fafc' } };
      }
    });
    const totalRow = worksheet.addRow({
      fecha: '',
      dia: 'TOTAL',
      consumido: totalConsumido || '',
      vp: totalVP ? parseFloat(totalVP.toFixed(2)) : '',
      rendimiento: totalConsumido > 0 && totalVP > 0 ? Number(formatAguaDisplay(totalConsumido / totalVP).replace(/\./g, '').replace(',', '.')) : '',
    });
    totalRow.font = { bold: true };
    totalRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFe2e8f0' } };
    totalRow.border = { top: { style: 'medium' }, bottom: { style: 'medium' }, left: { style: 'thin' }, right: { style: 'thin' } };
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `AGUA_Mensual_${anioSeleccionado}_${String(mesSeleccionado + 1).padStart(2, '0')}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };
  const generarPDFCo2Mensual = async () => {
    if (typeof window === 'undefined') return;
    const [{ default: jsPDF }, { autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const baseDate = insumosFecha || new Date();
    const mesSeleccionado = baseDate.getMonth();
    const anioSeleccionado = baseDate.getFullYear();
    const inicioMes = new Date(anioSeleccionado, mesSeleccionado, 1);
    const finMes = endOfMonth(inicioMes);
    const diasMes = eachDayOfInterval({ start: inicioMes, end: finMes });
    const doc = new jsPDF() as any;
    doc.setFontSize(16);
    doc.text(`CO2 - ${format(baseDate, 'MMMM', { locale: dateLocale }).toUpperCase()} ${anioSeleccionado}`, 14, 15);
    doc.setFontSize(10);
    const rows = diasMes.map((dia) => {
      const fechaStr = format(dia, 'yyyy-MM-dd');
      const consumido = getMttoCo2ConsumptionForDate(fechaStr);
      const vp = calcularKgCo2ParaFecha(fechaStr);
      const rendimiento = consumido > 0 && vp > 0 ? (consumido / vp) : 0;
      const diaNombre = format(dia, 'EEEE', { locale: dateLocale }).toUpperCase();
      return [
        format(dia, 'dd/MM/yyyy'),
        diaNombre,
        consumido ? Number(consumido.toFixed(2)) : '',
        vp ? Number(vp.toFixed(2)) : '',
        rendimiento ? Number(rendimiento.toFixed(2)) : '',
      ];
    });
    const totalConsumido = diasMes.reduce((acc, dia) => {
      const fechaStr = format(dia, 'yyyy-MM-dd');
      return acc + getMttoCo2ConsumptionForDate(fechaStr);
    }, 0);
    const totalVP = diasMes.reduce((acc, dia) => {
      const fechaStr = format(dia, 'yyyy-MM-dd');
      return acc + calcularKgCo2ParaFecha(fechaStr);
    }, 0);
    const totalRendimiento = totalConsumido > 0 && totalVP > 0 ? (totalConsumido / totalVP) : 0;
    rows.push(['', 'TOTAL', Number(formatAguaDisplay(totalConsumido).replace(/\./g, '').replace(',', '.')), Number(formatAguaDisplay(totalVP).replace(/\./g, '').replace(',', '.')), Number(formatAguaDisplay(totalRendimiento).replace(/\./g, '').replace(',', '.'))]);
    autoTable(doc, {
      startY: 22,
      head: [['FECHA', 'DIA', 'KG.CO2 CONSUMIDO', 'KG.CO2.VP', 'RENDIMIENTO CO2']],
      body: rows,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold', halign: 'center' },
      bodyStyles: { fontSize: 9, halign: 'center' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      footStyles: { fillColor: [226, 232, 240], fontStyle: 'bold' },
      didParseCell: (data: any) => {
        if (data.section === 'foot') {
          data.cell.styles.fillColor = [226, 232, 240];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });
    doc.save(`CO2_Mensual_${anioSeleccionado}_${String(mesSeleccionado + 1).padStart(2, '0')}.pdf`);
  };
  const generarPDFAguaMensual = async () => {
    if (typeof window === 'undefined') return;
    const [{ default: jsPDF }, { autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const baseDate = insumosFecha || new Date();
    const mesSeleccionado = baseDate.getMonth();
    const anioSeleccionado = baseDate.getFullYear();
    const inicioMes = new Date(anioSeleccionado, mesSeleccionado, 1);
    const finMes = endOfMonth(inicioMes);
    const diasMes = eachDayOfInterval({ start: inicioMes, end: finMes });
    const doc = new jsPDF() as any;
    doc.setFontSize(16);
    doc.text(`AGUA - ${format(baseDate, 'MMMM', { locale: dateLocale }).toUpperCase()} ${anioSeleccionado}`, 14, 15);
    doc.setFontSize(10);
    const rows = diasMes.map((dia) => {
      const fechaStr = format(dia, 'yyyy-MM-dd');
      const consumido = getAguaConsumoNumber(fechaStr);
      const vp = calcularLitrosAguaParaFecha(fechaStr);
      const rendimiento = consumido > 0 && vp > 0 ? formatAguaDisplay(consumido / vp) : '0,00';
      const diaNombre = format(dia, 'EEEE', { locale: dateLocale }).toUpperCase();
      return [
        format(dia, 'dd/MM/yyyy'),
        diaNombre,
        consumido ? Number(formatAguaDisplay(consumido).replace(/\./g, '').replace(',', '.')) : '',
        vp ? Number(formatAguaDisplay(vp).replace(/\./g, '').replace(',', '.')) : '',
        rendimiento ? Number(formatAguaDisplay(rendimiento).replace(/\./g, '').replace(',', '.')) : '',
      ];
    });
                                               const totalConsumido = diasMes.reduce((acc, dia) => {
                                                 const fechaStr = format(dia, 'yyyy-MM-dd');
                                                 return acc + getAguaConsumoNumber(fechaStr);
                                               }, 0);
    const totalVP = diasMes.reduce((acc, dia) => {
      const fechaStr = format(dia, 'yyyy-MM-dd');
      return acc + calcularLitrosAguaParaFecha(fechaStr);
    }, 0);
    const totalRendimiento = totalConsumido > 0 && totalVP > 0 ? formatAguaDisplay(totalConsumido / totalVP) : '0,00';
    rows.push(['', 'TOTAL', Number(formatAguaDisplay(totalConsumido).replace(/\./g, '').replace(',', '.')), Number(formatAguaDisplay(totalVP).replace(/\./g, '').replace(',', '.')), Number(formatAguaDisplay(totalRendimiento).replace(/\./g, '').replace(',', '.'))]);
    autoTable(doc, {
      startY: 22,
      head: [['FECHA', 'DIA', 'LITROS.AGUA CONSUMIDO', 'LITROS.AGUA.VP', 'RENDIMIENTO AGUA']],
      body: rows,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold', halign: 'center' },
      bodyStyles: { fontSize: 9, halign: 'center' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      footStyles: { fillColor: [226, 232, 240], fontStyle: 'bold' },
      didParseCell: (data: any) => {
        if (data.section === 'foot') {
          data.cell.styles.fillColor = [226, 232, 240];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });
    doc.save(`AGUA_Mensual_${anioSeleccionado}_${String(mesSeleccionado + 1).padStart(2, '0')}.pdf`);
  };
  const generarPDFRSemanalAgua = async () => {
    if (typeof window === 'undefined') return;
    const [{ default: jsPDF }, { autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const days = getWeekDays(rSemanalWeekStartDate).filter((day) => {
      const dayMonth = day.getMonth() + 1;
      const dayYear = day.getFullYear();
      return dayMonth === rSemanalSelectedMonth && dayYear === rSemanalSelectedYear;
    });
    const doc = new jsPDF() as any;
    doc.setFontSize(16);
    doc.text(`AGUA - SEMANA ${getISOWeek(rSemanalWeekStartDate)} - ${rSemanalMonthOptions.find(m => m.value === String(rSemanalSelectedMonth))?.label?.toUpperCase()} ${rSemanalSelectedYear}`, 14, 15);
    doc.setFontSize(10);
    const rows = days.map((dia) => {
      const fechaStr = format(dia, 'yyyy-MM-dd');
      const consumido = getAguaConsumoNumber(fechaStr);
      const vp = calcularLitrosAguaParaFecha(fechaStr);
      const rendimiento = consumido > 0 && vp > 0 ? formatAguaDisplay(consumido / vp) : '0,00';
      const diaNombre = format(dia, 'EEEE', { locale: dateLocale }).toUpperCase();
      return [
        format(dia, 'dd/MM/yyyy'),
        diaNombre,
        consumido ? Number(formatAguaDisplay(consumido).replace(/\./g, '').replace(',', '.')) : '',
        vp ? Number(formatAguaDisplay(vp).replace(/\./g, '').replace(',', '.')) : '',
        rendimiento ? Number(formatAguaDisplay(rendimiento).replace(/\./g, '').replace(',', '.')) : '',
      ];
    });
    const totalConsumido = days.reduce((acc, dia) => {
      const fechaStr = format(dia, 'yyyy-MM-dd');
      return acc + getAguaConsumoNumber(fechaStr);
    }, 0);
    const totalVP = days.reduce((acc, dia) => {
      const fechaStr = format(dia, 'yyyy-MM-dd');
      return acc + calcularLitrosAguaParaFecha(fechaStr);
    }, 0);
    const totalRendimiento = totalConsumido > 0 && totalVP > 0 ? formatAguaDisplay(totalConsumido / totalVP) : '0,00';
    rows.push(['', 'TOTAL', Number(formatAguaDisplay(totalConsumido).replace(/\./g, '').replace(',', '.')), Number(formatAguaDisplay(totalVP).replace(/\./g, '').replace(',', '.')), Number(formatAguaDisplay(totalRendimiento).replace(/\./g, '').replace(',', '.'))]);
    autoTable(doc, {
      startY: 22,
      head: [['FECHA', 'DIA', 'LITROS.AGUA CONSUMIDO', 'LITROS.AGUA.VP', 'RENDIMIENTO AGUA']],
      body: rows,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold', halign: 'center' },
      bodyStyles: { fontSize: 9, halign: 'center' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      footStyles: { fillColor: [226, 232, 240], fontStyle: 'bold' },
      didParseCell: (data: any) => {
        if (data.section === 'foot') {
          data.cell.styles.fillColor = [226, 232, 240];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });
    const finalY = (doc as any).lastAutoTable ? (doc as any).lastAutoTable.finalY : 80;
    const chartEl = document.getElementById('r-semanal-agua-chart');
    if (chartEl) {
      const html2canvas = (await import('html2canvas')).default;
      const canvas = await html2canvas(chartEl, { scale: 2, backgroundColor: '#ffffff' });
      const imgData = canvas.toDataURL('image/png');
      const pageWidth = doc.internal.pageSize.getWidth();
      const imgWidth = pageWidth - 28;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      const maxHeight = doc.internal.pageSize.getHeight() - finalY - 20;
      const ratio = Math.min(1, maxHeight / imgHeight);
      const finalHeight = imgHeight * ratio;
      doc.addImage(imgData, 'PNG', 14, finalY + 4, imgWidth, finalHeight);
    }
    doc.save(`AGUA_R_Semanal_Semana_${getISOWeek(rSemanalWeekStartDate)}_${rSemanalSelectedYear}.pdf`);
  };
  const [paradasSubTab, setParadasSubTab] = useState('informes-operacionales');
  const [co2ConsumoPorDia, setCo2ConsumoPorDia] = useState<Record<string, string>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('co2-consumo-por-dia');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (typeof parsed === 'object' && parsed !== null) {
            return parsed;
          }
        }
      } catch (e) {}
    }
    return {};
  });
  const [co2KgPorDia, setCo2KgPorDia] = useState<Record<string, number>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('co2-kg-por-dia');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (typeof parsed === 'object' && parsed !== null) {
            return parsed;
          }
        }
      } catch (e) {}
    }
    return {};
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem('co2-consumo-por-dia', JSON.stringify(co2ConsumoPorDia));
    localStorage.setItem('co2-kg-por-dia', JSON.stringify(co2KgPorDia));
  }, [co2ConsumoPorDia, co2KgPorDia]);
  const [isAutoUpdatingAgua, setIsAutoUpdatingAgua] = useState(false);
  const [aguaDiarioData, setAguaDiarioData] = useState<Record<string, { cajas2L: string; cajas1L: string; cajas1_5L: string; cajas04L: string }>>(() => {
    const initial: Record<string, { cajas2L: string; cajas1L: string; cajas1_5L: string; cajas04L: string }> = {};
    const sabores = ['GLUP COLA', 'GLUP FRESH', 'GLUP UVA', 'GLUP PIÑA', 'GLUP NARANJA', 'GLUP KOLITA', 'GLUP MANZANA VERDE', 'GLUP PONCHE', 'GLUP CHICLE', 'GLUP PIÑA PARCHITA', 'GLUP MANZANA ROJA', 'JUSTY NARANJA', 'JUSTY DURAZNO', 'JUSTY MANDARINA', 'JUSTY SANDIA', 'JUSTY LIMON', 'JUSTY TAMARINDO', 'JUSTY MANZANA', 'JUSTY PERA', 'VITA TEA DURAZNO', 'VITA TEA LIMON'];
    sabores.forEach(sabor => {
      initial[sabor] = { cajas2L: '', cajas1L: '', cajas1_5L: '', cajas04L: '' };
    });
    return initial;
  });
   useEffect(() => {
    if (!insumosFecha || typeof window === 'undefined' || isNaN(insumosFecha.getTime())) return;
    const fechaStr = format(startOfDay(insumosFecha), 'yyyy-MM-dd');
    const ordenesDelDia = (ordenes || []).filter(orden =>
      orden.dias.some(dia => dia.fechaInicio === fechaStr)
    );
    const tabla: Record<string, { cajas2L: string; cajas1L: string; cajas1_5L: string; cajas04L: string }> = {};
    const sabores = ['GLUP COLA', 'GLUP FRESH', 'GLUP UVA', 'GLUP PIÑA', 'GLUP NARANJA', 'GLUP KOLITA', 'GLUP MANZANA VERDE', 'GLUP PONCHE', 'GLUP CHICLE', 'GLUP PIÑA PARCHITA', 'GLUP MANZANA ROJA', 'JUSTY NARANJA', 'JUSTY DURAZNO', 'JUSTY MANDARINA', 'JUSTY SANDIA', 'JUSTY LIMON', 'JUSTY TAMARINDO', 'JUSTY MANZANA', 'JUSTY PERA', 'VITA TEA DURAZNO', 'VITA TEA LIMON'];
    sabores.forEach(sabor => {
      tabla[sabor] = { cajas2L: '', cajas1L: '', cajas1_5L: '', cajas04L: '' };
    });
    if (ordenesDelDia.length > 0) {
      ordenesDelDia.forEach(orden => {
        orden.dias.forEach(dia => {
          if (dia.fechaInicio !== fechaStr) return;
          const row = tabla[orden.sabor];
          if (!row) return;
          const totalDia = (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0) + (Number(dia.cajas4) || 0);
          if (orden.linea >= 1 && orden.linea <= 4 && totalDia > 0) {
            row.cajas2L = String((Number(row.cajas2L) || 0) + totalDia);
          }
          if (orden.linea === 7 && totalDia > 0) {
            row.cajas1L = String((Number(row.cajas1L) || 0) + totalDia);
          }
          if (orden.linea === 5 && totalDia > 0) {
            row.cajas1_5L = String((Number(row.cajas1_5L) || 0) + totalDia);
          }
          if (orden.linea === 6 && totalDia > 0) {
            row.cajas04L = String((Number(row.cajas04L) || 0) + totalDia);
          }
        });
      });
    }
    setIsAutoUpdatingAgua(true);
    setAguaDiarioData(tabla);
    setIsAutoUpdatingAgua(false);
  }, [insumosFecha, ordenes]);
  const [aguaConsumoPorDia, setAguaConsumoPorDia] = useState<Record<string, string>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('agua-consumo-por-dia');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (typeof parsed === 'object' && parsed !== null) {
            return parsed;
          }
        }
      } catch (e) {}
    }
    return {};
  });
  const [aguaKgPorDia, setAguaKgPorDia] = useState<Record<string, number>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('agua-kg-por-dia');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (typeof parsed === 'object' && parsed !== null) {
            return parsed;
          }
        }
      } catch (e) {}
    }
    return {};
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem('agua-consumo-por-dia', JSON.stringify(aguaConsumoPorDia));
    localStorage.setItem('agua-kg-por-dia', JSON.stringify(aguaKgPorDia));
  }, [aguaConsumoPorDia, aguaKgPorDia]);
   const [produccionSubTab, setProduccionSubTab] = useState('planificadas');
   const [planificadasSubTab, setPlanificadasSubTab] = useState('porturno');
   const [planificadasTurnoSubTab, setPlanificadasTurnoSubTab] = useState('diurno');
   const [producidasSubTab, setProducidasSubTab] = useState('porturno');
   const [producidasTurnoSubTab, setProducidasTurnoSubTab] = useState('diurno');
  const [ttSubTab, setTtSubTab] = useState('porturno');
  const [produccionMes, setProduccionMes] = useState<Date>(() => startOfMonth(new Date()));
  const [produccionFecha, setProduccionFecha] = useState<Date | undefined>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('selected-produccion-fecha');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed) return new Date(parsed);
        }
      } catch (e) {}
    }
    return new Date();
  });
  const produccionFechaKey = produccionFecha ? format(produccionFecha, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd');
  const producidasStore = useRemoteCollection<Record<string, { diurno: ProducidasTabla; nocturno: ProducidasTabla }>>(
    'planta-produccion-producidas',
    {},
    undefined,
    activeModule === 'planta' && activeTab === 'produccion',
  );
  const producidasDia = producidasStore.data[produccionFechaKey] || { diurno: nuevaTabla(), nocturno: nuevaTabla() };
  const producidasDiurno = producidasDia.diurno;
  const producidasNocturno = producidasDia.nocturno;
  const setProducidasDiurno = (val: ProducidasTabla) => {
    producidasStore.setData((prev) => ({
      ...prev,
      [produccionFechaKey]: { ...(prev[produccionFechaKey] || { diurno: nuevaTabla(), nocturno: nuevaTabla() }), diurno: val }
    }));
  };
  const setProducidasNocturno = (val: ProducidasTabla) => {
    producidasStore.setData((prev) => ({
      ...prev,
      [produccionFechaKey]: { ...(prev[produccionFechaKey] || { diurno: nuevaTabla(), nocturno: nuevaTabla() }), nocturno: val }
    }));
  };
  const velocidadesDtStore = useRemoteCollection<Record<string, { td: string[], tn: string[] }>>(
    'planta-velocidades-bpm',
    {},
    undefined,
    activeModule === 'planta' && activeTab === 'produccion',
  );
  const velocidadesDtRaw = velocidadesDtStore.data[produccionFechaKey];
  const velocidadesDt = velocidadesDtRaw && typeof velocidadesDtRaw === 'object' && !Array.isArray(velocidadesDtRaw) && Array.isArray(velocidadesDtRaw.td) && velocidadesDtRaw.td.length >= 7
    ? velocidadesDtRaw
    : { td: Array.from({ length: 7 }, () => ''), tn: Array.from({ length: 7 }, () => '') };
  const setVelocidadesDt = (turno: 'td' | 'tn', val: string[]) => {
    velocidadesDtStore.setData((prev) => ({ ...prev, [produccionFechaKey]: { ...(prev[produccionFechaKey] || { td: Array.from({ length: 7 }, () => ''), tn: Array.from({ length: 7 }, () => '') }), [turno]: val } }));
  };
  const hrsPagadasStore = useRemoteCollection<Record<string, string[]>>(
    'planta-hrs-pagadas',
    {},
    undefined,
    activeModule === 'planta' && activeTab === 'produccion',
  );
  const hrsPagadasDia = hrsPagadasStore.data[produccionFechaKey] || Array.from({ length: 7 }, () => '');
  const setHrsPagadasDia = (val: string[]) => {
    hrsPagadasStore.setData((prev) => ({ ...prev, [produccionFechaKey]: val }));
  };
  const hrsPagadasDtStore = useRemoteCollection<Record<string, { td: string[], tn: string[] }>>(
    'planta-hrs-pagadas-dt',
    {},
    undefined,
    activeModule === 'planta' && activeTab === 'produccion',
  );
  const hrsPagadasDtRaw = hrsPagadasDtStore.data[produccionFechaKey];
  const hrsPagadasDt = hrsPagadasDtRaw && typeof hrsPagadasDtRaw === 'object' && !Array.isArray(hrsPagadasDtRaw) && Array.isArray(hrsPagadasDtRaw.td)
    ? hrsPagadasDtRaw
    : { td: Array.from({ length: 7 }, () => ''), tn: Array.from({ length: 7 }, () => '') };
  const setHrsPagadasDt = (turno: 'td' | 'tn', val: string[]) => {
    hrsPagadasDtStore.setData((prev) => ({ ...prev, [produccionFechaKey]: { ...(prev[produccionFechaKey] || { td: Array.from({ length: 7 }, () => ''), tn: Array.from({ length: 7 }, () => '') }), [turno]: val } }));
  };
  const hrsProgramadasStore = useRemoteCollection<Record<string, string[]>>(
    'planta-hrs-programadas',
    {},
    undefined,
    activeModule === 'planta' && activeTab === 'produccion',
  );
  const hrsProgramadasDia = hrsProgramadasStore.data[produccionFechaKey] || Array.from({ length: 7 }, () => '');
  const setHrsProgramadasDia = (val: string[]) => {
    hrsProgramadasStore.setData((prev) => ({ ...prev, [produccionFechaKey]: val }));
  };
  const hrsProgramadasDtStore = useRemoteCollection<Record<string, { td: string[], tn: string[] }>>(
    'planta-hrs-programadas-dt',
    {},
    undefined,
    activeModule === 'planta' && activeTab === 'produccion',
  );
  const activeModuleCollectionsLoading =
    (activeModule === 'insumos' && (
      (insumosSubTab === 'co2' && !mttoCo2Consumption.isLoaded) ||
      (insumosSubTab === 'agua' && !ptabAguaStore.isLoaded)
    )) ||
    (activeModule === 'mtto' && !mttoCo2Consumption.isLoaded) ||
    (activeModule === 'planta' && (
      activeTab === 'ciclos'
        ? !ciclosDiasStore.isLoaded
        : activeTab === 'produccion'
          ? [
            producidasStore,
            velocidadesDtStore,
            hrsPagadasStore,
            hrsPagadasDtStore,
            hrsProgramadasStore,
            hrsProgramadasDtStore,
          ].some((store) => !store.isLoaded)
          : [informesOperacionalesStore, ordenesTrabajoStore].some((store) => !store.isLoaded)
    )) ||
    (activeModule === 'procesos' && (
      procesosSubTab === 'sala-jarabe'
        ? [consumoLineasStore, glupStore, justyStore].some((store) => !store.isLoaded)
        : procesosSubTab === 'ptab' && (
          (ptabTab !== 'insumos' && !ptabAguaStore.isLoaded) ||
          (ptabTab === 'insumos' && !ptabInsumosStore.isLoaded) ||
          (ptabTab === 'r-semanal' && !rSemanalAguaStore.isLoaded)
        )
    ));
  const hrsProgramadasDtRaw = hrsProgramadasDtStore.data[produccionFechaKey];
  const hrsProgramadasDt = hrsProgramadasDtRaw && typeof hrsProgramadasDtRaw === 'object' && !Array.isArray(hrsProgramadasDtRaw) && Array.isArray(hrsProgramadasDtRaw.td)
    ? hrsProgramadasDtRaw
    : { td: Array.from({ length: 7 }, () => ''), tn: Array.from({ length: 7 }, () => '') };
  const setHrsProgramadasDt = (turno: 'td' | 'tn', val: string[]) => {
    hrsProgramadasDtStore.setData((prev) => ({ ...prev, [produccionFechaKey]: { ...(prev[produccionFechaKey] || { td: Array.from({ length: 7 }, () => ''), tn: Array.from({ length: 7 }, () => '') }), [turno]: val } }));
  };
  const guardarVelocidadesBPM = () => {
    velocidadesDtStore.setData((prev) => ({ ...prev, [produccionFechaKey]: { ...velocidadesDt } }));
    alert('Velocidades BPM guardadas correctamente');
  };
  const guardarHrsPagadas = () => {
    alert('Hrs Pagadas guardadas correctamente');
  };
  const guardarHrsProgramadas = () => {
    alert('Hrs Programadas guardadas correctamente');
  };
  const guardarHrsPagadasDt = (turno: 'td' | 'tn') => {
    alert(`Hrs Pagadas ${turno.toUpperCase()} guardadas correctamente`);
  };
  const guardarHrsProgramadasDt = (turno: 'td' | 'tn') => {
    alert(`Hrs Programadas ${turno.toUpperCase()} guardadas correctamente`);
  };
  const [reporteDiarioFecha, setReporteDiarioFecha] = useState<Date | undefined>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('selected-reporte-diario-fecha');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed) return new Date(parsed);
        }
      } catch (e) {}
    }
    return new Date();
  });
  const [allInformesOperacionales, setAllInformesOperacionales] = useState<any[]>([]);
  const [allOrdenesTrabajo, setAllOrdenesTrabajo] = useState<any[]>([]);
  const [allOrdenesSap, setAllOrdenesSap] = useState<any[]>([]);
  const [reporteDataLoaded, setReporteDataLoaded] = useState(false);
  const [reporteSubTab, setReporteSubTab] = useState('diario');
  const loadResumenParadas = useCallback(async (
    { startDate, endDate }: { startDate: string; endDate: string },
    signal: AbortSignal,
  ) => {
    const query = new URLSearchParams({ startDate, endDate, summary: 'stoppages' });
    const response = await fetch(`/api/collection/planta-informes-operacionales?${query.toString()}`, { cache: 'no-store', signal });
    const result = await response.json();
    if (!response.ok) throw new Error(typeof result?.error === 'string' ? result.error : 'No se pudieron cargar las paradas del período.');
    if (!Array.isArray(result)) throw new Error('La respuesta de paradas no tiene un formato válido.');
    return result;
  }, []);
  const loadParadasDetallePeriodo = useCallback(async (
    { startDate, endDate }: { startDate: string; endDate: string },
    signal: AbortSignal,
  ) => {
    const query = new URLSearchParams({ startDate, endDate, summary: 'stoppage-details' });
    const response = await fetch(`/api/collection/planta-informes-operacionales?${query.toString()}`, { cache: 'no-store', signal });
    const result = await response.json();
    if (!response.ok) throw new Error(typeof result?.error === 'string' ? result.error : 'No se pudieron cargar los detalles de paradas.');
    if (!Array.isArray(result)) throw new Error('La respuesta de detalles de paradas no tiene un formato válido.');
    return result;
  }, []);
  const [resumenSemanalSubTab, setResumenSemanalSubTab] = useState('resumen');
  const [resumenSemanalTendenciasSubTab, setResumenSemanalTendenciasSubTab] = useState<'alcance' | 'paradas'>('alcance');
  const [resumenSemanalWeekStartDate, setResumenSemanalWeekStartDate] = useState(new Date());
  const [resumenSemanalTendenciasInicio, setResumenSemanalTendenciasInicio] = useState(() => obtenerClaveSemanaISO(new Date()));
  const [resumenSemanalTendenciasFin, setResumenSemanalTendenciasFin] = useState(() => obtenerClaveSemanaISO(new Date()));
  const [ptSubTab, setPtSubTab] = useState('TDiurno');
  const [resumenMensualDate, setResumenMensualDate] = useState(() => new Date());
  const [resumenMensualSubTab, setResumenMensualSubTab] = useState<'mes' | 'pt' | 'tendencias'>('mes');
  const [resumenMensualTendenciasSubTab, setResumenMensualTendenciasSubTab] = useState<'alcance' | 'paradas'>('alcance');
  const [resumenMensualTendenciasInicio, setResumenMensualTendenciasInicio] = useState(() => format(new Date(), 'yyyy-MM'));
  const [resumenMensualTendenciasFin, setResumenMensualTendenciasFin] = useState(() => format(new Date(), 'yyyy-MM'));
  const [resumenMensualPtSubTab, setResumenMensualPtSubTab] = useState<'TDiurno' | 'TNocturno'>('TDiurno');
  const resumenSemanalFechaInicio = useMemo(
    () => startOfWeek(resumenSemanalWeekStartDate, { weekStartsOn: 1 }),
    [resumenSemanalWeekStartDate]
  );
  const resumenMensualFechaInicio = useMemo(() => startOfMonth(resumenMensualDate), [resumenMensualDate]);
  const resumenSemanalWeekDates = useMemo(() => {
    return Array.from({ length: 7 }, (_, index) => format(addDays(resumenSemanalFechaInicio, index), 'yyyy-MM-dd'));
  }, [resumenSemanalFechaInicio]);
  const resumenMensualFechas = useMemo(() => {
    return eachDayOfInterval({ start: resumenMensualFechaInicio, end: endOfMonth(resumenMensualDate) })
      .map((day) => format(day, 'yyyy-MM-dd'));
  }, [resumenMensualFechaInicio, resumenMensualDate]);
  const resumenSemanalTendenciasRango = useMemo(() => {
    const inicio = obtenerInicioSemanaISO(resumenSemanalTendenciasInicio);
    const fin = obtenerInicioSemanaISO(resumenSemanalTendenciasFin);
    return {
      fechaInicio: format(inicio, 'yyyy-MM-dd'),
      fechaFin: format(addDays(fin, 6), 'yyyy-MM-dd'),
    };
  }, [resumenSemanalTendenciasFin, resumenSemanalTendenciasInicio]);
  const resumenMensualTendenciasRango = useMemo(() => {
    const [anioInicio, mesInicio] = resumenMensualTendenciasInicio.split('-').map(Number);
    const [anioFin, mesFin] = resumenMensualTendenciasFin.split('-').map(Number);
    const inicio = startOfMonth(new Date(anioInicio, mesInicio - 1, 1));
    const fin = endOfMonth(new Date(anioFin, mesFin - 1, 1));
    return {
      fechaInicio: format(inicio, 'yyyy-MM-dd'),
      fechaFin: format(fin, 'yyyy-MM-dd'),
    };
  }, [resumenMensualTendenciasFin, resumenMensualTendenciasInicio]);
  const reporteDataRangeKey = useMemo(() => {
    if (activeModule !== 'planta') return '';

    const semanaInicio = resumenSemanalFechaInicio;
    const semanaFin = addDays(semanaInicio, 6);
    const mesInicio = resumenMensualFechaInicio;
    const rangoSemanal = [
      format(semanaInicio, 'yyyy-MM-dd'),
      format(semanaFin, 'yyyy-MM-dd'),
    ];
    const rangoMensual = [
      format(mesInicio, 'yyyy-MM-dd'),
      format(endOfMonth(resumenMensualDate), 'yyyy-MM-dd'),
    ];

    if (activeTab === 'reporte') {
      const fechaReporte = reporteDiarioFecha || new Date();
      const fechaInicioConsulta = fechaReporte < semanaInicio ? fechaReporte : semanaInicio;
      const fechaFinConsulta = fechaReporte > semanaFin ? fechaReporte : semanaFin;
      return JSON.stringify({
        ranges: [
          [format(fechaInicioConsulta, 'yyyy-MM-dd'), format(fechaFinConsulta, 'yyyy-MM-dd')],
          rangoMensual,
        ],
        summaryStopsOnly: reporteSubTab === 'resumen',
      });
    }
    if (activeTab === 'resumen-semanal') return JSON.stringify({ ranges: [rangoSemanal], summaryStopsOnly: false });
    if (activeTab === 'resumen-mensual') return JSON.stringify({ ranges: [rangoMensual], summaryStopsOnly: false });
    return '';
  }, [
    activeModule,
    activeTab,
    reporteSubTab,
    reporteDiarioFecha,
    resumenSemanalFechaInicio,
    resumenMensualFechaInicio,
  ]);

  useEffect(() => {
    if (!reporteDataRangeKey) {
      setReporteDataLoaded(false);
      return;
    }
    const controller = new AbortController();
    const cargarTodo = async () => {
      setReporteDataLoaded(false);
      try {
        const { ranges: rangos, summaryStopsOnly } = JSON.parse(reporteDataRangeKey) as {
          ranges: [string, string][];
          summaryStopsOnly: boolean;
        };
        const [respuestasColecciones, sapRes] = await Promise.all([
          Promise.all(
            rangos.flatMap(([startDate, endDate]) => {
              const informesQuery = new URLSearchParams({ startDate, endDate });
              if (summaryStopsOnly) informesQuery.set('summary', 'stoppages');
              const ordenesQuery = new URLSearchParams({ startDate, endDate });
              return summaryStopsOnly
                ? [fetch(`/api/collection/planta-ordenes-trabajo?${ordenesQuery.toString()}`, {
                  cache: 'no-store',
                  signal: controller.signal,
                })]
                : [
                  fetch(`/api/collection/planta-informes-operacionales?${informesQuery.toString()}`, {
                    cache: 'no-store',
                    signal: controller.signal,
                  }),
                  fetch(`/api/collection/planta-ordenes-trabajo?${ordenesQuery.toString()}`, {
                    cache: 'no-store',
                    signal: controller.signal,
                  }),
                ];
            }),
          ),
          fetch('/api/data?section=ordenesSap', { cache: 'no-store', signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;

        const datosColecciones = await Promise.all(
          respuestasColecciones.map((response) => response.ok ? response.json() : []),
        );
        const combinarPorId = (filasPorRango: unknown[][]) => {
          const unicos = new Map<string, any>();
          filasPorRango.flat().forEach((fila) => {
            if (!fila || typeof fila !== 'object') return;
            const id = (fila as any).id;
            const key = id == null ? JSON.stringify(fila) : String(id);
            unicos.set(key, fila);
          });
          return Array.from(unicos.values());
        };
        setAllInformesOperacionales(summaryStopsOnly ? [] : combinarPorId(datosColecciones.filter((_, index) => index % 2 === 0)));
        setAllOrdenesTrabajo(combinarPorId(summaryStopsOnly ? datosColecciones : datosColecciones.filter((_, index) => index % 2 === 1)));
        if (sapRes.ok) {
          const sap = await sapRes.json();
          setAllOrdenesSap(Array.isArray(sap?.ordenesSap) ? sap.ordenesSap : []);
        } else {
          setAllOrdenesSap([]);
        }
      } catch (e) {
        if (controller.signal.aborted) return;
        console.error('Error cargando datos completos para reporte', e);
        setAllInformesOperacionales([]);
        setAllOrdenesTrabajo([]);
        setAllOrdenesSap([]);
      } finally {
        if (!controller.signal.aborted) setReporteDataLoaded(true);
      }
    };
    void cargarTodo();
    return () => controller.abort();
  }, [reporteDataRangeKey]);
  const allTasks = useMemo(() => {
    if (!weeklyData) return tasks || [];
    return Object.values(weeklyData).flatMap(week => week.tasks || []);
  }, [weeklyData, tasks]);
  const [reporteTendenciasSubTab, setReporteTendenciasSubTab] = useState<'alcance' | 'paradas'>('alcance');
  const [turnoSubTab, setTurnoSubTab] = useState<'diurno' | 'nocturno' | 'dt'>('diurno');
  const [dtSubTab, setDtSubTab] = useState<'td' | 'tn'>('td');
  const [printMode, setPrintMode] = useState('');
  const [purchasingSummaryPrintData, setPurchasingSummaryPrintData] = useState<PurchasingSummaryPrintData | null>(null);
  const [printWeekStart, setPrintWeekStart] = useState<string>('');
  const [calcPrintStartDate, setCalcPrintStartDate] = useState<Date>(new Date());
  const [calcPrintEndDate, setCalcPrintEndDate] = useState<Date>(new Date());
  const [calcPrintAvailability, setCalcPrintAvailability] = useState<Record<string, number>>({});
  const [jarabesPrintMode, setJarabesPrintMode] = useState('');
  const [jarabesPrintHtml, setJarabesPrintHtml] = useState('');
  // Físico total semanal de jarabes (clave: "semana yyyy-MM-dd|mes yyyy-MM")
  const [jarabesWeeklyFisico, setJarabesWeeklyFisico] = useState<Record<string, number>>({});
  const ORIGINAL_DOCUMENT_TITLE = 'Data Pro - Planificación Eficiente';
  const [selectedLine, setSelectedLine] = useState('1');
  const [ordenesSapActiveLinea, setOrdenesSapActiveLinea] = useState<number>(1);
  const [selectedFechaSap, setSelectedFechaSap] = useState<Date | undefined>(undefined);
  const [selectedFechaSapInitialized, setSelectedFechaSapInitialized] = useState(false);
  const [seguimientoVista, setSeguimientoVista] = useState<'enfardadora' | 'etiquetadora'>('enfardadora');

  const PROD_DAY_START_HOUR = 7;
  const PROD_DAY_END_NEXT_HOUR = 7;

  const repartirTurno = (task: ScheduledTask, fecha: Date) => {
    const prodDayStart = new Date(fecha);
    prodDayStart.setHours(PROD_DAY_START_HOUR, 0, 0, 0);
    const prodDayEnd = new Date(prodDayStart);
    prodDayEnd.setDate(prodDayEnd.getDate() + 1);
    prodDayEnd.setHours(PROD_DAY_END_NEXT_HOUR, 0, 0, 0);

    const totalTaskDuration = task.endTime.getTime() - task.startTime.getTime();
    if (totalTaskDuration <= 0) return { diurno: 0, nocturno: 0 };

    const currentStart = task.startTime < prodDayStart ? prodDayStart : task.startTime;
    const currentEnd = task.endTime > prodDayEnd ? prodDayEnd : task.endTime;
    if (currentStart >= currentEnd) return { diurno: 0, nocturno: 0 };

    const qty = Number(task.quantity) || 0;
    const splitTime = new Date(prodDayStart);
    splitTime.setHours(SHIFT_SPLIT_HOUR, SHIFT_SPLIT_MINUTE, 0, 0);

    let diurno = 0;
    let nocturno = 0;
    if (currentStart < splitTime) {
      const dEnd = currentEnd < splitTime ? currentEnd : splitTime;
      diurno = ((dEnd.getTime() - currentStart.getTime()) / totalTaskDuration) * qty;
    }
    if (currentEnd > splitTime) {
      const nStart = currentStart > splitTime ? currentStart : splitTime;
      nocturno = ((currentEnd.getTime() - nStart.getTime()) / totalTaskDuration) * qty;
    }

    return { diurno, nocturno };
  };

  const sumarTablaTurno = (turno: 'diurno' | 'nocturno', tareasPersonalizadas?: ScheduledTask[]) => {
    const tareas = tareasPersonalizadas || tasks;
    const fecha = produccionFecha || new Date();
    const tabla: Record<string, Record<number, number>> = {};
    PRODUCT_LIST.forEach(sabor => {
      tabla[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
    });
    tareas.forEach(task => {
      const sabor = String(task.name || '').trim();
      const linea = Number(task.lineId);
      if (!sabor || !linea || linea < 1 || linea > 7) return;
      const { diurno, nocturno } = repartirTurno(task, fecha);
      const valor = turno === 'diurno' ? diurno : nocturno;
      if (valor > 0) {
        tabla[sabor][linea] = (tabla[sabor][linea] || 0) + Math.round(valor);
      }
    });
    return tabla;
  };

  const getPlanificadasPorDia = (tareas: ScheduledTask[]) => {
    const mapa: Record<
      string,
      Record<
        string,
        Record<
          number,
          {
            diurno: number;
            nocturno: number;
          }
        >
      >
    > = {};

    const getProdDayStart = (date: Date) => {
      const d = new Date(date);
      d.setHours(0, 0, 0, 0);
      if (date.getHours() < PROD_DAY_START_HOUR) {
        d.setDate(d.getDate() - 1);
      }
      return d;
    };

    tareas.forEach(task => {
      const sabor = String(task.name || '').trim();
      const linea = Number(task.lineId);
      if (!sabor || !linea || linea < 1 || linea > 7) return;

      const start = new Date(task.startTime);
      const end = new Date(task.endTime);
      const qty = Number(task.quantity) || 0;
      if (qty <= 0 || isNaN(start.getTime()) || isNaN(end.getTime())) return;

      const totalDuration = end.getTime() - start.getTime();
      if (totalDuration <= 0) return;

      const prodDayStart = getProdDayStart(start);
      const prodDayEnd = getProdDayStart(end);
      let currentDay = new Date(prodDayStart);

      while (currentDay <= prodDayEnd) {
        const dayStart = new Date(currentDay);
        dayStart.setHours(PROD_DAY_START_HOUR, 0, 0, 0);
        const dayEnd = new Date(dayStart);
        dayEnd.setDate(dayEnd.getDate() + 1);
        dayEnd.setHours(PROD_DAY_END_NEXT_HOUR, 0, 0, 0);

        const taskStartInDay = start < dayStart ? dayStart : start;
        const taskEndInDay = end > dayEnd ? dayEnd : end;

        if (taskStartInDay < taskEndInDay) {
          const splitTime = new Date(dayStart);
          splitTime.setHours(SHIFT_SPLIT_HOUR, SHIFT_SPLIT_MINUTE, 0, 0);

          let diurnoDia = 0;
          let nocturnoDia = 0;

          if (taskStartInDay < splitTime) {
            const dEnd = taskEndInDay < splitTime ? taskEndInDay : splitTime;
            diurnoDia = ((dEnd.getTime() - taskStartInDay.getTime()) / totalDuration) * qty;
          }
          if (taskEndInDay > splitTime) {
            const nStart = taskStartInDay > splitTime ? taskStartInDay : splitTime;
            nocturnoDia = ((taskEndInDay.getTime() - nStart.getTime()) / totalDuration) * qty;
          }

          const diaKey = format(currentDay, 'yyyy-MM-dd');
          if (!mapa[diaKey]) mapa[diaKey] = {};
          if (!mapa[diaKey][sabor]) mapa[diaKey][sabor] = {} as any;
          if (!mapa[diaKey][sabor][linea]) mapa[diaKey][sabor][linea] = { diurno: 0, nocturno: 0 };
          mapa[diaKey][sabor][linea].diurno += diurnoDia;
          mapa[diaKey][sabor][linea].nocturno += nocturnoDia;
        }

        currentDay.setDate(currentDay.getDate() + 1);
      }
    });

    return mapa;
  };

  const getTareasDelMes = (fechaMes: Date, data: Record<string, WeeklyData>): ScheduledTask[] => {
    const mes = fechaMes.getMonth();
    const anio = fechaMes.getFullYear();
    const monthStart = new Date(anio, mes, 1);
    const monthEnd = new Date(anio, mes + 1, 1);

    const getProdDayStart = (date: Date) => {
      const d = new Date(date);
      d.setHours(0, 0, 0, 0);
      if (date.getHours() < PROD_DAY_START_HOUR) {
        d.setDate(d.getDate() - 1);
      }
      return d;
    };

    const tareas: ScheduledTask[] = [];
    const seen = new Set<string>();
    Object.values(data).forEach(week => {
      week.tasks.forEach(task => {
        const start = new Date(task.startTime);
        const end = new Date(task.endTime);
        const taskProdStart = getProdDayStart(start);
        const taskProdEnd = getProdDayStart(end);

        if (taskProdEnd < monthStart || taskProdStart >= monthEnd) return;

        const key = `${start.getTime()}|${end.getTime()}|${task.name}|${task.lineId}|${task.quantity}`;
        if (seen.has(key)) return;
        seen.add(key);
        tareas.push(task);
      });
    });
    return tareas;
  };

  const tareasDelMesPlanta = useMemo(() => getTareasDelMes(produccionMes, weeklyData || {}), [
    produccionMes,
    weeklyData,
  ]);

  const planificadasPorDia = useMemo(() => getPlanificadasPorDia(tareasDelMesPlanta), [tareasDelMesPlanta]);
  const reporteTasks = useMemo(() => {
    const seen = new Set<string>();
    return allTasks.filter((task) => {
      const key = `${task.startTime.getTime()}|${task.endTime.getTime()}|${task.name}|${task.lineId}|${task.quantity}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [allTasks]);
  const reportePlanificadasPorDia = useMemo(() => getPlanificadasPorDia(reporteTasks), [reporteTasks]);
  const projectionReportDates = useMemo(
    () => Array.from({ length: 7 }, (_, index) => format(addDays(projectionReportWeekStart, index), 'yyyy-MM-dd')),
    [projectionReportWeekStart],
  );
  const projectionReportMissingDates = useMemo(
    () => projectionReportDates.filter((date) =>
      !getEffectiveProductionProjectionForDate(productionProjectionStore.data, date),
    ),
    [projectionReportDates, productionProjectionStore.data],
  );
  const buildProjectionReportRows = useCallback((
    dates: string[],
    labelForDate: (date: string, index: number) => string,
    scaleProjectionToPlannedTime = false,
  ) =>
    PRODUCTION_PROJECTION_LINES.map((line, index) => {
      const lineNumber = index + 1;
      const dailyValues = dates.map((date, dayIndex) => {
        const plannedByFlavor = reportePlanificadasPorDia[date] ?? {};
        const dailyPlanned = Object.values(plannedByFlavor).reduce(
          (lineTotal, byLine) => lineTotal + (byLine[lineNumber]?.diurno ?? 0) + (byLine[lineNumber]?.nocturno ?? 0),
          0,
        );
        const dailyProduced = PRODUCT_LIST.reduce(
          (lineTotal, flavor) => lineTotal + (realProductionAuto[String(lineNumber)]?.[flavor]?.[date] ?? 0),
          0,
        );
        const effectiveProjection = getEffectiveProductionProjectionForDate(productionProjectionStore.data, date);
        const plannedHours = scaleProjectionToPlannedTime
          ? getScheduledHoursForProductionDate(reporteTasks, String(lineNumber), date)
          : 24;
        return {
          date,
          dayLabel: labelForDate(date, dayIndex),
          plannedBoxes: dailyPlanned,
          producedBoxes: dailyProduced,
          projectionBoxes: Math.round((effectiveProjection?.quantities[line] ?? 0) * (plannedHours / 24)),
        };
      });
      return {
        line: `Línea ${lineNumber}`,
        plannedBoxes: Math.round(dailyValues.reduce((total, day) => total + day.plannedBoxes, 0)),
        producedBoxes: Math.round(dailyValues.reduce((total, day) => total + day.producedBoxes, 0)),
        projectionBoxes: Math.round(dailyValues.reduce((total, day) => total + day.projectionBoxes, 0)),
        dailyValues,
      };
    }),
    [productionProjectionStore.data, realProductionAuto, reportePlanificadasPorDia, reporteTasks],
  );
  const projectionReportRows = useMemo(
    () => buildProjectionReportRows(
      projectionReportDates,
      (date) => format(new Date(`${date}T12:00:00`), 'EEEE', { locale: dateLocale }),
      true,
    ),
    [buildProjectionReportRows, dateLocale, projectionReportDates],
  );
  const projectionReportMonthStart = useMemo(
    () => startOfMonth(new Date(`${projectionReportMonth}-01T12:00:00`)),
    [projectionReportMonth],
  );
  const projectionReportMonthEnd = useMemo(() => endOfMonth(projectionReportMonthStart), [projectionReportMonthStart]);
  const projectionReportMonthDates = useMemo(
    () => eachDayOfInterval({ start: projectionReportMonthStart, end: projectionReportMonthEnd })
      .filter((date) => getDay(date) !== 0)
      .map((date) => format(date, 'yyyy-MM-dd')),
    [projectionReportMonthEnd, projectionReportMonthStart],
  );
  const projectionReportMonthMissingDates = useMemo(
    () => projectionReportMonthDates.filter((date) =>
      !getEffectiveProductionProjectionForDate(productionProjectionStore.data, date),
    ),
    [projectionReportMonthDates, productionProjectionStore.data],
  );
  const projectionReportMonthWeekBuckets = useMemo(() => {
    const buckets = new Map<string, { date: string; label: string; dates: string[] }>();
    projectionReportMonthDates.forEach((date) => {
      const monday = startOfWeek(new Date(`${date}T12:00:00`), { weekStartsOn: 1 });
      const weekKey = format(monday, 'yyyy-MM-dd');
      const bucket = buckets.get(weekKey) ?? {
        date,
        label: `Semana ${getISOWeek(monday)}`,
        dates: [],
      };
      bucket.dates.push(date);
      buckets.set(weekKey, bucket);
    });
    return Array.from(buckets.values());
  }, [projectionReportMonthDates]);
  const projectionReportMonthRows = useMemo(() => {
    const monthDailyRows = buildProjectionReportRows(projectionReportMonthDates, (date) =>
      format(new Date(`${date}T12:00:00`), 'EEEE', { locale: dateLocale }),
    );
    return monthDailyRows.map((line) => {
      const weeklyValues = projectionReportMonthWeekBuckets.map((bucket) => {
        const bucketDays = line.dailyValues.filter((day) => bucket.dates.includes(day.date));
        return {
          date: bucket.date,
          dayLabel: bucket.label,
          plannedBoxes: bucketDays.reduce((total, day) => total + day.plannedBoxes, 0),
          producedBoxes: bucketDays.reduce((total, day) => total + day.producedBoxes, 0),
          projectionBoxes: bucketDays.reduce((total, day) => total + day.projectionBoxes, 0),
        };
      });
      return {
        ...line,
        plannedBoxes: Math.round(weeklyValues.reduce((total, period) => total + period.plannedBoxes, 0)),
        producedBoxes: Math.round(weeklyValues.reduce((total, period) => total + period.producedBoxes, 0)),
        projectionBoxes: Math.round(weeklyValues.reduce((total, period) => total + period.projectionBoxes, 0)),
        dailyValues: weeklyValues,
      };
    });
  }, [buildProjectionReportRows, dateLocale, projectionReportMonthDates, projectionReportMonthWeekBuckets]);
  const globalWeeklyProjectionReportRow = useMemo(
    () => aggregateProjectionReportLines(projectionReportRows, 'Global de Planta'),
    [projectionReportRows],
  );
  const globalMonthlyProjectionReportRow = useMemo(
    () => aggregateProjectionReportLines(projectionReportMonthRows, 'Global de Planta'),
    [projectionReportMonthRows],
  );
  const selectedProjectionReportRow = useMemo(
    () => filterProjectionReportLineToPlannedDays(
      projectionReportRows.find(
        (_, index) => selectedProjectionReportLine === `linea-${index + 1}`,
      ) ?? projectionReportRows[0],
    ),
    [projectionReportRows, selectedProjectionReportLine],
  );
  const selectedProjectionReportMissingDates = useMemo(
    () => selectedProjectionReportRow.dailyValues
      .filter((day) => !getEffectiveProductionProjectionForDate(productionProjectionStore.data, day.date))
      .map((day) => day.date),
    [productionProjectionStore.data, selectedProjectionReportRow],
  );
  const selectedMonthlyProjectionReportRow = projectionReportMonthRows.find(
    (_, index) => selectedProjectionReportLine === `linea-${index + 1}`,
  ) ?? projectionReportMonthRows[0];
  const projectionReportPeriodLabel = `Semana ${getISOWeek(projectionReportWeekStart)}-${getISOWeekYear(projectionReportWeekStart)} (${format(projectionReportWeekStart, 'dd/MM/yyyy')} al ${format(addDays(projectionReportWeekStart, 6), 'dd/MM/yyyy')})`;
  const projectionReportMonthLabel = format(projectionReportMonthStart, 'MMMM yyyy', { locale: dateLocale });
  const projectionReportMonthlyPeriodLabel = `Mes de ${projectionReportMonthLabel}`;
  const canAccessGlobalWeeklyReport = Boolean(
    user && getPermissionLevel(user.id, 'management', 'projection-report.global-planta.semanal') !== 'none',
  );
  const canAccessGlobalMonthlyReport = Boolean(
    user && getPermissionLevel(user.id, 'management', 'projection-report.global-planta.mensual') !== 'none',
  );
  const canAccessWeeklyLineReport = Boolean(
    user && getPermissionLevel(user.id, 'management', 'projection-report.informe-proyeccion') !== 'none',
  );
  const canAccessMonthlyLineReport = Boolean(
    user && getPermissionLevel(user.id, 'management', 'projection-report.mensual') !== 'none',
  );
  const activeProjectionReportMode = informeSubTab === 'mensual'
    ? canAccessMonthlyLineReport ? 'monthly-line' : null
    : informeSubTab === 'global-planta'
      ? globalPlantaSubTab === 'mensual'
        ? canAccessGlobalMonthlyReport ? 'global-monthly' : null
        : canAccessGlobalWeeklyReport ? 'global-weekly' : null
      : informeSubTab === 'informe-proyeccion'
        ? canAccessWeeklyLineReport ? 'weekly-line' : null
        : null;
  const activeProjectionReportInput = activeProjectionReportMode === 'weekly-line'
    ? selectedProjectionReportRow
    : activeProjectionReportMode === 'monthly-line'
      ? selectedMonthlyProjectionReportRow
      : activeProjectionReportMode === 'global-weekly'
        ? globalWeeklyProjectionReportRow
        : activeProjectionReportMode === 'global-monthly'
          ? globalMonthlyProjectionReportRow
          : null;
  const activeProjectionReportPeriodType: 'day' | 'week' =
    activeProjectionReportMode === 'monthly-line' || activeProjectionReportMode === 'global-monthly'
      ? 'week'
      : 'day';
  const activeProjectionReportPeriodLabel = activeProjectionReportPeriodType === 'day'
    ? projectionReportPeriodLabel
    : projectionReportMonthlyPeriodLabel;
  const activeProjectionReportMissingDates = activeProjectionReportMode === 'weekly-line'
    ? selectedProjectionReportMissingDates
    : activeProjectionReportMode === 'global-weekly'
      ? projectionReportMissingDates
      : projectionReportMonthMissingDates;
  const hasNoPlannedDaysForWeeklyReport = Boolean(
    activeProjectionReportMode === 'weekly-line' &&
    activeProjectionReportInput?.dailyValues.length === 0,
  );
  const projectionReportResultMatchesCurrent = Boolean(
    projectionReportResult &&
    projectionReportResultInput &&
    activeProjectionReportInput &&
    projectionReportResultInput.periodLabel === activeProjectionReportPeriodLabel &&
    projectionReportResultInput.periodType === activeProjectionReportPeriodType &&
    projectionReportResultInput.line.line === activeProjectionReportInput.line,
  );
  const downloadProjectionReportWord = async (
    report: ProductionProjectionReportOutput,
    reportInput: ProductionProjectionReportInput['line'] | null = projectionReportResultInput?.line ?? null,
    reportPeriodLabel = projectionReportResultInput?.periodLabel ?? activeProjectionReportPeriodLabel,
    reportPeriodType: 'day' | 'week' = projectionReportResultInput?.periodType ?? activeProjectionReportPeriodType,
  ) => {
    if (!reportInput) {
      setProjectionReportError('No se encontraron los datos del informe para preparar el Word.');
      return;
    }
    setIsDownloadingProjectionReport(true);
    setProjectionReportError('');
    try {
      const { downloadProductionProjectionReportDocx } = await import('@/lib/production-projection-report-docx');
      await downloadProductionProjectionReportDocx({
        periodLabel: reportPeriodLabel,
        periodType: reportPeriodType,
        line: { ...reportInput, line: report.line },
        report,
      });
    } catch (error) {
      setProjectionReportError(
        error instanceof Error
          ? `El informe se generó, pero no se pudo descargar el Word: ${error.message}`
          : 'El informe se generó, pero no se pudo descargar el Word.',
      );
    } finally {
      setIsDownloadingProjectionReport(false);
    }
  };
  const generateProjectionReport = async () => {
    if (!activeProjectionReportInput) {
      setProjectionReportError('Selecciona una subsección de informe válida.');
      return;
    }
    if (activeProjectionReportMode === 'weekly-line' && activeProjectionReportInput.dailyValues.length === 0) {
      setProjectionReportError('No hay días con cajas planificadas para la línea y semana seleccionadas.');
      return;
    }
    if (activeProjectionReportMissingDates.length > 0) {
      const projectionPeriod = activeProjectionReportPeriodType === 'day' ? 'la semana' : 'el mes';
      setProjectionReportError(`No hay una proyección guardada vigente para todas las fechas de ${projectionPeriod} seleccionado.`);
      return;
    }

    setIsGeneratingProjectionReport(true);
    setProjectionReportError('');
    setProjectionReportResult(null);
    setProjectionReportResultInput(null);
    const requestInput: ProductionProjectionReportInput = {
      periodLabel: activeProjectionReportPeriodLabel,
      periodType: activeProjectionReportPeriodType,
      line: activeProjectionReportInput,
    };
    try {
      const response = await fetch('/api/management/projection-report', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(requestInput),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        const message = result && typeof result === 'object' && 'error' in result && typeof result.error === 'string'
          ? result.error
          : 'No se pudo generar el informe con Gemini.';
        throw new Error(message);
      }
      if (
        !result ||
        typeof result !== 'object' ||
        !('line' in result) ||
        result.line !== activeProjectionReportInput.line ||
        !('summary' in result) ||
        typeof result.summary !== 'string' ||
        !('observations' in result) ||
        !Array.isArray(result.observations) ||
        !result.observations.every((observation) => typeof observation === 'string')
      ) {
        throw new Error('Gemini devolvió un informe con formato inválido.');
      }
      const report = result as ProductionProjectionReportOutput;
      setProjectionReportResultInput({
        periodLabel: requestInput.periodLabel,
        periodType: requestInput.periodType,
        line: requestInput.line,
      });
      setProjectionReportResult(report);
      await downloadProjectionReportWord(
        report,
        requestInput.line,
        requestInput.periodLabel,
        requestInput.periodType,
      );
    } catch (error) {
      setProjectionReportError(error instanceof Error ? error.message : 'No se pudo generar el informe con Gemini.');
    } finally {
      setIsGeneratingProjectionReport(false);
    }
  };
  const resumenSemanalTotales = useMemo(() => {
    if (activeModule !== 'planta' || activeTab !== 'resumen-semanal' || resumenSemanalSubTab !== 'resumen') return null;
    return calcularTotalesDiario(
      allInformesOperacionales,
      reporteTasks,
      realProduction,
      lineSpeeds,
      resumenSemanalFechaInicio,
      reportePlanificadasPorDia,
      allOrdenesTrabajo,
      resumenSemanalWeekDates,
      allOrdenesSap,
      'DIARIO',
      lineSpeedHistory
    );
  }, [
    activeModule,
    activeTab,
    resumenSemanalSubTab,
    allInformesOperacionales,
    reporteTasks,
    realProduction,
    lineSpeeds,
    resumenSemanalFechaInicio,
    reportePlanificadasPorDia,
    allOrdenesTrabajo,
    resumenSemanalWeekDates,
    allOrdenesSap,
    lineSpeedHistory,
  ]);
  const resumenMensualTotales = useMemo(() => {
    if (activeModule !== 'planta' || activeTab !== 'resumen-mensual' || resumenMensualSubTab !== 'mes') return null;
    return calcularTotalesDiario(
      allInformesOperacionales,
      reporteTasks,
      realProduction,
      lineSpeeds,
      resumenMensualFechaInicio,
      reportePlanificadasPorDia,
      allOrdenesTrabajo,
      resumenMensualFechas,
      allOrdenesSap,
      'DIARIO',
      lineSpeedHistory
    );
  }, [
    activeModule,
    activeTab,
    resumenMensualSubTab,
    allInformesOperacionales,
    reporteTasks,
    realProduction,
    lineSpeeds,
    resumenMensualFechaInicio,
    reportePlanificadasPorDia,
    allOrdenesTrabajo,
    resumenMensualFechas,
    allOrdenesSap,
    lineSpeedHistory,
  ]);

  const planificadasTablaDiario = useMemo(() => {
    const tabla: Record<string, Record<number, number>> = {};
    PRODUCT_LIST.forEach(sabor => {
      tabla[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
    });
    Object.values(planificadasPorDia).forEach(porSabor => {
      Object.entries(porSabor).forEach(([sabor, porLinea]) => {
        Object.entries(porLinea).forEach(([lineaStr, valores]) => {
          const linea = Number(lineaStr);
          tabla[sabor][linea] = (tabla[sabor][linea] || 0) + Math.round(valores.diurno);
        });
      });
    });
    return tabla;
  }, [planificadasPorDia]);

  const planificadasTabla = useMemo(() => {
    const tabla: Record<string, Record<number, number>> = {};
    PRODUCT_LIST.forEach(sabor => {
      tabla[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
    });
    Object.values(planificadasPorDia).forEach(porSabor => {
      Object.entries(porSabor).forEach(([sabor, porLinea]) => {
        Object.entries(porLinea).forEach(([lineaStr, valores]) => {
          const linea = Number(lineaStr);
          tabla[sabor][linea] = (tabla[sabor][linea] || 0) + Math.round(valores.nocturno);
        });
      });
    });
    return tabla;
  }, [planificadasPorDia]);

  const planificadasTablaTotal = useMemo(() => {
    const tabla: Record<string, Record<number, number>> = {};
    PRODUCT_LIST.forEach(sabor => {
      tabla[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
      [1, 2, 3, 4, 5, 6, 7].forEach(linea => {
        tabla[sabor][linea] = (planificadasTablaDiario[sabor]?.[linea] || 0) + (planificadasTabla[sabor]?.[linea] || 0);
      });
    });
    return tabla;
  }, [planificadasTablaDiario, planificadasTabla]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('selected-fecha-sap');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed) {
          setSelectedFechaSap(new Date(parsed));
          return;
        }
      }
    } catch (e) {
      console.error('Error cargando selectedFechaSap desde localStorage', e);
    } finally {
      setSelectedFechaSapInitialized(true);
    }
  }, []);

  useEffect(() => {
    if (!selectedFechaSapInitialized || typeof window === 'undefined') return;
    try {
      if (selectedFechaSap) {
        localStorage.setItem('selected-fecha-sap', JSON.stringify(selectedFechaSap));
      }
    } catch (e) {
      console.error('Error guardando selectedFechaSap en localStorage', e);
    }
  }, [selectedFechaSap, selectedFechaSapInitialized]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (produccionFecha) {
        localStorage.setItem('selected-produccion-fecha', JSON.stringify(produccionFecha));
      }
      if (!produccionFecha) return;
      setProduccionMes(startOfMonth(produccionFecha));
    } catch (e) {
      console.error('Error guardando selectedProduccionFecha o syncing produccionMes', e);
    }
  }, [produccionFecha]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (reporteDiarioFecha) {
        localStorage.setItem('selected-reporte-diario-fecha', JSON.stringify(reporteDiarioFecha));
      }
    } catch (e) {
      console.error('Error guardando selectedReporteDiarioFecha en localStorage', e);
    }
  }, [reporteDiarioFecha]);

  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'MM'));
  const [selectedYear, setSelectedYear] = useState(format(new Date(), 'yyyy'));
  const [printWorkingDate, setPrintWorkingDate] = useState<Date>(new Date());
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isEntryDialogOpen, setIsEntryDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ScheduledTask | null>(null);
  const [emitDate, setEmitDate] = useState('');
  const [paradaFiltroLinea, setParadaFiltroLinea] = useState('all');
  const [paradaFiltroTurno, setParadaFiltroTurno] = useState('all');
  const [paradaFiltroEquipo, setParadaFiltroEquipo] = useState('all');
  const [paradaFiltroTipo, setParadaFiltroTipo] = useState('all');
  const [ordenFiltroLinea, setOrdenFiltroLinea] = useState('all');
  const [ordenBusqueda, setOrdenBusqueda] = useState('');
  const [paradaFiltroFecha, setParadaFiltroFecha] = useState('');
  const [ciclosMes, setCiclosMes] = useState(format(new Date(), 'yyyy-MM'));
  const ciclosCalendario = useMemo(() => {
    const [year, month] = ciclosMes.split('-').map(Number);
    if (!year || !month) return { days: [] as string[], leadingDays: 0 };
    const firstDay = new Date(year, month - 1, 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    const leadingDays = (firstDay.getDay() + 6) % 7;
    return {
      days: Array.from({ length: daysInMonth }, (_, index) =>
        format(new Date(year, month - 1, index + 1), 'yyyy-MM-dd'),
      ),
      leadingDays,
    };
  }, [ciclosMes]);
  const [operationalReportPdfStatus, setOperationalReportPdfStatus] = useState<'idle' | 'generating' | 'error'>('idle');
  const filteredOperationalReports = useMemo(() => {
    const weekStart = plantaWeekQuery.startDate;
    const weekEnd = plantaWeekQuery.endDate;
    return informesOperacionales.filter((row) => {
      const date = String(row.fecha || '');
      return date >= weekStart &&
        date <= weekEnd &&
        (paradaFiltroLinea === 'all' || row.linea === paradaFiltroLinea) &&
        (paradaFiltroTurno === 'all' || row.turno === paradaFiltroTurno) &&
        (paradaFiltroEquipo === 'all' || row.equipo === paradaFiltroEquipo) &&
        (paradaFiltroTipo === 'all' || row.tipoParada === paradaFiltroTipo) &&
        (!paradaFiltroFecha || date === paradaFiltroFecha);
    });
  }, [
    informesOperacionales,
    plantaWeekQuery,
    paradaFiltroLinea,
    paradaFiltroTurno,
    paradaFiltroEquipo,
    paradaFiltroTipo,
    paradaFiltroFecha,
  ]);
  const generateOperationalReportsPdf = async () => {
    if (operationalReportPdfStatus === 'generating' || filteredOperationalReports.length === 0) return;
    setOperationalReportPdfStatus('generating');
    try {
      const [{ default: jsPDF }, { autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const weekNumber = getISOWeek(plantaWeekStartDate);
      const weekStart = plantaWeekQuery.startDate;
      const weekEnd = plantaWeekQuery.endDate;
      const lineOrder = (line: unknown) => {
        const index = LINES.findIndex((value) => value === line);
        return index < 0 ? Number.MAX_SAFE_INTEGER : index;
      };
      const rows = [...filteredOperationalReports].sort((a, b) =>
        lineOrder(a.linea) - lineOrder(b.linea) ||
        String(a.linea || '').localeCompare(String(b.linea || ''), 'es', { numeric: true, sensitivity: 'base' }) ||
        String(a.fecha || '').localeCompare(String(b.fecha || '')) ||
        String(a.inicioParada || '').localeCompare(String(b.inicioParada || ''))
      );
      const appliedFilters = [
        `Línea: ${paradaFiltroLinea === 'all' ? 'Todas' : paradaFiltroLinea}`,
        `Turno: ${paradaFiltroTurno === 'all' ? 'Todos' : paradaFiltroTurno}`,
        `Equipo: ${paradaFiltroEquipo === 'all' ? 'Todos' : paradaFiltroEquipo}`,
        `Tipo de parada: ${paradaFiltroTipo === 'all' ? 'Todos' : paradaFiltroTipo}`,
        `Fecha: ${paradaFiltroFecha || 'Toda la semana'}`,
      ].join('   |   ');

      doc.setFontSize(15);
      doc.setFont('helvetica', 'bold');
      doc.text('INFORMES OPERACIONALES', 8, 11);
      doc.setFontSize(9);
      doc.setFont('helvetica', 'bold');
      doc.text(`Semana ${weekNumber}   |   ${format(new Date(`${weekStart}T12:00:00`), 'dd/MM/yyyy')} - ${format(new Date(`${weekEnd}T12:00:00`), 'dd/MM/yyyy')}`, 8, 17);
      doc.setFontSize(7);
      const filterLines = doc.splitTextToSize(appliedFilters, doc.internal.pageSize.getWidth() - 16);
      doc.text(filterLines, 8, 22);
      doc.text(`Registros: ${rows.length}`, doc.internal.pageSize.getWidth() - 8, 11, { align: 'right' });

      autoTable(doc, {
        startY: 22 + filterLines.length * 4,
        margin: { left: 8, right: 8, bottom: 10 },
        head: [[
          'Fecha',
          'Sem.',
          'Turno',
          'Operador',
          'Línea',
          'Equipo',
          'Tipo de parada',
          'Inicio',
          'Fin',
          'Minutos',
          'Motivo de parada',
          'Orden',
          'Observaciones',
        ]],
        body: rows.map((row) => [
          row.fecha || '',
          String(row.semana || ''),
          row.turno || '',
          row.operador || '',
          row.linea || '',
          row.equipo || '',
          row.tipoParada || '',
          row.inicioParada || '',
          row.finParada || '',
          row.totalMin || '',
          row.falla || '',
          row.orden || '',
          row.observaciones || '',
        ]),
        styles: {
          font: 'helvetica',
          fontStyle: 'bold',
          fontSize: 6,
          cellPadding: 1.3,
          overflow: 'linebreak',
          valign: 'top',
        },
        headStyles: {
          fillColor: [26, 61, 107],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
        alternateRowStyles: { fillColor: [245, 248, 252] },
        columnStyles: {
          0: { cellWidth: 17 },
          1: { cellWidth: 9 },
          2: { cellWidth: 14 },
          3: { cellWidth: 22 },
          4: { cellWidth: 17 },
          5: { cellWidth: 25 },
          6: { cellWidth: 22 },
          7: { cellWidth: 13 },
          8: { cellWidth: 13 },
          9: { cellWidth: 12 },
          10: { cellWidth: 42 },
          11: { cellWidth: 21 },
          12: { cellWidth: 43 },
        },
        didDrawPage: () => {
          const pageCount = doc.getNumberOfPages();
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7);
          doc.text(
            `Página ${doc.getCurrentPageInfo().pageNumber} de ${pageCount}`,
            doc.internal.pageSize.getWidth() - 8,
            doc.internal.pageSize.getHeight() - 4,
            { align: 'right' },
          );
        },
      });
      doc.save(`Informes_Operacionales_Semana_${weekNumber}_${weekStart}_${weekEnd}.pdf`);
      setOperationalReportPdfStatus('idle');
    } catch (error) {
      console.error('[PLANTA] Failed to generate operational reports PDF', error);
      setOperationalReportPdfStatus('error');
    }
  };
  const [workOrdersPdfStatus, setWorkOrdersPdfStatus] = useState<'idle' | 'generating' | 'error'>('idle');
  const filteredWorkOrders = useMemo(() => {
    const query = ordenBusqueda.trim().toLowerCase();
    return ordenesTrabajoCargadas.filter((row) => {
      const matchesLine = ordenFiltroLinea === 'all' || row.linea === ordenFiltroLinea;
      const matchesSearch = !query || [
        row.orden,
        row.solicitante,
        row.falla,
        row.maquina,
        row.aviso,
        row.observaciones,
        row.descripcionFalla,
        row.descripcionAccion,
      ].filter(Boolean).some((value) => String(value).toLowerCase().includes(query));
      return matchesLine && matchesSearch;
    });
  }, [ordenesTrabajoCargadas, ordenFiltroLinea, ordenBusqueda]);
  const generateWorkOrdersPdf = async (reportType: 'full' | 'summary' = 'full') => {
    if (workOrdersPdfStatus === 'generating' || filteredWorkOrders.length === 0) return;
    setWorkOrdersPdfStatus('generating');
    try {
      const [{ default: jsPDF }, { autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
      const weekNumber = getISOWeek(plantaWeekStartDate);
      const weekStart = plantaWeekQuery.startDate;
      const weekEnd = plantaWeekQuery.endDate;
      const lineOrder = (line: unknown) => {
        const index = LINES.findIndex((value) => value === line);
        return index < 0 ? Number.MAX_SAFE_INTEGER : index;
      };
      const rows = [...filteredWorkOrders].sort((a, b) =>
        lineOrder(a.linea) - lineOrder(b.linea) ||
        String(a.linea || '').localeCompare(String(b.linea || ''), 'es', { numeric: true, sensitivity: 'base' }) ||
        String(a.fechaOrden || '').localeCompare(String(b.fechaOrden || '')) ||
        String(a.orden || '').localeCompare(String(b.orden || ''), 'es', { numeric: true, sensitivity: 'base' })
      );
      const showUser = user?.id === 'alex.mds' || user?.id === 'maria.mds';
      const appliedFilters = [
        `Línea: ${ordenFiltroLinea === 'all' ? 'Todas' : ordenFiltroLinea}`,
        `Búsqueda: ${ordenBusqueda.trim() || 'Sin búsqueda'}`,
      ].join('   |   ');

      doc.setFontSize(reportType === 'summary' ? 18 : 15);
      doc.setFont('helvetica', 'bold');
      doc.text('ÓRDENES DE TRABAJO', 8, 11);
      doc.setFontSize(reportType === 'summary' ? 11 : 9);
      doc.setFont('helvetica', 'bold');
      doc.text(`Semana ${weekNumber}   |   ${format(new Date(`${weekStart}T12:00:00`), 'dd/MM/yyyy')} - ${format(new Date(`${weekEnd}T12:00:00`), 'dd/MM/yyyy')}`, 8, 17);
      doc.setFontSize(reportType === 'summary' ? 9 : 7);
      doc.text(appliedFilters, 8, 22);
      doc.text(`Registros: ${rows.length}`, doc.internal.pageSize.getWidth() - 8, 22, { align: 'right' });

      const columns = [
        { key: 'fechaOrden', header: 'I-Fecha', width: 15 },
        { key: 'orden', header: 'Orden', width: 16 },
        { key: 'fechaEmision', header: 'F-Fecha', width: 15 },
        { key: 'semana', header: 'Sem.', width: 9 },
        { key: 'turno', header: 'Turno', width: 12 },
        { key: 'solicitante', header: 'Solicitante', width: 18 },
        { key: 'linea', header: 'Línea', width: 14 },
        { key: 'aviso', header: 'Aviso', width: 17 },
        { key: 'maquina', header: 'Máquina', width: 18 },
        { key: 'fechaParada', header: 'I-Parada', width: 15 },
        { key: 'inicioMtto', header: 'I-Mtto', width: 12 },
        { key: 'finMtto', header: 'F-Mtto', width: 12 },
        { key: 'finParada', header: 'F-Parada', width: 15 },
        { key: 'maintenanceTime', header: 'T-Mtto', width: 12 },
        { key: 'stopTime', header: 'T-Parada', width: 12 },
        { key: 'mtto', header: 'Mtto', width: 15 },
        { key: 'falla', header: 'Falla', width: 20 },
        { key: 'mttoEsp', header: 'Mtto / Esp.', width: 20 },
        { key: 'descripcionFalla', header: 'Descripción de la falla por el solicitante', width: 28 },
        { key: 'descripcionAccion', header: 'Descripción de la acción de mantenimiento', width: 28 },
        { key: 'observaciones', header: 'Observaciones', width: 28 },
      ];
      const summaryExcludedColumns = new Set([
        'fechaEmision',
        'semana',
        'aviso',
        'mtto',
        'mttoEsp',
        'descripcionAccion',
        'observaciones',
      ]);
      const reportColumns = columns.filter((column) =>
        reportType === 'full' || !summaryExcludedColumns.has(column.key)
      );
      if (showUser) {
        reportColumns.push({ key: 'usuario', header: 'Usuario', width: 16 });
      }
      const headers = reportColumns.map((column) => column.header);
      const widths = reportColumns.map((column) => column.width);
      const availableWidth = doc.internal.pageSize.getWidth() - 16;
      const widthScale = availableWidth / widths.reduce((total, width) => total + width, 0);

      autoTable(doc, {
        startY: 26,
        margin: { left: 8, right: 8, bottom: 10 },
        head: [headers],
        body: rows.map((row) => {
          const maintenanceTime = tiempoTranscurrido(row.fechaEmision, row.inicioMtto, row.fechaParada, row.finMtto) || row.tMtto;
          const stopTime = tiempoTranscurrido(row.fechaEmision, row.inicioParada, row.fechaParada, row.finParada) || row.tParada;
          const values: Record<string, unknown> = {
            ...row,
            maintenanceTime,
            stopTime,
          };
          return reportColumns.map((column) => String(values[column.key] || ''));
        }),
        styles: {
          font: 'helvetica',
          fontStyle: 'bold',
          fontSize: reportType === 'summary' ? 9 : 6,
          cellPadding: reportType === 'summary' ? 1.8 : 1.3,
          overflow: 'linebreak',
          valign: 'top',
        },
        headStyles: {
          fillColor: [26, 61, 107],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: reportType === 'summary' ? 9 : 6,
        },
        alternateRowStyles: { fillColor: [245, 248, 252] },
        columnStyles: Object.fromEntries(widths.map((cellWidth, index) => [index, { cellWidth: cellWidth * widthScale }])),
        didDrawPage: () => {
          const pageCount = doc.getNumberOfPages();
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(reportType === 'summary' ? 9 : 7);
          doc.text(
            `Página ${doc.getCurrentPageInfo().pageNumber} de ${pageCount}`,
            doc.internal.pageSize.getWidth() - 8,
            doc.internal.pageSize.getHeight() - 4,
            { align: 'right' },
          );
        },
      });
      const reportSuffix = reportType === 'summary' ? '_Resumen' : '';
      doc.save(`Ordenes_de_Trabajo${reportSuffix}_Semana_${weekNumber}_${weekStart}_${weekEnd}.pdf`);
      setWorkOrdersPdfStatus('idle');
    } catch (error) {
      console.error('[PLANTA] Failed to generate work orders PDF', error);
      setWorkOrdersPdfStatus('error');
    }
  };
   const [plantaFormData, setPlantaFormData] = useState({
    fecha: format(new Date(), 'yyyy-MM-dd'),
    semana: getISOWeek(new Date()),
    turno: 'DIURNO',
    operador: '',
    linea: 'Línea 1',
    equipo: '',
    tipoParada: '',
    inicioParada: '',
    finParada: '',
    totalMin: '',
    zona: 'Llenado',
    falla: '',
    orden: '',
    observaciones: '',
    usuario: '',
  });
  const [tipoParadaProgramada, setTipoParadaProgramada] = useState('');
  const [ordenFormData, setOrdenFormData] = useState({
    fechaOrden: format(new Date(), 'yyyy-MM-dd'),
    orden: '',
    fechaEmision: format(new Date(), 'yyyy-MM-dd'),
    semana: getISOWeek(new Date()),
    turno: 'T1',
    solicitante: '',
    linea: 'Línea 1',
    maquina: '',
    aviso: '',
    fechaParada: format(new Date(), 'yyyy-MM-dd'),
    inicioMtto: '',
    finMtto: '',
    inicioParada: '',
    finParada: '',
    tMtto: '',
    tipoParada: 'MECÁNICO',
    mtto: 'CORRECTIVO',
    falla: '',
    mttoEsp: 'MTTO',
    descripcionFalla: '',
    descripcionAccion: '',
    observaciones: '',
    usuario: '',
  });

   useEffect(() => {
     if (paradasSubTab !== 'informes-operacionales') return;
     if (!plantaFormData.inicioParada || !plantaFormData.finParada) {
       setPlantaFormData(prev => ({ ...prev, totalMin: '' }));
       return;
     }
     const toMin = (t: string) => {
       const [h, m] = t.split(':').map(Number);
       return h * 60 + m;
     };
     let inicio = toMin(plantaFormData.inicioParada);
     let fin = toMin(plantaFormData.finParada);
     let diff = fin - inicio;
     if (diff < 0) diff += 1440;
     setPlantaFormData(prev => ({ ...prev, totalMin: String(diff) }));
   }, [plantaFormData.inicioParada, plantaFormData.finParada, paradasSubTab]);

   useEffect(() => {
     if (paradasSubTab !== 'informes-operacionales') return;
     if (plantaFormData.tipoParada !== 'PROGRAMADA' || !tipoParadaProgramada || !plantaFormData.inicioParada) return;
     const [h, m] = plantaFormData.inicioParada.split(':').map(Number);
     let minutos = h * 60 + m;
     if (tipoParadaProgramada === 'CIP 3 Pasos') minutos += 120;
     else if (tipoParadaProgramada === 'Cambio de Sabor') minutos += 30;
     else if (tipoParadaProgramada === 'Mtto') minutos += 570;
     else if (tipoParadaProgramada === 'Inventario') minutos += 180;
     minutos = minutos % 1440;
     const hFin = Math.floor(minutos / 60);
     const mFin = minutos % 60;
     const nuevaFin = `${String(hFin).padStart(2, '0')}:${String(mFin).padStart(2, '0')}`;
     setPlantaFormData(prev => ({ ...prev, finParada: nuevaFin }));
   }, [tipoParadaProgramada, plantaFormData.tipoParada, plantaFormData.inicioParada, paradasSubTab]);

   useEffect(() => {
    if (paradasSubTab !== 'informes-operacionales') return;
    if (!plantaFormData.fecha) return;
    const date = parseFecha(plantaFormData.fecha);
    if (!date) return;
    setPlantaFormData(prev => ({ ...prev, semana: getISOWeek(date) }));
  }, [plantaFormData.fecha, paradasSubTab]);

  const weeksForYear = useMemo(() => {
    const weeks: { isoWeek: number; start: Date; end: Date }[] = [];
    const year = plantaWeekStartDate.getFullYear();
    const jan4 = new Date(year, 0, 4);
    let current = startOfWeek(jan4, { weekStartsOn: 1 });
    let week = 1;
    while (current.getFullYear() <= year) {
      const start = new Date(current);
      const end = addDays(current, 6);
      weeks.push({ isoWeek: week, start, end });
      current = addDays(current, 7);
      week++;
      if (start.getFullYear() > year) break;
    }
    return weeks;
  }, [plantaWeekStartDate]);

  const weeksForYearResumen = useMemo(() => {
    const weeks: { isoWeek: number; start: Date; end: Date }[] = [];
    const year = resumenSemanalWeekStartDate.getFullYear();
    const jan4 = new Date(year, 0, 4);
    let current = startOfWeek(jan4, { weekStartsOn: 1 });
    let week = 1;
    while (current.getFullYear() <= year) {
      const start = new Date(current);
      const end = addDays(current, 6);
      weeks.push({ isoWeek: week, start, end });
      current = addDays(current, 7);
      week++;
      if (start.getFullYear() > year) break;
    }
    return weeks;
  }, [resumenSemanalWeekStartDate]);

  const weeksForYearRSemanal = useMemo(() => {
    const weeks: { isoWeek: number; start: Date; end: Date }[] = [];
    const year = rSemanalWeekStartDate.getFullYear();
    const jan4 = new Date(year, 0, 4);
    let current = startOfWeek(jan4, { weekStartsOn: 1 });
    let week = 1;
    while (current.getFullYear() <= year) {
      const start = new Date(current);
      const end = addDays(current, 6);
      weeks.push({ isoWeek: week, start, end });
      current = addDays(current, 7);
      week++;
      if (start.getFullYear() > year) break;
    }
    return weeks;
  }, [rSemanalWeekStartDate]);

  useEffect(() => {
    if (!rSemanalWeeksContainerRef.current) return;
    const selectedWeek = getISOWeek(rSemanalWeekStartDate);
    const el = document.getElementById(`r-semanal-week-${selectedWeek}`);
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
   }, [rSemanalWeekStartDate]);

  const getPtabAguaCellKey = (dateStr: string, rowKey: string) => `${dateStr}-${rowKey}`;

  const getRSemanalAguaCellKey = (dateStr: string, rowKey: string) => `${dateStr}-${rowKey}`;

  const handleRSemanalAguaChange = (dateStr: string, rowKey: string, value: string) => {
    rSemanalAguaStore.patchData({ [getRSemanalAguaCellKey(dateStr, rowKey)]: value });
  };

  const [rSemanalSelectedMonth, setRSemanalSelectedMonth] = useState(rSemanalWeekStartDate.getMonth() + 1);
  const [rSemanalSelectedYear, setRSemanalSelectedYear] = useState(rSemanalWeekStartDate.getFullYear());

  useEffect(() => {
    setRSemanalSelectedMonth(rSemanalWeekStartDate.getMonth() + 1);
    setRSemanalSelectedYear(rSemanalWeekStartDate.getFullYear());
  }, [rSemanalWeekStartDate]);

  const rSemanalMonthOptions = [
    { value: '1', label: 'Enero' },
    { value: '2', label: 'Febrero' },
    { value: '3', label: 'Marzo' },
    { value: '4', label: 'Abril' },
    { value: '5', label: 'Mayo' },
    { value: '6', label: 'Junio' },
    { value: '7', label: 'Julio' },
    { value: '8', label: 'Agosto' },
    { value: '9', label: 'Septiembre' },
    { value: '10', label: 'Octubre' },
    { value: '11', label: 'Noviembre' },
    { value: '12', label: 'Diciembre' },
  ];

  const rSemanalCurrentYear = new Date().getFullYear();
  const rSemanalYearOptions = Array.from({ length: 11 }, (_, i) => rSemanalCurrentYear - 5 + i);

  const rMensualMonthOptions = [
    { value: '1', label: 'Enero' },
    { value: '2', label: 'Febrero' },
    { value: '3', label: 'Marzo' },
    { value: '4', label: 'Abril' },
    { value: '5', label: 'Mayo' },
    { value: '6', label: 'Junio' },
    { value: '7', label: 'Julio' },
    { value: '8', label: 'Agosto' },
    { value: '9', label: 'Septiembre' },
    { value: '10', label: 'Octubre' },
    { value: '11', label: 'Noviembre' },
    { value: '12', label: 'Diciembre' },
  ];

  const rMensualCurrentYear = new Date().getFullYear();
  const rMensualYearOptions = Array.from({ length: 11 }, (_, i) => rMensualCurrentYear - 5 + i);

  const getWeeksForMonth = (year: number, month: number) => {
    const weeks: { isoWeek: number; start: Date; end: Date; days: Date[] }[] = [];
    const jan4 = new Date(year, 0, 4);
    let current = startOfWeek(jan4, { weekStartsOn: 1 });
    let week = 1;
    const monthStart = new Date(year, month - 1, 1);
    const monthEnd = new Date(year, month, 0);
    while (current.getFullYear() <= year || current <= monthEnd) {
      const start = new Date(current);
      const end = addDays(current, 6);
      const days = eachDayOfInterval({ start, end }).filter((day) => day >= monthStart && day <= monthEnd);
      if (days.length > 0) {
        weeks.push({ isoWeek: week, start, end, days });
      }
      current = addDays(current, 7);
      week++;
      if (start.getFullYear() > year && start > monthEnd) break;
    }
    return weeks;
  };

  const getAguaConsumo = (fechaStr: string): string => {
    const candidates = [
      aguaConsumoPorDia[fechaStr],
      ptabAguaStore.data?.[getPtabAguaCellKey(fechaStr, 'total')],
    ];
    for (const raw of candidates) {
      if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
        return String(raw);
      }
    }
    return '';
  };

  const getAguaConsumoNumber = (fechaStr: string): number => {
    const raw = getAguaConsumo(fechaStr);
    if (!raw) return 0;
    const normalized = String(raw).replace(/\./g, '').replace(',', '.');
    const n = Number(normalized);
    return isFinite(n) ? n : 0;
  };

  const formatAguaDisplay = (value: number | string | undefined | null): string => {
    const n = typeof value === 'string' ? Number(String(value).replace(/\./g, '').replace(',', '.')) : Number(value);
    if (!isFinite(n)) return '';
    return n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const rMensualChartData = useMemo(() => {
    const weeks = getWeeksForMonth(rMensualSelectedYear, rMensualSelectedMonth);
    return weeks.map((week) => {
      const weekFisico = week.days.reduce((acc, day) => {
        const dateStr = format(day, 'yyyy-MM-dd');
        const rawFisico = ptabAguaStore.data?.[`${dateStr}-total`];
        const val = rawFisico !== undefined && rawFisico !== null && String(rawFisico).trim() !== ''
          ? Number(String(rawFisico).replace(/\./g, '').replace(',', '.'))
          : 0;
        return acc + (isFinite(val) ? val : 0);
      }, 0);
      const weekTeorico = week.days.reduce((acc, day) => acc + calcularLitrosAguaParaFecha(format(day, 'yyyy-MM-dd')), 0);
      const rendimiento = weekFisico > 0 && weekTeorico > 0 ? Number((weekFisico / weekTeorico).toFixed(2)) : 0;
      return {
        semana: `SEM ${week.isoWeek}`,
        fisico: weekFisico || 0,
        teorico: weekTeorico || 0,
        rendimiento: rendimiento || 0,
      };
    });
  }, [rMensualSelectedMonth, rMensualSelectedYear, ptabAguaStore.data]);

  const rSemanalChartData = useMemo(() => {
    const days = getWeekDays(rSemanalWeekStartDate).filter((day) => {
      const dayMonth = day.getMonth() + 1;
      const dayYear = day.getFullYear();
      return dayMonth === rSemanalSelectedMonth && dayYear === rSemanalSelectedYear;
    });
    return days.map((day) => {
      const dateStr = format(day, 'yyyy-MM-dd');
      const rawFisico = ptabAguaStore.data?.[`${dateStr}-total`];
      const consumido = rawFisico !== undefined && rawFisico !== null && String(rawFisico).trim() !== ''
        ? Number(String(rawFisico).replace(/\./g, '').replace(',', '.'))
        : 0;
      const vp = calcularLitrosAguaParaFecha(dateStr);
      const rendimiento = consumido > 0 && vp > 0 ? Number((consumido / vp).toFixed(2)) : 0;
      return {
        dia: format(day, 'EEEE', { locale: dateLocale }).toUpperCase().slice(0, 3),
        fisico: isFinite(consumido) ? consumido : 0,
        teorico: vp || 0,
        rendimiento: rendimiento || 0,
      };
    });
   }, [rSemanalWeekStartDate, rSemanalSelectedMonth, rSemanalSelectedYear, ptabAguaStore.data]);

  const parseAguaInput = (raw: string): string => {
    const trimmed = raw.trim();
    if (trimmed === '') return '';
    const normalized = trimmed.replace(/\./g, '').replace(',', '.');
    const n = Number(normalized);
    if (!isFinite(n)) return raw;
    return String(Math.round(n * 100) / 100);
  };

  const handlePtabAguaChange = (dateStr: string, rowKey: string, value: string) => {
    if (getProcesosLevel('ptab.agua') !== 'write') return;
    ptabAguaStore.patchData({ [getPtabAguaCellKey(dateStr, rowKey)]: value });
  };

  const exportPtabAguaToExcel = async () => {
    if (typeof window === 'undefined') return;
    const ExcelJS = (await import('exceljs')).default;
    const days = getWeekDays(ptabWeekStartDate);
    const data = ptabAguaStore.data || {};
    const rows = [
      'CONSUMO DE A. SERVICIO',
      'CONSUMO DE A. SUAVE',
      'CONSUMO DE A. PROCESOS',
      'CONSUMO DE AGUA FILTRADA',
    ];
    const rowKeys = ['servicio', 'suave', 'procesos', 'filtrada'];
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet(`PTAB AGUA SEM ${getISOWeek(ptabWeekStartDate)}`);
    worksheet.columns = [
      { header: 'DESCRIPCIÓN', key: 'descripcion', width: 35 },
      ...days.map((day) => ({
        header: format(day, 'EEEE d/M/yy', { locale: dateLocale }).toUpperCase(),
        key: format(day, 'yyyy-MM-dd'),
        width: 16,
      })),
    ];
    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFecab0f' } };
    headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
    headerRow.border = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } };
    const parsePtabAguaValue = (value: string | undefined) => {
      if (value === undefined || value === null || value.trim() === '') return null;
      const normalized = value.replace(/\./g, '').replace(',', '.');
      const numericValue = Number(normalized);
      if (!Number.isFinite(numericValue)) return null;
      return Number(numericValue.toFixed(2));
    };
    const formatPtabAguaCell = (value: string | undefined) => {
      const numericValue = parsePtabAguaValue(value);
      return numericValue !== null ? { value: numericValue, numFmt: '#,##0.00' } : { value: null, numFmt: '#,##0.00' };
    };
    rows.forEach((rowLabel, idx) => {
      const rowData: Record<string, any> = { descripcion: rowLabel };
      days.forEach((day) => {
        const dateStr = format(startOfDay(day), 'yyyy-MM-dd');
        const cellKey = getPtabAguaCellKey(dateStr, rowKeys[idx]);
        const value = data[cellKey];
        const formatted = formatPtabAguaCell(value);
        rowData[format(day, 'yyyy-MM-dd')] = formatted.value;
      });
      const row = worksheet.addRow(rowData);
      row.border = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } };
      if (idx % 2 === 0) {
        row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFf8fafc' } };
      }
      row.eachCell((cell, colNumber) => {
        if (colNumber > 1) cell.numFmt = '#,##0.00';
      });
    });
    const totalRowData: Record<string, any> = { descripcion: 'TOTAL AGUA SUM. POZOS LTS' };
    days.forEach((day) => {
      const dateStr = format(startOfDay(day), 'yyyy-MM-dd');
      const cellKey = getPtabAguaCellKey(dateStr, 'total');
      const value = data[cellKey];
      const formatted = formatPtabAguaCell(value);
      totalRowData[format(day, 'yyyy-MM-dd')] = formatted.value;
    });
    const totalRow = worksheet.addRow(totalRowData);
    totalRow.font = { bold: true };
    totalRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFe2e8f0' } };
    totalRow.border = { top: { style: 'medium' }, bottom: { style: 'medium' }, left: { style: 'thin' }, right: { style: 'thin' } };
    totalRow.eachCell((cell, colNumber) => {
      if (colNumber > 1) cell.numFmt = '#,##0.00';
    });
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `PTAB_AGUA_Sem_${getISOWeek(ptabWeekStartDate)}_${ptabWeekStartDate.getFullYear()}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePtabInsumosChange = (fecha: Date | undefined, quimico: string, idx: number, value: string) => {
    if (getProcesosLevel('ptab.insumos') !== 'write') return;
    const dateStr = fecha ? format(fecha, 'yyyy-MM-dd') : '';
    const key = `${dateStr}-${quimico}-${idx}`;
    ptabInsumosStore.patchData({ [key]: value });
    if (idx === 2) {
      const nocturnoInicialKey = `${dateStr}-${quimico}-4`;
      ptabInsumosStore.patchData({ [nocturnoInicialKey]: value });
    }
  };

  const globalSalesProjection = useMemo(() => {
    const result: Record<string, Record<string, number>> = {};
    const outerKeys = new Set([...Object.keys(salesProjection), ...Object.keys(salesProjectionAW)]);
    outerKeys.forEach(key => {
      result[key] = { ...(salesProjection[key] || {}), ...(salesProjectionAW[key] || {}) };
      Object.keys(result[key]).forEach(pres => {
        result[key][pres] = (salesProjection[key]?.[pres] || 0) + (salesProjectionAW[key]?.[pres] || 0);
      });
    });
    return result;
  }, [salesProjection, salesProjectionAW]);

  const globalFinishedProductInventory = useMemo(() => {
    const result: Record<string, Record<string, number>> = {};
    const outerKeys = new Set([...Object.keys(finishedProductInventory), ...Object.keys(finishedProductInventoryAW)]);
    outerKeys.forEach(key => {
      result[key] = { ...(finishedProductInventory[key] || {}), ...(finishedProductInventoryAW[key] || {}) };
      Object.keys(result[key]).forEach(pres => {
        result[key][pres] = (finishedProductInventory[key]?.[pres] || 0) + (finishedProductInventoryAW[key]?.[pres] || 0);
      });
    });
    return result;
  }, [finishedProductInventory, finishedProductInventoryAW]);

  const globalProductionPlan = useMemo(() => {
    const result: Record<string, Record<string, number>> = {};
    const outerKeys = new Set([...Object.keys(productionPlan), ...Object.keys(productionPlanAW)]);
    outerKeys.forEach(key => {
      result[key] = { ...(productionPlan[key] || {}), ...(productionPlanAW[key] || {}) };
      Object.keys(result[key]).forEach(pres => {
        result[key][pres] = (productionPlan[key]?.[pres] || 0) + (productionPlanAW[key]?.[pres] || 0);
      });
    });
    return result;
  }, [productionPlan, productionPlanAW]);

  const globalLogisticsInventory = useMemo(() => {
    const result: Record<string, number> = {};
    Object.keys(logisticsInventory).forEach(key => { result[key] = (result[key] || 0) + (logisticsInventory[key] || 0); });
    Object.keys(logisticsInventoryAW).forEach(key => { result[key] = (result[key] || 0) + (logisticsInventoryAW[key] || 0); });
    return result;
  }, [logisticsInventory, logisticsInventoryAW]);

  const globalPlantInventory = useMemo(() => {
    const result: Record<string, number> = {};
    Object.keys(plantInventory).forEach(key => { result[key] = (result[key] || 0) + (plantInventory[key] || 0); });
    Object.keys(plantInventoryAW).forEach(key => { result[key] = (result[key] || 0) + (plantInventoryAW[key] || 0); });
    return result;
  }, [plantInventory, plantInventoryAW]);


  const weekEnd = addDays(weekStartDate, 7);

  useEffect(() => {
    if (plannerLoaded) {
      setEmitDate(format(new Date(), 'd/M/yyyy'));
    }
  }, [plannerLoaded]);

  const   defaultTabForModule: Record<string, string> = {
    planning: 'gantt',
    management: 'admin-report',
    jarabes: 'jarabes-view',
    'raw-materials': 'raw-material-view',
    recipes: 'recipes-editor',
    planta: 'paradas-lineas',
    produccion: 'produccion-view',
    procesos: 'procesos-view',
    calidad: 'calidad-view',
    mtto: 'mtto-view',
    insumos: 'insumos-view',
    logistica: 'logistica-view',
    ventas: 'ventas-view',
    purchasing: 'purchasing-view',
    permissions: 'permissions-view',
  };

   useEffect(() => {
    if (activeTab === 'paradas-lineas') {
      setParadasSubTab('informes-operacionales');
    }
   }, [activeTab]);

   useEffect(() => {
    if (activeModule === 'purchasing' && plannerLoaded) {
      refreshFromServer();
    }
   }, [activeModule, plannerLoaded, refreshFromServer]);

  useEffect(() => {
    if (activeModule === 'planta' && activeTab === 'reporte' && plannerLoaded) {
      void refreshFromServer();
    }
  }, [activeModule, activeTab, plannerLoaded, refreshFromServer]);

  useEffect(() => {
    if (authLoaded && user && permissionsLoaded) {
      if (activeModule === 'permissions' && !isDemon) {
        setActiveModule('planning');
        setActiveTab('gantt');
        return;
      }
      if (activeModule !== 'permissions' && !hasAccess(user.id, activeModule as any)) {
        const firstAllowed = allModules.find(m => hasAccess(user.id, m)) || 'planning';
        setActiveModule(firstAllowed as any);
        setActiveTab(defaultTabForModule[firstAllowed] || 'gantt');
      }
    }
  }, [authLoaded, user, permissionsLoaded, activeModule, isDemon, hasAccess, allModules]);

  useEffect(() => {
    if (!user || !permissionsLoaded || activeModule !== 'planning') return;
    if (getPermissionLevel(user.id, 'planning', activeTab) !== 'none') return;

    const firstAllowedTab = PLANNING_TABS.find(
      (tab) => getPermissionLevel(user.id, 'planning', tab) !== 'none',
    );
    if (firstAllowedTab) setActiveTab(firstAllowedTab);
  }, [activeModule, activeTab, getPermissionLevel, permissionsLoaded, user]);

  const weekNumber = getISOWeek(weekStartDate);

  const filteredTasks = useMemo(() => {
    return tasks.filter(t => 
      t.lineId === selectedLine && 
      t.endTime >= weekStartDate && 
      t.startTime <= weekEnd
    );
  }, [tasks, selectedLine, weekStartDate, weekEnd]);

  const allowedProdTabs = useMemo(() => {
    const tabs: ('dia-a-dia' | 'weekly' | 'weekly-summary' | 'monthly')[] = [];
    if (user) {
      if (getPermissionLevel(user.id, 'management', 'production') !== 'none') tabs.push('dia-a-dia');
      if (getPermissionLevel(user.id, 'management', 'control') !== 'none') tabs.push('weekly');
      if (getPermissionLevel(user.id, 'management', 'weekly-summary') !== 'none') tabs.push('weekly-summary');
      if (getPermissionLevel(user.id, 'management', 'monthly-summary') !== 'none') tabs.push('monthly');
    }
    return tabs;
  }, [user, getPermissionLevel]);

  const mgmtAllowsCumplimiento = useMemo(() => {
    if (!user) return false;
    return getPermissionLevel(user.id, 'management', 'compliance') !== 'none';
  }, [user, getPermissionLevel]);

  const mgmtAllowsProyeccion = useMemo(() => {
    if (!user) return false;
    return getPermissionLevel(user.id, 'management', 'projection-report.proyeccion') !== 'none';
  }, [user, getPermissionLevel]);

  const mgmtCanEditProyeccion = useMemo(() => {
    if (!user) return false;
    return getPermissionLevel(user.id, 'management', 'projection-report.proyeccion') === 'write';
  }, [user, getPermissionLevel]);

  const mgmtAllowsInformeProyeccion = useMemo(() => {
    if (!user) return false;
    return getPermissionLevel(user.id, 'management', 'projection-report.informe-proyeccion') !== 'none';
  }, [user, getPermissionLevel]);

  const mgmtAllowsInformeMensual = useMemo(() => {
    if (!user) return false;
    return getPermissionLevel(user.id, 'management', 'projection-report.mensual') !== 'none';
  }, [user, getPermissionLevel]);

  const mgmtAllowsGlobalPlantaSemanal = useMemo(() => {
    if (!user) return false;
    return getPermissionLevel(user.id, 'management', 'projection-report.global-planta.semanal') !== 'none';
  }, [user, getPermissionLevel]);

  const mgmtAllowsGlobalPlantaMensual = useMemo(() => {
    if (!user) return false;
    return getPermissionLevel(user.id, 'management', 'projection-report.global-planta.mensual') !== 'none';
  }, [user, getPermissionLevel]);

  const mgmtAllowsGlobalPlanta = mgmtAllowsGlobalPlantaSemanal || mgmtAllowsGlobalPlantaMensual;
  const mgmtAllowsInforme = mgmtAllowsProyeccion ||
    mgmtAllowsInformeProyeccion ||
    mgmtAllowsInformeMensual ||
    mgmtAllowsGlobalPlanta;

  useEffect(() => {
    const subTabAllowed = {
      proyeccion: mgmtAllowsProyeccion,
      'informe-proyeccion': mgmtAllowsInformeProyeccion,
      mensual: mgmtAllowsInformeMensual,
      'global-planta': mgmtAllowsGlobalPlanta,
    }[informeSubTab];
    if (subTabAllowed) return;
    const nextSubTab = ([
      ['proyeccion', mgmtAllowsProyeccion],
      ['informe-proyeccion', mgmtAllowsInformeProyeccion],
      ['mensual', mgmtAllowsInformeMensual],
      ['global-planta', mgmtAllowsGlobalPlanta],
    ] as const).find(([, allowed]) => allowed)?.[0];
    if (nextSubTab) setInformeSubTab(nextSubTab);
  }, [
    informeSubTab,
    mgmtAllowsGlobalPlanta,
    mgmtAllowsInformeMensual,
    mgmtAllowsInformeProyeccion,
    mgmtAllowsProyeccion,
  ]);

  useEffect(() => {
    if (globalPlantaSubTab === 'semanal' ? mgmtAllowsGlobalPlantaSemanal : mgmtAllowsGlobalPlantaMensual) return;
    if (mgmtAllowsGlobalPlantaSemanal) setGlobalPlantaSubTab('semanal');
    else if (mgmtAllowsGlobalPlantaMensual) setGlobalPlantaSubTab('mensual');
  }, [globalPlantaSubTab, mgmtAllowsGlobalPlantaMensual, mgmtAllowsGlobalPlantaSemanal]);

  const seguimientoReadOnly = useMemo(() => {
    if (!user) return false;
    return getPermissionLevel(user.id, 'seguimiento', seguimientoVista) !== 'write';
  }, [user, getPermissionLevel, seguimientoVista]);

  const seguimientoAllowedViews = useMemo(() => {
    if (!user) return [] as ('enfardadora' | 'etiquetadora')[];
    return (['enfardadora', 'etiquetadora'] as const).filter((view) => getPermissionLevel(user.id, 'seguimiento', view) !== 'none');
  }, [user, getPermissionLevel]);

  const planningReadOnly = useMemo(() => {
    if (!user) return false;
    return hasReadOnlyModule(user.id, 'planning');
  }, [user, hasReadOnlyModule]);

  const handlePrintPlan = () => {
    setPrintMode('plan');
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: landscape; margin: 0; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };
  const handlePrintMonthly = (month: string, year: string) => {
    setSelectedMonth(month);
    setSelectedYear(year);
    setPrintMode('monthly');
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: landscape; margin: 0; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintWeeklySummary = (weekStart: string) => {
    setPrintWeekStart(weekStart);
    setPrintMode('weekly-summary');
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: landscape; margin: 0; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintCompliance = () => {
    setPrintMode('compliance');
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: landscape; margin: 0; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintMonthlyCompliance = (month: string, year: string) => {
    setSelectedMonth(month);
    setSelectedYear(year);
    setPrintMode('monthly-compliance');
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: landscape; margin: 0; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintMonthlyWithSignature = (month: string, year: string) => {
    setSelectedMonth(month);
    setSelectedYear(year);
    setPrintMode('monthly-with-signature');
    const style = document.createElement('style');
    style.id = 'print-orientation-style-signature';
    style.innerHTML = '@page { size: landscape; margin: 0; } .monthly-signature-print { position: fixed; bottom: 50px; right: 20px; width: 120px; background: white; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style-signature')?.remove();
      setPrintMode('');
    }, 150);
  };

  const handlePrintRequirements = () => {
    setPrintMode('requirements');
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: portrait; margin: 5mm; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintCalculation = (calcStartDate: Date, calcEndDate: Date, availability: Record<string, number>) => {
    setCalcPrintStartDate(calcStartDate);
    setCalcPrintEndDate(calcEndDate);
    setCalcPrintAvailability(availability);
    setPrintMode('calculation');
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: portrait; margin: 5mm; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const purchasingPrintPageStyle = `
    @page {
      size: portrait;
      margin: 0 !important;
      @top-left { content: ""; }
      @top-center { content: ""; }
      @top-right { content: ""; }
      @bottom-left { content: ""; }
      @bottom-center { content: ""; }
      @bottom-right { content: ""; }
    }
    @media print {
      .print-only.purchasing-print .purchasing-summary-report {
        box-sizing: border-box !important;
        padding: 8mm !important;
        -webkit-box-decoration-break: clone !important;
        box-decoration-break: clone !important;
      }
      .print-only.purchasing-print::before,
      .print-only.purchasing-print::after {
        content: "";
        position: fixed;
        z-index: 99999;
        left: 0;
        width: 100vw;
        height: 8mm;
        background: #fff;
        pointer-events: none;
      }
      .print-only.purchasing-print::before {
        top: 0;
      }
      .print-only.purchasing-print::after {
        bottom: 0;
      }
    }
  `;

  const handlePrintPurchasingRequirements = (
    section: 'mds' | 'aw',
    data?: PurchasingSummaryPrintData,
  ) => {
    setPurchasingSummaryPrintData(data ?? null);
    setPrintMode(section === 'mds' ? 'purchasing-requirements' : 'purchasing-requirements-aw');
    document.getElementById('print-orientation-style')?.remove();
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = purchasingPrintPageStyle;
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintSalesProjection = (
    section: 'mds' | 'aw',
    data?: PurchasingSummaryPrintData,
  ) => {
    setPurchasingSummaryPrintData(data ?? null);
    setPrintMode(section === 'mds' ? 'purchasing-sales-projection' : 'purchasing-sales-projection-aw');
    document.getElementById('print-orientation-style')?.remove();
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = purchasingPrintPageStyle;
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintInventory = (
    section: 'mds' | 'aw',
    type: 'product-finished' | 'logistics' | 'plant' | 'available',
    data?: PurchasingSummaryPrintData,
  ) => {
    const modeMap: Record<string, string> = {
      'product-finished': 'inventory-finished',
      'logistics': 'inventory-logistics',
      'plant': 'inventory-plant',
      'available': 'inventory-available'
    };
    const suffix = section === 'aw' ? '-aw' : '';
    setPurchasingSummaryPrintData(data ?? null);
    setPrintMode(`${modeMap[type]}${suffix}`);
    document.getElementById('print-orientation-style')?.remove();
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = purchasingPrintPageStyle;
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintResumen = (
    section: 'mds' | 'aw' | 'global' | 'semestral',
    type: 'plan-produccion' | 'requisicion',
    data?: PurchasingSummaryPrintData,
  ) => {
    const modeMap: Record<string, string> = {
      'plan-produccion': 'resumen-plan',
      'requisicion': 'resumen-requisicion'
    };
    const suffix = section === 'aw' ? '-aw' : section === 'global' ? '-global' : section === 'semestral' ? '-semestral' : '';
    setPurchasingSummaryPrintData(data ?? null);
    setPrintMode(`${modeMap[type]}${suffix}`);
    document.getElementById('print-orientation-style')?.remove();
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = purchasingPrintPageStyle;
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintSummary = () => {
    setPrintMode('summary');
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: portrait; margin: 0; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintDaily = () => {
    setPrintMode('daily');
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: landscape; margin: 5mm; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintPreparation = () => {
    setPrintMode('preparation');
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: landscape; margin: 5mm; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintRawMaterial = () => {
    setPrintMode('raw-material');
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: landscape; margin: 0.5cm; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintDailyRawMaterial = (date: Date) => {
    setPrintWorkingDate(date);
    setPrintMode('daily-raw-material');
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: landscape; margin: 0.5cm; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
    }, 150);
  };

  const handlePrintJarabes = (html: string, filename?: string) => {
    if (filename) document.title = filename;
    setJarabesPrintMode('estandar');
    setJarabesPrintHtml(html);
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: portrait; margin: 5mm; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
      document.title = ORIGINAL_DOCUMENT_TITLE;
      setJarabesPrintMode('');
      setJarabesPrintHtml('');
    }, 150);
  };

  const handlePrintJarabesPromedio = (html: string, filename?: string) => {
    if (filename) document.title = filename;
    setJarabesPrintMode('promedio');
    setJarabesPrintHtml(html);
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: portrait; margin: 5mm; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
      document.title = ORIGINAL_DOCUMENT_TITLE;
      setJarabesPrintMode('');
      setJarabesPrintHtml('');
    }, 150);
  };

  const handlePrintJarabesSemanalEst = (html: string, filename?: string) => {
    if (filename) document.title = filename;
    setJarabesPrintMode('semanal-estandar');
    setJarabesPrintHtml(html);
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: portrait; margin: 5mm; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
      document.title = ORIGINAL_DOCUMENT_TITLE;
      setJarabesPrintMode('');
      setJarabesPrintHtml('');
    }, 150);
  };

  const handleFisicoSemanal = (weekStart: Date, monthRef: Date, fisico: number) => {
    setJarabesWeeklyFisico((prev) => ({ ...prev, [weekMonthKey(weekStart, monthRef)]: fisico }));
  };

  const getJarabesWeeklyFisico = (weekStart: Date, monthRef: Date) => jarabesWeeklyFisico[weekMonthKey(weekStart, monthRef)] ?? 0;

  const handlePrintJarabesSemanalProm = (html: string, filename?: string) => {
    if (filename) document.title = filename;
    setJarabesPrintMode('semanal-promedio');
    setJarabesPrintHtml(html);
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: portrait; margin: 5mm; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
      document.title = ORIGINAL_DOCUMENT_TITLE;
      setJarabesPrintMode('');
      setJarabesPrintHtml('');
    }, 150);
  };

  const handlePrintJarabesMensualEst = (html: string, filename?: string) => {
    if (filename) document.title = filename;
    setJarabesPrintMode('mensual-estandar');
    setJarabesPrintHtml(html);
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: portrait; margin: 5mm; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
      document.title = ORIGINAL_DOCUMENT_TITLE;
      setJarabesPrintMode('');
      setJarabesPrintHtml('');
    }, 150);
  };

  const handlePrintJarabesMensualProm = (html: string, filename?: string) => {
    if (filename) document.title = filename;
    setJarabesPrintMode('mensual-promedio');
    setJarabesPrintHtml(html);
    const style = document.createElement('style');
    style.id = 'print-orientation-style';
    style.innerHTML = '@page { size: portrait; margin: 5mm; }';
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      document.getElementById('print-orientation-style')?.remove();
      document.title = ORIGINAL_DOCUMENT_TITLE;
      setJarabesPrintMode('');
      setJarabesPrintHtml('');
    }, 150);
  };

  const handleTaskClick = (task: ScheduledTask) => {
    setEditingTask(task);
    setIsDialogOpen(true);
  };

  const handleSaveTask = (taskData: Omit<ScheduledTask, 'id' | 'color'>, asNew: boolean = false) => {
    if (!user || getPermissionLevel(user.id, 'planning', 'gantt') !== 'write') return;
    if (editingTask && !asNew) {
      updateTask(editingTask.id, taskData);
      toast({ title: "Tarea Actualizada" });
    } else {
      addTask(taskData);
      toast({ title: asNew ? "Tarea Copiada" : "Tarea Creada" });
    }
    setEditingTask(null);
  };

  const handleDeleteTask = (id: string) => {
    if (!user || getPermissionLevel(user.id, 'planning', 'gantt') !== 'write') return;
    if (confirm('¿Eliminar esta tarea?')) {
      removeTask(id);
      setIsDialogOpen(false);
      setEditingTask(null);
    }
  };

  const handleClearContext = () => {
    if (!user || getPermissionLevel(user.id, 'planning', 'gantt') !== 'write') return;
    if (confirm(`¿Borrar planificación de la Línea ${selectedLine} para esta semana?`)) {
      clearAll(selectedLine, weekStartDate, weekEnd);
    }
  };

  const handleSaveRealProduction = (lineId: string, flavor: string, dateKey: string, qty: number) => {
    updateRealProduction(lineId, flavor, dateKey, qty);
    toast({
      title: "Producción Guardada",
      description: `${qty.toLocaleString()} cajas registradas en Línea ${lineId}.`,
    });
  };

  if (!authLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-4 rounded-2xl bg-white px-8 py-7 shadow-sm">
          <Image src="/icox-v1.png" alt={translate("Data Pro")} width={48} height={48} className="h-12 w-12 object-contain" />
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600" />
          <p className="text-sm font-semibold text-slate-600"><LocalizedText text={"Preparando tu vista…"} /></p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginForm onLogin={login} />;
  }

  const navTabClass = (isActive: boolean) => cn(
    "pointer-events-auto inline-flex items-center justify-center gap-2 h-9 px-3 sm:px-6 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95",
    isActive ? "bg-white text-slate-900 shadow-sm" : "bg-slate-200/50 text-slate-500 hover:bg-slate-200 hover:text-slate-700"
  );

  const sidebarButtonClass = (isActive: boolean, activeColor: string, shadowColor: string) => cn(
    "w-full justify-start h-12 gap-3 px-4 rounded-xl font-bold transition-all active:scale-95 transform-none",
    isActive 
      ? `text-white shadow-md ${activeColor} ${shadowColor}` 
      : "text-slate-500 hover:bg-slate-100/80 hover:text-slate-900"
  );

  const iconContainerClass = (isActive: boolean) => cn(
    "p-1.5 rounded-lg flex items-center justify-center",
    isActive ? "bg-white/20" : "bg-slate-100"
  );

  const activeModuleReadOnly = activeModule !== 'permissions'
    && activeModule !== 'mtto'
    && getModuleLevel(user.id, activeModule as any) === 'read';

  return (
    <SidebarProvider className="app-print-root">
      <div className="app-print-shell fixed inset-0 flex h-screen w-full overflow-hidden bg-[#f8fafc]">
        <Sidebar className="border-r border-slate-200 bg-white no-print">
          <div className="p-6">
            <div className="flex items-center gap-3">
              <Image src="/icox-v1.png" alt={translate("Data Pro")} width={36} height={36} className="h-9 w-9 object-contain" />
              <div className="flex flex-col">
                <h1 className="text-xl font-headline font-bold text-slate-900 tracking-tight leading-none uppercase">
                  <LocalizedText text={"Data Pro"} />
                </h1>
                <span className="text-[10px] font-black text-slate-300 uppercase tracking-[0.2em] mt-1.5 leading-none"><LocalizedText text={"Pro Edition"} /></span>
              </div>
            </div>
          </div>
          <SidebarContent className="px-4 py-2 flex flex-col h-full">
            <div className="space-y-6 flex-1 overflow-y-auto">
              
               <section className="space-y-2">
                 <p className="px-2 text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{translate('Módulos')}</p>
                 <div className="flex flex-col gap-2">
                    {(hasAccess(user.id, 'planning') || user?.id === 'cal.mds') && (
                     <Button 
                       variant="ghost"
                       onClick={() => { setActiveModule('planning'); setActiveTab('gantt'); }}
                       className={sidebarButtonClass(activeModule === 'planning', "bg-primary", "shadow-primary/20")}
                     >
                       <div className={iconContainerClass(activeModule === 'planning')}>
                         <GanttChartSquare className="h-4 w-4" />
                       </div>
                       <span className="uppercase text-[10px] font-black tracking-tight">{translate('Planificación')}</span>
                     </Button>
                   )}

                    {hasAccess(user.id, 'management') && (
                      <Button
                        variant="ghost"
                        onClick={() => { setActiveModule('management'); setActiveTab('admin-report'); }}
                        className={sidebarButtonClass(activeModule === 'management', "bg-[#A67B5B] hover:bg-[#966B4B]", "shadow-[#A67B5B]/30")}
                      >
                        <div className={iconContainerClass(activeModule === 'management')}>
                          <BarChart3 className="h-4 w-4" />
                        </div>
                        <span className="uppercase text-[10px] font-black tracking-tight">{translate('Gestión')}</span>
                      </Button>
                    )}

                    {hasAccess(user.id, 'insumos') && (
                      <Button
                        variant="ghost"
                        onClick={() => { setActiveModule('insumos'); setActiveTab('insumos-view'); }}
                        className={sidebarButtonClass(activeModule === 'insumos', "bg-cyan-600 hover:bg-cyan-700", "shadow-cyan-400/30")}
                      >
                        <div className={iconContainerClass(activeModule === 'insumos')}>
                          <BarChart3 className="h-4 w-4" />
                        </div>
                        <span className="uppercase text-[10px] font-black tracking-tight">{translate('Reportes')}</span>
                      </Button>
                    )}

                    {hasAccess(user.id, 'jarabes') && (
                      <Button 
                        variant="ghost" 
                        onClick={() => { setActiveModule('jarabes'); setActiveTab('jarabes-view'); }}
                        className={sidebarButtonClass(activeModule === 'jarabes', "bg-blue-500 hover:bg-blue-600", "shadow-blue-400/30")}
                      >
                        <div className={iconContainerClass(activeModule === 'jarabes')}>
                          <Droplets className="h-4 w-4" />
                        </div>
                        <span className="uppercase text-[10px] font-black tracking-tight">{translate('Jarabes')}</span>
                      </Button>
                    )}

                    {hasAccess(user.id, 'raw-materials') && (
                     <Button 
                       variant="ghost" 
                       onClick={() => { setActiveModule('raw-materials'); setActiveTab('raw-material-view'); }}
                       className={sidebarButtonClass(activeModule === 'raw-materials', "bg-amber-600 hover:bg-amber-700", "shadow-amber-200/30")}
                     >
                       <div className={iconContainerClass(activeModule === 'raw-materials')}>
                         <Box className="h-4 w-4" />
                       </div>
                       <span className="uppercase text-[10px] font-black tracking-tight">{translate('Materia Prima')}</span>
                     </Button>
                   )}

                   {hasAccess(user.id, 'recipes') && (
                     <Button 
                       variant="ghost" 
                       onClick={() => { setActiveModule('recipes'); setActiveTab('recipes-editor'); }}
                       className={sidebarButtonClass(activeModule === 'recipes', "bg-emerald-600 hover:bg-emerald-700", "shadow-emerald-200/30")}
                     >
                       <div className={iconContainerClass(activeModule === 'recipes')}>
                         <FlaskConical className="h-4 w-4" />
                       </div>
                       <span className="uppercase text-[10px] font-black tracking-tight">{translate('Recetas')}</span>
                     </Button>
                   )}

                      {hasAccess(user.id, 'planta') && (
                      <Button 
                        variant="ghost" 
                         onClick={() => { setActiveModule('planta'); setActiveTab('paradas-lineas'); setParadasSubTab('informes-operacionales'); }}
                        className={sidebarButtonClass(activeModule === 'planta', "bg-slate-800 hover:bg-slate-900", "shadow-slate-200/30")}
                      >
                        <div className={iconContainerClass(activeModule === 'planta')}>
                          <Factory className="h-4 w-4" />
                        </div>
                        <span className="uppercase text-[10px] font-black tracking-tight">{translate('Planta')}</span>
                      </Button>
                      )}

                      {hasAccess(user.id, 'produccion') && (
                      <Button 
                        variant="ghost" 
                        onClick={() => { setActiveModule('produccion'); setActiveTab('produccion-view'); }}
                        className={sidebarButtonClass(activeModule === 'produccion', "bg-orange-700 hover:bg-orange-800", "shadow-orange-200/30")}
                      >
                        <div className={iconContainerClass(activeModule === 'produccion')}>
                          <Gauge className="h-4 w-4" />
                        </div>
                        <span className="uppercase text-[10px] font-black tracking-tight">{translate('Producción')}</span>
                      </Button>
                      )}

                       {hasAccess(user.id, 'procesos') && (
                      <Button 
                        variant="ghost" 
                        onClick={() => { setActiveModule('procesos'); setActiveTab('procesos-view'); setProcesosSubTab('ptab'); }}
                        className={sidebarButtonClass(activeModule === 'procesos', "bg-teal-600 hover:bg-teal-700", "shadow-teal-400/30")}
                      >
                        <div className={iconContainerClass(activeModule === 'procesos')}>
                          <Settings className="h-4 w-4" />
                        </div>
                        <span className="uppercase text-[10px] font-black tracking-tight">{translate('Procesos')}</span>
                      </Button>
                      )}

                      {hasAccess(user.id, 'calidad') && (
                      <Button 
                        variant="ghost" 
                        onClick={() => { setActiveModule('calidad'); setActiveTab('calidad-view'); }}
                        className={sidebarButtonClass(activeModule === 'calidad', "bg-rose-600 hover:bg-rose-700", "shadow-rose-400/30")}
                      >
                        <div className={iconContainerClass(activeModule === 'calidad')}>
                          <CheckSquare className="h-4 w-4" />
                        </div>
                        <span className="uppercase text-[10px] font-black tracking-tight">{translate('Calidad')}</span>
                      </Button>
                      )}

                      {hasAccess(user.id, 'mtto') && (
                      <Button
                        variant="ghost"
                        onClick={() => { setActiveModule('mtto'); setActiveTab('mtto-view'); }}
                        className={sidebarButtonClass(activeModule === 'mtto', "bg-slate-600 hover:bg-slate-700", "shadow-slate-400/30")}
                      >
                        <div className={iconContainerClass(activeModule === 'mtto')}>
                          <Wrench className="h-4 w-4" />
                        </div>
                        <span className="uppercase text-[10px] font-black tracking-tight"><LocalizedText text={"MTTO"} /></span>
                      </Button>
                      )}

                     {hasAccess(user.id, 'logistica') && (
                    <Button 
                      variant="ghost" 
                      onClick={() => { setActiveModule('logistica'); setActiveTab('logistica-view'); }}
                      className={sidebarButtonClass(activeModule === 'logistica', "bg-orange-600 hover:bg-orange-700", "shadow-orange-200/30")}
                    >
                      <div className={iconContainerClass(activeModule === 'logistica')}>
                        <Truck className="h-4 w-4" />
                      </div>
                      <span className="uppercase text-[10px] font-black tracking-tight">{translate('Logística')}</span>
                    </Button>
                    )}

                   {hasAccess(user.id, 'ventas') && (
                   <Button 
                     variant="ghost" 
                     onClick={() => { setActiveModule('ventas'); setActiveTab('ventas-view'); }}
                     className={sidebarButtonClass(activeModule === 'ventas', "bg-indigo-600 hover:bg-indigo-700", "shadow-indigo-200/30")}
                   >
                     <div className={iconContainerClass(activeModule === 'ventas')}>
                       <TrendingUp className="h-4 w-4" />
                     </div>
                     <span className="uppercase text-[10px] font-black tracking-tight">{translate('Ventas')}</span>
                   </Button>
                   )}

                   {hasAccess(user.id, 'purchasing') && (
                   <Button 
                     variant="ghost" 
                     onClick={() => { setActiveModule('purchasing'); setActiveTab('purchasing-view'); }}
                     className={sidebarButtonClass(activeModule === 'purchasing', "bg-blue-600 hover:bg-blue-700", "shadow-blue-200/30")}
                   >
                     <div className={iconContainerClass(activeModule === 'purchasing')}>
                       <ShoppingCart className="h-4 w-4" />
                     </div>
                     <span className="uppercase text-[10px] font-black tracking-tight">{translate('Compras')}</span>
                   </Button>
                   )}

                   {hasAccess(user.id, 'ordenes-sap') && (
                     <Button 
                       variant="ghost" 
                       onClick={() => { setActiveModule('ordenes-sap'); setActiveTab('ordenes-sap'); }}
                       className={sidebarButtonClass(activeModule === 'ordenes-sap', "bg-sky-600 hover:bg-sky-700", "shadow-sky-200/30")}
                     >
                       <div className={iconContainerClass(activeModule === 'ordenes-sap')}>
                         <ClipboardList className="h-4 w-4" />
                       </div>
                       <span className="uppercase text-[10px] font-black tracking-tight">{translate('Órdenes SAP')}</span>
                     </Button>
                   )}

                    {hasAccess(user.id, 'seguimiento') && (
                    <Button 
                      variant="ghost" 
                      onClick={() => { setActiveModule('seguimiento'); setActiveTab('seguimiento'); }}
                      className={sidebarButtonClass(activeModule === 'seguimiento', "bg-purple-600 hover:bg-purple-700", "shadow-purple-200/30")}
                    >
                      <div className={iconContainerClass(activeModule === 'seguimiento')}>
                        <Activity className="h-4 w-4" />
                      </div>
                      <span className="uppercase text-[10px] font-black tracking-tight">{translate('Seguimiento')}</span>
                    </Button>
                    )}

                    {isDemon && (
                    <Button 
                      variant="ghost" 
                      onClick={() => { setActiveModule('permissions'); setActiveTab('permissions-view'); }}
                      className={sidebarButtonClass(activeModule === 'permissions', "bg-violet-600 hover:bg-violet-700", "shadow-violet-200/30")}
                    >
                      <div className={iconContainerClass(activeModule === 'permissions')}>
                        <Shield className="h-4 w-4" />
                      </div>
                      <span className="uppercase text-[10px] font-black tracking-tight">{translate('Permisos')}</span>
                     </Button>
                                          )}
                                       </div>

                </section>

                </div>

                <div className="mt-auto pt-6 border-t border-slate-100 space-y-4 pb-6">
              <div className="flex items-center gap-3 px-2">
                  <ProfileImageViewer
                    imageUrl={user.avatarUrl}
                    name={user.name}
                    avatarClassName="h-10 w-10 rounded-xl bg-slate-100"
                    fallbackClassName="rounded-xl bg-slate-100 text-primary"
                    fallbackIconClassName="h-5 w-5 text-primary"
                  />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-black text-slate-900 truncate leading-none mb-1">{user.name}</p>
                  <div className="flex items-center gap-1">
                    <ShieldCheck className={`h-3 w-3 ${isAdmin ? 'text-primary' : 'text-slate-400'}`} />
                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                        {user.displayRole ||
                         (user.id === 'jaime.r' ? 'GERENTE DE PLANTA' : 
                         user.id === 'prodt.mds' || user.id === 'prodt1.mds' || user.id === 'prodt2.mds' ? 'ANALISTA DE PRODUCCIÓN' : 
                         user.id === 'logg.mds' ? 'GERENTE DE LOGÍSTICA' : 
                         user.id === 'prodts.mds' ? 'SUPERVISOR DE PRODUCCIÓN' : 
                         user.id === 'prodtj.mds' ? 'PRODUCCIÓN' : 
                         user.id === 'prodtg.mds' ? 'GERENTE DE PRODUCCIÓN' : 
                         user.id === 'mtto.mds' ? 'SUP. MANTENIMIENTO' : 
                         user.id === 'cal.mds' ? 'ANALISTA DE CALIDAD' : 
                         user.id === 'maria.mds' || user.id === 'alex.mds' ? 'ANALISTA DE GERENCIA TÉCNICA' : 
                         user.role === 'PURCHASING' ? 'COMPRAS' : 
                         user.role === 'INVENTORY' ? 'INVENTARIO' : 
                         user.id === 'demon2' ? 'Carga Sap' : 
                         user.id === 'enf.mds' ? 'ESPECIALISTA ENFARDADORA' : 
                           user.id === 'proc.mds' ? 'SALA DE JARABE' : 
                           user.id === 'procj.mds' ? 'Jefe de Procesos' : 
                           user.id === 'proc1.mds' ? 'PTAB' : 
                           user.id === 'proc2.mds' ? 'miteco' : 
                          user.id === 'procs1.mds' ? 'Supervisor de procesos' : 
                          user.id === 'procs2.mds' ? 'Supervisor de procesos' : 
                         user.id === 'finan.mds' ? 'Finanzas' : 
                         user.id === 'MDS' ? 'VISITANTE' : user.role)}
                    </span>
                  </div>
                </div>
              </div>
              <div className="space-y-1 px-2">
                <label htmlFor="app-language" className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                  {translate('Idioma')}
                </label>
                <Select
                  value={language}
                  onValueChange={(value) => {
                    if (value === 'es' || value === 'en' || value === 'zh') setLanguage(value);
                  }}
                >
                  <SelectTrigger id="app-language" className="h-10 rounded-xl border-slate-200 bg-white text-xs font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="es">{translate('Español')}</SelectItem>
                    <SelectItem value="en">{translate('Inglés')}</SelectItem>
                    <SelectItem value="zh">{translate('Chino')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button 
                variant="ghost" 
                onClick={logout} 
                className="w-full gap-2 text-slate-500 font-bold uppercase text-[10px] tracking-widest hover:bg-slate-100 hover:text-slate-900 transition-none rounded-xl h-12 active:scale-100 active:transform-none"
              >
                <LogOut className="h-4 w-4" /> {translate('Cerrar Sesión')}
              </Button>
            </div>
          </SidebarContent>
        </Sidebar>

        <main className="flex-1 flex flex-col h-screen overflow-hidden no-print">
          <header className="h-16 border-b bg-white/50 backdrop-blur-md px-4 lg:px-6 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <SidebarTrigger className="md:hidden" />
              <div className={cn(
                "px-3 py-1 rounded-lg font-black text-[10px] uppercase tracking-[0.2em] whitespace-nowrap",
                activeModule === 'management' ? "bg-[#A67B5B]/10 text-[#A67B5B]" :
                activeModule === 'recipes' ? "bg-emerald-100 text-emerald-700" :
                 activeModule === 'raw-materials' ? "bg-amber-100 text-amber-700" :
                 activeModule === 'jarabes' ? "bg-blue-100 text-blue-700" :
                   activeModule === 'planta' ? "bg-slate-100 text-slate-700" :
                   activeModule === 'produccion' ? "bg-orange-100 text-orange-700" :
                    activeModule === 'procesos' ? "bg-teal-100 text-teal-700" :
                   activeModule === 'calidad' ? "bg-rose-100 text-rose-700" :
                   activeModule === 'mtto' ? "bg-slate-100 text-slate-700" :
                   activeModule === 'insumos' ? "bg-cyan-100 text-cyan-700" :
                    activeModule === 'logistica' ? "bg-orange-100 text-orange-700" :
                  activeModule === 'ventas' ? "bg-indigo-100 text-indigo-700" :
                  activeModule === 'purchasing' ? "bg-blue-100 text-blue-700" :
                   activeModule === 'permissions' ? "bg-violet-100 text-violet-700" :
                   activeModule === 'seguimiento' ? "px-8 py-2 bg-purple-100 text-purple-700" :
                   activeModule === 'ordenes-sap' ? "px-8 py-2 bg-sky-100 text-sky-700" : "bg-emerald-50 text-emerald-600"
              )}>
                {activeModule === 'management' ? translate("MÓDULO DE GESTIÓN") :
                 activeModule === 'recipes' ? translate("MÓDULO DE RECETAS") :
                 activeModule === 'raw-materials' ? translate("MÓDULO DE MATERIA PRIMA") :
                 activeModule === 'jarabes' ? translate("MÓDULO DE JARABES") :
                 activeModule === 'planta' ? translate("MÓDULO DE PLANTA") :
                 activeModule === 'produccion' ? translate("MÓDULO DE PRODUCCIÓN") :
                    activeModule === 'procesos' ? translate("MÓDULO DE PROCESOS") :
                   activeModule === 'calidad' ? translate("MÓDULO DE CALIDAD") :
                   activeModule === 'mtto' ? translate("MÓDULO DE MTTO") :
                   activeModule === 'insumos' ? translate("MÓDULO DE REPORTES") :
                    activeModule === 'logistica' ? translate("MÓDULO DE LOGÍSTICA") :
                  activeModule === 'ventas' ? translate("MÓDULO DE VENTAS") :
                  activeModule === 'purchasing' ? translate("MÓDULO DE COMPRAS") :
                   activeModule === 'ordenes-sap' ? translate("MÓDULO DE ORDENES SAP") :
                   activeModule === 'seguimiento' ? `${translate('MÓDULO DE SEGUIMIENTO')} - ${translate(seguimientoVista === 'etiquetadora' ? 'ETIQUETADORA' : 'ENFARDADORA')}` :
                   activeModule === 'permissions' ? translate("MÓDULO DE PERMISOS") : translate("MÓDULO DE PLANIFICACIÓN")}
              </div>
            </div>
             <div className="flex min-w-0 items-center gap-2 justify-end overflow-x-auto">
                  {activeModule === 'planning' && (
                    <div className="flex shrink-0 items-center gap-2">
                      <Popover open={planningDatePickerOpen} onOpenChange={setPlanningDatePickerOpen}>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            className="pointer-events-auto inline-flex h-9 shrink-0 items-center gap-2 rounded-full border-0 bg-white pl-3 pr-4 text-[11px] font-bold text-slate-700 shadow-sm"
                            aria-label={translate("Abrir selector de fecha de planificación")}
                          >
                            <CalendarIcon className="h-3.5 w-3.5 text-primary" />
                            {format(weekStartDate, "dd 'de' MMM, yyyy", { locale: dateLocale })}
                          </button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg" align="start">
                          <Calendar
                            mode="single"
                            selected={weekStartDate}
                            onSelect={(date) => {
                              if (!date) return;
                              setWeekStartDate(date);
                              setPlanningDatePickerOpen(false);
                            }}
                            locale={dateLocale}
                            className="p-1"
                            classNames={{
                              month: "space-y-3",
                              caption: "flex items-center justify-between px-1 pt-1 relative",
                              caption_label: "text-xs font-semibold text-slate-800 capitalize",
                              nav: "flex items-center gap-1",
                              nav_button: "h-7 w-7 rounded-md border-0 bg-transparent p-0 text-slate-500 opacity-100 hover:bg-slate-100 hover:text-slate-900",
                              nav_button_previous: "static",
                              nav_button_next: "static",
                              head_row: "flex",
                              head_cell: "w-8 rounded-none text-center text-[10px] font-medium text-slate-600",
                              row: "mt-1 flex w-full",
                              cell: "relative h-8 w-8 p-0 text-center text-xs focus-within:z-20",
                              day: "h-8 w-8 rounded-md p-0 text-xs font-normal text-slate-700 hover:bg-slate-100",
                              day_selected: "bg-blue-600 text-white font-semibold hover:bg-blue-700 hover:text-white focus:bg-blue-700 focus:text-white",
                              day_today: "bg-slate-100 font-semibold text-slate-900",
                              day_outside: "text-slate-400 opacity-70",
                            }}
                          />
                          <div className="flex justify-end border-t border-slate-100 px-1 pt-2">
                            <button
                              type="button"
                              className="text-xs font-medium text-blue-600 hover:text-blue-800"
                              onClick={() => {
                                setWeekStartDate(new Date());
                                setPlanningDatePickerOpen(false);
                              }}
                            >
                              Hoy
                            </button>
                          </div>
                        </PopoverContent>
                      </Popover>
                      <Select value={selectedLine} onValueChange={setSelectedLine}>
                        <SelectTrigger className="h-9 w-[100px] shrink-0 rounded-full border-0 bg-white pl-3 pr-3 text-[11px] font-bold shadow-sm">
                          <SelectValue placeholder={translate("Línea")} />
                        </SelectTrigger>
                        <SelectContent>
                          {LINES.map((l, i) => (
                            <SelectItem key={l} value={(i + 1).toString()} className="text-[11px] font-bold">
                              <LocalizedText text={"Línea"} /> {i + 1}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {getPermissionLevel(user.id, 'planning', 'gantt') === 'write' && (
                        <button
                          onClick={() => { setEditingTask(null); setIsDialogOpen(true); }}
                          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border-0 bg-[#F59E0B] pl-4 pr-5 text-[10px] font-black uppercase tracking-widest text-white shadow-sm transition-none active:scale-95"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline"><LocalizedText text={"Nueva Tarea"} /></span>
                        </button>
                      )}
                    </div>
                  )}
                  {user && (
                    <MessagesCenter
                      user={user}
                      canSendMessages={isAdmin || canSendMessages(user.id)}
                    />
                  )}
                  <FcmManager userId={user?.id} />
                  <button
                    type="button"
                    onClick={toggleDarkMode}
                    aria-label={isDarkMode ? 'Activar modo claro' : 'Activar modo oscuro'}
                    aria-pressed={isDarkMode}
                    title={isDarkMode ? 'Activar modo claro' : 'Activar modo oscuro'}
                    className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-slate-200 bg-white px-3 text-[10px] font-bold uppercase tracking-wide text-slate-700 shadow-sm hover:bg-slate-50"
                  >
                    {isDarkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                    <span className="hidden sm:inline">{isDarkMode ? 'Claro' : 'Oscuro'}</span>
                  </button>
                 {activeModule === 'ordenes-sap' && <CorrelativoSelector activeLinea={ordenesSapActiveLinea} selectedFecha={selectedFechaSap} />}
                 {activeModule === 'planning' && (
                  <>
                    <Badge variant="secondary" className="mr-2 bg-primary/10 text-primary border-primary/5 font-black text-[13px] h-8 px-3 hidden sm:flex items-center">
                      <LocalizedText text={"Semana"} /> {weekNumber}
                    </Badge>
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      onClick={handlePrintSummary}
                      className="gap-1.5 font-bold text-slate-600 hover:text-primary active:scale-100 active:transform-none transition-none"
                    >
                      <LayoutDashboard className="h-4 w-4" /> 
                      <span className="hidden sm:inline"><LocalizedText text={"Resumen"} /></span>
                    </Button>
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      onClick={handlePrintPlan}
                      className="gap-1.5 font-bold text-slate-600 hover:text-primary active:scale-100 active:transform-none transition-none"
                    >
                      <Printer className="h-4 w-4" /> 
                      <span className="hidden sm:inline"><LocalizedText text={"Programa"} /></span>
                    </Button>
                  </>
                )}
             </div>
          </header>
          <div className="relative flex-1 overflow-auto p-4 lg:p-8">
            <div className="flex flex-col gap-4 lg:gap-6 h-full">
              {plannerSaveError && (
                <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p className="flex-1"><LocalizedText text={"No se pudieron sincronizar los datos del plan con la base compartida. Los cambios siguen guardados en este dispositivo."} /> {plannerSaveError}</p>
                  <button type="button" onClick={retryPlannerSave} className="shrink-0 rounded px-2 py-1 font-bold hover:bg-red-100">
                    <LocalizedText text={"Reintentar"} />
                  </button>
                  <button type="button" onClick={clearPlannerSaveError} aria-label={translate("Cerrar aviso")} className="rounded p-1 hover:bg-red-100">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
              {(!plannerLoaded || activeModuleCollectionsLoading) && (
                <div
                  className="absolute inset-0 z-30 flex items-center justify-center bg-white/70 backdrop-blur-sm"
                  role="status"
                  aria-live="polite"
                >
                  <span className="rounded-xl bg-white px-4 py-3 text-sm font-bold text-slate-700 shadow-lg">
                    {!plannerLoaded ? 'Cargando datos iniciales…' : 'Cargando datos del módulo…'}
                  </span>
                </div>
              )}
              
                 {activeModule !== 'purchasing' && activeModule !== 'raw-materials' && activeModule !== 'planta' && activeModule !== 'produccion' && activeModule !== 'procesos' && activeModule !== 'calidad' && activeModule !== 'mtto' && activeModule !== 'insumos' && activeModule !== 'logistica' && activeModule !== 'ventas' && activeModule !== 'permissions' && activeModule !== 'jarabes' && activeModule !== 'ordenes-sap' && activeModule !== 'seguimiento' && (
                  <div className="flex items-center bg-slate-100/50 border border-slate-200 rounded-full p-1 shadow-none self-start animate-in fade-in slide-in-from-top-2 overflow-x-auto max-w-full no-print h-11 shrink-0 gap-1 w-full justify-between">
                    {activeModule === 'planning' && (
                      <>
                        <div className="flex items-center gap-1">
                           {getPermissionLevel(user.id, 'planning', 'gantt') !== 'none' && <button
                            onClick={() => setActiveTab('gantt')}
                            className={cn(navTabClass(activeTab === 'gantt'))}
                          >
                            <GanttChartSquare className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline"><LocalizedText text={"Programación"} /></span>
                           </button>}
                           {getPermissionLevel(user.id, 'planning', 'daily') !== 'none' && <button
                             onClick={() => setActiveTab('daily')}
                             className={cn(navTabClass(activeTab === 'daily'))}
                           >
                             <ListTodo className="h-3.5 w-3.5" />
                             <span className="hidden sm:inline"><LocalizedText text={"Plan Día a Día"} /></span>
                           </button>}
                           {getPermissionLevel(user.id, 'planning', 'plan-semana') !== 'none' && <button
                             onClick={() => setActiveTab('plan-semana')}
                             className={cn(navTabClass(activeTab === 'plan-semana'))}
                           >
                             <CalendarRange className="h-3.5 w-3.5" />
                             <span className="hidden sm:inline"><LocalizedText text={"Plan Semana"} /></span>
                           </button>}
                           {getPermissionLevel(user.id, 'planning', 'seguimiento-prodt') !== 'none' && <button
                             onClick={() => setActiveTab('seguimiento-prodt')}
                             className={cn(navTabClass(activeTab === 'seguimiento-prodt'))}
                           >
                             <BarChart3 className="h-3.5 w-3.5" />
                             <span className="hidden sm:inline"><LocalizedText text={"Seguimiento Prodt"} /></span>
                           </button>}
                           {getPermissionLevel(user.id, 'planning', 'preparation') !== 'none' && <button
                             onClick={() => setActiveTab('preparation')}
                             className={cn(navTabClass(activeTab === 'preparation'))}
                           >
                             <FlaskConical className="h-3.5 w-3.5" />
                             <span className="hidden sm:inline"><LocalizedText text={"Preparación"} /></span>
                           </button>}
                           {getPermissionLevel(user.id, 'planning', 'requirement') !== 'none' && <button
                             onClick={() => setActiveTab('requirement')}
                             className={cn(navTabClass(activeTab === 'requirement'))}
                           >
                             <ClipboardList className="h-3.5 w-3.5" />
                             <span className="hidden sm:inline"><LocalizedText text={"Requerimiento"} /></span>
                           </button>}
                           {getPermissionLevel(user.id, 'planning', 'speeds') !== 'none' && <button
                             onClick={() => setActiveTab('speeds')}
                             className={cn(navTabClass(activeTab === 'speeds'))}
                           >
                             <Gauge className="h-3.5 w-3.5" />
                             <span className="hidden sm:inline"><LocalizedText text={"Velocidades"} /></span>
                           </button>}
                           {getPermissionLevel(user.id, 'planning', 'calculator') !== 'none' && <button
                             onClick={() => setActiveTab('calculator')}
                             className={cn(navTabClass(activeTab === 'calculator'))}
                           >
                             <CalculatorIcon className="h-3.5 w-3.5" />
                             <span className="hidden sm:inline"><LocalizedText text={"Calculadora"} /></span>
                           </button>}
                        </div>
                      </>
                    )}
                     {activeModule === 'management' ? (
                       <div className="flex items-center gap-0.5">
                         {allowedProdTabs.length > 0 && (
                           <button 
                             onClick={() => setActiveTab('admin-report')}
                             className={cn(navTabClass(activeTab === 'admin-report'))}
                           >
                             <BarChart3 className="h-3.5 w-3.5" />
                             <span className="hidden sm:inline">
                               {allowedProdTabs.length === 1
                                 ? ({
                                   'dia-a-dia': 'Producción Diaria',
                                   weekly: 'Control Semanal',
                                   'weekly-summary': 'Resumen Semanal',
                                   monthly: 'Resumen Mensual',
                                 } as const)[allowedProdTabs[0]]
                                 : 'Producción'}
                             </span>
                           </button>
                         )}
                         {mgmtAllowsCumplimiento && (
                           <>
                           {allowedProdTabs.length > 0 && <div className="w-px h-5 bg-slate-300/60 mx-1 flex-shrink-0" />}
                           <button 
                             onClick={() => setActiveTab('compliance-report')}
                             className={cn(navTabClass(activeTab === 'compliance-report'))}
                           >
                             <CheckCircle2 className="h-3.5 w-3.5" />
                             <span className="hidden sm:inline"><LocalizedText text={"Cumplimiento"} /></span>
                           </button>
                           </>
                         )}
                         {mgmtAllowsInforme && (
                           <>
                           {(allowedProdTabs.length > 0 || mgmtAllowsCumplimiento) && <div className="w-px h-5 bg-slate-300/60 mx-1 flex-shrink-0" />}
                           <button
                             onClick={() => setActiveTab('projection-report')}
                             className={cn(navTabClass(activeTab === 'projection-report'))}
                           >
                             <FileText className="h-3.5 w-3.5" />
                             <span className="hidden sm:inline"><LocalizedText text={"Informe"} /></span>
                           </button>
                           </>
                         )}
                       </div>
                     ) : activeModule === 'recipes' ? (
                       <div className="flex items-center gap-0.5">
                         <div className="w-px h-5 bg-slate-300/60 mx-1 flex-shrink-0" />
                         <button 
                           onClick={() => setActiveTab('recipes-editor')}
                           className={cn(navTabClass(activeTab === 'recipes-editor'))}
                         >
                           <FlaskConical className="h-3.5 w-3.5" />
                           <span className="hidden sm:inline"><LocalizedText text={"Recetas de Materia Prima"} /></span>
                         </button>
                         <button 
                           onClick={() => setActiveTab('packaging-recipes-editor')}
                           className={cn(navTabClass(activeTab === 'packaging-recipes-editor'))}
                         >
                           <Package className="h-3.5 w-3.5" />
                           <span className="hidden sm:inline"><LocalizedText text={"Recetas de Empaque"} /></span>
                         </button>
                         <button
                           onClick={() => setActiveTab('formula-catalog')}
                           className={cn(navTabClass(activeTab === 'formula-catalog'))}
                         >
                           <CalculatorIcon className="h-3.5 w-3.5" />
                           <span className="hidden sm:inline"><LocalizedText text={"Fórmulas de Tablas"} /></span>
                         </button>
                         {isAdmin && (
                           <button
                             onClick={() => setActiveTab('admin-data-editor')}
                             className={cn(navTabClass(activeTab === 'admin-data-editor'))}
                           >
                             <Settings className="h-3.5 w-3.5" />
                             <span className="hidden sm:inline"><LocalizedText text={"Editor de Datos"} /></span>
                           </button>
                         )}
                       </div>
                     ) : null}
                  </div>
               )}

              <div className={cn(
                "flex-1 min-w-0",
                activeModuleReadOnly && activeModule !== 'calidad' && activeModule !== 'management' && "pointer-events-none select-none",
              )}>
                  {activeModule === 'planning' && (isAdmin || hasAccess(user.id, 'planning') || user?.id === 'cal.mds') && (
                   <div className="flex flex-col h-full">
                     <div className="flex-1 min-h-0 overflow-auto">
                         {activeTab === 'gantt' && getPermissionLevel(user.id, 'planning', 'gantt') !== 'none' && (
                         <ProductionGantt tasks={filteredTasks} onTaskClick={handleTaskClick} weekStartDate={weekStartDate} />
                       )}
                        {activeTab === 'daily' && getPermissionLevel(user.id, 'planning', 'daily') !== 'none' && (
                          <DailyPlanSection tasks={tasks} weekStartDate={weekStartDate} onPrint={handlePrintDaily} />
                        )}
                        {activeTab === 'plan-semana' && getPermissionLevel(user.id, 'planning', 'plan-semana') !== 'none' && (
                          <WeeklyPlanSection tasks={tasks} weekStartDate={weekStartDate} weeklyData={weeklyData} />
                        )}
                        {activeTab === 'seguimiento-prodt' && getPermissionLevel(user.id, 'planning', 'seguimiento-prodt') !== 'none' && (
                          <SeguimientoProdtSection
                            weekStartDate={weekStartDate}
                            canUploadForecast={getPermissionLevel(user.id, 'planning', 'seguimiento-prodt') === 'write'}
                          />
                        )}
                        {activeTab === 'preparation' && getPermissionLevel(user.id, 'planning', 'preparation') !== 'none' && (
                          <PreparationSection tasks={tasks} weekStartDate={weekStartDate} onPrint={handlePrintPreparation} />
                        )}
                         {activeTab === 'requirement' && getPermissionLevel(user.id, 'planning', 'requirement') !== 'none' && (
                           <RequirementSection onPrint={handlePrintRequirements} onPrintCalculation={handlePrintCalculation} tasks={tasks} weekStartDate={weekStartDate} recipes={customRecipes} packagingRecipes={customPackagingRecipes} />
                         )}
                       {activeTab === 'speeds' && getPermissionLevel(user.id, 'planning', 'speeds') !== 'none' && (
                         <LineSpeedsConfig
                           lineSpeeds={lineSpeeds}
                           lineSpeedHistory={lineSpeedHistory}
                           onSaveSpeeds={saveLineSpeedsForDate}
                           readOnly={getPermissionLevel(user.id, 'planning', 'speeds') !== 'write'}
                         />
                       )}
                       {activeTab === 'calculator' && getPermissionLevel(user.id, 'planning', 'calculator') !== 'none' && <Calculator />}
                     </div>
                     {getPermissionLevel(user.id, 'planning', 'gantt') === 'write' && (
                       <div className="flex justify-end">
                         <button
                           onClick={handleClearContext}
                           className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full font-black uppercase text-[10px] tracking-widest whitespace-nowrap flex-shrink-0 outline-none select-none transition-none border-0 text-red-500 hover:bg-red-50 active:scale-95"
                         >
                           <Trash2 className="h-3.5 w-3.5" />
                           <LocalizedText text={"Limpiar Plan"} />
                          </button>
                                      </div>
                                   )}
                                 </div>
                               )}
                                {activeModule === 'management' && hasAccess(user.id, 'management') && (
                   <>
                         {activeTab === 'admin-report' && allowedProdTabs.length > 0 && (
                      <AdminReportTool 
                        view="production"
                        weeklyData={weeklyData}
                        currentWeekKey={getWeekKey(weekStartDate)}
                        realProduction={realProduction}
                        updateRealProduction={updateRealProduction}
                        onPrintMonthly={handlePrintMonthly}
                        onPrintWeeklySummary={handlePrintWeeklySummary}
                        allowedProductionTabs={allowedProdTabs}
                        showSignatureButton={user?.id === 'finan.mds' || user?.id === 'demon'}
                        onPrintMonthlyWithSignature={handlePrintMonthlyWithSignature}
                      />
                      )}
                      {activeTab === 'compliance-report' && getPermissionLevel(user.id, 'management', 'compliance') !== 'none' && (
                        <AdminReportTool 
                          view="compliance"
                          weeklyData={weeklyData}
                          currentWeekKey={getWeekKey(weekStartDate)}
                          realProduction={realProduction}
                          updateRealProduction={updateRealProduction}
                          onPrintCompliance={handlePrintCompliance}
                          onPrintMonthlyCompliance={handlePrintMonthlyCompliance}
                        />
                      )}
                      {activeTab === 'projection-report' && mgmtAllowsInforme && (
                        <div className="flex h-full flex-col">
                          <div role="tablist" aria-label="Subsecciones de Informe" className="flex items-center gap-1 border-b border-slate-200 pb-2">
                            {mgmtAllowsProyeccion && <button
                              type="button"
                              role="tab"
                              aria-controls="projection-report-panel"
                              aria-selected={informeSubTab === 'proyeccion'}
                              onClick={() => setInformeSubTab('proyeccion')}
                              className={cn(navTabClass(informeSubTab === 'proyeccion'))}
                            >
                              <LocalizedText text={"Proyección"} />
                            </button>}
                            {mgmtAllowsInformeProyeccion && <button
                              type="button"
                              role="tab"
                              aria-controls="projection-report-panel"
                              aria-selected={informeSubTab === 'informe-proyeccion'}
                              onClick={() => setInformeSubTab('informe-proyeccion')}
                              className={cn(navTabClass(informeSubTab === 'informe-proyeccion'))}
                            >
                              <LocalizedText text={"Informe de proyección"} />
                            </button>}
                            {mgmtAllowsInformeMensual && <button
                              type="button"
                              role="tab"
                              aria-controls="projection-report-panel"
                              aria-selected={informeSubTab === 'mensual'}
                              onClick={() => {
                                setInformeSubTab('mensual');
                                setProjectionReportResult(null);
                                setProjectionReportError('');
                              }}
                              className={cn(navTabClass(informeSubTab === 'mensual'))}
                            >
                              <LocalizedText text={"Mensual"} />
                            </button>}
                            {mgmtAllowsGlobalPlanta && <button
                              type="button"
                              role="tab"
                              aria-controls="projection-report-panel"
                              aria-selected={informeSubTab === 'global-planta'}
                              onClick={() => {
                                setInformeSubTab('global-planta');
                                setProjectionReportResult(null);
                                setProjectionReportError('');
                              }}
                              className={cn(navTabClass(informeSubTab === 'global-planta'))}
                            >
                              <LocalizedText text={"Global de Planta"} />
                            </button>}
                          </div>
                          <div id="projection-report-panel" role="tabpanel" className="min-h-0 flex-1 overflow-auto pt-4">
                            {informeSubTab === 'proyeccion' && mgmtAllowsProyeccion && (
                              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                                  <div>
                                    <h2 className="text-sm font-black uppercase tracking-wider text-slate-800">
                                      <LocalizedText text={"Proyección"} />
                                    </h2>
                                    <p className="mt-1 text-xs text-slate-500">
                                      <LocalizedText text={"Los valores se mantienen desde la fecha seleccionada hasta el siguiente cambio."} />
                                    </p>
                                  </div>
                                  <div className="flex flex-wrap items-end gap-2">
                                    <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                      <LocalizedText text={"Fecha de vigencia"} />
                                      <Input
                                        type="date"
                                        value={productionProjectionDate}
                                        onChange={(event) => {
                                          setProductionProjectionDate(event.target.value);
                                          setProductionProjectionDirty(false);
                                          setProductionProjectionValidationError('');
                                        }}
                                        className="h-9 w-44 text-xs"
                                      />
                                    </label>
                                    <Button
                                      type="button"
                                      onClick={saveProductionProjection}
                                      disabled={
                                        !mgmtCanEditProyeccion ||
                                        !productionProjectionStore.isLoaded ||
                                        productionProjectionStore.isLoading ||
                                        productionProjectionStore.isSaving ||
                                        productionProjectionStore.hasPendingChanges ||
                                        Boolean(productionProjectionStore.loadError) ||
                                        !productionProjectionDirty
                                      }
                                      className="h-9 gap-2"
                                    >
                                      <Save className="h-3.5 w-3.5" />
                                      <LocalizedText text={"Guardar cambios"} />
                                    </Button>
                                  </div>
                                </div>
                                {productionProjectionStore.loadError && (
                                  <p role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                                    {productionProjectionStore.loadError}
                                  </p>
                                )}
                                {productionProjectionValidationError && (
                                  <p role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                                    {productionProjectionValidationError}
                                  </p>
                                )}
                                {productionProjectionStore.syncError && (
                                  <p role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                                    {productionProjectionStore.syncError}
                                  </p>
                                )}
                                {productionProjectionStore.hasPendingChanges && !productionProjectionStore.syncError && (
                                  <p role="status" className="mb-3 text-xs font-semibold text-amber-700">
                                    {productionProjectionStore.isSaving
                                      ? 'Guardando cambios…'
                                      : 'Hay cambios de proyección pendientes de sincronización.'}
                                  </p>
                                )}
                                <div className="overflow-x-auto rounded-xl border border-slate-200">
                                  <table className="w-full border-collapse text-left text-sm">
                                    <thead>
                                      <tr className="bg-slate-100 text-slate-700">
                                        <th scope="col" className="px-4 py-3 font-black uppercase tracking-wider">
                                          <LocalizedText text={"Líneas"} />
                                        </th>
                                        <th scope="col" className="px-4 py-3 font-black uppercase tracking-wider">
                                          <LocalizedText text={"Cantidad"} />
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {PRODUCTION_PROJECTION_LINES.map((line, index) => (
                                        <tr key={line} className="border-t border-slate-200">
                                          <th scope="row" className="px-4 py-2 font-semibold text-slate-700">
                                            <LocalizedText text={`Línea ${index + 1}`} />
                                          </th>
                                          <td className="px-4 py-2">
                                            <Input
                                              type="number"
                                              min="0"
                                              step="any"
                                              value={productionProjectionDraft[line] ?? ''}
                                              disabled={!mgmtCanEditProyeccion || !productionProjectionStore.isLoaded || Boolean(productionProjectionStore.loadError)}
                                              onChange={(event) => {
                                                setProductionProjectionDraft((current) => ({ ...current, [line]: event.target.value }));
                                                setProductionProjectionDirty(true);
                                                setProductionProjectionValidationError('');
                                              }}
                                              aria-label={`Cantidad Línea ${index + 1}`}
                                              className="h-9 max-w-xs"
                                            />
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </section>
                            )}
                            {informeSubTab === 'global-planta' && mgmtAllowsGlobalPlanta && (
                              <div role="tablist" aria-label="Período del informe global" className="mb-4 flex items-center gap-1 border-b border-slate-200 pb-2">
                                {mgmtAllowsGlobalPlantaSemanal && <button
                                  type="button"
                                  role="tab"
                                  aria-selected={globalPlantaSubTab === 'semanal'}
                                  onClick={() => {
                                    setGlobalPlantaSubTab('semanal');
                                    setProjectionReportResult(null);
                                    setProjectionReportError('');
                                  }}
                                  className={cn(navTabClass(globalPlantaSubTab === 'semanal'))}
                                >
                                  <LocalizedText text={"Semanal"} />
                                </button>}
                                {mgmtAllowsGlobalPlantaMensual && <button
                                  type="button"
                                  role="tab"
                                  aria-selected={globalPlantaSubTab === 'mensual'}
                                  onClick={() => {
                                    setGlobalPlantaSubTab('mensual');
                                    setProjectionReportResult(null);
                                    setProjectionReportError('');
                                  }}
                                  className={cn(navTabClass(globalPlantaSubTab === 'mensual'))}
                                >
                                  <LocalizedText text={"Mensual"} />
                                </button>}
                              </div>
                            )}
                            {activeProjectionReportMode && activeProjectionReportInput && (
                              <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
                                <div className="flex flex-wrap items-end justify-between gap-3">
                                  <div>
                                    <h2 className="text-sm font-black uppercase tracking-wider text-slate-800">
                                      <LocalizedText text={
                                        activeProjectionReportMode === 'monthly-line'
                                          ? 'Informe Mensual'
                                          : activeProjectionReportMode === 'global-weekly' || activeProjectionReportMode === 'global-monthly'
                                            ? 'Informe Global de Planta'
                                            : 'Informe de proyección'
                                      } />
                                    </h2>
                                    <p className="mt-1 text-xs text-slate-500">
                                      <LocalizedText text={
                                        activeProjectionReportMode === 'monthly-line'
                                          ? 'Genera el informe por línea, comparando los resultados de cada semana del mes.'
                                          : activeProjectionReportMode === 'global-weekly'
                                            ? 'Genera el informe diario sumando la planificación, proyección y producción de todas las líneas.'
                                            : activeProjectionReportMode === 'global-monthly'
                                              ? 'Genera el informe semanal sumando la planificación, proyección y producción de todas las líneas.'
                                              : 'Genera un informe independiente para la línea seleccionada.'
                                      } />
                                    </p>
                                  </div>
                                  <div className="flex flex-wrap items-end gap-2">
                                    {(activeProjectionReportMode === 'weekly-line' || activeProjectionReportMode === 'monthly-line') && <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                      <LocalizedText text={"Línea"} />
                                      <select
                                        value={selectedProjectionReportLine}
                                        disabled={isGeneratingProjectionReport || isDownloadingProjectionReport}
                                        onChange={(event) => {
                                          setSelectedProjectionReportLine(event.target.value);
                                          setProjectionReportResult(null);
                                          setProjectionReportError('');
                                        }}
                                        className="h-9 min-w-36 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
                                      >
                                        {PRODUCTION_PROJECTION_LINES.map((line, index) => (
                                          <option key={line} value={line}>{`Línea ${index + 1}`}</option>
                                        ))}
                                      </select>
                                    </label>}
                                    {(activeProjectionReportMode === 'weekly-line' || activeProjectionReportMode === 'global-weekly') && <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                      <LocalizedText text={"Semana (selecciona una fecha)"} />
                                      <Input
                                        type="date"
                                        value={format(projectionReportWeekStart, 'yyyy-MM-dd')}
                                        disabled={isGeneratingProjectionReport || isDownloadingProjectionReport}
                                        onChange={(event) => {
                                          if (!event.target.value) return;
                                          setProjectionReportWeekStart(startOfWeek(new Date(`${event.target.value}T12:00:00`), { weekStartsOn: 1 }));
                                          setProjectionReportResult(null);
                                          setProjectionReportError('');
                                        }}
                                        className="h-9 w-44 text-xs"
                                      />
                                    </label>}
                                    {(activeProjectionReportMode === 'monthly-line' || activeProjectionReportMode === 'global-monthly') && <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                      <LocalizedText text={"Mes del informe"} />
                                      <Input
                                        type="month"
                                        value={projectionReportMonth}
                                        disabled={isGeneratingProjectionReport || isDownloadingProjectionReport}
                                        onChange={(event) => {
                                          if (!event.target.value) return;
                                          setProjectionReportMonth(event.target.value);
                                          setProjectionReportResult(null);
                                          setProjectionReportError('');
                                        }}
                                        className="h-9 w-44 text-xs"
                                      />
                                    </label>}
                                    <Button
                                      type="button"
                                      onClick={() => void generateProjectionReport()}
                                      disabled={
                                        !plannerLoaded ||
                                        !ordenesSapLoaded ||
                                        !productionProjectionStore.isLoaded ||
                                        productionProjectionStore.isLoading ||
                                        Boolean(ordenesSapLoadError) ||
                                        Boolean(productionProjectionStore.loadError) ||
                                        activeProjectionReportMissingDates.length > 0 ||
                                        hasNoPlannedDaysForWeeklyReport ||
                                        isGeneratingProjectionReport ||
                                        isDownloadingProjectionReport
                                      }
                                      className="h-9 gap-2"
                                    >
                                      <FileText className="h-3.5 w-3.5" />
                                      {isGeneratingProjectionReport
                                        ? <LocalizedText text={"Generando Word..."} />
                                        : <LocalizedText text={"Generar informe"} />}
                                    </Button>
                                  </div>
                                </div>
                                <p className="text-xs font-semibold text-slate-500">{activeProjectionReportPeriodLabel}</p>
                                {ordenesSapLoadError && (
                                  <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                                    {ordenesSapLoadError}
                                  </p>
                                )}
                                {productionProjectionStore.loadError && (
                                  <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                                    {productionProjectionStore.loadError}
                                  </p>
                                )}
                                {activeProjectionReportMissingDates.length > 0 && productionProjectionStore.isLoaded && !productionProjectionStore.loadError && (
                                  <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                                    <LocalizedText text={"No hay una proyección guardada vigente para"} />{' '}
                                    {activeProjectionReportMissingDates.map((date) => format(new Date(`${date}T12:00:00`), 'dd/MM/yyyy')).join(', ')}.
                                    {' '}<LocalizedText text={"Guarda primero las cantidades de esas fechas en la subsección Proyección."} />
                                  </p>
                                )}
                                {hasNoPlannedDaysForWeeklyReport && (
                                  <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                                    <LocalizedText text={"No hay días con cajas planificadas para la línea y semana seleccionadas."} />
                                  </p>
                                )}
                                {projectionReportError && (
                                  <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                                    {projectionReportError}
                                  </p>
                                )}
                                <div className="overflow-x-auto rounded-xl border border-slate-200">
                                  <table className="w-full border-collapse text-left text-sm">
                                    <thead>
                                      <tr className="bg-slate-100 text-slate-700">
                                        <th scope="col" className="px-4 py-3 font-black uppercase tracking-wider">
                                          <LocalizedText text={"Línea"} />
                                        </th>
                                        <th scope="col" className="px-4 py-3 text-right font-black uppercase tracking-wider">
                                          <LocalizedText text={"Cajas planificadas"} />
                                        </th>
                                        <th scope="col" className="px-4 py-3 text-right font-black uppercase tracking-wider">
                                          <LocalizedText text={"Cajas producidas"} />
                                        </th>
                                        <th scope="col" className="px-4 py-3 text-right font-black uppercase tracking-wider">
                                          <LocalizedText text={"Cajas proyección"} />
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      <tr className="border-t border-slate-200">
                                        <th scope="row" className="px-4 py-2 font-semibold text-slate-700">{activeProjectionReportInput.line}</th>
                                        <td className="px-4 py-2 text-right tabular-nums">{activeProjectionReportInput.plannedBoxes.toLocaleString('es-ES')}</td>
                                        <td className="px-4 py-2 text-right tabular-nums">{activeProjectionReportInput.producedBoxes.toLocaleString('es-ES')}</td>
                                        <td className="px-4 py-2 text-right tabular-nums">{activeProjectionReportInput.projectionBoxes.toLocaleString('es-ES')}</td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  <LocalizedText text={
                                    activeProjectionReportPeriodType === 'day'
                                      ? 'La proyección diaria se ajusta proporcionalmente a las horas planificadas, tomando 24 horas como día completo. Global de Planta suma las siete líneas.'
                                      : 'El informe agrupa por semana los valores de planificación, producción y proyección. Global de Planta suma las siete líneas.'
                                  } />
                                </p>
                                {projectionReportResultMatchesCurrent && projectionReportResult && (
                                  <article className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/60 p-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                                        <LocalizedText text={`Informe de ${projectionReportResult.line} generado por Gemini`} />
                                      </h3>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={isDownloadingProjectionReport}
                                        onClick={() => void downloadProjectionReportWord(projectionReportResult)}
                                        className="gap-2"
                                      >
                                        <FileDown className="h-3.5 w-3.5" />
                                        {isDownloadingProjectionReport
                                          ? <LocalizedText text={"Preparando Word..."} />
                                          : <LocalizedText text={"Descargar Word"} />}
                                      </Button>
                                    </div>
                                    <p className="text-sm leading-relaxed text-slate-700">{projectionReportResult.summary}</p>
                                    {projectionReportResult.observations.length > 0 && (
                                      <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                                        {projectionReportResult.observations.map((observation, index) => (
                                          <li key={`${index}-${observation}`}>{observation}</li>
                                        ))}
                                      </ul>
                                    )}
                                  </article>
                                )}
                              </section>
                            )}
                          </div>
                        </div>
                      )}
                   </>
                  )}
                  {activeModule === 'jarabes' && hasAccess(user.id, 'jarabes') && (
                    <JarabesModule 
                      onPrintStandard={handlePrintJarabes}
                      onPrintPromedio={handlePrintJarabesPromedio}
                      onPrintWeeklyStandard={handlePrintJarabesSemanalEst}
                      onPrintWeeklyPromedio={handlePrintJarabesSemanalProm}
                      onPrintMonthlyStandard={handlePrintJarabesMensualEst}
                      onPrintMonthlyPromedio={handlePrintJarabesMensualProm}
                      weekStartDate={weekStartDate}
                      onFisicoSemanal={handleFisicoSemanal}
                      getWeeklyFisico={getJarabesWeeklyFisico}
                    />
                  )}
                 {activeModule === 'raw-materials' && hasAccess(user.id, 'raw-materials') && (
                  <>
                    {activeTab === 'raw-material-view' && (
                      <RawMaterialModule 
                        weekStartDate={weekStartDate}
                        rawMaterialStock={rawMaterialStock}
                        manualUBB={manualUBB}
                        initialUBBTanks={initialUBBTanks}
                        finalUBBTanks={finalUBBTanks}
                        initialUBBTanksDaily={initialUBBTanksDaily}
                        finalUBBTanksDaily={finalUBBTanksDaily}
                        tasks={tasks}
                        recipes={customRecipes}
                        onUpdateStock={updateRawMaterialStock}
                        onUpdateReception={updateRawMaterialReception}
                        onUpdateDailyPhysical={updateRawMaterialDailyPhysical}
                        onUpdateDailyInitial={updateRawMaterialDailyInitial}
                        onUpdateDailyFinal={updateRawMaterialDailyFinal}
                        onUpdateManualUBB={updateManualUBB}
                        onUpdateInitialUBB={updateInitialUBBTanks}
                        onUpdateFinalUBB={updateFinalUBBTanks}
                        onUpdateInitialUBBDaily={updateInitialUBBTanksDaily}
                        onUpdateFinalUBBDaily={updateFinalUBBTanksDaily}
                        onPrintReport={handlePrintRawMaterial}
                        onPrintDailyReport={handlePrintDailyRawMaterial}
                      />
                    )}
                  </>
                )}
                {activeModule === 'recipes' && hasAccess(user.id, 'recipes') && (
                  <>
                    {activeTab === 'recipes-editor' && (
                      <RecipeEditor 
                        recipes={customRecipes} 
                        onUpdateRecipe={updateRecipe} 
                        onRemoveMaterial={removeMaterialFromRecipe}
                      />
                    )}
                    {activeTab === 'packaging-recipes-editor' && (
                      <PackagingRecipeEditor 
                        recipes={customPackagingRecipes} 
                        onUpdateRecipe={updatePackagingRecipe} 
                        onRemoveMaterial={removeMaterialFromPackagingRecipe}
                      />
                    )}
                    {activeTab === 'formula-catalog' && <FormulaCatalog />}
                    {activeTab === 'admin-data-editor' && isAdmin && <AdminDataEditor />}
                  </>
                )}
                 {activeModule === 'planta' && hasAccess(user.id, 'planta') && (
                   <>
                      <div className="flex items-center gap-2 mb-2 no-print">
                       <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-11 border border-slate-200 pointer-events-auto">
                              {(user?.id === 'prodtj.mds' || user?.id === 'prodtg.mds' || user?.id === 'prodts.mds' || user?.id === 'prodt.mds' || user?.id === 'prodt1.mds' || user?.id === 'prodt2.mds' || user?.id === 'enf.mds' || user?.id === 'etq.mds' ? ['paradas-lineas', 'produccion', 'reporte', 'resumen-semanal', 'resumen-mensual'] : ['paradas-lineas', 'produccion', 'reporte', 'resumen-semanal', 'resumen-mensual', 'ciclos']).map((tab) => (
                             <button
                               key={tab}
                               onClick={() => { setActiveTab(tab); if (tab === 'paradas-lineas') setParadasSubTab('informes-operacionales'); if (tab === 'produccion') setProduccionSubTab('planificadas'); if (tab === 'reporte') setReporteSubTab('diario'); if (tab === 'resumen-semanal') { setResumenSemanalSubTab('resumen'); setPtSubTab('TDiurno'); setResumenSemanalWeekStartDate(new Date()); } if (tab === 'resumen-mensual') { setResumenMensualSubTab('mes'); setResumenMensualPtSubTab('TDiurno'); } }}
                               className={cn(
                                 "pointer-events-auto inline-flex items-center justify-center gap-1.5 h-9 px-2 sm:px-6 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                 activeTab === tab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                               )}
                             >
                               {tab === 'paradas-lineas' && <AlertTriangle className="h-3.5 w-3.5" />}
                               {tab === 'produccion' && <CalendarIcon className="h-3.5 w-3.5" />}
                               {tab === 'reporte' && <Factory className="h-3.5 w-3.5" />}
                               {tab === 'resumen-semanal' && <CalendarDays className="h-3.5 w-3.5" />}
                               {tab === 'resumen-mensual' && <CalendarRange className="h-3.5 w-3.5" />}
                               {tab === 'ciclos' && <RefreshCw className="h-3.5 w-3.5" />}
                               <span className="hidden sm:inline">{tab === 'paradas-lineas' ? 'Paradas de Líneas' : tab === 'produccion' ? 'Producción' : tab === 'reporte' ? 'Reporte' : tab === 'resumen-semanal' ? 'Resumen Semanal' : tab === 'resumen-mensual' ? 'Resumen Mensual' : 'Ciclos'}</span>
                             </button>
                           ))}
                       </div>
                      </div>
                       {activeTab === 'paradas-lineas' && (
                         <div className="flex items-center justify-between gap-2 mb-4 no-print">
                           <div className="flex items-center gap-3">
                             <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-10 border border-slate-200 pointer-events-auto">
                               {['informes-operacionales', 'ordenes-trabajo'].map((subTab) => (
                                 <button
                                   key={subTab}
                                   onClick={() => setParadasSubTab(subTab)}
                                   className={cn(
                                     "pointer-events-auto inline-flex items-center justify-center gap-1.5 h-8 px-2 sm:px-5 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                     paradasSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                   )}
                                 >
                                   {subTab === 'informes-operacionales' && <ClipboardList className="h-3.5 w-3.5" />}
                                   {subTab === 'ordenes-trabajo' && <Wrench className="h-3.5 w-3.5" />}
                                   <span className="hidden sm:inline">{subTab === 'informes-operacionales' ? 'Informes Operacionales' : 'Órdenes de Trabajo'}</span>
                                 </button>
                               ))}
                             </div>
                             <div className="flex items-center gap-2 pointer-events-auto">
                                <Popover>
                                  <PopoverTrigger asChild>
                                    <button className="pointer-events-auto inline-flex items-center gap-2 h-9 pl-3 pr-4 rounded-full font-bold text-[10px] whitespace-nowrap flex-shrink-0 outline-none select-none border-0 bg-white text-slate-700 shadow-sm transition-none">
                                      <CalendarIcon className="h-3.5 w-3.5 text-primary" />
                                      <LocalizedText text={"Semana"} /> {getISOWeek(plantaWeekStartDate)}
                                    </button>
                                  </PopoverTrigger>
                                  <PopoverContent className="p-0 w-72" align="start">
                                    <div className="flex flex-col p-2">
                                      <div className="flex items-center justify-between mb-2">
                                        <button onClick={() => {
                                          const d = new Date(plantaWeekStartDate);
                                          d.setFullYear(d.getFullYear() - 1);
                                          setPlantaWeekStartDate(d);
                                        }} className="h-7 px-2 text-[10px] font-bold bg-white border border-slate-200 rounded-md hover:bg-slate-50"><LocalizedText text={"← Año"} /></button>
                                        <span className="text-[11px] font-black text-slate-700">{plantaWeekStartDate.getFullYear()}</span>
                                        <button onClick={() => {
                                          const d = new Date(plantaWeekStartDate);
                                          d.setFullYear(d.getFullYear() + 1);
                                          setPlantaWeekStartDate(d);
                                        }} className="h-7 px-2 text-[10px] font-bold bg-white border border-slate-200 rounded-md hover:bg-slate-50"><LocalizedText text={"Año →"} /></button>
                                      </div>
                                      <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                                        {weeksForYear.map((week) => (
                                          <button
                                            key={week.isoWeek}
                                            onClick={() => setPlantaWeekStartDate(week.start)}
                                            className={cn(
                                              "w-full text-left px-3 py-2 text-[11px] border-b border-slate-100 last:border-0 flex items-center justify-between",
                                              getISOWeek(plantaWeekStartDate) === week.isoWeek ? "bg-slate-800 text-white" : "hover:bg-slate-50"
                                            )}
                                          >
                                            <span className="font-bold"><LocalizedText text={"Sem"} /> {week.isoWeek}</span>
                                            <span className="text-[10px] opacity-70">{format(week.start, 'dd MMM', { locale: dateLocale })} - {format(week.end, 'dd MMM', { locale: dateLocale })}</span>
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  </PopoverContent>
                                 </Popover>
                                </div>
                            </div>
                              {(isAdmin || (hasAccess(user.id, 'planta') && user?.id !== 'prodtj.mds' && user?.id !== 'prodtg.mds')) && paradasSubTab !== 'ordenes-trabajo' && (
                             <button
                               onClick={() => setIsPlantaDialogOpen(true)}
                               className="inline-flex items-center gap-1.5 h-9 pl-4 pr-5 rounded-full font-black uppercase text-[10px] tracking-widest whitespace-nowrap flex-shrink-0 outline-none select-none transition-none border-0 bg-slate-800 text-white shadow-sm hover:bg-slate-900 active:scale-95"
                             >
                               <Plus className="h-3.5 w-3.5" />
                               <LocalizedText text={"Nueva Tarea"} />
                             </button>
                           )}
                        </div>
                      )}
                      {activeTab === 'paradas-lineas' && (
                        <div className="flex flex-1 flex-col gap-3 bg-white rounded-[2.5rem] p-4">
                          {(informesOperacionalesStore.loadError ||
                            informesOperacionalesStore.syncError ||
                            ordenesTrabajoStore.loadError ||
                            ordenesTrabajoStore.syncError ||
                            ciclosDiasStore.loadError) && (
                            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                              {[
                                informesOperacionalesStore.loadError,
                                informesOperacionalesStore.syncError,
                                ordenesTrabajoStore.loadError,
                                ordenesTrabajoStore.syncError,
                                ciclosDiasStore.loadError,
                              ].filter(Boolean).join(' ')}
                            </div>
                          )}
                          {(informesOperacionalesStore.hasPendingChanges || ordenesTrabajoStore.hasPendingChanges) &&
                            !informesOperacionalesStore.syncError &&
                            !ordenesTrabajoStore.syncError && (
                              <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                                {informesOperacionalesStore.isSaving || ordenesTrabajoStore.isSaving
                                  ? 'Sincronizando cambios de Planta...'
                                  : 'Hay cambios de Planta pendientes de sincronización.'}
                              </div>
                            )}
                          <div className="flex-1 rounded-2xl bg-slate-50/50 border border-slate-100">
                            {paradasSubTab === 'informes-operacionales' && (
                              <div className="flex flex-col h-full gap-3">
                                 <div className="flex items-center gap-3 no-print pointer-events-auto">
                                   <Select value={paradaFiltroLinea} onValueChange={setParadaFiltroLinea}>
                                     <SelectTrigger className="h-9 w-44 text-[10px] font-bold uppercase tracking-wider rounded-lg border-slate-200">
                                       <SelectValue placeholder={translate("Todas las líneas")} />
                                     </SelectTrigger>
                                     <SelectContent>
                                       <SelectItem value="all"><LocalizedText text={"Todas las líneas"} /></SelectItem>
                                       {LINES.map((l) => (
                                         <SelectItem key={l} value={l}>{l}</SelectItem>
                                       ))}
                                     </SelectContent>
                                   </Select>
                                   <Input 
                                     type="date" 
                                     value={paradaFiltroFecha} 
                                     onChange={(e) => setParadaFiltroFecha(e.target.value)}
                                     className="pointer-events-auto h-9 text-[11px] w-44 bg-white"
                                     placeholder={translate("Filtrar fecha")}
                                   />
                                    {paradaFiltroFecha && (
                                      <button 
                                        onClick={() => setParadaFiltroFecha('')}
                                        className="h-9 px-3 text-[10px] font-bold bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                                      >
                                        <LocalizedText text={"Limpiar"} />
                                      </button>
                                    )}
                                    <Select value={paradaFiltroTurno} onValueChange={setParadaFiltroTurno}>
                                      <SelectTrigger className="h-9 w-32 text-[10px] font-bold uppercase tracking-wider rounded-lg border-slate-200">
                                        <SelectValue placeholder={translate("Todos los turnos")} />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="all"><LocalizedText text={"Todos los turnos"} /></SelectItem>
                                        {TURNOS_INFORME_OPERACIONAL.map((t) => (
                                          <SelectItem key={t} value={t}>{t}</SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                    <Select value={paradaFiltroEquipo} onValueChange={setParadaFiltroEquipo}>
                                      <SelectTrigger className="h-9 w-56 text-[10px] font-bold uppercase tracking-wider rounded-lg border-slate-200">
                                        <SelectValue placeholder={translate("Todos los equipos")} />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="all"><LocalizedText text={"Todos los equipos"} /></SelectItem>
                                        {EQUIPOS_INFORME_OPERACIONAL.map((e) => (
                                          <SelectItem key={e} value={e}>{e}</SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                    <Select value={paradaFiltroTipo} onValueChange={setParadaFiltroTipo}>
                                      <SelectTrigger className="h-9 w-56 text-[10px] font-bold uppercase tracking-wider rounded-lg border-slate-200">
                                        <SelectValue placeholder={translate("Todos los tipos de parada")} />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="all"><LocalizedText text={"Todos los tipos de parada"} /></SelectItem>
                                        {TIPOS_PARADA_INFORME_OPERACIONAL.map((tipo) => (
                                          <SelectItem key={tipo} value={tipo}>{tipo}</SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                     <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                       {filteredOperationalReports.length} <LocalizedText text={"registros"} />
                                   </span>
                                    <Button
                                       type="button"
                                       onClick={() => void generateOperationalReportsPdf()}
                                       disabled={informesLoading || operationalReportPdfStatus === 'generating' || filteredOperationalReports.length === 0}
                                       className="h-9 shrink-0 rounded-lg bg-slate-800 px-3 text-[10px] font-black uppercase tracking-wider text-white hover:bg-slate-900 disabled:opacity-50"
                                    >
                                       <FileDown className="mr-1.5 h-3.5 w-3.5" />
                                       {operationalReportPdfStatus === 'generating' ? 'Generando…' : 'PDF'}
                                    </Button>
                                    {operationalReportPdfStatus === 'error' && (
                                       <span role="alert" className="text-[10px] font-bold text-red-600">
                                         <LocalizedText text={"No se pudo generar el PDF."} />
                                       </span>
                                    )}
                                 </div>
                                 {errorValidacion && (
                                   <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[10px] font-bold text-red-700">
                                     {errorValidacion}
                                   </div>
                                 )}
                                  <div className="rounded-lg border border-slate-200 overflow-auto max-h-[62vh] tabla-ordenes-scroll pointer-events-auto" style={{ scrollBehavior: 'smooth' }}>
                                    <div className={cn("min-w-[1200px]", activeModuleReadOnly && "pointer-events-none")}>
                                      <Table>
                                     <TableHeader className="sticky top-0 z-30">
                                        <TableRow className="bg-[#1a3d6b] hover:bg-[#1a3d6b] text-white border-none">
                                         <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"Fecha"} /></TableHead>
                                         <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"Sem"} /></TableHead>
                                         <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"Turno"} /></TableHead>
                                         <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"Operador"} /></TableHead>
                                         <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"Línea"} /></TableHead>
                                         <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"Equipo"} /></TableHead>
                                         <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"Tipo de Parada"} /></TableHead>
                                         <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2 text-center"><LocalizedText text={"I-Parada"} /></TableHead>
                                         <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2 text-center"><LocalizedText text={"F-Parada"} /></TableHead>
                                          <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2 text-center"><LocalizedText text={"T-Parada"} /></TableHead>
                                           <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"Motivo de Parada"} /></TableHead>
                                         <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"Orden"} /></TableHead>
                                         <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"Observaciones"} /></TableHead>
                                          {(user?.id === 'alex.mds' || user?.id === 'maria.mds') && (
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"Usuario"} /></TableHead>
                                          )}
                                          <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2 w-16"><LocalizedText text={"Acciones"} /></TableHead>
                                        </TableRow>
                                     </TableHeader>
                                      <TableBody>
                                        {filteredOperationalReports.map((row) => (
                                              <TableRow key={row.id} className={cn("border-b-2 border-slate-300 transition-all duration-200", row.bloqueado !== false ? "bg-emerald-50/30" : "bg-amber-50/20 hover:bg-amber-50/30 cursor-pointer")} onClick={(e) => { const target = e.target as HTMLElement; if (target.tagName === 'INPUT' || target.tagName === 'BUTTON' || target.tagName === 'SELECT' || target.closest('button')) return; if (editingId !== row.id && row.bloqueado === false && user?.id !== 'prodtj.mds' && user?.id !== 'prodtg.mds') { setEditingId(row.id); setEditForm(row); } }}>
                                               {editingId === row.id ? (
                                              <>
                                                 <TableCell className="px-2 py-2"><Input type="date" value={editForm.fecha ?? row.fecha ?? ''} onChange={(e) => {
                                                   if (isCicloDateBlocked(e.target.value, row.fecha)) {
                                                     setErrorValidacion('Ese día está desactivado en Ciclos. Actívalo antes de asignar esa fecha.');
                                                     return;
                                                   }
                                                   setEditForm({...editForm, fecha: e.target.value});
                                                   setErrorValidacion('');
                                                 }} className="h-8 text-[10px]" /></TableCell>
                                                <TableCell className="px-2 py-2"><Input type="number" value={editForm.semana ?? row.semana ?? ''} onChange={(e) => setEditForm({...editForm, semana: parseInt(e.target.value) || 0})} className="h-8 text-[10px] w-16" /></TableCell>
                                                 <TableCell className="px-2 py-2"><Input value={editForm.turno ?? row.turno ?? ''} onChange={(e) => setEditForm({...editForm, turno: e.target.value})} className="h-8 text-[10px]" /></TableCell>
                                                  <TableCell className="px-2 py-2"><Input value={editForm.operador ?? row.operador ?? ''} onChange={(e) => setEditForm({...editForm, operador: e.target.value})} disabled={!EQUIPO_ACTIVO_POR_TIPO.has(editForm.tipoParada || row.tipoParada || '')} className="h-8 text-[10px] disabled:opacity-50 disabled:cursor-not-allowed" /></TableCell>
                                                 <TableCell className="px-2 py-2"><Input value={editForm.linea ?? row.linea ?? ''} onChange={(e) => setEditForm({...editForm, linea: e.target.value})} className="h-8 text-[10px]" /></TableCell>
                                                 <TableCell className="px-2 py-2"><Input value={editForm.equipo ?? row.equipo ?? ''} onChange={(e) => setEditForm({...editForm, equipo: e.target.value})} className="h-8 text-[10px]" /></TableCell>
                                                  <TableCell className="px-2 py-2"><Input value={editForm.tipoParada ?? row.tipoParada ?? ''} onChange={(e) => setEditForm({...editForm, tipoParada: e.target.value, equipo: EQUIPO_ACTIVO_POR_TIPO.has(e.target.value) ? editForm.equipo : '', operador: EQUIPO_ACTIVO_POR_TIPO.has(e.target.value) ? editForm.operador : ''})} className="h-8 text-[10px]" /></TableCell>
                                                    <TableCell className="px-2 py-2 whitespace-nowrap"><Input type="text" inputMode="numeric" placeholder={translate("HH:MM")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={5} value={editForm.inicioParada ?? row.inicioParada ?? ''} onChange={onChangeHora((v) => setEditForm({...editForm, inicioParada: v}))} className="h-8 text-[10px] w-24" /></TableCell>
                                                    <TableCell className="px-2 py-2 whitespace-nowrap"><Input type="text" inputMode="numeric" placeholder={translate("HH:MM")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={5} value={editForm.finParada ?? row.finParada ?? ''} onChange={onChangeHora((v) => setEditForm({...editForm, finParada: v}))} className="h-8 text-[10px] w-24" /></TableCell>
                                                  <TableCell className="px-2 py-2 whitespace-nowrap"><Input type="text" value={editForm.totalMin ?? row.totalMin ?? ''} readOnly className="h-8 text-[10px] w-16 bg-slate-100" /></TableCell>
                                                  <TableCell className="px-2 py-2 max-w-[180px]">
                                                    <textarea
                                                      value={editForm.falla ?? row.falla ?? ''}
                                                      onChange={(e) => setEditForm({...editForm, falla: e.target.value})}
                                                      rows={2}
                                                      className="w-full max-w-[180px] resize-y whitespace-pre-wrap break-words rounded-md border border-input bg-background px-2 py-1 text-[10px] [overflow-wrap:anywhere]"
                                                      aria-label={translate("Motivo de Parada")}
                                                    />
                                                  </TableCell>
                                                 <TableCell className="px-2 py-2"><Input value={editForm.orden ?? row.orden ?? ''} onChange={(e) => setEditForm({...editForm, orden: e.target.value})} className="h-8 text-[10px]" /></TableCell>
                                                 <TableCell className="px-2 py-2 max-w-[200px]"><Input value={editForm.observaciones ?? row.observaciones ?? ''} onChange={(e) => setEditForm({...editForm, observaciones: e.target.value})} className="h-8 text-[10px] w-full" /></TableCell>
                                                  <TableCell className="px-2 py-2 flex items-center gap-1">
                                                        {(user?.id !== 'prodtj.mds' && user?.id !== 'prodtg.mds') && (
                                                       <>
                                                         <Button size="icon" variant="ghost" className="h-7 w-7 text-emerald-600 hover:text-emerald-700" onClick={async () => {
                                                           const formData = { ...row, ...editForm };
                                                            if (isCicloDateBlocked(String(formData.fecha || ''), String(row.fecha || ''))) {
                                                              setErrorValidacion('Ese día está desactivado en Ciclos. Actívalo antes de guardar el informe.');
                                                              return;
                                                            }
                                                            if (!editForm.inicioParada || !editForm.finParada) {
                                                             setErrorValidacion('Ingrese hora de inicio y fin de la parada.');
                                                             return;
                                                           }
                                                            const duplicado = informesOperacionales.find(r => String(r.id) !== String(row.id) && r.fecha === formData.fecha && r.linea === formData.linea && seSolapan(r.inicioParada, r.finParada, formData.inicioParada, formData.finParada));
                                                            if (duplicado) {
                                                              setErrorValidacion(`Ya existe una parada registrada en esta fecha y línea de ${duplicado.inicioParada} a ${duplicado.finParada}.`);
                                                              return;
                                                            }
                                                            if (formData.orden && String(formData.orden).trim() !== '') {
                                                              const duplicadoOrden = informesOperacionales.find(r => String(r.orden).trim() === String(formData.orden).trim() && String(r.id) !== String(row.id));
                                                              if (duplicadoOrden) {
                                                                setErrorValidacion(`Ya existe una orden registrada: ${formData.orden}.`);
                                                                return;
                                                              }
                                                            }
const [h1, m1] = (formData.inicioParada || '00:00').split(':').map(Number);
                                                            const [h2, m2] = (formData.finParada || '00:00').split(':').map(Number);
                                                           let inicio = h1 * 60 + m1;
                                                           let fin = h2 * 60 + m2;
                                                           let diff = fin - inicio;
                                                           if (diff < 0) diff += 1440;
                                                            const updated = { ...formData, totalMin: String(diff), bloqueado: true };
                                                           try {
                                                             const response = await fetch('/api/planta/informes-operacionales', {
                                                               method: 'PATCH',
                                                               headers: { 'content-type': 'application/json' },
                                                               body: JSON.stringify({ id: row.id, updates: updated }),
                                                             });
                                                             const result = await response.json().catch(() => ({}));
                                                             if (!response.ok) {
                                                               setErrorValidacion(result.error || `No se pudieron guardar los cambios (HTTP ${response.status}).`);
                                                               return;
                                                             }
                                                             setInformesOperacionalesLocal((prev) => prev.map((item: any) =>
                                                               String(item.id) === String(row.id) ? result.item : item
                                                             ));
                                                           } catch (error) {
                                                             console.error('[PLANTA] Failed to save operational report', error);
                                                             setErrorValidacion('No se pudieron guardar los cambios por un error de conexión.');
                                                             return;
                                                           }
                                                           const previousOrder = ordenesTrabajo.find((o: any) =>
                                                             String(o.orden ?? '').trim() === String(row.orden ?? '').trim() &&
                                                             String(o.fechaOrden ?? '') === String(row.fecha ?? '')
                                                           );
                                                           const hasUpdatedOrder = Boolean(updated.orden && String(updated.orden).trim());
                                                           const updatedOrder = hasUpdatedOrder
                                                             ? ordenesTrabajo.find((o: any) =>
                                                               String(o.orden ?? '').trim() === String(updated.orden).trim() &&
                                                               String(o.fechaOrden ?? '') === String(updated.fecha ?? '')
                                                             )
                                                             : undefined;

                                                           if (!hasUpdatedOrder) {
                                                             if (previousOrder) ordenesTrabajoStore.removeItem(String(previousOrder.id));
                                                           } else {
                                                             if (previousOrder && updatedOrder && String(previousOrder.id) !== String(updatedOrder.id)) {
                                                               ordenesTrabajoStore.removeItem(String(previousOrder.id));
                                                             }
                                                             const existingOrder = updatedOrder || previousOrder;
                                                             const fechaOrden = updated.fecha || format(new Date(), 'yyyy-MM-dd');
                                                             setOrdenesTrabajo(prev => {
                                                               const nextOrder = {
                                                                 ...(existingOrder || {
                                                                   id: Date.now(),
                                                                   solicitante: '',
                                                                   aviso: '',
                                                                   inicioMtto: '',
                                                                   finMtto: '',
                                                                   mtto: '',
                                                                   mttoEsp: '',
                                                                   descripcionFalla: '',
                                                                   descripcionAccion: '',
                                                                   bloqueado: false,
                                                                 }),
                                                                 fechaOrden,
                                                                 orden: updated.orden,
                                                                 fechaEmision: updated.fecha || existingOrder?.fechaEmision || fechaOrden,
                                                                 semana: updated.semana || existingOrder?.semana || '',
                                                                 turno: updated.turno || existingOrder?.turno || 'DIURNO',
                                                                 linea: updated.linea || existingOrder?.linea || 'Línea 1',
                                                                 maquina: updated.equipo || existingOrder?.maquina || '',
                                                                 fechaParada: updated.fecha || existingOrder?.fechaParada || fechaOrden,
                                                                 inicioParada: updated.inicioParada || existingOrder?.inicioParada || '',
                                                                 finParada: updated.finParada || existingOrder?.finParada || '',
                                                                 tMtto: updated.totalMin || existingOrder?.tMtto || '',
                                                                 tipoParada: updated.tipoParada || existingOrder?.tipoParada || 'PROGRAMADA',
                                                                 falla: updated.falla || existingOrder?.falla || '',
                                                                 observaciones: updated.observaciones || existingOrder?.observaciones || '',
                                                                 usuario: user?.name || existingOrder?.usuario || '',
                                                               };
                                                               const existingIndex = prev.findIndex((o: any) =>
                                                                 existingOrder && String(o.id) === String(existingOrder.id)
                                                               );
                                                               if (existingIndex < 0) return [...prev, nextOrder];
                                                               return prev.map((o: any, index: number) => index === existingIndex ? nextOrder : o);
                                                             });
                                                           }
                                                            setEditingId(null);
                                                           setEditForm({});
                                                           setErrorValidacion('');
                                                           }}><Check className="h-3.5 w-3.5" /></Button>
                                                           {(user?.id === 'alex.mds' || user?.id === 'maria.mds') && (
                                                             <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600 hover:text-red-700" onClick={() => { setEditingId(null); setEditForm({}); setErrorValidacion(''); }}><X className="h-3.5 w-3.5" /></Button>
                                                           )}
                                                          {user?.id !== 'alex.mds' && user?.id !== 'maria.mds' && (
                                                             <Button size="icon" variant="ghost" className="h-7 w-7 text-slate-500 hover:text-slate-700" onClick={() => { setEditingId(null); setEditForm({}); setErrorValidacion(''); }}><X className="h-3.5 w-3.5" /></Button>
                                                           )}
                                                      </>
                                                    )}
                                                  </TableCell>
                                              </>
                                            ) : (
                                              <>
                                                 <TableCell className="px-2 py-2 text-[11px] font-medium text-slate-700 whitespace-nowrap">{formatearFecha(row.fecha)}</TableCell>
                                                <TableCell className="px-2 py-2 text-[11px] font-medium text-slate-500 text-center"><LocalizedText text={"Sem"} /> {row.semana}</TableCell>
                                                <TableCell className="px-2 py-2 text-[11px] font-bold uppercase text-slate-600 text-center">{row.turno}</TableCell>
                                                <TableCell className="px-2 py-2 text-[11px] font-semibold text-slate-800 whitespace-nowrap">{row.operador}</TableCell>
                                                <TableCell className="px-2 py-2 text-[11px] font-bold text-slate-900 whitespace-nowrap">{row.linea}</TableCell>
                                                <TableCell className="px-2 py-2 text-[11px] text-slate-700 whitespace-nowrap">{row.equipo}</TableCell>
                                                <TableCell className="px-2 py-2 text-[11px] text-slate-700 whitespace-nowrap">{row.tipoParada}</TableCell>
                                                  <TableCell className="px-2 py-2 text-[11px] text-slate-600 text-center tabular-nums whitespace-nowrap">{normalizarHora(row.inicioParada)}</TableCell>
                                                  <TableCell className="px-2 py-2 text-[11px] text-slate-600 text-center tabular-nums whitespace-nowrap">{normalizarHora(row.finParada)}</TableCell>
                                                  <TableCell className="px-2 py-2 text-[11px] font-bold text-slate-800 text-center tabular-nums whitespace-nowrap">{row.totalMin} <LocalizedText text={"min"} /></TableCell>
                                                 <TableCell className="px-2 py-2 max-w-[180px] whitespace-pre-wrap break-words text-[11px] text-slate-600 [overflow-wrap:anywhere]" title={row.falla}>{row.falla}</TableCell>
                                                 <TableCell className="px-2 py-2 text-[11px] font-mono text-slate-600 whitespace-nowrap">
                                                   {row.orden}
                                                   {row.bloqueado !== false && (
                                                     <span className="ml-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-black uppercase text-[8px] tracking-widest">
                                                       <CheckCircle2 className="h-2.5 w-2.5" /><LocalizedText text={"COMPLETADO"} />
                                                     </span>
                                                   )}
                                                     {row.bloqueado === false && (user?.id === 'prodt.mds' || user?.id === 'enf.mds' || user?.id === 'etq.mds' || user?.id === 'prodts.mds' || user?.id === 'prodt1.mds' || user?.id === 'prodt2.mds') && (
                                                     <span className="ml-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 font-black uppercase text-[8px] tracking-widest">
                                                       <LocalizedText text={"Pendiente"} />
                                                     </span>
                                                   )}
                                                 </TableCell>
                                                  <TableCell className="px-2 py-2 text-[11px] text-slate-500 max-w-[200px] truncate" title={row.observaciones}>{row.observaciones}</TableCell>
                                                  {(user?.id === 'alex.mds' || user?.id === 'maria.mds') && (
                                                    <TableCell className="px-2 py-2 text-[11px] text-slate-700 whitespace-nowrap">{row.usuario || ''}</TableCell>
                                                  )}
                                                    <TableCell className="px-2 py-2 flex items-center gap-1">
                                                       {row.bloqueado !== false && (user?.id === 'alex.mds' || user?.id === 'maria.mds') && (
                                                        <Tooltip>
                                                          <TooltipTrigger asChild>
                                                            <Button size="icon" variant="ghost" className="h-7 w-7 text-orange-600 hover:text-orange-700" type="button" onClick={() => handleReactivarInforme(row)}>
                                                              <RefreshCw className="h-3.5 w-3.5" />
                                                            </Button>
                                                          </TooltipTrigger>
                                                          <TooltipContent>
                                                            <span className="text-xs font-black uppercase text-slate-800"><LocalizedText text={"Pasar a Pendiente"} /></span>
                                                          </TooltipContent>
                                                        </Tooltip>
                                                      )}
                                                         {row.bloqueado !== false && (user?.id === 'alex.mds' || user?.id === 'maria.mds') && (
                                                          <>
                                                            <Button size="icon" variant="ghost" className="h-7 w-7 text-blue-600 hover:text-blue-700" onClick={() => handleReactivarInforme(row)}><Pencil className="h-3.5 w-3.5" /></Button>
                                                            {(user?.id === 'alex.mds' || user?.id === 'maria.mds') && (
                                                              <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600 hover:text-red-700" onClick={() => {
                                                                if (window.confirm('¿Eliminar este registro?')) {
                                                                  removeInformeOperacional(row.id);
                                                                  if (row.orden && String(row.orden).trim() !== '') {
                                                                    const ordenAEliminar = ordenesTrabajo.find((o: any) => o.orden === row.orden && o.fechaOrden === row.fecha);
                                                                    if (ordenAEliminar) {
                                                                      ordenesTrabajoStore.removeItem(ordenAEliminar.id);
                                                                    }
                                                                  }
                                                                  setEditingId(null);
                                                                  setEditForm({});
                                                                }
                                                              }}><Trash2 className="h-3.5 w-3.5" /></Button>
                                                          )}
                                                        </>
                                                      )}
                                                    </TableCell>
                                              </>
                                            )}
                                          </TableRow>
                                       ))}
                                        {informesOperacionales.filter((r) => {
                                          const matchLine = paradaFiltroLinea === 'all' || r.linea === paradaFiltroLinea;
                                          const matchDate = !paradaFiltroFecha || r.fecha === paradaFiltroFecha;
                                          return matchLine && matchDate;
                                        }).length === 0 && (
                                        <TableRow>
                                           <TableCell colSpan={(user?.id === 'alex.mds' || user?.id === 'maria.mds') ? 16 : 15} className="text-center py-10 text-slate-400 font-bold uppercase text-[11px] tracking-wider">
                                             <LocalizedText text={"Sin registros para el filtro seleccionado"} />
                                           </TableCell>
                                        </TableRow>
                                      )}
                                          </TableBody>
                                         </Table>
                                      </div>
                                   </div>
                                </div>
                              )}
                              {paradasSubTab === 'ordenes-trabajo' && (
                                <div className="flex flex-col h-full gap-3">
                                  <div className="flex flex-wrap items-center gap-3 no-print pointer-events-auto">
                                    <Select value={ordenFiltroLinea} onValueChange={setOrdenFiltroLinea}>
                                      <SelectTrigger className="h-9 w-44 text-[10px] font-bold uppercase tracking-wider rounded-lg border-slate-200">
                                        <SelectValue placeholder={translate("Todas las líneas")} />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="all"><LocalizedText text={"Todas las líneas"} /></SelectItem>
                                        {LINES.map((l) => (
                                          <SelectItem key={l} value={l}>{l}</SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                    <Input
                                      value={ordenBusqueda}
                                      onChange={(e) => setOrdenBusqueda(e.target.value)}
                                      placeholder={translate("Buscar orden, solicitante, falla, máquina...")}
                                      className="h-9 text-[11px] w-72"
                                    />
                                    {ordenBusqueda && (
                                      <button onClick={() => setOrdenBusqueda('')} className="h-9 px-3 rounded-lg text-[10px] font-bold uppercase tracking-wider text-slate-500 hover:bg-slate-100"><LocalizedText text={"Limpiar"} /></button>
                                    )}
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-auto">
                                        {filteredWorkOrders.length} <LocalizedText text={"registros"} />
                                    </span>
                                    <Button
                                      type="button"
                                      onClick={() => void generateWorkOrdersPdf()}
                                      disabled={ordenesLoading || workOrdersPdfStatus === 'generating' || filteredWorkOrders.length === 0}
                                      className="h-9 shrink-0 rounded-lg bg-slate-800 px-3 text-[10px] font-black uppercase tracking-wider text-white hover:bg-slate-900 disabled:opacity-50"
                                    >
                                      <FileDown className="mr-1.5 h-3.5 w-3.5" />
                                      {workOrdersPdfStatus === 'generating' ? 'Generando…' : 'PDF'}
                                    </Button>
                                    <Button
                                      type="button"
                                      onClick={() => void generateWorkOrdersPdf('summary')}
                                      disabled={ordenesLoading || workOrdersPdfStatus === 'generating' || filteredWorkOrders.length === 0}
                                      className="h-9 shrink-0 rounded-lg bg-blue-700 px-3 text-[10px] font-black uppercase tracking-wider text-white hover:bg-blue-800 disabled:opacity-50"
                                    >
                                      <FileDown className="mr-1.5 h-3.5 w-3.5" />
                                      {workOrdersPdfStatus === 'generating' ? 'Generando…' : 'PDF resumen'}
                                    </Button>
                                    {workOrdersPdfStatus === 'error' && (
                                      <span role="alert" className="text-[10px] font-bold text-red-600">
                                        <LocalizedText text={"No se pudo generar el PDF."} />
                                      </span>
                                    )}
                                  </div>
                                  <div className="rounded-lg border border-slate-200 overflow-auto max-h-[62vh] tabla-ordenes-scroll overscroll-contain pointer-events-auto" style={{ scrollBehavior: 'smooth' }}>
                                       <Table className={cn("min-w-[2200px] w-max", activeModuleReadOnly && "pointer-events-none")}>
                                     <TableHeader className="sticky top-0 z-30">
                                         <TableRow className="bg-[#1a3d6b] hover:bg-[#1a3d6b] text-white border-none">
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2 sticky left-0 z-40 bg-[#1a3d6b]"><LocalizedText text={"I-FECHA"} /></TableHead>
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2 sticky left-[72px] z-40 bg-[#1a3d6b]"><LocalizedText text={"ORDEN"} /></TableHead>
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"F-FECHA"} /></TableHead>
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"SEM"} /></TableHead>
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"TURNO"} /></TableHead>
                                            <TableHead className="w-[90px] min-w-[90px] max-w-[90px] whitespace-normal text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"SOLICITANTE"} /></TableHead>
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2 sticky left-[150px] z-40 bg-[#1a3d6b]"><LocalizedText text={"LÍNEA"} /></TableHead>
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"AVISO"} /></TableHead>
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"MÁQUINA"} /></TableHead>
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"I-PARADA"} /></TableHead>
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2 text-center"><LocalizedText text={"I-MTTO"} /></TableHead>
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2 text-center"><LocalizedText text={"F-MTTO"} /></TableHead>
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"F-PARADA"} /></TableHead>
                                            <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2 text-center"><LocalizedText text={"T-MTTO"} /></TableHead>
                                             <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"T-PARADA"} /></TableHead>
                                              <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"MTTO"} /></TableHead>
                                              <TableHead className="w-[180px] min-w-[180px] max-w-[180px] text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"FALLA"} /></TableHead>
                                              <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"MTTO / ESP"} /></TableHead>
                                              <TableHead className="w-[180px] min-w-[180px] max-w-[180px] text-white font-black text-[9px] uppercase tracking-wider h-10 px-2 whitespace-normal"><LocalizedText text={"DESCRIPCIÓN DE LA FALLA POR EL SOLICITANTE"} /></TableHead>
                                               <TableHead className="w-[180px] min-w-[180px] max-w-[180px] text-white font-black text-[9px] uppercase tracking-wider h-10 px-2 whitespace-normal"><LocalizedText text={"DESCRIPCIÓN DE LA ACCIÓN DE MANTENIMIENTO"} /></TableHead>
                                               <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"OBSERVACIONES"} /></TableHead>
                                                {(user?.id === 'alex.mds' || user?.id === 'maria.mds') && (
                                                  <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2"><LocalizedText text={"Usuario"} /></TableHead>
                                                )}
                                                <TableHead className="text-white font-black text-[9px] uppercase tracking-wider h-10 px-2 w-16"><LocalizedText text={"Acciones"} /></TableHead>
                                            </TableRow>
                                       </TableHeader>
                                         <TableBody>
                                            {filteredWorkOrders.map((row) => (
                                                 <OrdenTrabajoRow
                                                   key={row.id}
                                                   row={row}
                                                   editingRows={editingRows}
                                                   setEditingRows={setEditingRows}
                                                   setFilasNoEditables={setFilasNoEditables}
                                                   errorValidacion={errorValidacion}
                                                   setErrorValidacion={setErrorValidacion}
                                                   isCicloDateBlocked={isCicloDateBlocked}
                                                   ordenesTrabajo={ordenesTrabajo}
                                                   setOrdenesTrabajo={setOrdenesTrabajo}
                                                   removeOrdenTrabajo={ordenesTrabajoStore.removeItem}
                                                   user={user}
                                                   canEditPendingOrders={isAdmin || getPermissionLevel(user.id, 'planta', 'line-stops.work-orders.edit-pending') === 'write'}
                                                   onChangeHora={onChangeHora}
                                                   tiempoTranscurrido={tiempoTranscurrido}
                                                   normalizarHora={normalizarHora}
                                                   formatearFecha={formatearFecha}
                                                 />
                                              ))}
                                           {filteredWorkOrders.length === 0 && (
                                              <TableRow>
                                                 <TableCell colSpan={(user?.id === 'alex.mds' || user?.id === 'maria.mds') ? 23 : 22} className="text-center py-10 text-slate-400 font-bold uppercase text-[11px] tracking-wider">
                                                  <LocalizedText text={"Sin registros para el filtro seleccionado"} />
                                                </TableCell>
                                              </TableRow>
                                            )}
                                         </TableBody>
                                         </Table>
                                      </div>
                                </div>
                              )}
                           </div>
                        </div>
                      )}
                         {activeTab === 'produccion' && (
                           <>
                               <div className="flex flex-col gap-2 mb-4 no-print">
                                 <div className="flex items-center justify-between gap-2">
                                   <div className="flex items-center gap-3">
                                     <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-10 border border-slate-200 pointer-events-auto">
                                        {['planificadas', 'producidas', 'inventarios'].map((subTab) => (
                                           <button
                                             key={subTab}
                                             onClick={() => setProduccionSubTab(subTab)}
                                             className={cn(
                                               "pointer-events-auto inline-flex items-center justify-center gap-2 h-8 px-5 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                               produccionSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                             )}
                                           >
                                             {subTab === 'planificadas' && <ClipboardList className="h-3.5 w-3.5" />}
                                             {subTab === 'planificadas' ? 'Planificadas' : subTab === 'producidas' ? 'Producidas' : 'Inventarios'}
                                             {subTab === 'producidas' && <CheckCircle2 className="h-3.5 w-3.5" />}
                                             {subTab === 'inventarios' && <Package className="h-3.5 w-3.5" />}
                                           </button>
                                         ))}
                                     </div>
                                   </div>
                                   <input
                                     type="date"
                                     value={produccionFecha ? format(produccionFecha, 'yyyy-MM-dd') : ''}
                                     onChange={(e) => {
                                       const raw = e.target.value;
                                       if (!raw) return;
                                       const [year, month, day] = raw.split('-').map(Number);
                                       const date = new Date(year, month - 1, day);
                                       setProduccionFecha(date);
                                     }}
                                     className="h-9 rounded-full border-slate-200 bg-white font-bold text-[10px] uppercase tracking-widest px-3 text-left pointer-events-auto"
                                    />
                                 </div>
                                </div>
                               {produccionSubTab === 'planificadas' && (
                                <div className="flex items-center gap-3 mb-4 no-print flex-wrap">
                                  <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-10 border border-slate-200 pointer-events-auto">
                                    {['porturno', 'diario'].map((subTab) => (
                                      <button
                                        key={subTab}
                                        onClick={() => setPlanificadasSubTab(subTab)}
                                        className={cn(
                                          "pointer-events-auto inline-flex items-center justify-center gap-2 h-8 px-5 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                          planificadasSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                        )}
                                      >
                                        {subTab === 'porturno' && <Clock className="h-3.5 w-3.5" />}
                                        {subTab === 'porturno' ? 'Por Turno' : 'Diario'}
                                        {subTab === 'diario' && <CalendarIcon className="h-3.5 w-3.5" />}
                                      </button>
                                    ))}
                                   </div>
                                 </div>
                               )}
                             {produccionSubTab === 'producidas' && (
                               <div className="flex items-center gap-3 mb-4 no-print">
                                 <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-10 border border-slate-200 pointer-events-auto">
                                   {['porturno', 'diarioa'].map((subTab) => (
                                     <button
                                       key={subTab}
                                       onClick={() => setProducidasSubTab(subTab)}
                                       className={cn(
                                         "pointer-events-auto inline-flex items-center justify-center gap-2 h-8 px-5 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                         producidasSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                       )}
                                     >
                                       {subTab === 'porturno' && <Clock className="h-3.5 w-3.5" />}
                                       {subTab === 'porturno' ? 'Por Turno' : 'Diaria'}
                                       {subTab === 'diarioa' && <CalendarIcon className="h-3.5 w-3.5" />}
                                     </button>
                                   ))}
                                 </div>
                               </div>
                             )}
                               {produccionSubTab === 'inventarios' && (
                                 <div className="flex items-center gap-3 mb-4 no-print">
                                   <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-10 border border-slate-200 pointer-events-auto">
                                     <span className="inline-flex items-center justify-center gap-2 h-8 px-5 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap text-slate-600">
                                       <Package className="h-3.5 w-3.5" />
                                       <LocalizedText text={"Inventarios"} />
                                     </span>
                                   </div>
                                 </div>
                               )}
                           <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                               <div className="flex-1 rounded-2xl bg-slate-50/50 border border-slate-100">
                                  {produccionSubTab === 'planificadas' && (
                                   planificadasSubTab === 'porturno' ? (
                                     <div className="flex flex-col gap-3 h-full">
                                       <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-10 border border-slate-200 self-start pointer-events-auto">
                                         {['diurno', 'nocturno'].map((subTab) => (
                                           <button
                                             key={subTab}
                                             onClick={() => setPlanificadasTurnoSubTab(subTab)}
                                             className={cn(
                                               "pointer-events-auto inline-flex items-center justify-center gap-2 h-8 px-5 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                               planificadasTurnoSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                             )}
                                           >
                                             {subTab === 'diurno' && <Sun className="h-3.5 w-3.5" />}
                                             {subTab === 'diurno' ? 'Diurno' : 'Nocturno'}
                                             {subTab === 'nocturno' && <Moon className="h-3.5 w-3.5" />}
                                           </button>
                                         ))}
                                       </div>
                                         {planificadasTurnoSubTab === 'diurno' && (
                                           <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
                                             <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-100">
                                               <div className="w-2 h-2 rounded-full bg-sky-500" />
                                               <h4 className="font-black text-[10px] uppercase tracking-widest text-slate-700">
                                                 <LocalizedText text={"Diurno - Planificadas"} />
                                               </h4>
                                             </div>
                                              <div className="p-4">
                                                <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto pointer-events-auto">
                                                  <PlanificadasPorDiaTable datosPorDia={planificadasPorDia} fecha={produccionFecha || new Date()} turno="diurno" />
                                                </div>
                                              </div>
                                           </div>
                                         )}
                                          {planificadasTurnoSubTab === 'nocturno' && (
                                            <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
                                              <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-100">
                                                <div className="w-2 h-2 rounded-full bg-sky-500" />
                                                <h4 className="font-black text-[10px] uppercase tracking-widest text-slate-700">
                                                  <LocalizedText text={"Nocturno - Planificadas"} />
                                                </h4>
                                              </div>
                                              <div className="p-4">
                                                <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto pointer-events-auto">
                                                  <PlanificadasPorDiaTable datosPorDia={planificadasPorDia} fecha={produccionFecha || new Date()} turno="nocturno" />
                                                </div>
                                              </div>
                                            </div>
                                          )}
                                     </div>
                                    ) : (
                                         <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
                                           <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-100">
                                             <div className="w-2 h-2 rounded-full bg-sky-500" />
                                             <h4 className="font-black text-[10px] uppercase tracking-widest text-slate-700">
                                               <LocalizedText text={"Diario - Planificadas"} />
                                             </h4>
                                           </div>
                                            <div className="p-4">
                                              <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto pointer-events-auto">
                                                <PlanificadasPorDiaTable datosPorDia={planificadasPorDia} fecha={produccionFecha || new Date()} turno="diario" />
                                              </div>
                                            </div>
                                          </div>
                                     )
                                  )}
                                    {produccionSubTab === 'producidas' && (
                                      producidasSubTab === 'porturno' ? (
                                        <div className="flex flex-col gap-3 h-full">
                                          <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-10 border border-slate-200 self-start pointer-events-auto">
                                            {['diurno', 'nocturno'].map((subTab) => (
                                              <button
                                                key={subTab}
                                                onClick={() => setProducidasTurnoSubTab(subTab)}
                                                className={cn(
                                                  "pointer-events-auto inline-flex items-center justify-center gap-2 h-8 px-5 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                                  producidasTurnoSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                                )}
                                              >
                                                {subTab === 'diurno' && <Sun className="h-3.5 w-3.5" />}
                                                {subTab === 'diurno' ? 'Diurno' : 'Nocturno'}
                                                {subTab === 'nocturno' && <Moon className="h-3.5 w-3.5" />}
                                              </button>
                                            ))}
                                          </div>
                                             {producidasTurnoSubTab === 'diurno' && (
                                                <ProducidasTable titulo="Diurno - Producidas" value={producidasDiurno} onChange={setProducidasDiurno} readOnly={user?.id === 'prodtj.mds' || user?.id === 'prodtg.mds'} />
                                             )}
                                             {producidasTurnoSubTab === 'nocturno' && (
                                                <ProducidasTable titulo="Nocturno - Producidas" value={producidasNocturno} onChange={setProducidasNocturno} readOnly={user?.id === 'prodtj.mds' || user?.id === 'prodtg.mds'} />
                                             )}
                                         </div>
                                       ) : (
                                          <ProducidasTable titulo="Diaria - Producidas" value={sumarTablas(producidasDiurno, producidasNocturno)} readOnly />
                                       )
                                      )}
                                    {produccionSubTab === 'inventarios' && (
                                      <div className="flex flex-col items-center justify-center h-full text-slate-400 uppercase font-black text-sm tracking-widest border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
                                        <Package className="h-12 w-12 mb-4 opacity-20" />
                                        <LocalizedText text={"Inventarios en Desarrollo"} />
                                      </div>
                                    )}
                                </div>
                              </div>
                            </>
                          )}
                         {activeTab === 'reporte' && (
                          <>
                             <div className="flex items-center justify-between gap-2 mb-4 no-print">
                               <div className="flex items-center gap-3">
                                  <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-10 border border-slate-200 pointer-events-auto">
                                       {['diario', 'por-turno', 'resumen', 'tendencias'].map((subTab) => (
                                      <button
                                        key={subTab}
                                        onClick={() => setReporteSubTab(subTab)}
                                        className={cn(
                                          "pointer-events-auto inline-flex items-center justify-center gap-2 h-8 px-5 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                          reporteSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                        )}
                                      >
                                        {subTab === 'diario' && <CalendarIcon className="h-3.5 w-3.5" />}
                                         {subTab === 'diario' ? 'Diario' : subTab === 'por-turno' ? 'Por Turno' : subTab === 'resumen' ? 'Resumen' : 'Tendencias'}
                                        {subTab === 'por-turno' && <Clock className="h-3.5 w-3.5" />}
                                      </button>
                                    ))}
                                 </div>
                               </div>
                                 {(reporteSubTab === 'diario' || reporteSubTab === 'por-turno') && (
                                 <div className="flex items-center">
                                   <input
                                     type="date"
                                     value={reporteDiarioFecha ? format(reporteDiarioFecha, 'yyyy-MM-dd') : ''}
                                     onChange={(e) => {
                                       const raw = e.target.value;
                                       if (!raw) return;
                                       const [year, month, day] = raw.split('-').map(Number);
                                       const date = new Date(year, month - 1, day);
                                       setReporteDiarioFecha(date);
                                     }}
                                     className="h-9 rounded-full border-slate-200 bg-white font-bold text-[10px] uppercase tracking-widest px-3 text-left pointer-events-auto"
                                   />
                                 </div>
                               )}
                              </div>
                            {reporteSubTab === 'tendencias' && (
                               <div role="tablist" aria-label={translate("Subsecciones de tendencias")} className="mb-3 flex items-center gap-2">
                                 <button
                                   type="button"
                                   role="tab"
                                   aria-selected={reporteTendenciasSubTab === 'alcance'}
                                   onClick={() => setReporteTendenciasSubTab('alcance')}
                                   className={cn(
                                     "pointer-events-auto inline-flex h-8 items-center justify-center rounded-full px-5 text-[10px] font-bold uppercase tracking-widest",
                                     reporteTendenciasSubTab === 'alcance' ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                   )}
                                 >
                                   <LocalizedText text={"Alcance"} />
                                 </button>
                                 <button
                                   type="button"
                                   role="tab"
                                   aria-selected={reporteTendenciasSubTab === 'paradas'}
                                   onClick={() => setReporteTendenciasSubTab('paradas')}
                                   className={cn(
                                     "pointer-events-auto inline-flex h-8 items-center justify-center rounded-full px-5 text-[10px] font-bold uppercase tracking-widest",
                                     reporteTendenciasSubTab === 'paradas' ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                   )}
                                 >
                                   <LocalizedText text={"Paradas"} />
                                 </button>
                               </div>
                            )}
                            <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                                <div className="flex-1 rounded-2xl bg-slate-50/50 border border-slate-100">
                                     {reporteSubTab === 'diario' && (
                                       <div className="flex flex-col gap-3">
                                         <ReporteTurnoTabla 
                                           informesOperacionales={allInformesOperacionales}
                                           tasks={tasks}
                                           realProduction={realProduction}
                                           lineSpeeds={lineSpeeds}
                                           lineSpeedHistory={lineSpeedHistory}
                                           turno="DIARIO"
                                           fecha={reporteDiarioFecha}
                                            planificadasPorDia={reportePlanificadasPorDia}
                                            ordenes={allOrdenesTrabajo}
                                            velocidadesDt={velocidadesDt}
                                           hrsPagadasDia={(() => { const a = hrsPagadasDt.td; const b = hrsPagadasDt.tn; return a.map((v, idx) => String((Number(v) || 0) + (Number(b[idx]) || 0))); })()}
                                           hrsProgramadasDia={(() => { const a = hrsProgramadasDt.td; const b = hrsProgramadasDt.tn; return a.map((v, idx) => String((Number(v) || 0) + (Number(b[idx]) || 0))); })()}
                                           allTasks={allTasks}
                                           ordenesSap={allOrdenesSap}
                                         />
                                        {(() => {
                                               const row = calcularTotalesDiario(allInformesOperacionales, tasks, realProduction, lineSpeeds, reporteDiarioFecha, reportePlanificadasPorDia, allOrdenesTrabajo, undefined, allOrdenesSap, 'DIARIO', lineSpeedHistory);
                                          const totalPlanificado = (Number(row.totalPlanificadoTD) || 0) + (Number(row.totalPlanificadoTN) || 0);
                                          const totalAlcance = (Number(row.totalAlcanceTD) || 0) + (Number(row.totalAlcanceTN) || 0);
                                          const cumplimientoTotal = totalPlanificado > 0
                                            ? `${((totalAlcance / totalPlanificado) * 100).toFixed(2).replace('.', ',')}%`
                                            : '0,00%';
                                          return (
                                            <div className="border border-slate-200 rounded-[2.5rem] bg-slate-50/30 overflow-visible">
                                              <div className="p-4">
                                                <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto pointer-events-auto">
                                                  <table className="w-full border-collapse text-center" style={{ minWidth: 700 }}>
                                                    <thead>
                                                      <tr className="bg-slate-100">
                                                        <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Planificado"} /></th>
                                                        <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Alcance"} /></th>
                                                        <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"% Cumplimiento"} /></th>
                                                        <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200"><LocalizedText text={"Disponibilidad total"} /></th>
                                                      </tr>
                                                    </thead>
                                                    <tbody>
                                                      <tr className="even:bg-slate-50/60">
                                                        <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(totalPlanificado)}</td>
                                                        <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(totalAlcance)}</td>
                                                        <td style={getCumplimientoCellStyle(totalAlcance, totalPlanificado)} className="planta-cumplimiento-cell px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{cumplimientoTotal}</td>
                                                        <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.disponibilidadPorAveria)}</td>
                                                      </tr>
                                                    </tbody>
                                                  </table>
                                                </div>
                                              </div>
                                             </div>
                                           );
                                        })()}
                                        <div className="mt-3">
                                                 <TablaResumenPorLinea 
                                                   informesOperacionales={allInformesOperacionales}
                                                   tasks={tasks}
                                                   realProduction={realProduction}
                                                   lineSpeeds={lineSpeeds}
                                                   lineSpeedHistory={lineSpeedHistory}
                                                   fecha={reporteDiarioFecha}
                                                   planificadasPorDia={reportePlanificadasPorDia}
                                                   ordenes={allOrdenesTrabajo}
                                                  ordenesSap={allOrdenesSap}/>
                                        </div>
                                        <div className="mt-3">
                                          <div className="border border-slate-200 rounded-[2.5rem] bg-slate-50/30 overflow-visible">
                                            <div className="p-4">
                                              <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto pointer-events-auto">
                                                <table className="w-full border-collapse text-center" style={{ minWidth: 1400 }}>
                                                  <thead>
                                                    <tr className="bg-slate-100">
                                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 w-36 text-left"><LocalizedText text={"Línea"} /></th>
                                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200 min-w-[80px]"><LocalizedText text={"Observaciones"} /></th>
                                                    </tr>
                                                  </thead>
                                                  <tbody>
                                                    {[1,2,3,4,5,6,7].map((linea) => (
                                                      <tr key={linea} className={linea % 2 === 0 ? 'even:bg-slate-50/60' : ''}>
                                                        <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 text-left" style={{ minWidth: '2cm' }}><LocalizedText text={"Línea"} /> {linea}</td>
                                                        <td className="px-2 py-1 border-b border-slate-100 text-left">
                                                          <input
                                                            type="text"
                                                            disabled={activeModuleReadOnly}
                                                            className="w-full bg-transparent text-[10px] text-slate-700 outline-none focus:bg-slate-50 rounded px-1 py-0.5"
                                                            placeholder={translate("Sin observaciones")}
                                                          />
                                                        </td>
                                                      </tr>
                                                    ))}
                                                  </tbody>
                                                </table>
                                              </div>
                                            </div>
                                          </div>
                                        </div>
                                     </div>
                                     )}
                                    {reporteSubTab === 'por-turno' && (
                                    <div className="flex flex-col gap-3 h-full">
                                      <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-10 border border-slate-200 self-start pointer-events-auto">
                                         {(['diurno', 'nocturno'] as const).map((subTab) => (
                                           <button
                                             key={subTab}
                                             onClick={() => setTurnoSubTab(subTab)}
                                            className={cn(
                                              "pointer-events-auto inline-flex items-center justify-center gap-2 h-8 px-5 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                              turnoSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                            )}
                                          >
                                            {subTab === 'diurno' ? 'Diurno' : 'Nocturno'}
                                          </button>
                                        ))}
                                      </div>
                                        {turnoSubTab === 'diurno' && (
                                          <>
                                               <ReporteTurnoTabla 
                                                 informesOperacionales={allInformesOperacionales}
                                                 tasks={tasks}
                                                 realProduction={realProduction}
                                                 lineSpeeds={lineSpeeds}
                                                 lineSpeedHistory={lineSpeedHistory}
                                                 turno="DIURNO"
                                                 fecha={reporteDiarioFecha}
                                                  planificadasPorDia={reportePlanificadasPorDia}
                                                  ordenes={allOrdenesTrabajo}
                                                  velocidadesDt={velocidadesDt}
                                                  hrsPagadasDia={hrsPagadasDt.td}
                                                  hrsProgramadasDia={hrsProgramadasDt.td}
                                                  allTasks={allTasks}
                                                  ordenesSap={allOrdenesSap}
                                               />
                                            <div className="mt-3">
                                                 <TablaResumenPorLinea 
                                                   informesOperacionales={allInformesOperacionales}
                                                   tasks={tasks}
                                                   realProduction={realProduction}
                                                   lineSpeeds={lineSpeeds}
                                                   lineSpeedHistory={lineSpeedHistory}
                                                   fecha={reporteDiarioFecha}
                                                   planificadasPorDia={reportePlanificadasPorDia}
                                                   ordenes={allOrdenesTrabajo}
                                                  ordenesSap={allOrdenesSap}/>
                                           </div>
                                           <div className="mt-3">
                                              <div className="border border-slate-200 rounded-[2.5rem] bg-slate-50/30 overflow-visible">
                                                <div className="p-4">
                                                  <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto pointer-events-auto">
                                                    <table className="w-full border-collapse text-center" style={{ minWidth: 1400 }}>
                                                      <thead>
                                                        <tr className="bg-slate-100">
                                                          <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 w-36 text-left"><LocalizedText text={"Línea"} /></th>
                                                          <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200 min-w-[80px]"><LocalizedText text={"Observaciones"} /></th>
                                                        </tr>
                                                      </thead>
                                                      <tbody>
                                                        {[1,2,3,4,5,6,7].map((linea) => (
                                                          <tr key={linea} className={linea % 2 === 0 ? 'even:bg-slate-50/60' : ''}>
                                                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 text-left"><LocalizedText text={"Línea"} /> {linea}</td>
                                                            <td className="px-2 py-1 border-b border-slate-100 text-left">
                                                              <input
                                                                type="text"
                                                                disabled={activeModuleReadOnly}
                                                                className="w-full bg-transparent text-[10px] text-slate-700 outline-none focus:bg-slate-50 rounded px-1 py-0.5"
                                                                placeholder={translate("Sin observaciones")}
                                                              />
                                                            </td>
                                                          </tr>
                                                        ))}
                                                      </tbody>
                                                    </table>
                                                  </div>
                                                </div>
                                              </div>
                                            </div>
                                           </>
                                        )}
                                        {turnoSubTab === 'nocturno' && (
                                          <>
                                              <ReporteTurnoTabla 
                                                informesOperacionales={allInformesOperacionales}
                                                tasks={tasks}
                                                realProduction={realProduction}
                                                lineSpeeds={lineSpeeds}
                                                lineSpeedHistory={lineSpeedHistory}
                                                turno="NOCTURNO"
                                                fecha={reporteDiarioFecha}
                                                 planificadasPorDia={reportePlanificadasPorDia}
                                                 ordenes={allOrdenesTrabajo}
                                                 velocidadesDt={velocidadesDt}
                                                 hrsPagadasDia={hrsPagadasDt.tn}
                                                 hrsProgramadasDia={hrsProgramadasDt.tn}
                                                 allTasks={allTasks}
                                                 ordenesSap={allOrdenesSap}
                                               />
                                            <div className="mt-3">
                                                 <TablaResumenPorLinea 
                                                   informesOperacionales={allInformesOperacionales}
                                                   tasks={tasks}
                                                   realProduction={realProduction}
                                                   lineSpeeds={lineSpeeds}
                                                   lineSpeedHistory={lineSpeedHistory}
                                                   fecha={reporteDiarioFecha}
                                                   planificadasPorDia={reportePlanificadasPorDia}
                                                   ordenes={allOrdenesTrabajo}
                                                  ordenesSap={allOrdenesSap}/>
                                           </div>
                                           <div className="mt-3">
                                              <div className="border border-slate-200 rounded-[2.5rem] bg-slate-50/30 overflow-visible">
                                                <div className="p-4">
                                                  <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto pointer-events-auto">
                                                    <table className="w-full border-collapse text-center" style={{ minWidth: 1400 }}>
                                                      <thead>
                                                        <tr className="bg-slate-100">
                                                          <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 w-36 text-left"><LocalizedText text={"Línea"} /></th>
                                                          <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200 min-w-[80px]"><LocalizedText text={"Observaciones"} /></th>
                                                        </tr>
                                                      </thead>
                                                      <tbody>
                                                        {[1,2,3,4,5,6,7].map((linea) => (
                                                          <tr key={linea} className={linea % 2 === 0 ? 'even:bg-slate-50/60' : ''}>
                                                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 text-left"><LocalizedText text={"Línea"} /> {linea}</td>
                                                            <td className="px-2 py-1 border-b border-slate-100 text-left">
                                                              <input
                                                                type="text"
                                                                disabled={activeModuleReadOnly}
                                                                className="w-full bg-transparent text-[10px] text-slate-700 outline-none focus:bg-slate-50 rounded px-1 py-0.5"
                                                                placeholder={translate("Sin observaciones")}
                                                              />
                                                            </td>
                                                          </tr>
                                                        ))}
                                                      </tbody>
                                                    </table>
                                                  </div>
                                                </div>
                                              </div>
                                            </div>
                                           </>
                                         )}
                                      </div>
                                     )}
                                     {reporteSubTab === 'resumen' && (
                                       <PlantaReporteResumen
                                         tasks={allTasks}
                                         lineSpeeds={lineSpeeds}
                                         lineSpeedHistory={lineSpeedHistory}
                                         ordenesSap={allOrdenesSap}
                                         loadResumenParadas={loadResumenParadas}
                                         loadParadasDetalle={loadParadasDetallePeriodo}
                                         isLoading={!reporteDataLoaded}
                                       />
                                     )}
                                     {reporteSubTab === 'tendencias' && (
                                       <PlantaReporteTendencias
                                         ordenesSap={allOrdenesSap}
                                         tasks={reporteTasks}
                                         informesOperacionales={allInformesOperacionales}
                                         subseccion={reporteTendenciasSubTab}
                                       />
                                     )}
                               </div>
                            </div>
                          </>
                        )}
                         {activeTab === 'resumen-semanal' && (
                           <div className="flex-1 flex flex-col">
                             <div className="flex items-center gap-3 mb-4 no-print">
                               <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-10 border border-slate-200 pointer-events-auto">
                                 {['resumen', 'pt', 'tendencias'].map((subTab) => (
                                   <button
                                     key={subTab}
                                     onClick={() => setResumenSemanalSubTab(subTab)}
                                     className={cn(
                                       "pointer-events-auto inline-flex items-center justify-center gap-2 h-8 px-5 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                       resumenSemanalSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                     )}
                                   >
                                     {subTab === 'resumen' ? 'Semana' : subTab === 'pt' ? 'PT' : 'Tendencias'}
                                   </button>
                                 ))}
                               </div>
                               {resumenSemanalSubTab !== 'tendencias' && <div className="ml-auto pointer-events-auto">
                                 <Popover>
                                   <PopoverTrigger asChild>
                                     <button className="pointer-events-auto inline-flex items-center gap-2 h-9 pl-3 pr-4 rounded-full font-bold text-[10px] whitespace-nowrap flex-shrink-0 outline-none select-none border-0 bg-white text-slate-700 shadow-sm transition-none">
                                       <CalendarIcon className="h-3.5 w-3.5 text-primary" />
                                       <LocalizedText text={"Semana"} /> {getISOWeek(resumenSemanalWeekStartDate)}
                                     </button>
                                   </PopoverTrigger>
                                   <PopoverContent className="p-0 w-72" align="end">
                                     <div className="flex flex-col p-2">
                                       <div className="flex items-center justify-between mb-2">
                                         <button onClick={() => {
                                           const d = new Date(resumenSemanalWeekStartDate);
                                           d.setFullYear(d.getFullYear() - 1);
                                           setResumenSemanalWeekStartDate(d);
                                         }} className="h-7 px-2 text-[10px] font-bold bg-white border border-slate-200 rounded-md hover:bg-slate-50"><LocalizedText text={"← Año"} /></button>
                                         <span className="text-[11px] font-black text-slate-700">{resumenSemanalWeekStartDate.getFullYear()}</span>
                                         <button onClick={() => {
                                           const d = new Date(resumenSemanalWeekStartDate);
                                           d.setFullYear(d.getFullYear() + 1);
                                           setResumenSemanalWeekStartDate(d);
                                         }} className="h-7 px-2 text-[10px] font-bold bg-white border border-slate-200 rounded-md hover:bg-slate-50"><LocalizedText text={"Año →"} /></button>
                                       </div>
                                       <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                                         {weeksForYearResumen.map((week) => (
                                           <button
                                             key={week.isoWeek}
                                             onClick={() => setResumenSemanalWeekStartDate(week.start)}
                                             className={cn(
                                               "w-full text-left px-3 py-2 text-[11px] border-b border-slate-100 last:border-0 flex items-center justify-between",
                                               getISOWeek(resumenSemanalWeekStartDate) === week.isoWeek ? "bg-slate-800 text-white" : "hover:bg-slate-50"
                                             )}
                                           >
                                             <span className="font-bold"><LocalizedText text={"Sem"} /> {week.isoWeek}</span>
                                             <span className="text-[10px] opacity-70">{format(week.start, 'dd MMM', { locale: dateLocale })} - {format(week.end, 'dd MMM', { locale: dateLocale })}</span>
                                           </button>
                                         ))}
                                       </div>
                                     </div>
                                   </PopoverContent>
                                 </Popover>
                               </div>}
                             </div>
                             {resumenSemanalSubTab === 'tendencias' && (
                               <div className="mb-3 flex flex-wrap items-center gap-3 no-print">
                                 <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-500">
                                   <LocalizedText text={"Semana inicio"} />
                                   <input
                                     type="week"
                                     value={resumenSemanalTendenciasInicio}
                                     max={resumenSemanalTendenciasFin}
                                     onChange={(event) => {
                                       const semana = event.target.value;
                                       if (!semana) return;
                                       setResumenSemanalTendenciasInicio(semana);
                                       if (semana > resumenSemanalTendenciasFin) setResumenSemanalTendenciasFin(semana);
                                     }}
                                     className="pointer-events-auto h-9 rounded-full border border-slate-200 bg-white px-3 text-xs font-bold normal-case tracking-normal text-slate-700"
                                   />
                                 </label>
                                 <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-500">
                                   <LocalizedText text={"Semana final"} />
                                   <input
                                     type="week"
                                     value={resumenSemanalTendenciasFin}
                                     min={resumenSemanalTendenciasInicio}
                                     onChange={(event) => {
                                       const semana = event.target.value;
                                       if (!semana) return;
                                       setResumenSemanalTendenciasFin(semana);
                                       if (semana < resumenSemanalTendenciasInicio) setResumenSemanalTendenciasInicio(semana);
                                     }}
                                     className="pointer-events-auto h-9 rounded-full border border-slate-200 bg-white px-3 text-xs font-bold normal-case tracking-normal text-slate-700"
                                   />
                                 </label>
                               </div>
                             )}
                              {resumenSemanalSubTab === 'tendencias' && (
                                <div role="tablist" aria-label={translate("Subsecciones de tendencias semanales")} className="mb-3 flex items-center gap-2">
                                  {(['alcance', 'paradas'] as const).map((subTab) => (
                                    <button
                                      key={subTab}
                                      type="button"
                                      role="tab"
                                      aria-selected={resumenSemanalTendenciasSubTab === subTab}
                                      onClick={() => setResumenSemanalTendenciasSubTab(subTab)}
                                      className={cn(
                                        "pointer-events-auto inline-flex h-8 items-center justify-center rounded-full px-5 text-[10px] font-bold uppercase tracking-widest",
                                        resumenSemanalTendenciasSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                      )}
                                    >
                                      {subTab === 'alcance' ? 'Alcance' : 'Paradas'}
                                    </button>
                                  ))}
                                </div>
                              )}
                              <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                                {resumenSemanalSubTab === 'resumen' && (
                                  <div className="flex flex-col gap-3">
                                    <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                                      <LocalizedText text={"Semana"} /> {getISOWeek(resumenSemanalWeekStartDate)} · {format(resumenSemanalFechaInicio, 'dd/MM/yyyy')} <LocalizedText text={"al"} /> {format(addDays(resumenSemanalFechaInicio, 6), 'dd/MM/yyyy')}
                                    </div>
                                    <ReporteTurnoTabla
                                      informesOperacionales={allInformesOperacionales}
                                      tasks={reporteTasks}
                                      realProduction={realProduction}
                                      lineSpeeds={lineSpeeds}
                                      lineSpeedHistory={lineSpeedHistory}
                                      turno="DIARIO"
                                      fecha={resumenSemanalFechaInicio}
                                      semanaFechas={resumenSemanalWeekDates}
                                      planificadasPorDia={reportePlanificadasPorDia}
                                      ordenes={allOrdenesTrabajo}
                                      velocidadesDt={velocidadesDt}
                                      allTasks={reporteTasks}
                                      ordenesSap={allOrdenesSap}
                                      periodLabel={`Acumulado Semana ${getISOWeek(resumenSemanalWeekStartDate)}`}
                                    />
                                    {resumenSemanalTotales && (() => {
                                      const row = resumenSemanalTotales;
                                      const totalPlanificado = (Number(row.totalPlanificadoTD) || 0) + (Number(row.totalPlanificadoTN) || 0);
                                      const totalAlcance = (Number(row.totalAlcanceTD) || 0) + (Number(row.totalAlcanceTN) || 0);
                                      const cumplimientoTotal = totalPlanificado > 0
                                        ? `${((totalAlcance / totalPlanificado) * 100).toFixed(2).replace('.', ',')}%`
                                        : '0,00%';
                                      return (
                                        <div className="border border-slate-200 rounded-[2.5rem] bg-slate-50/30 overflow-visible">
                                          <div className="p-4">
                                            <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto pointer-events-auto">
                                              <table className="w-full border-collapse text-center" style={{ minWidth: 700 }}>
                                                <thead>
                                                  <tr className="bg-slate-100">
                                                    <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Planificado"} /></th>
                                                    <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Alcance"} /></th>
                                                    <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"% Cumplimiento"} /></th>
                                                    <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200"><LocalizedText text={"Disponibilidad total"} /></th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  <tr className="even:bg-slate-50/60">
                                                    <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(totalPlanificado)}</td>
                                                    <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(totalAlcance)}</td>
                                                    <td style={getCumplimientoCellStyle(totalAlcance, totalPlanificado)} className="planta-cumplimiento-cell px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{cumplimientoTotal}</td>
                                                    <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.disponibilidadPorAveria)}</td>
                                                  </tr>
                                                </tbody>
                                              </table>
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    })()}
                                    <TablaResumenPorLinea
                                      informesOperacionales={allInformesOperacionales}
                                      tasks={reporteTasks}
                                      realProduction={realProduction}
                                      lineSpeeds={lineSpeeds}
                                      lineSpeedHistory={lineSpeedHistory}
                                      fecha={resumenSemanalFechaInicio}
                                      semanaFechas={resumenSemanalWeekDates}
                                      planificadasPorDia={reportePlanificadasPorDia}
                                      ordenes={allOrdenesTrabajo}
                                      ordenesSap={allOrdenesSap}
                                    />
                                  </div>
                                )}
                                {resumenSemanalSubTab === 'pt' && (
                                 <div className="flex-1 flex flex-col">
                                   <div className="flex items-center gap-3 mb-4 no-print">
                                     <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-10 border border-slate-200 pointer-events-auto">
                                       {['TDiurno', 'TNocturno'].map((subTab) => (
                                         <button
                                           key={subTab}
                                           onClick={() => setPtSubTab(subTab)}
                                           className={cn(
                                             "pointer-events-auto inline-flex items-center justify-center gap-2 h-8 px-5 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                             ptSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                           )}
                                         >
                                           {subTab === 'TDiurno' && <Sun className="h-3.5 w-3.5" />}
                                           {subTab === 'TDiurno' ? 'T Diurno' : 'T Nocturno'}
                                           {subTab === 'TNocturno' && <Moon className="h-3.5 w-3.5" />}
                                         </button>
                                       ))}
                                     </div>
                                   </div>
                                   <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                                     {ptSubTab === 'TDiurno' && (
                                     <div className="flex flex-col gap-3">
                                       <ReporteTurnoTabla
                                         informesOperacionales={allInformesOperacionales}
                                         tasks={reporteTasks}
                                         realProduction={realProduction}
                                         lineSpeeds={lineSpeeds}
                                         lineSpeedHistory={lineSpeedHistory}
                                         turno="DIURNO"
                                         fecha={resumenSemanalFechaInicio}
                                         semanaFechas={resumenSemanalWeekDates}
                                         planificadasPorDia={reportePlanificadasPorDia}
                                         ordenes={allOrdenesTrabajo}
                                         velocidadesDt={velocidadesDt}
                                         allTasks={reporteTasks}
                                         ordenesSap={allOrdenesSap}
                                         periodLabel={`Acumulado Semana ${getISOWeek(resumenSemanalWeekStartDate)}`}
                                       />
                                       <TablaResumenPorLinea
                                         informesOperacionales={allInformesOperacionales}
                                         tasks={reporteTasks}
                                         realProduction={realProduction}
                                         lineSpeeds={lineSpeeds}
                                         lineSpeedHistory={lineSpeedHistory}
                                         fecha={resumenSemanalFechaInicio}
                                         semanaFechas={resumenSemanalWeekDates}
                                         planificadasPorDia={reportePlanificadasPorDia}
                                         ordenes={allOrdenesTrabajo}
                                         ordenesSap={allOrdenesSap}
                                       />
                                     </div>
                                   )}
                                   {ptSubTab === 'TNocturno' && (
                                     <div className="flex flex-col gap-3">
                                       <ReporteTurnoTabla
                                         informesOperacionales={allInformesOperacionales}
                                         tasks={reporteTasks}
                                         realProduction={realProduction}
                                         lineSpeeds={lineSpeeds}
                                         lineSpeedHistory={lineSpeedHistory}
                                         turno="NOCTURNO"
                                         fecha={resumenSemanalFechaInicio}
                                         semanaFechas={resumenSemanalWeekDates}
                                         planificadasPorDia={reportePlanificadasPorDia}
                                         ordenes={allOrdenesTrabajo}
                                         velocidadesDt={velocidadesDt}
                                         allTasks={reporteTasks}
                                         ordenesSap={allOrdenesSap}
                                         periodLabel={`Acumulado Semana ${getISOWeek(resumenSemanalWeekStartDate)}`}
                                       />
                                       <TablaResumenPorLinea
                                         informesOperacionales={allInformesOperacionales}
                                         tasks={reporteTasks}
                                         realProduction={realProduction}
                                         lineSpeeds={lineSpeeds}
                                         lineSpeedHistory={lineSpeedHistory}
                                         fecha={resumenSemanalFechaInicio}
                                         semanaFechas={resumenSemanalWeekDates}
                                         planificadasPorDia={reportePlanificadasPorDia}
                                         ordenes={allOrdenesTrabajo}
                                         ordenesSap={allOrdenesSap}
                                       />
                                     </div>
                                   )}
                                   </div>
                                 </div>
                               )}
                               {resumenSemanalSubTab === 'tendencias' && (
                                 <PlantaReporteTendencias
                                   ordenesSap={allOrdenesSap}
                                   tasks={allTasks}
                                   informesOperacionales={allInformesOperacionales}
                                   subseccion={resumenSemanalTendenciasSubTab}
                                   rangoFechas={resumenSemanalTendenciasRango}
                                   agrupacion="semana"
                                 />
                               )}
                             </div>
                           </div>
                         )}
                       {activeTab === 'resumen-mensual' && (
                         <div className="flex-1 flex flex-col gap-3">
                           <div className="flex flex-wrap items-center gap-3 no-print pointer-events-auto">
                             <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-10 border border-slate-200 pointer-events-auto">
                               {(['mes', 'pt', 'tendencias'] as const).map((subTab) => (
                                 <button
                                   key={subTab}
                                   onClick={() => setResumenMensualSubTab(subTab)}
                                   className={cn(
                                     "pointer-events-auto inline-flex items-center justify-center gap-2 h-8 px-5 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                     resumenMensualSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                   )}
                                 >
                                   {subTab === 'mes' ? 'Mes' : subTab === 'pt' ? 'PT' : 'Tendencias'}
                                 </button>
                               ))}
                             </div>
                             {resumenMensualSubTab !== 'tendencias' && <label className="ml-auto flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-500">
                               <LocalizedText text={"Mes y año"} />
                               <input
                                 type="month"
                                 value={format(resumenMensualDate, 'yyyy-MM')}
                                 onChange={(event) => {
                                   if (!event.target.value) return;
                                   const [year, month] = event.target.value.split('-').map(Number);
                                   if (year && month >= 1 && month <= 12) setResumenMensualDate(new Date(year, month - 1, 1));
                                 }}
                                 className="h-9 rounded-full border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 pointer-events-auto"
                               />
                             </label>}
                           </div>
                           {resumenMensualSubTab === 'tendencias' && (
                             <div className="mb-1 flex flex-wrap items-center gap-3 no-print">
                               <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-500">
                                 <LocalizedText text={"Mes inicio"} />
                                 <input
                                   type="month"
                                   value={resumenMensualTendenciasInicio}
                                   max={resumenMensualTendenciasFin}
                                   onChange={(event) => {
                                     const mes = event.target.value;
                                     if (!mes) return;
                                     setResumenMensualTendenciasInicio(mes);
                                     if (mes > resumenMensualTendenciasFin) setResumenMensualTendenciasFin(mes);
                                   }}
                                   className="pointer-events-auto h-9 rounded-full border border-slate-200 bg-white px-3 text-xs font-bold normal-case tracking-normal text-slate-700"
                                 />
                               </label>
                               <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-500">
                                 <LocalizedText text={"Mes final"} />
                                 <input
                                   type="month"
                                   value={resumenMensualTendenciasFin}
                                   min={resumenMensualTendenciasInicio}
                                   onChange={(event) => {
                                     const mes = event.target.value;
                                     if (!mes) return;
                                     setResumenMensualTendenciasFin(mes);
                                     if (mes < resumenMensualTendenciasInicio) setResumenMensualTendenciasInicio(mes);
                                   }}
                                   className="pointer-events-auto h-9 rounded-full border border-slate-200 bg-white px-3 text-xs font-bold normal-case tracking-normal text-slate-700"
                                 />
                               </label>
                             </div>
                           )}
                           {resumenMensualSubTab === 'tendencias' && (
                             <div role="tablist" aria-label={translate("Subsecciones de tendencias mensuales")} className="mb-1 flex items-center gap-2">
                               {(['alcance', 'paradas'] as const).map((subTab) => (
                                 <button
                                   key={subTab}
                                   type="button"
                                   role="tab"
                                   aria-selected={resumenMensualTendenciasSubTab === subTab}
                                   onClick={() => setResumenMensualTendenciasSubTab(subTab)}
                                   className={cn(
                                     "pointer-events-auto inline-flex h-8 items-center justify-center rounded-full px-5 text-[10px] font-bold uppercase tracking-widest",
                                     resumenMensualTendenciasSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                   )}
                                 >
                                   {subTab === 'alcance' ? 'Alcance' : 'Paradas'}
                                 </button>
                               ))}
                             </div>
                           )}
                           <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                             {resumenMensualSubTab === 'mes' && (
                               <div className="flex flex-col gap-3">
                                 <div className="text-[10px] font-black uppercase tracking-widest text-slate-500 capitalize">
                                   {format(resumenMensualDate, 'MMMM yyyy', { locale: dateLocale })}
                                 </div>
                                 <ReporteTurnoTabla
                                   informesOperacionales={allInformesOperacionales}
                                   tasks={reporteTasks}
                                   realProduction={realProduction}
                                   lineSpeeds={lineSpeeds}
                                   lineSpeedHistory={lineSpeedHistory}
                                   turno="DIARIO"
                                   fecha={resumenMensualFechaInicio}
                                   semanaFechas={resumenMensualFechas}
                                   planificadasPorDia={reportePlanificadasPorDia}
                                   ordenes={allOrdenesTrabajo}
                                   velocidadesDt={velocidadesDt}
                                   allTasks={reporteTasks}
                                   ordenesSap={allOrdenesSap}
                                   periodLabel={`Acumulado ${format(resumenMensualDate, 'MMMM yyyy', { locale: dateLocale })}`}
                                   mostrarBotonesCopiarColumnas={user?.id === 'demon' || user?.id === 'jaime.r'}
                                 />
                                 {resumenMensualTotales && (() => {
                                   const row = resumenMensualTotales;
                                   const totalPlanificado = (Number(row.totalPlanificadoTD) || 0) + (Number(row.totalPlanificadoTN) || 0);
                                   const totalAlcance = (Number(row.totalAlcanceTD) || 0) + (Number(row.totalAlcanceTN) || 0);
                                   const cumplimientoTotal = totalPlanificado > 0
                                     ? `${((totalAlcance / totalPlanificado) * 100).toFixed(2).replace('.', ',')}%`
                                     : '0,00%';
                                   return (
                                     <div className="border border-slate-200 rounded-[2.5rem] bg-slate-50/30 overflow-visible">
                                       <div className="p-4">
                                         <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto pointer-events-auto">
                                           <table className="w-full border-collapse text-center" style={{ minWidth: 700 }}>
                                             <thead>
                                               <tr className="bg-slate-100">
                                                 <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Planificado"} /></th>
                                                 <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Alcance"} /></th>
                                                 <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"% Cumplimiento"} /></th>
                                                 <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200"><LocalizedText text={"Disponibilidad total"} /></th>
                                               </tr>
                                             </thead>
                                             <tbody>
                                               <tr className="even:bg-slate-50/60">
                                                 <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(totalPlanificado)}</td>
                                                 <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(totalAlcance)}</td>
                                                 <td style={getCumplimientoCellStyle(totalAlcance, totalPlanificado)} className="planta-cumplimiento-cell px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{cumplimientoTotal}</td>
                                                 <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.disponibilidadPorAveria)}</td>
                                               </tr>
                                             </tbody>
                                           </table>
                                         </div>
                                       </div>
                                     </div>
                                   );
                                 })()}
                                 <TablaResumenPorLinea
                                   informesOperacionales={allInformesOperacionales}
                                   tasks={reporteTasks}
                                   realProduction={realProduction}
                                   lineSpeeds={lineSpeeds}
                                   lineSpeedHistory={lineSpeedHistory}
                                   fecha={resumenMensualFechaInicio}
                                   semanaFechas={resumenMensualFechas}
                                   planificadasPorDia={reportePlanificadasPorDia}
                                   ordenes={allOrdenesTrabajo}
                                   ordenesSap={allOrdenesSap}
                                   mostrarTotales
                                   mostrarBotonesCopiarColumnas={user?.id === 'demon' || user?.id === 'jaime.r'}
                                 />
                               </div>
                             )}
                             {resumenMensualSubTab === 'pt' && (
                               <div className="flex flex-col gap-3">
                                 <div className="flex items-center gap-3 no-print pointer-events-auto">
                                   <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-10 border border-slate-200 pointer-events-auto">
                                     {(['TDiurno', 'TNocturno'] as const).map((subTab) => (
                                       <button
                                         key={subTab}
                                         onClick={() => setResumenMensualPtSubTab(subTab)}
                                         className={cn(
                                           "pointer-events-auto inline-flex items-center justify-center gap-2 h-8 px-5 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                           resumenMensualPtSubTab === subTab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                         )}
                                       >
                                         {subTab === 'TDiurno' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                                         {subTab === 'TDiurno' ? 'T Diurno' : 'T Nocturno'}
                                       </button>
                                     ))}
                                   </div>
                                 </div>
                                 <div className="flex flex-col gap-3">
                                   <ReporteTurnoTabla
                                     informesOperacionales={allInformesOperacionales}
                                     tasks={reporteTasks}
                                     realProduction={realProduction}
                                     lineSpeeds={lineSpeeds}
                                     lineSpeedHistory={lineSpeedHistory}
                                     turno={resumenMensualPtSubTab === 'TDiurno' ? 'DIURNO' : 'NOCTURNO'}
                                     fecha={resumenMensualFechaInicio}
                                     semanaFechas={resumenMensualFechas}
                                     planificadasPorDia={reportePlanificadasPorDia}
                                     ordenes={allOrdenesTrabajo}
                                     velocidadesDt={velocidadesDt}
                                     allTasks={reporteTasks}
                                     ordenesSap={allOrdenesSap}
                                     periodLabel={`Acumulado ${format(resumenMensualDate, 'MMMM yyyy', { locale: dateLocale })}`}
                                   />
                                   <TablaResumenPorLinea
                                     informesOperacionales={allInformesOperacionales}
                                     tasks={reporteTasks}
                                     realProduction={realProduction}
                                     lineSpeeds={lineSpeeds}
                                     lineSpeedHistory={lineSpeedHistory}
                                     fecha={resumenMensualFechaInicio}
                                     semanaFechas={resumenMensualFechas}
                                     planificadasPorDia={reportePlanificadasPorDia}
                                     ordenes={allOrdenesTrabajo}
                                     ordenesSap={allOrdenesSap}
                                   />
                                 </div>
                               </div>
                             )}
                             {resumenMensualSubTab === 'tendencias' && (
                               <PlantaReporteTendencias
                                 ordenesSap={allOrdenesSap}
                                 tasks={allTasks}
                                 informesOperacionales={allInformesOperacionales}
                                 subseccion={resumenMensualTendenciasSubTab}
                                 rangoFechas={resumenMensualTendenciasRango}
                                 agrupacion="mes"
                               />
                             )}
                           </div>
                         </div>
                       )}
                          {activeTab === 'ciclos' && user?.id !== 'prodtj.mds' && user?.id !== 'prodtg.mds' && user?.id !== 'prodt.mds' && user?.id !== 'prodt1.mds' && user?.id !== 'prodt2.mds' && user?.id !== 'prodts.mds' && user?.id !== 'enf.mds' && user?.id !== 'etq.mds' && (
                          <div className="flex-1 bg-white rounded-[2.5rem] p-5 overflow-y-auto">
                            <div className="mx-auto max-w-5xl space-y-5">
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                  <h2 className="text-lg font-black uppercase tracking-wider text-slate-800"><LocalizedText text={"Ciclos"} /></h2>
                                  <p className="mt-1 text-xs text-slate-500"><LocalizedText text={"Activa o desactiva los días en que se permite registrar paradas de líneas."} /></p>
                                </div>
                                <Input
                                  type="month"
                                  value={ciclosMes}
                                  onChange={(event) => setCiclosMes(event.target.value)}
                                  className="pointer-events-auto w-full sm:w-48"
                                  aria-label={translate("Mes y año de Ciclos")}
                                />
                              </div>
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                                  <div className="text-[10px] font-black uppercase tracking-widest text-emerald-700"><LocalizedText text={"Días activos"} /></div>
                                  <div className="mt-1 text-2xl font-black text-emerald-800">
                                    {ciclosCalendario.days.filter((day) => ciclosDias?.[day] !== true).length}
                                  </div>
                                </div>
                                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                                  <div className="text-[10px] font-black uppercase tracking-widest text-red-700"><LocalizedText text={"Días desactivados"} /></div>
                                  <div className="mt-1 text-2xl font-black text-red-800">
                                    {ciclosCalendario.days.filter((day) => ciclosDias?.[day] === true).length}
                                  </div>
                                </div>
                                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium leading-5 text-slate-600">
                                  <LocalizedText text={"Los registros ya existentes se conservan. Desactivar un día bloquea nuevos registros con esa fecha."} />
                                </div>
                              </div>
                              <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-5">
                                <div className="grid grid-cols-7 gap-2">
                                  {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((weekday) => (
                                    <div key={weekday} className="py-2 text-center text-[10px] font-black uppercase tracking-wider text-slate-400">{weekday}</div>
                                  ))}
                                  {Array.from({ length: ciclosCalendario.leadingDays }, (_, index) => (
                                    <div key={`empty-${index}`} aria-hidden="true" />
                                  ))}
                                  {ciclosCalendario.days.map((day) => {
                                    const desactivado = ciclosDias?.[day] === true;
                                    return (
                                      <button
                                        key={day}
                                        type="button"
                                        disabled={!canWriteOperationalReports || !ciclosDiasStore.isLoaded}
                                        onClick={() => ciclosDiasStore.setData((previous) => ({
                                          ...previous,
                                          [day]: !previous[day],
                                        }))}
                                        aria-pressed={!desactivado}
                                        aria-label={`${format(new Date(`${day}T00:00:00`), 'd MMMM yyyy', { locale: dateLocale })}: ${desactivado ? 'desactivado' : 'activo'}`}
                                        className={cn(
                                          'min-h-16 rounded-xl border p-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-20',
                                          desactivado
                                            ? 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
                                            : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100',
                                        )}
                                      >
                                        <span className="block text-lg font-black">{Number(day.slice(-2))}</span>
                                        <span className="mt-1 block text-[9px] font-black uppercase tracking-widest">
                                          {desactivado ? 'Inactivo' : 'Activo'}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                              {!canWriteOperationalReports && (
                                <p className="text-sm font-semibold text-amber-700"><LocalizedText text={"No tienes permiso para modificar los ciclos."} /></p>
                              )}
                              {ciclosDiasStore.loadError && (
                                <p role="alert" className="text-sm font-semibold text-red-700">{ciclosDiasStore.loadError}</p>
                              )}
                              {ciclosDiasStore.syncError && (
                                <p role="alert" className="text-sm font-semibold text-red-700">{ciclosDiasStore.syncError}</p>
                              )}
                              {ciclosDiasStore.hasPendingChanges && !ciclosDiasStore.syncError && (
                                <p role="status" className="text-xs font-semibold text-amber-700"><LocalizedText text={"Guardando cambios de Ciclos…"} /></p>
                              )}
                            </div>
                          </div>
                        )}
                     </>
                   )}
                      {activeModule === 'produccion' && hasAccess(user.id, 'produccion') && (
                        <ProduccionModule weeklyOnly={user.id === 'prodt.mds' || user.id === 'prodts.mds' || user.id === 'prodt1.mds' || user.id === 'prodt2.mds'} />
                      )}
                       {activeModule === 'procesos' && hasAccess(user.id, 'procesos') && (
                        <div className="flex flex-col h-full">
                          <div className="flex items-center gap-2 mb-2 no-print">
                            <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-11 border border-slate-200 pointer-events-auto">
                                 {procesosTabs.map(({ id: tab }) => (
                               <button
                                 key={tab}
                                 onClick={() => setProcesosSubTab(tab)}
                                 className={cn(
                                   "pointer-events-auto inline-flex items-center justify-center gap-1.5 h-9 px-2 sm:px-6 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                   procesosSubTab === tab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                 )}
                               >
                                 {tab === 'ptab' && <FlaskConical className="h-3.5 w-3.5" />}
                                 {tab === 'miteco' && <Gauge className="h-3.5 w-3.5" />}
                                 {tab === 'sala-jarabe' && <Droplets className="h-3.5 w-3.5" />}
                                 {tab === 'rechazos-desperdicios' && <Package className="h-3.5 w-3.5" />}
                                 {tab === 'inv-materia-prima' && <Package className="h-3.5 w-3.5" />}
                                 <span className="hidden sm:inline">{tab === 'ptab' ? 'PTAB' : tab === 'miteco' ? 'MITECO' : tab === 'sala-jarabe' ? 'Sala de jarabe' : tab === 'rechazos-desperdicios' ? 'Rechazos y desperdicios' : 'Inv Materia prima'}</span>
                               </button>
                             ))}
                           </div>
                          </div>
                          {procesosTabs.length === 0 && (
                            <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm font-semibold text-slate-500">
                              <LocalizedText text={"No tienes acceso a las secciones de Procesos."} />
                            </p>
                          )}
                          {procesosSubTab === 'ptab' && getProcesosLevel('ptab') !== 'none' && (
                            <div className="flex items-center gap-2 no-print mb-2">
                              <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-11 border border-slate-200 pointer-events-auto">
                                   {ptabTabs.map((tab) => (
                                   <button
                                     key={tab}
                                     onClick={() => setPtabTab(tab as 'agua' | 'insumos' | 'r-semanal' | 'r-mensual')}
                                     className={cn(
                                       "pointer-events-auto inline-flex items-center justify-center gap-1.5 h-9 px-2 sm:px-6 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                       ptabTab === tab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                     )}
                                   >
                                     {tab === 'agua' && <Droplets className="h-3.5 w-3.5" />}
                                     {tab === 'insumos' && <Package className="h-3.5 w-3.5" />}
                                     {tab === 'r-semanal' && <CalendarRange className="h-3.5 w-3.5" />}
                                     {tab === 'r-mensual' && <BarChart3 className="h-3.5 w-3.5" />}
                                     <span className="hidden sm:inline">{tab === 'agua' ? 'Agua' : tab === 'insumos' ? 'Insumos' : tab === 'r-semanal' ? 'R Semanal' : 'R mensual'}</span>
                                   </button>
                                 ))}
                              </div>
                            </div>
                          )}
                          {procesosSubTab === 'ptab' && ptabTab === 'agua' && getProcesosLevel('ptab.agua') !== 'none' && (
                            <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                              <div className="flex-1 rounded-2xl bg-slate-50/50 border border-slate-100">
                                <div className="flex flex-col h-full gap-3">
                                    <div className="flex flex-col gap-2 no-print">
                                      <div className="flex items-center justify-between">
                                        <button
                                          type="button"
                                          onClick={() => setPtabWeekStartDate((current) => addDays(current, -7))}
                                          aria-label={translate("Semana anterior")}
                                          className="pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                        >
                                          <ChevronLeft className="h-4 w-4" />
                                        </button>
                                        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                          <LocalizedText text={"Semana"} /> {getISOWeek(ptabWeekStartDate)} <LocalizedText text={"del"} /> {format(startOfWeek(ptabWeekStartDate, { weekStartsOn: 1 }), 'd/M/yyyy')} <LocalizedText text={"a"} /> {format(addDays(startOfWeek(ptabWeekStartDate, { weekStartsOn: 1 }), 6), 'd/M/yyyy')}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => setPtabWeekStartDate((current) => addDays(current, 7))}
                                          aria-label={translate("Semana siguiente")}
                                          className="pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                        >
                                          <ChevronRight className="h-4 w-4" />
                                        </button>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={exportPtabAguaToExcel}
                                        className="inline-flex h-9 self-end items-center gap-1.5 rounded-full border-0 bg-emerald-600 pl-3 pr-4 text-[10px] font-black uppercase tracking-widest text-white shadow-sm transition-none outline-none select-none active:scale-95"
                                      >
                                        <FileSpreadsheet className="h-3.5 w-3.5" />
                                        <LocalizedText text={"Exportar Excel"} />
                                      </button>
                                    </div>
                                    <div className="flex-1 rounded-2xl border border-slate-100 bg-white overflow-x-auto">
                                      <div className="mb-2">
                                        <span className="text-slate-700 font-black text-sm uppercase tracking-widest"><LocalizedText text={"Semana"} /> {getISOWeek(ptabWeekStartDate)}</span>
                                      </div>
                                      <table className="w-full border-collapse text-[11px]">
                                        <thead>
                                           <tr className="bg-[#ecab0f] text-white">
                                            <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10"><LocalizedText text={"Descripción"} /></th>
                                            {getWeekDays(ptabWeekStartDate).map((day, idx) => (
                                              <th key={idx} className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10">
                                                {format(day, 'EEEE d/M/yy', { locale: dateLocale })}
                                              </th>
                                            ))}
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {['CONSUMO DE A. SERVICIO', 'CONSUMO DE A. SUAVE', 'CONSUMO DE A. PROCESOS', 'CONSUMO DE AGUA FILTRADA'].map((row, rowIdx) => {
                                            const rowKey = ['servicio', 'suave', 'procesos', 'filtrada'][rowIdx];
                                            return (
                                              <tr key={row} className="border-b border-slate-100 hover:bg-slate-50/50">
                                                <td className="px-2 py-2 font-bold text-slate-700 border border-slate-100 whitespace-nowrap">{row}</td>
                                                 {getWeekDays(ptabWeekStartDate).map((day, idx) => {
                                                   const dateStr = format(startOfDay(day), 'yyyy-MM-dd');
                                                   const cellKey = getPtabAguaCellKey(dateStr, rowKey);
                                                  return (
                                                     <td key={idx} className="px-2 py-2 text-center border border-slate-100">
                                                       <input
                                                         type="text"
                                                         value={ptabAguaStore.data[cellKey] || ''}
                                                         onChange={(e) => handlePtabAguaChange(dateStr, rowKey, e.target.value)}
                                                         disabled={ptabAguaReadOnly || !ptabAguaStore.isLoaded}
                                                         className="w-full min-w-[14ch] h-8 text-center text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary"
                                                       />
                                                     </td>
                                                  );
                                                })}
                                              </tr>
                                            );
                                          })}
                                          <tr className="bg-slate-100 font-black text-slate-700">
                                            <td className="px-2 py-2 border border-slate-200 whitespace-nowrap"><LocalizedText text={"TOTAL AGUA SUM. POZOS LTS"} /></td>
                                             {getWeekDays(ptabWeekStartDate).map((day, idx) => {
                                               const dateStr = format(startOfDay(day), 'yyyy-MM-dd');
                                               const cellKey = getPtabAguaCellKey(dateStr, 'total');
                                              return (
                                                 <td key={idx} className="px-2 py-2 text-center border border-slate-200">
                                                   <input
                                                     type="text"
                                                     value={ptabAguaStore.data[cellKey] || ''}
                                                     onChange={(e) => handlePtabAguaChange(dateStr, 'total', e.target.value)}
                                                     disabled={ptabAguaReadOnly || !ptabAguaStore.isLoaded}
                                                     className="w-full min-w-[14ch] h-8 text-center text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary"
                                                   />
                                                 </td>
                                              );
                                            })}
                                           </tr>
                                                    </tbody>
                                                  </table>
                                                </div>
                                              </div>
                               </div>
                             </div>
                           )}
                          {procesosSubTab === 'ptab' && ptabTab === 'insumos' && getProcesosLevel('ptab.insumos') !== 'none' && (
                            <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                              <div className="flex-1 rounded-2xl bg-slate-50/50 border border-slate-100">
                                <div className="flex flex-col h-full gap-3">
                                  <div className="flex items-center justify-end no-print gap-2">
                                    <Popover>
                                      <PopoverTrigger asChild>
                                        <button className="pointer-events-auto inline-flex items-center gap-2 h-9 pl-3 pr-4 rounded-full font-bold text-[10px] whitespace-nowrap flex-shrink-0 outline-none select-none border-0 bg-white text-slate-700 shadow-sm transition-none">
                                          <CalendarIcon className="h-3.5 w-3.5 text-primary" />
                                          {format(ptabInsumosFecha || new Date(), 'd/M/yyyy')}
                                        </button>
                                      </PopoverTrigger>
                                      <PopoverContent className="p-0 w-auto" align="end">
                                        <Calendar mode="single" selected={ptabInsumosFecha} onSelect={setPtabInsumosFecha} required locale={dateLocale} />
                                      </PopoverContent>
                                    </Popover>
                                  </div>
                                  <div className="flex-1 rounded-2xl border border-slate-100 bg-white overflow-x-auto">
                                    <div className="mb-2">
                                      <span className="text-slate-700 font-black text-sm uppercase tracking-widest"><LocalizedText text={"Consumo de insumos Químicos -"} /> {ptabInsumosFecha ? format(ptabInsumosFecha, 'EEEE d/M/yyyy', { locale: dateLocale }) : ''}</span>
                                    </div>
                                     <table className="ptab-insumos-dark-table w-full border-collapse text-[11px]">
                                       <thead>
                                           <tr className="bg-[#055651] text-white">
                                             <th colSpan={2} className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10"></th>
                                             <th colSpan={4} className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10"><LocalizedText text={"Turno Diurno"} /></th>
                                             <th colSpan={4} className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10 border-l-4 border-black"><LocalizedText text={"Turno Nocturno"} /></th>
                                             <th className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10 min-w-[70px]"></th>
                                           </tr>
                                         <tr className="bg-[#d9ef9f] text-slate-900">
                                           <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[70px]"><LocalizedText text={"Codigo"} /></th>
                                           <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[70px]"><LocalizedText text={"Quimico"} /></th>
                                           <th className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10 min-w-[70px]"><LocalizedText text={"Inv. Inicial"} /></th>
                                           <th className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10 min-w-[70px]"><LocalizedText text={"Recepcion"} /></th>
                                           <th className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10 min-w-[70px]"><LocalizedText text={"Inv. Final"} /></th>
                                           <th className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10 min-w-[70px]"><LocalizedText text={"Consumo"} /></th>
                                           <th className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10 min-w-[70px] border-l-4 border-black"><LocalizedText text={"Inv. Inicial"} /></th>
                                           <th className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10 min-w-[70px]"><LocalizedText text={"Recepcion"} /></th>
                                           <th className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10 min-w-[70px]"><LocalizedText text={"Inv. Final"} /></th>
                                           <th className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10 min-w-[70px]"><LocalizedText text={"Consumo"} /></th>
                                           <th className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10 min-w-[70px]"><LocalizedText text={"Consumo Total"} /></th>
                                         </tr>
                                       </thead>
                                        <tbody>
                                          {insumosQuimicos.map((item) => (
                                            <tr key={item.nombre} className="border-b border-slate-100 hover:bg-slate-50/50">
                                              <td className="px-2 py-2 border border-slate-100 font-bold text-slate-900 whitespace-nowrap">{item.codigo}</td>
                                              <td className="px-2 py-2 font-bold text-slate-700 border border-slate-100 whitespace-nowrap">{item.nombre}</td>
                                               {Array.from({ length: 3 }).map((_, idx) => (
                                                 <td key={idx} className="px-1 py-1 text-center border border-slate-300 bg-white">
                                                   <input
                                                     type="text"
                                                     value={ptabInsumosStore.data[`${ptabInsumosFecha ? format(ptabInsumosFecha, 'yyyy-MM-dd') : ''}-${item.nombre}-${idx}`] || ''}
                                                     onChange={(e) => handlePtabInsumosChange(ptabInsumosFecha, item.nombre, idx, e.target.value)}
                                                     disabled={ptabInsumosReadOnly || !ptabInsumosStore.isLoaded}
                                                     className="w-full min-w-[14ch] h-9 text-center text-[11px] font-bold text-slate-900 bg-white border border-slate-300 rounded focus:outline-none focus:border-primary"
                                                   />
                                                 </td>
                                               ))}
                                               <td className="px-1 py-1 text-center border border-slate-300 bg-white font-black text-slate-700">
                                                 {(() => {
                                                   const dateStr = ptabInsumosFecha ? format(ptabInsumosFecha, 'yyyy-MM-dd') : '';
                                                   const invInicial = Number(String(ptabInsumosStore.data[`${dateStr}-${item.nombre}-0`] || '0').replace(/\./g, '').replace(',', '.')) || 0;
                                                   const recepcion = Number(String(ptabInsumosStore.data[`${dateStr}-${item.nombre}-1`] || '0').replace(/\./g, '').replace(',', '.')) || 0;
                                                   const invFinal = Number(String(ptabInsumosStore.data[`${dateStr}-${item.nombre}-2`] || '0').replace(/\./g, '').replace(',', '.')) || 0;
                                                   const consumo = (invInicial + recepcion) - invFinal;
                                                   return consumo ? consumo.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
                                                 })()}
                                               </td>
                                               {Array.from({ length: 3 }).map((_, idx) => (
                                                 <td key={`noct-${idx}`} className={`px-1 py-1 text-center border border-slate-300 bg-white ${idx === 0 ? 'border-l-4 border-black' : ''}`}>
                                                   <input
                                                     type="text"
                                                     value={ptabInsumosStore.data[`${ptabInsumosFecha ? format(ptabInsumosFecha, 'yyyy-MM-dd') : ''}-${item.nombre}-${idx + 4}`] || ''}
                                                     onChange={(e) => handlePtabInsumosChange(ptabInsumosFecha, item.nombre, idx + 4, e.target.value)}
                                                     disabled={ptabInsumosReadOnly || !ptabInsumosStore.isLoaded}
                                                     className="w-full min-w-[14ch] h-9 text-center text-[11px] font-bold text-slate-900 bg-white border border-slate-300 rounded focus:outline-none focus:border-primary"
                                                   />
                                                 </td>
                                               ))}
                                               <td className="px-1 py-1 text-center border border-slate-300 bg-white font-black text-slate-700">
                                                 {(() => {
                                                   const dateStr = ptabInsumosFecha ? format(ptabInsumosFecha, 'yyyy-MM-dd') : '';
                                                   const invInicial = Number(String(ptabInsumosStore.data[`${dateStr}-${item.nombre}-4`] || '0').replace(/\./g, '').replace(',', '.')) || 0;
                                                   const recepcion = Number(String(ptabInsumosStore.data[`${dateStr}-${item.nombre}-5`] || '0').replace(/\./g, '').replace(',', '.')) || 0;
                                                   const invFinal = Number(String(ptabInsumosStore.data[`${dateStr}-${item.nombre}-6`] || '0').replace(/\./g, '').replace(',', '.')) || 0;
                                                   const consumo = (invInicial + recepcion) - invFinal;
                                                   return consumo ? consumo.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
                                                 })()}
                                               </td>
                                              <td className="px-2 py-2 text-center border border-slate-100 font-black text-slate-700">
                                                 {(() => {
                                                   const dateStr = ptabInsumosFecha ? format(ptabInsumosFecha, 'yyyy-MM-dd') : '';
                                                   const invInicialDiurno = Number(String(ptabInsumosStore.data[`${dateStr}-${item.nombre}-0`] || '0').replace(/\./g, '').replace(',', '.')) || 0;
                                                   const recepcionDiurno = Number(String(ptabInsumosStore.data[`${dateStr}-${item.nombre}-1`] || '0').replace(/\./g, '').replace(',', '.')) || 0;
                                                   const invFinalDiurno = Number(String(ptabInsumosStore.data[`${dateStr}-${item.nombre}-2`] || '0').replace(/\./g, '').replace(',', '.')) || 0;
                                                   const invInicialNocturno = Number(String(ptabInsumosStore.data[`${dateStr}-${item.nombre}-4`] || '0').replace(/\./g, '').replace(',', '.')) || 0;
                                                   const recepcionNocturno = Number(String(ptabInsumosStore.data[`${dateStr}-${item.nombre}-5`] || '0').replace(/\./g, '').replace(',', '.')) || 0;
                                                   const invFinalNocturno = Number(String(ptabInsumosStore.data[`${dateStr}-${item.nombre}-6`] || '0').replace(/\./g, '').replace(',', '.')) || 0;
                                                   const consumoDiurno = (invInicialDiurno + recepcionDiurno) - invFinalDiurno;
                                                   const consumoNocturno = (invInicialNocturno + recepcionNocturno) - invFinalNocturno;
                                                   const total = consumoDiurno + consumoNocturno;
                                                   return total ? total.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
                                                 })()}
                                               </td>
                                           </tr>
                                         ))}
                                       </tbody>
                                     </table>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                          {procesosSubTab === 'ptab' && getProcesosLevel('ptab') !== 'none' && ptabTab !== 'agua' && ptabTab !== 'insumos' && ptabTab !== 'r-semanal' && ptabTab !== 'r-mensual' && (
                            <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                              <div className="flex-1 rounded-2xl bg-slate-50/50 border border-slate-100">
                                <div className="flex flex-col h-full gap-3">
                                  <div className="flex-1 rounded-2xl border border-dashed border-slate-200 bg-white/50 flex items-center justify-center text-slate-400 uppercase font-black text-sm tracking-widest">
                                    <LocalizedText text={"PTAB"} />
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                                {procesosSubTab === 'ptab' && ptabTab === 'r-semanal' && getProcesosLevel('ptab.r-semanal') !== 'none' && (
                              <div className="flex flex-col h-full">
                                <div className="flex items-center gap-2 mb-2 no-print">
                                  <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-11 border border-slate-200 pointer-events-auto">
                                    {rSemanalTabs.map((tab) => (
                                      <button
                                        key={tab}
                                        onClick={() => setRSemanalSubTab(tab as 's-agua' | 's-insumos')}
                                        className={cn(
                                          "pointer-events-auto inline-flex items-center justify-center gap-1.5 h-9 px-2 sm:px-6 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                          rSemanalSubTab === tab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                        )}
                                      >
                                        {tab === 's-agua' && <Droplets className="h-3.5 w-3.5" />}
                                        {tab === 's-insumos' && <Package className="h-3.5 w-3.5" />}
                                        <span className="hidden sm:inline">{tab === 's-agua' ? 'S Agua' : 'S Insumos'}</span>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                                  <div className="flex-1 rounded-2xl bg-slate-50/50 border border-slate-100">
                                     <div className="flex flex-col h-full gap-3">
                                       {rSemanalSubTab === 's-agua' && getProcesosLevel('ptab.r-semanal.s-agua') !== 'none' && (
                                         <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                                           <div className="flex-1 rounded-2xl bg-slate-50/50 border border-slate-100">
                                             <div className="flex flex-col h-full gap-3">
                                                <div className="flex items-center justify-end no-print gap-2">
                                                  <Popover>
                                                    <PopoverTrigger asChild>
                                                      <button className="pointer-events-auto inline-flex items-center gap-2 h-9 pl-3 pr-4 rounded-full font-bold text-[10px] whitespace-nowrap flex-shrink-0 outline-none select-none border-0 bg-white text-slate-700 shadow-sm transition-none">
                                                        <CalendarIcon className="h-3.5 w-3.5 text-primary" />
                                                        {rSemanalMonthOptions.find(m => m.value === String(rSemanalSelectedMonth))?.label} {rSemanalSelectedYear}
                                                      </button>
                                                    </PopoverTrigger>
                                                    <PopoverContent className="p-2 w-56" align="end">
                                                      <div className="flex flex-col gap-2">
                                                          <Select value={String(rSemanalSelectedMonth)} onValueChange={(val) => {
                                                            const month = Number(val);
                                                            setRSemanalSelectedMonth(month);
                                                          }}>
                                                          <SelectTrigger className="h-8 text-[11px]">
                                                            <SelectValue placeholder={translate("Mes")} />
                                                          </SelectTrigger>
                                                          <SelectContent>
                                                            {rSemanalMonthOptions.map(m => (
                                                              <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                                                            ))}
                                                          </SelectContent>
                                                        </Select>
                                                          <Select value={String(rSemanalSelectedYear)} onValueChange={(val) => {
                                                            const year = Number(val);
                                                            setRSemanalSelectedYear(year);
                                                          }}>
                                                          <SelectTrigger className="h-8 text-[11px]">
                                                            <SelectValue placeholder={translate("Año")} />
                                                          </SelectTrigger>
                                                          <SelectContent>
                                                            {rSemanalYearOptions.map(y => (
                                                              <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                                                            ))}
                                                          </SelectContent>
                                                        </Select>
                                                      </div>
                                                    </PopoverContent>
                                                  </Popover>
                                                  <Popover>
                                                    <PopoverTrigger asChild>
                                                      <button className="pointer-events-auto inline-flex items-center gap-2 h-9 pl-3 pr-4 rounded-full font-bold text-[10px] whitespace-nowrap flex-shrink-0 outline-none select-none border-0 bg-white text-slate-700 shadow-sm transition-none">
                                                        <CalendarIcon className="h-3.5 w-3.5 text-primary" />
                                                        <LocalizedText text={"Semana"} /> {getISOWeek(rSemanalWeekStartDate)}
                                                      </button>
                                                    </PopoverTrigger>
                                                    <PopoverContent className="p-0 w-72" align="end">
                                                      <div className="flex flex-col p-2">
                                                        <div className="flex items-center justify-between mb-2">
                                                          <button onClick={() => {
                                                            const d = new Date(rSemanalWeekStartDate);
                                                            d.setFullYear(d.getFullYear() - 1);
                                                            setRSemanalWeekStartDate(d);
                                                          }} className="h-7 px-2 text-[10px] font-bold bg-white border border-slate-200 rounded-md hover:bg-slate-50"><LocalizedText text={"← Año"} /></button>
                                                          <span className="text-[11px] font-black text-slate-700">{rSemanalWeekStartDate.getFullYear()}</span>
                                                          <button onClick={() => {
                                                            const d = new Date(rSemanalWeekStartDate);
                                                            d.setFullYear(d.getFullYear() + 1);
                                                            setRSemanalWeekStartDate(d);
                                                          }} className="h-7 px-2 text-[10px] font-bold bg-white border border-slate-200 rounded-md hover:bg-slate-50"><LocalizedText text={"Año →"} /></button>
                                                        </div>
                                                        <div ref={rSemanalWeeksContainerRef} className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                                                          {weeksForYearRSemanal.map((week) => (
                                                            <button
                                                              key={week.isoWeek}
                                                              id={`r-semanal-week-${week.isoWeek}`}
                                                              onClick={() => setRSemanalWeekStartDate(week.start)}
                                                              className={cn(
                                                                "w-full text-left px-3 py-2 text-[11px] border-b border-slate-100 last:border-0 flex items-center justify-between",
                                                                getISOWeek(rSemanalWeekStartDate) === week.isoWeek ? "bg-slate-800 text-white" : "hover:bg-slate-50"
                                                              )}
                                                            >
                                                              <span className="font-bold"><LocalizedText text={"Sem"} /> {week.isoWeek}</span>
                                                              <span className="text-[10px] opacity-70">{format(week.start, 'dd MMM', { locale: dateLocale })} - {format(week.end, 'dd MMM', { locale: dateLocale })}</span>
                                                            </button>
                                                          ))}
                                                        </div>
                                                      </div>
                                                    </PopoverContent>
                                                  </Popover>
                                                </div>
                                                <div className="flex-1 rounded-2xl border border-slate-100 bg-white overflow-x-auto">
                                                  <div className="mb-2">
                                                    <span className="text-slate-700 font-black text-sm uppercase tracking-widest"><LocalizedText text={"Semana"} /> {getISOWeek(rSemanalWeekStartDate)} · {rSemanalMonthOptions.find(m => m.value === String(rSemanalSelectedMonth))?.label} {rSemanalSelectedYear}</span>
                                                  </div>
                                                  <table className="w-full border-collapse text-[11px]">
                                                    <thead>
                                                    <tr className="bg-[#002D82] text-white">
                                                        <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10"><LocalizedText text={"Consumo Agua"} /></th>
                                                        {getWeekDays(rSemanalWeekStartDate).filter((day) => {
                                                          const dayMonth = day.getMonth() + 1;
                                                          const dayYear = day.getFullYear();
                                                          return dayMonth === rSemanalSelectedMonth && dayYear === rSemanalSelectedYear;
                                                        }).map((day, idx) => (
                                                          <th key={idx} className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10">
                                                            {format(day, 'EEEE d/M/yy', { locale: dateLocale })}
                                                          </th>
                                                        ))}
                                                      </tr>
                                                    </thead>
                                                      <tbody>
                                                        {['CONSUMO FISICO', 'CONSUMO TEORICO', 'RENDIMIENTO DE AGUA'].map((row, rowIdx) => {
                                                          const rowKey = ['fisico', 'teorico', 'rendimiento'][rowIdx];
                                                          const isConsumoFisico = rowKey === 'fisico';
                                                          const isConsumoTeorico = rowKey === 'teorico';
                                                          const isRendimiento = rowKey === 'rendimiento';
                                                          return (
                                                            <tr key={row} className="border-b border-slate-100 hover:bg-slate-50/50">
                                                              <td className="px-2 py-2 font-bold text-slate-700 border border-slate-100 whitespace-nowrap">{row}</td>
                                                               {getWeekDays(rSemanalWeekStartDate).filter((day) => {
                                                                 const dayMonth = day.getMonth() + 1;
                                                                 const dayYear = day.getFullYear();
                                                                 return dayMonth === rSemanalSelectedMonth && dayYear === rSemanalSelectedYear;
                                                               }).map((day, idx) => {
                                                                 const dateStr = format(day, 'yyyy-MM-dd');
                                                                 const cellKey = getRSemanalAguaCellKey(dateStr, rowKey);
                                                                 const consumido = getAguaConsumoNumber(dateStr);
                                                                 const vp = calcularLitrosAguaParaFecha(dateStr);
                                                                 const cellValue = isConsumoFisico
                                                                   ? ptabAguaStore.data[`${dateStr}-total`] || ''
                                                                   : isConsumoTeorico
                                                                     ? vp ? formatAguaDisplay(vp) : ''
                                                                      : isRendimiento
                                                                        ? consumido > 0 ? formatAguaDisplay(consumido / vp) : '0,00'
                                                                       : rSemanalAguaStore.data[cellKey] || '';
                                                                 return (
                                                                   <td key={idx} className="px-2 py-2 text-center border border-slate-100">
                                                                     <div className={`w-full min-w-[14ch] h-8 flex items-center justify-center text-center text-[11px] font-black text-slate-700 bg-slate-100 border border-slate-200 rounded ${isConsumoFisico ? 'text-slate-500' : 'text-slate-700'}`}>
                                                                       {cellValue}
                                                                     </div>
                                                                   </td>
                                                                 );
                                                               })}
                                                            </tr>
                                                          );
                                                        })}
                                                      </tbody>
                                                   </table>
                                                 </div>
                                                   <div className="mt-4 bg-white rounded-2xl border border-slate-100">
                                                     <div className="flex items-center justify-between mb-2 px-4 pt-4">
                                                       <div className="text-slate-700 font-black text-xs uppercase tracking-widest"><LocalizedText text={"Consumo de agua - Gráfico semanal"} /></div>
                                                       <Button size="sm" onClick={generarPDFRSemanalAgua} className="h-8 pl-3 pr-4 rounded-full bg-teal-600 text-white font-black uppercase text-[9px] tracking-widest hover:bg-teal-700 transition-none shadow-sm active:scale-95 flex items-center gap-1.5 whitespace-nowrap flex-shrink-0">
                                                         <FileDown className="h-3.5 w-3.5" /> <LocalizedText text={"PDF"} />
                                                       </Button>
                                                     </div>
                                                        <div id="r-semanal-agua-chart" className="min-h-[420px] px-4 pb-4">
                                                       <ConsumoAguaChart data={rSemanalChartData} xAxisDataKey="dia" height={420} />
                                                    </div>
                                                 </div>
                                              </div>
                                            </div>
                                          </div>
                                        )}
                                        {rSemanalSubTab === 's-insumos' && getProcesosLevel('ptab.r-semanal.s-insumos') !== 'none' && (
                                         <div className="flex-1 rounded-2xl border border-dashed border-slate-200 bg-white/50 flex items-center justify-center text-slate-400 uppercase font-black text-sm tracking-widest">
                                           <LocalizedText text={"S Insumos"} />
                                         </div>
                                       )}
                                     </div>
                                  </div>
                                </div>
                              </div>
                            )}
                                {procesosSubTab === 'ptab' && ptabTab === 'r-mensual' && getProcesosLevel('ptab.r-mensual') !== 'none' && (
                             <div className="flex flex-col h-full">
                               <div className="flex items-center gap-2 mb-2 no-print">
                                 <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-11 border border-slate-200 pointer-events-auto">
                                   {rMensualTabs.map((tab) => (
                                     <button
                                       key={tab}
                                       onClick={() => setRMensualSubTab(tab as 'm-agua' | 'm-insumos')}
                                       className={cn(
                                         "pointer-events-auto inline-flex items-center justify-center gap-1.5 h-9 px-2 sm:px-6 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                         rMensualSubTab === tab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                       )}
                                     >
                                       {tab === 'm-agua' && <Droplets className="h-3.5 w-3.5" />}
                                       {tab === 'm-insumos' && <Package className="h-3.5 w-3.5" />}
                                       <span className="hidden sm:inline">{tab === 'm-agua' ? 'M Agua' : 'M Insumos'}</span>
                                     </button>
                                   ))}
                                 </div>
                               </div>
                               <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                                 <div className="flex-1 rounded-2xl bg-slate-50/50 border border-slate-100">
                                   <div className="flex flex-col h-full gap-3">
                                      {rMensualSubTab === 'm-agua' && getProcesosLevel('ptab.r-mensual.m-agua') !== 'none' && (
                                        <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                                          <div className="flex-1 rounded-2xl bg-slate-50/50 border border-slate-100">
                                            <div className="flex flex-col h-full gap-3">
                                              <div className="flex items-center justify-end no-print gap-2">
                                                <Popover>
                                                  <PopoverTrigger asChild>
                                                    <button className="pointer-events-auto inline-flex items-center gap-2 h-9 pl-3 pr-4 rounded-full font-bold text-[10px] whitespace-nowrap flex-shrink-0 outline-none select-none border-0 bg-white text-slate-700 shadow-sm transition-none">
                                                      <CalendarIcon className="h-3.5 w-3.5 text-primary" />
                                                      {rMensualMonthOptions.find(m => m.value === String(rMensualSelectedMonth))?.label} {rMensualSelectedYear}
                                                    </button>
                                                  </PopoverTrigger>
                                                  <PopoverContent className="p-2 w-56" align="end">
                                                    <div className="flex flex-col gap-2">
                                                      <Select value={String(rMensualSelectedMonth)} onValueChange={(val) => setRMensualSelectedMonth(Number(val))}>
                                                        <SelectTrigger className="h-8 text-[11px]">
                                                          <SelectValue placeholder={translate("Mes")} />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                          {rMensualMonthOptions.map(m => (
                                                            <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                                                          ))}
                                                        </SelectContent>
                                                      </Select>
                                                      <Select value={String(rMensualSelectedYear)} onValueChange={(val) => setRMensualSelectedYear(Number(val))}>
                                                        <SelectTrigger className="h-8 text-[11px]">
                                                          <SelectValue placeholder={translate("Año")} />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                          {rMensualYearOptions.map(y => (
                                                            <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                                                          ))}
                                                        </SelectContent>
                                                      </Select>
                                                    </div>
                                                  </PopoverContent>
                                                </Popover>
                                              </div>
                                              <div className="flex-1 rounded-2xl border border-slate-100 bg-white overflow-x-auto">
                                                <div className="mb-2">
                                                  <span className="text-slate-700 font-black text-sm uppercase tracking-widest">{rMensualMonthOptions.find(m => m.value === String(rMensualSelectedMonth))?.label} {rMensualSelectedYear}</span>
                                                </div>
                                                <table className="w-full border-collapse text-[11px]">
                                                  <thead>
                                                     <tr className="bg-[#002D82] text-white">
                                                      <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10"><LocalizedText text={"Consumo Agua"} /></th>
                                                      {getWeeksForMonth(rMensualSelectedYear, rMensualSelectedMonth).map((week, idx) => (
                                                        <th key={week.isoWeek} className="px-2 py-2 text-center font-black uppercase tracking-wider border border-white/10 min-w-[70px]">
                                                          <LocalizedText text={"SEM"} /> {week.isoWeek}
                                                        </th>
                                                      ))}
                                                    </tr>
                                                  </thead>
                                                  <tbody>
                                                    {['CONSUMO FISICO', 'CONSUMO TEORICO', 'RENDIMIENTO DE AGUA'].map((row, rowIdx) => {
                                                      const rowKey = ['fisico', 'teorico', 'rendimiento'][rowIdx];
                                                      const isConsumoFisico = rowKey === 'fisico';
                                                      const isConsumoTeorico = rowKey === 'teorico';
                                                      const isRendimiento = rowKey === 'rendimiento';
                                                      return (
                                                        <tr key={row} className="border-b border-slate-100 hover:bg-slate-50/50">
                                                          <td className="px-2 py-2 font-bold text-slate-700 border border-slate-100 whitespace-nowrap">{row}</td>
                                                          {getWeeksForMonth(rMensualSelectedYear, rMensualSelectedMonth).map((week) => {
                                                            const weekFisico = week.days.reduce((acc, day) => acc + getAguaConsumoNumber(format(day, 'yyyy-MM-dd')), 0);
                                                            const weekTeorico = week.days.reduce((acc, day) => acc + calcularLitrosAguaParaFecha(format(day, 'yyyy-MM-dd')), 0);
                                                            const cellValue = isConsumoFisico
                                                              ? weekFisico ? formatAguaDisplay(weekFisico) : ''
                                                              : isConsumoTeorico
                                                                ? weekTeorico ? formatAguaDisplay(weekTeorico) : ''
                                                                   : isRendimiento
                                                                     ? weekFisico > 0 ? formatAguaDisplay(weekFisico / weekTeorico) : '0,00'
                                                                  : '';
                                                            return (
                                                              <td key={week.isoWeek} className="px-2 py-2 text-center border border-slate-100">
                                                                <div className={`w-full min-w-[14ch] h-8 flex items-center justify-center text-center text-[11px] font-black text-slate-700 bg-slate-100 border border-slate-200 rounded ${isConsumoFisico ? 'text-slate-500' : 'text-slate-700'}`}>
                                                                  {cellValue}
                                                                </div>
                                                              </td>
                                                            );
                                                          })}
                                                        </tr>
                                                       );
                                                     })}
                                                   </tbody>
                                                 </table>
                                               </div>
                                               <div className="mt-4 bg-white rounded-2xl border border-slate-100 p-4">
                                                 <div className="text-slate-700 font-black text-xs uppercase tracking-widest mb-2"><LocalizedText text={"Consumo de agua - Gráfico mensual"} /></div>
                                                 <div className="min-h-[320px]">
                                                   <ConsumoAguaChart data={rMensualChartData} xAxisDataKey="semana" height={320} />
                                                 </div>
                                               </div>
                                             </div>
                                          </div>
                                        </div>
                                      )}
                                     {rMensualSubTab === 'm-insumos' && getProcesosLevel('ptab.r-mensual.m-insumos') !== 'none' && (
                                       <div className="flex-1 rounded-2xl border border-dashed border-slate-200 bg-white/50 flex items-center justify-center text-slate-400 uppercase font-black text-sm tracking-widest">
                                         <LocalizedText text={"M Insumos"} />
                                       </div>
                                     )}
                                   </div>
                                 </div>
                               </div>
                             </div>
                           )}
                           {procesosSubTab === 'miteco' && getProcesosLevel('miteco') !== 'none' && (
                          <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                            <div className="flex-1 rounded-2xl bg-slate-50/50 border border-slate-100">
                              <div className="flex flex-col h-full gap-3">
                                <div className="text-slate-400 uppercase font-black text-sm tracking-widest"><LocalizedText text={"MITECO"} /></div>
                              </div>
                            </div>
                          </div>
                        )}
                              {procesosSubTab === 'rechazos-desperdicios' && getProcesosLevel('rechazos-desperdicios') !== 'none' && (
                                <ProcesosRechazosDesperdicios
                                  readOnly={getProcesosLevel('rechazos-desperdicios') !== 'write'}
                                  sectionPermissions={{
                                    rechazos: getProcesosLevel('rechazos-desperdicios.rechazos'),
                                    desperdicios: getProcesosLevel('rechazos-desperdicios.desperdicios'),
                                    devolucion: getProcesosLevel('rechazos-desperdicios.devolucion'),
                                  }}
                                />
                              )}
                              {procesosSubTab === 'inv-materia-prima' && getProcesosLevel('inv-materia-prima') !== 'none' && (
                                <div className="flex flex-col flex-1 min-h-0">
                                  <div className="flex items-center gap-2 no-print mb-2">
                                    <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-11 border border-slate-200 pointer-events-auto">
                                      {([
                                        { key: 'diario', label: 'Diario', Icon: CalendarRange },
                                        { key: 'semanal', label: 'Semanal', Icon: TrendingUp },
                                        { key: 'mensual', label: 'Mensual', Icon: BarChart3 },
                                      ] as const).filter(({ key }) => procesosInventarioViews.includes(key)).map(({ key, label, Icon }) => (
                                        <button
                                          key={key}
                                          type="button"
                                          onClick={() => setProcesosInventarioView(key)}
                                          aria-pressed={procesosInventarioView === key}
                                          className={cn(
                                            "pointer-events-auto inline-flex items-center justify-center gap-1.5 h-9 px-2 sm:px-6 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                            procesosInventarioView === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700",
                                          )}
                                        >
                                          <Icon className="h-3.5 w-3.5" />
                                          <span>{label}</span>
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                  <ProcesosInventarioMateriaPrima
                                    view={procesosInventarioView}
                                    readOnly={getProcesosLevel(`inv-materia-prima.${procesosInventarioView}`) !== 'write'}
                                    viewPermissions={{
                                      diurno: getProcesosLevel('inv-materia-prima.diario.diurno'),
                                      nocturno: getProcesosLevel('inv-materia-prima.diario.nocturno'),
                                      resumen: getProcesosLevel('inv-materia-prima.diario.resumen'),
                                    }}
                                  />
                                </div>
                              )}
                              {procesosSubTab === 'sala-jarabe' && getProcesosLevel('sala-jarabe') !== 'none' && (
                             <div className="flex flex-col h-full gap-3">
                               <div className="flex flex-col gap-2 no-print">
                                 <div className="flex items-center gap-2 pointer-events-auto">
                                   <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-11 border border-slate-200 pointer-events-auto">
                                      {([
                                        { key: 'preparacion', label: 'Preparacion', icon: FlaskConical },
                                        { key: 'consumo-lineas', label: 'Consumo en Lineas', icon: Activity },
                                        { key: 'consumo-litros', label: 'Consumo Litros', icon: Droplets },
                                        { key: 'consumo-ubb', label: 'Consumo Ubb', icon: BarChart3 },
                                        { key: 'resumen', label: 'Resumen', icon: FileText },
                                      ] as const).filter(({ key }) => salaJarabeTabs.includes(key)).map((tab) => (
                                       <button
                                         key={tab.key}
                                         onClick={() => setSalaJarabeSubTab(tab.key)}
                                         className={cn(
                                           "pointer-events-auto inline-flex items-center justify-center gap-1.5 h-9 px-2 sm:px-6 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                           salaJarabeSubTab === tab.key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                         )}
                                       >
                                         <tab.icon className="h-3.5 w-3.5" />
                                         <span className="hidden sm:inline">{tab.label}</span>
                                       </button>
                                     ))}
                                   </div>
                                   <span
                                     role="status"
                                     className={cn(
                                       'hidden text-[10px] font-bold sm:inline',
                                       [glupStore.loadError, glupStore.syncError, justyStore.loadError, justyStore.syncError, consumoLineasStore.loadError, consumoLineasStore.syncError].some(Boolean)
                                         ? 'text-red-600'
                                         : 'text-slate-500'
                                     )}
                                   >
                                     {[glupStore.syncError, justyStore.syncError, consumoLineasStore.syncError].some(Boolean)
                                       ? 'Error de sincronización'
                                       : [glupStore.loadError, justyStore.loadError, consumoLineasStore.loadError].some(Boolean)
                                         ? 'Error al cargar datos'
                                         : [glupStore.isSaving, justyStore.isSaving, consumoLineasStore.isSaving].some(Boolean)
                                       ? 'Guardando cambios...'
                                       : [glupStore.hasPendingChanges, justyStore.hasPendingChanges, consumoLineasStore.hasPendingChanges].some(Boolean)
                                         ? 'Cambios pendientes de sincronizar'
                                         : [glupStore.isLoaded, justyStore.isLoaded, consumoLineasStore.isLoaded].every(Boolean)
                                           ? 'Datos sincronizados'
                                           : 'Cargando datos...'}
                                   </span>
                                 </div>
                                 {[glupStore.loadError, glupStore.syncError, justyStore.loadError, justyStore.syncError, consumoLineasStore.loadError, consumoLineasStore.syncError]
                                   .filter((error): error is string => Boolean(error))
                                   .map((error, index) => (
                                     <p key={`${index}-${error}`} role="alert" className="text-[10px] font-bold text-red-600">{error}</p>
                                   ))}
                                  {salaJarabeSubTab === 'preparacion' && (
                                    <div className="flex items-center gap-2 pointer-events-auto">
                                      <button
                                        onClick={() => setSalaJarabeNuevaTareaOpen(true)}
                                        disabled={salaJarabeReadOnly}
                                        className="inline-flex items-center gap-2 h-9 px-4 rounded-full bg-[#006DB2] text-white font-black uppercase text-[10px] tracking-widest hover:bg-[#005a94] transition-none shadow-sm active:scale-95"
                                      >
                                        <LocalizedText text={"Tanque Preparado"} />
                                      </button>
                                      <Popover>
                                        <PopoverTrigger asChild>
                                          <button className="pointer-events-auto inline-flex items-center gap-2 h-9 pl-3 pr-4 rounded-full font-bold text-[10px] whitespace-nowrap flex-shrink-0 outline-none select-none border-0 bg-white text-slate-700 shadow-sm transition-none">
                                            <CalendarIcon className="h-3.5 w-3.5 text-primary" />
                                            <LocalizedText text={"Semana"} /> {salaJarabePrepWeekNumber}
                                          </button>
                                        </PopoverTrigger>
                                        <PopoverContent className="p-0 w-72" align="end">
                                          <div className="flex flex-col p-2">
                                            <div className="flex items-center justify-between mb-2">
                                              <button onClick={() => { const d = new Date(salaJarabePrepWeekStart); d.setFullYear(d.getFullYear() - 1); setSalaJarabePrepWeekStartDate(d); }} className="h-7 px-2 text-[10px] font-bold bg-white border border-slate-200 rounded-md hover:bg-slate-50"><LocalizedText text={"← Año"} /></button>
                                              <span className="text-[11px] font-black text-slate-700">{salaJarabePrepWeekStart.getFullYear()}</span>
                                              <button onClick={() => { const d = new Date(salaJarabePrepWeekStart); d.setFullYear(d.getFullYear() + 1); setSalaJarabePrepWeekStartDate(d); }} className="h-7 px-2 text-[10px] font-bold bg-white border border-slate-200 rounded-md hover:bg-slate-50"><LocalizedText text={"Año →"} /></button>
                                            </div>
                                            <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                                              {salaJarabePrepWeeks.map((week) => (
                                                <button
                                                  key={week.isoWeek}
                                                  onClick={() => setSalaJarabePrepWeekStartDate(week.start)}
                                                  className={cn(
                                                    "w-full text-left px-3 py-2 text-[11px] border-b border-slate-100 last:border-0 flex items-center justify-between",
                                                    salaJarabePrepWeekNumber === week.isoWeek ? "bg-slate-800 text-white" : "hover:bg-slate-50"
                                                  )}
                                                >
                                                  <span className="font-bold"><LocalizedText text={"Sem"} /> {week.isoWeek}</span>
                                                  <span className="text-[10px] opacity-70">{format(week.start, 'dd MMM', { locale: dateLocale })} - {format(week.end, 'dd MMM', { locale: dateLocale })}</span>
                                                </button>
                                              ))}
                                            </div>
                                          </div>
                                        </PopoverContent>
                                      </Popover>
                                    </div>
                                  )}
                                   {salaJarabeSubTab === 'consumo-lineas' && (
                                     <div className="flex flex-col gap-3 h-full">
                                       <div className="flex items-center gap-2 pointer-events-auto">
                                         <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-11 border border-slate-200 pointer-events-auto">
                                           {Array.from({ length: 7 }).map((_, idx) => {
                                             const n = idx + 1;
                                             return (
                                               <button
                                                 key={n}
                                                 onClick={() => setSalaJarabeLinea(n)}
                                                 className={cn(
                                                   "inline-flex items-center justify-center h-9 min-w-[2.2rem] px-2 sm:px-3 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                                   salaJarabeLinea === n ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                                 )}
                                               >
                                                 <LocalizedText text={"L"} />{n}
                                               </button>
                                             );
                                           })}
                                         </div>
                                       </div>

                                       <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                                         <div className="flex-1 rounded-2xl bg-slate-50/50 border border-slate-100">
                                           <div className="flex flex-col h-full gap-3">
                                             <div className="text-slate-400 uppercase font-black text-sm tracking-widest"><LocalizedText text={"LINEA"} /> {salaJarabeLinea}</div>
                                             <div className="flex flex-wrap items-center justify-between gap-2">
                                               <label className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                                 <LocalizedText text={"Mes"} />
                                                 <input
                                                   type="month"
                                                   aria-label={translate("Filtrar consumo por mes")}
                                                   value={format(consumoLineasMonth, 'yyyy-MM')}
                                                   onChange={(event) => handleConsumoLineasMonthChange(event.target.value)}
                                                   className="pointer-events-auto h-8 rounded-full border border-slate-200 bg-white px-3 text-[11px] font-bold normal-case tracking-normal text-slate-700"
                                                 />
                                               </label>
                                               <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                                                 <button
                                                   type="button"
                                                   onClick={() => setConsumoLineasWeekStart((current) => addDays(current, -7))}
                                                   aria-label={translate("Semana anterior")}
                                                   disabled={consumoLineasWeekStart <= firstConsumoWeekOfMonth}
                                                   className="pointer-events-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                                 >
                                                   <ChevronLeft className="h-4 w-4" />
                                                 </button>
                                                 <span className="text-center text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                                   <LocalizedText text={"Semana"} /> {getISOWeek(consumoLineasWeekStart)} <LocalizedText text={"del"} /> {format(consumoLineasWeekStart, 'd/M/yyyy')} <LocalizedText text={"a"} /> {format(consumoLineasWeekEnd, 'd/M/yyyy')}
                                                 </span>
                                                 <button
                                                   type="button"
                                                   onClick={() => setConsumoLineasWeekStart((current) => addDays(current, 7))}
                                                   aria-label={translate("Semana siguiente")}
                                                   disabled={consumoLineasWeekStart >= lastConsumoWeekOfMonth}
                                                   className="pointer-events-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                                 >
                                                   <ChevronRight className="h-4 w-4" />
                                                 </button>
                                               </div>
                                             </div>
                                             <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                                               <table className="w-full border-collapse text-[11px]">
                                                 <thead>
                                                   <tr className="bg-slate-100 text-slate-700">
                                                   <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[90px]"><LocalizedText text={"Fecha"} /></th>
                                                   <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[90px]"><LocalizedText text={"Dia"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[90px]"><LocalizedText text={"Turno"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[90px]"><LocalizedText text={"N° Tanque Conectado"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[120px]"><LocalizedText text={"Sabor"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[90px]"><LocalizedText text={"Hora Inicio"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[100px]"><LocalizedText text={"Ubb Inicial"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[120px]"><LocalizedText text={"Vol, Inicial Tanque"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[130px]"><LocalizedText text={"Volumen x UBB Inicial"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[100px]"><LocalizedText text={"Ubb Final"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[120px]"><LocalizedText text={"Vol, Final Tanque"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[130px]"><LocalizedText text={"Volumen x UBB Final"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[130px]"><LocalizedText text={"Consumo total litros"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[120px]"><LocalizedText text={"Consumo total UBB"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-slate-200 min-w-[130px]"><LocalizedText text={"Enviar a línea"} /></th>
                                                     {canDeleteConsumoLinea && (
                                                       <th className="px-2 py-2 text-center font-black uppercase tracking-wider border border-slate-200 min-w-[100px]"><LocalizedText text={"Acción"} /></th>
                                                     )}
                                                   </tr>
                                                 </thead>
                                                 <tbody>
                                                   {consumoLineasRowsForSelectedWeek.length === 0 && (
                                                     <tr><td colSpan={canDeleteConsumoLinea ? 16 : 15} className="px-2 py-4 text-center text-slate-400 uppercase font-black text-xs tracking-widest"><LocalizedText text={"Sin registros"} /></td></tr>
                                                   )}
                                                   {consumoLineasRowsForSelectedWeek.map(({ row, index }) => (
                                                     <tr key={index} className="border-b border-slate-100 hover:bg-slate-50/50">
                                                       {(['fecha','dia','turno','tanque','sabor','horaInicio','ubbInicial','volInicialTanque','volumenPorUbbInicial','ubbFinal','volFinalTanque','volumenPorUbbFinal','consumoTotalLitros','consumoTotalUbb','enviarALinea'] as const).map((field) => (
                                                         <td key={field} className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                           {field === 'turno' ? (
                                                             <select
                                                               aria-label={`Turno de la fila ${index + 1}`}
                                                               value={row.turno}
                                                               onChange={(e) => {
                                                                 const turno = e.target.value;
                                                                 if (turno === '' || turno === 'Diurno' || turno === 'Nocturno') {
                                                                   updateConsumoLineaRow(salaJarabeLinea, index, 'turno', turno);
                                                                 }
                                                               }}
                                                               disabled={salaJarabeReadOnly}
                                                               className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary"
                                                             >
                                                               <option value=""><LocalizedText text={"Seleccionar"} /></option>
                                                               <option value="Diurno"><LocalizedText text={"Diurno"} /></option>
                                                               <option value="Nocturno"><LocalizedText text={"Nocturno"} /></option>
                                                             </select>
                                                           ) : field === 'volumenPorUbbInicial' ? (
                                                             <span className="block px-1 text-slate-500">{dividirVolumenPorUbb(row.volInicialTanque, row.ubbInicial)}</span>
                                                           ) : field === 'volumenPorUbbFinal' ? (
                                                             <span className="block px-1 text-slate-500">{dividirVolumenPorUbb(row.volFinalTanque || '', row.ubbFinal || '')}</span>
                                                           ) : field === 'consumoTotalLitros' ? (
                                                             <span className="block px-1 text-slate-500">{calcularConsumo(row.volInicialTanque, row.volFinalTanque || '')}</span>
                                                           ) : field === 'consumoTotalUbb' ? (
                                                             <span className="block px-1 text-slate-500">{calcularConsumo(row.ubbInicial, row.ubbFinal || '')}</span>
                                                           ) : field === 'enviarALinea' ? (
                                                             row.enviarALinea ? (
                                                               <span className="block px-1 text-slate-500"><LocalizedText text={"Línea"} /> {row.enviarALinea}</span>
                                                             ) : (
                                                               <button
                                                                 type="button"
                                                                 onClick={() => {
                                                                   setSelectedLineaRow({ type: 'consumo', linea: salaJarabeLinea, rowIndex: index });
                                                                   setSelectedLinea(null);
                                                                   setLineaModalOpen(true);
                                                                 }}
                                                                 disabled={salaJarabeReadOnly}
                                                                 className="h-8 rounded-full bg-blue-600 px-3 text-[10px] font-black uppercase tracking-widest text-white hover:bg-blue-700"
                                                               >
                                                                 <LocalizedText text={"Enviar"} />
                                                               </button>
                                                             )
                                                           ) : field === 'dia' || field === 'tanque' || field === 'sabor' || field === 'ubbInicial' || field === 'volInicialTanque' ? (
                                                             <span className="block px-1 text-slate-500">{row[field]}</span>
                                                           ) : (
                                                             <input
                                                               type={field === 'fecha' ? 'date' : field === 'ubbFinal' || field === 'volFinalTanque' ? 'number' : 'text'}
                                                               step={field === 'ubbFinal' || field === 'volFinalTanque' ? 'any' : undefined}
                                                               value={row[field] || ''}
                                                               onChange={(e) => updateConsumoLineaRow(salaJarabeLinea, index, field, e.target.value)}
                                                               disabled={salaJarabeReadOnly}
                                                               className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary"
                                                             />
                                                           )}
                                                         </td>
                                                       ))}
                                                       {canDeleteConsumoLinea && (
                                                         <td className="border border-slate-100 px-2 py-2 text-center">
                                                           <button
                                                             type="button"
                                                             onClick={() => deleteConsumoLineaRow(salaJarabeLinea, index)}
                                                             disabled={deletingConsumoLineaKey !== null || salaJarabeReadOnly}
                                                             aria-label={`Eliminar tanque ${row.tanque} de Línea ${salaJarabeLinea}`}
                                                             title={deletingConsumoLineaKey === `${salaJarabeLinea}:${index}` ? 'Guardando eliminación...' : 'Eliminar tanque y devolver la preparación a estado inicial'}
                                                             className="inline-flex h-8 items-center justify-center gap-1 rounded-full bg-red-600 px-3 text-[10px] font-black uppercase tracking-widest text-white hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
                                                           >
                                                             <Trash2 className="h-3.5 w-3.5" />
                                                             {deletingConsumoLineaKey === `${salaJarabeLinea}:${index}` ? 'Guardando...' : 'Eliminar'}
                                                           </button>
                                                         </td>
                                                       )}
                                                     </tr>
                                                   ))}
                                                 </tbody>
                                               </table>
                                             </div>
                                           </div>
                                         </div>
                                       </div>
                                     </div>
                                   )}
                               </div>
                               {salaJarabeSubTab !== 'consumo-lineas' && (
                                 <div className="flex-1 bg-white rounded-[2.5rem] p-4">
                                   <div className="flex-1 rounded-2xl bg-slate-50/50 border border-slate-100">
                                     <div className="flex flex-col h-full gap-3">
                                      {salaJarabeSubTab === 'preparacion' && (
                                        <div className="flex flex-col h-full gap-3">
                                          <div className="flex items-center gap-2 no-print">
                                            <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-11 border border-slate-200 pointer-events-auto">
                                              {[
                                                { key: 'glup', label: 'Glup' },
                                                { key: 'justy', label: 'Justy' },
                                              ].map((tab) => (
                                                <button
                                                  key={tab.key}
                                                  onClick={() => setPreparacionTab(tab.key as any)}
                                                  className={cn(
                                                    "pointer-events-auto inline-flex items-center justify-center gap-1.5 h-9 px-2 sm:px-6 rounded-full font-bold text-[10px] uppercase tracking-widest whitespace-nowrap flex-shrink-0 outline-none focus:ring-0 border-0 select-none transition-none active:scale-95 transform-none",
                                                    preparacionTab === tab.key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                                                  )}
                                                >
                                                  {tab.label}
                                                </button>
                                              ))}
                                            </div>
                                          </div>
                                          <div className="flex-1 overflow-x-auto">
                                             {preparacionTab === 'glup' && (
                                               <table className="w-full border-collapse text-[11px]">
                                                  <thead>
                                                    <tr className="bg-[#002D82] text-white">
                                                      <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[90px]"><LocalizedText text={"Fecha"} /></th>
                                                      <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[90px]"><LocalizedText text={"Hora"} /></th>
                                                      <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[90px]"><LocalizedText text={"Sala"} /></th>
                                                      <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[90px]"><LocalizedText text={"N° Tanques"} /></th>
                                                      <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[120px]"><LocalizedText text={"Sabor"} /></th>
                                                   <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[100px]"><LocalizedText text={"Litros"} /></th>
                                                    <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[100px]"><LocalizedText text={"Ubb"} /></th>
                                                    <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[100px]"><LocalizedText text={"Brix°"} /></th>
                                                    <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[100px]"><LocalizedText text={"Estado"} /></th>
                                                    <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[140px]"><LocalizedText text={"Enviar a Linea"} /></th>
                                                    {showRevisionColumn && (<th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[160px]"><LocalizedText text={"Revisión"} /></th>)}
                                                    </tr>
                                                 </thead>
                                                   <tbody>
                                                      {filteredGlupRows.length === 0 && (
                                                         <tr><td colSpan={showRevisionColumn ? 11 : 10} className="px-2 py-4 text-center text-slate-400 uppercase font-black text-xs tracking-widest"><LocalizedText text={"Sin registros"} /></td></tr>
                                                     )}
                                                    {filteredGlupRows.map((row, idx) => (
                                                      <tr key={idx} className="border-b border-slate-100 hover:bg-slate-50/50">
                                                         {(() => {
                                                            const isEditing = !salaJarabeReadOnly && revisionEditingRow?.type === 'glup' && revisionEditingRow.id === row.id;
                                                            const form = isEditing ? revisionEditForm : null;
                                                             const editable = !isEditing && canEditRow(row);
                                                             const showInput = isEditing || editable;
                                                              const cellValue = (field: 'fecha' | 'hora' | 'sala' | 'numeroTanques' | 'sabor' | 'litros' | 'ubb' | 'brix' | 'estado' | 'enviarALinea') => {
                                                                if (isEditing) {
                                                                  if (field === 'enviarALinea') {
                                                                    const val = form?.enviarALinea;
                                                                    return val === null || val === undefined ? '' : String(val);
                                                                  }
                                                                  return form?.[field] ?? '';
                                                                }
                                                                if (field === 'enviarALinea') {
                                                                  return row.enviarALinea === null ? '' : String(row.enviarALinea);
                                                                }
                                                                return row[field];
                                                              };
                                                              const cellOnChange = (field: 'fecha' | 'hora' | 'sala' | 'numeroTanques' | 'sabor' | 'litros' | 'ubb' | 'brix' | 'estado' | 'enviarALinea', value: string) => {
                                                                if (isEditing) {
                                                                  const updates: any = { [field]: value };
                                                                  if (field === 'enviarALinea') {
                                                                    updates.enviarALinea = value === '' ? null : Number(value);
                                                                  }
                                                                  setRevisionEditForm({ ...(form as any), ...updates });
                                                                } else if (editable) {
                                                                  const updates: any = { [field]: value };
                                                                  if (field === 'enviarALinea') {
                                                                    updates.enviarALinea = value === '' ? null : Number(value);
                                                                  }
                                                                  updateRow('glup', row.id, updates as any);
                                                                }
                                                              };
                                                            return (
                                                              <>
                                                               <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                  {showInput ? (<input value={cellValue('fecha')} onChange={(e) => cellOnChange('fecha', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.fecha}
                                                                </td>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                  {showInput ? (<input value={cellValue('hora')} onChange={(e) => cellOnChange('hora', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.hora}
                                                                </td>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                  {showInput ? (<input value={cellValue('sala')} onChange={(e) => cellOnChange('sala', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.sala}
                                                                </td>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                  {showInput ? (<input value={cellValue('numeroTanques')} onChange={(e) => cellOnChange('numeroTanques', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.numeroTanques}
                                                                </td>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                  {showInput ? (<input value={cellValue('sabor')} onChange={(e) => cellOnChange('sabor', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.sabor}
                                                                </td>
                                                               <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                  {showInput ? (<input value={cellValue('litros')} onChange={(e) => cellOnChange('litros', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.litros}
                                                               </td>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                   {showInput ? (<input value={cellValue('ubb')} onChange={(e) => cellOnChange('ubb', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.ubb}
                                                                </td>
                                                                 <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                    {showInput ? (<input value={cellValue('brix')} onChange={(e) => cellOnChange('brix', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.brix}
                                                                 </td>
                                                                   <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                   {showInput ? (
                                                                     <select value={cellValue('estado')} onChange={(e) => cellOnChange('estado', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary">
                                                                       <option value="preparado"><LocalizedText text={"Preparado"} /></option>
                                                                       <option value="enviado a linea"><LocalizedText text={"Enviado a linea"} /></option>
                                                                       <option value="retenido"><LocalizedText text={"Retenido"} /></option>
                                                                       <option value="liberado"><LocalizedText text={"Liberado"} /></option>
                                                                     </select>
                                                                   ) : isProcjUser && !salaJarabeReadOnly ? (
                                                                     <button onClick={() => { setSelectedEstadoRow({ id: row.id, type: 'glup' }); setEstadoModalOpen(true); }} className={`h-8 px-3 rounded-full font-black uppercase text-[10px] tracking-widest transition-none ${
                                                                       row.estado === 'preparado' ? 'bg-blue-600 text-white' :
                                                                       row.estado === 'retenido' ? 'bg-amber-500 text-white' :
                                                                       row.estado === 'liberado' ? 'bg-emerald-600 text-white' :
                                                                       row.estado === 'enviado a linea' ? 'bg-orange-500 text-white' :
                                                                       'bg-slate-100 text-slate-700'
                                                                     }`}>
                                                                       {row.estado}
                                                                     </button>
                                                                   ) : (
                                                                     row.estado
                                                                   )}
                                                                 </td>
                                                                 <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                   {showInput ? (
                                                                     <select value={cellValue('enviarALinea')} onChange={(e) => cellOnChange('enviarALinea', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary">
                                                                       <option value=""><LocalizedText text={"Ninguna"} /></option>
                                                                       {[1,2,3,4,5,6,7].map(n => <option key={n} value={String(n)}><LocalizedText text={"Linea"} /> {n}</option>)}
                                                                     </select>
                                                                   ) : row.estado !== 'preparado' && row.enviarALinea ? `Linea ${row.enviarALinea}` : (
                                                                      <button disabled={salaJarabeReadOnly} onClick={() => { setSelectedLineaRow({ id: row.id, type: 'glup' }); setSelectedLinea(null); setLineaModalOpen(true); }} className="h-8 px-3 rounded-full bg-blue-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-blue-700 transition-none disabled:opacity-50"><LocalizedText text={"Enviar"} /></button>
                                                                   )}
                                                                 </td>
                                                                {showRevisionColumn && (
                                                                  <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                    {(() => {
                                                                      if (isEditing) {
                                                                        return (
                                                                          <button onClick={() => {
                                                                            if (!revisionEditForm) return;
                                                                            updateRow('glup', row.id, revisionEditForm);
                                                                            setRevisionEditingRow(null);
                                                                            setRevisionEditForm(null);
                                                                            setGlupRows((prev) => prev.map((r) => r.id === row.id ? { ...r, editando: false, editandoPor: null } : r));
                                                                          }} className="h-8 px-3 rounded-full bg-emerald-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-emerald-700 transition-none"><LocalizedText text={"Guardar"} /></button>
                                                                        );
                                                                      }
                                                                      if (row.editando) {
                                                                        return (
                                                                          <button onClick={() => {
                                                                            setGlupRows((prev) => prev.map((r) => r.id === row.id ? { ...r, editando: false, editandoPor: null } : r));
                                                                          }} className="h-8 px-3 rounded-full bg-emerald-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-emerald-700 transition-none"><LocalizedText text={"Guardar"} /></button>
                                                                        );
                                                                      }
                                                                      if (isRevisionUser) {
                                                                        return (
                                                                          <div className="flex items-center gap-1">
                                                                             <button onClick={() => deleteRow('glup', row.id)} className="h-8 px-3 rounded-full bg-red-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-red-700 transition-none"><LocalizedText text={"Eliminar"} /></button>
                                                                               <button onClick={() => { setRevisionEditingRow({ id: row.id, type: 'glup', scope: 'privileged' }); setRevisionEditForm({ fecha: row.fecha, hora: row.hora, sala: row.sala, numeroTanques: row.numeroTanques, sabor: row.sabor, litros: row.litros, ubb: row.ubb, brix: row.brix, estado: row.estado, enviarALinea: row.enviarALinea }); }} className="h-8 px-3 rounded-full bg-amber-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-amber-700 transition-none"><LocalizedText text={"Editar"} /></button>
                                                                              <button onClick={() => { setRevisionEditingRow({ id: row.id, type: 'glup', scope: 'public' }); setRevisionEditForm({ fecha: row.fecha, hora: row.hora, sala: row.sala, numeroTanques: row.numeroTanques, sabor: row.sabor, litros: row.litros, ubb: row.ubb, brix: row.brix, estado: row.estado, enviarALinea: row.enviarALinea }); setGlupRows((prev) => prev.map((r) => r.id === row.id ? { ...r, editando: true, editandoPor: user?.id || null } : r)); }} className="h-8 px-3 rounded-full bg-blue-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-blue-700 transition-none"><LocalizedText text={"Habilitar Edicion"} /></button>
                                                                          </div>
                                                                        );
                                                                      }
                                                                      return null;
                                                                    })()}
                                                                  </td>
                                                                )}
                                                            </>
                                                          );
                                                        })()}
                                                      </tr>
                                                    ))}
                                                 </tbody>
                                              </table>
                                            )}
                                               {preparacionTab === 'justy' && (
                                                 <table className="w-full border-collapse text-[11px]">
                                                   <thead>
                                                     <tr className="bg-[#002D82] text-white">
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[90px]"><LocalizedText text={"Fecha"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[90px]"><LocalizedText text={"Hora"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[90px]"><LocalizedText text={"Sala"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[90px]"><LocalizedText text={"N° Tanques"} /></th>
                                                     <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[120px]"><LocalizedText text={"Sabor"} /></th>
                                                    <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[100px]"><LocalizedText text={"Litros"} /></th>
                                                    <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[100px]"><LocalizedText text={"Ubb"} /></th>
                                                    <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[100px]"><LocalizedText text={"Brix°"} /></th>
                                                    <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[100px]"><LocalizedText text={"Estado"} /></th>
                                                    <th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[140px]"><LocalizedText text={"Enviar a Linea"} /></th>
                                                    {showRevisionColumn && (<th className="px-2 py-2 text-left font-black uppercase tracking-wider border border-white/10 min-w-[160px]"><LocalizedText text={"Revisión"} /></th>)}
                                                    </tr>
                                                  </thead>
                                                    <tbody>
                                                       {filteredJustyRows.length === 0 && (
                                                         <tr><td colSpan={showRevisionColumn ? 11 : 10} className="px-2 py-4 text-center text-slate-400 uppercase font-black text-xs tracking-widest"><LocalizedText text={"Sin registros"} /></td></tr>
                                                      )}
                                                     {filteredJustyRows.map((row, idx) => (
                                                       <tr key={idx} className="border-b border-slate-100 hover:bg-slate-50/50">
                                                          {(() => {
                                                             const isEditing = !salaJarabeReadOnly && revisionEditingRow?.type === 'justy' && revisionEditingRow.id === row.id;
                                                            const form = isEditing ? revisionEditForm : null;
                                                             const editable = !isEditing && canEditRow(row);
                                                             const showInput = isEditing || editable;
                                                              const cellValue = (field: 'fecha' | 'hora' | 'sala' | 'numeroTanques' | 'sabor' | 'litros' | 'ubb' | 'brix' | 'estado' | 'enviarALinea') => {
                                                                if (isEditing) {
                                                                  if (field === 'enviarALinea') {
                                                                    const val = form?.enviarALinea;
                                                                    return val === null || val === undefined ? '' : String(val);
                                                                  }
                                                                  return form?.[field] ?? '';
                                                                }
                                                                if (field === 'enviarALinea') {
                                                                  return row.enviarALinea === null ? '' : String(row.enviarALinea);
                                                                }
                                                                return row[field];
                                                              };
                                                              const cellOnChange = (field: 'fecha' | 'hora' | 'sala' | 'numeroTanques' | 'sabor' | 'litros' | 'ubb' | 'brix' | 'estado' | 'enviarALinea', value: string) => {
                                                                if (isEditing) {
                                                                  const updates: any = { [field]: value };
                                                                  if (field === 'enviarALinea') {
                                                                    updates.enviarALinea = value === '' ? null : Number(value);
                                                                  }
                                                                  setRevisionEditForm({ ...(form as any), ...updates });
                                                                } else if (editable) {
                                                                  const updates: any = { [field]: value };
                                                                  if (field === 'enviarALinea') {
                                                                    updates.enviarALinea = value === '' ? null : Number(value);
                                                                  }
                                                                  updateRow('justy', row.id, updates as any);
                                                                }
                                                              };
                                                            return (
                                                              <>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                  {showInput ? (<input value={cellValue('fecha')} onChange={(e) => cellOnChange('fecha', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.fecha}
                                                                </td>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                  {showInput ? (<input value={cellValue('hora')} onChange={(e) => cellOnChange('hora', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.hora}
                                                                </td>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                  {showInput ? (<input value={cellValue('sala')} onChange={(e) => cellOnChange('sala', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.sala}
                                                                </td>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                  {showInput ? (<input value={cellValue('numeroTanques')} onChange={(e) => cellOnChange('numeroTanques', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.numeroTanques}
                                                                </td>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                  {showInput ? (<input value={cellValue('sabor')} onChange={(e) => cellOnChange('sabor', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.sabor}
                                                                </td>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                  {showInput ? (<input value={cellValue('litros')} onChange={(e) => cellOnChange('litros', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.litros}
                                                                </td>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                   {showInput ? (<input value={cellValue('ubb')} onChange={(e) => cellOnChange('ubb', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.ubb}
                                                                </td>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                   {showInput ? (<input value={cellValue('brix')} onChange={(e) => cellOnChange('brix', e.target.value)} className="w-full h-8 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />) : row.brix}
                                                                </td>
                                                                 <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                 {isProcjUser && !salaJarabeReadOnly ? (
                                                                   <button onClick={() => { setSelectedEstadoRow({ id: row.id, type: 'justy' }); setEstadoModalOpen(true); }} className={`h-8 px-3 rounded-full font-black uppercase text-[10px] tracking-widest transition-none ${
                                                                     row.estado === 'preparado' ? 'bg-blue-600 text-white' :
                                                                     row.estado === 'retenido' ? 'bg-amber-500 text-white' :
                                                                     row.estado === 'liberado' ? 'bg-emerald-600 text-white' :
                                                                     row.estado === 'enviado a linea' ? 'bg-orange-500 text-white' :
                                                                     'bg-slate-100 text-slate-700'
                                                                   }`}>
                                                                     {row.estado}
                                                                   </button>
                                                                 ) : (
                                                                   row.estado
                                                                 )}
                                                               </td>
                                                                <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                  {row.estado !== 'preparado' && row.enviarALinea ? `Linea ${row.enviarALinea}` : (
                                                                     <button disabled={salaJarabeReadOnly} onClick={() => { setSelectedLineaRow({ id: row.id, type: 'justy' }); setSelectedLinea(null); setLineaModalOpen(true); }} className="h-8 px-3 rounded-full bg-blue-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-blue-700 transition-none disabled:opacity-50"><LocalizedText text={"Enviar"} /></button>
                                      )}
                                                                </td>
                                                                {showRevisionColumn && (
                                                                  <td className="px-2 py-2 border border-slate-100 text-[11px] font-bold text-slate-700">
                                                                    {(() => {
                                                                       if (isEditing) {
                                                                         return (
                                                                            <button onClick={() => {
                                                                             if (!revisionEditForm) return;
                                                                             updateRow('justy', row.id, revisionEditForm);
                                                                             setRevisionEditingRow(null);
                                                                             setRevisionEditForm(null);
                                                                             setJustyRows((prev) => prev.map((r) => r.id === row.id ? { ...r, editando: false, editandoPor: null } : r));
                                                                           }} className="h-8 px-3 rounded-full bg-emerald-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-emerald-700 transition-none"><LocalizedText text={"Guardar"} /></button>
                                                                         );
                                                                       }
                                                                       if (row.editando) {
                                                                         return (
                                                                           <button onClick={() => {
                                                                             setJustyRows((prev) => prev.map((r) => r.id === row.id ? { ...r, editando: false, editandoPor: null } : r));
                                                                           }} className="h-8 px-3 rounded-full bg-emerald-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-emerald-700 transition-none"><LocalizedText text={"Guardar"} /></button>
                                                                         );
                                                                       }
                                                                       if (isRevisionUser) {
                                                                        return (
                                                                          <div className="flex items-center gap-1">
                                                                             <button onClick={() => deleteRow('justy', row.id)} className="h-8 px-3 rounded-full bg-red-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-red-700 transition-none"><LocalizedText text={"Eliminar"} /></button>
                                                                              <button onClick={() => { setRevisionEditingRow({ id: row.id, type: 'justy', scope: 'privileged' }); setRevisionEditForm({ fecha: row.fecha, hora: row.hora, sala: row.sala, numeroTanques: row.numeroTanques, sabor: row.sabor, litros: row.litros, ubb: row.ubb, brix: row.brix, estado: row.estado, enviarALinea: row.enviarALinea }); }} className="h-8 px-3 rounded-full bg-amber-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-amber-700 transition-none"><LocalizedText text={"Editar"} /></button>
                                                                               <button onClick={() => { setRevisionEditingRow({ id: row.id, type: 'justy', scope: 'public' }); setRevisionEditForm({ fecha: row.fecha, hora: row.hora, sala: row.sala, numeroTanques: row.numeroTanques, sabor: row.sabor, litros: row.litros, ubb: row.ubb, brix: row.brix, estado: row.estado, enviarALinea: row.enviarALinea }); setJustyRows((prev) => prev.map((r) => r.id === row.id ? { ...r, editando: true, editandoPor: user?.id || null } : r)); }} className="h-8 px-3 rounded-full bg-blue-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-blue-700 transition-none"><LocalizedText text={"Habilitar Edicion"} /></button>
                                                                          </div>
                                                                        );
                                                                      }
                                                                      return null;
                                                                    })()}
                                                                  </td>
                                                                )}
                                                             </>
                                                           );
                                                         })()}
                                                       </tr>
                                                     ))}
                                                  </tbody>
                                                </table>
                                              )}
                                          </div>
                                        </div>
                                      )}
                                      {salaJarabeSubTab === 'consumo-litros' && (
                                        <div className="flex min-h-0 flex-1 flex-col gap-3">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center rounded-full border border-slate-200 bg-slate-100/50 p-1">
                                              {([
                                                { id: 'diario', label: 'Diario' },
                                                { id: 'semanal', label: 'Semanal' },
                                                { id: 'mensual', label: 'Mensual' },
                                              ] as const).map((section) => (
                                                <button
                                                  key={section.id}
                                                  type="button"
                                                  onClick={() => setConsumoLitrosSection(section.id)}
                                                  aria-pressed={consumoLitrosSection === section.id}
                                                  className={cn(
                                                    'h-8 rounded-full px-4 text-[10px] font-bold uppercase tracking-widest',
                                                    consumoLitrosSection === section.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                                                  )}
                                                >
                                                  {section.label}
                                                </button>
                                              ))}
                                            </div>
                                            {consumoLitrosSection === 'diario' && (
                                              <label className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                                <LocalizedText text={"Fecha"} />
                                                <input
                                                  type="date"
                                                  aria-label={translate("Fecha del consumo de litros diario")}
                                                  value={format(consumoLitrosDailyDate, 'yyyy-MM-dd')}
                                                  onChange={(event) => {
                                                    const date = parseFecha(event.target.value);
                                                    if (date) setConsumoLitrosDailyDate(date);
                                                  }}
                                                  className="pointer-events-auto h-8 rounded-full border border-slate-200 bg-white px-3 text-[11px] font-bold normal-case tracking-normal text-slate-700"
                                                />
                                              </label>
                                            )}
                                            {consumoLitrosSection === 'semanal' && (
                                              <div className="flex flex-wrap items-center justify-end gap-3">
                                                <label className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                                  <LocalizedText text={"Mes"} />
                                                  <input
                                                    type="month"
                                                    aria-label={translate("Mes del resumen semanal de consumo de litros")}
                                                    value={format(consumoLitrosWeeklyMonth, 'yyyy-MM')}
                                                    onChange={(event) => handleConsumoLitrosWeeklyMonthChange(event.target.value)}
                                                    className="pointer-events-auto h-8 rounded-full border border-slate-200 bg-white px-3 text-[11px] font-bold normal-case tracking-normal text-slate-700"
                                                  />
                                                </label>
                                                <div className="flex min-w-[280px] items-center justify-between gap-2">
                                                  <button
                                                    type="button"
                                                    onClick={() => setConsumoLitrosWeeklyDate((current) => addDays(current, -7))}
                                                    aria-label={translate("Semana anterior")}
                                                    disabled={consumoLitrosSelectedWeekStart <= consumoLitrosFirstWeekOfMonth}
                                                    className="pointer-events-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                                  >
                                                    <ChevronLeft className="h-4 w-4" />
                                                  </button>
                                                  <span className="text-center text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                                    <LocalizedText text={"Semana"} /> {getISOWeek(consumoLitrosSelectedWeekStart)} <LocalizedText text={"del"} /> {format(consumoLitrosSelectedWeekStart, 'd/M/yyyy')} <LocalizedText text={"a"} /> {format(addDays(consumoLitrosSelectedWeekStart, 6), 'd/M/yyyy')}
                                                  </span>
                                                  <button
                                                    type="button"
                                                    onClick={() => setConsumoLitrosWeeklyDate((current) => addDays(current, 7))}
                                                    aria-label={translate("Semana siguiente")}
                                                    disabled={consumoLitrosSelectedWeekStart >= consumoLitrosLastWeekOfMonth}
                                                    className="pointer-events-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                                  >
                                                    <ChevronRight className="h-4 w-4" />
                                                  </button>
                                                </div>
                                              </div>
                                            )}
                                            {consumoLitrosSection === 'mensual' && (
                                              <label className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                                <LocalizedText text={"Mes / Año"} />
                                                <input
                                                  type="month"
                                                  aria-label={translate("Mes y año del consumo de litros mensual")}
                                                  value={format(consumoLitrosMonthlyDate, 'yyyy-MM')}
                                                  onChange={(event) => {
                                                    const [year, month] = event.target.value.split('-').map(Number);
                                                    if (Number.isInteger(year) && Number.isInteger(month) && month >= 1 && month <= 12) {
                                                      setConsumoLitrosMonthlyDate(new Date(year, month - 1, 1));
                                                    }
                                                  }}
                                                  className="pointer-events-auto h-8 rounded-full border border-slate-200 bg-white px-3 text-[11px] font-bold normal-case tracking-normal text-slate-700"
                                                />
                                              </label>
                                            )}
                                          </div>
                                          <p className="text-[10px] text-slate-500">
                                            <LocalizedText text={"Litros consumidos = volumen inicial − volumen final. Solo se incluyen registros con fecha y ambas lecturas completas."} />
                                          </p>
                                          {consumoLitrosSection === 'diario' && renderConsumoLitrosTable(startOfDay(consumoLitrosDailyDate), endOfDay(consumoLitrosDailyDate))}
                                          {consumoLitrosSection === 'semanal' && renderConsumoLitrosTable(
                                            consumoLitrosSelectedWeekStart,
                                            endOfDay(addDays(consumoLitrosSelectedWeekStart, 6))
                                          )}
                                          {consumoLitrosSection === 'mensual' && renderConsumoLitrosTable(
                                            startOfMonth(consumoLitrosMonthlyDate),
                                            endOfDay(endOfMonth(consumoLitrosMonthlyDate))
                                          )}
                                        </div>
                                      )}
                                      {salaJarabeSubTab === 'consumo-ubb' && (
                                        <div className="flex min-h-0 flex-1 flex-col gap-3">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center rounded-full border border-slate-200 bg-slate-100/50 p-1">
                                              {([
                                                { id: 'diario', label: 'Diario' },
                                                { id: 'semanal', label: 'Semanal' },
                                                { id: 'mensual', label: 'Mensual' },
                                              ] as const).map((section) => (
                                                <button
                                                  key={section.id}
                                                  type="button"
                                                  onClick={() => setConsumoUbbSection(section.id)}
                                                  aria-pressed={consumoUbbSection === section.id}
                                                  className={cn(
                                                    'h-8 rounded-full px-4 text-[10px] font-bold uppercase tracking-widest',
                                                    consumoUbbSection === section.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                                                  )}
                                                >
                                                  {section.label}
                                                </button>
                                              ))}
                                            </div>
                                            {consumoUbbSection === 'diario' && (
                                              <label className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                                <LocalizedText text={"Fecha"} />
                                                <input
                                                  type="date"
                                                  aria-label={translate("Fecha del consumo UBB diario")}
                                                  value={format(consumoUbbDailyDate, 'yyyy-MM-dd')}
                                                  onChange={(event) => {
                                                    const date = parseFecha(event.target.value);
                                                    if (date) setConsumoUbbDailyDate(date);
                                                  }}
                                                  className="pointer-events-auto h-8 rounded-full border border-slate-200 bg-white px-3 text-[11px] font-bold normal-case tracking-normal text-slate-700"
                                                />
                                              </label>
                                            )}
                                            {consumoUbbSection === 'semanal' && (
                                              <div className="flex flex-wrap items-center justify-end gap-3">
                                                <label className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                                  <LocalizedText text={"Mes"} />
                                                  <input
                                                    type="month"
                                                    aria-label={translate("Mes del resumen semanal de consumo UBB")}
                                                    value={format(consumoUbbWeeklyMonth, 'yyyy-MM')}
                                                    onChange={(event) => handleConsumoUbbWeeklyMonthChange(event.target.value)}
                                                    className="pointer-events-auto h-8 rounded-full border border-slate-200 bg-white px-3 text-[11px] font-bold normal-case tracking-normal text-slate-700"
                                                  />
                                                </label>
                                                <div className="flex min-w-[280px] items-center justify-between gap-2">
                                                  <button
                                                    type="button"
                                                    onClick={() => setConsumoUbbWeeklyDate((current) => addDays(current, -7))}
                                                    aria-label={translate("Semana anterior")}
                                                    disabled={consumoUbbSelectedWeekStart <= consumoUbbFirstWeekOfMonth}
                                                    className="pointer-events-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                                  >
                                                    <ChevronLeft className="h-4 w-4" />
                                                  </button>
                                                  <span className="text-center text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                                    <LocalizedText text={"Semana"} /> {getISOWeek(consumoUbbSelectedWeekStart)} <LocalizedText text={"del"} /> {format(consumoUbbSelectedWeekStart, 'd/M/yyyy')} <LocalizedText text={"a"} /> {format(addDays(consumoUbbSelectedWeekStart, 6), 'd/M/yyyy')}
                                                  </span>
                                                  <button
                                                    type="button"
                                                    onClick={() => setConsumoUbbWeeklyDate((current) => addDays(current, 7))}
                                                    aria-label={translate("Semana siguiente")}
                                                    disabled={consumoUbbSelectedWeekStart >= consumoUbbLastWeekOfMonth}
                                                    className="pointer-events-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                                  >
                                                    <ChevronRight className="h-4 w-4" />
                                                  </button>
                                                </div>
                                              </div>
                                            )}
                                            {consumoUbbSection === 'mensual' && (
                                              <label className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                                <LocalizedText text={"Mes / Año"} />
                                                <input
                                                  type="month"
                                                  aria-label={translate("Mes y año del consumo UBB mensual")}
                                                  value={format(consumoUbbMonthlyDate, 'yyyy-MM')}
                                                  onChange={(event) => {
                                                    const [year, month] = event.target.value.split('-').map(Number);
                                                    if (Number.isInteger(year) && Number.isInteger(month) && month >= 1 && month <= 12) {
                                                      setConsumoUbbMonthlyDate(new Date(year, month - 1, 1));
                                                    }
                                                  }}
                                                  className="pointer-events-auto h-8 rounded-full border border-slate-200 bg-white px-3 text-[11px] font-bold normal-case tracking-normal text-slate-700"
                                                />
                                              </label>
                                            )}
                                          </div>
                                          {consumoUbbSection === 'diario' && renderConsumoUbbTable(startOfDay(consumoUbbDailyDate), endOfDay(consumoUbbDailyDate))}
                                          {consumoUbbSection === 'semanal' && renderConsumoUbbTable(
                                            consumoUbbSelectedWeekStart,
                                            endOfDay(addDays(consumoUbbSelectedWeekStart, 6))
                                          )}
                                          {consumoUbbSection === 'mensual' && renderConsumoUbbTable(
                                            startOfMonth(consumoUbbMonthlyDate),
                                            endOfDay(endOfMonth(consumoUbbMonthlyDate))
                                          )}
                                        </div>
                                      )}
                                      {salaJarabeSubTab === 'resumen' && (
                                        <div className="text-slate-400 uppercase font-black text-sm tracking-widest"><LocalizedText text={"Resumen"} /></div>
                                      )}
                                     </div>
                                   </div>
                                 </div>
                               )}
                                {salaJarabeSubTab === 'preparacion' && salaJarabeNuevaTareaOpen && (
                                  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
                                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg mx-4 p-6">
                                      <div className="flex items-center justify-between mb-4">
                                        <h3 className="text-slate-900 font-black uppercase tracking-widest text-sm"><LocalizedText text={"Nueva Tarea"} /></h3>
                                        <button onClick={() => setSalaJarabeNuevaTareaOpen(false)} className="text-slate-500 hover:text-slate-900">✕</button>
                                      </div>
                                      <div className="flex flex-col gap-3">
                                         <div className="grid grid-cols-2 gap-3">
                                           <div>
                                             <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1"><LocalizedText text={"Fecha"} /></label>
                                             <input type="date" value={nuevaTarea.fecha} onChange={(e) => setNuevaTarea({ ...nuevaTarea, fecha: e.target.value })} className="w-full h-9 px-3 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />
                                           </div>
                                           <div>
                                             <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1"><LocalizedText text={"Hora"} /></label>
                                             <input type="time" value={nuevaTarea.hora} onChange={(e) => setNuevaTarea({ ...nuevaTarea, hora: e.target.value })} className="w-full h-9 px-3 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />
                                           </div>
                                         </div>
                                          <div>
                                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1"><LocalizedText text={"Sala"} /></label>
                                            <input type="text" value={nuevaTarea.sala} onChange={(e) => setNuevaTarea({ ...nuevaTarea, sala: e.target.value })} className="w-full h-9 px-3 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />
                                          </div>
                                          <div>
                                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1"><LocalizedText text={"N° Tanques"} /></label>
                                            <input type="number" value={nuevaTarea.numeroTanques} onChange={(e) => setNuevaTarea({ ...nuevaTarea, numeroTanques: e.target.value })} className="w-full h-9 px-3 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />
                                          </div>
                                        <div>
                                          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1"><LocalizedText text={"Sabor"} /></label>
                                          <select value={nuevaTarea.sabor} onChange={(e) => setNuevaTarea({ ...nuevaTarea, sabor: e.target.value })} className="w-full h-9 px-3 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary">
                                            <option value=""><LocalizedText text={"Seleccionar sabor"} /></option>
                                            <optgroup label="GLUP">
                                              <option value="GLUP COLA"><LocalizedText text={"GLUP COLA"} /></option>
                                              <option value="GLUP FRESH"><LocalizedText text={"GLUP FRESH"} /></option>
                                              <option value="GLUP UVA"><LocalizedText text={"GLUP UVA"} /></option>
                                              <option value="GLUP PIÑA"><LocalizedText text={"GLUP PIÑA"} /></option>
                                              <option value="GLUP NARANJA"><LocalizedText text={"GLUP NARANJA"} /></option>
                                              <option value="GLUP KOLITA"><LocalizedText text={"GLUP KOLITA"} /></option>
                                              <option value="GLUP MANZANA VERDE"><LocalizedText text={"GLUP MANZANA VERDE"} /></option>
                                              <option value="GLUP PONCHE"><LocalizedText text={"GLUP PONCHE"} /></option>
                                              <option value="GLUP CHICLE"><LocalizedText text={"GLUP CHICLE"} /></option>
                                              <option value="GLUP PIÑA PARCHITA"><LocalizedText text={"GLUP PIÑA PARCHITA"} /></option>
                                              <option value="GLUP MANZANA ROJA"><LocalizedText text={"GLUP MANZANA ROJA"} /></option>
                                            </optgroup>
                                            <optgroup label="JUSTY / VITA TEA">
                                              <option value="JUSTY NARANJA"><LocalizedText text={"JUSTY NARANJA"} /></option>
                                              <option value="JUSTY DURAZNO"><LocalizedText text={"JUSTY DURAZNO"} /></option>
                                              <option value="JUSTY PERA"><LocalizedText text={"JUSTY PERA"} /></option>
                                              <option value="JUSTY MANZANA"><LocalizedText text={"JUSTY MANZANA"} /></option>
                                              <option value="JUSTY LIMON"><LocalizedText text={"JUSTY LIMON"} /></option>
                                              <option value="JUSTY TAMARINDO"><LocalizedText text={"JUSTY TAMARINDO"} /></option>
                                              <option value="VITA TEA DURAZNO"><LocalizedText text={"VITA TEA DURAZNO"} /></option>
                                              <option value="VITA TEA LIMON"><LocalizedText text={"VITA TEA LIMON"} /></option>
                                            </optgroup>
                                          </select>
                                        </div>
                                        <div className="grid grid-cols-2 gap-3">
                                          <div>
                                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1"><LocalizedText text={"Litros"} /></label>
                                            <input type="number" value={nuevaTarea.litros} onChange={(e) => setNuevaTarea({ ...nuevaTarea, litros: e.target.value })} className="w-full h-9 px-3 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />
                                          </div>
                                           <div>
                                             <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1"><LocalizedText text={"Ubb"} /></label>
                                             <input type="number" value={nuevaTarea.ubb} onChange={(e) => setNuevaTarea({ ...nuevaTarea, ubb: e.target.value })} className="w-full h-9 px-3 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />
                                           </div>
                                           <div>
                                             <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1"><LocalizedText text={"Brix°"} /></label>
                                             <input type="number" value={nuevaTarea.brix} onChange={(e) => setNuevaTarea({ ...nuevaTarea, brix: e.target.value })} className="w-full h-9 px-3 text-left text-[11px] font-bold text-slate-700 bg-white border border-slate-200 rounded focus:outline-none focus:border-primary" />
                                           </div>
                                        </div>
                                        <div className="flex justify-end gap-2 mt-2">
                                          <button onClick={() => setSalaJarabeNuevaTareaOpen(false)} className="h-9 px-4 rounded-full bg-slate-100 text-slate-700 font-black uppercase text-[10px] tracking-widest hover:bg-slate-200 transition-none"><LocalizedText text={"Cancelar"} /></button>
                                            <button onClick={() => {
                                              const sabor = nuevaTarea.sabor.toUpperCase();
                                              const row = { id: `row_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, ...nuevaTarea, estado: 'preparado' as const, enviarALinea: null, editando: false, editandoPor: null };
                                              if (sabor.startsWith('GLUP')) {
                                                setGlupRows((prev) => [...prev, row]);
                                                setPreparacionTab('glup');
                                              } else if (sabor.startsWith('JUSTY') || sabor.startsWith('VITA TEA')) {
                                                setJustyRows((prev) => [...prev, row]);
                                                setPreparacionTab('justy');
                                              }
                                              setSalaJarabeNuevaTareaOpen(false);
                                               setNuevaTarea({ fecha: '', hora: '', numeroTanques: '', sala: '', sabor: '', litros: '', ubb: '', brix: '' });
                                            }} className="h-9 px-4 rounded-full bg-emerald-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-emerald-700 transition-none"><LocalizedText text={"Guardar"} /></button>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                )}
                             </div>
                           )}
                      </div>
                    )}
                    {activeModule === 'calidad' && hasAccess(user.id, 'calidad') && (
                      <CalidadModule
                        canViewTanques={getPermissionLevel(user.id, 'calidad', 'seguimiento-tanques') !== 'none'}
                        canViewLineas={getPermissionLevel(user.id, 'calidad', 'seguimiento-lineas') !== 'none'}
                        canEditTanques={getPermissionLevel(user.id, 'calidad', 'seguimiento-tanques') === 'write'}
                      />
                    )}
                    {activeModule === 'mtto' && (
                     <MttoModule
                       getCo2TheoreticalForDate={calcularKgCo2ParaFecha}
                       co2Consumption={mttoCo2Consumption}
                       readOnly={getModuleLevel(user.id, 'mtto') !== 'write'}
                     />
                    )}
                      {activeModule === 'insumos' && hasAccess(user.id, 'insumos') && (
                      <ReportesModule
                        insumosSubTab={insumosSubTab}
                        setInsumosSubTab={setInsumosSubTab}
                        insumosPeriodoSubTab={insumosPeriodoSubTab}
                        setInsumosPeriodoSubTab={setInsumosPeriodoSubTab}
                        insumosFecha={insumosFecha}
                        setInsumosFecha={setInsumosFecha}
                        ordenesSap={ordenes}
                        co2DiarioData={co2DiarioData}
                        aguaDiarioData={aguaDiarioData}
                        aguaConsumoPorDia={aguaConsumoPorDia}
                        setAguaConsumoPorDia={setAguaConsumoPorDia}
                        getMttoCo2ConsumptionForDate={getMttoCo2ConsumptionForDate}
                        mttoCo2IsLoaded={mttoCo2Consumption.isLoaded}
                        mttoCo2LoadError={mttoCo2Consumption.loadError}
                        mttoCo2SyncError={mttoCo2Consumption.syncError}
                        CO2_FACTORS={CO2_FACTORS}
                        AGUA_FACTORS={AGUA_FACTORS}
                        calcularKgCo2ParaFecha={calcularKgCo2ParaFecha}
                        calcularLitrosAguaParaFecha={calcularLitrosAguaParaFecha}
                        getAguaConsumo={getAguaConsumo}
                        getAguaConsumoNumber={getAguaConsumoNumber}
                        formatAguaDisplay={formatAguaDisplay}
                        parseAguaInput={parseAguaInput}
                        generarExcelCo2Mensual={generarExcelCo2Mensual}
                        generarExcelAguaMensual={generarExcelAguaMensual}
                        generarPDFCo2Mensual={generarPDFCo2Mensual}
                        generarPDFAguaMensual={generarPDFAguaMensual}
                        onPrintJarabesSemanalEst={handlePrintJarabesSemanalEst}
                        onPrintJarabesSemanalProm={handlePrintJarabesSemanalProm}
                        onPrintJarabesMensualEst={handlePrintJarabesMensualEst}
                        onPrintJarabesMensualProm={handlePrintJarabesMensualProm}
                      />
                    )}
                      {activeModule === 'logistica' && hasAccess(user.id, 'logistica') && (
                        <LogisticaModule />
                      )}
                {activeModule === 'ventas' && hasAccess(user.id, 'ventas') && (
                  <VentasModule />
                )}
                 {activeModule === 'purchasing' && hasAccess(user.id, 'purchasing') && (
                   <PurchasingModule 
                     onPrintRequirements={handlePrintPurchasingRequirements} 
                     onPrintSalesProjection={handlePrintSalesProjection}
                     onPrintInventory={handlePrintInventory}
                     onPrintResumen={handlePrintResumen}
                   />
                 )}
                 {activeModule === 'ordenes-sap' && hasAccess(user.id, 'ordenes-sap') && <OrdenesSapModule activeLinea={ordenesSapActiveLinea} onLineaChange={setOrdenesSapActiveLinea} selectedFecha={selectedFechaSap} onFechaChange={setSelectedFechaSap} userId={user.id} />}
                 {activeModule === 'seguimiento' && hasAccess(user.id, 'seguimiento') && <SeguimientoPanel onVistaChange={setSeguimientoVista} allowedViews={seguimientoAllowedViews} readOnly={seguimientoReadOnly} />}
                 {activeModule === 'permissions' && <PermisosModule />}
              </div>
            </div>
          </div>
        </main>

        <div className={`print-only w-full bg-white ${printMode.startsWith('purchasing-') || printMode.startsWith('resumen-') || printMode.startsWith('inventory-') ? 'purchasing-print' : ''}`}>
          <style>{`
             @media print {
               .print-only {
                 margin-top: 0 !important;
                 padding-top: 0 !important;
                 margin-bottom: 0 !important;
                 padding-bottom: 0 !important;
                 position: static !important;
                 flex: none !important;
                 min-height: auto !important;
                 display: block !important;
                 width: 100% !important;
                 left: 0 !important;
                 right: 0 !important;
               }
               .print-only:not(.purchasing-print) > div:not(.print-spacer) {
                 margin-top: 0 !important;
                 padding-top: 0 !important;
                 margin-bottom: 0 !important;
                 padding-bottom: 0 !important;
               }
               .print-only:not(.purchasing-print) > div:not(.print-spacer) > div:not(.print-spacer) {
                 margin-top: 0 !important;
                 padding-top: 0 !important;
                 margin-bottom: 0 !important;
                 padding-bottom: 0 !important;
               }
               .print-only:not(.purchasing-print) > div:not(.print-spacer) > div:not(.print-spacer) > div:not(.print-spacer) {
                 margin-top: 0 !important;
                 padding-top: 0 !important;
                 margin-bottom: 0 !important;
                 padding-bottom: 0 !important;
               }
               .print-spacer {
                 margin-top: 0 !important;
                 padding-top: 0 !important;
                 margin-bottom: 0 !important;
                 padding-bottom: 0 !important;
                 height: 32px !important;
               }
                #report:not(.purchasing-summary-report) {
                  margin-top: 0 !important;
                  padding-top: 0 !important;
                  margin-bottom: 0 !important;
                  padding-bottom: 0 !important;
                }
                #report:not(.purchasing-summary-report) > div:first-child {
                  margin-bottom: 0 !important;
                  padding-bottom: 0 !important;
                }
                #report:not(.purchasing-summary-report) > div:last-child {
                  margin-top: 0 !important;
                  padding-top: 0 !important;
                }
                #report:not(.purchasing-summary-report) > div:last-child table {
                  margin-top: 0 !important;
                  padding-top: 0 !important;
                }
                .print-only .purchasing-summary-report {
                  max-width: none !important;
                  margin: 0 !important;
                  padding: 4mm !important;
                }
             }
          `}</style>
          {printMode === 'plan' && (
            LINES.map((lineName, i) => (
              <div key={lineName} className="page-break-section">
                <div className="mb-6 flex justify-between items-start border-b border-slate-100 pb-4">
                  <div>
                    <h1 className="text-3xl font-headline font-bold text-slate-900 leading-tight"><LocalizedText text={"Programa de Producción"} /></h1>
                    <p className="text-lg font-bold text-primary uppercase tracking-tight">{lineName.toUpperCase()}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-1"><LocalizedText text={"CONFIDENCIAL - USO INTERNO"} /></p>
                    <p className="text-[11px] text-slate-500 font-bold uppercase">
                      <LocalizedText text={"Semana"} /> {weekNumber} - {format(weekStartDate, "dd MMMM yyyy", { locale: dateLocale })}
                    </p>
                    <p className="text-[10px] text-slate-400 font-medium italic"><LocalizedText text={"Emitido:"} /> {emitDate}</p>
                  </div>
                </div>
                <ProductionGantt tasks={tasks.filter(t => t.lineId === (i + 1).toString() && t.endTime >= weekStartDate && t.startTime <= weekEnd)} weekStartDate={weekStartDate} />
              </div>
            ))
          )}
           {printMode === 'requirements' && (
             <div className="p-0">
               <RequirementReport tasks={tasks} weekStartDate={weekStartDate} recipes={customRecipes} packagingRecipes={customPackagingRecipes} />
             </div>
           )}
           {printMode === 'calculation' && (
             <div className="p-0">
               <CalculationReport tasks={tasks} calcStartDate={calcPrintStartDate} calcEndDate={calcPrintEndDate} availability={calcPrintAvailability} recipes={customRecipes} packagingRecipes={customPackagingRecipes} />
             </div>
           )}
          {(printMode === 'purchasing-sales-projection' || printMode === 'purchasing-sales-projection-aw') && (
            <div className="p-0">
              <PurchasingSalesProjectionReport
                section={printMode === 'purchasing-sales-projection-aw' ? 'aw' : 'mds'}
                salesProjection={purchasingSummaryPrintData?.salesProjection ?? {}}
                periodLabel={purchasingSummaryPrintData?.periodLabel}
              />
            </div>
          )}
          {(printMode === 'purchasing-requirements' || printMode === 'purchasing-requirements-aw') && (
            <div className="p-0">
              <PurchasingRequirementReport 
                section={printMode === 'purchasing-requirements-aw' ? 'aw' : 'mds'}
                salesProjection={purchasingSummaryPrintData?.salesProjection ?? (printMode === 'purchasing-requirements-aw' ? salesProjectionAW : salesProjection)}
                customRecipes={customRecipes} 
                customPackagingRecipes={customPackagingRecipes} 
                periodLabel={purchasingSummaryPrintData?.periodLabel}
              />
            </div>
          )}
          {(printMode === 'inventory-finished' || printMode === 'inventory-logistics' || printMode === 'inventory-plant' || printMode === 'inventory-available' || printMode === 'inventory-finished-aw' || printMode === 'inventory-logistics-aw' || printMode === 'inventory-plant-aw' || printMode === 'inventory-available-aw') && (
            <div className="p-0">
              <InventoryReport 
                type={printMode.includes('finished') ? 'product-finished' : printMode.includes('logistics') ? 'logistics' : printMode.includes('plant') ? 'plant' : 'available'}
                section={printMode.endsWith('-aw') ? 'aw' : 'mds'}
                periodLabel={purchasingSummaryPrintData?.periodLabel}
                data={{
                  finishedProductInventory: purchasingSummaryPrintData?.finishedProductInventory ?? (printMode.endsWith('-aw') ? finishedProductInventoryAW : finishedProductInventory),
                  logisticsInventory: purchasingSummaryPrintData?.logisticsInventory ?? (printMode.endsWith('-aw') ? logisticsInventoryAW : logisticsInventory),
                  plantInventory: purchasingSummaryPrintData?.plantInventory ?? (printMode.endsWith('-aw') ? plantInventoryAW : plantInventory)
                }}
              />
            </div>
          )}
          {(printMode === 'resumen-plan' || printMode === 'resumen-plan-aw' || printMode === 'resumen-plan-semestral') && (
            <div className="p-0">
              <PlanProduccionReport 
                section={printMode === 'resumen-plan-semestral' ? 'semestral' : printMode === 'resumen-plan-aw' ? 'aw' : 'mds'}
                salesProjection={purchasingSummaryPrintData?.salesProjection ?? (printMode === 'resumen-plan-aw' ? salesProjectionAW : salesProjection)}
                finishedProductInventory={purchasingSummaryPrintData?.finishedProductInventory ?? (printMode === 'resumen-plan-aw' ? finishedProductInventoryAW : finishedProductInventory)}
                productionPlan={purchasingSummaryPrintData?.productionPlan ?? (printMode === 'resumen-plan-aw' ? productionPlanAW : productionPlan)}
                periodLabel={purchasingSummaryPrintData?.periodLabel}
              />
            </div>
          )}
          {(printMode === 'resumen-requisicion' || printMode === 'resumen-requisicion-aw' || printMode === 'resumen-requisicion-semestral') && (
            <div className="p-0">
              <RequisicionReport 
                section={printMode === 'resumen-requisicion-semestral' ? 'semestral' : printMode === 'resumen-requisicion-aw' ? 'aw' : 'mds'}
                salesProjection={purchasingSummaryPrintData?.salesProjection ?? (printMode === 'resumen-requisicion-aw' ? salesProjectionAW : salesProjection)}
                productionPlan={purchasingSummaryPrintData?.productionPlan ?? (printMode === 'resumen-requisicion-aw' ? productionPlanAW : productionPlan)}
                logisticsInventory={purchasingSummaryPrintData?.logisticsInventory ?? (printMode === 'resumen-requisicion-aw' ? logisticsInventoryAW : logisticsInventory)}
                plantInventory={purchasingSummaryPrintData?.plantInventory ?? (printMode === 'resumen-requisicion-aw' ? plantInventoryAW : plantInventory)}
                customRecipes={customRecipes}
                customPackagingRecipes={customPackagingRecipes}
                periodLabel={purchasingSummaryPrintData?.periodLabel}
              />
            </div>
          )}
          {printMode === 'resumen-plan-global' && (
            <div className="p-0">
              <PlanProduccionReport 
                section="global"
                salesProjection={globalSalesProjection}
                finishedProductInventory={globalFinishedProductInventory}
                productionPlan={globalProductionPlan}
              />
            </div>
          )}
          {printMode === 'resumen-requisicion-global' && (
            <div className="p-0">
              <RequisicionReport 
                section="global"
                salesProjection={globalSalesProjection}
                productionPlan={globalProductionPlan}
                logisticsInventory={globalLogisticsInventory}
                plantInventory={globalPlantInventory}
                customRecipes={customRecipes}
                customPackagingRecipes={customPackagingRecipes}
              />
            </div>
          )}
          {printMode === 'summary' && (
            <div className="p-0">
              <SummaryReport tasks={tasks} weekStartDate={weekStartDate} />
            </div>
          )}
           {printMode === 'daily' && (
             <div className="p-0">
               <DailyPlanSection tasks={tasks} weekStartDate={weekStartDate} />
             </div>
           )}
           {printMode === 'preparation' && (
             <div className="p-0">
               <PreparationSection tasks={tasks} weekStartDate={weekStartDate} />
             </div>
           )}
          {printMode === 'raw-material' && (
            <div className="p-0 h-full">
              <RawMaterialReport 
                weekStartDate={weekStartDate}
                rawMaterialStock={rawMaterialStock}
                manualUBB={manualUBB}
                initialUBBTanks={initialUBBTanks}
                finalUBBTanks={finalUBBTanks}
                initialUBBTanksDaily={initialUBBTanksDaily}
                finalUBBTanksDaily={finalUBBTanksDaily}
                recipes={customRecipes}
              />
            </div>
          )}
          {printMode === 'daily-raw-material' && (
            <div className="p-0 h-full">
              <DailyRawMaterialReport 
                workingDate={printWorkingDate}
                rawMaterialStock={rawMaterialStock}
                manualUBB={manualUBB}
                initialUBBTanksDaily={initialUBBTanksDaily}
                finalUBBTanksDaily={finalUBBTanksDaily}
                recipes={customRecipes}
              />
            </div>
          )}
              {printMode === 'monthly' && (isAdmin || getPermissionLevel(user.id, 'management', 'monthly-summary') !== 'none') && (
                 <div className="p-0">
                   <MonthlyReport 
                     realProduction={realProduction} 
                     realProductionAuto={realProductionAuto}
                     selectedMonth={selectedMonth} 
                     selectedYear={selectedYear} 
                   />
                 </div>
              )}
              {(isAdmin || user?.id === 'finan.mds' || user?.id === 'demon') && printMode === 'monthly-with-signature' && (
                  <div className="p-0 min-h-[600px]">
                    <MonthlyReport 
                      realProduction={realProduction} 
                      realProductionAuto={realProductionAuto}
                      selectedMonth={selectedMonth} 
                      selectedYear={selectedYear} 
                      month={selectedMonth}
                      year={selectedYear}
                      showSignature={true}
                      signaturePath="/logos/FIRMA_N.png"
                    />
                  </div>
              )}
              {printMode === 'weekly-summary' && (isAdmin || getPermissionLevel(user.id, 'management', 'weekly-summary') !== 'none') && (
                <div className="p-0">
                  <WeeklySummaryReport 
                    realProduction={realProduction}
                    weekStart={printWeekStart || format(weekStartDate, 'yyyy-MM-dd')}
                  />
                </div>
              )}
              {printMode === 'compliance' && (isAdmin || getPermissionLevel(user.id, 'management', 'compliance') !== 'none') && (
                <div className="p-0">
                  <ComplianceReport 
                    tasks={tasks}
                    realProduction={realProduction}
                    realProductionAuto={realProductionAuto}
                    weekStartDate={weekStartDate}
                    weekLabel={`Semana ${getISOWeek(weekStartDate)}`}
                  />
                </div>
              )}
              {printMode === 'monthly-compliance' && (isAdmin || getPermissionLevel(user.id, 'management', 'compliance') !== 'none') && (
                <div className="p-0">
                  <MonthlyComplianceReport 
                    weeklyData={weeklyData}
                    realProductionAuto={realProductionAuto}
                    selectedMonth={selectedMonth} 
                    selectedYear={selectedYear}
                    subtitle={`Cumplimiento de planificación mes de ${format(new Date(parseInt(selectedYear), parseInt(selectedMonth) - 1), 'MMMM', { locale: dateLocale })}`}
                  />
                </div>
              )}
          {jarabesPrintMode && (
            <div className="p-0">
              <div dangerouslySetInnerHTML={{ __html: jarabesPrintHtml }} />
            </div>
          )}
        </div>

         <TaskDialog 
           isOpen={isDialogOpen} 
           onClose={() => { setIsDialogOpen(false); setEditingTask(null); }} 
           onSave={handleSaveTask} 
           onDelete={handleDeleteTask} 
           initialTask={editingTask} 
           defaultLineId={selectedLine} 
           weekStartDate={weekStartDate} 
           allTasks={tasks}
           lineSpeeds={lineSpeeds}
           lineSpeedHistory={lineSpeedHistory}
           readOnly={getPermissionLevel(user.id, 'planning', 'gantt') !== 'write'}
           onWeekChange={setWeekStartDate}
         />

         <Dialog open={isPlantaDialogOpen} onOpenChange={(open) => { setIsPlantaDialogOpen(open); if (!open) { setErrorValidacion(''); setTipoParadaProgramada(''); } }}>
          <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-primary" />
                {paradasSubTab === 'informes-operacionales' ? 'Nuevo Informe Operacional' : 'Nueva Orden de Trabajo'}
              </DialogTitle>
              <DialogDescription>
                <LocalizedText text={"Formulario para registrar datos en la subsección activa."} />
              </DialogDescription>
             </DialogHeader>

             {errorValidacion && (
               <div className="text-red-600 text-[11px] font-bold uppercase tracking-wider bg-red-50 border border-red-200 rounded-md px-3 py-2">
                 {errorValidacion}
               </div>
             )}

              {paradasSubTab === 'informes-operacionales' ? (
                <div className="grid grid-cols-2 gap-4 py-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Fecha"} /></label>
                    <Input type="date" value={plantaFormData.fecha} onChange={(e) => {
                      if (isCicloDateBlocked(e.target.value)) {
                        setErrorValidacion('Ese día está desactivado en Ciclos. Actívalo antes de registrar datos.');
                        return;
                      }
                      setPlantaFormData({...plantaFormData, fecha: e.target.value});
                      setErrorValidacion('');
                    }} className="h-9 text-[11px]" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Semana"} /></label>
                     <Input type="number" value={plantaFormData.semana} readOnly className="h-9 text-[11px] bg-slate-100" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Turno"} /></label>
                    <select value={plantaFormData.turno} onChange={(e) => setPlantaFormData({...plantaFormData, turno: e.target.value})} className="h-9 text-[11px] border border-slate-200 rounded-md px-3 w-full">
                      <option value="DIURNO"><LocalizedText text={"DIURNO"} /></option>
                      <option value="NOCTURNO"><LocalizedText text={"NOCTURNO"} /></option>
                    </select>
                  </div>
                   <div className="space-y-2">
                     <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Operador"} /></label>
                     <Input value={plantaFormData.operador} onChange={(e) => setPlantaFormData({...plantaFormData, operador: e.target.value})} disabled={!EQUIPO_ACTIVO_POR_TIPO.has(plantaFormData.tipoParada)} className="h-9 text-[11px] disabled:opacity-50 disabled:cursor-not-allowed" />
                   </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Línea"} /></label>
                    <select value={plantaFormData.linea} onChange={(e) => setPlantaFormData({...plantaFormData, linea: e.target.value})} className="h-9 text-[11px] border border-slate-200 rounded-md px-3 w-full">
                      {LINES.map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Equipo"} /></label>
                    <select value={plantaFormData.equipo} onChange={(e) => setPlantaFormData({...plantaFormData, equipo: e.target.value})} disabled={!EQUIPO_ACTIVO_POR_TIPO.has(plantaFormData.tipoParada)} className="h-9 text-[11px] border border-slate-200 rounded-md px-3 w-full disabled:opacity-50 disabled:cursor-not-allowed">
                      <option value="">—</option>
                      {EQUIPOS_INFORME_OPERACIONAL.map((e) => <option key={e} value={e}>{e}</option>)}
                    </select>
                  </div>
                   <div className="space-y-2">
                     <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Tipo de Parada"} /></label>
                      <select value={plantaFormData.tipoParada} onChange={(e) => { setTipoParadaProgramada(''); setPlantaFormData({...plantaFormData, tipoParada: e.target.value, finParada: '', equipo: EQUIPO_ACTIVO_POR_TIPO.has(e.target.value) ? plantaFormData.equipo : '', operador: EQUIPO_ACTIVO_POR_TIPO.has(e.target.value) ? plantaFormData.operador : ''}); }} className="h-9 text-[11px] border border-slate-200 rounded-md px-3 w-full">
                        <option value="">—</option>
                        {TIPOS_PARADA_INFORME_OPERACIONAL.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                   </div>
                    {plantaFormData.tipoParada === 'PROGRAMADA' && (
                      <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                        <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Tipo de Parada Programada"} /></label>
                        <select value={tipoParadaProgramada} onChange={(e) => { setTipoParadaProgramada(e.target.value); setPlantaFormData({...plantaFormData, finParada: ''}); }} className="h-9 text-[11px] border border-slate-200 rounded-md px-3 w-full">
                          <option value="">—</option>
                          <option value="CIP 3 Pasos"><LocalizedText text={"CIP 3 Pasos"} /></option>
                          <option value="Cambio de Sabor"><LocalizedText text={"Cambio de Sabor"} /></option>
                          <option value="Mtto"><LocalizedText text={"Mtto"} /></option>
                          <option value="Inventario"><LocalizedText text={"Inventario"} /></option>
                        </select>
                      </div>
                    )}
                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Inicio Parada"} /></label>
                      <Input type="text" inputMode="numeric" placeholder={translate("HH:MM")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={5} value={plantaFormData.inicioParada} onChange={onChangeHora((v) => {
                        const nuevaInicio = v;
                        let nuevaFin = plantaFormData.finParada;
                        if (plantaFormData.tipoParada === 'PROGRAMADA' && tipoParadaProgramada && nuevaInicio) {
                          const [h, m] = nuevaInicio.split(':').map(Number);
                          let minutos = h * 60 + m;
                          if (tipoParadaProgramada === 'CIP 3 Pasos') minutos += 120;
                          else if (tipoParadaProgramada === 'Cambio de Sabor') minutos += 30;
                          else if (tipoParadaProgramada === 'Mtto') minutos += 570;
                          else if (tipoParadaProgramada === 'Inventario') minutos += 180;
                          minutos = minutos % 1440;
                          const hFin = Math.floor(minutos / 60);
                          const mFin = minutos % 60;
                          nuevaFin = `${String(hFin).padStart(2, '0')}:${String(mFin).padStart(2, '0')}`;
                        }
                        setPlantaFormData({...plantaFormData, inicioParada: nuevaInicio, finParada: nuevaFin});
                      })} className="h-9 text-[11px]" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Fin Parada"} /></label>
                      <Input type="text" inputMode="numeric" placeholder={translate("HH:MM")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={5} value={plantaFormData.finParada} onChange={plantaFormData.tipoParada === 'PROGRAMADA' && tipoParadaProgramada ? undefined : onChangeHora((v) => setPlantaFormData({...plantaFormData, finParada: v}))} disabled={plantaFormData.tipoParada === 'PROGRAMADA' && !!tipoParadaProgramada} className="h-9 text-[11px]" />
                    </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Total (min)"} /></label>
                    <Input type="number" value={plantaFormData.totalMin} readOnly className="h-9 text-[11px] bg-slate-100" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Orden"} /></label>
                    <Input value={plantaFormData.orden} onChange={(e) => setPlantaFormData({...plantaFormData, orden: e.target.value})} className="h-9 text-[11px]" />
                  </div>
                  <div className="space-y-2 col-span-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Motivo de Parada"} /></label>
                    <Input value={plantaFormData.falla} onChange={(e) => setPlantaFormData({...plantaFormData, falla: e.target.value})} className="h-9 text-[11px]" />
                  </div>
                  <div className="space-y-2 col-span-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Observaciones"} /></label>
                    <textarea value={plantaFormData.observaciones} onChange={(e) => setPlantaFormData({...plantaFormData, observaciones: e.target.value})} className="h-20 text-[11px] border border-slate-200 rounded-md px-3 py-2 w-full resize-none"></textarea>
                  </div>
                  <div className="col-span-2">
                    <input type="hidden" value={user?.name || ''} onChange={(e) => setPlantaFormData({...plantaFormData, usuario: e.target.value})} />
                  </div>
                </div>
              ) : (
              <div className="grid grid-cols-2 gap-4 py-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Fecha Orden"} /></label>
                  <Input type="date" value={ordenFormData.fechaOrden} onChange={(e) => {
                    if (isCicloDateBlocked(e.target.value)) {
                      setErrorValidacion('Ese día está desactivado en Ciclos. Actívalo antes de registrar datos.');
                      return;
                    }
                    setOrdenFormData({...ordenFormData, fechaOrden: e.target.value});
                    setErrorValidacion('');
                  }} className="h-9 text-[11px]" />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Número Orden"} /></label>
                  <Input value={ordenFormData.orden} onChange={(e) => setOrdenFormData({...ordenFormData, orden: e.target.value})} className="h-9 text-[11px]" placeholder={translate("WO-2026-XXX")} />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Fecha Emisión"} /></label>
                  <Input type="date" value={ordenFormData.fechaEmision} onChange={(e) => {
                    if (isCicloDateBlocked(e.target.value)) {
                      setErrorValidacion('Ese día está desactivado en Ciclos. Actívalo antes de registrar datos.');
                      return;
                    }
                    setOrdenFormData({...ordenFormData, fechaEmision: e.target.value});
                    setErrorValidacion('');
                  }} className="h-9 text-[11px]" />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Semana"} /></label>
                  <Input type="number" value={ordenFormData.semana} onChange={(e) => setOrdenFormData({...ordenFormData, semana: parseInt(e.target.value) || 0})} className="h-9 text-[11px]" />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Turno"} /></label>
                  <select value={ordenFormData.turno} onChange={(e) => setOrdenFormData({...ordenFormData, turno: e.target.value})} className="h-9 text-[11px] border border-slate-200 rounded-md px-3 w-full">
                    <option value="T1"><LocalizedText text={"T1"} /></option>
                    <option value="T2"><LocalizedText text={"T2"} /></option>
                    <option value="T3"><LocalizedText text={"T3"} /></option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Solicitante"} /></label>
                  <Input value={ordenFormData.solicitante} onChange={(e) => setOrdenFormData({...ordenFormData, solicitante: e.target.value})} className="h-9 text-[11px]" />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Línea"} /></label>
                  <select value={ordenFormData.linea} onChange={(e) => setOrdenFormData({...ordenFormData, linea: e.target.value})} className="h-9 text-[11px] border border-slate-200 rounded-md px-3 w-full">
                    {LINES.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                 </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Aviso"} /></label>
                    <Input value={ordenFormData.aviso} onChange={(e) => setOrdenFormData({...ordenFormData, aviso: e.target.value})} className="h-9 text-[11px]" placeholder={translate("AV-XXX")} />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Máquina"} /></label>
                    <select value={ordenFormData.maquina} onChange={(e) => setOrdenFormData({...ordenFormData, maquina: e.target.value})} className="h-9 text-[11px] border border-slate-200 rounded-md px-3 w-full">
                      {EQUIPOS_INFORME_OPERACIONAL.map((e) => <option key={e} value={e}>{e}</option>)}
                    </select>
                  </div>
                 <div className="space-y-2">
                   <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Fecha Parada"} /></label>
                   <Input type="date" value={ordenFormData.fechaParada} onChange={(e) => {
                     if (isCicloDateBlocked(e.target.value)) {
                       setErrorValidacion('Ese día está desactivado en Ciclos. Actívalo antes de registrar datos.');
                       return;
                     }
                     setOrdenFormData({...ordenFormData, fechaParada: e.target.value});
                     setErrorValidacion('');
                   }} className="h-9 text-[11px]" />
                 </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Inicio Mantenimiento"} /></label>
                     <Input type="text" inputMode="numeric" placeholder={translate("HH:MM")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={5} value={ordenFormData.inicioMtto} onChange={onChangeHora((v) => setOrdenFormData({...ordenFormData, inicioMtto: v}))} className="h-9 text-[11px]" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Fin Mantenimiento"} /></label>
                     <Input type="text" inputMode="numeric" placeholder={translate("HH:MM")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={5} value={ordenFormData.finMtto} onChange={onChangeHora((v) => setOrdenFormData({...ordenFormData, finMtto: v}))} className="h-9 text-[11px]" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Inicio Parada"} /></label>
                     <Input type="text" inputMode="numeric" placeholder={translate("HH:MM")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={5} value={ordenFormData.inicioParada} onChange={onChangeHora((v) => setOrdenFormData({...ordenFormData, inicioParada: v}))} className="h-9 text-[11px]" />
                  </div>
                 <div className="space-y-2">
                   <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"T-MTTO"} /></label>
                   <Input type="text" value={ordenFormData.tMtto} onChange={(e) => setOrdenFormData({...ordenFormData, tMtto: e.target.value})} className="h-9 text-[11px]" placeholder={translate("min")} />
                 </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Fin Parada"} /></label>
                     <Input type="text" inputMode="numeric" placeholder={translate("HH:MM")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={5} value={ordenFormData.finParada} onChange={onChangeHora((v) => setOrdenFormData({...ordenFormData, finParada: v}))} className="h-9 text-[11px]" />
                  </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Tipo de Parada"} /></label>
                  <select value={ordenFormData.tipoParada} onChange={(e) => setOrdenFormData({...ordenFormData, tipoParada: e.target.value})} className="h-9 text-[11px] border border-slate-200 rounded-md px-3 w-full">
                    {TIPOS_PARADA.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Tipo Mantenimiento"} /></label>
                  <select value={ordenFormData.mtto} onChange={(e) => setOrdenFormData({...ordenFormData, mtto: e.target.value})} className="h-9 text-[11px] border border-slate-200 rounded-md px-3 w-full">
                    <option value="CORRECTIVO"><LocalizedText text={"CORRECTIVO"} /></option>
                    <option value="PREVENTIVO"><LocalizedText text={"PREVENTIVO"} /></option>
                    <option value="PREDICTIVO"><LocalizedText text={"PREDICTIVO"} /></option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Falla"} /></label>
                  <Input value={ordenFormData.falla} onChange={(e) => setOrdenFormData({...ordenFormData, falla: e.target.value})} className="h-9 text-[11px]" />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"MTTO/ESP"} /></label>
                  <Input value={ordenFormData.mttoEsp} onChange={(e) => setOrdenFormData({...ordenFormData, mttoEsp: e.target.value})} className="h-9 text-[11px]" />
                </div>
                <div className="space-y-2 col-span-2">
                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Descripción Falla"} /></label>
                  <textarea value={ordenFormData.descripcionFalla} onChange={(e) => setOrdenFormData({...ordenFormData, descripcionFalla: e.target.value})} className="h-20 text-[11px] border border-slate-200 rounded-md px-3 py-2 w-full resize-none" />
                </div>
                <div className="space-y-2 col-span-2">
                  <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Acción Mantenimiento"} /></label>
                  <textarea value={ordenFormData.descripcionAccion} onChange={(e) => setOrdenFormData({...ordenFormData, descripcionAccion: e.target.value})} className="h-20 text-[11px] border border-slate-200 rounded-md px-3 py-2 w-full resize-none" />
                </div>
                 <div className="space-y-2 col-span-2">
                   <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider"><LocalizedText text={"Observaciones"} /></label>
                   <textarea value={ordenFormData.observaciones} onChange={(e) => setOrdenFormData({...ordenFormData, observaciones: e.target.value})} className="h-20 text-[11px] border border-slate-200 rounded-md px-3 py-2 w-full resize-none" />
                 </div>
                 <div className="col-span-2">
                   <input type="hidden" value={user?.name || ''} onChange={(e) => setOrdenFormData({...ordenFormData, usuario: e.target.value})} />
                 </div>
               </div>
             )}

            <DialogFooter>
              <Button variant="outline" onClick={() => setIsPlantaDialogOpen(false)} className="rounded-xl">
                <LocalizedText text={"Cancelar"} />
              </Button>
               <Button onClick={() => {
                 if (paradasSubTab === 'informes-operacionales') {
                   if (isCicloDateBlocked(plantaFormData.fecha)) {
                     setErrorValidacion('Ese día está desactivado en Ciclos. Actívalo antes de registrar el informe.');
                     return;
                   }
                   if (!plantaFormData.inicioParada || !plantaFormData.finParada) {
                     setErrorValidacion('Ingrese hora de inicio y fin de la parada.');
                     return;
                   }
                    const duplicado = informesOperacionales.find(r => r.fecha === plantaFormData.fecha && r.linea === plantaFormData.linea && seSolapan(r.inicioParada, r.finParada, plantaFormData.inicioParada, plantaFormData.finParada));
                    if (duplicado) {
                      setErrorValidacion(`Ya existe una parada registrada en esta fecha y línea de ${duplicado.inicioParada} a ${duplicado.finParada}.`);
                      return;
                    }
                    if (plantaFormData.orden && String(plantaFormData.orden).trim() !== '') {
                      const duplicadoOrden = informesOperacionales.find(r => String(r.orden).trim() === String(plantaFormData.orden).trim());
                      if (duplicadoOrden) {
                        setErrorValidacion(`Ya existe una orden registrada: ${plantaFormData.orden}.`);
                        return;
                      }
                    }
                       upsertInformesOperacionales([{
                         ...plantaFormData,
                         id: Date.now(),
                         bloqueado: true,
                         usuario: user?.name || '',
                       }]);
                     if (plantaFormData.orden && String(plantaFormData.orden).trim() !== '') {
                       const exists = ordenesTrabajo.some((o: any) => o.orden === plantaFormData.orden && o.fechaOrden === plantaFormData.fecha);
                       if (!exists) {
                         upsertOrdenesTrabajo([{
                            id: Date.now(),
                            fechaOrden: plantaFormData.fecha || format(new Date(), 'yyyy-MM-dd'),
                            orden: plantaFormData.orden || '',
                            fechaEmision: plantaFormData.fecha || format(new Date(), 'yyyy-MM-dd'),
                            semana: plantaFormData.semana || '',
                            turno: plantaFormData.turno || 'DIURNO',
                            solicitante: '',
                            linea: plantaFormData.linea || 'Línea 1',
                            maquina: plantaFormData.equipo || '',
                            aviso: '',
                            fechaParada: plantaFormData.fecha || format(new Date(), 'yyyy-MM-dd'),
                            inicioMtto: '',
                            finMtto: '',
                            inicioParada: plantaFormData.inicioParada || '',
                            finParada: plantaFormData.finParada || '',
                            tMtto: plantaFormData.totalMin || '',
                            tipoParada: plantaFormData.tipoParada || 'PROGRAMADA',
                            mtto: '',
                            falla: plantaFormData.falla || '',
                            mttoEsp: '',
                            descripcionFalla: '',
                            descripcionAccion: '',
                              observaciones: plantaFormData.observaciones || '',
                               bloqueado: false,
                               usuario: user?.name || '',
                         }]);
                       }
                     }
                      setPlantaFormData({
                        fecha: format(new Date(), 'yyyy-MM-dd'),
                        semana: getISOWeek(new Date()),
                        turno: 'DIURNO',
                        operador: '',
                       linea: 'Línea 1',
                       equipo: '',
                       tipoParada: 'PROGRAMADA',
                       inicioParada: '',
                      finParada: '',
                      totalMin: '',
                      zona: 'Llenado',
                      falla: '',
                      orden: '',
                      observaciones: '',
                      usuario: user?.name || '',
                    });
                   setErrorValidacion('');
                   } else {
                      const fechasOrden = [ordenFormData.fechaOrden, ordenFormData.fechaEmision, ordenFormData.fechaParada];
                      if (fechasOrden.some((date) => isCicloDateBlocked(date))) {
                        setErrorValidacion('Una de las fechas seleccionadas está desactivada en Ciclos. Actívala antes de guardar la orden.');
                        return;
                      }
                      if (ordenFormData.orden && String(ordenFormData.orden).trim() !== '') {
                        const duplicado = ordenesTrabajo.find((o: any) => String(o.orden).trim() === String(ordenFormData.orden).trim());
                        if (duplicado) {
                          setErrorValidacion(`Ya existe una orden registrada: ${ordenFormData.orden}.`);
                          return;
                        }
                      }
                      upsertOrdenesTrabajo([{
                        id: Date.now(),
                        fechaOrden: ordenFormData.fechaOrden || format(new Date(), 'yyyy-MM-dd'),
                        orden: ordenFormData.orden || '',
                        fechaEmision: ordenFormData.fechaEmision || format(new Date(), 'yyyy-MM-dd'),
                        semana: ordenFormData.semana || '',
                        turno: ordenFormData.turno || 'T1',
                        solicitante: ordenFormData.solicitante || '',
                        linea: ordenFormData.linea || 'Línea 1',
                        maquina: ordenFormData.maquina || '',
                        aviso: ordenFormData.aviso || '',
                        fechaParada: ordenFormData.fechaParada || format(new Date(), 'yyyy-MM-dd'),
                        inicioMtto: ordenFormData.inicioMtto || '',
                        finMtto: ordenFormData.finMtto || '',
                        inicioParada: ordenFormData.inicioParada || '',
                        finParada: ordenFormData.finParada || '',
                        tMtto: ordenFormData.tMtto || '',
                        tipoParada: ordenFormData.tipoParada || 'PROGRAMADA',
                        mtto: ordenFormData.mtto || 'CORRECTIVO',
                        falla: ordenFormData.falla || '',
                        mttoEsp: ordenFormData.mttoEsp || 'MTTO',
                        descripcionFalla: ordenFormData.descripcionFalla || '',
                        descripcionAccion: ordenFormData.descripcionAccion || '',
                         observaciones: ordenFormData.observaciones || '',
                         bloqueado: false,
                         usuario: user?.name || '',
                      }]);
                     setOrdenFormData({
                       fechaOrden: format(new Date(), 'yyyy-MM-dd'),
                       orden: '',
                       fechaEmision: format(new Date(), 'yyyy-MM-dd'),
                       semana: getISOWeek(new Date()),
                       turno: 'T1',
                       solicitante: '',
                       linea: 'Línea 1',
                       maquina: '',
                       aviso: '',
                       fechaParada: format(new Date(), 'yyyy-MM-dd'),
                       inicioMtto: '',
                       finMtto: '',
                       inicioParada: '',
                       finParada: '',
                       tMtto: '',
                       tipoParada: 'PROGRAMADA',
                       mtto: 'CORRECTIVO',
                       falla: '',
                       mttoEsp: 'MTTO',
                       descripcionFalla: '',
                       descripcionAccion: '',
                       observaciones: '',
                        usuario: user?.name || '',
                      });
                      setErrorValidacion('');
                   }
                 setIsPlantaDialogOpen(false);
                toast({ title: 'Registro guardado exitosamente' });
              }} className="rounded-xl bg-slate-800 text-white hover:bg-slate-900">
                <LocalizedText text={"Guardar"} />
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={lineaModalOpen} onOpenChange={setLineaModalOpen}>
          <DialogContent className="sm:max-w-sm z-[9999]">
            <DialogHeader>
              <DialogTitle><LocalizedText text={"Seleccionar Linea a Enviar"} /></DialogTitle>
              <DialogDescription><LocalizedText text={"Selecciona la linea a la que deseas enviar el jarabe."} /></DialogDescription>
            </DialogHeader>
            <div className="py-4">
              <div className="grid grid-cols-2 gap-2">
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <Button
                    key={n}
                    disabled={selectedLineaRow?.type === 'consumo' && selectedLineaRow.linea === n}
                    onClick={() => setSelectedLinea(n)}
                    className="h-10 rounded-full bg-blue-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-blue-700 transition-none"
                  >
                    <LocalizedText text={"Linea"} /> {n}
                  </Button>
                ))}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setLineaModalOpen(false)} className="rounded-xl"><LocalizedText text={"Cancelar"} /></Button>
              <Button disabled={selectedLinea === null} onClick={() => {
                if (!selectedLineaRow || selectedLinea === null) return;
                const sourceSection = selectedLineaRow.type === 'consumo'
                  ? 'consumo-lineas'
                  : 'preparacion';
                if (
                  getProcesosLevel(`sala-jarabe.${sourceSection}`) !== 'write'
                  || getProcesosLevel('sala-jarabe.consumo-lineas') !== 'write'
                ) return;
                if (selectedLineaRow.type === 'consumo') {
                  const { linea, rowIndex } = selectedLineaRow;
                  const sourceRow = (consumoLineasDataPorLinea[linea] || [])[rowIndex];
                  if (!sourceRow) {
                    toast({ title: 'No se encontró el registro de consumo', variant: 'destructive' });
                    return;
                  }
                  if (selectedLinea === linea) {
                    toast({ title: 'Selecciona una línea distinta a la línea de origen', variant: 'destructive' });
                    return;
                  }
                  if (!sourceRow.ubbFinal?.trim() || !sourceRow.volFinalTanque?.trim()) {
                    toast({ title: 'Completa UBB final y volumen final del tanque antes de enviar', variant: 'destructive' });
                    return;
                  }
                  const sourceDate = sourceRow.fecha || sourceRow.fechaFiltro || format(consumoLineasWeekStart, 'yyyy-MM-dd');
                  const sourceDateParsed = parseFecha(sourceDate);
                  if (!sourceDateParsed) {
                    toast({ title: 'El registro no tiene una fecha válida para ubicarlo en la semana', variant: 'destructive' });
                    return;
                  }
                  const receivingRow: ConsumoLineaRow = {
                    sourcePrepKey: `line-transfer:${linea}:${sourceRow.sourcePrepKey || rowIndex}:${selectedLinea}:${Date.now()}`,
                    fechaFiltro: sourceDate,
                    fecha: '',
                    dia: '',
                    turno: sourceRow.turno,
                    tanque: sourceRow.tanque,
                    sabor: sourceRow.sabor,
                    horaInicio: '',
                    ubbInicial: sourceRow.ubbFinal,
                    volInicialTanque: sourceRow.volFinalTanque,
                  };
                  setConsumoLineasDataPorLinea((previous) => ({
                    ...previous,
                    [linea]: (previous[linea] || []).map((row, index) =>
                      index === rowIndex ? { ...row, enviarALinea: selectedLinea } : row
                    ),
                    [selectedLinea]: [...(previous[selectedLinea] || []), receivingRow],
                  }));
                  setConsumoLineasMonth(startOfMonth(sourceDateParsed));
                  setConsumoLineasWeekStart(startOfWeek(sourceDateParsed, { weekStartsOn: 1 }));
                  setSalaJarabeLinea(selectedLinea);
                  setSalaJarabeSubTab('consumo-lineas');
                  setLineaModalOpen(false);
                  setSelectedLineaRow(null);
                  setSelectedLinea(null);
                  return;
                }

                const { id, type } = selectedLineaRow;
                const preparationRow = (type === 'glup' ? glupRows : justyRows).find((row) => row.id === id);
               if (!preparationRow) {
                 toast({ title: 'No se encontró la preparación', variant: 'destructive' });
                 return;
               }
                const preparationDate = parseFecha(preparationRow.fecha);
                if (!preparationDate) {
                  toast({ title: 'La preparación no tiene una fecha válida', variant: 'destructive' });
                  return;
                }
                setConsumoLineasMonth(startOfMonth(preparationDate));
                setConsumoLineasWeekStart(startOfWeek(preparationDate, { weekStartsOn: 1 }));
                const consumoRow: ConsumoLineaRow = {
                  sourcePrepKey: `${type}:${id}`,
                  fechaFiltro: preparationRow.fecha,
                  fecha: '',
                  dia: '',
                  turno: '',
                  tanque: preparationRow.numeroTanques,
                  sabor: preparationRow.sabor,
                  horaInicio: '',
                  ubbInicial: preparationRow.ubb,
                  volInicialTanque: preparationRow.litros,
                };
                setConsumoLineasDataPorLinea((prev) => ({
                  ...prev,
                  [selectedLinea]: [...(prev[selectedLinea] || []), consumoRow],
                }));
                setSalaJarabeLinea(selectedLinea);
                setSalaJarabeSubTab('consumo-lineas');
                if (type === 'glup') {
                  setGlupRows((prev) => prev.map((row) => row.id === id ? { ...row, estado: 'enviado a linea', enviarALinea: selectedLinea } : row));
                } else {
                  setJustyRows((prev) => prev.map((row) => row.id === id ? { ...row, estado: 'enviado a linea', enviarALinea: selectedLinea } : row));
                }
                setLineaModalOpen(false);
                setSelectedLineaRow(null);
                setSelectedLinea(null);
              }} className="rounded-xl bg-blue-600 text-white hover:bg-blue-700"><LocalizedText text={"Confirmar"} /></Button>
            </DialogFooter>
          </DialogContent>
         </Dialog>

         <Dialog open={estadoModalOpen} onOpenChange={setEstadoModalOpen}>
           <DialogContent className="sm:max-w-sm">
             <DialogHeader>
               <DialogTitle><LocalizedText text={"Cambiar Estado"} /></DialogTitle>
               <DialogDescription><LocalizedText text={"Selecciona el nuevo estado para el registro."} /></DialogDescription>
             </DialogHeader>
             <div className="py-4">
               <div className="flex flex-col gap-2">
                 <Button onClick={() => {
                   if (!selectedEstadoRow) return;
                   const { id, type } = selectedEstadoRow;
                   if (type === 'glup') {
                     setGlupRows((prev) => prev.map((row) => row.id === id ? { ...row, estado: 'retenido' } : row));
                   } else {
                     setJustyRows((prev) => prev.map((row) => row.id === id ? { ...row, estado: 'retenido' } : row));
                   }
                   setEstadoModalOpen(false);
                   setSelectedEstadoRow(null);
                 }} className="rounded-full bg-amber-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-amber-700 transition-none"><LocalizedText text={"Retenido"} /></Button>
                 <Button onClick={() => {
                   if (!selectedEstadoRow) return;
                   const { id, type } = selectedEstadoRow;
                   if (type === 'glup') {
                     setGlupRows((prev) => prev.map((row) => row.id === id ? { ...row, estado: 'liberado' } : row));
                   } else {
                     setJustyRows((prev) => prev.map((row) => row.id === id ? { ...row, estado: 'liberado' } : row));
                   }
                   setEstadoModalOpen(false);
                   setSelectedEstadoRow(null);
                 }} className="rounded-full bg-emerald-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-emerald-700 transition-none"><LocalizedText text={"Liberado"} /></Button>
               </div>
             </div>
             <DialogFooter>
               <Button variant="outline" onClick={() => setEstadoModalOpen(false)} className="rounded-xl"><LocalizedText text={"Cancelar"} /></Button>
             </DialogFooter>
           </DialogContent>
         </Dialog>

         {isAdmin && (
          <ProductionEntryDialog
            isOpen={isEntryDialogOpen}
            onClose={() => setIsEntryDialogOpen(false)}
            onSave={handleSaveRealProduction}
          />
        )}

        <KeyboardShortcuts isOpen={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />
        {user && <NotificationAlert key={user.id} userId={user.id} />}
        <Toaster />
      </div>
    </SidebarProvider>
  );
}

function TablaResumenReporteDiario({ informesOperacionales, tasks, realProduction, lineSpeeds, lineSpeedHistory, fecha, planificadasPorDia, ordenes, semanaFechas }: any) {
  const row = calcularTotalesDiario(informesOperacionales || [], tasks, realProduction, lineSpeeds, fecha, planificadasPorDia, ordenes, semanaFechas, undefined, 'DIARIO', lineSpeedHistory);
  return (
    <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
      <div className="p-4">
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto pointer-events-auto">
          <table className="w-full border-collapse text-center" style={{ minWidth: 1400 }}>
            <thead>
              <tr className="bg-slate-100">
                 <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[80px]"><LocalizedText text={"Planificado TD"} /></th>
                 <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[80px]"><LocalizedText text={"Planificado TN"} /></th>
                 <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[80px]"><LocalizedText text={"Alcance TD"} /></th>
                 <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[80px]"><LocalizedText text={"Alcance TN"} /></th>
                <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[80px]"><LocalizedText text={"% CUMPLIMIENTO TD"} /></th>
                <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[80px]"><LocalizedText text={"% CUMPLIMIENTO TN"} /></th>
                      <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[80px]"><LocalizedText text={"DISPONIBILIDAD TOTAL"} /></th>
                    </tr>
            </thead>
            <tbody>
              <tr className="even:bg-slate-50/60">
                <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.totalPlanificadoTD)}</td>
                <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.totalPlanificadoTN ?? '0')}</td>
                <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.totalAlcanceTD)}</td>
                <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.totalAlcanceTN ?? '0')}</td>
                <td style={getCumplimientoCellStyle(row.totalAlcanceTD, row.totalPlanificadoTD)} className="planta-cumplimiento-cell px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{row.cumplimientoTD}</td>
                <td style={getCumplimientoCellStyle(row.totalAlcanceTN, row.totalPlanificadoTN)} className="planta-cumplimiento-cell px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{row.cumplimientoTN}</td>
                <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.disponibilidadTotal)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}


function minutosAHoras(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function minutosAHorasDecimal(minutos: number): string {
  return (minutos / 60).toFixed(2).replace('.', ',');
}

function horasAMinutos(horas: string): number {
  if (!horas) return 0;
  const parts = String(horas).split(':');
  if (parts.length === 2) {
    return (Number(parts[0]) || 0) * 60 + (Number(parts[1]) || 0);
  }
  return 0;
}

function sumarHoras(...valores: string[]): string {
  const totalMinutos = valores.reduce((acc, v) => acc + horasAMinutos(v), 0);
  return minutosAHoras(totalMinutos);
}

function sumarHorasDecimal(...valores: string[]): string {
  const totalMinutos = valores.reduce((acc: number, v) => {
    if (!v) return acc;
    const num = parseFloat(String(v).replace(',', '.'));
    return acc + (Number.isFinite(num) ? num * 60 : 0);
  }, 0);
  return minutosAHorasDecimal(totalMinutos);
}

function clasificarParada(tipo: string): string {
  const t = String(tipo || '').toUpperCase();
  if (t.includes('PROGRAMADA')) return 'programadas';
  if (t.includes('AVERÍA') || t.includes('FALLA')) return 'averia';
  if (t.includes('OPERACIONAL')) return 'operacionales';
  if (t.includes('AUSENTISMO')) return 'ausentismo';
  if (t.includes('ADECUACIONES')) return 'adecuaciones';
  if (t.includes('SERVICIO') || t.includes('MANTENIMIENTO')) return 'servicios';
  if (t.includes('EXTERNA') || t.includes('EXTERNO')) return 'externas';
  return 'operacionales';
}

function indexarOrdenesSapPorLineaYFecha(ordenesSap: any[] | undefined, fechas: string[]) {
  const fechasIncluidas = new Set(fechas);
  const alcancePorLinea = new Map<number, { diurno: number; nocturno: number }>();
  const cajasPorLineaFecha = new Map<string, { diurno: number; nocturno: number }>();

  (ordenesSap || []).forEach((orden: any) => {
    const linea = Number(orden?.linea);
    if (!Number.isInteger(linea) || linea < 1 || linea > 7 || !Array.isArray(orden?.dias)) return;
    const fechasOrdenVistas = new Set<string>();

    orden.dias.forEach((dia: any) => {
      const fechaDia = String(dia?.fechaInicio || '');
      if (!dia || !fechasIncluidas.has(fechaDia)) return;

      const diurno = (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0);
      const nocturno = Number(dia.cajas4) || 0;
      const alcanceLinea = alcancePorLinea.get(linea) || { diurno: 0, nocturno: 0 };
      alcanceLinea.diurno += diurno;
      alcanceLinea.nocturno += nocturno;
      alcancePorLinea.set(linea, alcanceLinea);

      if (fechasOrdenVistas.has(fechaDia)) return;
      fechasOrdenVistas.add(fechaDia);
      const key = `${linea}|${fechaDia}`;
      const cajasFecha = cajasPorLineaFecha.get(key) || { diurno: 0, nocturno: 0 };
      cajasFecha.diurno += diurno;
      cajasFecha.nocturno += nocturno;
      cajasPorLineaFecha.set(key, cajasFecha);
    });
  });

  return { alcancePorLinea, cajasPorLineaFecha };
}

function calcularTotalesDiario(informesOperacionales: any[], tasks: any[], realProduction: any, lineSpeeds: any, fecha?: Date, planificadasPorDia?: Record<string, Record<string, Record<number, { diurno: number, nocturno: number }>>>, ordenes?: any[], semanaFechas?: string[], ordenesSap?: any[], turno: 'DIURNO' | 'NOCTURNO' | 'DIARIO' = 'DIARIO', lineSpeedHistory: Record<string, Record<string, number>> = {}) {
  let informeDelDia: any[] = [];
  let diaPlanificada: any = {};
  if (semanaFechas && semanaFechas.length > 0) {
    const fechasSemana = new Set(semanaFechas);
    informeDelDia = (informesOperacionales || []).filter((r: any) =>
      fechasSemana.has(String(r.fecha || '')) &&
      (turno === 'DIARIO' || String(r.turno || '').toUpperCase() === turno)
    );
    semanaFechas.forEach(f => {
      const dia = planificadasPorDia?.[f] || {};
      Object.entries(dia).forEach(([sabor, porLinea]: [string, any]) => {
        if (!diaPlanificada[sabor]) diaPlanificada[sabor] = {};
        Object.entries(porLinea).forEach(([lineaStr, valores]: [string, any]) => {
          if (!diaPlanificada[sabor][lineaStr]) diaPlanificada[sabor][lineaStr] = { diurno: 0, nocturno: 0 };
          diaPlanificada[sabor][lineaStr].diurno += valores.diurno || 0;
          diaPlanificada[sabor][lineaStr].nocturno += valores.nocturno || 0;
        });
      });
    });
  } else {
    const targetDate = fecha ? format(fecha, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd');
    informeDelDia = (informesOperacionales || []).filter((r: any) => String(r.fecha || '') === targetDate);
    diaPlanificada = planificadasPorDia?.[targetDate] || {};
  }
  const tareasLinea = (tasks || []).filter((t: any) => String(t.lineId || '') !== '');
  const lineas = ['Línea 1', 'Línea 2', 'Línea 3', 'Línea 4', 'Línea 5', 'Línea 6', 'Línea 7'];
  const targetDate = fecha ? format(fecha, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd');
  const fechaFiltro = (semanaFechas && semanaFechas.length > 0) ? semanaFechas : [targetDate];
  const horasProgramadasCalc = getHorasProgramadasPorDia(tasks, fechaFiltro, turno);
  const horasProgramadasAjustadas = ajustarHorasProgramadas(horasProgramadasCalc.horasProgramadas, horasProgramadasCalc.cpHours, turno);
  const ordenesSapPorFecha = indexarOrdenesSapPorLineaYFecha(ordenesSap, fechaFiltro);
  const velocidadesPorFecha = new Map(
    fechaFiltro.map((fechaDia) => [fechaDia, getLineSpeedsForDate(fechaDia, lineSpeeds, lineSpeedHistory)])
  );

  let totalPlanificadoTD = 0;
  let totalPlanificadoTN = 0;
  let totalAlcanceTD = 0;
  let totalAlcanceTN = 0;
  let totalHorasProgramadasReales = 0;
  let totalHorasEfectivas = 0;
  const totalParadasAveriaHoras = informeDelDia
    .filter((r: any) => ['AVERIA', 'AVERÍA'].includes(String(r.tipoParada || '').toUpperCase()))
    .reduce((acc: number, r: any) => acc + (Number(r.totalMin) || 0), 0) / 60;
  let count = 0;

  lineas.forEach((lineaNombre, idx) => {
    const lineaNum = idx + 1;
    const paradasLinea = informeDelDia.filter((r: any) => r.linea === lineaNombre);
    const totalParadaMin = paradasLinea.reduce((acc: number, r: any) => acc + (Number(r.totalMin) || 0), 0);
    const porTipo: Record<string, number> = { programadas: 0, averia: 0, operacionales: 0, ausentismo: 0, adecuaciones: 0, servicios: 0, externas: 0 };
    paradasLinea.forEach((r: any) => {
      const k = clasificarParada(r.tipoParada);
      porTipo[k] = (porTipo[k] || 0) + (Number(r.totalMin) || 0);
    });
    const tareas = tareasLinea.filter((t: any) => t.lineId === String(lineaNum));
    const planificadoTD = Number(Object.values(diaPlanificada).reduce((acc: number, porLinea: any) => acc + (porLinea?.[lineaNum]?.diurno || 0), 0));
    const planificadoTN = Number(Object.values(diaPlanificada).reduce((acc: number, porLinea: any) => acc + (porLinea?.[lineaNum]?.nocturno || 0), 0));
    const alcanceLinea = ordenesSapPorFecha.alcancePorLinea.get(lineaNum);
    const alcanceTD = alcanceLinea?.diurno || 0;
    const alcanceTN = alcanceLinea?.nocturno || 0;

    totalPlanificadoTD += planificadoTD;
    totalPlanificadoTN += planificadoTN;
    totalAlcanceTD += alcanceTD;
    totalAlcanceTN += alcanceTN;

    const horasProgramadasLinea = horasProgramadasAjustadas[idx] || 0;
    const paradasProgramadasLinea = minutosAHorasDecimal(porTipo.programadas || 0);
    const horasProgramadasRealesLinea = Math.max(0, horasProgramadasLinea - Number.parseFloat(String(paradasProgramadasLinea || '0').replace(',', '.')));
    const horasEfectivasLinea = fechaFiltro.reduce((total, fechaDia) => {
      const velocidad = Number(velocidadesPorFecha.get(fechaDia)?.[String(lineaNum)] || 0);
      if (velocidad <= 0) return total;
      const cajasPorTurno = ordenesSapPorFecha.cajasPorLineaFecha.get(`${lineaNum}|${fechaDia}`);
      const cajasDia = (cajasPorTurno?.diurno || 0) + (cajasPorTurno?.nocturno || 0);
      return total + cajasDia / velocidad;
    }, 0);

    totalHorasProgramadasReales += horasProgramadasRealesLinea;
    totalHorasEfectivas += horasEfectivasLinea;
    count += 1;
  });

  const cumplimientoTD = totalPlanificadoTD > 0 ? ((totalAlcanceTD / totalPlanificadoTD) * 100).toFixed(2).replace('.', ',') + '%' : '0,00%';
  const cumplimientoTN = totalPlanificadoTN > 0 ? ((totalAlcanceTN / totalPlanificadoTN) * 100).toFixed(2).replace('.', ',') + '%' : '0,00%';
  const disponibilidadTotal = count > 0 && totalHorasProgramadasReales > 0 ? (totalHorasEfectivas / totalHorasProgramadasReales * 100).toFixed(2).replace('.', ',') + '%' : '0,00%';
  const disponibilidadPorAveria = totalHorasProgramadasReales > 0
    ? (((totalHorasProgramadasReales - totalParadasAveriaHoras) / totalHorasProgramadasReales) * 100).toFixed(2).replace('.', ',') + '%'
    : '0,00%';

  return {
    totalPlanificadoTD: String(Math.round(totalPlanificadoTD)),
    totalPlanificadoTN: String(Math.round(totalPlanificadoTN)),
    totalAlcanceTD: String(totalAlcanceTD),
    totalAlcanceTN: String(totalAlcanceTN),
    cumplimientoTD,
    cumplimientoTN,
    disponibilidadTotal,
    disponibilidadPorAveria,
  };
}

function getHorasProgramadasPorFechas(
  tasks: any[],
  fechas: string[],
  turno: 'DIURNO' | 'NOCTURNO' | 'DIARIO'
): {
  porFecha: Map<string, { horasProgramadas: number[]; cpHours: number[] }>;
  horasProgramadas: number[];
  cpHours: number[];
} {
  const horasProgramadas = Array(7).fill(0);
  const cpHours = Array(7).fill(0);
  const fechaSet = new Set(fechas);
  const porFecha = new Map<string, { horasProgramadas: number[]; cpHours: number[] }>();
  fechaSet.forEach((fecha) => {
    porFecha.set(fecha, { horasProgramadas: Array(7).fill(0), cpHours: Array(7).fill(0) });
  });
  if (fechaSet.size === 0) return { porFecha, horasProgramadas, cpHours };

  const PROD_DAY_START_HOUR = 7;
  const SHIFT_SPLIT_HOUR = 18;
  const SHIFT_SPLIT_MINUTE = 30;

  const getProdDayStart = (date: Date) => {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    if (date.getHours() < PROD_DAY_START_HOUR) {
      d.setDate(d.getDate() - 1);
    }
    return d;
  };

  (tasks || []).forEach(task => {
    const start = new Date(task.startTime);
    const end = new Date(task.endTime);
    const linea = Number(task.lineId);
    const name = String(task.name || '').trim();

    if (isNaN(start.getTime()) || isNaN(end.getTime()) || !linea || linea < 1 || linea > 7) return;
    if (start >= end) return;

    const isCP = name.includes('CP') && !name.includes('CIP');

    const prodDayStart = getProdDayStart(start);
    const prodDayEnd = getProdDayStart(end);
    let currentDay = new Date(prodDayStart);

    while (currentDay <= prodDayEnd) {
      const dayKey = format(currentDay, 'yyyy-MM-dd');
      if (!fechaSet.has(dayKey)) {
        currentDay.setDate(currentDay.getDate() + 1);
        continue;
      }

      const dayStart = new Date(currentDay);
      dayStart.setHours(PROD_DAY_START_HOUR, 0, 0, 0);
      const dayEnd = new Date(currentDay);
      dayEnd.setDate(dayEnd.getDate() + 1);
      dayEnd.setHours(PROD_DAY_START_HOUR, 0, 0, 0);

      const taskStartInDay = start < dayStart ? dayStart : start;
      const taskEndInDay = end > dayEnd ? dayEnd : end;

      if (taskStartInDay < taskEndInDay) {
        const splitTime = new Date(dayStart);
        splitTime.setHours(SHIFT_SPLIT_HOUR, SHIFT_SPLIT_MINUTE, 0, 0);

        let diurnoDia = 0;
        let nocturnoDia = 0;

        if (taskStartInDay < splitTime) {
          const dEnd = taskEndInDay < splitTime ? taskEndInDay : splitTime;
          const ms = dEnd.getTime() - taskStartInDay.getTime();
          if (ms > 0) diurnoDia += ms / (1000 * 60 * 60);
        }
        if (taskEndInDay > splitTime) {
          const nStart = taskStartInDay > splitTime ? taskStartInDay : splitTime;
          const ms = taskEndInDay.getTime() - nStart.getTime();
          if (ms > 0) nocturnoDia += ms / (1000 * 60 * 60);
        }

        if (turno === 'DIURNO') {
          porFecha.get(dayKey)!.horasProgramadas[linea - 1] += diurnoDia;
        } else if (turno === 'NOCTURNO') {
          porFecha.get(dayKey)!.horasProgramadas[linea - 1] += nocturnoDia;
        } else {
          porFecha.get(dayKey)!.horasProgramadas[linea - 1] += diurnoDia + nocturnoDia;
        }

        if (isCP) {
          porFecha.get(dayKey)!.cpHours[linea - 1] += diurnoDia + nocturnoDia;
        }
      }

      currentDay.setDate(currentDay.getDate() + 1);
    }
  });

  porFecha.forEach((horasDia) => {
    horasDia.horasProgramadas.forEach((horas, index) => {
      horasProgramadas[index] += horas;
      cpHours[index] += horasDia.cpHours[index];
    });
  });

  return { porFecha, horasProgramadas, cpHours };
}

function getHorasProgramadasPorDia(tasks: any[], fechas: string[], turno: 'DIURNO' | 'NOCTURNO' | 'DIARIO'): { horasProgramadas: number[]; cpHours: number[] } {
  const { horasProgramadas, cpHours } = getHorasProgramadasPorFechas(tasks, fechas, turno);
  return { horasProgramadas, cpHours };
}

function ajustarHorasProgramadas(horasProgramadas: number[], cpHours: number[], turno: 'DIURNO' | 'NOCTURNO' | 'DIARIO'): number[] {
  if (turno === 'DIARIO') {
    return horasProgramadas.map((val, idx) => Math.max(0, val - (cpHours[idx] || 0)));
  }
  return horasProgramadas;
}

  function useReportData(informesOperacionales: any[], tasks: any[], realProduction: any, lineSpeeds: any, turno: 'DIURNO' | 'NOCTURNO' | 'DIARIO' = 'DIURNO', fecha?: Date, planificadasPorDia?: Record<string, Record<string, Record<number, { diurno: number, nocturno: number }>>>, ordenes?: any[], velocidadesDt?: { td: string[], tn: string[] }, hrsPagadasDia?: string[], hrsProgramadasDia?: string[], semanaFechas?: string[], allTasks?: any[], ordenesSap?: any[], lineSpeedHistory: Record<string, Record<string, number>> = {}) {
   return useMemo(() => {
     let informeDelDia: any[] = [];
     let diaPlanificada: any = {};
     if (semanaFechas && semanaFechas.length > 0) {
       informeDelDia = (informesOperacionales || []).filter((r: any) => semanaFechas.includes(String(r.fecha || '')));
       semanaFechas.forEach(f => {
         const dia = planificadasPorDia?.[f] || {};
         Object.entries(dia).forEach(([sabor, porLinea]: [string, any]) => {
           if (!diaPlanificada[sabor]) diaPlanificada[sabor] = {};
           Object.entries(porLinea).forEach(([lineaStr, valores]: [string, any]) => {
             if (!diaPlanificada[sabor][lineaStr]) diaPlanificada[sabor][lineaStr] = { diurno: 0, nocturno: 0 };
             diaPlanificada[sabor][lineaStr].diurno += valores.diurno || 0;
             diaPlanificada[sabor][lineaStr].nocturno += valores.nocturno || 0;
           });
         });
       });
     } else {
       const targetDate = fecha ? format(fecha, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd');
       informeDelDia = (informesOperacionales || []).filter((r: any) => String(r.fecha || '') === targetDate && (turno === 'DIARIO' || String(r.turno || '').toUpperCase() === turno));
       diaPlanificada = planificadasPorDia?.[targetDate] || {};
     }
     const tareasLinea = (tasks || []).filter((t: any) => String(t.lineId || '') !== '');
     const targetDate = fecha ? format(fecha, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd');
     const fechaFiltro = (semanaFechas && semanaFechas.length > 0) ? semanaFechas : [targetDate];
     const horasProgramadasCalc = getHorasProgramadasPorFechas(allTasks || tasks, fechaFiltro, turno);
     const horasProgramadasAjustadas = ajustarHorasProgramadas(horasProgramadasCalc.horasProgramadas, horasProgramadasCalc.cpHours, turno);
     const horasProgramadasAjustadasPorFecha = new Map(
       Array.from(horasProgramadasCalc.porFecha, ([fechaDia, horasDia]) => [
         fechaDia,
         ajustarHorasProgramadas(horasDia.horasProgramadas, horasDia.cpHours, turno),
       ])
     );
     const velocidadesPorFecha = new Map(
       fechaFiltro.map((fechaDia) => [fechaDia, getLineSpeedsForDate(fechaDia, lineSpeeds, lineSpeedHistory)])
     );
     const ordenesSapPorFecha = indexarOrdenesSapPorLineaYFecha(ordenesSap, fechaFiltro);

    const lineas = ['Línea 1', 'Línea 2', 'Línea 3', 'Línea 4', 'Línea 5', 'Línea 6', 'Línea 7'];
    return lineas.map((lineaNombre, idx) => {
      const lineaNum = idx + 1;
      const paradasLinea = informeDelDia.filter((r: any) => r.linea === lineaNombre);
      const totalParadaMin = paradasLinea.reduce((acc: number, r: any) => acc + (Number(r.totalMin) || 0), 0);
      const porTipo: Record<string, number> = { programadas: 0, averia: 0, operacionales: 0, ausentismo: 0, adecuaciones: 0, servicios: 0, externas: 0 };
      paradasLinea.forEach((r: any) => {
        const k = clasificarParada(r.tipoParada);
        porTipo[k] = (porTipo[k] || 0) + (Number(r.totalMin) || 0);
      });
      const programadas = minutosAHorasDecimal(porTipo.programadas || 0);
      const averia = minutosAHorasDecimal(paradasLinea.filter((r: any) => String(r.tipoParada || '').toUpperCase() === 'AVERIA' || String(r.tipoParada || '').toUpperCase() === 'AVERÍA').reduce((acc: number, r: any) => acc + (Number(r.totalMin) || 0), 0));
      const operacionales = minutosAHorasDecimal(paradasLinea.filter((r: any) => String(r.tipoParada || '').toUpperCase() === 'OPERACIONAL').reduce((acc: number, r: any) => acc + (Number(r.totalMin) || 0), 0));
      const adecuaciones = minutosAHorasDecimal(paradasLinea.filter((r: any) => String(r.tipoParada || '').toUpperCase() === 'ADECUACIONES').reduce((acc: number, r: any) => acc + (Number(r.totalMin) || 0), 0));
      const serviciosTipoParada = ['SALA DE MAQUINAS', 'SALA DE JARABE', 'PTAB', 'INSUMOS', 'CALIDAD'];
      const servicios = minutosAHorasDecimal(paradasLinea.filter((r: any) => serviciosTipoParada.includes(String(r.tipoParada || '').toUpperCase())).reduce((acc: number, r: any) => acc + (Number(r.totalMin) || 0), 0));
      const ausentismo = minutosAHorasDecimal(paradasLinea.filter((r: any) => String(r.tipoParada || '').toUpperCase() === 'AUSENTISMO').reduce((acc: number, r: any) => acc + (Number(r.totalMin) || 0), 0));
      const externas = minutosAHorasDecimal(paradasLinea.filter((r: any) => String(r.tipoParada || '').toUpperCase() === 'FALLA DE E/E').reduce((acc: number, r: any) => acc + (Number(r.totalMin) || 0), 0));
        const horasPagadas = (hrsPagadasDia || [])[idx] || '0';
        const manualHorasProgramadas = (hrsProgramadasDia || [])[idx];
        const autoHorasProgramadas = horasProgramadasAjustadas[idx] || 0;
        const horasProgramadas = manualHorasProgramadas && Number(manualHorasProgramadas) > 0
          ? manualHorasProgramadas
          : String(autoHorasProgramadas.toFixed(2)).replace('.', ',');
        const cpHours = horasProgramadasCalc.cpHours[idx] || 0;
        const paradasProgramadas = minutosAHorasDecimal(porTipo.programadas || 0);
        const horasProgramadasReales = (() => {
          const toNum = (v: any) => Number.parseFloat(String(v || '0').replace(',', '.')) || 0;
          const hp = toNum(horasProgramadas);
          const pp = toNum(paradasProgramadas);
          return Math.max(0, hp - pp).toFixed(2).replace('.', ',');
        })();
        const ponderacionVelocidad = fechaFiltro.reduce((total, fechaDia) => {
          const horasProgramadasDia = horasProgramadasAjustadasPorFecha.get(fechaDia)?.[idx] || 0;
          const velocidadDia = Number(velocidadesPorFecha.get(fechaDia)?.[String(lineaNum)] || 0);
          return {
            capacidad: total.capacidad + velocidadDia * horasProgramadasDia,
            horas: total.horas + horasProgramadasDia,
          };
        }, { capacidad: 0, horas: 0 });
        const cajasH = ponderacionVelocidad.horas > 0
          ? ponderacionVelocidad.capacidad / ponderacionVelocidad.horas
          : 0;
        const tareas = tareasLinea.filter((t: any) => t.lineId === String(lineaNum));
      const planificadoTD = Number(Object.values(diaPlanificada).reduce((acc: number, porLinea: any) => acc + (porLinea?.[lineaNum]?.diurno || 0), 0));
      const planificadoTN = Number(Object.values(diaPlanificada).reduce((acc: number, porLinea: any) => acc + (porLinea?.[lineaNum]?.nocturno || 0), 0));
      const alcanceLinea = ordenesSapPorFecha.alcancePorLinea.get(lineaNum);
      const alcanceTD = alcanceLinea?.diurno || 0;
      const alcanceTN = alcanceLinea?.nocturno || 0;
      const cumplimientoTD = planificadoTD > 0 ? ((alcanceTD / planificadoTD) * 100).toFixed(2).replace('.', ',') + '%' : '0,00%';
      const cumplimientoTN = planificadoTN > 0 ? ((alcanceTN / planificadoTN) * 100).toFixed(2).replace('.', ',') + '%' : '0,00%';
        const raw = (velocidadesDt?.td?.[idx]) ?? '';
        const velocidadBase = Number(String(raw).replace(',', '.')) || 0;
        const factorVelocidad = (() => {
          if (lineaNum >= 1 && lineaNum <= 4) return 6;
          if (lineaNum === 5 || lineaNum === 7) return 12;
          if (lineaNum === 6) return 15;
          return 0;
        })();
        const velocidad = factorVelocidad > 0 ? (cajasH * factorVelocidad / 60) : velocidadBase;
       const tiempoMuerto = minutosAHorasDecimal(Math.max(0, totalParadaMin - (porTipo.programadas || 0)));
        const relacion = (() => {
          const toNum = (v: any) => Number.parseFloat(String(v || '0').replace(',', '.')) || 0;
          return Math.max(0, toNum(horasProgramadas) + toNum(paradasProgramadas) - toNum(horasPagadas)).toFixed(2).replace('.', ',');
        })();
        const relacionNum = Number.parseFloat(String(relacion || '0').replace(',', '.')) || 0;
        const disponibilidadNum = (() => {
          const toNum = (v: any) => Number.parseFloat(String(v || '0').replace(',', '.')) || 0;
          const horasProgramadasNum = toNum(horasProgramadas);
          const totalRestar = toNum(servicios) + toNum(ausentismo) + toNum(externas) + toNum(adecuaciones) + toNum(averia) + toNum(operacionales) + toNum(paradasProgramadas);
          return Math.max(0, horasProgramadasNum - totalRestar);
        })();
        const disponibilidad = disponibilidadNum.toFixed(2).replace('.', ',');
        const disponibilidadRealHrs = Number.parseFloat(String(disponibilidad || '0').replace(',', '.')) || 0;
        const produccionTeoricaNum = fechaFiltro.length === 1
          ? cajasH * disponibilidadRealHrs
          : fechaFiltro.reduce((total, fechaDia) => {
              const horasProgramadasDia = horasProgramadasAjustadasPorFecha.get(fechaDia)?.[idx] || 0;
              const paradasDia = paradasLinea
                .filter((registro: any) => String(registro.fecha || '') === fechaDia)
                .reduce((suma: number, registro: any) => suma + (Number(registro.totalMin) || 0), 0) / 60;
              const velocidadDia = Number(velocidadesPorFecha.get(fechaDia)?.[String(lineaNum)] || 0);
              return total + Math.max(0, horasProgramadasDia - paradasDia) * velocidadDia;
            }, 0);
        const horasEfectivasStr = (() => {
          const horas = fechaFiltro.reduce((total, fechaDia) => {
            const velocidadDia = Number(velocidadesPorFecha.get(fechaDia)?.[String(lineaNum)] || 0);
            if (velocidadDia <= 0) return total;
            const cajasPorTurno = ordenesSapPorFecha.cajasPorLineaFecha.get(`${lineaNum}|${fechaDia}`);
            const cajasDia = turno === 'DIARIO'
              ? (cajasPorTurno?.diurno || 0) + (cajasPorTurno?.nocturno || 0)
              : turno === 'DIURNO'
                ? cajasPorTurno?.diurno || 0
                : cajasPorTurno?.nocturno || 0;
            return total + cajasDia / velocidadDia;
          }, 0);
          return horas.toFixed(2).replace('.', ',');
        })();
        const horasEfectivasNum = Number.parseFloat(String(horasEfectivasStr || '0').replace(',', '.')) || 0;
        const tiempoMuertoInexplicableRaw = disponibilidadNum - horasEfectivasNum;
        const tiempoMuertoInexplicable = tiempoMuertoInexplicableRaw.toFixed(2).replace('.', ',');
        const tiempoMuertoInexplicableNum = tiempoMuertoInexplicableRaw;

        return {
          linea: lineaNombre,
          planificadoTD: String(Math.round(planificadoTD)),
          planificadoTN: String(Math.round(planificadoTN)),
          alcanceTD: String(alcanceTD),
          alcanceTN: String(alcanceTN),
          cumplimientoTD,
          cumplimientoTN,
          velocidad: String(velocidad),
          cajasH: String(cajasH),
          horasPagadas,
          horasProgramadas,
          paradasProgramadas,
          horasProgramadasReales,
          cpHours: String(cpHours.toFixed(2)).replace('.', ','),
          relacion,
          servicios,
          ausentismo,
          externas,
          adecuaciones,
          averia,
          operacionales,
          disponibilidad,
          produccionTeorica: Number.isFinite(produccionTeoricaNum) ? String(Math.round(produccionTeoricaNum)) : '0',
          horasEfectivas: horasEfectivasStr,
          tiempoMuertoInexplicable,
          tiempoMuertoInexplicableRaw,
          tiempoMuertoNegativo: tiempoMuertoInexplicableRaw < 0,
        };
    });
  }, [informesOperacionales, tasks, realProduction, lineSpeeds, lineSpeedHistory, turno, fecha, planificadasPorDia, ordenes, velocidadesDt, semanaFechas, hrsPagadasDia, hrsProgramadasDia, allTasks, ordenesSap]);
}

function getResumenPorLinea(informesOperacionales: any[], tasks: any[], realProduction: any, lineSpeeds: any, fecha?: Date, planificadasPorDia?: Record<string, Record<string, Record<number, { diurno: number, nocturno: number }>>>, ordenes?: any[], semanaFechas?: string[], ordenesSap?: any[], lineSpeedHistory: Record<string, Record<string, number>> = {}) {
  let informeDelDia: any[] = [];
  let diaPlanificada: any = {};
  if (semanaFechas && semanaFechas.length > 0) {
    informeDelDia = (informesOperacionales || []).filter((r: any) => semanaFechas.includes(String(r.fecha || '')));
    semanaFechas.forEach(f => {
      const dia = planificadasPorDia?.[f] || {};
      Object.entries(dia).forEach(([sabor, porLinea]: [string, any]) => {
        if (!diaPlanificada[sabor]) diaPlanificada[sabor] = {};
        Object.entries(porLinea).forEach(([lineaStr, valores]: [string, any]) => {
          if (!diaPlanificada[sabor][lineaStr]) diaPlanificada[sabor][lineaStr] = { diurno: 0, nocturno: 0 };
          diaPlanificada[sabor][lineaStr].diurno += valores.diurno || 0;
          diaPlanificada[sabor][lineaStr].nocturno += valores.nocturno || 0;
        });
      });
    });
  } else {
    const targetDate = fecha ? format(fecha, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd');
    informeDelDia = (informesOperacionales || []).filter((r: any) => String(r.fecha || '') === targetDate);
    diaPlanificada = planificadasPorDia?.[targetDate] || {};
  }
  const tareasLinea = (tasks || []).filter((t: any) => String(t.lineId || '') !== '');
  const lineas = ['Línea 1', 'Línea 2', 'Línea 3', 'Línea 4', 'Línea 5', 'Línea 6', 'Línea 7'];
  const targetDate = fecha ? format(fecha, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd');
  const fechaFiltro = (semanaFechas && semanaFechas.length > 0) ? semanaFechas : [targetDate];
  const horasProgramadasCalc = getHorasProgramadasPorFechas(tareasLinea, fechaFiltro, 'DIARIO');
  const horasProgramadasAjustadas = ajustarHorasProgramadas(horasProgramadasCalc.horasProgramadas, horasProgramadasCalc.cpHours, 'DIARIO');
  const horasProgramadasAjustadasPorFecha = new Map(
    Array.from(horasProgramadasCalc.porFecha, ([fechaDia, horasDia]) => [
      fechaDia,
      ajustarHorasProgramadas(horasDia.horasProgramadas, horasDia.cpHours, 'DIARIO'),
    ])
  );
  const velocidadesPorFecha = new Map(
    fechaFiltro.map((fechaDia) => [fechaDia, getLineSpeedsForDate(fechaDia, lineSpeeds, lineSpeedHistory)])
  );
  const ordenesSapPorFecha = indexarOrdenesSapPorLineaYFecha(ordenesSap, fechaFiltro);

  return lineas.map((lineaNombre, idx) => {
    const lineaNum = idx + 1;
    const paradasLinea = informeDelDia.filter((r: any) => r.linea === lineaNombre);
    const totalParadaMin = paradasLinea.reduce((acc: number, r: any) => acc + (Number(r.totalMin) || 0), 0);
    const porTipo: Record<string, number> = { programadas: 0, averia: 0, operacionales: 0, ausentismo: 0, adecuaciones: 0, servicios: 0, externas: 0 };
    paradasLinea.forEach((r: any) => {
      const k = clasificarParada(r.tipoParada);
      porTipo[k] = (porTipo[k] || 0) + (Number(r.totalMin) || 0);
    });
    const tareas = tareasLinea.filter((t: any) => t.lineId === String(lineaNum));
    const planificado = Number(Object.values(diaPlanificada).reduce((acc: number, porLinea: any) => acc + (porLinea?.[lineaNum]?.diurno || 0) + (porLinea?.[lineaNum]?.nocturno || 0), 0));
    const horasProgramadasLinea = horasProgramadasAjustadas[idx] || 0;
    const paradasProgramadasLinea = minutosAHorasDecimal(porTipo.programadas || 0);
    const horasProgramadasRealesLinea = Math.max(
      0,
      horasProgramadasLinea - (Number.parseFloat(String(paradasProgramadasLinea || '0').replace(',', '.')) || 0)
    );
    const produccionTeorica = fechaFiltro.reduce((total, fechaDia) => {
      const horasProgramadasDia = horasProgramadasAjustadasPorFecha.get(fechaDia)?.[idx] || 0;
      const paradasDia = paradasLinea
        .filter((registro: any) => String(registro.fecha || '') === fechaDia)
        .reduce((suma: number, registro: any) => suma + (Number(registro.totalMin) || 0), 0) / 60;
      const velocidadDia = Number(velocidadesPorFecha.get(fechaDia)?.[String(lineaNum)] || 0);
      return total + Math.max(0, horasProgramadasDia - paradasDia) * velocidadDia;
    }, 0);
    const alcanceLinea = ordenesSapPorFecha.alcancePorLinea.get(lineaNum);
    const alcanceTD = alcanceLinea?.diurno || 0;
    const alcanceTN = alcanceLinea?.nocturno || 0;
    const diferenciaTeoricaReal = Number.isFinite(produccionTeorica) ? String(Math.round(produccionTeorica - (alcanceTD + alcanceTN))) : '0';
    const serviciosTiposParada = ['SALA DE MAQUINAS', 'SALA DE JARABE', 'PTAB', 'INSUMOS', 'CALIDAD'];
    const alcancePorFecha = (fechaDia: string) => {
      const cajasPorTurno = ordenesSapPorFecha.cajasPorLineaFecha.get(`${lineaNum}|${fechaDia}`);
      return (cajasPorTurno?.diurno || 0) + (cajasPorTurno?.nocturno || 0);
    };
    const horasACajas = (registros: any[]) => {
      const cajas = fechaFiltro.reduce((total, fechaDia) => {
        const horasDia = registros
          .filter((registro: any) => String(registro.fecha || '') === fechaDia)
          .reduce((suma: number, registro: any) => suma + (Number(registro.totalMin) || 0), 0) / 60;
        const velocidadDia = Number(velocidadesPorFecha.get(fechaDia)?.[String(lineaNum)] || 0);
        return total + horasDia * velocidadDia;
      }, 0);
      return String(Math.round(cajas));
    };
    const otCajas = horasACajas(paradasLinea.filter((r: any) => ['AVERIA', 'AVERÍA'].includes(String(r.tipoParada || '').toUpperCase())));
    const adecuacionesCajas = horasACajas(paradasLinea.filter((r: any) => String(r.tipoParada || '').toUpperCase() === 'ADECUACIONES'));
    const tiempoMuertoCajas = String(Math.round(fechaFiltro.reduce((total, fechaDia) => {
      const programadasDia = horasProgramadasAjustadasPorFecha.get(fechaDia)?.[idx] || 0;
      const paradasDia = paradasLinea
        .filter((registro: any) => String(registro.fecha || '') === fechaDia)
        .reduce((suma: number, registro: any) => suma + (Number(registro.totalMin) || 0), 0) / 60;
      const velocidadDia = Number(velocidadesPorFecha.get(fechaDia)?.[String(lineaNum)] || 0);
      const alcanceDia = alcancePorFecha(fechaDia);
      return total + Math.max(0, programadasDia - paradasDia - (velocidadDia > 0 ? alcanceDia / velocidadDia : 0)) * velocidadDia;
    }, 0)));
    const ausentismoCajas = horasACajas(paradasLinea.filter((r: any) => String(r.tipoParada || '').toUpperCase() === 'AUSENTISMO'));
    const serviciosCajas = horasACajas(paradasLinea.filter((r: any) => serviciosTiposParada.includes(String(r.tipoParada || '').toUpperCase())));
    const fallasElectricasCajas = horasACajas(paradasLinea.filter((r: any) => String(r.tipoParada || '').toUpperCase() === 'FALLA DE E/E'));
    const operacionalesCajas = horasACajas(paradasLinea.filter((r: any) => String(r.tipoParada || '').toUpperCase() === 'OPERACIONAL'));
    const acumulado = [
      otCajas,
      adecuacionesCajas,
      tiempoMuertoCajas,
      ausentismoCajas,
      serviciosCajas,
      fallasElectricasCajas,
      operacionalesCajas,
    ].reduce((total, cajas) => total + Number(cajas || 0), 0);
    const horasAveria = paradasLinea
      .filter((r: any) => ['AVERIA', 'AVERÍA'].includes(String(r.tipoParada || '').toUpperCase()))
      .reduce((acc: number, r: any) => acc + (Number(r.totalMin) || 0), 0) / 60;
    const disponibilidad = horasProgramadasRealesLinea > 0
      ? (((horasProgramadasRealesLinea - horasAveria) / horasProgramadasRealesLinea) * 100).toFixed(2).replace('.', ',') + '%'
      : '0,00%';

    const alcance = alcanceTD + alcanceTN;
    const cumplimiento = planificado > 0 ? ((alcance / planificado) * 100).toFixed(2).replace('.', ',') + '%' : '0,00%';

    return {
      linea: lineaNombre,
      planificado: String(Math.round(planificado)),
      alcance: String(alcance),
      cumplimiento,
      produccionTeorica: Number.isFinite(produccionTeorica) ? produccionTeorica.toFixed(0) : '0',
      diferenciaTeoricaReal,
      ot: otCajas,
      adecuaciones: adecuacionesCajas,
      tiempoMuerto: tiempoMuertoCajas,
      ausentismo: ausentismoCajas,
      servicios: serviciosCajas,
      fallasElectricas: fallasElectricasCajas,
      operacionales: operacionalesCajas,
      acumulado: String(acumulado),
      disponibilidad,
      horasProgramadasReales: horasProgramadasRealesLinea,
      horasAveria,
    };
  });
}

const TablaResumenPorLinea = memo(function TablaResumenPorLinea({ informesOperacionales, tasks, realProduction, lineSpeeds, lineSpeedHistory, fecha, planificadasPorDia, ordenes, semanaFechas, ordenesSap, mostrarTotales = false, mostrarBotonesCopiarColumnas = false }: any) {
  const { toast } = useToast();
  const datos = getResumenPorLinea(informesOperacionales, tasks, realProduction, lineSpeeds, fecha, planificadasPorDia, ordenes, semanaFechas, ordenesSap, lineSpeedHistory);
  const total = datos.reduce((acumulado: Record<string, number>, row: any) => {
    ['planificado', 'alcance', 'ot', 'adecuaciones', 'tiempoMuerto', 'ausentismo', 'servicios', 'fallasElectricas', 'operacionales', 'acumulado', 'horasProgramadasReales', 'horasAveria'].forEach((key) => {
      acumulado[key] = (acumulado[key] || 0) + (Number(row[key]) || 0);
    });
    return acumulado;
  }, {});
  const cumplimientoTotal = total.planificado > 0
    ? `${((total.alcance / total.planificado) * 100).toFixed(2).replace('.', ',')}%`
    : '0,00%';
  const disponibilidadTotal = total.horasProgramadasReales > 0
    ? `${(((total.horasProgramadasReales - total.horasAveria) / total.horasProgramadasReales) * 100).toFixed(2).replace('.', ',')}%`
    : '0,00%';
  const copiarColumna = async (nombreColumna: string, valores: string[]) => {
    const copied = await copiarTextoPlano(valores.join('\n'));
    toast({
      title: copied ? 'Copiado al portapapeles' : 'No se pudo copiar',
      description: copied ? `${nombreColumna} se copió como texto.` : `No se pudo copiar ${nombreColumna}. Verifica los permisos del navegador e inténtalo de nuevo.`,
      variant: copied ? 'default' : 'destructive',
    });
  };

  return (
    <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
      <div className="p-4">
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden pointer-events-auto">
          <table
            className="w-full table-fixed border-collapse text-center [&_th]:!min-w-0 [&_th]:whitespace-normal [&_th]:break-all [&_th]:leading-tight [&_td]:!min-w-0 [&_td]:break-all"
            style={{ width: '100%', maxWidth: '100%', tableLayout: 'fixed' }}
          >
            <thead>
              <tr className="bg-slate-100">
                <th className="px-0.5 py-1 text-[9px] font-black text-slate-500 uppercase tracking-wide border-b border-r border-slate-200"><LocalizedText text={"Línea"} /></th>
                <th className="px-0.5 py-1 text-[9px] font-black text-slate-500 uppercase tracking-wide border-b border-r border-slate-200"><LocalizedText text={"Planificado"} /></th>
                <th className="px-0.5 py-1 text-[9px] font-black text-slate-500 uppercase tracking-wide border-b border-r border-slate-200"><LocalizedText text={"Alcance"} /></th>
                <th className="px-0.5 py-1 text-[9px] font-black text-slate-500 uppercase tracking-wide border-b border-r border-slate-200"><LocalizedText text={"Cumplimiento"} /></th>
                <th className="px-0.5 py-1 text-[9px] font-black text-slate-500 uppercase tracking-wide border-b border-r border-slate-200"><LocalizedText text={"OT (Cajas)"} /></th>
                <th className="px-0.5 py-1 text-[9px] font-black text-slate-500 uppercase tracking-wide border-b border-r border-slate-200"><LocalizedText text={"Adecuaciones (Cajas)"} /></th>
                <th className="px-0.5 py-1 text-[9px] font-black text-slate-500 uppercase tracking-wide border-b border-r border-slate-200"><LocalizedText text={"Tiempo Muerto (Cajas)"} /></th>
                <th className="px-0.5 py-1 text-[9px] font-black text-slate-500 uppercase tracking-wide border-b border-r border-slate-200"><LocalizedText text={"Ausentismo (Cajas)"} /></th>
                <th className="px-0.5 py-1 text-[9px] font-black text-slate-500 uppercase tracking-wide border-b border-r border-slate-200"><LocalizedText text={"Servicios (Cajas)"} /></th>
                <th className="px-0.5 py-1 text-[9px] font-black text-slate-500 uppercase tracking-wide border-b border-r border-slate-200"><LocalizedText text={"Fallas Eléctricas (Cajas)"} /></th>
                <th className="px-0.5 py-1 text-[9px] font-black text-slate-500 uppercase tracking-wide border-b border-r border-slate-200"><LocalizedText text={"Operacionales (Cajas)"} /></th>
                <th className="px-0.5 py-1 text-[9px] font-black text-slate-500 uppercase tracking-wide border-b border-r border-slate-200"><LocalizedText text={"Acumulado"} /></th>
                <th className="px-0.5 py-1 text-[9px] font-black text-slate-500 uppercase tracking-wide border-b border-slate-200"><LocalizedText text={"Disponibilidad de Máquina"} /></th>
              </tr>
            </thead>
            <tbody>
              {datos.map((row, idx) => (
                <tr key={row.linea} className={idx % 2 === 0 ? 'even:bg-slate-50/60' : ''}>
                  <td className="px-0.5 py-0.5 text-[9px] font-bold text-slate-900 border-r border-b border-slate-100 text-left">{row.linea}</td>
                  <td className="px-0.5 py-0.5 text-[9px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.planificado)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.alcance)}</td>
                  <td style={getCumplimientoCellStyle(row.alcance, row.planificado)} className="planta-cumplimiento-cell px-0.5 py-0.5 text-[9px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{row.cumplimiento}</td>
                  <td className="px-0.5 py-0.5 text-[9px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.ot)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.adecuaciones)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.tiempoMuerto)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.ausentismo)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.servicios)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.fallasElectricas)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.operacionales)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.acumulado)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] font-black text-slate-900 border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(row.disponibilidad)}</td>
                </tr>
              ))}
              {mostrarTotales && (
                <tr className="bg-slate-100 font-black">
                  <td className="px-0.5 py-0.5 text-[9px] text-slate-900 border-r border-b border-slate-200 text-left"><LocalizedText text={"TOTAL"} /></td>
                  <td className="px-0.5 py-0.5 text-[9px] text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">
                    {formatReporteNumero(total.planificado)}
                    {mostrarBotonesCopiarColumnas && (
                      <button type="button" title="Copiar Planificado" aria-label="Copiar Planificado" className="mx-auto mt-1 inline-flex items-center gap-1 rounded px-1 py-0.5 text-[8px] font-bold text-blue-700 hover:bg-blue-50" onClick={() => void copiarColumna('Planificado', [...datos.map((row: any) => formatReporteNumero(row.planificado)), formatReporteNumero(total.planificado)])}>
                        <Copy className="h-3 w-3" />Copiar
                      </button>
                    )}
                  </td>
                  <td className="px-0.5 py-0.5 text-[9px] text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">
                    {formatReporteNumero(total.alcance)}
                    {mostrarBotonesCopiarColumnas && (
                      <button type="button" title="Copiar Alcance" aria-label="Copiar Alcance" className="mx-auto mt-1 inline-flex items-center gap-1 rounded px-1 py-0.5 text-[8px] font-bold text-blue-700 hover:bg-blue-50" onClick={() => void copiarColumna('Alcance', [...datos.map((row: any) => formatReporteNumero(row.alcance)), formatReporteNumero(total.alcance)])}>
                        <Copy className="h-3 w-3" />Copiar
                      </button>
                    )}
                  </td>
                  <td style={getCumplimientoCellStyle(total.alcance, total.planificado)} className="planta-cumplimiento-cell px-0.5 py-0.5 text-[9px] text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{cumplimientoTotal}</td>
                  <td className="px-0.5 py-0.5 text-[9px] text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(total.ot)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(total.adecuaciones)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(total.tiempoMuerto)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(total.ausentismo)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(total.servicios)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(total.fallasElectricas)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(total.operacionales)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(total.acumulado)}</td>
                  <td className="px-0.5 py-0.5 text-[9px] text-slate-900 border-b border-slate-200 text-center tabular-nums">{disponibilidadTotal}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
});

function getCumplimientoCellStyle(alcance: unknown, planificado: unknown): React.CSSProperties {
  const completed = Number(alcance) || 0;
  const planned = Number(planificado) || 0;
  const ratio = planned > 0 ? Math.max(0, Math.min(completed / planned, 1)) : 0;
  const stops = [
    { at: 0, color: [255, 0, 0] },
    { at: 0.6, color: [255, 255, 0] },
    { at: 1, color: [0, 176, 80] },
  ];
  const start = ratio <= 0.6 ? stops[0] : stops[1];
  const end = ratio <= 0.6 ? stops[1] : stops[2];
  const progress = (ratio - start.at) / (end.at - start.at);
  const color = start.color.map((channel, index) =>
    Math.round(channel + (end.color[index] - channel) * progress)
  );
  return { backgroundColor: `rgb(${color.join(', ')})` };
}

function formatReporteNumero(value: unknown): string {
  if (typeof value !== 'number' && typeof value !== 'string') return value == null ? '0' : String(value);
  const raw = String(value).trim();
  if (!raw) return '0';
  if (raw.includes('%')) return raw;

  const normalized = raw.includes(',')
    ? raw.replace(/\./g, '').replace(',', '.')
    : raw.replace(/(\d)\.(?=\d{3}(?:\.|$))/g, '$1');
  const number = Number(normalized);
  if (!Number.isFinite(number)) return raw;

  const decimalPlaces = Math.min(normalized.split('.')[1]?.length ?? 0, 6);
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: decimalPlaces,
    maximumFractionDigits: decimalPlaces,
  }).format(number);
}

async function copiarTextoPlano(texto: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(texto);
      return true;
    } catch (error) {
      console.error('Error copiando texto del resumen mensual de Planta', error);
    }
  }

  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = texto;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand('copy');
  } catch (error) {
    console.error('Error copiando texto del resumen mensual de Planta', error);
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

function PlanificadasPorDiaTable({ datosPorDia, fecha, turno }: { datosPorDia: any; fecha: Date; turno: 'diurno' | 'nocturno' | 'diario' }) {
  const diaKey = fecha ? format(fecha, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd');
  const diaData = (datosPorDia as Record<string, any>)?.[diaKey];

  const valoresTD: Record<string, Record<number, number>> = {};
  const valoresTN: Record<string, Record<number, number>> = {};
  PRODUCT_LIST.forEach(sabor => {
    valoresTD[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
    valoresTN[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
  });
  if (diaData) {
    Object.entries(diaData as Record<string, any>).forEach(([sabor, porLinea]) => {
      (Object.entries(porLinea) as [string, any][]).forEach(([lineaStr, valoresDia]) => {
        const linea = Number(lineaStr);
        valoresTD[sabor][linea] = Math.round(Number((valoresDia as any)?.diurno || 0));
        valoresTN[sabor][linea] = Math.round(Number((valoresDia as any)?.nocturno || 0));
      });
    });
  }

  const totalesPorLinea: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
  const totalGeneral = PRODUCT_LIST.reduce((acc, sabor) => {
    return acc + [1, 2, 3, 4, 5, 6, 7].reduce((rowAcc, linea) => {
      const total = (valoresTD[sabor]?.[linea] || 0) + (valoresTN[sabor]?.[linea] || 0);
      totalesPorLinea[linea] += total;
      return rowAcc + total;
    }, 0);
  }, 0);

  const esDiario = turno === 'diario';
  const esNocturno = turno === 'nocturno';

  return (
    <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
      <div className="p-4">
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto pointer-events-auto">
          <table className="w-full border-collapse text-center" style={{ minWidth: esDiario ? 1400 : 1200 }}>
            <thead>
              <tr className="bg-slate-100">
                <th className="sticky left-0 z-20 bg-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 w-36 text-left"><LocalizedText text={"Sabor"} /></th>
              {esDiario ? (
                <>
                  {[1,2,3,4,5,6,7].map(n => (
                    <th key={n} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[60px]"><LocalizedText text={"Total Línea"} /> {n}</th>
                  ))}
                  <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200 min-w-[60px]"><LocalizedText text={"Total"} /></th>
                </>
              ) : (
                  <>
                    {[1,2,3,4,5,6,7].map(n => (
                      <th key={n} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[60px]"><LocalizedText text={"Línea"} /> {n}</th>
                    ))}
                    <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200 min-w-[50px]"><LocalizedText text={"Total"} /></th>
                  </>
                )}
              </tr>
            </thead>
             <tbody>
              {PRODUCT_LIST.map((sabor) => {
                const rowTotalTD = [1,2,3,4,5,6,7].reduce((sum, linea) => sum + (valoresTD[sabor]?.[linea] || 0), 0);
                const rowTotalTN = [1,2,3,4,5,6,7].reduce((sum, linea) => sum + (valoresTN[sabor]?.[linea] || 0), 0);
                const rowTotal = esNocturno ? rowTotalTN : rowTotalTD + rowTotalTN;
                return (
                  <tr key={sabor} className="even:bg-slate-50/60">
                    <td className="sticky left-0 z-10 bg-white even:bg-slate-50/60 px-2 py-0.5 text-[10px] font-bold text-slate-700 text-left border-r border-b border-slate-100 whitespace-nowrap">{sabor}</td>
                    {esDiario ? (
                      <>
                        {[1,2,3,4,5,6,7].map(linea => (
                          <td key={`total-${linea}`} className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{(valoresTD[sabor]?.[linea] || 0) + (valoresTN[sabor]?.[linea] || 0) || ''}</td>
                        ))}
                        <td className="px-2 py-0.5 text-[10px] font-black text-slate-900 border-b border-slate-100 text-center tabular-nums">{rowTotal || ''}</td>
                      </>
                    ) : esNocturno ? (
                      <>
                        {[1,2,3,4,5,6,7].map(linea => (
                          <td key={linea} className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{valoresTN[sabor]?.[linea] || ''}</td>
                        ))}
                        <td className="px-2 py-0.5 text-[10px] font-black text-slate-900 border-b border-slate-100 text-center tabular-nums">{rowTotalTN || ''}</td>
                      </>
                    ) : (
                      <>
                        {[1,2,3,4,5,6,7].map(linea => (
                          <td key={linea} className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{valoresTD[sabor]?.[linea] || ''}</td>
                        ))}
                        <td className="px-2 py-0.5 text-[10px] font-black text-slate-900 border-b border-slate-100 text-center tabular-nums">{rowTotalTD || ''}</td>
                      </>
                    )}
                  </tr>
                );
              })}
              <tr className="bg-slate-100 font-black">
                <td className="sticky left-0 z-20 bg-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-r border-b border-slate-200"><LocalizedText text={"Totales"} /></td>
                {esDiario ? (
                  <>
                    {[1,2,3,4,5,6,7].map(linea => (
                      <td key={`total-${linea}`} className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{totalesPorLinea[linea] || ''}</td>
                    ))}
                    <td className="px-2 py-1.5 text-[10px] font-black text-slate-900 border-b border-slate-200 text-center tabular-nums">{totalGeneral || ''}</td>
                  </>
                ) : esNocturno ? (
                  <>
                    {[1,2,3,4,5,6,7].map(linea => (
                      <td key={linea} className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{totalesPorLinea[linea] || ''}</td>
                    ))}
                    <td className="px-2 py-1.5 text-[10px] font-black text-slate-900 border-b border-slate-200 text-center tabular-nums">{totalGeneral || ''}</td>
                  </>
                ) : (
                  <>
                    {[1,2,3,4,5,6,7].map(linea => (
                      <td key={linea} className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{totalesPorLinea[linea] || ''}</td>
                    ))}
                    <td className="px-2 py-1.5 text-[10px] font-black text-slate-900 border-b border-slate-200 text-center tabular-nums">{totalGeneral || ''}</td>
                  </>
                )}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const ReporteTurnoTabla = memo(function ReporteTurnoTabla({ informesOperacionales, tasks, realProduction, lineSpeeds, lineSpeedHistory, turno = 'DIURNO', fecha, planificadasPorDia, ordenes, velocidadesDt, hrsPagadasDia, hrsProgramadasDia, semanaFechas, allTasks, ordenesSap, periodLabel, mostrarBotonesCopiarColumnas = false }: any) {
   const { translate } = useLanguage();
   const { toast } = useToast();
   const data = useReportData(informesOperacionales, tasks, realProduction, lineSpeeds, turno, fecha, planificadasPorDia, ordenes, velocidadesDt, hrsPagadasDia, hrsProgramadasDia, semanaFechas, allTasks, ordenesSap, lineSpeedHistory);
   const formatCell = formatReporteNumero;
   const esDiurno = turno === 'DIURNO';
   const esNocturno = turno === 'NOCTURNO';
   const totalPlanificadoTD = data.reduce((acc: number, r: any) => acc + (Number(r.planificadoTD) || 0), 0);
   const totalPlanificadoTN = data.reduce((acc: number, r: any) => acc + (Number(r.planificadoTN) || 0), 0);
    const totalAlcanceTD = data.reduce((acc: number, r: any) => acc + (Number(r.alcanceTD) || 0), 0);
    const totalAlcanceTN = data.reduce((acc: number, r: any) => acc + (Number(r.alcanceTN) || 0), 0);
    const cumplimientoTD = totalPlanificadoTD > 0 ? ((totalAlcanceTD / totalPlanificadoTD) * 100).toFixed(2).replace('.', ',') + '%' : '0,00%';
    const cumplimientoTN = totalPlanificadoTN > 0 ? ((totalAlcanceTN / totalPlanificadoTN) * 100).toFixed(2).replace('.', ',') + '%' : '0,00%';
    const planificadoTurno = esDiurno ? totalPlanificadoTD : totalPlanificadoTN;
    const alcanceTurno = esDiurno ? totalAlcanceTD : totalAlcanceTN;
    const cumplimientoTurno = esDiurno ? cumplimientoTD : cumplimientoTN;
      const totalHorasProgramadasReales = data.reduce((acc, r) => {
        const toNum = (v: any) => Number.parseFloat(String(v || '0').replace(',', '.')) || 0;
        const hp = toNum(r.horasProgramadas);
        const pp = toNum(r.paradasProgramadas);
        return acc + Math.max(0, hp - pp);
      }, 0);
      const totalParadasAveria = data.reduce((acc, r) => {
        const horasAveria = Number.parseFloat(String(r.averia || '0').replace(',', '.')) || 0;
        return acc + horasAveria;
      }, 0);
      const disponibilidadTotal = totalHorasProgramadasReales > 0
        ? (((totalHorasProgramadasReales - totalParadasAveria) / totalHorasProgramadasReales) * 100).toFixed(2).replace('.', ',') + '%'
        : '0,00%';
   const copiarColumna = async (nombreColumna: string, valores: string[]) => {
     const copied = await copiarTextoPlano(valores.join('\n'));
     toast({
       title: copied ? 'Copiado al portapapeles' : 'No se pudo copiar',
       description: copied ? `${nombreColumna} se copió como texto.` : `No se pudo copiar ${nombreColumna}. Verifica los permisos del navegador e inténtalo de nuevo.`,
       variant: copied ? 'default' : 'destructive',
     });
   };
   const tiempoMuertoDesbordado = data.some((r: any) => Number.parseFloat(String(r.tiempoMuertoInexplicableRaw ?? '0').replace(',', '.')) < 0);
   return (
     <div className="flex flex-col gap-3">
       <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
         <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-100">
           <div className="w-2 h-2 rounded-full bg-sky-500" />
           <h4 className="font-black text-[10px] uppercase tracking-widest text-slate-700">
             {periodLabel ? `${periodLabel} · ` : ''}<LocalizedText text={"Reporte"} /> {turno === 'DIARIO' ? 'Diario' : turno === 'DIURNO' ? 'por Turno - Diurno' : 'por Turno - Nocturno'}
           </h4>
         </div>
         <div className="p-4">
           <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto pointer-events-auto">
              <table
                className={cn(
                  "w-full border-collapse text-center",
                  esDiurno || esNocturno
                    ? "min-w-[1870px]"
                    : "table-fixed min-w-full [&_th]:!min-w-0 [&_th]:whitespace-normal [&_th]:break-words [&_th]:leading-tight [&_td]:break-words"
                )}
                style={esDiurno || esNocturno ? { minWidth: 1870 } : { minWidth: 0, tableLayout: 'fixed' }}
              >
               <thead>
                 <tr className="bg-slate-100">
                   <th rowSpan={2} className="sticky left-0 z-20 bg-slate-100 px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 w-[76px] text-left"><LocalizedText text={"Ubicación"} /></th>
                   {!esDiurno && !esNocturno && <th colSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Planificado"} /></th>}
                   {!esDiurno && !esNocturno && <th colSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Alcance"} /></th>}
                   {!esDiurno && !esNocturno && <th colSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"% Cumplimiento"} /></th>}
                   {esDiurno && <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Planificado TD"} /></th>}
                   {esDiurno && <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Alcance TD"} /></th>}
                   {esDiurno && <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"% Cumplimiento TD"} /></th>}
                   {esNocturno && <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Planificado TN"} /></th>}
                   {esNocturno && <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Alcance TN"} /></th>}
                   {esNocturno && <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"% Cumplimiento TN"} /></th>}
                    <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Velocidad (BPM)"} /></th>
                   <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Cajas/H"} /></th>

                    <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Horas Programadas"} /></th>
                    <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Paradas Programadas (hrs)"} /></th>
                    <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Horas Programadas Reales"} /></th>

                    <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Paradas por Servicios (hrs)"} /></th>
                   <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Paradas por Ausentismo (hrs)"} /></th>
                   <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Paradas por fallas electricas (hrs)"} /></th>
                   <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Paradas por Adecuaciones (hrs)"} /></th>
                   <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Paradas por Avería (OT) (hrs)"} /></th>
                   <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Paradas Operacionales (hrs)"} /></th>
                    <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Disponibilidad Real (hrs)"} /></th>
                   <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Producción Teórica (Cajas)"} /></th>
                   <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[70px]"><LocalizedText text={"Horas Efectivas de Producción"} /></th>
                   <th rowSpan={2} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200 min-w-[70px]"><LocalizedText text={"Tiempo Muerto (Inexplicable) (hrs)"} /></th>
                 </tr>
                 {!esDiurno && !esNocturno && (
                 <tr className="bg-slate-100">
                   <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[50px]"><LocalizedText text={"TD"} /></th>
                   <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[50px]"><LocalizedText text={"TN"} /></th>
                   <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[50px]"><LocalizedText text={"TD"} /></th>
                   <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[50px]"><LocalizedText text={"TN"} /></th>
                   <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[50px]"><LocalizedText text={"TD"} /></th>
                   <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200 min-w-[50px]"><LocalizedText text={"TN"} /></th>
                 </tr>
                 )}
               </thead>
               <tbody>
                 {data.map((row: any) => (
                   <tr key={row.linea} className="even:bg-slate-50/60">
                     <td className="sticky left-0 z-10 bg-white even:bg-slate-50/60 px-1 py-0.5 text-[10px] font-bold text-slate-700 text-left border-r border-b border-slate-100 whitespace-nowrap">{row.linea}</td>
                     {!esDiurno && !esNocturno && <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.planificadoTD)}</td>}
                     {!esDiurno && !esNocturno && <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.planificadoTN)}</td>}
                     {esDiurno && <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.planificadoTD)}</td>}
                     {esNocturno && <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.planificadoTN)}</td>}
                     {!esDiurno && !esNocturno && <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.alcanceTD)}</td>}
                     {!esDiurno && !esNocturno && <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.alcanceTN)}</td>}
                     {esDiurno && <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.alcanceTD)}</td>}
                     {esNocturno && <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.alcanceTN)}</td>}
                     {!esDiurno && !esNocturno && <td style={getCumplimientoCellStyle(row.alcanceTD, row.planificadoTD)} className="planta-cumplimiento-cell px-1 py-0.5 text-[10px] text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.cumplimientoTD)}</td>}
                     {!esDiurno && !esNocturno && <td style={getCumplimientoCellStyle(row.alcanceTN, row.planificadoTN)} className="planta-cumplimiento-cell px-1 py-0.5 text-[10px] text-slate-900 border-b border-slate-100 text-center tabular-nums">{formatCell(row.cumplimientoTN)}</td>}
                     {esDiurno && <td style={getCumplimientoCellStyle(row.alcanceTD, row.planificadoTD)} className="planta-cumplimiento-cell px-1 py-0.5 text-[10px] text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.cumplimientoTD)}</td>}
                     {esNocturno && <td style={getCumplimientoCellStyle(row.alcanceTN, row.planificadoTN)} className="planta-cumplimiento-cell px-1 py-0.5 text-[10px] text-slate-900 border-b border-slate-100 text-center tabular-nums">{formatCell(row.cumplimientoTN)}</td>}
                      <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(Math.round(Number(row.velocidad) || 0))}</td>
                     <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(Math.round(Number(row.cajasH) || 0))}</td>

                      <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.horasProgramadas)}</td>
                      <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.paradasProgramadas)}</td>
                      <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.horasProgramadasReales)}</td>

                      <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.servicios)}</td>
                     <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.ausentismo)}</td>
                     <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.externas)}</td>
                     <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.adecuaciones)}</td>
                     <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.averia)}</td>
                     <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.operacionales)}</td>
                      <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.disponibilidad)}</td>
                     <td className="px-1 py-0.5 text-[10px] text-slate-700 border-r border-b border-slate-100 text-center tabular-nums">{formatCell(row.produccionTeorica)}</td>
                     <td className="px-1 py-0.5 text-[10px] text-slate-700 border-b border-slate-100 text-center tabular-nums">{formatCell(row.horasEfectivas)}</td>
                      <td className="px-1 py-0.5 text-[10px] border-b border-slate-100 text-center tabular-nums">
                        {row.tiempoMuertoNegativo ? (
                          <span className="flex items-center justify-center gap-1 text-red-600 font-bold">
                            <Tooltip>
                              <TooltipTrigger>
                                <AlertTriangle className="h-3 w-3" />
                              </TooltipTrigger>
                              <TooltipContent>
                                <p><LocalizedText text={"Error desbordamiento de tiempo"} /></p>
                                <p className="text-[10px]"><LocalizedText text={"Disponibilidad Real (hrs) no puede ser menor a 0"} /></p>
                              </TooltipContent>
                            </Tooltip>
                            {formatCell(row.tiempoMuertoInexplicable)}
                          </span>
                        ) : Number.parseFloat(String(row.tiempoMuertoInexplicable || '0').replace(',', '.')) >= 2 ? (
                          <span className="flex items-center justify-center gap-1 text-slate-700">
                            <AlertTriangle className="h-3 w-3 text-red-600" />
                            {formatCell(row.tiempoMuertoInexplicable)}
                          </span>
                        ) : (
                          <span className="text-slate-700">{formatCell(row.tiempoMuertoInexplicable)}</span>
                        )}
                      </td>
                   </tr>
                 ))}
                  {data.length > 0 && (() => {
                    const totalHorasProgramadas = sumarHorasDecimal(...data.map((r: any) => r.horasProgramadas || '0'));
                   const totalParadasProgramadas = sumarHorasDecimal(...data.map((r: any) => r.paradasProgramadas || '0'));
                   const totalHorasProgramadasReales = sumarHorasDecimal(...data.map((r: any) => r.horasProgramadasReales || '0'));
                    const totalServicios = sumarHorasDecimal(...data.map((r: any) => r.servicios || '0'));
                   const totalAusentismo = sumarHorasDecimal(...data.map((r: any) => r.ausentismo || '0'));
                   const totalExternas = sumarHorasDecimal(...data.map((r: any) => r.externas || '0'));
                   const totalAdecuaciones = sumarHorasDecimal(...data.map((r: any) => r.adecuaciones || '0'));
                   const totalAveria = sumarHorasDecimal(...data.map((r: any) => r.averia || '0'));
                   const totalOperacionales = sumarHorasDecimal(...data.map((r: any) => r.operacionales || '0'));
                   const totalDisponibilidadReal = sumarHorasDecimal(...data.map((r: any) => r.disponibilidad || '0'));
                   const totalProduccionTeorica = data.reduce((acc: number, r: any) => acc + Number(r.produccionTeorica || 0), 0);
                   const totalHorasEfectivas = sumarHorasDecimal(...data.map((r: any) => r.horasEfectivas || '0'));
                    const totalTiempoMuerto = (() => {
                      const totalMin = data.reduce((acc: number, r: any) => {
                        const raw = Number.parseFloat(String(r.tiempoMuertoInexplicableRaw ?? '0').replace(',', '.')) || 0;
                        return acc + raw;
                      }, 0);
                      return (totalMin).toFixed(2).replace('.', ',');
                    })();
                   return (
                     <tr className="bg-slate-100 font-black">
                       <td className="sticky left-0 z-20 bg-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-r border-b border-slate-200 w-36 text-left"><LocalizedText text={"TOTAL"} /></td>
                       {!esDiurno && !esNocturno && <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalPlanificadoTD)}</td>}
                       {!esDiurno && !esNocturno && <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalPlanificadoTN)}</td>}
                       {esDiurno && <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalPlanificadoTD)}</td>}
                       {esNocturno && <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalPlanificadoTN)}</td>}
                       {!esDiurno && !esNocturno && <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalAlcanceTD)}</td>}
                       {!esDiurno && !esNocturno && <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalAlcanceTN)}</td>}
                       {esDiurno && <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalAlcanceTD)}</td>}
                       {esNocturno && <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalAlcanceTN)}</td>}
                       {!esDiurno && !esNocturno && <td style={getCumplimientoCellStyle(totalAlcanceTD, totalPlanificadoTD)} className="planta-cumplimiento-cell px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{cumplimientoTD}</td>}
                       {!esDiurno && !esNocturno && <td style={getCumplimientoCellStyle(totalAlcanceTN, totalPlanificadoTN)} className="planta-cumplimiento-cell px-1 py-1.5 text-[10px] font-black text-slate-900 border-b border-slate-200 text-center tabular-nums">{cumplimientoTN}</td>}
                       {esDiurno && <td style={getCumplimientoCellStyle(totalAlcanceTD, totalPlanificadoTD)} className="planta-cumplimiento-cell px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{cumplimientoTD}</td>}
                        {esNocturno && <td style={getCumplimientoCellStyle(totalAlcanceTN, totalPlanificadoTN)} className="planta-cumplimiento-cell px-1 py-1.5 text-[10px] font-black text-slate-900 border-b border-slate-200 text-center tabular-nums">{cumplimientoTN}</td>}
                        <td className="px-1 py-1.5 text-[9px] font-black text-slate-500 border-r border-b border-slate-200 text-center"></td>
                        <td className="px-1 py-1.5 text-[9px] font-black text-slate-500 border-r border-b border-slate-200 text-center"></td>

                        <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">
                          {formatReporteNumero(totalHorasProgramadas)}
                          {mostrarBotonesCopiarColumnas && (
                            <button type="button" title="Copiar Horas Programadas" aria-label="Copiar Horas Programadas" className="mx-auto mt-1 inline-flex items-center gap-1 rounded px-1 py-0.5 text-[8px] font-bold text-blue-700 hover:bg-blue-50" onClick={() => void copiarColumna('Horas Programadas', [...data.map((row: any) => formatReporteNumero(row.horasProgramadas)), formatReporteNumero(totalHorasProgramadas)])}>
                              <Copy className="h-3 w-3" />Copiar
                            </button>
                          )}
                        </td>
                         <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalParadasProgramadas)}</td>
                         <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">
                           {formatReporteNumero(totalHorasProgramadasReales)}
                           {mostrarBotonesCopiarColumnas && (
                             <button type="button" title="Copiar Horas Programadas Reales" aria-label="Copiar Horas Programadas Reales" className="mx-auto mt-1 inline-flex items-center gap-1 rounded px-1 py-0.5 text-[8px] font-bold text-blue-700 hover:bg-blue-50" onClick={() => void copiarColumna('Horas Programadas Reales', [...data.map((row: any) => formatReporteNumero(row.horasProgramadasReales)), formatReporteNumero(totalHorasProgramadasReales)])}>
                               <Copy className="h-3 w-3" />Copiar
                             </button>
                           )}
                         </td>
                         <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalServicios)}</td>
                       <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalAusentismo)}</td>
                       <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalExternas)}</td>
                       <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalAdecuaciones)}</td>
                       <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalAveria)}</td>
                       <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalOperacionales)}</td>
                        <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalDisponibilidadReal)}</td>
                       <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalProduccionTeorica)}</td>
                       <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalHorasEfectivas)}</td>
                       <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-b border-slate-200 text-center tabular-nums">{formatReporteNumero(totalTiempoMuerto)}</td>
                      </tr>
                    );
                  })()}
                                                    </tbody>
                                                  </table>
                                                </div>
                                              </div>
        </div>
        {(turno === 'DIURNO' || turno === 'NOCTURNO') && (
         <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible mt-3">
           <div className="p-4">
             <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto pointer-events-auto">
               <table className="w-full border-collapse text-center" style={{ minWidth: 700 }}>
                 <thead>
                   <tr className="bg-slate-100">
                      <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Planificado"} /> {esDiurno ? 'TD' : 'TN'}</th>
                      <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Alcance"} /> {esDiurno ? 'TD' : 'TN'}</th>
                      <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"% Cumplimiento"} /> {esDiurno ? 'TD' : 'TN'}</th>
                      <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200"><LocalizedText text={"Disponibilidad total"} /></th>
                    </tr>
                 </thead>
                 <tbody>
                   <tr className="even:bg-slate-50/60">
                     <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(planificadoTurno)}</td>
                     <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{formatReporteNumero(alcanceTurno)}</td>
                     <td style={getCumplimientoCellStyle(alcanceTurno, planificadoTurno)} className="planta-cumplimiento-cell px-1 py-0.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-100 text-center tabular-nums">{cumplimientoTurno}</td>
                     <td className="px-1 py-0.5 text-[10px] font-black text-slate-900 border-b border-slate-100 text-center tabular-nums">{disponibilidadTotal}</td>
                     </tr>
                                                    </tbody>
                                                  </table>
                                                </div>
                                              </div>
          </div>
        )}
       </div>
     );
  });

  const OrdenTrabajoRow = memo(({ row, editingRows, setEditingRows, setFilasNoEditables, errorValidacion, setErrorValidacion, isCicloDateBlocked, ordenesTrabajo, setOrdenesTrabajo, removeOrdenTrabajo, user, canEditPendingOrders, onChangeHora, tiempoTranscurrido, normalizarHora, formatearFecha }: any) => {
    const { translate } = useLanguage();
    const rowEdit = editingRows[row.id] || row;
    const esAdmin = user?.id === 'alex.mds' || user?.id === 'maria.mds';
    const esUsuarioPlanta = canEditPendingOrders;
    const estaBloqueado = (row as any).bloqueado === true;
    const estaEnEdicion = editingRows[row.id] != null;
    const enEdicion = estaEnEdicion || (!esAdmin && esUsuarioPlanta && !estaBloqueado);
    const puedeEditar = esAdmin && !estaEnEdicion;
    const camposEditables = new Set(['fechaEmision','solicitante','aviso','inicioMtto','finMtto','inicioParada','finParada','tMtto','tipoParada','mtto','falla','mttoEsp','descripcionFalla','descripcionAccion','observaciones','fechaParada']);
    const editable = (campo: string) => enEdicion && camposEditables.has(campo);
    const tMttoCalc = tiempoTranscurrido(rowEdit.fechaEmision, rowEdit.inicioMtto, rowEdit.fechaParada, rowEdit.finMtto);
    const tParadaCalc = tiempoTranscurrido(rowEdit.fechaEmision, rowEdit.inicioParada, rowEdit.fechaParada, rowEdit.finParada);

    const handleSave = (e: any) => {
      e.stopPropagation();
      const originalId = row.id;
      console.log('[OT] guardar click', originalId, rowEdit.orden);
      if (
        isCicloDateBlocked(rowEdit.fechaEmision, row.fechaEmision) ||
        isCicloDateBlocked(rowEdit.fechaParada, row.fechaParada)
      ) {
        setErrorValidacion('Una de las fechas seleccionadas está desactivada en Ciclos. Actívala antes de guardar la orden.');
        return;
      }
      if (rowEdit.orden && String(rowEdit.orden).trim() !== '') {
        const duplicado = ordenesTrabajo.find((o: any) => String(o.orden).trim() === String(rowEdit.orden).trim() && String(o.id) !== String(originalId));
        if (duplicado) {
          setErrorValidacion(`Ya existe una orden registrada: ${rowEdit.orden}.`);
          return;
        }
      }
      setOrdenesTrabajo((prev: any[]) => {
        const idx = prev.findIndex((r: any) => String(r.id) === String(originalId));
        if (idx < 0) return prev;
        const updated: any = {
          ...prev[idx],
           fechaEmision: rowEdit.fechaEmision || prev[idx].fechaEmision || '',
           solicitante: rowEdit.solicitante || prev[idx].solicitante || '',
           aviso: rowEdit.aviso || prev[idx].aviso || '',
           maquina: rowEdit.maquina || prev[idx].maquina || '',
           fechaParada: rowEdit.fechaParada || prev[idx].fechaParada || '',
           inicioMtto: rowEdit.inicioMtto || prev[idx].inicioMtto || '',
           finMtto: rowEdit.finMtto || prev[idx].finMtto || '',
           inicioParada: rowEdit.inicioParada || prev[idx].inicioParada || '',
           tMtto: rowEdit.tMtto || prev[idx].tMtto || '',
           finParada: rowEdit.finParada || prev[idx].finParada || '',
          tipoParada: rowEdit.tipoParada || prev[idx].tipoParada || '',
          mtto: rowEdit.mtto || prev[idx].mtto || '',
          falla: rowEdit.falla || prev[idx].falla || '',
          mttoEsp: rowEdit.mttoEsp || prev[idx].mttoEsp || '',
          descripcionFalla: rowEdit.descripcionFalla || prev[idx].descripcionFalla || '',
          descripcionAccion: rowEdit.descripcionAccion || prev[idx].descripcionAccion || '',
          observaciones: rowEdit.observaciones || prev[idx].observaciones || '',
          bloqueado: true,
        };
        const next = [...prev];
        next[idx] = updated;
        return next;
      });
      setEditingRows((prev: any) => { const next = { ...prev }; delete next[row.id]; return next; });
      setFilasNoEditables((prev: any) => ({ ...prev, [row.id]: true }));
    };

    return (
      <TableRow className={cn("border-b-2 border-slate-300 transition-all duration-200", estaBloqueado ? "bg-emerald-50/30" : (esUsuarioPlanta ? "bg-amber-50/20 hover:bg-amber-50/30" : "hover:bg-slate-50/60"))}>
        <TableCell className="px-2 py-2 text-[11px] font-medium text-slate-700 whitespace-nowrap sticky left-0 z-20 bg-white even:bg-slate-50/60">{formatearFecha(rowEdit.fechaOrden)}</TableCell>
        <TableCell className="px-2 py-2 text-[11px] font-mono font-bold text-slate-900 whitespace-nowrap sticky left-[72px] z-20 bg-white even:bg-slate-50/60">
          {rowEdit.orden}
          {estaBloqueado && (
            <span className="ml-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-black uppercase text-[8px] tracking-widest">
              <CheckCircle2 className="h-2.5 w-2.5" /><LocalizedText text={"COMPLETADO"} />
            </span>
          )}
          {!estaBloqueado && esUsuarioPlanta && (
            <span className="ml-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 font-black uppercase text-[8px] tracking-widest">
              <LocalizedText text={"Pendiente"} />
            </span>
          )}
        </TableCell>
        {editable('fechaEmision') ? <TableCell className="px-2 py-2"><Input type="date" value={rowEdit.fechaEmision || ''} onChange={(e) => {
          if (isCicloDateBlocked(e.target.value, row.fechaEmision)) {
            setErrorValidacion('Ese día está desactivado en Ciclos. Actívalo antes de asignar esa fecha.');
            return;
          }
          setEditingRows({ ...editingRows, [row.id]: { ...rowEdit, fechaEmision: e.target.value } });
          setErrorValidacion('');
        }} className="h-8 text-[10px]" /></TableCell> : <TableCell className="px-2 py-2 text-[11px] font-medium text-slate-700 whitespace-nowrap">{rowEdit.fechaEmision}</TableCell>}
        <TableCell className="px-2 py-2 text-[11px] font-medium text-slate-500 text-center"><LocalizedText text={"Sem"} /> {rowEdit.semana}</TableCell>
        <TableCell className="px-2 py-2 text-[11px] font-bold uppercase text-slate-600 text-center">{rowEdit.turno}</TableCell>
        {editable('solicitante') ? (
          <TableCell className="w-[90px] min-w-[90px] max-w-[90px] px-2 py-2">
            <Input value={rowEdit.solicitante || ''} onChange={(e) => setEditingRows({ ...editingRows, [row.id]: { ...rowEdit, solicitante: e.target.value } })} className="h-8 w-full px-1 text-[10px]" />
          </TableCell>
        ) : (
          <TableCell className="w-[90px] min-w-[90px] max-w-[90px] whitespace-normal break-words px-2 py-2 text-[11px] font-semibold text-slate-800">{rowEdit.solicitante}</TableCell>
        )}
        <TableCell className="px-2 py-2 text-[11px] font-bold text-slate-900 whitespace-nowrap sticky left-[150px] z-20 bg-white even:bg-slate-50/60">{rowEdit.linea}</TableCell>
        {editable('aviso') ? <TableCell className="px-2 py-2"><Input value={rowEdit.aviso || ''} onChange={(e) => setEditingRows({ ...editingRows, [row.id]: { ...rowEdit, aviso: e.target.value } })} className="h-8 text-[10px]" /></TableCell> : <TableCell className="px-2 py-2 text-[11px] text-slate-700 whitespace-nowrap">{rowEdit.aviso}</TableCell>}
        <TableCell className="px-2 py-2 text-[11px] text-slate-700 whitespace-nowrap">{rowEdit.maquina}</TableCell>
        {editable('inicioParada') ? <TableCell className="px-2 py-2"><Input type="text" inputMode="numeric" placeholder={translate("HH:MM")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={5} value={rowEdit.inicioParada || ''} onChange={onChangeHora((v: string) => setEditingRows({ ...editingRows, [row.id]: { ...rowEdit, inicioParada: v } }))} className="h-8 text-[10px] w-24" /></TableCell> : <TableCell className="px-2 py-2 text-[11px] text-slate-600 text-center tabular-nums">{normalizarHora(rowEdit.inicioParada)}</TableCell>}
        {editable('inicioMtto') ? <TableCell className="px-2 py-2"><Input type="text" inputMode="numeric" placeholder={translate("HH:MM")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={5} value={rowEdit.inicioMtto || ''} onChange={onChangeHora((v: string) => setEditingRows({ ...editingRows, [row.id]: { ...rowEdit, inicioMtto: v } }))} className="h-8 text-[10px] w-24" /></TableCell> : <TableCell className="px-2 py-2 text-[11px] text-slate-600 text-center tabular-nums">{normalizarHora(rowEdit.inicioMtto)}</TableCell>}
        {editable('finMtto') ? <TableCell className="px-2 py-2"><Input type="text" inputMode="numeric" placeholder={translate("HH:MM")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={5} value={rowEdit.finMtto || ''} onChange={onChangeHora((v: string) => setEditingRows({ ...editingRows, [row.id]: { ...rowEdit, finMtto: v } }))} className="h-8 text-[10px] w-24" /></TableCell> : <TableCell className="px-2 py-2 text-[11px] text-slate-600 text-center tabular-nums">{normalizarHora(rowEdit.finMtto)}</TableCell>}
        {editable('finParada') ? <TableCell className="px-2 py-2"><Input type="text" inputMode="numeric" placeholder={translate("HH:MM")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={5} value={rowEdit.finParada || ''} onChange={onChangeHora((v: string) => setEditingRows({ ...editingRows, [row.id]: { ...rowEdit, finParada: v } }))} className="h-8 text-[10px] w-24" /></TableCell> : <TableCell className="px-2 py-2 text-[11px] text-slate-600 text-center tabular-nums">{normalizarHora(rowEdit.finParada)}</TableCell>}
        <TableCell className="px-2 py-2 text-[11px] font-bold text-slate-800 text-center tabular-nums">{tMttoCalc || rowEdit.tMtto}</TableCell>
         <TableCell className="px-2 py-2 text-[11px] font-bold text-slate-800 text-center tabular-nums">{tParadaCalc || rowEdit.tParada}</TableCell>
         <TableCell className="px-2 py-2">
          {editable('mtto') ? (
            <Select value={rowEdit.mtto || ''} onValueChange={(v: string) => setEditingRows({ ...editingRows, [row.id]: { ...rowEdit, mtto: v } })}>
              <SelectTrigger className="h-8 text-[10px] w-40 border-slate-200">
                <SelectValue placeholder={translate("MTTO")} />
              </SelectTrigger>
              <SelectContent>
                {MTTO_OPCIONES.map((o) => (<SelectItem key={o} value={o} className="text-[10px] capitalize">{o}</SelectItem>))}
              </SelectContent>
            </Select>
          ) : (
            <span className="text-[11px] text-slate-600 capitalize">{rowEdit.mtto}</span>
          )}
        </TableCell>
        <TableCell className="w-[180px] min-w-[180px] max-w-[180px] px-2 py-2">
          {editable('falla') ? (
            <Select value={rowEdit.falla || ''} onValueChange={(v: string) => setEditingRows({ ...editingRows, [row.id]: { ...rowEdit, falla: v } })}>
              <SelectTrigger className="h-8 w-full max-w-[180px] text-[10px] border-slate-200">
                <SelectValue placeholder={translate("FALLA")} />
              </SelectTrigger>
              <SelectContent>
                {FALLA_OPCIONES.map((o) => (<SelectItem key={o} value={o} className="text-[10px] capitalize">{o}</SelectItem>))}
              </SelectContent>
            </Select>
          ) : (
            <span className="block max-w-[180px] whitespace-pre-wrap break-words text-[11px] text-slate-600 capitalize [overflow-wrap:anywhere]">{rowEdit.falla}</span>
          )}
        </TableCell>
        {editable('mttoEsp') ? <TableCell className="px-2 py-2"><Input value={rowEdit.mttoEsp || ''} onChange={(e) => setEditingRows({ ...editingRows, [row.id]: { ...rowEdit, mttoEsp: e.target.value } })} className="h-8 text-[10px] w-28" placeholder={translate("MTTO / ESP")} /></TableCell> : <TableCell className="px-2 py-2 text-[11px] text-slate-600">{rowEdit.mttoEsp}</TableCell>}
        {editable('descripcionFalla') ? (
          <TableCell className="w-[180px] min-w-[180px] max-w-[180px] px-2 py-2">
            <textarea
              value={rowEdit.descripcionFalla || ''}
              onChange={(e) => setEditingRows({ ...editingRows, [row.id]: { ...rowEdit, descripcionFalla: e.target.value } })}
              rows={2}
              className="w-full max-w-[180px] resize-y whitespace-pre-wrap break-words rounded-md border border-input bg-background px-2 py-1 text-[10px] [overflow-wrap:anywhere]"
              placeholder={translate("Desc. falla")}
              aria-label={translate("Descripción de la falla por el solicitante")}
            />
          </TableCell>
        ) : (
          <TableCell className="w-[180px] min-w-[180px] max-w-[180px] whitespace-pre-wrap break-words px-2 py-2 text-[11px] text-slate-600 [overflow-wrap:anywhere]" title={rowEdit.descripcionFalla}>{rowEdit.descripcionFalla}</TableCell>
        )}
        {editable('descripcionAccion') ? (
          <TableCell className="w-[180px] min-w-[180px] max-w-[180px] px-2 py-2">
            <textarea
              value={rowEdit.descripcionAccion || ''}
              onChange={(e) => setEditingRows({ ...editingRows, [row.id]: { ...rowEdit, descripcionAccion: e.target.value } })}
              rows={2}
              className="w-full max-w-[180px] resize-y whitespace-pre-wrap break-words rounded-md border border-input bg-background px-2 py-1 text-[10px] [overflow-wrap:anywhere]"
              placeholder={translate("Desc. acción")}
              aria-label={translate("Descripción de la acción de mantenimiento")}
            />
          </TableCell>
        ) : (
          <TableCell className="w-[180px] min-w-[180px] max-w-[180px] whitespace-pre-wrap break-words px-2 py-2 text-[11px] text-slate-600 [overflow-wrap:anywhere]" title={rowEdit.descripcionAccion}>{rowEdit.descripcionAccion}</TableCell>
        )}
        {editable('observaciones') ? <TableCell className="px-2 py-2"><Input value={rowEdit.observaciones || ''} onChange={(e) => setEditingRows({ ...editingRows, [row.id]: { ...rowEdit, observaciones: e.target.value } })} className="h-8 text-[10px] w-52" placeholder={translate("Observaciones")} /></TableCell> : <TableCell className="px-2 py-2 text-[11px] text-slate-600 max-w-[200px] truncate" title={rowEdit.observaciones}>{rowEdit.observaciones}</TableCell>}
        {(user?.id === 'alex.mds' || user?.id === 'maria.mds') && (
          <TableCell className="px-2 py-2 text-[11px] text-slate-700 whitespace-nowrap">{rowEdit.usuario || ''}</TableCell>
        )}
        <TableCell className="px-2 py-2 flex items-center gap-1">
          {enEdicion ? (
            <Button size="icon" variant="ghost" className="h-7 w-7 text-emerald-600 hover:text-emerald-700" type="button" onClick={handleSave}>
              <Check className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <>
              {puedeEditar && (
                <Button size="icon" variant="ghost" className="h-7 w-7 text-blue-600 hover:text-blue-700" onClick={() => { setEditingRows((prev: any) => ({ ...prev, [row.id]: { ...row } })); setFilasNoEditables((prev: any) => { const next = { ...prev }; delete next[row.id]; return next; }); }}><Pencil className="h-3.5 w-3.5" /></Button>
              )}
              {esAdmin && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600 hover:text-red-700" onClick={() => {
                      if (window.confirm('¿Eliminar este registro?')) {
                        removeOrdenTrabajo(row.id);
                      }
                    }}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <span className="text-xs font-black uppercase text-slate-800"><LocalizedText text={"Eliminar"} /></span>
                  </TooltipContent>
                </Tooltip>
              )}
            </>
          )}
        </TableCell>
      </TableRow>
    );
  });

  OrdenTrabajoRow.displayName = 'OrdenTrabajoRow';
