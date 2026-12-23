"use client";


import { LocalizedText , useLanguage } from '@/components/LanguageProvider';import { Factory, Plus, CalendarIcon, FileDown, FileSpreadsheet, Image } from 'lucide-react';
import { useState, useMemo, useEffect, useRef } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableHead, TableHeader, TableRow, TableCell } from '@/components/ui/table';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { PRODUCT_LIST } from '@/lib/planner-utils';
import { getISOWeek, format, startOfWeek, endOfWeek, addDays } from 'date-fns';
import { es } from 'date-fns/locale';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { useOrdenesSap } from '@/hooks/use-ordenes-sap';
import { useRemoteCollection } from '@/hooks/use-remote-collection';
import { loadProductionWasteRowsRange } from '@/lib/json-db';
import { parseCantidadCajas } from '@/lib/production-tracking-utils';
import { PRODUCTION_WASTE_CODES, WASTE_PRODUCTS_BY_LINE } from '@/lib/production-waste-catalog';
import { useToast } from '@/hooks/use-toast';
import { useSeguimientoResumenOptimizado, type SeguimientoOrdenLineaConLinea } from '@/hooks/use-seguimiento-ordenes';
import { combinarFilasResumenMensual, FACTORES_RENDIMIENTO_AZUCAR } from '@/lib/seguimiento-utils';
import {
  SeguimientoLineaTable,
  SeguimientoLinea1Table,
  SeguimientoLinea2Table,
  SeguimientoLinea3Table,
  SeguimientoLinea4Table,
  SeguimientoLinea5Table,
  SeguimientoLinea6Table,
  SeguimientoLinea7Table,
  type SeguimientoOrdenFuente,
} from '@/components/seguimiento/seguimiento-linea1-table';
import { SeguimientoResumenSemanaTable } from '@/components/seguimiento/seguimiento-resumen-semana-table';

const STORAGE_KEY = 'ordenes-sap-v1';

const SABOR_COLORS: Record<string, string> = {
  "GLUP COLA": "bg-slate-200 text-slate-800",
  "GLUP FRESH": "bg-emerald-200 text-emerald-900",
  "GLUP UVA": "bg-violet-200 text-violet-900",
  "GLUP PIÑA": "bg-amber-200 text-amber-900",
  "GLUP NARANJA": "bg-orange-200 text-orange-900",
  "GLUP KOLITA": "bg-red-200 text-red-900",
  "GLUP MANZANA VERDE": "bg-lime-200 text-lime-900",
  "GLUP PONCHE": "bg-rose-200 text-rose-900",
  "GLUP CHICLE": "bg-pink-200 text-pink-900",
   "GLUP PIÑA PARCHITA": "bg-fuchsia-200 text-fuchsia-900",
  "GLUP MANZANA ROJA": "bg-amber-400 text-amber-900",
  "JUSTY NARANJA": "bg-orange-200 text-orange-900",
  "JUSTY DURAZNO": "bg-amber-200 text-amber-900",
  "JUSTY MANDARINA": "bg-yellow-200 text-yellow-900",
  "JUSTY SANDIA": "bg-red-200 text-red-900",
  "JUSTY LIMON": "bg-lime-200 text-lime-900",
  "JUSTY TAMARINDO": "bg-amber-200 text-amber-900",
  "JUSTY MANZANA": "bg-emerald-200 text-emerald-900",
  "JUSTY PERA": "bg-green-200 text-green-900",
  "VITA TEA DURAZNO": "bg-orange-200 text-orange-900",
  "VITA TEA LIMON": "bg-yellow-200 text-yellow-900",
};

const FALLBACK_COLOR = "bg-gray-200 text-gray-900";
type MermasPorCrearData = {
  stockByCode: Record<string, number>;
  inactiveDates: Record<string, boolean>;
};
const EMPTY_MERMAS_POR_CREAR_DATA: MermasPorCrearData = { stockByCode: {}, inactiveDates: {} };
const WASTE_CATALOG_ROWS = Object.entries(WASTE_PRODUCTS_BY_LINE).flatMap(([line, products]) =>
  Object.entries(products).map(([flavor, product]) => ({ line, flavor, ...product }))
);
const formatMermasPorCrearQuantity = (value: number) =>
  value.toLocaleString('es-ES', { maximumFractionDigits: 6 });

const SABOR_ALIAS: Record<string, string> = {
  'GLUP MANZANA VERDE': 'GLUP MANZANA',
};

function resolveSabor(sabor: string): string {
  return SABOR_ALIAS[sabor] || sabor;
}

const NumberInput = ({ value, onChange, onBlur, ...props }: any) => {
  const [tempValue, setTempValue] = useState(String(value ?? 0));

  useEffect(() => {
    setTempValue(String(value ?? 0));
  }, [value]);

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    if (tempValue === '0') {
      setTempValue('');
      e.target.select();
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    if (tempValue === '' || tempValue === '0') {
      const newValue = 0;
      setTempValue('0');
      onChange?.(newValue);
    }
    onBlur?.(e);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setTempValue(val);
    if (val === '' || val === '0') {
      onChange?.(0);
    } else {
      onChange?.(Number(val));
    }
  };

  return (
    <Input
      type="number"
      value={tempValue}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={handleChange}
      {...props}
    />
  );
};

interface OrdenSap {
  id: string;
  linea: number;
  sabor: string;
  ordenNumero: string;
  semana: number;
  dias: Array<{
    fechaInicio: string;
    ticket1: string;
    cajas1: number;
    ticket2: string;
    cajas2: number;
    ticket3: string;
    cajas3: number;
    ticket4: string;
    cajas4: number;
  }>;
}

const CORRELATIVO_KEY = 'correlativo-sap-v1';
const TURNOS_KEY = 'turnos-sap-v1';

const TURNOS_OPCIONES = [
  'producción del día',
  'restante del día',
  'primera del día',
  'segunda del día',
  'tercera del día',
  'cuarta del día',
  'quinta del día',
  'última del día',
  'única del día',
];

export function CorrelativoSelector({ activeLinea = 1, selectedFecha }: { activeLinea?: number; selectedFecha?: Date | undefined; }) {
  const { dateLocale, translate } = useLanguage();
  const { toast } = useToast();
  const fallbackCopy = (texto: string): boolean => {
    if (typeof document === 'undefined') return false;
    const textarea = document.createElement('textarea');
    textarea.value = texto;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch (e) {
      console.error('Error copiando texto en Órdenes SAP', e);
    }
    document.body.removeChild(textarea);
    return copied;
  };
  const copiarAlPortapapeles = async (texto: string) => {
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(texto);
        copied = true;
      } else {
        copied = fallbackCopy(texto);
      }
    } catch (error) {
      copied = fallbackCopy(texto);
      if (!copied) {
        console.error('Error copiando texto en Órdenes SAP', error);
      }
    }

    toast({
      title: copied ? 'Copiado al portapapeles' : 'No se pudo copiar',
      description: copied ? texto : 'Verifica los permisos del navegador e inténtalo de nuevo.',
      variant: copied ? 'default' : 'destructive',
    });
  };
  const [correlativoNumero, setCorrelativoNumero] = useState<number>(() => {
    try {
      const stored = localStorage.getItem(CORRELATIVO_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (typeof parsed.numero === 'number') {
          return parsed.numero;
        }
      }
    } catch (e) {
      console.error('Error cargando correlativo SAP desde localStorage', e);
    }
    return 1;
  });

  const [turnoSeleccionado, setTurnoSeleccionado] = useState<string>(() => {
    try {
      const stored = localStorage.getItem(TURNOS_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (typeof parsed.turno === 'string') {
          return parsed.turno;
        }
      }
    } catch (e) {
      console.error('Error cargando turno SAP desde localStorage', e);
    }
    return TURNOS_OPCIONES[0];
  });

  const [fechaActual, setFechaActual] = useState<Date>(new Date());

  useEffect(() => {
    const intervalo = setInterval(() => {
      setFechaActual(new Date());
    }, 60000);
    return () => clearInterval(intervalo);
  }, []);

  const formatearFecha = (fecha: Date | undefined): string => {
    if (!fecha) return '';
    const dia = fecha.getDate();
    const mes = fecha.getMonth() + 1;
    const anio = fecha.getFullYear();
    return `${dia}-${mes}-${anio}`;
  };

  const getFechaLinea = (useYesterday = false) => {
    const hoy = new Date();
    const offset = [1, 2, 3, 4].includes(activeLinea) ? 182 : activeLinea === 5 ? 280 : activeLinea === 6 ? 119 : activeLinea === 7 ? 154 : 182;
    const fecha = new Date(hoy);
    if (useYesterday) {
      fecha.setDate(fecha.getDate() + offset - 1);
    } else {
      fecha.setDate(fecha.getDate() + offset);
    }
    const mes = fecha.getMonth() + 1;
    const dia = fecha.getDate();
    const anio = fecha.getFullYear();
    return `${dia}-${mes}-${anio}`;
  };

  const getFechaParaTurno = (turno: string) => {
    const turnosAyer = ['producción del día', 'restante del día'];
    const useAyer = turnosAyer.includes(turno);
    const hoy = new Date();
    const fecha = new Date(hoy);
    if (useAyer) {
      fecha.setDate(fecha.getDate() - 1);
    }
    const mes = fecha.getMonth() + 1;
    const dia = fecha.getDate();
    const anio = fecha.getFullYear();
    return `${dia}-${mes}-${anio}`;
  };

  const getCorrelativo = () => {
    const hoy = new Date();
    const dia = String(hoy.getDate()).padStart(2, '0');
    const mes = String(hoy.getMonth() + 1).padStart(2, '0');
    const anio = hoy.getFullYear();
    const fecha = `${dia}/${mes}/${anio}`;
    localStorage.setItem(CORRELATIVO_KEY, JSON.stringify({ numero: correlativoNumero, fecha }));
    return `L-${fecha}_${correlativoNumero}`;
  };

  const getTurnoConLinea = () => {
    const fecha = selectedFecha ? formatearFecha(selectedFecha) : getFechaParaTurno(turnoSeleccionado);
    return `${turnoSeleccionado} ${fecha} L${activeLinea}`;
  };

  useEffect(() => {
    try {
      localStorage.setItem(TURNOS_KEY, JSON.stringify({ turno: turnoSeleccionado }));
    } catch (e) {
      console.error('Error guardando turno SAP en localStorage', e);
    }
  }, [turnoSeleccionado]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(CORRELATIVO_KEY);
      const parsed = stored ? JSON.parse(stored) : {};
      localStorage.setItem(CORRELATIVO_KEY, JSON.stringify({ ...parsed, numero: correlativoNumero }));
    } catch (e) {
      console.error('Error guardando correlativo SAP en localStorage', e);
    }
  }, [correlativoNumero]);

  return (
    <div className="flex flex-col gap-2 w-fit ml-auto">
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-700">
          {getFechaLinea()}
        </span>
        <button onClick={() => copiarAlPortapapeles(getFechaLinea())} className="h-7 w-7 flex items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-900 transition-none flex-shrink-0" title={translate("Copiar fecha")}>
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
        </button>
        <Select
          value={String(correlativoNumero)}
          onValueChange={(value) => setCorrelativoNumero(Number(value))}
        >
          <SelectTrigger className="h-8 w-16 rounded-md border-slate-200 bg-white font-black text-[10px] text-center uppercase">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Array.from({ length: 40 }, (_, i) => i + 1).map(num => (
              <SelectItem key={num} value={String(num)} className="font-black text-[10px] text-center uppercase">
                {num}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-700">
          {getCorrelativo()}
        </span>
        <button onClick={() => copiarAlPortapapeles(getCorrelativo())} className="h-7 w-7 flex items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-900 transition-none flex-shrink-0" title={translate("Copiar correlativo")}>
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
        </button>
      </div>
      <div className="flex items-center gap-2">
        <Select
          value={turnoSeleccionado}
          onValueChange={(value) => setTurnoSeleccionado(value)}
        >
          <SelectTrigger className="h-8 rounded-md border-slate-200 bg-white font-black text-[10px] text-left uppercase tracking-widest">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TURNOS_OPCIONES.map(opcion => (
              <SelectItem key={opcion} value={opcion} className="font-black text-[10px] uppercase tracking-widest">
                {opcion} {getFechaParaTurno(opcion)} <LocalizedText text={"L"} />{activeLinea}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <button onClick={() => copiarAlPortapapeles(`${turnoSeleccionado} ${getFechaParaTurno(turnoSeleccionado)} L${activeLinea}`)} className="h-7 w-7 flex items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-900 transition-none flex-shrink-0" title={translate("Copiar turno")}>
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
        </button>
      </div>
    </div>
  );
}

export default function OrdenesSapModule({ 
  activeLinea: externalActiveLinea, 
  onLineaChange,
  selectedFecha,
  onFechaChange,
  userId,
}: { 
  activeLinea?: number; 
  onLineaChange?: (linea: number) => void;
  selectedFecha?: Date | undefined;
  onFechaChange?: (fecha: Date | undefined) => void;
  userId?: string;
}) {
  const { dateLocale, translate } = useLanguage();
  const { toast } = useToast();
  const fallbackCopy = (texto: string): boolean => {
    if (typeof document === 'undefined') return false;
    const textarea = document.createElement('textarea');
    textarea.value = texto;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch (e) {
      console.error('Error copiando texto en Órdenes SAP', e);
    }
    document.body.removeChild(textarea);
    return copied;
  };
  const copiarAlPortapapeles = async (texto: string) => {
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(texto);
        copied = true;
      } else {
        copied = fallbackCopy(texto);
      }
    } catch (error) {
      copied = fallbackCopy(texto);
      if (!copied) {
        console.error('Error copiando texto en Órdenes SAP', error);
      }
    }

    toast({
      title: copied ? 'Copiado al portapapeles' : 'No se pudo copiar',
      description: copied ? texto : 'Verifica los permisos del navegador e inténtalo de nuevo.',
      variant: copied ? 'default' : 'destructive',
    });
  };
  const lineas = Array.from({ length: 7 }, (_, i) => i + 1);
  const canEditOrderNumber = userId === 'demon2';
  const allowedSections = userId === 'jaime.r' ? ['seguimiento-ordenes'] as const : userId === 'maria.mds' ? ['carga-prod', 'creador-ordenes', 'mermas-por-crear', 'seguimiento-ordenes'] as const : ['carga-prod', 'creador-ordenes', 'mermas-por-crear', 'seguimiento-ordenes', 'dia-a-dia', 'prodt-semanal', 'resumen-mensual'] as const;
  const isSectionAllowed = (section: string) => allowedSections.includes(section as any);
  const [activeSection, setActiveSection] = useState<'carga-prod' | 'creador-ordenes' | 'mermas-por-crear' | 'seguimiento-ordenes' | 'dia-a-dia' | 'prodt-semanal' | 'resumen-mensual'>(() => userId === 'jaime.r' ? 'seguimiento-ordenes' : 'carga-prod');
  const [activeSubsection, setActiveSubsection] = useState<'dia' | 'diurno' | 'nocturno' | null>(null);
  // Estado independiente para la sección "Creador de Órdenes" (no afecta a las demás secciones)
  const [creadorSubsection, setCreadorSubsection] = useState<'fijas' | 'ordenes'>('fijas');
  const [mermasPorCrearSubsection, setMermasPorCrearSubsection] = useState<'por-crear' | 'fechas'>('por-crear');
  const [mermasPorCrearMonth, setMermasPorCrearMonth] = useState(() => format(new Date(), 'yyyy-MM'));
  const [productionMermasRowsByDate, setProductionMermasRowsByDate] = useState<Record<string, unknown[]>>({});
  const [productionMermasLoading, setProductionMermasLoading] = useState(false);
  const [productionMermasError, setProductionMermasError] = useState<string | null>(null);
  const [mermasRefreshKey, setMermasRefreshKey] = useState(0);
  const [stockImporting, setStockImporting] = useState(false);
  const [stockImportMessage, setStockImportMessage] = useState<string | null>(null);
  const [stockImportError, setStockImportError] = useState<string | null>(null);
  const stockFileInputRef = useRef<HTMLInputElement>(null);
  const canEditMermasPorCrearStock = ['maria.mds', 'alex.mds', 'demon', 'demon2'].includes(userId ?? '');
  const canEditMermasPorCrearDates = canEditMermasPorCrearStock;
  const mermasPorCrearStore = useRemoteCollection<MermasPorCrearData>(
    'sap-mermas-por-crear',
    EMPTY_MERMAS_POR_CREAR_DATA,
    undefined,
    isSectionAllowed('mermas-por-crear'),
  );
  const mermasPorCrearData = mermasPorCrearStore.data;
  const mermasPorCrearMonthKey = mermasPorCrearMonth;
  const mermasPorCrearCalendar = useMemo(() => {
    const [year, month] = mermasPorCrearMonthKey.split('-').map(Number);
    if (!year || !month) return { days: [] as string[], leadingDays: 0 };
    const firstDay = new Date(year, month - 1, 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    return {
      days: Array.from({ length: daysInMonth }, (_, index) =>
        format(new Date(year, month - 1, index + 1), 'yyyy-MM-dd'),
      ),
      leadingDays: (firstDay.getDay() + 6) % 7,
    };
  }, [mermasPorCrearMonthKey]);

  useEffect(() => {
    if (activeSection !== 'mermas-por-crear') return;
    let cancelled = false;
    const [year, month] = mermasPorCrearMonthKey.split('-').map(Number);
    if (!year || !month) return;
    const startDate = `${mermasPorCrearMonthKey}-01`;
    const endDate = format(new Date(year, month, 0), 'yyyy-MM-dd');
    setProductionMermasLoading(true);
    setProductionMermasError(null);
    setProductionMermasRowsByDate({});
    void loadProductionWasteRowsRange('mermas', startDate, endDate)
      .then((rowsByDate) => {
        if (cancelled) return;
        if (!rowsByDate) throw new Error('No se pudieron cargar las mermas del período.');
        setProductionMermasRowsByDate(rowsByDate);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setProductionMermasError(error instanceof Error ? error.message : 'Error cargando las mermas.');
      })
      .finally(() => {
        if (!cancelled) setProductionMermasLoading(false);
      });
    return () => { cancelled = true; };
  }, [activeSection, mermasPorCrearMonthKey, mermasRefreshKey]);

  const mermaTotalsByCode = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const [date, rows] of Object.entries(productionMermasRowsByDate)) {
      if (mermasPorCrearData.inactiveDates?.[date] === true) continue;
      for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        const record = row as Record<string, unknown>;
        const code = typeof record.code === 'string' ? record.code.trim().toUpperCase() : '';
        if (!PRODUCTION_WASTE_CODES.has(code)) continue;
        const quantity = parseCantidadCajas(record.quantity);
        if (quantity === null) continue;
        totals[code] = (totals[code] ?? 0) + quantity;
      }
    }
    return totals;
  }, [productionMermasRowsByDate, mermasPorCrearData.inactiveDates]);
  // Estado independiente para la sección "Seguimiento de Órdenes" (no afecta a las demás secciones)
  const [seguimientoSubsection, setSeguimientoSubsection] = useState<number | 'resumen' | 'resumen-mensual'>(() => userId === 'jaime.r' ? 'resumen' : 1);
  const [seguimientoResumenMensualSubsection, setSeguimientoResumenMensualSubsection] = useState<'resumen-por-sabor' | 'resumen-por-lineas' | 'sabor-por-linea' | 'rendimiento-azucar'>('resumen-por-sabor');
  const [seguimientoResumenLinea, setSeguimientoResumenLinea] = useState(1);
  const [jarabeRealPorSabor, setJarabeRealPorSabor] = useState<Record<string, number>>({});

  useEffect(() => {
    if (seguimientoSubsection === 'resumen-mensual') {
      setSeguimientoResumenMensualSubsection('resumen-por-sabor');
    }
  }, [seguimientoSubsection]);

  useEffect(() => {
    setActiveSubsection(null);
  }, [activeSection]);

  useEffect(() => {
    if (selectedFecha) {
      setResumenMensualMes(selectedFecha.getMonth() + 1);
      setResumenMensualAnio(selectedFecha.getFullYear());
    }
  }, [selectedFecha]);

  const [internalActiveLinea, setInternalActiveLinea] = useState<number | null>(1);
  const [cargaProdDatePickerOpen, setCargaProdDatePickerOpen] = useState(false);
  const [seguimientoDatePickerOpen, setSeguimientoDatePickerOpen] = useState(false);
  const [prodtSemanalDatePickerOpen, setProdtSemanalDatePickerOpen] = useState(false);

  const activeLinea = externalActiveLinea ?? internalActiveLinea;
  const setActiveLinea = (linea: number | null) => {
    if (linea === null) {
      setInternalActiveLinea(null);
      onLineaChange?.(0);
    } else {
      const next = linea as number;
      setInternalActiveLinea(next);
      onLineaChange?.(next);
    }
  };
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [dialogLinea, setDialogLinea] = useState<number | null>(null);
  const [sabor, setSabor] = useState('');
  const [ordenNumero, setOrdenNumero] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaDiaADia, setFechaDiaADia] = useState<Date | undefined>(undefined);
  const [fechaDiaADiaInicializada, setFechaDiaADiaInicializada] = useState(false);
  const [selectedFechaProdtSemanal, setSelectedFechaProdtSemanal] = useState<Date | undefined>(undefined);
  const [fechaProdtSemanalInicializada, setFechaProdtSemanalInicializada] = useState(false);
  const [selectedFechaSeguimiento, setSelectedFechaSeguimiento] = useState<Date | undefined>(undefined);
  const [fechaSeguimientoInicializada, setFechaSeguimientoInicializada] = useState(false);
  const [resumenMensualMes, setResumenMensualMes] = useState<number>(() => selectedFecha ? selectedFecha.getMonth() + 1 : new Date().getMonth() + 1);
  const [resumenMensualAnio, setResumenMensualAnio] = useState<number>(() => selectedFecha ? selectedFecha.getFullYear() : new Date().getFullYear());
  const [seguimientoResumenMes, setSeguimientoResumenMes] = useState<number>(() => selectedFecha ? selectedFecha.getMonth() + 1 : new Date().getMonth() + 1);
  const [seguimientoResumenAnio, setSeguimientoResumenAnio] = useState<number>(() => selectedFecha ? selectedFecha.getFullYear() : new Date().getFullYear());
  const [ordenComponentes, setOrdenComponentes] = useState<Record<string, { codigo: string; descripcion: string }>>({
    'Jarabe T': { codigo: '', descripcion: '' },
    'Jarabe 10%': { codigo: '', descripcion: '' },
    'Bebida': { codigo: '', descripcion: '' },
    'Env': { codigo: '', descripcion: '' },
    'Etq': { codigo: '', descripcion: '' },
    'Caj': { codigo: '', descripcion: '' },
    'Prodt': { codigo: '', descripcion: '' },
  });
  // Línea seleccionada en la subsección "Ordenes" del Creador de Órdenes (independiente)
  const [ordenLineaSeleccionada, setOrdenLineaSeleccionada] = useState<string>('');
  // Sabor seleccionado en la subsección "Ordenes" del Creador de Órdenes (independiente)
  const [ordenSaborSeleccionado, setOrdenSaborSeleccionado] = useState<string>('');
  // Valor manual de "Orden I" (tercera tabla). "Orden F" se calcula automáticamente.
  const [ordenInicial, setOrdenInicial] = useState<string>('');
  const ordenSaboresList = [
    'GLUP COLA',
    'GLUP FRESH',
    'GLUP UVA',
    'GLUP PIÑA',
    'GLUP NARANJA',
    'GLUP KOLITA',
    'GLUP MANZANA',
    'GLUP PONCHE',
    'GLUP CHICLE',
    'GLUP MANZANA ROJA',
    'GLUP PIÑA PARCHITA',
    'JUSTY NARANJA',
    'JUSTY DURAZNO',
    'JUSTY PERA',
    'JUSTY MANZANA',
    'JUSTY TAMARINDO',
    'VITA TEA LIMON',
    'VITA TEA DURAZNO',
  ];

  // Datos de la fila "Jarabe T" (segunda tabla). Depende solo del sabor (igual para todas las líneas).
  const JARABE_T_POR_SABOR: Record<string, { codigo: string; descripcion: string }> = {
    'GLUP COLA': { codigo: 'JARA-00002', descripcion: 'JARABE TERMINADO GLUP COLA NEGRA' },
    'GLUP UVA': { codigo: 'JARA-00003', descripcion: 'JARABE TERMINADO GLUP UVA' },
    'GLUP KOLITA': { codigo: 'JARA-00004', descripcion: 'JARABE TERMINADO GLUP KOLITA' },
    'GLUP NARANJA': { codigo: 'JARA-00005', descripcion: 'JARABE TERMINADO GLUP  NARANJA' },
    'GLUP FRESH': { codigo: 'JARA-00006', descripcion: 'JARABE TERMINADO GLUP FRESH' },
    'GLUP PIÑA': { codigo: 'JARA-00007', descripcion: 'JARABE TERMINADO GLUP PIÑA' },
    'GLUP PONCHE': { codigo: 'JARA-00008', descripcion: 'JARABE TERMINADO GLUP PONCHE DE FRUTAS' },
    'GLUP CHICLE': { codigo: 'JARA-00009', descripcion: 'JARABE TERMINADO GLUP CHICLE BOMBA' },
    'GLUP MANZANA': { codigo: 'JARA-00010', descripcion: 'JARABE TERMINADO GLUP MANZANA VERDE' },
    'GLUP MANZANA ROJA': { codigo: 'JARA-00011', descripcion: 'JARABE TERMINADO GLUP MANZANA ROJA' },
    'GLUP PIÑA PARCHITA': { codigo: 'JARA-00012', descripcion: 'JARABE TERMINADO GLUP PIÑA PARCHITA' },
  };

  const JARABE_10_POR_SABOR: Record<string, { codigo: string; descripcion: string }> = {
    'GLUP PIÑA': { codigo: 'JARA-00013', descripcion: 'JARABE TERMINADO GLUP PIÑA 10%' },
    'GLUP MANZANA ROJA': { codigo: 'JARA-00014', descripcion: 'JARABE TERMINADO GLUP MANZANA ROJA 10%' },
    'GLUP UVA': { codigo: 'JARA-00015', descripcion: 'JARABE TERMINADO GLUP UVA 10%' },
    'GLUP FRESH': { codigo: 'JARA-00016', descripcion: 'JARABE TERMINADO GLUP  FRESH 10%' },
    'GLUP NARANJA': { codigo: 'JARA-00017', descripcion: 'JARABE TERMINADO GLUP  NARANJA 10%' },
  };

  // Datos de la fila "Bebida" (segunda tabla). Depende solo del sabor (igual para todas las líneas).
  const BEBIDA_POR_SABOR: Record<string, { codigo: string; descripcion: string }> = {
    'GLUP COLA': { codigo: 'BEBT_0001', descripcion: 'BEBIDA TERMINADA GLUP COLA NEGRA' },
    'GLUP UVA': { codigo: 'BEBT_0002', descripcion: 'BEBIDA TERMINADA GLUP UVA' },
    'GLUP NARANJA': { codigo: 'BEBT_0003', descripcion: 'BEBIDA TERMINADA GLUP NARANJA' },
    'GLUP PIÑA': { codigo: 'BEBT_0004', descripcion: 'BEBIDA TERMINADA GLUP PIÑA' },
    'GLUP FRESH': { codigo: 'BEBT_0005', descripcion: 'BEBIDA TERMINADA GLUP FRESH' },
    'GLUP KOLITA': { codigo: 'BEBT_0006', descripcion: 'BEBIDA TERMINADA GLUP KOLITA' },
    'JUSTY NARANJA': { codigo: 'BEBT_0008', descripcion: 'BEBIDA TERMINADA JUSTY NARANJA' },
    'GLUP PONCHE': { codigo: 'BEBT_0011', descripcion: 'BEBIDA TERMINADA GLUP PONCHE DE FRUTAS' },
    'GLUP CHICLE': { codigo: 'BEBT_0012', descripcion: 'BEBIDA TERMINADA GLUP CHICLE BOMBA' },
    'GLUP MANZANA': { codigo: 'BEBT_0013', descripcion: 'BEBIDA TERMINADA GLUP MANZANA VERDE' },
    'VITA TEA DURAZNO': { codigo: 'BEBT_0040', descripcion: 'BEBIDA TERMINADA  VITA TEA  (DURAZNO)' },
    'VITA TEA LIMON': { codigo: 'BEBT_0041', descripcion: 'BEBIDA TERMINADA  VITA TEA  (LIMON)' },
    'GLUP MANZANA ROJA': { codigo: 'BEBT_0042', descripcion: 'BEBIDA TERMINADA GLUP MANZANA ROJA' },
    'GLUP PIÑA PARCHITA': { codigo: 'BEBT_0043', descripcion: 'BEBIDA TERMINADA GLUP PIÑA PARCHITA' },
    'JUSTY DURAZNO': { codigo: 'BEBT_0044', descripcion: 'BEBIDA TERMINADA JUSTY DURAZNO' },
    'JUSTY PERA': { codigo: 'BEBT_0049', descripcion: 'BEBIDA TERMINADA JUSTY PERA' },
    'JUSTY MANZANA': { codigo: 'BEBT_0048', descripcion: 'BEBIDA TERMINADA JUSTY MANZANA' },
    'JUSTY TAMARINDO': { codigo: 'BEBT_0047', descripcion: 'BEBIDA TERMINADA JUSTY TAMARINDO' },
  };

  // Datos de la fila "Env" (segunda tabla). Depende de la LÍNEA y del SABOR.
  const ENV_POR_LINEA_SABOR: Record<string, Record<string, { codigo: string; descripcion: string }>> = {
    '1': {
      'GLUP COLA': { codigo: 'ENV-00001', descripcion: 'BOTELLA ENVASADA GLUP COLA NEGRA 2.LTS' },
      'GLUP UVA': { codigo: 'ENV-00005', descripcion: 'BOTELLA ENVASADA GLUP UVA  2.0.LTS' },
      'GLUP PIÑA': { codigo: 'ENV-00009', descripcion: 'BOTELLA ENVASADA GLUP PIÑA 2.0.LTS' },
      'GLUP FRESH': { codigo: 'ENV-00013', descripcion: 'BOTELLA ENVASADA GLUP FRESH 2.0.LTS' },
      'GLUP KOLITA': { codigo: 'ENV-00017', descripcion: 'BOTELLA ENVASADA GLUP KOLITA 2.0.LTS' },
      'GLUP NARANJA': { codigo: 'ENV-00021', descripcion: 'BOTELLA ENVASADA GLUP NARANJA 2.0 LTS' },
      'GLUP MANZANA': { codigo: 'ENV-00053', descripcion: 'BOTELLA ENVASADA GLUP MANZANA VERDE  2.0.LTS' },
      'GLUP MANZANA ROJA': { codigo: 'ENV-00085', descripcion: 'BOTELLA ENVASADA MANZANA ROJA 2.0 L (LINEA 1)' },
      'GLUP PIÑA PARCHITA': { codigo: 'ENV-00089', descripcion: 'BOTELLA ENVASADA PIÑA PARCHITA 2.0 L (LINEA 1)' },
    },
    '2': {
      'GLUP COLA': { codigo: 'ENV-00038', descripcion: 'BOTELLA ENVASADA GLUP COLA NEGRA 2.LTS (EN LINEA 2)' },
      'GLUP UVA': { codigo: 'ENV-00039', descripcion: 'BOTELLA ENVASADA GLUP UVA  2.0.LTS  (EN LINEA 2)' },
      'GLUP KOLITA': { codigo: 'ENV-00040', descripcion: 'BOTELLA ENVASADA GLUP KOLITA 2.0.LTS  (EN LINEA 2)' },
      'GLUP NARANJA': { codigo: 'ENV-00041', descripcion: 'BOTELLA ENVASADA GLUP NARANJA 2.0 LTS  (EN LINEA 2)' },
      'GLUP PIÑA': { codigo: 'ENV-00042', descripcion: 'BOTELLA ENVASADA GLUP PIÑA 2.0.LTS  (EN LINEA 2)' },
      'GLUP FRESH': { codigo: 'ENV-00043', descripcion: 'BOTELLA ENVASADA GLUP FRESH 2.0.LTS  (EN LINEA 2)' },
      'GLUP MANZANA': { codigo: 'ENV-00046', descripcion: 'BOTELLA ENVASADA GLUP MANZANA VERDE  2.0.LTS  (LINEA 2)' },
      'GLUP MANZANA ROJA': { codigo: 'ENV-00086', descripcion: 'BOTELLA ENVASADA MANZANA ROJA 2.0 L (LINEA 2)' },
      'GLUP PIÑA PARCHITA': { codigo: 'ENV-00090', descripcion: 'BOTELLA ENVASADA PIÑA PARCHITA 2.0 L (LINEA 2)' },
    },
    '3': {
      'GLUP COLA': { codigo: 'ENV-00063', descripcion: 'BOTELLA ENVASADA GLUP COLA NEGRA 2L (LINEA 3)' },
      'GLUP UVA': { codigo: 'ENV-00064', descripcion: 'BOTELLA ENVASADA GLUP UVA 2L (LINEA 3)' },
      'GLUP KOLITA': { codigo: 'ENV-00065', descripcion: 'BOTELLA ENVASADA GLUP KOLITA 2L (LINEA 3)' },
      'GLUP FRESH': { codigo: 'ENV-00066', descripcion: 'BOTELLA ENVASADA GLUP FRESH 2L (LINEA 3)' },
      'GLUP MANZANA': { codigo: 'ENV-00067', descripcion: 'BOTELLA ENVASADA GLUP MANZANA VERDE 2L (LINEA 3)' },
      'GLUP PIÑA': { codigo: 'ENV-00083', descripcion: 'BOTELLA ENVASADA PIÑA 2.0 L (LINEA 3)' },
      'GLUP MANZANA ROJA': { codigo: 'ENV-00087', descripcion: 'BOTELLA ENVASADA MANZANA ROJA 2.0 L (LINEA 3)' },
      'GLUP PIÑA PARCHITA': { codigo: 'ENV-00091', descripcion: 'BOTELLA ENVASADA PIÑA PARCHITA 2.0 L (LINEA 3)' },
      'GLUP NARANJA': { codigo: 'ENV-00093', descripcion: 'BOTELLA ENVASADA GLUP NARANJA 2.0 LTS  (EN LINEA 3)' },
    },
    '4': {
      'GLUP COLA': { codigo: 'ENV-00054', descripcion: 'BOTELLA ENVASADA GLUP COLA NEGRA 2.LTS (LINEA 4)' },
      'GLUP UVA': { codigo: 'ENV-00055', descripcion: 'BOTELLA ENVASADA GLUP UVA  2.0.LTS(LINEA 4)' },
      'GLUP KOLITA': { codigo: 'ENV-00056', descripcion: 'BOTELLA ENVASADA GLUP KOLITA 2.0.LTS (LINEA 4)' },
      'GLUP FRESH': { codigo: 'ENV-00057', descripcion: 'BOTELLA ENVASADA GLUP FRESH 2.0.LTS(LINEA 4)' },
      'GLUP MANZANA': { codigo: 'ENV-00058', descripcion: 'BOTELLA ENVASADA GLUP MANZANA VERDE  2.0.LTS  (LINEA 4)' },
      'GLUP PIÑA': { codigo: 'ENV-00084', descripcion: 'BOTELLA ENVASADA PIÑA 2.0 L (LINEA 4)' },
      'GLUP MANZANA ROJA': { codigo: 'ENV-00088', descripcion: 'BOTELLA ENVASADA MANZANA ROJA 2.0 L (LINEA 4)' },
      'GLUP PIÑA PARCHITA': { codigo: 'ENV-00092', descripcion: 'BOTELLA ENVASADA PIÑA PARCHITA 2.0 L (LINEA 4)' },
      'GLUP NARANJA': { codigo: 'ENV-00094', descripcion: 'BOTELLA ENVASADA GLUP NARANJA 2.0 LTS  (EN LINEA 4)' },
    },
    '5': {
      'JUSTY NARANJA': { codigo: 'ENV-00027', descripcion: 'BOTELLA ENVASADA JUSTY NARANJA  1.5 LTS' },
      'JUSTY DURAZNO': { codigo: 'ENV-00095', descripcion: 'BOTELLA ENVASADA JUSTY DURAZNO 1.5 LTS' },
      'JUSTY MANDARINA': { codigo: 'ENV-00105', descripcion: 'BOTELLA ENVASADA JUSTY MANDARINA 1.5 LTS' },
      'JUSTY SANDIA': { codigo: 'ENV-00104', descripcion: 'BOTELLA ENVASADA JUSTY SANDIA 1.5 LTS' },
      'JUSTY TAMARINDO': { codigo: 'ENV-00106', descripcion: 'BOTELLA ENVASADA JUSTY TAMARINDO 1.5 LTS' },
      'VITA TEA DURAZNO': { codigo: 'ENV-00033', descripcion: 'BOTELLA ENVASADA  VITA TEA  (DURAZNO)  1.5 LTS' },
      'VITA TEA LIMON': { codigo: 'ENV-00034', descripcion: 'BOTELLA ENVASADA  VITA TEA  (LIMON)  1.5 LTS' },
      'JUSTY PERA': { codigo: 'ENV-00108', descripcion: 'BOTELLA ENVASADA JUSTY PERA 1.5 LTS' },
      'JUSTY MANZANA': { codigo: 'ENV-00107', descripcion: 'BOTELLA ENVASADA JUSTY MANZANA 1.5 LTS' },
    },
    '6': {
      'GLUP COLA': { codigo: 'ENV-00048', descripcion: 'BOTELLA ENVASADA GLUP COLA NEGRA 400 ML (LINEA 6)' },
      'GLUP UVA': { codigo: 'ENV-00059', descripcion: 'BOTELLA ENVASADA GLUP UVA 400 ML (LINEA 6)' },
      'GLUP FRESH': { codigo: 'ENV-00060', descripcion: 'BOTELLA ENVASADA GLUP FRESH 400 ML (LINEA 6)' },
      'GLUP KOLITA': { codigo: 'ENV-00061', descripcion: 'BOTELLA ENVASADA GLUP KOLITA 400 ML (LINEA 6)' },
      'GLUP MANZANA': { codigo: 'ENV-00062', descripcion: 'BOTELLA ENVASADA GLUP MANZANA VERDE 400 ML (LINEA 6)' },
      'GLUP PIÑA': { codigo: 'ENV-00096', descripcion: 'BOTELLA ENVASADA GLUP PIÑA 400 ML (LINEA 6)' },
      'GLUP NARANJA': { codigo: 'ENV-00097', descripcion: 'BOTELLA ENVASADA GLUP NARANJA 400 ML (LINEA 6)' },
      'GLUP PIÑA PARCHITA': { codigo: 'ENV-00098', descripcion: 'BOTELLA ENVASADA GLUP PIÑA PARCHITA 400 ML (LINEA 6)' },
      'GLUP MANZANA ROJA': { codigo: 'ENV-00099', descripcion: 'BOTELLA ENVASADA GLUP MANZANA ROJA 400 ML (LINEA 6)' },
    },
    '7': {
      'GLUP COLA': { codigo: 'ENV-00078', descripcion: 'BOTELLA ENVASADA GLUP COLA NEGRA 1.0 L (LINEA 7)' },
      'GLUP UVA': { codigo: 'ENV-00079', descripcion: 'BOTELLA ENVASADA GLUP UVA 1.0 L (LINEA 7)' },
      'GLUP KOLITA': { codigo: 'ENV-00080', descripcion: 'BOTELLA ENVASADA GLUP KOLITA 1.0 L (LINEA 7)' },
      'GLUP FRESH': { codigo: 'ENV-00081', descripcion: 'BOTELLA ENVASADA GLUP FRESH 1.0 L (LINEA 7)' },
      'GLUP MANZANA': { codigo: 'ENV-00082', descripcion: 'BOTELLA ENVASADA GLUP MANZANA VERDE 1.0 L (LINEA 7)' },
      'GLUP PIÑA': { codigo: 'ENV-00100', descripcion: 'BOTELLA ENVASADA GLUP PIÑA 1.0 L (LINEA 7)' },
      'GLUP NARANJA': { codigo: 'ENV-00101', descripcion: 'BOTELLA ENVASADA GLUP NARANJA 1.0 L (LINEA 7)' },
      'GLUP PIÑA PARCHITA': { codigo: 'ENV-00102', descripcion: 'BOTELLA ENVASADA GLUP PIÑA PARCHITA 1.0 L (LINEA 7)' },
      'GLUP MANZANA ROJA': { codigo: 'ENV-00103', descripcion: 'BOTELLA ENVASADA GLUP MANZANA ROJA 1.0 L (LINEA 7)' },
    },
  };

  // Datos de la fila "Etq" (segunda tabla). Depende de la LÍNEA y del SABOR.
  const ETQ_POR_LINEA_SABOR: Record<string, Record<string, { codigo: string; descripcion: string }>> = {
    '1': {
      'GLUP COLA': { codigo: 'ETQ-00001', descripcion: 'BOTELLA ETIQUETADA GLUP COLA NEGRA 2.LTS' },
      'GLUP UVA': { codigo: 'ETQ-00005', descripcion: 'BOTELLA ETIQUETADA GLUP UVA  2.0.LTS' },
      'GLUP PIÑA': { codigo: 'ETQ-00009', descripcion: 'BOTELLA ETIQUETADA GLUP PIÑA 2.0.LTS' },
      'GLUP FRESH': { codigo: 'ETQ-00013', descripcion: 'BOTELLA ETIQUETADA GLUP FRESH 2.0.LTS' },
      'GLUP KOLITA': { codigo: 'ETQ-00017', descripcion: 'BOTELLA ETIQUETADA GLUP KOLITA 2.0.LTS' },
      'GLUP NARANJA': { codigo: 'ETQ-00020', descripcion: 'BOTELLA ETIQUETADA GLUP NARANJA 2.0 LTS' },
      'GLUP MANZANA': { codigo: 'ETQ-00054', descripcion: 'BOTELLA ETIQUETADA GLUP MANZANA VERDE  2.0.LTS' },
      'GLUP MANZANA ROJA': { codigo: 'ETQ-00086', descripcion: 'BOTELLA ETIQUETADA GLUP MANZANA ROJA 2.0 L(LINEA 1)' },
      'GLUP PIÑA PARCHITA': { codigo: 'ETQ-00090', descripcion: 'BOTELLA ETIQUETADA GLUP PIÑA PARCHITA 2.0 L(LINEA 1)' },
    },
    '2': {
      'GLUP COLA': { codigo: 'ETQ-00039', descripcion: 'BOTELLA ETIQUETADA GLUP COLA NEGRA 2.LTS (EN LINEA 2)' },
      'GLUP UVA': { codigo: 'ETQ-00040', descripcion: 'BOTELLA ETIQUETADA GLUP UVA  2.0.LTS  (EN LINEA 2)' },
      'GLUP KOLITA': { codigo: 'ETQ-00041', descripcion: 'BOTELLA ETIQUETADA GLUP KOLITA 2.0.LTS  (EN LINEA 2)' },
      'GLUP NARANJA': { codigo: 'ETQ-00042', descripcion: 'BOTELLA ETIQUETADA GLUP NARANJA 2.0 LTS  (EN LINEA 2)' },
      'GLUP PIÑA': { codigo: 'ETQ-00043', descripcion: 'BOTELLA ETIQUETADA GLUP PIÑA 2.0.LTS  (EN LINEA 2)' },
      'GLUP FRESH': { codigo: 'ETQ-00044', descripcion: 'BOTELLA ETIQUETADA GLUP FRESH 2.0.LTS  (EN LINEA 2)' },
      'GLUP MANZANA': { codigo: 'ETQ-00047', descripcion: 'BOTELLA ETIQUETADA GLUP MANZANA VERDE  2.0.LTS  (EN LINEA 2)' },
      'GLUP MANZANA ROJA': { codigo: 'ETQ-00087', descripcion: 'BOTELLA ETIQUETADA GLUP MANZANA ROJA 2.0 L(LINEA 2)' },
      'GLUP PIÑA PARCHITA': { codigo: 'ETQ-00091', descripcion: 'BOTELLA ETIQUETADA GLUP PIÑA PARCHITA 2.0 L(LINEA 2)' },
    },
    '3': {
      'GLUP COLA': { codigo: 'ETQ-00064', descripcion: 'BOTELLA ETIQUETADA GLUP COLA NEGRA 2 L(LINEA 3)' },
      'GLUP UVA': { codigo: 'ETQ-00065', descripcion: 'BOTELLA ETIQUETADA GLUP UVA 2 L(LINEA 3)' },
      'GLUP KOLITA': { codigo: 'ETQ-00066', descripcion: 'BOTELLA ETIQUETADA GLUP KOLITA 2 L(LINEA 3)' },
      'GLUP MANZANA': { codigo: 'ETQ-00067', descripcion: 'BOTELLA ETIQUETADA GLUP MANZANA VERDE 2 L(LINEA 3)' },
      'GLUP FRESH': { codigo: 'ETQ-00068', descripcion: 'BOTELLA ETIQUETADA GLUP FRESH 2 L(LINEA 3)' },
      'GLUP PIÑA': { codigo: 'ETQ-00084', descripcion: 'BOTELLA ETIQUETADA GLUP PIÑA 2.0 L(LINEA 3)' },
      'GLUP MANZANA ROJA': { codigo: 'ETQ-00088', descripcion: 'BOTELLA ETIQUETADA GLUP MANZANA ROJA 2.0 L(LINEA 3)' },
      'GLUP PIÑA PARCHITA': { codigo: 'ETQ-00092', descripcion: 'BOTELLA ETIQUETADA GLUP PIÑA PARCHITA 2.0 L(LINEA 3)' },
      'GLUP NARANJA': { codigo: 'ETQ-00094', descripcion: 'BOTELLA ETIQUETADA GLUP NARANJA 2.0 LTS  (EN LINEA 3)' },
    },
    '4': {
      'GLUP COLA': { codigo: 'ETQ-00055', descripcion: 'BOTELLA ETIQUETADA GLUP COLA NEGRA 2.LTS (LINEA 4)' },
      'GLUP UVA': { codigo: 'ETQ-00056', descripcion: 'BOTELLA ETIQUETADA GLUP UVA  2.0.LTS(LINEA 4)' },
      'GLUP KOLITA': { codigo: 'ETQ-00057', descripcion: 'BOTELLA ETIQUETADA GLUP KOLITA 2.0.LTS(LINEA 4)' },
      'GLUP FRESH': { codigo: 'ETQ-00058', descripcion: 'BOTELLA ETIQUETADA GLUP FRESH 2.0.LTS(LINEA 4)' },
      'GLUP MANZANA': { codigo: 'ETQ-00059', descripcion: 'BOTELLA ETIQUETADA GLUP MANZANA VERDE  2.0.LTS  (LINEA 4)' },
      'GLUP PIÑA': { codigo: 'ETQ-00085', descripcion: 'BOTELLA ETIQUETADA GLUP PIÑA 2.0 L(LINEA 4)' },
      'GLUP MANZANA ROJA': { codigo: 'ETQ-00089', descripcion: 'BOTELLA ETIQUETADA GLUP MANZANA ROJA 2.0 L(LINEA 4)' },
      'GLUP PIÑA PARCHITA': { codigo: 'ETQ-00093', descripcion: 'BOTELLA ETIQUETADA GLUP PIÑA PARCHITA 2.0 L(LINEA 4)' },
      'GLUP NARANJA': { codigo: 'ETQ-00095', descripcion: 'BOTELLA ETIQUETADA GLUP NARANJA 2.0 LTS  (EN LINEA 4)' },
    },
    '5': {
      'JUSTY NARANJA': { codigo: 'ETQ-00025', descripcion: 'BOTELLA ETIQUETADA  JUSTY NARANJA 1.5 LTS' },
      'JUSTY DURAZNO': { codigo: 'ETQ-00096', descripcion: 'BOTELLA ETIQUETADA JUSTY DURAZNO 1.5 LTS' },
      'JUSTY MANDARINA': { codigo: 'ETQ-00106', descripcion: 'BOTELLA ETIQUETADA JUSTY MANDARINA 1.5 LTS' },
      'JUSTY SANDIA': { codigo: 'ETQ-00105', descripcion: 'BOTELLA ETIQUETADA JUSTY SANDIA 1.5 LTS' },
      'JUSTY TAMARINDO': { codigo: 'ETQ-00107', descripcion: 'BOTELLA ETIQUETADA JUSTY TAMARINDO 1.5 LTS' },
      'VITA TEA DURAZNO': { codigo: 'ETQ-00032', descripcion: 'BOTELLA ETIQUETADA  VITA TEA  (DURAZNO) 1.5 LTS' },
      'VITA TEA LIMON': { codigo: 'ETQ-00033', descripcion: 'BOTELLA ETIQUETADA  VITA TEA  (LIMON)  1.5 LTS' },
      'JUSTY PERA': { codigo: 'ETQ-00109', descripcion: 'BOTELLA ETIQUETADA JUSTY PERA 1.5 LTS' },
      'JUSTY MANZANA': { codigo: 'ETQ-00108', descripcion: 'BOTELLA ETIQUETADA JUSTY MANZANA 1.5 LTS' },
    },
    '6': {
      'GLUP COLA': { codigo: 'ETQ-00049', descripcion: 'BOTELLA ETIQUETADA GLUP COLA NEGRA  400 ML(LINEA 6)' },
      'GLUP UVA': { codigo: 'ETQ-00060', descripcion: 'BOTELLA ETIQUETADA GLUP UVA  400 ML(LINEA 6)' },
      'GLUP FRESH': { codigo: 'ETQ-00061', descripcion: 'BOTELLA ETIQUETADA GLUP FRESH 400 ML(LINEA 6)' },
      'GLUP KOLITA': { codigo: 'ETQ-00062', descripcion: 'BOTELLA ETIQUETADA GLUP KOLITA 400 ML(LINEA 6)' },
      'GLUP MANZANA': { codigo: 'ETQ-00063', descripcion: 'BOTELLA ETIQUETADA GLUP MANZANA VERDE 400 ML(LINEA 6)' },
      'GLUP PIÑA': { codigo: 'ETQ-00097', descripcion: 'BOTELLA ETIQUETADA GLUP PIÑA 400 ML(LINEA 6)' },
      'GLUP NARANJA': { codigo: 'ETQ-00098', descripcion: 'BOTELLA ETIQUETADA GLUP NARANJA 400 ML(LINEA 6)' },
      'GLUP PIÑA PARCHITA': { codigo: 'ETQ-00099', descripcion: 'BOTELLA ETIQUETADA GLUP PIÑA PARCHITA 400 ML(LINEA 6)' },
      'GLUP MANZANA ROJA': { codigo: 'ETQ-00100', descripcion: 'BOTELLA ETIQUETADA GLUP MANZANA ROJA 400 ML(LINEA 6)' },
    },
    '7': {
      'GLUP COLA': { codigo: 'ETQ-00079', descripcion: 'BOTELLA ETIQUETADA GLUP COLA NEGRA 1.0 L(LINEA 7)' },
      'GLUP UVA': { codigo: 'ETQ-00080', descripcion: 'BOTELLA ETIQUETADA GLUP UVA 1.0 L(LINEA 7)' },
      'GLUP KOLITA': { codigo: 'ETQ-00081', descripcion: 'BOTELLA ETIQUETADA GLUP KOLITA 1.0 L(LINEA 7)' },
      'GLUP FRESH': { codigo: 'ETQ-00082', descripcion: 'BOTELLA ETIQUETADA GLUP FRESH 1.0 L(LINEA 7)' },
      'GLUP MANZANA': { codigo: 'ETQ-00083', descripcion: 'BOTELLA ETIQUETADA GLUP MANZANA VERDE 1.0 L(LINEA 7)' },
      'GLUP PIÑA': { codigo: 'ETQ-00101', descripcion: 'BOTELLA ETIQUETADA GLUP PIÑA 1.0 L(LINEA 7)' },
      'GLUP NARANJA': { codigo: 'ETQ-00102', descripcion: 'BOTELLA ETIQUETADA GLUP NARANJA 1.0 L(LINEA 7)' },
      'GLUP PIÑA PARCHITA': { codigo: 'ETQ-00103', descripcion: 'BOTELLA ETIQUETADA GLUP PIÑA PARCHITA 1.0 L(LINEA 7)' },
      'GLUP MANZANA ROJA': { codigo: 'ETQ-00104', descripcion: 'BOTELLA ETIQUETADA GLUP MANZANA ROJA 1.0 L(LINEA 7)' },
    },
  };

  // Datos de la fila "Caj" (segunda tabla). Depende de la LÍNEA y del SABOR.
  const CAJ_POR_LINEA_SABOR: Record<string, Record<string, { codigo: string; descripcion: string }>> = {
    '1': {
      'GLUP COLA': { codigo: 'CAJ-00001', descripcion: 'CAJA EMPACADA GLUP! COLA NEGRA 2.0 LTS' },
      'GLUP UVA': { codigo: 'CAJ-00005', descripcion: 'CAJA EMPACADA GLUP! UVA  2.0 LTS' },
      'GLUP PIÑA': { codigo: 'CAJ-00009', descripcion: 'CAJA EMPACADA GLUP! PIÑA   2.0 LTS' },
      'GLUP KOLITA': { codigo: 'CAJ-00013', descripcion: 'CAJA EMPACADA GLUP! KOLITA  2.0 LTS' },
      'GLUP FRESH': { codigo: 'CAJ-00017', descripcion: 'CAJA EMPACADA GLUP! FRESH   2.0 LTS' },
      'GLUP NARANJA': { codigo: 'CAJ-00021', descripcion: 'CAJA EMPACADA GLUP! NARANJA   2.0 LTS' },
      'GLUP MANZANA': { codigo: 'CAJ-00062', descripcion: 'CAJA EMPACADA GLUP! MANZANA VERDE  2.0 LTS' },
      'GLUP MANZANA ROJA': { codigo: 'CAJ-00101', descripcion: 'CAJA EMPACADA GLUP! MANZANA ROJA 2.0L (LINEA 1)' },
      'GLUP PIÑA PARCHITA': { codigo: 'CAJ-00105', descripcion: 'CAJA EMPACADA GLUP! PIÑA PARCHITA 2.0L (LINEA 1)' },
    },
    '2': {
      'GLUP COLA': { codigo: 'CAJ-00047', descripcion: 'CAJA EMPACADA GLUP! COLA NEGRA 2.0 LTS (EN LINEA 2)' },
      'GLUP UVA': { codigo: 'CAJ-00048', descripcion: 'CAJA EMPACADA GLUP! UVA  2.0 LTS  (EN LINEA 2)' },
      'GLUP KOLITA': { codigo: 'CAJ-00049', descripcion: 'CAJA EMPACADA GLUP! KOLITA  2.0 LTS  (EN LINEA 2)' },
      'GLUP NARANJA': { codigo: 'CAJ-00050', descripcion: 'CAJA EMPACADA GLUP! NARANJA   2.0 LTS  (EN LINEA 2)' },
      'GLUP PIÑA': { codigo: 'CAJ-00051', descripcion: 'CAJA EMPACADA GLUP! PIÑA   2.0 LTS  (EN LINEA 2)' },
      'GLUP FRESH': { codigo: 'CAJ-00052', descripcion: 'CAJA EMPACADA GLUP! FRESH   2.0 LTS  (EN LINEA 2)' },
      'GLUP MANZANA': { codigo: 'CAJ-00055', descripcion: 'CAJA EMPACADA GLUP! MANZANA VERDE  2.0 LTS  (EN LINEA 2)' },
      'GLUP MANZANA ROJA': { codigo: 'CAJ-00102', descripcion: 'CAJA EMPACADA GLUP! MANZANA ROJA 2.0L (LINEA 2)' },
      'GLUP PIÑA PARCHITA': { codigo: 'CAJ-00106', descripcion: 'CAJA EMPACADA GLUP! PIÑA PARCHITA 2.0L (LINEA 2)' },
    },
    '3': {
      'GLUP COLA': { codigo: 'CAJ-00072', descripcion: 'CAJA EMPACADA GLUP! COLA NEGRA 2L (LINEA 3)' },
      'GLUP UVA': { codigo: 'CAJ-00073', descripcion: 'CAJA EMPACADA GLUP! UVA 2L (LINEA 3)' },
      'GLUP KOLITA': { codigo: 'CAJ-00074', descripcion: 'CAJA EMPACADA GLUP! KOLITA 2L (LINEA 3)' },
      'GLUP MANZANA': { codigo: 'CAJ-00076', descripcion: 'CAJA EMPACADA GLUP! MANZANA VERDE 2L (LINEA 3)' },
      'GLUP FRESH': { codigo: 'CAJ-00077', descripcion: 'CAJA EMPACADA GLUP! FRESH 2L (LINEA 3)' },
      'GLUP PIÑA': { codigo: 'CAJ-00099', descripcion: 'CAJA EMPACADA GLUP! PIÑA 2.0L (LINEA 3)' },
      'GLUP MANZANA ROJA': { codigo: 'CAJ-00103', descripcion: 'CAJA EMPACADA GLUP! MANZANA ROJA 2.0L (LINEA 3)' },
      'GLUP PIÑA PARCHITA': { codigo: 'CAJ-00107', descripcion: 'CAJA EMPACADA GLUP! PIÑA PARCHITA 2.0L (LINEA 3)' },
      'GLUP NARANJA': { codigo: 'CAJ-00109', descripcion: 'CAJA EMPACADA GLUP! NARANJA 2.0 LTS  (EN LINEA 3)' },
    },
    '4': {
      'GLUP COLA': { codigo: 'CAJ-00063', descripcion: 'CAJA EMPACADA GLUP! COLA NEGRA 2.0 LTS (LINEA 4)' },
      'GLUP UVA': { codigo: 'CAJ-00064', descripcion: 'CAJA EMPACADA GLUP! UVA  2.0 LTS (LINEA 4)' },
      'GLUP KOLITA': { codigo: 'CAJ-00065', descripcion: 'CAJA EMPACADA GLUP! KOLITA  2.0 LTS (LINEA 4)' },
      'GLUP FRESH': { codigo: 'CAJ-00066', descripcion: 'CAJA EMPACADA GLUP! FRESH   2.0 LTS (LINEA 4)' },
      'GLUP MANZANA': { codigo: 'CAJ-00067', descripcion: 'CAJA EMPACADA GLUP! MANZANA VERDE  2.0 LTS  (LINEA 4)' },
      'GLUP PIÑA': { codigo: 'CAJ-00100', descripcion: 'CAJA EMPACADA GLUP! PIÑA 2.0L (LINEA 4)' },
      'GLUP MANZANA ROJA': { codigo: 'CAJ-00104', descripcion: 'CAJA EMPACADA GLUP! MANZANA ROJA 2.0L (LINEA 4)' },
      'GLUP PIÑA PARCHITA': { codigo: 'CAJ-00108', descripcion: 'CAJA EMPACADA GLUP! PIÑA PARCHITA 2.0L (LINEA 4)' },
      'GLUP NARANJA': { codigo: 'CAJ-00110', descripcion: 'CAJA EMPACADA GLUP! NARANJA 2.0 LTS  (EN LINEA 4)' },
    },
    '5': {
      'JUSTY NARANJA': { codigo: 'CAJ-00035', descripcion: 'CAJA EMPACADA JUSTY NARANJA 1.5Lts' },
      'JUSTY DURAZNO': { codigo: 'CAJ-00111', descripcion: 'CAJA EMPACADA JUSTY DURAZNO 1.5LT' },
      'JUSTY MANDARINA': { codigo: 'CAJ-00121', descripcion: 'CAJA EMPACADA JUSTY MANDARINA 1.5LT' },
      'JUSTY SANDIA': { codigo: 'CAJ-00120', descripcion: 'CAJA EMPACADA JUSTY SANDIA 1.5LT' },
      'JUSTY TAMARINDO': { codigo: 'CAJ-00122', descripcion: 'CAJA EMPACADA JUSTY TAMARINDO 1.5LT' },
      'VITA TEA DURAZNO': { codigo: 'CAJ-00043', descripcion: 'CAJA EMPACADA  VITA TEA  (DURAZNO) 1.5Lts' },
      'VITA TEA LIMON': { codigo: 'CAJ-00044', descripcion: 'CAJA EMPACADA  VITA TEA  (LIMON) 1.5Lts' },
      'JUSTY PERA': { codigo: 'CAJ-00124', descripcion: 'CAJA EMPACADA JUSTY PERA 1.5LT' },
      'JUSTY MANZANA': { codigo: 'CAJ-00123', descripcion: 'CAJA EMPACADA JUSTY MANZANA 1.5LT' },
    },
    '6': {
      'GLUP COLA': { codigo: 'CAJ-00084', descripcion: 'CAJA EMPACADA GLUP! COLA NEGRA 400 ML X 15BOT (LINEA 6)' },
      'GLUP UVA': { codigo: 'CAJ-00085', descripcion: 'CAJA EMPACADA GLUP! UVA 400 ML X 15BOT (LINEA 6)' },
      'GLUP KOLITA': { codigo: 'CAJ-00086', descripcion: 'CAJA EMPACADA GLUP! KOLITA 400 ML X 15BOT (LINEA 6)' },
      'GLUP FRESH': { codigo: 'CAJ-00087', descripcion: 'CAJA EMPACADA GLUP! FRESH 400 ML X 15BOT (LINEA 6)' },
      'GLUP MANZANA': { codigo: 'CAJ-00088', descripcion: 'CAJA EMPACADA GLUP! MANZANA VERDE 400 ML X 15BOT (LINEA 6)' },
      'GLUP PIÑA': { codigo: 'CAJ-00112', descripcion: 'CAJA EMPACADA GLUP! PIÑA 400 ML X 15BOT (LINEA 6)' },
      'GLUP NARANJA': { codigo: 'CAJ-00113', descripcion: 'CAJA EMPACADA GLUP! NARANJA 400 ML X 15BOT (LINEA 6)' },
      'GLUP PIÑA PARCHITA': { codigo: 'CAJ-00114', descripcion: 'CAJA EMPACADA GLUP! PIÑA PARCHITA 400 ML X 15BOT (LINEA 6)' },
      'GLUP MANZANA ROJA': { codigo: 'CAJ-00115', descripcion: 'CAJA EMPACADA GLUP! MANZANA ROJA 400 ML X 15BOT (LINEA 6)' },
    },
    '7': {
      'GLUP COLA': { codigo: 'CAJ-00094', descripcion: 'CAJA EMPACADA GLUP! COLA NEGRA 1.0Lts (LINEA 7)' },
      'GLUP UVA': { codigo: 'CAJ-00095', descripcion: 'CAJA EMPACADA GLUP! UVA 1.0Lts (LINEA 7)' },
      'GLUP KOLITA': { codigo: 'CAJ-00096', descripcion: 'CAJA EMPACADA GLUP! KOLITA 1.0Lts (LINEA 7)' },
      'GLUP FRESH': { codigo: 'CAJ-00097', descripcion: 'CAJA EMPACADA GLUP! FRESH 1.0Lts (LINEA 7)' },
      'GLUP MANZANA': { codigo: 'CAJ-00098', descripcion: 'CAJA EMPACADA GLUP! MANZANA VERDE 1.0Lts (LINEA 7)' },
      'GLUP PIÑA': { codigo: 'CAJ-00116', descripcion: 'CAJA EMPACADA GLUP! PIÑA 1.0Lts (LINEA 7)' },
      'GLUP NARANJA': { codigo: 'CAJ-00117', descripcion: 'CAJA EMPACADA GLUP! NARANJA 1.0Lts (LINEA 7)' },
      'GLUP PIÑA PARCHITA': { codigo: 'CAJ-00118', descripcion: 'CAJA EMPACADA GLUP! PIÑA PARCHITA 1.0Lts (LINEA 7)' },
      'GLUP MANZANA ROJA': { codigo: 'CAJ-00119', descripcion: 'CAJA EMPACADA GLUP! MANZANA ROJA 1.0Lts (LINEA 7)' },
    },
  };

  // Datos de la fila "Prodt" (segunda tabla). Depende de la LÍNEA y del SABOR.
  // Para líneas 1-4 los valores son los mismos (solo cambian por sabor).
  const PRODT_1A4_POR_SABOR: Record<string, { codigo: string; descripcion: string }> = {
    'GLUP COLA': { codigo: 'PRODT-0007', descripcion: 'GLUP! COLA NEGRA  CAJA X 6BOT X 2.0LTS' },
    'GLUP UVA': { codigo: 'PRODT-0008', descripcion: 'GLUP! UVA  CAJA X 6BOT X 2.0LTS' },
    'GLUP KOLITA': { codigo: 'PRODT-0009', descripcion: 'GLUP! KOLITA  CAJA X 6BOT X 2.0LTS' },
    'GLUP PIÑA': { codigo: 'PRODT-0010', descripcion: 'GLUP! PIÑA  CAJA X 6BOT X 2.0LTS' },
    'GLUP NARANJA': { codigo: 'PRODT-0011', descripcion: 'GLUP! NARANJA  CAJA X 6BOT X 2.0LTS' },
    'GLUP FRESH': { codigo: 'PRODT-0012', descripcion: 'GLUP! FRESH  CAJA X 6BOT X 2.0LTS' },
    'GLUP PONCHE': { codigo: 'PRODT-0048', descripcion: 'GLUP! PONCHE DE FRUTAS CAJA X 6BOT X 2LTS' },
    'GLUP MANZANA': { codigo: 'PRODT-0049', descripcion: 'GLUP! MANZANA VERDE CAJA X 6BOT X 2.0 LTS' },
    'GLUP CHICLE': { codigo: 'PRODT-0050', descripcion: 'GLUP! CHICLE BOMBA CAJA X 6BOT X 2LTS' },
    'GLUP MANZANA ROJA': { codigo: 'PRODT-0097', descripcion: 'GLUP! MAZANA ROJA CAJA X 6BOT X 2.0LTS' },
    'GLUP PIÑA PARCHITA': { codigo: 'PRODT-0098', descripcion: 'GLUP! PIÑA PARCHITA CAJA X 6BOT X 2.0LTS' },
  };

  const PRODT_POR_LINEA_SABOR: Record<string, Record<string, { codigo: string; descripcion: string }>> = {
    '1': PRODT_1A4_POR_SABOR,
    '2': PRODT_1A4_POR_SABOR,
    '3': PRODT_1A4_POR_SABOR,
    '4': PRODT_1A4_POR_SABOR,
    '5': {
      'JUSTY NARANJA': { codigo: 'PRODT-0014', descripcion: 'JUSTY NARANJA CAJA X 12BOT X 1.5LTS' },
      'JUSTY DURAZNO': { codigo: 'PRODT-0100', descripcion: 'JUSTY DURAZNO CAJA X 12BOT X 1.5LTS' },
      'JUSTY MANDARINA': { codigo: 'PRODT-0102', descripcion: 'JUSTY MANDARINA CAJA X 12BOT X 1.5LTS' },
      'JUSTY SANDIA': { codigo: 'PRODT-0101', descripcion: 'JUSTY SANDIA CAJA X 12BOT X 1.5LTS' },
      'JUSTY TAMARINDO': { codigo: 'PRODT-0103', descripcion: 'JUSTY TAMARINDO CAJA X 12BOT X 1.5LTS' },
      'VITA TEA DURAZNO': { codigo: 'PRODT-0026', descripcion: 'VITA TEA DURAZNO 1,5 LT' },
      'VITA TEA LIMON': { codigo: 'PRODT-0025', descripcion: 'VITA TEA LIMON 1,5 LT' },
      'JUSTY PERA': { codigo: 'PRODT-0115', descripcion: 'JUSTY PERA CAJA X 12BOT X 1.5LTS' },
      'JUSTY MANZANA': { codigo: 'PRODT-0116', descripcion: 'JUSTY MANZANA CAJA X 12BOT X 1.5LTS' },
    },
    '6': {
      'GLUP COLA': { codigo: 'PRODT-0092', descripcion: 'GLUP! COLA NEGRA CAJA X 15 BOT X 0.400LTS' },
      'GLUP UVA': { codigo: 'PRODT-0093', descripcion: 'GLUP! UVA  CAJA X 15BOT X 0.400LTS' },
      'GLUP KOLITA': { codigo: 'PRODT-0094', descripcion: 'GLUP! KOLITA  CAJA X 15BOT X 0.400LTS' },
      'GLUP FRESH': { codigo: 'PRODT-0095', descripcion: 'GLUP! FRESH CAJA X 15BOT X 0.400LTS' },
      'GLUP MANZANA': { codigo: 'PRODT-0096', descripcion: 'GLUP! MANZANA VERDE CAJA X 15BOT X 0.400LTS' },
      'GLUP PIÑA': { codigo: 'PRODT-0108', descripcion: 'GLUP! PIÑA CAJA X 15BOT X 0.400LTS' },
      'GLUP NARANJA': { codigo: 'PRODT-0109', descripcion: 'GLUP! NARANJA CAJA X 15BOT X 0.400LTS' },
      'GLUP PIÑA PARCHITA': { codigo: 'PRODT-0110', descripcion: 'GLUP! PIÑA PARCHITA CAJA X 15BOT X 0.400LTS' },
      'GLUP MANZANA ROJA': { codigo: 'PRODT-0111', descripcion: 'GLUP! MANZANA ROJA CAJA X 15BOT X 0.400LTS' },
    },
    '7': {
      'GLUP COLA': { codigo: 'PRODT-0082', descripcion: 'GLUP! COLA NEGRA CAJA X 12BOT X 1LTS' },
      'GLUP UVA': { codigo: 'PRODT-0084', descripcion: 'GLUP! UVA  CAJA X 12BOT X 1.0LTS' },
      'GLUP FRESH': { codigo: 'PRODT-0086', descripcion: 'GLUP! FRESH CAJA X 12BOT X 1.0LTS' },
      'GLUP KOLITA': { codigo: 'PRODT-0088', descripcion: 'GLUP! KOLITA  CAJA X 12BOT X 1.0LTS' },
      'GLUP MANZANA': { codigo: 'PRODT-0090', descripcion: 'GLUP! MANZANA VERDE CAJA X 12BOT X 1.0LTS' },
      'GLUP PIÑA': { codigo: 'PRODT-0104', descripcion: 'GLUP! PIÑA CAJA X 12BOT X 1.0LTS' },
      'GLUP NARANJA': { codigo: 'PRODT-0105', descripcion: 'GLUP! NARANJA CAJA X 12BOT X 1.0LTS' },
      'GLUP PIÑA PARCHITA': { codigo: 'PRODT-0106', descripcion: 'GLUP! PIÑA PARCHITA CAJA X 12BOT X 1.0LTS' },
      'GLUP MANZANA ROJA': { codigo: 'PRODT-0107', descripcion: 'GLUP! MANZANA ROJA CAJA X 12BOT X 1.0LTS' },
    },
  };

  // Llenado automático de las filas de la segunda tabla según línea y sabor seleccionados.
  useEffect(() => {
    const saborResuelto = resolveSabor(ordenSaborSeleccionado);
    // "Jarabe T" no aplica para la línea 5
    const datosJarabe = ordenLineaSeleccionada === '5'
      ? { codigo: '', descripcion: '' }
      : (JARABE_T_POR_SABOR[saborResuelto] || { codigo: '', descripcion: '' });
    const datosJarabe10 = JARABE_10_POR_SABOR[saborResuelto] || { codigo: '', descripcion: '' };
    const datosBebida = (ordenLineaSeleccionada === '5' && !(saborResuelto.startsWith('JUSTY') || saborResuelto.startsWith('VITA TEA')))
      ? { codigo: '', descripcion: '' }
      : (BEBIDA_POR_SABOR[saborResuelto] || { codigo: '', descripcion: '' });
    const datosEnv = ENV_POR_LINEA_SABOR[ordenLineaSeleccionada]?.[saborResuelto] || { codigo: '', descripcion: '' };
    const datosEtq = ETQ_POR_LINEA_SABOR[ordenLineaSeleccionada]?.[saborResuelto] || { codigo: '', descripcion: '' };
    const datosCaj = CAJ_POR_LINEA_SABOR[ordenLineaSeleccionada]?.[saborResuelto] || { codigo: '', descripcion: '' };
    const datosProdt = PRODT_POR_LINEA_SABOR[ordenLineaSeleccionada]?.[saborResuelto] || { codigo: '', descripcion: '' };
    setOrdenComponentes(prev => ({
      ...prev,
      'Jarabe T': { codigo: datosJarabe.codigo, descripcion: datosJarabe.descripcion },
      'Jarabe 10%': { codigo: datosJarabe10.codigo, descripcion: datosJarabe10.descripcion },
      'Bebida': { codigo: datosBebida.codigo, descripcion: datosBebida.descripcion },
      'Env': { codigo: datosEnv.codigo, descripcion: datosEnv.descripcion },
      'Etq': { codigo: datosEtq.codigo, descripcion: datosEtq.descripcion },
      'Caj': { codigo: datosCaj.codigo, descripcion: datosCaj.descripcion },
      'Prodt': { codigo: datosProdt.codigo, descripcion: datosProdt.descripcion },
    }));
  }, [ordenSaborSeleccionado, ordenLineaSeleccionada]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('selected-fecha-prodt-semanal');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed) {
          setSelectedFechaProdtSemanal(new Date(parsed));
          return;
        }
      }
    } catch (e) {
      console.error('Error cargando fecha de PRODT SEMANAL desde localStorage', e);
    } finally {
      setFechaProdtSemanalInicializada(true);
    }
  }, []);

  useEffect(() => {
    if (!fechaProdtSemanalInicializada || typeof window === 'undefined') return;
    try {
      if (selectedFechaProdtSemanal) {
        localStorage.setItem('selected-fecha-prodt-semanal', JSON.stringify(selectedFechaProdtSemanal));
      } else {
        localStorage.removeItem('selected-fecha-prodt-semanal');
      }
    } catch (e) {
      console.error('Error guardando fecha de PRODT SEMANAL en localStorage', e);
    }
  }, [selectedFechaProdtSemanal, fechaProdtSemanalInicializada]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('selected-fecha-dia-a-dia');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed) {
          setFechaDiaADia(new Date(parsed));
          return;
        }
      }
    } catch (e) {
      console.error('Error cargando fecha de DÍA A DÍA desde localStorage', e);
    } finally {
      setFechaDiaADiaInicializada(true);
    }
  }, []);

  useEffect(() => {
    if (!fechaDiaADiaInicializada || typeof window === 'undefined') return;
    try {
      if (fechaDiaADia) {
        localStorage.setItem('selected-fecha-dia-a-dia', JSON.stringify(fechaDiaADia));
      } else {
        localStorage.removeItem('selected-fecha-dia-a-dia');
      }
    } catch (e) {
      console.error('Error guardando fecha de DÍA A DÍA en localStorage', e);
    }
  }, [fechaDiaADia, fechaDiaADiaInicializada]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('selected-fecha-seguimiento');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed) {
          setSelectedFechaSeguimiento(new Date(parsed));
          return;
        }
      }
    } catch (e) {
      console.error('Error cargando fecha de SEGUIMIENTO desde localStorage', e);
    } finally {
      setFechaSeguimientoInicializada(true);
    }
  }, []);

  useEffect(() => {
    if (!fechaSeguimientoInicializada || typeof window === 'undefined') return;
    try {
      if (selectedFechaSeguimiento) {
        localStorage.setItem('selected-fecha-seguimiento', JSON.stringify(selectedFechaSeguimiento));
      } else {
        localStorage.removeItem('selected-fecha-seguimiento');
      }
    } catch (e) {
      console.error('Error guardando fecha de SEGUIMIENTO en localStorage', e);
    }
  }, [selectedFechaSeguimiento, fechaSeguimientoInicializada]);
  const [tablaDiaADIAEdits, setTablaDiaADIAEdits] = useState<Record<string, Record<number, number>>>({});
  const [tablaDiaADia, setTablaDiaADia] = useState<Record<string, Record<number, number>>>({});
  const [tablaTurnoEdits, setTablaTurnoEdits] = useState<Record<string, Record<string, Record<number, number>>>>({});
  const [tablaProdtSemanalEdits, setTablaProdtSemanalEdits] = useState<Record<string, Record<number, number>>>({});
  const [tablaResumenMensualEdits, setTablaResumenMensualEdits] = useState<Record<string, Record<number, number>>>({});
  const { ordenes, setOrdenes, eliminarOrden, eliminarDia, saveError: ordenesSaveError, retrySave: retryOrdenesSave } = useOrdenesSap();
  const { getAutoOverrides, data: dataManual } = useSeguimientoResumenOptimizado();

  const autoOverridesFlat = useMemo(() => {
    const out: Record<string, { cajasPlanificadas?: number; producto?: string; jarabeReal?: number; ubb?: number; pnc?: number }> = {};
    for (let n = 1; n <= 7; n++) {
      const key = `linea-${n}` as any;
      Object.entries(getAutoOverrides(key) || {}).forEach(([id, ov]) => {
        out[id] = { 
          cajasPlanificadas: (ov as any).cajasPlanificadas, 
          producto: (ov as any).producto,
          jarabeReal: (ov as any).jarabeReal,
          ubb: (ov as any).ubb,
          pnc: (ov as any).pnc,
        };
      });
    }
    if (typeof window !== 'undefined') {
      const sample = Object.entries(out).slice(0, 3).map(([id, ov]) => ({ id, jarabeReal: ov.jarabeReal }));
      console.log('[DEBUG] autoOverridesFlat sample', sample);
    }
    return out;
  }, [getAutoOverrides]);

  const tablaTurnoDiurnoAuto = useMemo(() => {
    const tabla: Record<string, Record<number, number>> = {};
    PRODUCT_LIST.forEach(sabor => {
      tabla[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
    });
    if (!fechaDiaADia) return tabla;
    const fechaStr = format(fechaDiaADia, 'yyyy-MM-dd');
    ordenes.forEach(orden => {
      orden.dias.forEach(dia => {
        if (dia.fechaInicio !== fechaStr) return;
        const valor = (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0);
        tabla[orden.sabor][orden.linea] = (tabla[orden.sabor][orden.linea] || 0) + valor;
      });
    });
    return tabla;
  }, [fechaDiaADia, ordenes]);

  const tablaTurnoNocturnoAuto = useMemo(() => {
    const tabla: Record<string, Record<number, number>> = {};
    PRODUCT_LIST.forEach(sabor => {
      tabla[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
    });
    if (!fechaDiaADia) return tabla;
    const fechaStr = format(fechaDiaADia, 'yyyy-MM-dd');
    ordenes.forEach(orden => {
      orden.dias.forEach(dia => {
        if (dia.fechaInicio !== fechaStr) return;
        const valor = Number(dia.cajas4) || 0;
        tabla[orden.sabor][orden.linea] = (tabla[orden.sabor][orden.linea] || 0) + valor;
      });
    });
    return tabla;
  }, [fechaDiaADia, ordenes]);

  const prodtSemanalTabla = useMemo(() => {
    const tabla: Record<string, Record<number, number>> = {};
    PRODUCT_LIST.forEach(sabor => {
      tabla[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0 };
    });
    if (!selectedFechaProdtSemanal) return tabla;
    const semana = getISOWeek(selectedFechaProdtSemanal);
    const mes = selectedFechaProdtSemanal.getMonth();
    const anio = selectedFechaProdtSemanal.getFullYear();
    ordenes.forEach(orden => {
      if (orden.semana !== semana) return;
      orden.dias.forEach(dia => {
        const d = new Date(dia.fechaInicio + 'T12:00:00');
        if (isNaN(d.getTime())) return;
        if (d.getMonth() !== mes || d.getFullYear() !== anio) return;
        const total = (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0) + (Number(dia.cajas4) || 0);
        tabla[orden.sabor][orden.linea] = (tabla[orden.sabor][orden.linea] || 0) + total;
      });
    });
    return tabla;
  }, [selectedFechaProdtSemanal, ordenes]);

  const resumenMensualTabla = useMemo(() => {
    const tabla: Record<string, Record<number, number>> = {};
    PRODUCT_LIST.forEach(sabor => {
      tabla[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0 };
    });
    if (!selectedFecha) return tabla;
    const mes = selectedFecha.getMonth();
    const anio = selectedFecha.getFullYear();
    ordenes.forEach(orden => {
      orden.dias.forEach(dia => {
        const d = new Date(dia.fechaInicio + 'T12:00:00');
        if (isNaN(d.getTime())) return;
        if (d.getMonth() !== mes || d.getFullYear() !== anio) return;
        const total = (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0) + (Number(dia.cajas4) || 0);
        tabla[orden.sabor][orden.linea] = (tabla[orden.sabor][orden.linea] || 0) + total;
      });
    });
    return tabla;
  }, [selectedFecha, ordenes]);

  const resumenMensualPorSabor = useMemo(() => {
    const mes = selectedFecha ? selectedFecha.getMonth() : null;
    const anio = selectedFecha ? selectedFecha.getFullYear() : null;
    const filas = combinarFilasResumenMensual(mes, anio, ordenes, autoOverridesFlat, dataManual || []);
    const requerido: Record<string, number> = {};
    const real: Record<string, number> = {};
    filas.forEach(f => {
      if (f.jarabeReal > 0) {
        requerido[f.sabor] = (requerido[f.sabor] || 0) + f.jarabeRequerido;
      }
      real[f.sabor] = (real[f.sabor] || 0) + f.jarabeReal;
    });
    return PRODUCT_LIST.map(sabor => {
      const req = requerido[sabor] || 0;
      const realVal = real[sabor] || 0;
      const diff = realVal - req;
      const pct = req > 0 ? (diff / req) * 100 : 0;
      return { sabor, requerido: req, real: realVal, diff, pct };
    });
  }, [selectedFecha, ordenes, autoOverridesFlat, dataManual]);

  const resumenMensualSeguimiento = useMemo(() => {
    const mes = seguimientoResumenMes;
    const anio = seguimientoResumenAnio;
    if (!mes || !anio) return { items: [], total: { sabor: 'TOTAL', requerido: 0, real: 0, diff: 0, pct: 0 } };
    const filas = combinarFilasResumenMensual(mes, anio, ordenes, autoOverridesFlat, dataManual || []);
    const requerido: Record<string, number> = {};
    const real: Record<string, number> = {};
    filas.forEach(f => {
      if (f.jarabeReal > 0) {
        requerido[f.sabor] = (requerido[f.sabor] || 0) + f.jarabeRequerido;
      }
      real[f.sabor] = (real[f.sabor] || 0) + f.jarabeReal;
    });
    const items = PRODUCT_LIST.map(sabor => {
      const req = requerido[sabor] || 0;
      const realVal = real[sabor] || 0;
      const diff = realVal - req;
      const pct = req > 0 ? (diff / req) * 100 : 0;
      return { sabor, requerido: req, real: realVal, diff, pct };
    }).filter(item => item.requerido > 0 || item.real > 0);
    const total = items.reduce((acc, item) => {
      acc.requerido += item.requerido;
      acc.real += item.real;
      acc.diff += item.diff;
      return acc;
    }, { sabor: 'TOTAL', requerido: 0, real: 0, diff: 0, pct: 0 });
    total.pct = total.requerido > 0 ? (total.diff / total.requerido) * 100 : 0;
    return { items, total };
  }, [seguimientoResumenMes, seguimientoResumenAnio, ordenes, autoOverridesFlat, dataManual]);

  const pctParetoData = useMemo(() => {
    const sorted = resumenMensualSeguimiento.items
      .slice()
      .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
    const totalAbs = sorted.reduce((sum, item) => sum + Math.abs(item.pct), 0);
    let cumulative = 0;
    return sorted.map(item => {
      cumulative += Math.abs(item.pct);
      return {
        sabor: item.sabor,
        pct: item.pct,
        cumPct: totalAbs > 0 ? (cumulative / totalAbs) * 100 : 0,
      };
    });
  }, [resumenMensualSeguimiento.items]);

  const resumenMensualSeguimientoPorLineas = useMemo(() => {
    const mes = seguimientoResumenMes;
    const anio = seguimientoResumenAnio;
    if (!mes || !anio) return { items: [], total: { linea: 'Total general', requerido: 0, real: 0, diff: 0, pct: 0 } };
    const filas = combinarFilasResumenMensual(mes, anio, ordenes, autoOverridesFlat, dataManual || []);
    const requerido: Record<number, number> = {};
    const real: Record<number, number> = {};
    filas.forEach(f => {
      const linea = f.linea || 0;
      if (f.jarabeReal > 0) {
        requerido[linea] = (requerido[linea] || 0) + f.jarabeRequerido;
      }
      real[linea] = (real[linea] || 0) + f.jarabeReal;
    });
    const items = [1, 2, 3, 4, 5, 6, 7].map(num => {
      const req = requerido[num] || 0;
      const realVal = real[num] || 0;
      const diff = realVal - req;
      const pct = req > 0 ? (diff / req) * 100 : 0;
      return { linea: num, requerido: req, real: realVal, diff, pct };
    });
    const total = items.reduce((acc, item) => {
      acc.requerido += item.requerido;
      acc.real += item.real;
      acc.diff += item.diff;
      return acc;
    }, { linea: 'Total general' as const, requerido: 0, real: 0, diff: 0, pct: 0 });
    total.pct = total.requerido > 0 ? (total.diff / total.requerido) * 100 : 0;
    return { items, total };
  }, [seguimientoResumenMes, seguimientoResumenAnio, ordenes, autoOverridesFlat, dataManual]);

  const pctParetoDataLineas = useMemo(() => {
    const sorted = resumenMensualSeguimientoPorLineas.items
      .slice()
      .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
    const totalAbs = sorted.reduce((sum, item) => sum + Math.abs(item.pct), 0);
    let cumulative = 0;
    return sorted.map(item => {
      cumulative += Math.abs(item.pct);
      return {
        linea: `L${item.linea}`,
        pct: item.pct,
        cumPct: totalAbs > 0 ? (cumulative / totalAbs) * 100 : 0,
      };
    });
  }, [resumenMensualSeguimientoPorLineas.items]);

  const resumenMensualSeguimientoPorSaborLinea = useMemo(() => {
    const mes = seguimientoResumenMes;
    const anio = seguimientoResumenAnio;
    if (!mes || !anio) return { items: [], total: { sabor: `TOTAL L${seguimientoResumenLinea}`, requerido: 0, real: 0, diff: 0, pct: 0 } };

    const filas = combinarFilasResumenMensual(mes, anio, ordenes, autoOverridesFlat, dataManual || [])
      .filter((fila) => fila.linea === seguimientoResumenLinea);
    const requerido: Record<string, number> = {};
    const real: Record<string, number> = {};
    filas.forEach((fila) => {
      if (fila.jarabeReal > 0) {
        requerido[fila.sabor] = (requerido[fila.sabor] || 0) + fila.jarabeRequerido;
      }
      real[fila.sabor] = (real[fila.sabor] || 0) + fila.jarabeReal;
    });

    const items = PRODUCT_LIST.map((sabor) => {
      const req = requerido[sabor] || 0;
      const realVal = real[sabor] || 0;
      const diff = realVal - req;
      const pct = req > 0 ? (diff / req) * 100 : 0;
      return { sabor, requerido: req, real: realVal, diff, pct };
    }).filter((item) => item.requerido > 0 || item.real > 0);

    const total = items.reduce((acc, item) => {
      acc.requerido += item.requerido;
      acc.real += item.real;
      acc.diff += item.diff;
      return acc;
    }, { sabor: `TOTAL L${seguimientoResumenLinea}`, requerido: 0, real: 0, diff: 0, pct: 0 });
    total.pct = total.requerido > 0 ? (total.diff / total.requerido) * 100 : 0;
    return { items, total };
  }, [seguimientoResumenMes, seguimientoResumenAnio, seguimientoResumenLinea, ordenes, autoOverridesFlat, dataManual]);

  const pctParetoDataPorLinea = useMemo(() => {
    const sorted = resumenMensualSeguimientoPorSaborLinea.items
      .slice()
      .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
    const totalAbs = sorted.reduce((sum, item) => sum + Math.abs(item.pct), 0);
    let cumulative = 0;
    return sorted.map((item) => {
      cumulative += Math.abs(item.pct);
      return {
        sabor: item.sabor,
        pct: item.pct,
        cumPct: totalAbs > 0 ? (cumulative / totalAbs) * 100 : 0,
      };
    });
  }, [resumenMensualSeguimientoPorSaborLinea.items]);

  const rendimientoAzucar = useMemo(() => {
    const mes = seguimientoResumenMes;
    const anio = seguimientoResumenAnio;
    const items: Array<{ sabor: string; requerido: number; real: number; diferencia: number; azucar: number | null }> = [];
    if (!mes || !anio) return { items, total: { requerido: 0, real: 0, diferencia: 0, azucar: 0 } };

    const porSabor: Record<string, { requerido: number; real: number; azucar: number | null }> = {};
    const filas = combinarFilasResumenMensual(mes, anio, ordenes, autoOverridesFlat, dataManual || []);
    filas.forEach((fila) => {
      const resumen = porSabor[fila.sabor] || { requerido: 0, real: 0, azucar: 0 };
      const requerido = fila.jarabeReal > 0 ? fila.jarabeRequerido : 0;
      const real = Number(fila.jarabeReal) || 0;
      const diferencia = real - requerido;
      const factor = FACTORES_RENDIMIENTO_AZUCAR[fila.sabor];
      resumen.requerido += requerido;
      resumen.real += real;
      if (factor && resumen.azucar !== null) {
        resumen.azucar += diferencia * factor.jarabeS * factor.azucar;
      } else {
        resumen.azucar = null;
      }
      porSabor[fila.sabor] = resumen;
    });

    PRODUCT_LIST.forEach((sabor) => {
      const resumen = porSabor[sabor];
      if (!resumen || (resumen.requerido === 0 && resumen.real === 0)) return;
      items.push({
        sabor,
        requerido: resumen.requerido,
        real: resumen.real,
        diferencia: resumen.real - resumen.requerido,
        azucar: resumen.azucar,
      });
    });

    const total = items.reduce((acc, item) => {
      acc.requerido += item.requerido;
      acc.real += item.real;
      acc.diferencia += item.diferencia;
      if (item.azucar !== null) acc.azucar += item.azucar;
      return acc;
    }, { requerido: 0, real: 0, diferencia: 0, azucar: 0 });
    return { items, total };
  }, [seguimientoResumenMes, seguimientoResumenAnio, ordenes, autoOverridesFlat, dataManual]);

  const rendimientoAzucarPorSabor = useMemo(() => {
    let acumulado = 0;
    return rendimientoAzucar.items
      .filter((item) => item.azucar !== null)
      .map((item) => ({ sabor: item.sabor, azucar: item.azucar as number }))
      .sort((a, b) => Math.abs(b.azucar) - Math.abs(a.azucar))
      .map((item) => {
        acumulado += item.azucar;
        return { ...item, acumulado };
      });
  }, [rendimientoAzucar.items]);

  const tablaDiaADIAAuto = useMemo(() => {
    const tabla: Record<string, Record<number, number>> = {};

    if (!fechaDiaADia) {
      PRODUCT_LIST.forEach(sabor => {
        tabla[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
      });
      return tabla;
    }

    PRODUCT_LIST.forEach(sabor => {
      tabla[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
    });

    ordenes.forEach(orden => {
      orden.dias.forEach(dia => {
        if (dia.fechaInicio !== format(fechaDiaADia, 'yyyy-MM-dd')) return;
        const total = (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0) + (Number(dia.cajas4) || 0);
        tabla[orden.sabor][orden.linea] = (tabla[orden.sabor][orden.linea] || 0) + total;
      });
    });

    return tabla;
  }, [fechaDiaADia, ordenes]);

  useEffect(() => {
    setTablaDiaADia(tablaDiaADIAAuto);
  }, [tablaDiaADIAAuto]);


  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ordenes));
    } catch (e) {
      console.error('Error guardando órdenes SAP en localStorage', e);
    }
  }, [ordenes]);

  const ordenesPorLinea = useMemo(() => {
    if (!activeLinea) return [];
    const base = ordenes.filter(o => o.linea === activeLinea);
    if (!selectedFecha) return base;
    const semanaSeleccionada = getISOWeek(selectedFecha);
    const mesSeleccionado = selectedFecha.getMonth();
    const anioSeleccionado = selectedFecha.getFullYear();
    return base.filter(o => {
      if (o.semana !== semanaSeleccionada) return false;
      return (o.dias || []).some(dia => {
        const d = new Date(dia.fechaInicio + 'T12:00:00');
        if (isNaN(d.getTime())) return false;
        return d.getMonth() === mesSeleccionado && d.getFullYear() === anioSeleccionado;
      });
    });
  }, [ordenes, activeLinea, selectedFecha]);

  const semanasDisponibles = useMemo(() => {
    const set = new Set<number>();
    ordenes.forEach(o => {
      const fecha = o.dias[0]?.fechaInicio;
      if (fecha) {
        const d = new Date(fecha + 'T12:00:00');
        if (!isNaN(d.getTime())) {
          set.add(getISOWeek(d));
        }
      }
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [ordenes]);

  const openNuevaOrden = (linea: number) => {
    setDialogLinea(linea);
    setSabor('');
    setOrdenNumero('');
    setFechaInicio('');
    setIsDialogOpen(true);
  };

  const handleCreate = () => {
    if (!sabor || !ordenNumero || !fechaInicio) return;
    const fecha = new Date(fechaInicio + 'T12:00:00');
    const semana = getISOWeek(fecha);
    const nuevaOrden: OrdenSap = {
      id: `${activeLinea}-${Date.now()}`,
      linea: dialogLinea ?? activeLinea ?? 1,
      sabor,
      ordenNumero,
      semana,
      dias: [
        {
          fechaInicio,
          ticket1: '',
          cajas1: 0,
          ticket2: '',
          cajas2: 0,
          ticket3: '',
          cajas3: 0,
          ticket4: '',
          cajas4: 0,
        },
      ],
    };
    setOrdenes(prev => [...prev, nuevaOrden]);
    setIsDialogOpen(false);
  };

  const updateDia = (ordenId: string, diaIndex: number, field: string, value: string | number) => {
    setOrdenes(prev => prev.map(o => {
      if (o.id !== ordenId) return o;
      const updated = { ...o };
      updated.dias = [...updated.dias];
      updated.dias[diaIndex] = { ...updated.dias[diaIndex], [field]: value };
      return updated;
    }));
  };

  const updateOrderNumber = (ordenId: string, ordenNumero: string) => {
    setOrdenes(prev => prev.map(o => o.id === ordenId ? { ...o, ordenNumero } : o));
  };

  const agregarDia = (ordenId: string) => {
    setOrdenes(prev => prev.map(o => {
      if (o.id !== ordenId) return o;
      const lastFechaStr = o.dias.length > 0 ? o.dias[o.dias.length - 1].fechaInicio : format(new Date(), 'yyyy-MM-dd');
      const lastFecha = new Date(lastFechaStr + 'T12:00:00');
      const nextFecha = addDays(lastFecha, 1);
      const nextFechaStr = format(nextFecha, 'yyyy-MM-dd');
      return {
        ...o,
        dias: [...o.dias, {
          fechaInicio: nextFechaStr,
          ticket1: '',
          cajas1: 0,
          ticket2: '',
          cajas2: 0,
          ticket3: '',
          cajas3: 0,
          ticket4: '',
          cajas4: 0,
        }],
      };
    }));
  };

  const exportarPDF = async () => {
    const printArea = document.getElementById('ordenes-sap-export');
    if (!printArea) return;

    const overlay = document.createElement('div');
    overlay.id = 'ordenes-sap-print-area';
    overlay.innerHTML = printArea.innerHTML;

    const style = document.createElement('style');
    style.id = 'ordenes-sap-print-styles';
    style.textContent = `
      @media print {
        body > *:not(#ordenes-sap-print-area) { display: none !important; }
        #ordenes-sap-print-area {
          position: absolute !important;
          left: 0 !important;
          top: 0 !important;
          width: 100% !important;
          background: #ffffff !important;
          padding: 16px !important;
          display: grid !important;
          grid-template-columns: repeat(2, 1fr) !important;
          gap: 16px !important;
        }
        #ordenes-sap-print-area > * {
          break-inside: avoid;
          page-break-inside: avoid;
        }
      }
    `;

    document.head.appendChild(style);
    document.body.appendChild(overlay);

    const handleAfterPrint = () => {
      style.remove();
      overlay.remove();
      window.removeEventListener('afterprint', handleAfterPrint);
    };
    window.addEventListener('afterprint', handleAfterPrint);

    await new Promise((resolve) => setTimeout(resolve, 100));
    window.print();
  };

const exportarPDFdia = async () => {
    const fecha = fechaDiaADia || new Date();
    const diaNombre = format(fecha, 'eeee', { locale: dateLocale }).toUpperCase();
    const fechaStr = format(fecha, 'd/M/yyyy');
    const mes = format(fecha, 'MMMM', { locale: dateLocale }).toUpperCase();
    const fechaComparacion = format(fecha, 'yyyy-MM-dd');

    const lineas = [1, 2, 3, 4, 5, 6, 7];
    const headers = ['SABOR', ...lineas.map((n) => `Línea ${n}`), 'Totales'];
    const colWidths = [90, 22, 22, 22, 22, 22, 22, 22, 31];
    const headerHeight = 7;
    const rowHeight = 5.5;

    const tablaPDF: Record<string, Record<number, number>> = {};
    PRODUCT_LIST.forEach(sabor => {
      tablaPDF[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
    });

    if (fechaDiaADia) {
      (ordenes || []).forEach(orden => {
        (orden.dias || []).forEach(dia => {
          if (dia.fechaInicio !== fechaComparacion) return;
          const total = (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0) + (Number(dia.cajas4) || 0);
          tablaPDF[orden.sabor][orden.linea] = (tablaPDF[orden.sabor][orden.linea] || 0) + total;
        });
      });
    }

    const rows = PRODUCT_LIST.map((sabor) => {
      const valores = lineas.map((linea) => tablaPDF[sabor]?.[linea] || 0);
      const total = valores.reduce((a, b) => a + b, 0);
      return { sabor, valores, total };
    });

    const totales = lineas.map((linea) =>
      PRODUCT_LIST.reduce((sum, sabor) => sum + (tablaPDF[sabor]?.[linea] || 0), 0)
    );
    const totalGeneral = totales.reduce((a, b) => a + b, 0);

    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const marginX = 6;
    const marginY = 8;
    const logoWidth = 60;
    const logoHeight = 22;
    const tableWidth = colWidths.reduce((a, b) => a + b, 0);
    const startX = (pageWidth - tableWidth) / 2;
    const startY = 55;

    try {
      pdf.addImage('/logo-izquierdo.png', 'PNG', marginX, marginY, logoWidth, logoHeight);
      pdf.addImage('/logo-derecho.png', 'PNG', pageWidth - marginX - logoWidth, marginY, logoWidth, logoHeight);
    } catch (e) {
      console.warn('No se pudieron cargar los logos', e);
    }

    const titleY = marginY + logoHeight / 2 + 2;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Produccion diaria Por sabor y por linea', pageWidth / 2, titleY, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(11);
    pdf.text(`Dia ${diaNombre}`, pageWidth / 2, titleY + 7, { align: 'center' });
    pdf.text(`Fecha ${fechaStr}`, pageWidth / 2, titleY + 13, { align: 'center' });
    pdf.text(`Mes ${mes}`, pageWidth / 2, titleY + 19, { align: 'center' });

    let y = startY;
    let x = startX;
    pdf.setDrawColor(0, 0, 0);
    pdf.setLineWidth(0.15);

    const drawHeader = () => {
      pdf.setFillColor(234, 88, 12);
      pdf.rect(startX, y, tableWidth, headerHeight, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.setTextColor(255, 255, 255);
      let x = startX;
      headers.forEach((h, i) => {
        pdf.text(h, x + colWidths[i] / 2, y + 5.5, { align: 'center' });
        x += colWidths[i];
      });
    };

    const drawRowBorders = (rowY: number, height: number) => {
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.15);
      let cx = startX;
      for (let i = 0; i <= colWidths.length; i++) {
        pdf.line(cx, rowY, cx, rowY + height);
        cx += colWidths[i] || 0;
      }
      pdf.line(startX, rowY, startX + tableWidth, rowY);
      pdf.line(startX, rowY + height, startX + tableWidth, rowY + height);
    };

    drawHeader();
    drawRowBorders(y, headerHeight);

    y += headerHeight;
    rows.forEach((item, idx) => {
      if (y + rowHeight > pdf.internal.pageSize.getHeight() - marginY - 20) {
        pdf.addPage();
        y = marginY;
      }

      const isLight = idx % 2 === 1;
      pdf.setFillColor(isLight ? 255 : 255, isLight ? 242 : 255, isLight ? 230 : 255);
      pdf.rect(startX, y, tableWidth, rowHeight, 'F');
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(15, 23, 42);

      x = startX;
      pdf.text(item.sabor, x + colWidths[0] / 2, y + 4, { align: 'center' });
      x += colWidths[0];
      item.valores.forEach((val, i) => {
        pdf.text(String(val), x + colWidths[i + 1] / 2, y + 4, { align: 'center' });
        x += colWidths[i + 1];
      });
      pdf.text(String(item.total), x + colWidths[8] / 2, y + 4, { align: 'center' });
      drawRowBorders(y, rowHeight);
      y += rowHeight;
    });

    pdf.setFillColor(234, 88, 12);
    pdf.rect(startX, y, tableWidth, headerHeight, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(255, 255, 255);
    x = startX;
    pdf.text('Totales', x + colWidths[0] / 2, y + 5.5, { align: 'center' });
    x += colWidths[0];
    totales.forEach((val, i) => {
      pdf.text(String(val), x + colWidths[i + 1] / 2, y + 5.5, { align: 'center' });
      x += colWidths[i + 1];
    });
    pdf.text(String(totalGeneral), x + colWidths[8] / 2, y + 5.5, { align: 'center' });
    drawRowBorders(y, headerHeight);

    try {
      pdf.addImage('/firma.png', 'PNG', pageWidth - 50, y + headerHeight + 2, 40, 20);
    } catch (e) {
      console.warn('No se pudo cargar la firma', e);
    }

    const pdfNombre = `${format(fecha, 'd-M-yy')} ${diaNombre}.pdf`;
    pdf.save(pdfNombre);
  };

  const exportarPDFProdtSemanal = async () => {
    const fecha = selectedFechaProdtSemanal || new Date();
    const semana = getISOWeek(fecha);
    const fechaStr = format(fecha, 'd/M/yyyy');
    const mes = format(fecha, 'MMMM', { locale: dateLocale }).toUpperCase();

    const lineas = [1, 2, 3, 4, 5, 6, 7, 8];
    const headers = ['SABOR', ...lineas.map((n) => `LINEA ${n}`), 'TOTAL'];
    const colWidths = [75, 18, 18, 18, 18, 18, 18, 18, 18, 25];
    const headerHeight = 6;
    const rowHeight = 5;

    const tablaPDF: Record<string, Record<number, number>> = {};
    PRODUCT_LIST.forEach(sabor => {
      tablaPDF[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0 };
    });

    if (selectedFechaProdtSemanal) {
      const mesPDF = selectedFechaProdtSemanal.getMonth();
      const anioPDF = selectedFechaProdtSemanal.getFullYear();
      (ordenes || []).forEach(orden => {
        if (orden.semana !== semana) return;
        (orden.dias || []).forEach(dia => {
          const d = new Date(dia.fechaInicio + 'T12:00:00');
          if (isNaN(d.getTime())) return;
          if (d.getMonth() !== mesPDF || d.getFullYear() !== anioPDF) return;
          const total = (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0) + (Number(dia.cajas4) || 0);
          tablaPDF[orden.sabor][orden.linea] = (tablaPDF[orden.sabor][orden.linea] || 0) + total;
        });
      });
    }

    const rows = PRODUCT_LIST.map((sabor) => {
      const valores = lineas.map((linea) => tablaPDF[sabor]?.[linea] || 0);
      const total = valores.reduce((a, b) => a + b, 0);
      return { sabor, valores, total };
    });

    const totales = lineas.map((linea) =>
      PRODUCT_LIST.reduce((sum, sabor) => sum + (tablaPDF[sabor]?.[linea] || 0), 0)
    );
    const totalGeneral = totales.reduce((a, b) => a + b, 0);

    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const marginX = 10;
    const marginY = 8;
    const logoWidth = 60;
    const logoHeight = 22;
    const tableWidth = colWidths.reduce((a, b) => a + b, 0);
    const startX = (pageWidth - tableWidth) / 2;

    try {
      pdf.addImage('/logo-izquierdo.png', 'PNG', marginX, marginY, logoWidth, logoHeight);
      pdf.addImage('/logo-derecho.png', 'PNG', pageWidth - marginX - logoWidth, marginY, logoWidth, logoHeight);
    } catch (e) {
      console.warn('No se pudieron cargar los logos', e);
    }

    const titleY = marginY + logoHeight / 2 + 2;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`SEMANA ${semana} - ${mes}`, pageWidth / 2, titleY, { align: 'center' });

    let y = 45;
    let x = startX;
    pdf.setDrawColor(0, 0, 0);
    pdf.setLineWidth(0.15);

    const drawHeader = () => {
      pdf.setFillColor(30, 58, 138);
      pdf.rect(startX, y, tableWidth, headerHeight, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.setTextColor(255, 255, 255);
      let x = startX;
      headers.forEach((h, i) => {
        pdf.text(h, x + colWidths[i] / 2, y + 5.5, { align: 'center' });
        x += colWidths[i];
      });
    };

    const drawRowBorders = (rowY: number, height: number) => {
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.15);
      let cx = startX;
      for (let i = 0; i <= colWidths.length; i++) {
        pdf.line(cx, rowY, cx, rowY + height);
        cx += colWidths[i] || 0;
      }
      pdf.line(startX, rowY, startX + tableWidth, rowY);
      pdf.line(startX, rowY + height, startX + tableWidth, rowY + height);
    };

    drawHeader();
    drawRowBorders(y, headerHeight);

    y += headerHeight;
    rows.forEach((item, idx) => {
      if (y + rowHeight > pdf.internal.pageSize.getHeight() - marginY - 20) {
        pdf.addPage();
        y = marginY;
      }

      const isLight = idx % 2 === 1;
      pdf.setFillColor(isLight ? 219 : 255, isLight ? 234 : 255, isLight ? 254 : 255);
      pdf.rect(startX, y, tableWidth, rowHeight, 'F');
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(15, 23, 42);

      x = startX;
      pdf.text(item.sabor, x + colWidths[0] / 2, y + 4, { align: 'center' });
      x += colWidths[0];
      item.valores.forEach((val, i) => {
        pdf.text(String(val), x + colWidths[i + 1] / 2, y + 4, { align: 'center' });
        x += colWidths[i + 1];
      });
      pdf.text(String(item.total), x + colWidths[8] / 2, y + 4, { align: 'center' });
      drawRowBorders(y, rowHeight);
      y += rowHeight;
    });

    pdf.setFillColor(30, 58, 138);
    pdf.rect(startX, y, tableWidth, headerHeight, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(255, 255, 255);
    x = startX;
    pdf.text('TOTAL DE LA SEMANA', x + colWidths[0] / 2, y + 5.5, { align: 'center' });
    x += colWidths[0];
    totales.forEach((val, i) => {
      pdf.text(String(val), x + colWidths[i + 1] / 2, y + 5.5, { align: 'center' });
      x += colWidths[i + 1];
    });
    pdf.text(String(totalGeneral), x + colWidths[8] / 2, y + 5.5, { align: 'center' });
    drawRowBorders(y, headerHeight);

    y += headerHeight + 5;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`TOTAL SEMANA ${totalGeneral}`, startX + 20, y, { align: 'left' });

    const pdfNombre = `SEMANA ${semana}.pdf`;
    pdf.save(pdfNombre);
  };

  const exportarPDFResumenMensual = async () => {
    const fecha = selectedFecha || new Date();
    const mes = format(fecha, 'MMMM', { locale: dateLocale }).toUpperCase();
    const anio = fecha.getFullYear();

    const lineas = [1, 2, 3, 4, 5, 6, 7, 8];
    const headers = ['SABOR', 'LINEA 1', 'LINEA 2', 'LINEA 3', 'LINEA 4', 'Total 2L', 'LINEA 5', 'LINEA 6', 'LINEA 7', 'LINEA 8', 'TOTAL'];
    const colWidths = [60, 18, 18, 18, 18, 20, 18, 18, 18, 18, 22];
    const headerHeight = 6;
    const rowHeight = 5;

    const rows = PRODUCT_LIST.map((sabor) => {
      const l1 = tablaResumenMensualEdits[sabor]?.[1] ?? (resumenMensualTabla[sabor]?.[1] || 0);
      const l2 = tablaResumenMensualEdits[sabor]?.[2] ?? (resumenMensualTabla[sabor]?.[2] || 0);
      const l3 = tablaResumenMensualEdits[sabor]?.[3] ?? (resumenMensualTabla[sabor]?.[3] || 0);
      const l4 = tablaResumenMensualEdits[sabor]?.[4] ?? (resumenMensualTabla[sabor]?.[4] || 0);
      const l5 = tablaResumenMensualEdits[sabor]?.[5] ?? (resumenMensualTabla[sabor]?.[5] || 0);
      const l6 = tablaResumenMensualEdits[sabor]?.[6] ?? (resumenMensualTabla[sabor]?.[6] || 0);
      const l7 = tablaResumenMensualEdits[sabor]?.[7] ?? (resumenMensualTabla[sabor]?.[7] || 0);
      const l8 = tablaResumenMensualEdits[sabor]?.[8] ?? (resumenMensualTabla[sabor]?.[8] || 0);
      const valores = [l1, l2, l3, l4, l5, l6, l7, l8];
      const total2L = l1 + l2 + l3 + l4;
      const total = total2L + l5 + l6 + l7 + l8;
      return { sabor, valores, total2L, total };
    });

    const totales = lineas.map((linea) =>
      PRODUCT_LIST.reduce((sum, sabor) => {
        const val = tablaResumenMensualEdits[sabor]?.[linea] ?? (resumenMensualTabla[sabor]?.[linea] || 0);
        return sum + val;
      }, 0)
    );
    const totalGeneral = totales.reduce((a, b) => a + b, 0);
    const total2LGeneral = totales.slice(0, 4).reduce((a, b) => a + b, 0);

    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const marginX = 10;
    const marginY = 8;
    const logoWidth = 60;
    const logoHeight = 22;
    const tableWidth = colWidths.reduce((a, b) => a + b, 0);
    const startX = (pageWidth - tableWidth) / 2;

    try {
      pdf.addImage('/logo-izquierdo.png', 'PNG', marginX, marginY, logoWidth, logoHeight);
      pdf.addImage('/logo-derecho.png', 'PNG', pageWidth - marginX - logoWidth, marginY, logoWidth, logoHeight);
    } catch (e) {
      console.warn('No se pudieron cargar los logos', e);
    }

    const titleY = marginY + logoHeight / 2 + 2;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Resumen Produccion mensual', pageWidth / 2, titleY, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(11);
    pdf.text(`Mes ${mes}`, pageWidth / 2, titleY + 7, { align: 'center' });

    let y = 45;
    let x = startX;
    pdf.setDrawColor(0, 0, 0);
    pdf.setLineWidth(0.15);

    const drawHeader = () => {
      pdf.setFillColor(15, 23, 42);
      pdf.rect(startX, y, tableWidth, headerHeight, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(255, 255, 255);
      let x = startX;
      headers.forEach((h, i) => {
        pdf.text(h, x + colWidths[i] / 2, y + 4, { align: 'center' });
        x += colWidths[i];
      });
    };

    const drawRowBorders = (rowY: number, height: number) => {
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.15);
      let cx = startX;
      for (let i = 0; i <= colWidths.length; i++) {
        pdf.line(cx, rowY, cx, rowY + height);
        cx += colWidths[i] || 0;
      }
      pdf.line(startX, rowY, startX + tableWidth, rowY);
      pdf.line(startX, rowY + height, startX + tableWidth, rowY + height);
    };

    drawHeader();
    drawRowBorders(y, headerHeight);

    y += headerHeight;
    rows.forEach((item, idx) => {
      if (y + rowHeight > pdf.internal.pageSize.getHeight() - marginY - 20) {
        pdf.addPage();
        y = marginY;
      }

      const isLight = idx % 2 === 1;
      pdf.setFillColor(isLight ? 240 : 255, isLight ? 248 : 255, isLight ? 255 : 255);
      pdf.rect(startX, y, tableWidth, rowHeight, 'F');
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(15, 23, 42);

      x = startX;
      pdf.text(item.sabor, x + colWidths[0] / 2, y + 3.8, { align: 'center' });
      x += colWidths[0];
      for (let i = 0; i < 4; i++) {
        pdf.text(String(item.valores[i]), x + colWidths[i + 1] / 2, y + 3.8, { align: 'center' });
        x += colWidths[i + 1];
      }
      pdf.text(String(item.total2L), x + colWidths[5] / 2, y + 3.8, { align: 'center' });
      x += colWidths[5];
      for (let i = 0; i < 4; i++) {
        pdf.text(String(item.valores[i + 4]), x + colWidths[i + 6] / 2, y + 3.8, { align: 'center' });
        x += colWidths[i + 6];
      }
      pdf.text(String(item.total), x + colWidths[10] / 2, y + 3.8, { align: 'center' });
      drawRowBorders(y, rowHeight);
      y += rowHeight;
    });

    pdf.setFillColor(15, 23, 42);
    pdf.rect(startX, y, tableWidth, headerHeight, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(255, 255, 255);
    x = startX;
    pdf.text('TOTAL POR LINEA', x + colWidths[0] / 2, y + 4, { align: 'center' });
    x += colWidths[0];
    for (let i = 0; i < 4; i++) {
      pdf.text(String(totales[i]), x + colWidths[i + 1] / 2, y + 4, { align: 'center' });
      x += colWidths[i + 1];
    }
    pdf.text(String(total2LGeneral), x + colWidths[5] / 2, y + 4, { align: 'center' });
    x += colWidths[5];
    for (let i = 0; i < 4; i++) {
      pdf.text(String(totales[i + 4]), x + colWidths[i + 6] / 2, y + 4, { align: 'center' });
      x += colWidths[i + 6];
    }
    pdf.text(String(totalGeneral), x + colWidths[10] / 2, y + 4, { align: 'center' });
    drawRowBorders(y, headerHeight);

    y += headerHeight + 5;
    try {
      pdf.addImage('/firma.png', 'PNG', pageWidth - 50, y, 40, 20);
    } catch (e) {
      console.warn('No se pudo cargar la firma', e);
    }

     const pdfNombre = `Resumen Produccion ${mes} ${anio}.pdf`;
     pdf.save(pdfNombre);
   };

    const exportarPDFResumenSeguimientoSabor = async (
      resumen = resumenMensualSeguimiento,
      linea?: number
    ) => {
     const mes = seguimientoResumenMes;
     const anio = seguimientoResumenAnio;
     const fechaLabel = mes && anio ? `${format(new Date(anio, mes - 1, 1), 'MMMM', { locale: dateLocale }).toUpperCase()} ${anio}` : 'SIN MES';
     const items = resumen.items.slice();
     if (!items.length) return;

     const headers = ['SABOR', 'JARABE REQUERIDO', 'JARABE REAL', 'DIFERENCIA', 'PORCENTAJE'];
     const colWidths = [90, 45, 45, 40, 40];
     const headerHeight = 6;
     const rowHeight = 4.6;

     const pageWidth = 210;
     const pageHeight = 297;
     const marginX = 15;
     const marginY = 18;
     const tableWidth = colWidths.reduce((a, b) => a + b, 0);
     const startX = (pageWidth - tableWidth) / 2;

     const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
     pdf.setFont('helvetica', 'bold');
     pdf.setFontSize(11);
     pdf.setTextColor(15, 23, 42);
     pdf.text(
       linea ? `Resumen Seguimiento Mensual por Sabor - Línea ${linea}` : 'Resumen Seguimiento Mensual por Sabor',
       pageWidth / 2,
       marginY - 6,
       { align: 'center' }
     );

     let y = marginY;
     pdf.setDrawColor(0, 0, 0);
     pdf.setLineWidth(0.15);

     const drawHeader = () => {
       pdf.setFillColor(15, 23, 42);
       pdf.rect(startX, y, tableWidth, headerHeight, 'F');
       pdf.setFont('helvetica', 'bold');
       pdf.setFontSize(8);
       pdf.setTextColor(255, 255, 255);
       let x = startX;
       headers.forEach((h, i) => {
         pdf.text(h, x + colWidths[i] / 2, y + 4, { align: 'center' });
         x += colWidths[i];
       });
     };

     const drawRowBorders = (rowY: number, height: number) => {
       pdf.setDrawColor(0, 0, 0);
       pdf.setLineWidth(0.15);
       let cx = startX;
       for (let i = 0; i <= colWidths.length; i++) {
         pdf.line(cx, rowY, cx, rowY + height);
         cx += colWidths[i] || 0;
       }
       pdf.line(startX, rowY, startX + tableWidth, rowY);
       pdf.line(startX, rowY + height, startX + tableWidth, rowY + height);
     };

     drawHeader();
     drawRowBorders(y, headerHeight);
     y += headerHeight;

     items.forEach((item, idx) => {
       if (y + rowHeight > pageHeight - marginY - 32) {
         pdf.addPage();
         y = marginY;
       }

       const isLight = idx % 2 === 1;
       pdf.setFillColor(isLight ? 245 : 255, isLight ? 250 : 255, isLight ? 255 : 255);
       pdf.rect(startX, y, tableWidth, rowHeight, 'F');
       pdf.setFont('helvetica', 'normal');
       pdf.setFontSize(7);
       pdf.setTextColor(15, 23, 42);

       let x = startX;
       pdf.text(String(item.sabor), x + colWidths[0] / 2, y + 3.2, { align: 'center' });
       x += colWidths[0];
       pdf.text(item.requerido.toFixed(2).replace('.', ','), x + colWidths[1] / 2, y + 3.2, { align: 'center' });
       x += colWidths[1];
       pdf.text(item.real.toFixed(2).replace('.', ','), x + colWidths[2] / 2, y + 3.2, { align: 'center' });
       x += colWidths[2];
       pdf.text(item.diff.toFixed(2).replace('.', ','), x + colWidths[3] / 2, y + 3.2, { align: 'center' });
       x += colWidths[3];
       pdf.text(item.pct.toFixed(2).replace('.', ',') + '%', x + colWidths[4] / 2, y + 3.2, { align: 'center' });
       drawRowBorders(y, rowHeight);
       y += rowHeight;
     });

     if (y + headerHeight > pageHeight - marginY - 32) {
       pdf.addPage();
       y = marginY;
     }

     pdf.setFillColor(15, 23, 42);
     pdf.rect(startX, y, tableWidth, headerHeight, 'F');
     pdf.setFont('helvetica', 'bold');
     pdf.setFontSize(8);
     pdf.setTextColor(255, 255, 255);
     let x = startX;
     pdf.text(String(resumen.total.sabor), x + colWidths[0] / 2, y + 4, { align: 'center' });
     x += colWidths[0];
     pdf.text(resumen.total.requerido.toFixed(2).replace('.', ','), x + colWidths[1] / 2, y + 4, { align: 'center' });
     x += colWidths[1];
     pdf.text(resumen.total.real.toFixed(2).replace('.', ','), x + colWidths[2] / 2, y + 4, { align: 'center' });
     x += colWidths[2];
     pdf.text(resumen.total.diff.toFixed(2).replace('.', ','), x + colWidths[3] / 2, y + 4, { align: 'center' });
     x += colWidths[3];
     pdf.text(resumen.total.pct.toFixed(2).replace('.', ',') + '%', x + colWidths[4] / 2, y + 4, { align: 'center' });
     drawRowBorders(y, headerHeight);

     y += headerHeight + 3;
     try {
       pdf.addImage('/firma.png', 'PNG', pageWidth - 40, y, 32, 16);
     } catch (e) {
       console.warn('No se pudo cargar la firma', e);
     }

     const graficaContainer = Array.from(document.querySelectorAll('h3')).find(h => h.textContent?.includes('Tendencia de pérdida por sabor'))?.parentElement;
     if (graficaContainer) {
       try {
         const canvas = await html2canvas(graficaContainer, {
           scale: 2,
           useCORS: true,
           backgroundColor: '#ffffff',
           logging: false
         });
         const imgData = canvas.toDataURL('image/png');
         const imgWidth = pageWidth - marginX * 2;
         const imgHeight = (canvas.height / canvas.width) * imgWidth;
         const maxImgHeight = Math.max(10, pageHeight - y - marginY);
         const finalImgHeight = Math.min(imgHeight, maxImgHeight);
         if (y + finalImgHeight + marginY > pageHeight) {
           pdf.addPage();
           pdf.addImage(imgData, 'PNG', marginX, marginY, imgWidth, Math.min(finalImgHeight, pageHeight - marginY * 2));
         } else {
           pdf.addImage(imgData, 'PNG', marginX, y + 6, imgWidth, finalImgHeight);
         }
       } catch (e) {
         console.warn('No se pudo capturar la gráfica', e);
       }
     }

     const pdfNombre = linea
       ? `Resumen Seguimiento por Sabor Linea ${linea} ${fechaLabel}.pdf`
       : `Resumen Seguimiento por Sabor ${fechaLabel}.pdf`;
     pdf.save(pdfNombre);
   };

  const exportarExcelResumenMensual = () => {
    const fecha = selectedFecha || new Date();
    const mes = format(fecha, 'MMMM', { locale: dateLocale }).toUpperCase();
    const anio = fecha.getFullYear();

    const mesActual = fecha.getMonth();
    const anioActual = fecha.getFullYear();

    const diasEnMes = new Date(anioActual, mesActual + 1, 0).getDate();
    const fechasMes = Array.from({ length: diasEnMes }, (_, i) => {
      const d = new Date(anioActual, mesActual, i + 1);
      return format(d, 'yyyy-MM-dd');
    });
    const fechasMesDisplay = fechasMes.map((f) => format(new Date(f + 'T12:00:00'), 'dd/MM/yyyy'));

    const lineas = [1, 2, 3, 4, 5, 6, 7, 8];

    const saboresResumen = [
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
      'JUSTY PERA',
      'JUSTY MANZANA',
      'JUSTY LIMON',
      'JUSTY TAMARINDO',
      'VITA TEA DURAZNO',
      'VITA TEA LIMON',
    ];
    const saboresExportar = PRODUCT_LIST.filter((s) => saboresResumen.includes(s));

    const wsData: any[] = [];

    lineas.forEach((linea) => {
      wsData.push([`Linea ${linea}`, ...fechasMesDisplay]);

      saboresExportar.forEach((sabor) => {
        const fila: any[] = [sabor];
        fechasMes.forEach((fechaStr) => {
          const total = (ordenes || []).reduce((sum, orden) => {
            if (orden.linea !== linea || orden.sabor !== sabor) return sum;
            return sum + (orden.dias || []).reduce((sumDia, dia) => {
              if (dia.fechaInicio !== fechaStr) return sumDia;
              return sumDia + (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0) + (Number(dia.cajas4) || 0);
            }, 0);
          }, 0);
          fila.push(total);
        });
        wsData.push(fila);
      });

      wsData.push([]);
      wsData.push([]);
    });

    const ws = XLSX.utils.aoa_to_sheet(wsData);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Resumen Mensual');
    XLSX.writeFile(wb, `Resumen Produccion ${mes} ${anio}.xlsx`);
  };

  const exportarImagenResumenMensual = async () => {
    const fecha = selectedFecha || new Date();
    const mes = format(fecha, 'MMMM', { locale: dateLocale }).toUpperCase();
    const anio = fecha.getFullYear();

    const total = PRODUCT_LIST.reduce((sum, sabor) => {
      return sum + [1, 2, 3, 4, 5, 6, 7, 8].reduce((s, l) => {
        const val = tablaResumenMensualEdits[sabor]?.[l] ?? (resumenMensualTabla[sabor]?.[l] || 0);
        return s + val;
      }, 0);
    }, 0);

    const lacquer = new FontFace('Lacquer', 'url(/fonts/Lacquer-Regular.ttf)');
    const gagalin = new FontFace('Gagalin', 'url(/fonts/Gagalin-Regular.otf)');
    const amoresa = new FontFace('Amoresa', 'url(/fonts/Amoresa-Regular.otf)');
    await Promise.all([lacquer.load(), gagalin.load(), amoresa.load()]).then((fonts) => {
      fonts.forEach((font) => document.fonts.add(font));
    });

    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, '#7c3aed');
    gradient.addColorStop(0.5, '#ec4899');
    gradient.addColorStop(1, '#f97316');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const xblue = document.createElement('img');
    xblue.crossOrigin = 'anonymous';
    xblue.src = '/XBLUE.png';
    await new Promise<void>((resolve) => {
      xblue.onload = () => resolve();
      xblue.onerror = () => resolve();
    });
    const xblueWidth = 700;
    const xblueHeight = 700;
    ctx.drawImage(xblue, canvas.width / 2 - xblueWidth / 2, canvas.height / 2 - xblueHeight / 2, xblueWidth, xblueHeight);

    const logo = document.createElement('img');
    logo.crossOrigin = 'anonymous';
    logo.src = '/Logo-MDS.png';
    await new Promise<void>((resolve) => {
      logo.onload = () => resolve();
      logo.onerror = () => resolve();
    });
    const logoWidth = 220;
    const logoHeight = 110;
    ctx.drawImage(logo, canvas.width - logoWidth - 40, 40, logoWidth, logoHeight);

    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 110px Lacquer';
    ctx.fillText('PRODUCCION TOTAL', canvas.width / 2, canvas.height * 0.32);

    ctx.font = '42px Gagalin';
    ctx.fillText(`MES DE ${mes} ${anio}`, canvas.width / 2, canvas.height * 0.42);

    const totalStr = total.toLocaleString('es-ES');
    ctx.font = 'italic 140px Amoresa';
    ctx.fillStyle = '#000000';
    ctx.fillText(totalStr, canvas.width / 2, canvas.height * 0.62);

    ctx.font = 'italic 70px Amoresa';
    ctx.fillText('Cajas', canvas.width / 2, canvas.height * 0.74);

    const link = document.createElement('a');
    link.download = `Produccion Total ${mes} ${anio}.jpg`;
    link.href = canvas.toDataURL('image/jpeg', 0.92);
    link.click();
  };

  const calcularTotalDia = (dia: OrdenSap['dias'][0]) => {
    return (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0) + (Number(dia.cajas4) || 0);
  };

  const formatDate = (dateStr: string) => {
    const [year, month, day] = dateStr.split('-');
    const date = new Date(Number(year), Number(month) - 1, Number(day));
    return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const exportarExcelDia = () => {
    const fecha = fechaDiaADia || new Date();
    const diaNombre = format(fecha, 'eeee', { locale: dateLocale }).toUpperCase();
    const fechaStr = format(fecha, 'd/M/yyyy');
    const fechaComparacion = format(fecha, 'yyyy-MM-dd');

    const lineas = [1, 2, 3, 4, 5, 6, 7];
    const headers = ['Sabor', ...lineas.map((n) => `Línea ${n}`), 'Totales'];
    const tablaExcel: Record<string, Record<number, number>> = {};
    PRODUCT_LIST.forEach(sabor => {
      tablaExcel[sabor] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
    });

    (ordenes || []).forEach(orden => {
      (orden.dias || []).forEach(dia => {
        if (dia.fechaInicio !== fechaComparacion) return;
        const total = (Number(dia.cajas1) || 0) + (Number(dia.cajas2) || 0) + (Number(dia.cajas3) || 0) + (Number(dia.cajas4) || 0);
        tablaExcel[orden.sabor][orden.linea] = (tablaExcel[orden.sabor][orden.linea] || 0) + total;
      });
    });

    const rows = PRODUCT_LIST.map((sabor) => {
      const valores = lineas.map((linea) => tablaExcel[sabor]?.[linea] || 0);
      const total = valores.reduce((a, b) => a + b, 0);
      return [sabor, ...valores, total];
    });

    const totales = lineas.map((linea) =>
      PRODUCT_LIST.reduce((sum, sabor) => sum + (tablaExcel[sabor]?.[linea] || 0), 0)
    );
    const totalGeneral = totales.reduce((a, b) => a + b, 0);

    const wsData = [headers, ...rows, ['Totales', ...totales, totalGeneral]];
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Día a día');
    XLSX.writeFile(wb, `dia-a-dia ${fechaStr} ${diaNombre}.xlsx`);
  };

  // Filas automáticas del Seguimiento de Órdenes derivadas de "Carga Prodt".
  // Se llenan: Sabor, Fecha de inicio (primera fecha), Fecha de finalización (última fecha),
  // Número de orden y Cajas completadas (total de cajas de la orden).
  const filasAutoSeguimiento = useMemo<Record<number, SeguimientoOrdenFuente[]>>(() => {
    const mapa: Record<number, SeguimientoOrdenFuente[]> = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
    const semanaFiltro = selectedFechaSeguimiento ? getISOWeek(selectedFechaSeguimiento) : null;
    const mesFiltro = selectedFechaSeguimiento ? selectedFechaSeguimiento.getMonth() : null;
    const anioFiltro = selectedFechaSeguimiento ? selectedFechaSeguimiento.getFullYear() : null;

    (ordenes || []).forEach((orden) => {
      if (semanaFiltro !== null && orden.semana !== semanaFiltro) return;
      const dias = orden.dias || [];
      if (dias.length === 0) return;
      if (mesFiltro !== null && anioFiltro !== null) {
        const tieneDiaEnMes = dias.some((d) => {
          const fecha = new Date(d.fechaInicio + 'T12:00:00');
          if (isNaN(fecha.getTime())) return false;
          return fecha.getMonth() === mesFiltro && fecha.getFullYear() === anioFiltro;
        });
        if (!tieneDiaEnMes) return;
      }

      const fechas = dias.map((d) => d.fechaInicio).filter(Boolean).sort();
      const fechaInicioRaw = fechas[0];
      const fechaFinRaw = fechas[fechas.length - 1];

      const formatearFechaDMY = (raw: string) => {
        if (!raw) return '';
        const [year, month, day] = raw.split('-');
        if (!year || !month || !day) return raw;
        return `${Number(day)}/${Number(month)}/${year}`;
      };

      const fechaInicio = formatearFechaDMY(fechaInicioRaw);
      const fechaFin = formatearFechaDMY(fechaFinRaw);

      const cajasTotales = dias.reduce(
        (sum, d) =>
          sum +
          ((Number(d.cajas1) || 0) +
            (Number(d.cajas2) || 0) +
            (Number(d.cajas3) || 0) +
            (Number(d.cajas4) || 0)),
        0
      );

      if (!mapa[orden.linea]) mapa[orden.linea] = [];

      // Código de producto: mismas condiciones de línea + sabor que la fila "Prodt"
      // del Creador de Órdenes (PRODT_POR_LINEA_SABOR).
      const saborResuelto = resolveSabor(orden.sabor);
      const datosProdt = PRODT_POR_LINEA_SABOR[String(orden.linea)]?.[saborResuelto] || { codigo: '', descripcion: '' };

      mapa[orden.linea].push({
        id: `auto-${orden.id}`,
        sabor: orden.sabor,
        codigoProducto: datosProdt.codigo,
        fechaInicio,
        fechaFin,
        numeroOrden: orden.ordenNumero,
        cajasCompletadas: cajasTotales,
      });
    });

    return mapa;
  }, [ordenes, selectedFechaSeguimiento]);

  const handleStockExcelImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setStockImportError(null);
    setStockImportMessage(null);
    setStockImporting(true);
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) throw new Error('El archivo no contiene hojas de cálculo.');

      const worksheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
      if (rows.length === 0) throw new Error('La primera hoja está vacía o no contiene encabezados.');

      const normalizeHeader = (value: string) => value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      const headers = Object.keys(rows[0]);
      const codeHeader = headers.find((header) => normalizeHeader(header) === 'codigo');
      const stockHeader = headers.find((header) => normalizeHeader(header) === 'stock');
      if (!codeHeader || !stockHeader) {
        throw new Error('La primera hoja debe tener encabezados “Código” y “Stock”.');
      }

      const stockByCode: Record<string, number> = Object.fromEntries(
        WASTE_CATALOG_ROWS.map(({ code }) => [code, 0]),
      );
      const rowErrors: string[] = [];
      let importedRows = 0;
      rows.forEach((row, index) => {
        const code = String(row[codeHeader] ?? '').trim().toUpperCase();
        const rawStock = row[stockHeader];
        if (!code && (rawStock === '' || rawStock === null || rawStock === undefined)) return;
        if (!code) {
          rowErrors.push(`fila ${index + 2}: falta el código`);
          return;
        }
        if (!PRODUCTION_WASTE_CODES.has(code)) {
          rowErrors.push(`fila ${index + 2}: código ${code} no pertenece al catálogo de Mermas`);
          return;
        }
        const stock = rawStock === '' || rawStock === null || rawStock === undefined
          ? 0
          : parseCantidadCajas(rawStock);
        if (stock === null || stock < 0) {
          rowErrors.push(`fila ${index + 2}: Stock debe ser un número igual o mayor que cero`);
          return;
        }
        stockByCode[code] += stock;
        importedRows += 1;
      });

      if (rowErrors.length > 0) {
        const extraErrors = rowErrors.length > 5 ? ` y ${rowErrors.length - 5} más` : '';
        throw new Error(`${rowErrors.slice(0, 5).join('; ')}${extraErrors}. No se importó el archivo.`);
      }
      if (importedRows === 0) throw new Error('No se encontraron filas de Stock para importar.');

      await mermasPorCrearStore.savePatch({ stockByCode });
      setStockImportMessage(`Stock actualizado desde ${file.name} (${importedRows} filas).`);
    } catch (error) {
      setStockImportError(error instanceof Error ? error.message : 'No se pudo importar el archivo de Stock.');
    } finally {
      setStockImporting(false);
    }
  };

  const toggleMermasPorCrearDate = (date: string, inactive: boolean) => {
    mermasPorCrearStore.patchData({
      inactiveDates: { [date]: !inactive },
    });
  };

  return (
    <div className="pb-10">
      {ordenesSaveError && (
        <div role="alert" className="mb-4 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <p className="flex-1"><LocalizedText text={"Los cambios de Órdenes SAP no se sincronizaron con la base compartida y permanecen guardados localmente."} /> {ordenesSaveError}</p>
          <button type="button" onClick={retryOrdenesSave} className="shrink-0 rounded px-2 py-1 font-bold hover:bg-red-100">
            <LocalizedText text={"Reintentar"} />
          </button>
        </div>
      )}
      <div className="space-y-3 mb-6 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="pointer-events-auto flex flex-wrap items-center bg-slate-100/50 p-1 rounded-full border border-slate-200 w-full sm:w-auto">
              {isSectionAllowed('carga-prod') && (
                <button
                  onClick={() => setActiveSection('carga-prod')}
                  className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${activeSection === 'carga-prod' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  <Factory className="h-3.5 w-3.5" /> <LocalizedText text={"CARGA PRODT"} />
                </button>
              )}
              {isSectionAllowed('creador-ordenes') && (
                <button
                  onClick={() => setActiveSection('creador-ordenes')}
                  className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${activeSection === 'creador-ordenes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                   <Factory className="h-3.5 w-3.5" /> <LocalizedText text={"CREADOR DE ORDENES"} />
                 </button>
              )}
              {isSectionAllowed('mermas-por-crear') && (
                <button
                  onClick={() => setActiveSection('mermas-por-crear')}
                  className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${activeSection === 'mermas-por-crear' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  <Factory className="h-3.5 w-3.5" /> <LocalizedText text={"MERMAS POR CREAR"} />
                </button>
              )}
               {isSectionAllowed('seguimiento-ordenes') && (
                 <button
                   onClick={() => setActiveSection('seguimiento-ordenes')}
                   className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${activeSection === 'seguimiento-ordenes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                 >
                   <Factory className="h-3.5 w-3.5" /> <LocalizedText text={"SEGUIMIENTO ORDENES"} />
                 </button>
               )}
               {isSectionAllowed('dia-a-dia') && (
                 <button
                   onClick={() => setActiveSection('dia-a-dia')}
                  className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${activeSection === 'dia-a-dia' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                 >
                   <Factory className="h-3.5 w-3.5" /> <LocalizedText text={"DÍA A DÍA"} />
                 </button>
               )}
               {isSectionAllowed('prodt-semanal') && (
                 <button
                   onClick={() => setActiveSection('prodt-semanal')}
                   className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${activeSection === 'prodt-semanal' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                 >
                   <Factory className="h-3.5 w-3.5" /> <LocalizedText text={"PRODT SEMANAL"} />
                 </button>
               )}
               {isSectionAllowed('resumen-mensual') && (
                 <button
                   onClick={() => setActiveSection('resumen-mensual')}
                   className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${activeSection === 'resumen-mensual' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                 >
                   <Factory className="h-3.5 w-3.5" /> <LocalizedText text={"RESUMEN MENSUAL"} />
                 </button>
               )}
            </div>
            {isSectionAllowed('carga-prod') && activeSection === 'carga-prod' && (
             <Popover open={cargaProdDatePickerOpen} onOpenChange={setCargaProdDatePickerOpen}>
               <PopoverTrigger asChild>
                 <Button
                   variant="outline"
                   className="pointer-events-auto inline-flex items-center gap-2 h-9 pl-3 pr-4 rounded-full font-bold text-[11px] whitespace-nowrap border-0 bg-white text-slate-700 shadow-sm cursor-pointer"
                 >
                   <CalendarIcon className="h-3.5 w-3.5 text-primary" />
                   {selectedFecha ? format(selectedFecha, "dd 'de' MMM, yyyy", { locale: dateLocale }) : "Seleccionar fecha"}
                 </Button>
               </PopoverTrigger>
               <PopoverContent className="w-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg" align="start">
                 <Calendar
                   mode="single"
                   selected={selectedFecha}
                   onSelect={(date) => {
                     if (!date) return;
                     onFechaChange?.(date);
                     setCargaProdDatePickerOpen(false);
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
                       onFechaChange?.(new Date());
                       setCargaProdDatePickerOpen(false);
                     }}
                   >
                     <LocalizedText text={"Hoy"} />
                   </button>
                 </div>
               </PopoverContent>
             </Popover>
           )}
            {isSectionAllowed('prodt-semanal') && isSectionAllowed('prodt-semanal') && activeSection === 'prodt-semanal' && (
             <Popover open={prodtSemanalDatePickerOpen} onOpenChange={setProdtSemanalDatePickerOpen}>
               <PopoverTrigger asChild>
                 <Button
                   variant="outline"
                   className="pointer-events-auto inline-flex items-center gap-2 h-9 pl-3 pr-4 rounded-full font-bold text-[11px] whitespace-nowrap border-0 bg-white text-slate-700 shadow-sm cursor-pointer"
                 >
                   <CalendarIcon className="h-3.5 w-3.5 text-primary" />
                   {selectedFechaProdtSemanal ? format(selectedFechaProdtSemanal, "dd 'de' MMM, yyyy", { locale: dateLocale }) : "Seleccionar fecha"}
                 </Button>
               </PopoverTrigger>
               <PopoverContent className="w-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg" align="start">
                 <Calendar
                   mode="single"
                   selected={selectedFechaProdtSemanal}
                   onSelect={(date) => {
                     if (!date) return;
                     setSelectedFechaProdtSemanal(date);
                     setProdtSemanalDatePickerOpen(false);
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
                       setSelectedFechaProdtSemanal(new Date());
                       setProdtSemanalDatePickerOpen(false);
                     }}
                   >
                     <LocalizedText text={"Hoy"} />
                   </button>
                 </div>
               </PopoverContent>
             </Popover>
           )}
         </div>

        {isSectionAllowed('carga-prod') && activeSection !== 'creador-ordenes' && activeSection !== 'mermas-por-crear' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {activeSection === 'carga-prod' ? (
            <>
              <div className="pointer-events-auto flex flex-wrap items-center bg-slate-100/50 p-1 rounded-full border border-slate-200">
                {lineas.map((linea) => {
                  const isActive = activeLinea === linea;
                  return (
                    <button
                      key={linea}
                      onClick={() => !isActive && setActiveLinea(linea)}
                      className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${isActive ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                       <LocalizedText text={"Línea"} /> {linea}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => openNuevaOrden(activeLinea ?? 1)}
                  className="h-9 pl-4 pr-5 rounded-full bg-blue-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-blue-700 transition-none shadow-sm active:scale-95 flex items-center gap-1.5 whitespace-nowrap flex-shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <LocalizedText text={"Nueva Orden"} />
                </Button>
                <Button
                  size="sm"
                  onClick={exportarPDF}
                  className="pointer-events-auto h-9 pl-4 pr-5 rounded-full bg-blue-600 text-white font-black uppercase text-[10px] tracking-widest hover:bg-blue-700 transition-none shadow-sm active:scale-95 flex items-center gap-1.5 whitespace-nowrap flex-shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <LocalizedText text={"Exportar Archivo"} />
                </Button>
              </div>
            </>
            ) : isSectionAllowed('dia-a-dia') && activeSection === 'dia-a-dia' ? (
            <div className="flex flex-wrap items-center justify-between gap-3 w-full">
              <div className="flex flex-wrap items-center bg-slate-100/50 p-1 rounded-full border border-slate-200">
                <button
                  onClick={() => setActiveSubsection('dia')}
                  className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${activeSubsection === 'dia' || activeSubsection === null ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                   <LocalizedText text={"Día"} />
                </button>
                <button
                  onClick={() => setActiveSubsection('diurno')}
                  className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${activeSubsection === 'diurno' || activeSubsection === 'nocturno' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  <LocalizedText text={"Por Turno"} />
                </button>
              </div>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className="pointer-events-auto h-9 w-[240px] justify-start rounded-full border-slate-200 bg-white font-bold text-[10px] uppercase tracking-widest px-3 text-left"
                  >
                    <CalendarIcon className="h-3.5 w-3.5 mr-2" />
                     {fechaDiaADia ? format(fechaDiaADia, "d 'de' MMM, yyyy", { locale: dateLocale }) : "Seleccionar día"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0 rounded-md" align="start">
                  <Calendar
                    mode="single"
                    selected={fechaDiaADia}
                    onSelect={setFechaDiaADia}
                    locale={dateLocale}
                  />
                </PopoverContent>
              </Popover>
            </div>
            ) : (
             <div className="flex items-center justify-between gap-3 w-full">
               {activeSection === 'resumen-mensual' ? (
                 <Popover>
                   <PopoverTrigger asChild>
                     <Button
                       variant="outline"
                       className="pointer-events-auto h-9 w-[240px] justify-start rounded-full border-slate-200 bg-white font-bold text-[10px] uppercase tracking-widest px-3 text-left"
                     >
                       <CalendarIcon className="h-3.5 w-3.5 mr-2" />
                       {selectedFecha ? format(selectedFecha, 'MMMM yyyy', { locale: dateLocale }).toUpperCase() : 'SELECCIONE MES'}
                     </Button>
                   </PopoverTrigger>
                   <PopoverContent className="w-auto p-3 rounded-2xl" align="start">
                     <div className="flex items-center gap-2">
                       <Select
                         value={String(resumenMensualMes)}
                         onValueChange={(value) => {
                           const mes = Number(value);
                           setResumenMensualMes(mes);
                           const anio = resumenMensualAnio;
                           const nuevaFecha = new Date(anio, mes - 1, 1);
                           onFechaChange?.(nuevaFecha);
                         }}
                       >
                         <SelectTrigger className="h-9 w-[140px] rounded-md border-slate-200 bg-white font-bold text-[10px] text-center uppercase tracking-widest">
                           <SelectValue />
                         </SelectTrigger>
                         <SelectContent>
                           {['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'].map((nombre, idx) => (
                             <SelectItem key={nombre} value={String(idx + 1)} className="font-bold text-[10px] uppercase tracking-widest">
                               {nombre}
                             </SelectItem>
                           ))}
                         </SelectContent>
                       </Select>
                       <Select
                         value={String(resumenMensualAnio)}
                         onValueChange={(value) => {
                           const anio = Number(value);
                           setResumenMensualAnio(anio);
                           const mes = resumenMensualMes;
                           const nuevaFecha = new Date(anio, mes - 1, 1);
                           onFechaChange?.(nuevaFecha);
                         }}
                       >
                         <SelectTrigger className="h-9 w-[100px] rounded-md border-slate-200 bg-white font-bold text-[10px] text-center uppercase tracking-widest">
                           <SelectValue />
                         </SelectTrigger>
                         <SelectContent>
                           {Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - 5 + i).map((anio) => (
                             <SelectItem key={anio} value={String(anio)} className="font-bold text-[10px] text-center uppercase tracking-widest">
                               {anio}
                             </SelectItem>
                           ))}
                         </SelectContent>
                       </Select>
                     </div>
                   </PopoverContent>
                 </Popover>
               ) : (
                 <span className="text-[10px] font-black uppercase tracking-widest text-slate-500"></span>
               )}
             </div>
            )}
         </div>
        )}

        {isSectionAllowed('dia-a-dia') && activeSection === 'dia-a-dia' && (activeSubsection === 'diurno' || activeSubsection === 'nocturno') && (
          <div className="flex flex-wrap items-center bg-slate-100/50 p-1 rounded-full border border-slate-200 w-fit">
            <button
              onClick={() => setActiveSubsection('diurno')}
              className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${activeSubsection === 'diurno' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <LocalizedText text={"Diurno"} />
            </button>
            <button
              onClick={() => setActiveSubsection('nocturno')}
              className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${activeSubsection === 'nocturno' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <LocalizedText text={"Nocturno"} />
            </button>
          </div>
        )}
      </div>

        <div>
         {/* Sección independiente: Creador de Órdenes (no depende de la línea seleccionada ni afecta a las demás secciones) */}
         {isSectionAllowed('creador-ordenes') && activeSection === 'creador-ordenes' && (
           <div className="bg-white rounded-[2.5rem] border border-slate-200 p-4">
              <div className="flex flex-wrap items-center bg-slate-100/50 p-1 rounded-full border border-slate-200 w-fit mb-4">
               <button
                 onClick={() => setCreadorSubsection('fijas')}
                 className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${creadorSubsection === 'fijas' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
               >
                 <LocalizedText text={"Fijas"} />
               </button>
               <button
                 onClick={() => setCreadorSubsection('ordenes')}
                 className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${creadorSubsection === 'ordenes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
               >
                 <LocalizedText text={"Ordenes"} />
               </button>
             </div>

              {creadorSubsection === 'fijas' ? (
                <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
                  <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-100">
                    <div className="w-2 h-2 rounded-full bg-sky-500" />
                    <h4 className="font-black text-[10px] uppercase tracking-widest text-slate-700"><LocalizedText text={"Fijas"} /></h4>
                  </div>
                  <div className="p-4">
                    <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                      <table className="w-full border-collapse text-center">
                        <thead>
                          <tr className="bg-slate-100">
                            <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Nombre"} /></th>
                            <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Código"} /></th>
                            <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200"><LocalizedText text={"Descripción"} /></th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="even:bg-slate-50/60">
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap"><LocalizedText text={"Agua F"} /></td>
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <span><LocalizedText text={"AGUA-00005"} /></span>
                                <button onClick={() => copiarAlPortapapeles('AGUA-00005')} className="h-6 w-6 flex items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-900 transition-none flex-shrink-0" title={translate("Copiar código")}>
                                  <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                                </button>
                              </div>
                            </td>
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-b border-slate-100 text-left"><LocalizedText text={"AGUA CRUDA FILTRADA ( JUSTY - GLUP - TEA )"} /></td>
                          </tr>
                          <tr className="even:bg-slate-50/60">
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap"><LocalizedText text={"Agua P"} /></td>
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <span><LocalizedText text={"AGUA-00004"} /></span>
                                <button onClick={() => copiarAlPortapapeles('AGUA-00004')} className="h-6 w-6 flex items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-900 transition-none flex-shrink-0" title={translate("Copiar código")}>
                                  <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                                </button>
                              </div>
                            </td>
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-b border-slate-100 text-left"><LocalizedText text={"AGUA DE PROCESOS"} /></td>
                          </tr>
                          <tr className="even:bg-slate-50/60">
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap"><LocalizedText text={"Agua SU"} /></td>
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <span><LocalizedText text={"AGUA-00003"} /></span>
                                <button onClick={() => copiarAlPortapapeles('AGUA-00003')} className="h-6 w-6 flex items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-900 transition-none flex-shrink-0" title={translate("Copiar código")}>
                                  <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                                </button>
                              </div>
                            </td>
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-b border-slate-100 text-left"><LocalizedText text={"AGUA SUAVIZADA"} /></td>
                          </tr>
                          <tr className="even:bg-slate-50/60">
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap"><LocalizedText text={"Agua SER"} /></td>
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <span><LocalizedText text={"AGUA-00002"} /></span>
                                <button onClick={() => copiarAlPortapapeles('AGUA-00002')} className="h-6 w-6 flex items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-900 transition-none flex-shrink-0" title={translate("Copiar código")}>
                                  <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                                </button>
                              </div>
                            </td>
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-b border-slate-100 text-left"><LocalizedText text={"AGUA DE SERVICIOS"} /></td>
                          </tr>
                          <tr className="even:bg-slate-50/60">
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap"><LocalizedText text={"Jarabe S"} /></td>
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <span><LocalizedText text={"JARA-00001"} /></span>
                                <button onClick={() => copiarAlPortapapeles('JARA-00001')} className="h-6 w-6 flex items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-900 transition-none flex-shrink-0" title={translate("Copiar código")}>
                                  <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                                </button>
                              </div>
                            </td>
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-b border-slate-100 text-left"><LocalizedText text={"JARABE SIMPLE"} /></td>
                          </tr>
                        </tbody>
                      </table>
                      </div>
                    </div>
                  </div>
                ) : (
                <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
                  <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-100">
                    <div className="w-2 h-2 rounded-full bg-sky-500" />
                    <h4 className="font-black text-[10px] uppercase tracking-widest text-slate-700"><LocalizedText text={"Ordenes"} /></h4>
                  </div>
                  <div className="p-4">
                    <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                      <table className="w-full border-collapse text-center">
                        <thead>
                          <tr className="bg-slate-100">
                            <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Linea"} /></th>
                            <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200"><LocalizedText text={"Sabor"} /></th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100">
                              <Select value={ordenLineaSeleccionada} onValueChange={setOrdenLineaSeleccionada}>
                                <SelectTrigger className="h-7 w-full rounded-md border-slate-100 bg-white text-center text-[10px] font-bold text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-none">
                                  <SelectValue placeholder={translate("Seleccione línea")} />
                                </SelectTrigger>
                                <SelectContent>
                                  {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                                    <SelectItem key={n} value={String(n)} className="font-bold">
                                      <LocalizedText text={"Línea"} /> {n}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </td>
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-b border-slate-100">
                              <Select value={ordenSaborSeleccionado} onValueChange={setOrdenSaborSeleccionado}>
                                <SelectTrigger className="h-7 w-full rounded-md border-slate-100 bg-white text-center text-[10px] font-bold text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-none">
                                  <SelectValue placeholder={translate("Seleccione sabor")} />
                                </SelectTrigger>
                                <SelectContent>
                                  {ordenSaboresList.map((s) => (
                                    <SelectItem key={s} value={s} className="font-bold">
                                      {s}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div className="mt-4 rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                      <table className="w-full border-collapse text-center">
                        <thead>
                          <tr className="bg-slate-100">
                            <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Nombre"} /></th>
                            <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"codigo"} /></th>
                            <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200"><LocalizedText text={"descripcion"} /></th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(ordenComponentes).map(([nombre, values]) => (
                            <tr key={nombre} className="even:bg-slate-50/60">
                              <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap">{nombre}</td>
                              <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap">
                                <div className="flex items-center justify-center gap-1.5">
                                  <span>{values.codigo}</span>
                                  <button onClick={() => copiarAlPortapapeles(values.codigo)} className="h-6 w-6 flex items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-900 transition-none flex-shrink-0" title={translate("Copiar código")}>
                                    <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                                  </button>
                                </div>
                              </td>
                              <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-b border-slate-100 text-left">{values.descripcion}</td>
                            </tr>
                           ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="mt-4 rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                      <table className="w-full border-collapse text-center">
                        <thead>
                          <tr className="bg-slate-100">
                            <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Orden I"} /></th>
                            <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200"><LocalizedText text={"Orden F"} /></th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="px-2 py-1 border-r border-b border-slate-100">
                              <input
                                type="number"
                                value={ordenInicial}
                                onChange={(e) => setOrdenInicial(e.target.value)}
                                placeholder={translate("Orden I")}
                                className="h-7 w-full rounded-md border border-slate-100 bg-white text-center text-[10px] font-bold text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-none"
                              />
                            </td>
                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-b border-slate-100">
                              {ordenInicial.trim() !== '' && !isNaN(Number(ordenInicial))
                                ? Number(ordenInicial) + (ordenLineaSeleccionada === '5' ? 4 : 5)
                                : ''}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
           </div>
          )}

          {isSectionAllowed('mermas-por-crear') && activeSection === 'mermas-por-crear' && (
            <div className="rounded-[2.5rem] border border-slate-200 bg-white p-4">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-black text-sm uppercase tracking-widest text-slate-800"><LocalizedText text={"Mermas por crear"} /></h3>
                <Input
                  type="month"
                  value={mermasPorCrearMonth}
                  onChange={(event) => {
                    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) {
                      setMermasPorCrearMonth(event.target.value);
                    }
                  }}
                  className="pointer-events-auto w-full sm:w-48"
                  aria-label={translate("Mes y año de Mermas por crear")}
                />
              </div>

              <div className="mb-4 flex w-fit flex-wrap items-center gap-1 rounded-full border border-slate-200 bg-slate-100/50 p-1">
                <button
                  type="button"
                  onClick={() => setMermasPorCrearSubsection('por-crear')}
                  className={`h-9 rounded-full px-6 text-[10px] font-bold uppercase tracking-widest ${mermasPorCrearSubsection === 'por-crear' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  <LocalizedText text={"Por crear"} />
                </button>
                <button
                  type="button"
                  onClick={() => setMermasPorCrearSubsection('fechas')}
                  className={`h-9 rounded-full px-6 text-[10px] font-bold uppercase tracking-widest ${mermasPorCrearSubsection === 'fechas' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  <LocalizedText text={"Fechas"} />
                </button>
              </div>

              {mermasPorCrearStore.loadError && (
                <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                  {mermasPorCrearStore.loadError}
                </p>
              )}
              {mermasPorCrearStore.syncError && (
                <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                  {mermasPorCrearStore.syncError}
                </p>
              )}
              {!mermasPorCrearStore.isLoaded && (
                <p role="status" className="mb-3 text-xs text-slate-500"><LocalizedText text={"Cargando Stock y fechas guardadas..."} /></p>
              )}

              {mermasPorCrearSubsection === 'por-crear' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-slate-500"><LocalizedText text={"Para crear = mermas del mes menos Stock. Las fechas inactivas no se suman."} /></p>
                    <div className="flex items-center gap-2">
                      <input
                        ref={stockFileInputRef}
                        type="file"
                        accept=".xlsx,.xls"
                        onChange={handleStockExcelImport}
                        className="hidden"
                        aria-label={translate("Archivo Excel de Stock")}
                      />
                      {canEditMermasPorCrearStock && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => stockFileInputRef.current?.click()}
                          disabled={!mermasPorCrearStore.isLoaded || Boolean(mermasPorCrearStore.loadError) || stockImporting}
                          className="h-9 rounded-full bg-blue-600 px-4 text-[10px] font-black uppercase tracking-widest text-white hover:bg-blue-700"
                        >
                          <FileSpreadsheet className="mr-2 h-3.5 w-3.5" />
                          {stockImporting ? 'Importando...' : 'Cargar Stock Excel'}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setMermasRefreshKey((key) => key + 1)}
                        disabled={productionMermasLoading}
                        className="h-9 rounded-full px-4 text-[10px] font-bold uppercase tracking-widest"
                      >
                        {productionMermasLoading ? 'Actualizando...' : 'Actualizar mermas'}
                      </Button>
                    </div>
                  </div>
                  {stockImportError && <p role="alert" className="text-xs font-medium text-red-700">{stockImportError}</p>}
                  {stockImportMessage && <p role="status" className="text-xs font-medium text-emerald-700">{stockImportMessage}</p>}
                  {productionMermasError && <p role="alert" className="text-xs font-medium text-red-700">{productionMermasError}</p>}
                  {productionMermasLoading && <p role="status" className="text-xs text-slate-500"><LocalizedText text={"Cargando mermas del mes..."} /></p>}

                  {mermasPorCrearStore.isLoaded && !mermasPorCrearStore.loadError && !productionMermasLoading && !productionMermasError && (
                  <div className="overflow-x-auto rounded-2xl border border-slate-200">
                    <table className="w-full border-collapse text-center">
                      <thead>
                        <tr className="bg-slate-100">
                          {['Códigos', 'Stock', 'Mermas', 'Para crear'].map((heading) => (
                            <th key={heading} className="border-b border-r border-slate-200 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-slate-600 last:border-r-0">
                              {heading}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      {Object.entries(WASTE_PRODUCTS_BY_LINE).map(([line, products]) => (
                        <tbody key={line}>
                          <tr className="bg-slate-50">
                            <th colSpan={4} className="border-b border-slate-200 px-3 py-2 text-left text-[10px] font-black uppercase tracking-widest text-slate-700">
                              {line.replace('Linea', 'Línea')}
                            </th>
                          </tr>
                          {Object.entries(products).map(([flavor, product]) => {
                            const stock = mermasPorCrearData.stockByCode?.[product.code] ?? 0;
                            const merma = mermaTotalsByCode[product.code] ?? 0;
                            return (
                              <tr key={`${line}-${product.code}`} className="even:bg-slate-50/60">
                                <td className="border-b border-r border-slate-100 px-3 py-2 text-xs font-bold text-slate-700">
                                  <span>{product.code}</span>
                                  <span className="ml-2 text-[10px] font-normal text-slate-500">{flavor}</span>
                                </td>
                                <td className="border-b border-r border-slate-100 px-3 py-2 text-xs text-slate-700">{formatMermasPorCrearQuantity(stock)}</td>
                                <td className="border-b border-r border-slate-100 px-3 py-2 text-xs text-slate-700">{formatMermasPorCrearQuantity(merma)}</td>
                                <td className="border-b border-slate-100 px-3 py-2 text-xs font-black text-slate-900">{formatMermasPorCrearQuantity(merma - stock)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      ))}
                    </table>
                  </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                      <div className="text-[10px] font-black uppercase tracking-widest text-emerald-700"><LocalizedText text={"Días activos"} /></div>
                      <div className="mt-1 text-2xl font-black text-emerald-800">
                        {mermasPorCrearCalendar.days.filter((day) => mermasPorCrearData.inactiveDates?.[day] !== true).length}
                      </div>
                    </div>
                    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                      <div className="text-[10px] font-black uppercase tracking-widest text-red-700"><LocalizedText text={"Días desactivados"} /></div>
                      <div className="mt-1 text-2xl font-black text-red-800">
                        {mermasPorCrearCalendar.days.filter((day) => mermasPorCrearData.inactiveDates?.[day] === true).length}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium leading-5 text-slate-600">
                      <LocalizedText text={"Los registros de Producción se conservan. Desactivar un día lo excluye de la suma mensual de mermas."} />
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-5">
                    <div className="grid grid-cols-7 gap-2">
                      {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((weekday) => (
                        <div key={weekday} className="py-2 text-center text-[10px] font-black uppercase tracking-wider text-slate-400">{weekday}</div>
                      ))}
                      {Array.from({ length: mermasPorCrearCalendar.leadingDays }, (_, index) => (
                        <div key={`empty-${index}`} aria-hidden="true" />
                      ))}
                      {mermasPorCrearCalendar.days.map((day) => {
                        const inactive = mermasPorCrearData.inactiveDates?.[day] === true;
                        const canToggleDate = canEditMermasPorCrearDates &&
                          mermasPorCrearStore.isLoaded &&
                          !mermasPorCrearStore.loadError;
                        return (
                          <button
                            key={day}
                            type="button"
                            disabled={!canToggleDate}
                            onClick={() => toggleMermasPorCrearDate(day, inactive)}
                            aria-pressed={!inactive}
                            aria-label={`${format(new Date(`${day}T00:00:00`), 'd MMMM yyyy', { locale: dateLocale })}: ${inactive ? 'desactivado' : 'activo'}`}
                            className={`min-h-16 rounded-xl border p-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-20 ${
                              inactive
                                ? 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            }`}
                          >
                            <span className="block text-lg font-black">{Number(day.slice(-2))}</span>
                            <span className="mt-1 block text-[9px] font-black uppercase tracking-widest">
                              {inactive ? 'Inactivo' : 'Activo'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {!canEditMermasPorCrearDates && (
                    <p className="text-sm font-semibold text-amber-700"><LocalizedText text={"Solo Maria, Alex, Demon y Demon2 pueden modificar las fechas."} /></p>
                  )}
                  {mermasPorCrearStore.hasPendingChanges && !mermasPorCrearStore.syncError && (
                    <p role="status" className="text-xs font-semibold text-amber-700"><LocalizedText text={"Guardando cambios de fechas..."} /></p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Filas automáticas del Seguimiento de Órdenes derivadas de "Carga Prodt" */}

          {/* Sección independiente: Seguimiento de Órdenes (no depende de la línea seleccionada ni afecta a las demás secciones) */}
          {isSectionAllowed('seguimiento-ordenes') && activeSection === 'seguimiento-ordenes' && (
            <div className="bg-white rounded-[2.5rem] border border-slate-200 p-4">
               <div className="flex flex-col gap-3 mb-4">
                 <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="pointer-events-auto flex flex-wrap items-center bg-slate-100/50 p-1 rounded-full h-11 border border-slate-200 w-fit flex-wrap gap-1 overflow-x-auto">
                      {userId !== 'jaime.r' && [1, 2, 3, 4, 5, 6, 7].map((n) => (
                        <button
                          key={n}
                          onClick={() => setSeguimientoSubsection(n)}
                          className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${seguimientoSubsection === n ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                        >
                          <LocalizedText text={"Línea"} /> {n}
                        </button>
                      ))}
                      <button
                       onClick={() => setSeguimientoSubsection('resumen')}
                       className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${seguimientoSubsection === 'resumen' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                       >
                         <LocalizedText text={"Resumen Semana"} />
                       </button>
                       <button
                       onClick={() => setSeguimientoSubsection('resumen-mensual')}
                       className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${seguimientoSubsection === 'resumen-mensual' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                       >
                         <LocalizedText text={"Resumen mensual"} />
                       </button>
                     </div>

                   {seguimientoSubsection === 'resumen-mensual' ? (
                     <div className="flex items-center gap-2">
                       <Select
                         value={String(seguimientoResumenMes)}
                         onValueChange={(value) => {
                           const mes = Number(value);
                           setSeguimientoResumenMes(mes);
                         }}
                       >
                         <SelectTrigger className="h-9 w-[140px] rounded-md border-slate-200 bg-white font-bold text-[10px] text-center uppercase tracking-widest">
                           <SelectValue />
                         </SelectTrigger>
                         <SelectContent>
                           {['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'].map((nombre, idx) => (
                             <SelectItem key={nombre} value={String(idx + 1)} className="font-bold text-[10px] uppercase tracking-widest">
                               {nombre}
                             </SelectItem>
                           ))}
                         </SelectContent>
                       </Select>
                       <Select
                         value={String(seguimientoResumenAnio)}
                         onValueChange={(value) => {
                           const anio = Number(value);
                           setSeguimientoResumenAnio(anio);
                         }}
                       >
                         <SelectTrigger className="h-9 w-[100px] rounded-md border-slate-200 bg-white font-bold text-[10px] text-center uppercase tracking-widest">
                           <SelectValue />
                         </SelectTrigger>
                         <SelectContent>
                           {Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - 5 + i).map((anio) => (
                             <SelectItem key={anio} value={String(anio)} className="font-bold text-[10px] text-center uppercase tracking-widest">
                               {anio}
                             </SelectItem>
                           ))}
                         </SelectContent>
                       </Select>
                     </div>
                   ) : (
                     <Popover open={seguimientoDatePickerOpen} onOpenChange={setSeguimientoDatePickerOpen}>
                       <PopoverTrigger asChild>
                         <Button
                           variant="outline"
                           className="inline-flex items-center gap-2 h-9 pl-3 pr-4 rounded-full font-bold text-[11px] whitespace-nowrap border-0 bg-white text-slate-700 shadow-sm cursor-pointer"
                         >
                           <CalendarIcon className="h-3.5 w-3.5 text-primary" />
                           {selectedFechaSeguimiento ? format(selectedFechaSeguimiento, "dd 'de' MMM, yyyy", { locale: dateLocale }) : "Seleccionar fecha"}
                         </Button>
                       </PopoverTrigger>
                       <PopoverContent className="w-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg" align="start">
                         <Calendar
                           mode="single"
                           selected={selectedFechaSeguimiento}
                           onSelect={(date) => {
                             if (!date) return;
                             setSelectedFechaSeguimiento(date);
                             setSeguimientoDatePickerOpen(false);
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
                               setSelectedFechaSeguimiento(new Date());
                               setSeguimientoDatePickerOpen(false);
                             }}
                           >
                             <LocalizedText text={"Hoy"} />
                           </button>
                         </div>
                       </PopoverContent>
                     </Popover>
                   )}
                 </div>

                 {seguimientoSubsection === 'resumen-mensual' && (
                    <div className="pointer-events-auto flex flex-wrap items-center bg-slate-100/50 p-1 rounded-full border border-slate-200 w-fit">
                      <button
                        onClick={() => setSeguimientoResumenMensualSubsection('resumen-por-sabor')}
                        className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${seguimientoResumenMensualSubsection === 'resumen-por-sabor' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                      >
                        <LocalizedText text={"RESUMEN POR SABOR"} />
                      </button>
                      <button
                        onClick={() => setSeguimientoResumenMensualSubsection('resumen-por-lineas')}
                        className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${seguimientoResumenMensualSubsection === 'resumen-por-lineas' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                      >
                        <LocalizedText text={"resumen por lineas"} />
                      </button>
                      <button
                        onClick={() => setSeguimientoResumenMensualSubsection('sabor-por-linea')}
                        className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${seguimientoResumenMensualSubsection === 'sabor-por-linea' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                      >
                        <LocalizedText text={"sabor por línea"} />
                      </button>
                      <button
                        onClick={() => setSeguimientoResumenMensualSubsection('rendimiento-azucar')}
                        className={`inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none ${seguimientoResumenMensualSubsection === 'rendimiento-azucar' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                      >
                        <LocalizedText text={"rendimiento de azucar"} />
                      </button>
                    </div>
                  )}
               </div>

              <div className="space-y-4">
                {seguimientoSubsection === 'resumen' ? (
                  <SeguimientoResumenSemanaTable filasAuto={filasAutoSeguimiento} autoOverrides={autoOverridesFlat} semanaNumero={selectedFechaSeguimiento ? getISOWeek(selectedFechaSeguimiento) : undefined} />
                 ) : seguimientoSubsection === 'resumen-mensual' ? (
                    <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
                      <div className="flex items-center justify-end gap-2 px-6 py-4 border-b border-slate-100">
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                          {seguimientoResumenMes && seguimientoResumenAnio ? `${format(new Date(seguimientoResumenAnio, seguimientoResumenMes - 1, 1), 'MMMM yyyy', { locale: dateLocale }).toUpperCase()}` : ''}
                        </span>
                        <Button
                          size="sm"
                          onClick={() => seguimientoResumenMensualSubsection === 'sabor-por-linea'
                            ? exportarPDFResumenSeguimientoSabor(resumenMensualSeguimientoPorSaborLinea, seguimientoResumenLinea)
                            : exportarPDFResumenSeguimientoSabor()}
                          className="pointer-events-auto h-8 pl-3 pr-4 rounded-full bg-blue-600 text-white font-black uppercase text-[9px] tracking-widest hover:bg-blue-700 transition-none shadow-sm active:scale-95 flex items-center gap-1.5 whitespace-nowrap flex-shrink-0"
                        >
                          <FileDown className="h-3 w-3" />
                          <LocalizedText text={"Exportar PDF"} />
                        </Button>
                      </div>
                      <div className="p-4">
                       {seguimientoResumenMensualSubsection === 'resumen-por-sabor' ? (
                         <>
                           <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                             <table className="w-full border-collapse text-center">
                               <thead>
                                 <tr className="bg-slate-100">
                                   <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Sabor"} /></th>
                                   <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Jarabe requerido de cajas completadas"} /></th>
                                   <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Jarabe Real"} /></th>
                                   <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Diferencia"} /></th>
                                   <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200"><LocalizedText text={"Porcentaje"} /></th>
                                 </tr>
                               </thead>
                               <tbody>
                                   {resumenMensualSeguimiento.items.map((item) => (
                                    <tr key={item.sabor} className="even:bg-slate-50/60">
                                      <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap">{item.sabor}</td>
                                       <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100">{item.requerido.toFixed(2).replace('.', ',')}</td>
                                       <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100">{item.real.toFixed(2).replace('.', ',')}</td>
                                       <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100">{item.diff.toFixed(2).replace('.', ',')}</td>
                                       <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-b border-slate-100">{item.pct.toFixed(2).replace('.', ',')}%</td>
                                    </tr>
                                  ))}
                                  <tr className="bg-slate-100 font-bold">
                                    <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-r border-b border-slate-100 whitespace-nowrap">{resumenMensualSeguimiento.total.sabor}</td>
                                    <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-r border-b border-slate-100">{resumenMensualSeguimiento.total.requerido.toFixed(2).replace('.', ',')}</td>
                                    <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-r border-b border-slate-100">{resumenMensualSeguimiento.total.real.toFixed(2).replace('.', ',')}</td>
                                    <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-r border-b border-slate-100">{resumenMensualSeguimiento.total.diff.toFixed(2).replace('.', ',')}</td>
                                    <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-b border-slate-100">{resumenMensualSeguimiento.total.pct.toFixed(2).replace('.', ',')}%</td>
                                  </tr>
                               </tbody>
                              </table>
                             </div>
                            <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
                              <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2"><LocalizedText text={"Tendencia de pérdida por sabor"} /></h3>
                              {pctParetoData.length > 0 ? (
                                <div style={{ height: 320 }}>
                                  <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={pctParetoData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                      <CartesianGrid strokeDasharray="3 3" />
                                      <XAxis dataKey="sabor" tick={{ fontSize: 10, fill: 'var(--chart-x-axis-tick)' }} interval={0} angle={-35} textAnchor="end" height={80} />
                                      <YAxis tick={{ fontSize: 10 }} />
                                      <Tooltip formatter={(value: number) => value.toFixed(2).replace('.', ',') + '%'} labelStyle={{ fontSize: 10 }} />
                                      <Legend />
                                      <Bar dataKey="pct" name="Porcentaje" fill="#0ea5e9" />
                                      <Line type="monotone" dataKey="cumPct" name="Acumulado %" stroke="#ef4444" />
                                    </BarChart>
                                  </ResponsiveContainer>
                                </div>
                              ) : (
                                <p className="text-[10px] text-slate-500 text-center py-8"><LocalizedText text={"No hay datos suficientes para mostrar la gráfica"} /></p>
                              )}
                            </div>
                           </>
                          ) : seguimientoResumenMensualSubsection === 'resumen-por-lineas' ? (
                            <>
                              <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                                <table className="w-full border-collapse text-center">
                                  <thead>
                                    <tr className="bg-slate-100">
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Lineas"} /></th>
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Jarabe requerido de cajas completadas"} /></th>
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Jarabe Real"} /></th>
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Diferencia"} /></th>
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200"><LocalizedText text={"Porcentaje de jarabe"} /></th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {resumenMensualSeguimientoPorLineas.items.map((item) => (
                                      <tr key={item.linea} className="even:bg-slate-50/60">
                                        <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap"><LocalizedText text={"L"} />{item.linea}</td>
                                        <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100">{item.requerido.toFixed(2).replace('.', ',')}</td>
                                        <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100">{item.real.toFixed(2).replace('.', ',')}</td>
                                        <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100">{item.diff.toFixed(2).replace('.', ',')}</td>
                                        <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-b border-slate-100">{item.pct.toFixed(2).replace('.', ',')}%</td>
                                      </tr>
                                    ))}
                                    <tr className="bg-slate-100 font-bold">
                                      <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-r border-b border-slate-100 whitespace-nowrap">{resumenMensualSeguimientoPorLineas.total.linea}</td>
                                      <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-r border-b border-slate-100">{resumenMensualSeguimientoPorLineas.total.requerido.toFixed(2).replace('.', ',')}</td>
                                      <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-r border-b border-slate-100">{resumenMensualSeguimientoPorLineas.total.real.toFixed(2).replace('.', ',')}</td>
                                      <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-r border-b border-slate-100">{resumenMensualSeguimientoPorLineas.total.diff.toFixed(2).replace('.', ',')}</td>
                                      <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-b border-slate-100">{resumenMensualSeguimientoPorLineas.total.pct.toFixed(2).replace('.', ',')}%</td>
                                    </tr>
                                  </tbody>
                                </table>
                              </div>
                              <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
<h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2"><LocalizedText text={"Tendencia de pérdida por línea"} /></h3>
                                {pctParetoDataLineas.length > 0 ? (
                                  <div style={{ height: 320 }}>
                                    <ResponsiveContainer width="100%" height="100%">
                                      <BarChart data={pctParetoDataLineas} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" />
                                        <XAxis dataKey="linea" tick={{ fontSize: 10, fill: 'var(--chart-x-axis-tick)' }} interval={0} angle={-35} textAnchor="end" height={80} />
                                        <YAxis tick={{ fontSize: 10 }} />
                                        <Tooltip formatter={(value: number) => value.toFixed(2).replace('.', ',') + '%'} labelStyle={{ fontSize: 10 }} />
                                        <Legend />
                                        <Bar dataKey="pct" name="Porcentaje" fill="#0ea5e9" />
                                        <Line type="monotone" dataKey="cumPct" name="Acumulado %" stroke="#ef4444" />
                                      </BarChart>
                                    </ResponsiveContainer>
                                  </div>
                                ) : (
                                  <p className="text-[10px] text-slate-500 text-center py-8"><LocalizedText text={"No hay datos suficientes para mostrar la gráfica"} /></p>
                                )}
                              </div>
                            </>
                           ) : seguimientoResumenMensualSubsection === 'sabor-por-linea' ? (
                            <>
                              <div className="mb-4 flex flex-wrap items-center gap-2">
                                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500"><LocalizedText text={"Filtrar por línea:"} /></span>
                                <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-slate-200 bg-slate-100/50 p-1">
                                  {lineas.map((linea) => (
                                    <button
                                      key={linea}
                                      type="button"
                                      aria-pressed={seguimientoResumenLinea === linea}
                                      onClick={() => setSeguimientoResumenLinea(linea)}
                                      className={`rounded-full px-4 py-2 text-[10px] font-bold uppercase tracking-widest transition-none ${seguimientoResumenLinea === linea ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                                    >
                                      <LocalizedText text={"Línea"} /> {linea}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                                <table className="w-full border-collapse text-center">
                                  <thead>
                                    <tr className="bg-slate-100">
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Sabor"} /></th>
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Jarabe requerido de cajas completadas"} /></th>
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Jarabe Real"} /></th>
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Diferencia"} /></th>
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200"><LocalizedText text={"Porcentaje"} /></th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {resumenMensualSeguimientoPorSaborLinea.items.length === 0 ? (
                                      <tr>
                                        <td colSpan={5} className="px-3 py-10 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                                          <LocalizedText text={"Sin registros para la línea"} /> {seguimientoResumenLinea} <LocalizedText text={"en este mes"} />
                                        </td>
                                      </tr>
                                    ) : (
                                      <>
                                        {resumenMensualSeguimientoPorSaborLinea.items.map((item) => (
                                          <tr key={item.sabor} className="even:bg-slate-50/60">
                                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap">{item.sabor}</td>
                                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100">{item.requerido.toFixed(2).replace('.', ',')}</td>
                                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100">{item.real.toFixed(2).replace('.', ',')}</td>
                                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100">{item.diff.toFixed(2).replace('.', ',')}</td>
                                            <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-b border-slate-100">{item.pct.toFixed(2).replace('.', ',')}%</td>
                                          </tr>
                                        ))}
                                        <tr className="bg-slate-100 font-bold">
                                          <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-r border-b border-slate-100 whitespace-nowrap">{resumenMensualSeguimientoPorSaborLinea.total.sabor}</td>
                                          <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-r border-b border-slate-100">{resumenMensualSeguimientoPorSaborLinea.total.requerido.toFixed(2).replace('.', ',')}</td>
                                          <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-r border-b border-slate-100">{resumenMensualSeguimientoPorSaborLinea.total.real.toFixed(2).replace('.', ',')}</td>
                                          <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-r border-b border-slate-100">{resumenMensualSeguimientoPorSaborLinea.total.diff.toFixed(2).replace('.', ',')}</td>
                                          <td className="px-2 py-1 text-[10px] font-black text-slate-700 border-b border-slate-100">{resumenMensualSeguimientoPorSaborLinea.total.pct.toFixed(2).replace('.', ',')}%</td>
                                        </tr>
                                      </>
                                    )}
                                  </tbody>
                                </table>
                              </div>
                              <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
                                <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2"><LocalizedText text={"Tendencia de pérdida por sabor - Línea"} /> {seguimientoResumenLinea}</h3>
                                {pctParetoDataPorLinea.length > 0 ? (
                                  <div style={{ height: 320 }}>
                                    <ResponsiveContainer width="100%" height="100%">
                                      <BarChart data={pctParetoDataPorLinea} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" />
                                        <XAxis dataKey="sabor" tick={{ fontSize: 10, fill: 'var(--chart-x-axis-tick)' }} interval={0} angle={-35} textAnchor="end" height={80} />
                                        <YAxis tick={{ fontSize: 10 }} />
                                        <Tooltip formatter={(value: number) => value.toFixed(2).replace('.', ',') + '%'} labelStyle={{ fontSize: 10 }} />
                                        <Legend />
                                        <Bar dataKey="pct" name="Porcentaje" fill="#0ea5e9" />
                                        <Line type="monotone" dataKey="cumPct" name="Acumulado %" stroke="#ef4444" />
                                      </BarChart>
                                    </ResponsiveContainer>
                                  </div>
                                ) : (
                                  <p className="text-[10px] text-slate-500 text-center py-8"><LocalizedText text={"No hay datos suficientes para mostrar la gráfica"} /></p>
                                )}
                              </div>
                            </>
                           ) : seguimientoResumenMensualSubsection === 'rendimiento-azucar' ? (
                            <>
                              <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                                <table className="w-full border-collapse text-center">
                                  <thead>
                                    <tr className="bg-slate-100">
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Sabor"} /></th>
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Jarabe requerido de cajas completadas"} /></th>
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Jarabe real"} /></th>
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200"><LocalizedText text={"Diferencia"} /></th>
                                      <th className="px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200"><LocalizedText text={"Azúcar por diferencia de jarabe terminado"} /></th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {rendimientoAzucar.items.length === 0 ? (
                                      <tr>
                                        <td colSpan={5} className="px-3 py-10 text-[10px] font-bold uppercase tracking-widest text-slate-400"><LocalizedText text={"Sin registros para este mes"} /></td>
                                      </tr>
                                    ) : rendimientoAzucar.items.map((item) => (
                                      <tr key={item.sabor} className="even:bg-slate-50/60">
                                        <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100 whitespace-nowrap">{item.sabor}</td>
                                        <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100">{item.requerido.toFixed(2).replace('.', ',')}</td>
                                        <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100">{item.real.toFixed(2).replace('.', ',')}</td>
                                        <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-r border-b border-slate-100">{item.diferencia.toFixed(2).replace('.', ',')}</td>
                                        <td className="px-2 py-1 text-[10px] font-bold text-slate-700 border-b border-slate-100">{item.azucar === null ? 'N/D' : item.azucar.toFixed(2).replace('.', ',')}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                  {rendimientoAzucar.items.length > 0 && (
                                    <tfoot>
                                      <tr className="bg-slate-100">
                                        <td className="px-2 py-1.5 text-[10px] font-black text-slate-700 text-center border-r border-t-2 border-slate-200"><LocalizedText text={"TOTAL"} /></td>
                                        <td className="px-2 py-1.5 text-[10px] font-black text-slate-700 border-r border-t-2 border-slate-200">{rendimientoAzucar.total.requerido.toFixed(2).replace('.', ',')}</td>
                                        <td className="px-2 py-1.5 text-[10px] font-black text-slate-700 border-r border-t-2 border-slate-200">{rendimientoAzucar.total.real.toFixed(2).replace('.', ',')}</td>
                                        <td className="px-2 py-1.5 text-[10px] font-black text-slate-700 border-r border-t-2 border-slate-200">{rendimientoAzucar.total.diferencia.toFixed(2).replace('.', ',')}</td>
                                        <td className="px-2 py-1.5 text-[10px] font-black text-slate-700 border-t-2 border-slate-200">{rendimientoAzucar.total.azucar.toFixed(2).replace('.', ',')}</td>
                                      </tr>
                                    </tfoot>
                                  )}
                                </table>
                              </div>
                              <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
                                <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2"><LocalizedText text={"Azúcar por diferencia de jarabe terminado por sabor"} /></h3>
                                {rendimientoAzucarPorSabor.length > 0 ? (
                                  <div style={{ height: 320 }}>
                                    <ResponsiveContainer width="100%" height="100%">
                                      <BarChart data={rendimientoAzucarPorSabor} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" />
                                        <XAxis dataKey="sabor" tick={{ fontSize: 10, fill: 'var(--chart-x-axis-tick)' }} interval={0} angle={-35} textAnchor="end" height={80} />
                                        <YAxis tick={{ fontSize: 10 }} />
                                        <Tooltip formatter={(value: number) => value.toFixed(2).replace('.', ',')} labelStyle={{ fontSize: 10 }} />
                                        <Legend />
                                        <Bar dataKey="azucar" name="Azúcar estimada" fill="#0ea5e9" />
                                        <Line type="monotone" dataKey="acumulado" name="Acumulado" stroke="#ef4444" />
                                      </BarChart>
                                    </ResponsiveContainer>
                                  </div>
                                ) : (
                                  <p className="text-[10px] text-slate-500 text-center py-8"><LocalizedText text={"No hay datos con factores de azúcar para mostrar la gráfica"} /></p>
                                )}
                              </div>
                            </>
                           ) : null}
                    </div>
                  </div>
                ) : (
                  (() => {
                    const lineaNum = seguimientoSubsection as number;
                    const filasAuto = filasAutoSeguimiento[lineaNum] ?? [];
                    const keyMap: Record<number, 'linea-1' | 'linea-2' | 'linea-3' | 'linea-4' | 'linea-5' | 'linea-6' | 'linea-7'> = {
                      1: 'linea-1',
                      2: 'linea-2',
                      3: 'linea-3',
                      4: 'linea-4',
                      5: 'linea-5',
                      6: 'linea-6',
                      7: 'linea-7',
                    };
                    return <SeguimientoLineaTable linea={keyMap[lineaNum]} label={`Línea ${lineaNum}`} filasAuto={filasAuto} />;
                  })()
                )}
              </div>
            </div>
          )}

          {activeSection !== 'creador-ordenes' && activeSection !== 'mermas-por-crear' && activeSection !== 'seguimiento-ordenes' && activeLinea === null && (
           <div className="bg-white rounded-[2.5rem] border border-slate-200 p-8">
             <div className="h-48 flex items-center justify-center text-slate-400">
                <p className="text-[10px] font-bold uppercase tracking-widest"><LocalizedText text={"Seleccione una línea para ver los datos"} /></p>
             </div>
           </div>
         )}

           {activeSection !== 'creador-ordenes' && activeSection !== 'mermas-por-crear' && activeSection !== 'seguimiento-ordenes' && activeLinea && (
              <div className="bg-white rounded-[2.5rem] border border-slate-200 p-4">
                {activeSection === 'carga-prod' ? (
                  <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
                    <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-100">
                      <div className="w-2 h-2 rounded-full bg-sky-500" />
                      <h4 className="font-black text-[10px] uppercase tracking-widest text-slate-700">
                         <LocalizedText text={"Línea"} /> {activeLinea}
                      </h4>
                    </div>
                    <div className="p-4">
                      {ordenesPorLinea.length === 0 && (
                        <div className="h-32 flex items-center justify-center text-slate-400">
                          <p className="text-[10px] font-bold uppercase tracking-widest"><LocalizedText text={"Sin órdenes registradas para esta línea"} /></p>
                        </div>
                      )}

                       <div id="ordenes-sap-export" className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-3">
                              {ordenesPorLinea.map((orden) => {
                                const colorClass = SABOR_COLORS[orden.sabor] || FALLBACK_COLOR;
                                const diasFiltrados = selectedFecha
                                  ? orden.dias.filter(dia => {
                                      const d = new Date(dia.fechaInicio + 'T12:00:00');
                                      if (isNaN(d.getTime())) return false;
                                      return d.getMonth() === selectedFecha.getMonth() && d.getFullYear() === selectedFecha.getFullYear();
                                    })
                                  : orden.dias;
                                return (
                                  <div key={orden.id} className="border border-slate-200 rounded-xl bg-white overflow-hidden" data-ordenes-sap-linea={orden.linea}>
                              <div className={`px-3 py-1.5 border-b border-slate-200 flex items-center justify-between ${colorClass}`}>
                                <p className="text-[10px] font-black uppercase tracking-widest truncate">
                                  {orden.sabor} <LocalizedText text={"- SEMANA"} /> {orden.semana}
                                </p>
                                <button
                                  onClick={() => eliminarOrden(orden.id)}
                                  className="text-[9px] font-black uppercase tracking-widest text-red-600 hover:text-red-800 transition-none"
                                >
                                  <LocalizedText text={"Eliminar orden"} />
                                </button>
                              </div>
                               {diasFiltrados.map((dia, diaIndex) => (
                                <div key={diaIndex}>
                                  <div className="flex items-center justify-between px-3 py-1 bg-slate-50 border-b border-slate-100">
                                    <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest">
                                      {formatDate(dia.fechaInicio)}
                                    </span>
                                    <button
                                      onClick={() => eliminarDia(orden.id, diaIndex)}
                                      className="text-[9px] font-black uppercase tracking-widest text-red-600 hover:text-red-800 transition-none"
                                    >
                                      <LocalizedText text={"Eliminar fecha"} />
                                    </button>
                                  </div>
                                  <div className="border-b border-slate-200">
                                  <div className="grid grid-cols-[80px_96px_1fr_80px_112px] gap-0">
                                    <div className="px-1 py-1 text-[9px] font-black text-slate-500 uppercase border-b border-r border-slate-200 bg-slate-50"><LocalizedText text={"Fecha"} /></div>
                                    <div className="px-1 py-1 text-[9px] font-black text-slate-500 uppercase border-b border-r border-slate-200 bg-slate-50"><LocalizedText text={"Ticket"} /></div>
                                    <div className="px-1 py-1 text-[9px] font-black text-slate-500 uppercase border-b border-r border-slate-200 bg-slate-50"><LocalizedText text={"Cajas"} /></div>
                                    <div className="px-1 py-1 text-[9px] font-black text-slate-500 uppercase border-b border-r border-slate-200 bg-slate-50"><LocalizedText text={"Total día"} /></div>
                                    <div className="px-1 py-1 text-[9px] font-black text-slate-500 uppercase border-b border-r border-slate-200 bg-slate-50"><LocalizedText text={"N° Orden"} /></div>

                                    <div className="px-1 py-1 text-[10px] font-bold text-slate-700 border-r border-slate-100 border-b border-slate-100 whitespace-nowrap">
                                      {formatDate(dia.fechaInicio)}
                                    </div>
                                    <div className="p-1 border-r border-slate-100 border-b border-slate-100">
                                      <Input value={dia.ticket1} onChange={(e) => updateDia(orden.id, diaIndex, 'ticket1', e.target.value)} placeholder={translate("Ticket")} className="h-7 text-[10px] font-bold rounded-md border-slate-100 bg-slate-50 px-1.5 w-full" />
                                    </div>
                                     <div className="p-1 border-r border-slate-100 border-b border-slate-100">
                                        <NumberInput value={dia.cajas1} onChange={(value: number) => updateDia(orden.id, diaIndex, 'cajas1', value)} className="h-7 text-center text-[10px] font-bold rounded-md border-slate-100 bg-slate-50 px-1.5 w-full" />
                                      </div>
                                    <div className="p-1 border-r border-slate-100 border-b border-slate-100">
                                      <Input value={calcularTotalDia(dia)} readOnly className="h-7 text-[10px] font-bold rounded-md border-slate-100 bg-slate-50 text-slate-900 px-1.5 w-full" />
                                    </div>
                                    <div className="p-1 border-b border-slate-100">
                                      <div className="flex items-center gap-1">
                                        <Input
                                          value={orden.ordenNumero}
                                          readOnly={!canEditOrderNumber}
                                          onChange={(e) => updateOrderNumber(orden.id, e.target.value)}
                                          className="h-7 text-[10px] font-bold rounded-md border-slate-100 bg-slate-50 text-slate-500 px-1.5 flex-1 min-w-0"
                                        />
                                        <button onClick={() => copiarAlPortapapeles(orden.ordenNumero)} className="h-7 w-7 flex items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-900 transition-none flex-shrink-0" title={translate("Copiar número de orden")}>
                                          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                                        </button>
                                      </div>
                                    </div>

                                    <div className="p-1 border-r border-slate-100 border-b border-slate-100"></div>
                                    <div className="p-1 border-r border-slate-100 border-b border-slate-100"></div>
                                     <div className="p-1 border-r border-slate-100 border-b border-slate-100">
                                        <NumberInput value={dia.cajas2} onChange={(value: number) => updateDia(orden.id, diaIndex, 'cajas2', value)} className="h-7 text-center text-[10px] font-bold rounded-md border-slate-100 bg-slate-50 px-1.5 w-full" />
                                      </div>
                                    <div className="p-1 border-r border-slate-100 border-b border-slate-100"></div>
                                    <div className="p-1 border-b border-slate-100"></div>

                                    <div className="p-1 border-r border-slate-100 border-b border-slate-100"></div>
                                    <div className="p-1 border-r border-slate-100 border-b border-slate-100">
                                      <Input value={dia.ticket2} onChange={(e) => updateDia(orden.id, diaIndex, 'ticket2', e.target.value)} placeholder={translate("Ticket")} className="h-7 text-[10px] font-bold rounded-md border-slate-100 bg-slate-50 px-1.5 w-full" />
                                    </div>
                                     <div className="p-1 border-r border-slate-100 border-b border-slate-100">
                                        <NumberInput value={dia.cajas3} onChange={(value: number) => updateDia(orden.id, diaIndex, 'cajas3', value)} className="h-7 text-center text-[10px] font-bold rounded-md border-slate-100 bg-slate-50 px-1.5 w-full" />
                                      </div>
                                    <div className="p-1 border-r border-slate-100 border-b border-slate-100"></div>
                                    <div className="p-1 border-b border-slate-100"></div>

                                    <div className="p-1 border-r border-slate-100 border-b border-slate-100"></div>
                                    <div className="p-1 border-r border-slate-100 border-b border-slate-100"></div>
                                     <div className="p-1 border-r border-slate-100 border-b border-slate-100">
                                        <NumberInput value={dia.cajas4} onChange={(value: number) => updateDia(orden.id, diaIndex, 'cajas4', value)} className="h-7 text-center text-[10px] font-bold rounded-md border-slate-100 bg-slate-50 px-1.5 w-full" />
                                      </div>
                                <div className="p-1 border-r border-slate-100 border-b border-slate-100"></div>
                                <div className="p-1 border-b border-slate-100"></div>
                              </div>
                              </div>
                            </div>
                          ))}
                          <div className="grid grid-cols-[80px_96px_1fr_80px_112px] gap-0">
                            <div className="p-1 border-r border-slate-100 border-b border-slate-100"></div>
                            <div className="p-1 border-r border-slate-100 border-b border-slate-100"></div>
                            <div className="p-1 border-r border-slate-100 border-b border-slate-100 font-black text-slate-900">
                               {diasFiltrados.reduce((sum, d) => sum + calcularTotalDia(d), 0)}
                            </div>
                            <div className="p-1 border-r border-slate-100 border-b border-slate-100"></div>
                            <div className="p-1 border-b border-slate-100"></div>
                          </div>
                          <div className="p-2 border-t border-slate-100">
                            <button
                              onClick={() => agregarDia(orden.id)}
                              className="w-full h-8 rounded-lg border border-dashed border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-slate-900 hover:border-slate-900 transition-none"
                            >
                              <LocalizedText text={"Agregar fecha"} />
                            </button>
                          </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                 ) : activeSection === 'dia-a-dia' && (activeSubsection === null || activeSubsection === 'dia') ? (
                  <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
                    <div className="flex items-center justify-between gap-2 px-6 py-4 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full bg-sky-500" />
                        <h4 className="font-black text-[10px] uppercase tracking-widest text-slate-700">
                           {fechaDiaADia ? format(fechaDiaADia, "eeee d/M/yyyy", { locale: dateLocale }) : "Día a día - Línea " + activeLinea}
                        </h4>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          onClick={exportarExcelDia}
                          className="pointer-events-auto h-8 pl-3 pr-4 rounded-full bg-blue-600 text-white font-black uppercase text-[9px] tracking-widest hover:bg-blue-700 transition-none shadow-sm active:scale-95 flex items-center gap-1.5 whitespace-nowrap flex-shrink-0"
                        >
                          <FileSpreadsheet className="h-3 w-3" />
                          <LocalizedText text={"Exportar archivo"} />
                        </Button>
                        <Button
                          size="sm"
                          onClick={exportarPDFdia}
                          className="pointer-events-auto h-8 pl-3 pr-4 rounded-full bg-blue-600 text-white font-black uppercase text-[9px] tracking-widest hover:bg-blue-700 transition-none shadow-sm active:scale-95 flex items-center gap-1.5 whitespace-nowrap flex-shrink-0"
                        >
                          <FileDown className="h-3 w-3" />
                          <LocalizedText text={"Exportar PDF"} />
                        </Button>
                      </div>
                    </div>
                    <div className="p-4">
                      <div id="tabla-dia-a-dia-export" className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                        <table className="w-full border-collapse text-center">
                          <thead>
                            <tr className="bg-slate-100">
                              <th className="sticky left-0 z-20 bg-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 w-36"><LocalizedText text={"Sabor"} /></th>
                              {[1,2,3,4,5,6,7].map(n => (
                                <th key={n} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[60px]"><LocalizedText text={"Línea"} /> {n}</th>
                              ))}
                              <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200 min-w-[50px]"><LocalizedText text={"Totales"} /></th>
                            </tr>
                          </thead>
                          <tbody>
                            {PRODUCT_LIST.map((sabor) => {
                              const totalSabor = [1,2,3,4,5,6,7].reduce((sum, l) => sum + (tablaDiaADia[sabor]?.[l] || 0), 0);
                              return (
                                <tr key={sabor} className="even:bg-slate-50/60">
                                  <td className="sticky left-0 z-10 bg-white even:bg-slate-50/60 px-2 py-0.5 text-[10px] font-bold text-slate-700 text-left border-r border-b border-slate-100 whitespace-nowrap">{sabor}</td>
                                  {[1,2,3,4,5,6,7].map(linea => (
                                    <td key={linea} className="px-1 py-0.5 border-r border-b border-slate-100">
                                      <input
                                        type="number"
                                        min="0"
                                        value={(tablaDiaADIAEdits[sabor]?.[linea] ?? tablaDiaADia[sabor]?.[linea] ?? 0)}
                                        onChange={(e) => {
                                          const valor = Math.max(0, parseInt(e.target.value) || 0);
                                          setTablaDiaADIAEdits(prev => ({
                                            ...prev,
                                            [sabor]: { ...prev[sabor], [linea]: valor }
                                          }));
                                        }}
                                        className="h-7 w-full rounded-md border border-slate-100 bg-white text-center text-[10px] font-bold text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-none"
                                      />
                                    </td>
                                  ))}
                                  <td className="px-2 py-0.5 text-[10px] font-black text-slate-900 border-b border-slate-100">{totalSabor}</td>
                                </tr>
                              );
                            })}
                            <tr className="bg-slate-100 font-black">
                              <td className="sticky left-0 z-20 bg-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-r border-b border-slate-200"><LocalizedText text={"Totales"} /></td>
                              {[1,2,3,4,5,6,7].map(linea => {
                                const totalColumna = PRODUCT_LIST.reduce((sum, sabor) => sum + (tablaDiaADIAEdits[sabor]?.[linea] ?? tablaDiaADia[sabor]?.[linea] ?? 0), 0);
                                return (
                                  <td key={linea} className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200">{totalColumna}</td>
                                );
                              })}
                              <td className="px-2 py-1.5 text-[10px] font-black text-slate-900 border-b border-slate-200">{PRODUCT_LIST.reduce((sum, sabor) => sum + [1,2,3,4,5,6,7].reduce((s, l) => s + (tablaDiaADIAEdits[sabor]?.[l] ?? tablaDiaADia[sabor]?.[l] ?? 0), 0), 0)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : activeSubsection === 'diurno' ? (
                  <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
                    <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-100">
                      <div className="w-2 h-2 rounded-full bg-sky-500" />
                      <h4 className="font-black text-[10px] uppercase tracking-widest text-slate-700">
                        <LocalizedText text={"Diurno -"} /> {fechaDiaADia ? format(fechaDiaADia, "eeee d/M/yyyy", { locale: dateLocale }) : 'Seleccione fecha'}
                      </h4>
                    </div>
                    <div className="p-4">
                      <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                        <table className="w-full border-collapse text-center">
                          <thead>
                            <tr className="bg-slate-100">
                              <th className="sticky left-0 z-20 bg-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 w-36"><LocalizedText text={"Sabor"} /></th>
                              {[1,2,3,4,5,6,7].map(n => (
                                <th key={n} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[60px]"><LocalizedText text={"Línea"} /> {n}</th>
                              ))}
                              <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200 min-w-[50px]"><LocalizedText text={"Totales"} /></th>
                            </tr>
                          </thead>
                          <tbody>
                            {PRODUCT_LIST.map((sabor) => {
                              const totalSabor = [1,2,3,4,5,6,7].reduce((sum, l) => sum + (tablaTurnoEdits['diurno']?.[sabor]?.[l] ?? (tablaTurnoDiurnoAuto[sabor]?.[l] || 0)), 0);
                              return (
                                <tr key={sabor} className="even:bg-slate-50/60">
                                  <td className="sticky left-0 z-10 bg-white even:bg-slate-50/60 px-2 py-0.5 text-[10px] font-bold text-slate-700 text-left border-r border-b border-slate-100 whitespace-nowrap">{sabor}</td>
                                  {[1,2,3,4,5,6,7].map(linea => (
                                    <td key={linea} className="px-1 py-0.5 border-r border-b border-slate-100">
                                      <input
                                        type="number"
                                        min="0"
                                        value={(tablaTurnoEdits['diurno']?.[sabor]?.[linea] ?? (tablaTurnoDiurnoAuto[sabor]?.[linea] || 0))}
                                        onChange={(e) => {
                                          const valor = Math.max(0, parseInt(e.target.value) || 0);
                                          setTablaTurnoEdits(prev => ({
                                            ...prev,
                                            diurno: {
                                              ...prev.diurno,
                                              [sabor]: { ...(prev.diurno?.[sabor] || {}), [linea]: valor }
                                            }
                                          }));
                                        }}
                                        className="h-7 w-full rounded-md border border-slate-100 bg-white text-center text-[10px] font-bold text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-none"
                                      />
                                    </td>
                                  ))}
                                  <td className="px-2 py-0.5 text-[10px] font-black text-slate-900 border-b border-slate-100">{totalSabor}</td>
                                </tr>
                              );
                            })}
                            <tr className="bg-slate-100 font-black">
                              <td className="sticky left-0 z-20 bg-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-r border-b border-slate-200"><LocalizedText text={"Totales"} /></td>
                              {[1,2,3,4,5,6,7].map(linea => {
                                const totalColumna = PRODUCT_LIST.reduce((sum, sabor) => sum + (tablaTurnoEdits['diurno']?.[sabor]?.[linea] ?? (tablaTurnoDiurnoAuto[sabor]?.[linea] || 0)), 0);
                                return (
                                  <td key={linea} className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200">{totalColumna}</td>
                                );
                              })}
                              <td className="px-2 py-1.5 text-[10px] font-black text-slate-900 border-b border-slate-200">
                                {PRODUCT_LIST.reduce((sum, sabor) => sum + [1,2,3,4,5,6,7].reduce((s, l) => s + (tablaTurnoEdits['diurno']?.[sabor]?.[l] ?? (tablaTurnoDiurnoAuto[sabor]?.[l] || 0)), 0), 0)}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : activeSubsection === 'nocturno' ? (
                  <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
                    <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-100">
                      <div className="w-2 h-2 rounded-full bg-sky-500" />
                      <h4 className="font-black text-[10px] uppercase tracking-widest text-slate-700">
                        <LocalizedText text={"Nocturno -"} /> {fechaDiaADia ? format(fechaDiaADia, "eeee d/M/yyyy", { locale: dateLocale }) : 'Seleccione fecha'}
                      </h4>
                    </div>
                    <div className="p-4">
                      <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                        <table className="w-full border-collapse text-center">
                          <thead>
                            <tr className="bg-slate-100">
                              <th className="sticky left-0 z-20 bg-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 w-36"><LocalizedText text={"Sabor"} /></th>
                              {[1,2,3,4,5,6,7].map(n => (
                                <th key={n} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[60px]"><LocalizedText text={"Línea"} /> {n}</th>
                              ))}
                              <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200 min-w-[50px]"><LocalizedText text={"Totales"} /></th>
                            </tr>
                          </thead>
                          <tbody>
                            {PRODUCT_LIST.map((sabor) => {
                              const totalSabor = [1,2,3,4,5,6,7].reduce((sum, l) => sum + (tablaTurnoEdits['nocturno']?.[sabor]?.[l] ?? (tablaTurnoNocturnoAuto[sabor]?.[l] || 0)), 0);
                              return (
                                <tr key={sabor} className="even:bg-slate-50/60">
                                  <td className="sticky left-0 z-10 bg-white even:bg-slate-50/60 px-2 py-0.5 text-[10px] font-bold text-slate-700 text-left border-r border-b border-slate-100 whitespace-nowrap">{sabor}</td>
                                  {[1,2,3,4,5,6,7].map(linea => (
                                    <td key={linea} className="px-1 py-0.5 border-r border-b border-slate-100">
                                      <input
                                        type="number"
                                        min="0"
                                        value={(tablaTurnoEdits['nocturno']?.[sabor]?.[linea] ?? (tablaTurnoNocturnoAuto[sabor]?.[linea] || 0))}
                                        onChange={(e) => {
                                          const valor = Math.max(0, parseInt(e.target.value) || 0);
                                          setTablaTurnoEdits(prev => ({
                                            ...prev,
                                            nocturno: {
                                              ...prev.nocturno,
                                              [sabor]: { ...(prev.nocturno?.[sabor] || {}), [linea]: valor }
                                            }
                                          }));
                                        }}
                                        className="h-7 w-full rounded-md border border-slate-100 bg-white text-center text-[10px] font-bold text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-none"
                                      />
                                    </td>
                                  ))}
                                  <td className="px-2 py-0.5 text-[10px] font-black text-slate-900 border-b border-slate-100">{totalSabor}</td>
                                </tr>
                              );
                            })}
                            <tr className="bg-slate-100 font-black">
                              <td className="sticky left-0 z-20 bg-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-r border-b border-slate-200"><LocalizedText text={"Totales"} /></td>
                              {[1,2,3,4,5,6,7].map(linea => {
                                const totalColumna = PRODUCT_LIST.reduce((sum, sabor) => sum + (tablaTurnoEdits['nocturno']?.[sabor]?.[linea] ?? (tablaTurnoNocturnoAuto[sabor]?.[linea] || 0)), 0);
                                return (
                                  <td key={linea} className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200">{totalColumna}</td>
                                );
                              })}
                              <td className="px-2 py-1.5 text-[10px] font-black text-slate-900 border-b border-slate-200">
                                {PRODUCT_LIST.reduce((sum, sabor) => sum + [1,2,3,4,5,6,7].reduce((s, l) => s + (tablaTurnoEdits['nocturno']?.[sabor]?.[l] ?? (tablaTurnoNocturnoAuto[sabor]?.[l] || 0)), 0), 0)}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                  ) : activeSection === 'prodt-semanal' ? (
                    <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
                      <div className="flex items-center justify-end gap-2 px-6 py-4 border-b border-slate-100">
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                          {selectedFechaProdtSemanal ? `Semana ${getISOWeek(selectedFechaProdtSemanal)}` : 'SEMANA'}
                        </span>
                        <Button
                          size="sm"
                          onClick={exportarPDFProdtSemanal}
                          className="pointer-events-auto h-8 pl-3 pr-4 rounded-full bg-blue-600 text-white font-black uppercase text-[9px] tracking-widest hover:bg-blue-700 transition-none shadow-sm active:scale-95 flex items-center gap-1.5 whitespace-nowrap flex-shrink-0"
                        >
                          <FileDown className="h-3 w-3" />
                          <LocalizedText text={"Exportar PDF"} />
                        </Button>
                      </div>
                      <div className="p-4">
                        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                          <table className="w-full border-collapse text-center">
                            <thead>
                              <tr className="bg-slate-100">
                                <th className="sticky left-0 z-20 bg-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 w-36"><LocalizedText text={"Sabor"} /></th>
                                {[1,2,3,4,5,6,7,8].map(n => (
                                <th key={n} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[60px]"><LocalizedText text={"Línea"} /> {n}</th>
                                ))}
                                <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200 min-w-[50px]"><LocalizedText text={"Totales"} /></th>
                              </tr>
                            </thead>
                            <tbody>
                              {PRODUCT_LIST.map((sabor) => {
                                const totalSabor = [1,2,3,4,5,6,7,8].reduce((sum, l) => sum + (tablaProdtSemanalEdits[sabor]?.[l] ?? (prodtSemanalTabla[sabor]?.[l] || 0)), 0);
                                return (
                                  <tr key={sabor} className="even:bg-slate-50/60">
                                    <td className="sticky left-0 z-10 bg-white even:bg-slate-50/60 px-2 py-0.5 text-[10px] font-bold text-slate-700 text-left border-r border-b border-slate-100 whitespace-nowrap">{sabor}</td>
                                    {[1,2,3,4,5,6,7,8].map(linea => (
                                      <td key={linea} className="px-1 py-0.5 border-r border-b border-slate-100">
                                        <input
                                          type="number"
                                          min="0"
                                          value={(tablaProdtSemanalEdits[sabor]?.[linea] ?? (prodtSemanalTabla[sabor]?.[linea] || 0))}
                                          onChange={(e) => {
                                            const valor = Math.max(0, parseInt(e.target.value) || 0);
                                            setTablaProdtSemanalEdits(prev => ({
                                              ...prev,
                                              [sabor]: { ...prev[sabor], [linea]: valor }
                                            }));
                                          }}
                                          className="h-7 w-full rounded-md border border-slate-100 bg-white text-center text-[10px] font-bold text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-none"
                                        />
                                      </td>
                                    ))}
                                    <td className="px-2 py-0.5 text-[10px] font-black text-slate-900 border-b border-slate-100">{totalSabor}</td>
                                  </tr>
                                );
                              })}
                              <tr className="bg-slate-100 font-black">
                                <td className="sticky left-0 z-20 bg-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-r border-b border-slate-200"><LocalizedText text={"Totales"} /></td>
                                {[1,2,3,4,5,6,7,8].map(linea => {
                                  const totalColumna = PRODUCT_LIST.reduce((sum, sabor) => sum + (tablaProdtSemanalEdits[sabor]?.[linea] ?? (prodtSemanalTabla[sabor]?.[linea] || 0)), 0);
                                  return (
                                    <td key={linea} className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200">{totalColumna}</td>
                                  );
                                })}
                                <td className="px-2 py-1.5 text-[10px] font-black text-slate-900 border-b border-slate-200">
                                  {PRODUCT_LIST.reduce((sum, sabor) => sum + [1,2,3,4,5,6,7,8].reduce((s, l) => s + (tablaProdtSemanalEdits[sabor]?.[l] ?? (prodtSemanalTabla[sabor]?.[l] || 0)), 0), 0)}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                     </div>
                   ) : activeSection === 'resumen-mensual' ? (
                      <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
                        <div className="flex items-center justify-end gap-2 px-6 py-4 border-b border-slate-100">
                          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                            {selectedFecha ? format(selectedFecha, 'MMMM yyyy', { locale: dateLocale }).toUpperCase() : ''}
                          </span>
                           <Button
                             size="sm"
                             onClick={exportarPDFResumenMensual}
                             className="pointer-events-auto h-8 pl-3 pr-4 rounded-full bg-blue-600 text-white font-black uppercase text-[9px] tracking-widest hover:bg-blue-700 transition-none shadow-sm active:scale-95 flex items-center gap-1.5 whitespace-nowrap flex-shrink-0"
                           >
                             <FileDown className="h-3 w-3" />
                             <LocalizedText text={"Exportar PDF"} />
                           </Button>
                           <Button
                             size="sm"
                             onClick={exportarExcelResumenMensual}
                             className="pointer-events-auto h-8 pl-3 pr-4 rounded-full bg-emerald-600 text-white font-black uppercase text-[9px] tracking-widest hover:bg-emerald-700 transition-none shadow-sm active:scale-95 flex items-center gap-1.5 whitespace-nowrap flex-shrink-0"
                           >
                             <FileSpreadsheet className="h-3 w-3" />
                             <LocalizedText text={"Exportar Excel"} />
                           </Button>
                           <Button
                             size="sm"
                             onClick={exportarImagenResumenMensual}
                             className="pointer-events-auto h-8 pl-3 pr-4 rounded-full bg-blue-600 text-white font-black uppercase text-[9px] tracking-widest hover:bg-blue-700 transition-none shadow-sm active:scale-95 flex items-center gap-1.5 whitespace-nowrap flex-shrink-0"
                           >
                             <Image className="h-3 w-3" />
                             <LocalizedText text={"Exportar Imagen"} />
                           </Button>
                        </div>
                      <div className="p-4">
                        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                          <table className="w-full border-collapse text-center">
                            <thead>
                              <tr className="bg-slate-100">
                                <th className="sticky left-0 z-20 bg-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 w-36"><LocalizedText text={"Sabor"} /></th>
                                 {[1,2,3,4].map(n => (
                                   <th key={n} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[60px]"><LocalizedText text={"Línea"} /> {n}</th>
                                 ))}
                                 <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[60px]"><LocalizedText text={"Total 2L"} /></th>
                                 {[5,6,7,8].map(n => (
                                   <th key={n} className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-r border-slate-200 min-w-[60px]"><LocalizedText text={"Línea"} /> {n}</th>
                                 ))}
                                <th className="px-1 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200 min-w-[50px]"><LocalizedText text={"Totales"} /></th>
                              </tr>
                            </thead>
                            <tbody>
                              {PRODUCT_LIST.map((sabor) => {
                                const l1 = tablaResumenMensualEdits[sabor]?.[1] ?? (resumenMensualTabla[sabor]?.[1] || 0);
                                const l2 = tablaResumenMensualEdits[sabor]?.[2] ?? (resumenMensualTabla[sabor]?.[2] || 0);
                                const l3 = tablaResumenMensualEdits[sabor]?.[3] ?? (resumenMensualTabla[sabor]?.[3] || 0);
                                const l4 = tablaResumenMensualEdits[sabor]?.[4] ?? (resumenMensualTabla[sabor]?.[4] || 0);
                                const l5 = tablaResumenMensualEdits[sabor]?.[5] ?? (resumenMensualTabla[sabor]?.[5] || 0);
                                const l6 = tablaResumenMensualEdits[sabor]?.[6] ?? (resumenMensualTabla[sabor]?.[6] || 0);
                                const l7 = tablaResumenMensualEdits[sabor]?.[7] ?? (resumenMensualTabla[sabor]?.[7] || 0);
                                const l8 = tablaResumenMensualEdits[sabor]?.[8] ?? (resumenMensualTabla[sabor]?.[8] || 0);
                                const total2L = l1 + l2 + l3 + l4;
                                const totalSabor = l1 + l2 + l3 + l4 + l5 + l6 + l7 + l8;
                                return (
                                  <tr key={sabor} className="even:bg-slate-50/60">
                                    <td className="sticky left-0 z-10 bg-white even:bg-slate-50/60 px-2 py-0.5 text-[10px] font-bold text-slate-700 text-left border-r border-b border-slate-100 whitespace-nowrap">{sabor}</td>
                                    {[1,2,3,4].map(linea => (
                                      <td key={linea} className="px-1 py-0.5 border-r border-b border-slate-100">
                                        <input
                                          type="number"
                                          min="0"
                                          value={(tablaResumenMensualEdits[sabor]?.[linea] ?? (resumenMensualTabla[sabor]?.[linea] || 0))}
                                          onChange={(e) => {
                                            const valor = Math.max(0, parseInt(e.target.value) || 0);
                                            setTablaResumenMensualEdits(prev => ({
                                              ...prev,
                                              [sabor]: { ...prev[sabor], [linea]: valor }
                                            }));
                                          }}
                                          className="h-7 w-full rounded-md border border-slate-100 bg-white text-center text-[10px] font-bold text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-none"
                                        />
                                      </td>
                                    ))}
                                    <td className="px-1 py-0.5 border-r border-b border-slate-100 text-center">
                                      <span className="text-[10px] font-black text-slate-900">{total2L}</span>
                                    </td>
                                    {[5,6,7,8].map(linea => (
                                      <td key={linea} className="px-1 py-0.5 border-r border-b border-slate-100">
                                        <input
                                          type="number"
                                          min="0"
                                          value={(tablaResumenMensualEdits[sabor]?.[linea] ?? (resumenMensualTabla[sabor]?.[linea] || 0))}
                                          onChange={(e) => {
                                            const valor = Math.max(0, parseInt(e.target.value) || 0);
                                            setTablaResumenMensualEdits(prev => ({
                                              ...prev,
                                              [sabor]: { ...prev[sabor], [linea]: valor }
                                            }));
                                          }}
                                          className="h-7 w-full rounded-md border border-slate-100 bg-white text-center text-[10px] font-bold text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-none"
                                        />
                                      </td>
                                    ))}
                                    <td className="px-2 py-0.5 text-[10px] font-black text-slate-900 border-b border-slate-100">{totalSabor}</td>
                                  </tr>
                                );
                              })}
                              <tr className="bg-slate-100 font-black">
                                <td className="sticky left-0 z-20 bg-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-widest border-r border-b border-slate-200"><LocalizedText text={"Totales"} /></td>
                                {[1,2,3,4].map(linea => {
                                  const totalColumna = PRODUCT_LIST.reduce((sum, sabor) => sum + (tablaResumenMensualEdits[sabor]?.[linea] ?? (resumenMensualTabla[sabor]?.[linea] || 0)), 0);
                                  return (
                                    <td key={linea} className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200">{totalColumna}</td>
                                  );
                                })}
                                <td className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200">
                                  {PRODUCT_LIST.reduce((sum, sabor) => {
                                    const l1 = tablaResumenMensualEdits[sabor]?.[1] ?? (resumenMensualTabla[sabor]?.[1] || 0);
                                    const l2 = tablaResumenMensualEdits[sabor]?.[2] ?? (resumenMensualTabla[sabor]?.[2] || 0);
                                    const l3 = tablaResumenMensualEdits[sabor]?.[3] ?? (resumenMensualTabla[sabor]?.[3] || 0);
                                    const l4 = tablaResumenMensualEdits[sabor]?.[4] ?? (resumenMensualTabla[sabor]?.[4] || 0);
                                    return sum + l1 + l2 + l3 + l4;
                                  }, 0)}
                                </td>
                                {[5,6,7,8].map(linea => {
                                  const totalColumna = PRODUCT_LIST.reduce((sum, sabor) => sum + (tablaResumenMensualEdits[sabor]?.[linea] ?? (resumenMensualTabla[sabor]?.[linea] || 0)), 0);
                                  return (
                                    <td key={linea} className="px-1 py-1.5 text-[10px] font-black text-slate-900 border-r border-b border-slate-200">{totalColumna}</td>
                                  );
                                })}
                                <td className="px-2 py-1.5 text-[10px] font-black text-slate-900 border-b border-slate-200">
                                  {PRODUCT_LIST.reduce((sum, sabor) => sum + [1,2,3,4,5,6,7,8].reduce((s, l) => s + (tablaResumenMensualEdits[sabor]?.[l] ?? (resumenMensualTabla[sabor]?.[l] || 0)), 0), 0)}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  ) : (
                   <div className="border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
                     <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-100">
                       <div className="w-2 h-2 rounded-full bg-sky-500" />
                       <h4 className="font-black text-[10px] uppercase tracking-widest text-slate-700">
                         <LocalizedText text={"Por Turno - Línea"} /> {activeLinea}
                       </h4>
                     </div>
                     <div className="p-4">
                       <div className="h-32 flex items-center justify-center text-slate-400">
                         <p className="text-[10px] font-bold uppercase tracking-widest"><LocalizedText text={"Seleccione turno"} /></p>
                       </div>
                     </div>
                   </div>
                 )}
              </div>
            )}
 

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
         <DialogContent className="sm:max-w-[520px] rounded-3xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl text-slate-900">
              <LocalizedText text={"Nueva Orden"} /> {dialogLinea ? `- Línea ${dialogLinea}` : ''}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-5 py-2">
            <div className="grid gap-2">
              <Label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1"><LocalizedText text={"Sabor"} /></Label>
              <Select value={sabor} onValueChange={setSabor}>
                <SelectTrigger className="h-11 rounded-xl border-slate-100 bg-slate-50 font-bold text-sm">
                  <SelectValue placeholder={translate("Seleccione un sabor")} />
                </SelectTrigger>
                <SelectContent>
                  {PRODUCT_LIST.map((flavor) => (
                    <SelectItem key={flavor} value={flavor} className="font-bold">
                      {flavor}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1"><LocalizedText text={"número de Orden"} /></Label>
              <Input
                value={ordenNumero}
                onChange={(e) => setOrdenNumero(e.target.value)}
                placeholder={translate("Ej: 00123456")}
                className="h-11 rounded-xl border-slate-100 bg-slate-50 font-bold text-sm"
              />
            </div>

            <div className="grid gap-2">
              <Label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1"><LocalizedText text={"Fecha de Inicio"} /></Label>
              <Input
                type="date"
                value={fechaInicio}
                onChange={(e) => setFechaInicio(e.target.value)}
                className="h-11 rounded-xl border-slate-100 bg-slate-50 font-bold text-sm"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              onClick={handleCreate}
              disabled={!sabor || !ordenNumero || !fechaInicio}
              className="w-full h-11 rounded-xl bg-slate-900 text-white font-black uppercase text-[10px] tracking-widest hover:bg-slate-800 transition-none shadow-sm disabled:opacity-50"
            >
              <LocalizedText text={"Crear"} />
            </Button>
          </DialogFooter>
        </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
