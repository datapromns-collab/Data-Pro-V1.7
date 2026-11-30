"use client";


import { LocalizedText , useLanguage } from '@/components/LanguageProvider';import { useMemo, useState, useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { getWeekDays, getWeeksInMonth, PRODUCT_LIST, ALL_LINES_SUMMARY } from '@/lib/planner-utils';
import { format, startOfDay, addDays, setHours, setMinutes, parseISO, startOfMonth, endOfMonth, isWithinInterval, eachDayOfInterval, startOfWeek, getDaysInMonth } from 'date-fns';
import { es } from 'date-fns/locale';
import { BarChart3, Package, Layers, FileDown, CheckCircle2, FileSpreadsheet, CalendarDays, TrendingUp } from 'lucide-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ChartConfig, ChartContainer, ChartTooltipContent } from '@/components/ui/chart';
import { Bar, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer, Line, ComposedChart } from 'recharts';
import { cn } from '@/lib/utils';
import DiaADiaSection from '@/components/planner/DiaADiaSection';
import { useOrdenesSap } from '@/hooks/use-ordenes-sap';

interface WeeklyData {
  tasks: any[];
  realProduction: Record<string, Record<string, Record<string, number>>>;
}

interface AdminReportToolProps {
  view: 'production' | 'compliance';
  weeklyData: Record<string, WeeklyData>;
  currentWeekKey: string;
  realProduction: Record<string, Record<string, Record<string, number>>>;
  updateRealProduction: (lineId: string, flavor: string, dateKey: string, quantity: number) => void;
  onPrintMonthly?: (month: string, year: string) => void;
  onPrintCompliance?: () => void;
  onPrintMonthlyCompliance?: (month: string, year: string) => void;
   onPrintWeeklySummary?: (weekStart: string) => void;
   allowedProductionTabs?: ('dia-a-dia' | 'weekly' | 'weekly-summary' | 'monthly')[];
   showSignatureButton?: boolean;
   onPrintMonthlyWithSignature?: (month: string, year: string) => void;
 }

const LINES = ["1", "2", "3", "4", "5", "6", "7", "8"];
const DAYS_NAMES = ['LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO', 'DOMINGO'];
const CURRENT_YEAR = new Date().getFullYear();

const chartConfig = {
  planned: {
    label: "Planificado",
    color: "hsl(var(--primary))",
  },
  real: {
    label: "Producción",
    color: "#10b981",
  },
  compliance: {
    label: "Cumplimiento %",
    color: "#f59e0b",
  },
} satisfies ChartConfig;

export function AdminReportTool({ 
  view, 
  weeklyData, 
  currentWeekKey, 
  realProduction, 
  updateRealProduction, 
   onPrintMonthly, 
  onPrintCompliance,
  onPrintMonthlyCompliance,
  onPrintWeeklySummary,
  allowedProductionTabs,
  showSignatureButton = false,
  onPrintMonthlyWithSignature,
}: AdminReportToolProps) {
  const { dateLocale, translate } = useLanguage();
  const [weekSelectorMonth, setWeekSelectorMonthRaw] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('admin-report-week-month');
      if (saved) return saved;
    }
    const initial = currentWeekKey ? parseISO(currentWeekKey) : new Date();
    return format(initial, 'yyyy-MM');
  });
  const [selectedWeekStart, setSelectedWeekStartRaw] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('admin-report-week-start');
      if (saved) return saved;
    }
    return currentWeekKey || format(new Date(), 'yyyy-MM-dd');
  });
  const [productionSubTab, setProductionTab] = useState<string>(allowedProductionTabs?.[0] ?? 'dia-a-dia');
  const [complianceSubTab, setComplianceTab] = useState('weekly');
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'MM'));
  const [selectedYear, setSelectedYear] = useState(format(new Date(), 'yyyy'));

  const setWeekSelectorMonth = (value: string) => {
    setWeekSelectorMonthRaw(value);
    if (typeof window !== 'undefined') {
      localStorage.setItem('admin-report-week-month', value);
    }
  };

  const setSelectedWeekStart = (value: string) => {
    setSelectedWeekStartRaw(value);
    if (typeof window !== 'undefined') {
      localStorage.setItem('admin-report-week-start', value);
    }
  };

  const selectedWeekKey = useMemo(() => {
    const d = parseISO(selectedWeekStart);
    const start = startOfWeek(d, { weekStartsOn: 1 });
    return format(start, 'yyyy-MM-dd');
  }, [selectedWeekStart]);

  const selectedWeekData = weeklyData[selectedWeekKey] || { tasks: [], realProduction: {} };
  const selectedTasks = selectedWeekData.tasks;

  const weeklyWeekStart = useMemo(() => parseISO(selectedWeekStart), [selectedWeekStart]);
  const weekDays = useMemo(() => getWeekDays(weeklyWeekStart), [weeklyWeekStart]);

  const visibleWeekDays = useMemo(() => {
    const [y, m] = weekSelectorMonth.split('-').map(Number);
    const monthStart = startOfMonth(new Date(y, m - 1));
    const monthEnd = endOfMonth(monthStart);

    return weekDays.filter(day => {
      const d = new Date(day);
      d.setHours(0, 0, 0, 0);
      return d >= monthStart && d <= monthEnd;
    });
  }, [weekDays, weekSelectorMonth]);

  const complianceWeekDays = useMemo(() => {
    const parsed = parseISO(selectedWeekStart);
    return getWeekDays(parsed);
  }, [selectedWeekStart]);

  const weekOptions = useMemo(() => {
    const [y, m] = weekSelectorMonth.split('-').map(Number);
    const base = new Date(y, m - 1, 15);
    return getWeeksInMonth(base).map(week => {
      const start = week[0];
      const end = week[6];
      const value = format(start, 'yyyy-MM-dd');
      const label = `${format(start, 'd/M', { locale: dateLocale })} - ${format(end, 'd/M', { locale: dateLocale })}`;
      return { value, label };
    });
  }, [weekSelectorMonth]);

  const handleWeekChange = (weekStart: string) => {
    setSelectedWeekStart(weekStart);
    const weekStartDate = parseISO(weekStart);
    const month = format(weekStartDate, 'yyyy-MM');
    setWeekSelectorMonth(month);
  };

  const allowedTabs = allowedProductionTabs && allowedProductionTabs.length > 0
    ? allowedProductionTabs
    : (['dia-a-dia', 'weekly', 'weekly-summary', 'monthly'] as const);

  useEffect(() => {
    if (!allowedTabs.includes(productionSubTab as any)) {
      setProductionTab(allowedTabs[0]);
    }
  }, [allowedTabs, productionSubTab]);

  const getFlavorScheduledQty = (lineId: string, flavor: string, day: Date) => {
    const dayStart = setMinutes(setHours(startOfDay(day), 7), 0);
    const dayEnd = addDays(dayStart, 1);

    return selectedTasks
      .filter(t => t.lineId === lineId && t.name === flavor)
      .reduce((acc, task) => {
        const intersectionStart = task.startTime > dayStart ? task.startTime : dayStart;
        const intersectionEnd = task.endTime < dayEnd ? task.endTime : dayEnd;

        if (intersectionStart < intersectionEnd) {
          const intersectionMinutes = (intersectionEnd.getTime() - intersectionStart.getTime()) / (1000 * 60);
          const totalTaskMinutes = (task.endTime.getTime() - task.startTime.getTime()) / (1000 * 60);
          
          if (totalTaskMinutes > 0) {
            const proportionalQty = (intersectionMinutes / totalTaskMinutes) * (task.quantity || 0);
            return acc + proportionalQty;
          }
        }
        return acc;
      }, 0);
  };

  const getLineDailyPlanned = (lineId: string, day: Date) => {
    const dayStart = setMinutes(setHours(startOfDay(day), 7), 0);
    const dayEnd = addDays(dayStart, 1);

    return selectedTasks
      .filter(t => t.lineId === lineId && t.quantity > 0)
      .reduce((acc, task) => {
        const intersectionStart = task.startTime > dayStart ? task.startTime : dayStart;
        const intersectionEnd = task.endTime < dayEnd ? task.endTime : dayEnd;

        if (intersectionStart < intersectionEnd) {
          const intersectionMinutes = (intersectionEnd.getTime() - intersectionStart.getTime()) / (1000 * 60);
          const totalTaskMinutes = (task.endTime.getTime() - task.startTime.getTime()) / (1000 * 60);
          
          if (totalTaskMinutes > 0) {
            const proportionalQty = (intersectionMinutes / totalTaskMinutes) * (task.quantity || 0);
            return acc + proportionalQty;
          }
        }
        return acc;
      }, 0);
  };

  const { ordenes: ordenesSap } = useOrdenesSap();

  const realProductionAuto = useMemo(() => {
    const result: Record<string, Record<string, Record<string, number>>> = {};
    ordenesSap.forEach(orden => {
      const lineId = String(orden.linea);
      orden.dias.forEach(dia => {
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
  }, [ordenesSap]);

  const lineData = useMemo(() => {
    return LINES.map(lineId => {
      const flavors = PRODUCT_LIST.map(flavor => {
        const dailyData = visibleWeekDays.map(day => {
          const dateKey = format(day, 'yyyy-MM-dd');
          const scheduled = getFlavorScheduledQty(lineId, flavor, day);
          const real = realProductionAuto[lineId]?.[flavor]?.[dateKey] || 0;
          return { day, dateKey, scheduled, real };
        });
        
        const weeklyTotalReal = dailyData.reduce((a, b) => a + (b.real || 0), 0);
        return { flavor, dailyData, weeklyTotalReal };
      });
      
      const lineWeeklyTotal = flavors.reduce((acc, f) => acc + f.weeklyTotalReal, 0);
      
      return { lineId, flavors, lineWeeklyTotal };
    });
  }, [selectedTasks, visibleWeekDays, realProductionAuto]);

  const monthlyComplianceData = useMemo(() => {
    const yearNum = parseInt(selectedYear);
    const monthNum = parseInt(selectedMonth);
    if (isNaN(yearNum) || isNaN(monthNum)) return [];

    const monthStart = startOfMonth(new Date(yearNum, monthNum - 1));
    const monthEnd = endOfMonth(monthStart);
    const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

    const allMonthTasks = daysInMonth.reduce((acc, day) => {
      const weekKey = format(startOfWeek(day, { weekStartsOn: 1 }), 'yyyy-MM-dd');
      const weekData = weeklyData[weekKey];
      if (weekData && weekData.tasks) {
        weekData.tasks.forEach(task => {
          if (!acc.some((t: any) => t.id === task.id)) {
            acc.push(task);
          }
        });
      }
      return acc;
    }, [] as any[]);

    return LINES.map(lineId => {
      let totalPlanned = 0;
      let totalReal = 0;

      daysInMonth.forEach(day => {
        const dayStart = setMinutes(setHours(startOfDay(day), 7), 0);
        const dayEnd = addDays(dayStart, 1);

        totalPlanned += allMonthTasks
          .filter(t => t.lineId === lineId && t.quantity > 0)
          .reduce((acc, task) => {
            const intersectionStart = task.startTime > dayStart ? task.startTime : dayStart;
            const intersectionEnd = task.endTime < dayEnd ? task.endTime : dayEnd;

            if (intersectionStart < intersectionEnd) {
              const intersectionMinutes = (intersectionEnd.getTime() - intersectionStart.getTime()) / (1000 * 60);
              const totalTaskMinutes = (task.endTime.getTime() - task.startTime.getTime()) / (1000 * 60);
              
              if (totalTaskMinutes > 0) {
                const proportionalQty = (intersectionMinutes / totalTaskMinutes) * (task.quantity || 0);
                return acc + proportionalQty;
              }
            }
            return acc;
          }, 0);

        PRODUCT_LIST.forEach(product => {
          const dateKey = format(day, 'yyyy-MM-dd');
          totalReal += realProductionAuto[lineId]?.[product]?.[dateKey] || 0;
        });
      });

      const compliance = totalPlanned > 0 ? (totalReal / totalPlanned) * 100 : (totalReal > 0 ? 100 : 0);

      return {
        lineLabel: `Línea ${lineId}`,
        lineShort: `L${lineId}`,
        planned: Math.round(totalPlanned),
        real: Math.round(totalReal),
        compliance: parseFloat(compliance.toFixed(2))
      };
    });
  }, [weeklyData, realProductionAuto, selectedMonth, selectedYear]);

  const totalCratesWeek = useMemo(() => 
    lineData.reduce((acc, l) => acc + l.lineWeeklyTotal, 0),
    [lineData]
  );

  const tabsTriggerClass = "inline-flex items-center justify-center gap-2 h-9 px-6 rounded-full font-bold text-[10px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm transition-none flex-shrink-0 outline-none focus:ring-0 active:scale-95 transform-none border-0 select-none";

  return (
    <div className="space-y-4 animate-in fade-in duration-700 pb-4">
      {view === 'production' && (
        <Tabs value={productionSubTab} onValueChange={setProductionTab} className="w-full">
          <div className="mb-6">
            <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-11 border border-slate-200 no-print overflow-x-auto -mx-1 scroll-smooth">
              <TabsList className="bg-transparent h-auto p-0 flex-nowrap">
                {allowedTabs.includes('dia-a-dia') && (
                  <TabsTrigger value="dia-a-dia" className={tabsTriggerClass}>
                    <CalendarDays className="h-3.5 w-3.5" /> <LocalizedText text={"Producción Diaria"} />
                  </TabsTrigger>
                )}
                 {allowedTabs.includes('weekly') && (
                   <TabsTrigger value="weekly" className={tabsTriggerClass}>
                     <CalendarDays className="h-3.5 w-3.5" /> <LocalizedText text={"Control Semanal"} />
                   </TabsTrigger>
                 )}
                 {allowedTabs.includes('weekly-summary') && (
                   <TabsTrigger value="weekly-summary" className={tabsTriggerClass}>
                     <CalendarDays className="h-3.5 w-3.5" /> <LocalizedText text={"Resumen Semanal"} />
                   </TabsTrigger>
                 )}
                 {allowedTabs.includes('monthly') && (
                   <TabsTrigger value="monthly" className={tabsTriggerClass}>
                     <FileSpreadsheet className="h-3.5 w-3.5" /> <LocalizedText text={"Resumen Mensual"} />
                   </TabsTrigger>
                 )}
              </TabsList>
            </div>
              <div className="flex items-center gap-2 mt-2">
               {(productionSubTab === 'weekly' || productionSubTab === 'weekly-summary') && (
                 <>
                   <Select value={weekSelectorMonth} onValueChange={setWeekSelectorMonth}>
                     <SelectTrigger className="w-40 bg-white border-slate-200 font-bold uppercase text-[10px] tracking-widest rounded-xl h-10">
                       <SelectValue />
                     </SelectTrigger>
                     <SelectContent>
                       {Array.from({ length: 12 }).map((_, i) => (
                         <SelectItem key={i} value={`${format(new Date(), 'yyyy')}-${(i + 1).toString().padStart(2, '0')}`} className="font-bold uppercase text-[9px]">
                           {format(new Date(CURRENT_YEAR, i, 1), 'MMMM yyyy', { locale: dateLocale }).toUpperCase()}
                         </SelectItem>
                       ))}
                     </SelectContent>
                   </Select>
                   <Select value={selectedWeekStart} onValueChange={handleWeekChange}>
                     <SelectTrigger className="w-44 bg-white border-slate-200 font-bold uppercase text-[10px] tracking-widest rounded-xl h-10">
                       <SelectValue />
                     </SelectTrigger>
                     <SelectContent>
                       {weekOptions.map((opt) => (
                         <SelectItem key={opt.value} value={opt.value} className="font-bold uppercase text-[9px]">
                           {opt.label}
                         </SelectItem>
                       ))}
                     </SelectContent>
                   </Select>
                 </>
               )}
              {productionSubTab === 'monthly' && (
                <>
                  <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                    <SelectTrigger className="w-36 bg-white border-slate-200 font-bold uppercase text-[10px] tracking-widest rounded-xl h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 12 }).map((_, i) => (
                        <SelectItem key={i} value={(i + 1).toString().padStart(2, '0')} className="font-bold uppercase text-[9px]">
                          {format(new Date(CURRENT_YEAR, i, 1), 'MMMM', { locale: dateLocale }).toUpperCase()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input 
                    type="number"
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(e.target.value)}
                    className="w-24 bg-white border-slate-200 font-bold text-center rounded-xl h-10 text-[10px] focus:ring-primary/20"
                    placeholder={translate("Año")}
                  />
                   <Button 
                     variant="outline" 
                     size="sm" 
                     onClick={() => onPrintMonthly?.(selectedMonth, selectedYear)}
                     className="pointer-events-auto gap-2 font-bold text-primary border-primary/20 hover:bg-primary/5 h-10 px-4 rounded-xl text-xs active:scale-100 active:transform-none transition-none"
                   >
                     <FileDown className="h-4 w-4" />
                     <LocalizedText text={"Exportar Resumen Mensual"} />
                   </Button>
                   {showSignatureButton && onPrintMonthlyWithSignature && (
                     <Button 
                       variant="outline" 
                       size="sm" 
                       onClick={() => onPrintMonthlyWithSignature(selectedMonth, selectedYear)}
                       className="pointer-events-auto gap-2 font-bold text-primary border-primary/20 hover:bg-primary/5 h-10 px-4 rounded-xl text-xs active:scale-100 active:transform-none transition-none"
                     >
                       <FileDown className="h-4 w-4" />
                       <LocalizedText text={"Exportar Resumen Mensual con Firma"} />
                     </Button>
                   )}
                 </>
              )}
              {productionSubTab === 'weekly-summary' && (
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => onPrintWeeklySummary?.(selectedWeekKey)}
                  className="pointer-events-auto gap-2 font-bold text-primary border-primary/20 hover:bg-primary/5 h-10 px-4 rounded-xl text-xs active:scale-100 active:transform-none transition-none"
                >
                  <FileDown className="h-4 w-4" />
                  <LocalizedText text={"Exportar Resumen Semanal"} />
                </Button>
              )}
            </div>
          </div>

          <TabsContent value="dia-a-dia" className="m-0 animate-in fade-in-50 duration-500">
            <DiaADiaSection />
          </TabsContent>

          <TabsContent value="weekly" className="space-y-4 m-0 animate-in fade-in-50 duration-500">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card className="p-3 bg-white border-slate-200 shadow-sm rounded-2xl flex items-center gap-3">
                <div className="bg-primary/10 p-2 rounded-xl">
                  <BarChart3 className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1"><LocalizedText text={"Total Real Semanal"} /></p>
                  <h3 className="text-lg font-black text-slate-900 leading-none">
                    {Math.round(totalCratesWeek).toLocaleString('es-ES')} <span className="text-[10px] font-bold text-slate-400"><LocalizedText text={"cjs"} /></span>
                  </h3>
                </div>
              </Card>
              <Card className="p-3 bg-white border-slate-200 shadow-sm rounded-2xl flex items-center gap-3">
                <div className="bg-emerald-50 p-2 rounded-xl">
                  <Layers className="h-4 w-4 text-emerald-500" />
                </div>
                <div>
                  <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1"><LocalizedText text={"Líneas Activas"} /></p>
                  <h3 className="text-lg font-black text-slate-900 leading-none">
                    8 <span className="text-[10px] font-bold text-slate-400"><LocalizedText text={"unidades"} /></span>
                  </h3>
                </div>
              </Card>
              <Card className="p-3 bg-white border-slate-200 shadow-sm rounded-2xl flex items-center gap-3">
                <div className="bg-amber-50 p-2 rounded-xl">
                  <Package className="h-4 w-4 text-amber-500" />
                </div>
                <div className="flex-1">
                  <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1"><LocalizedText text={"Ingreso Rápido"} /></p>
                  <p className="text-[9px] font-bold text-slate-600 leading-tight"><LocalizedText text={"Celdas editables con autoguardado."} /></p>
                </div>
              </Card>
            </div>

            <div className="space-y-4">
              <TooltipProvider>
                {lineData.map((line) => (
                  <div key={line.lineId} className="space-y-1">
                     <div className="flex justify-between items-center px-1">
                       <h3 className="text-[10px] font-black text-slate-900 uppercase tracking-widest"><LocalizedText text={"LÍNEA"} /> {line.lineId}</h3>
                       <div className="flex gap-1">
                         {visibleWeekDays.map((day, idx) => (
                           <span key={idx} className="w-[88px] text-center text-[9px] font-bold text-slate-400">
                             {format(day, 'd/M')}
                           </span>
                         ))}
                         <span className="w-20"></span>
                       </div>
                     </div>

                     <Card className="overflow-hidden border-2 border-slate-200 shadow-sm rounded-lg bg-white">
                       <Table>
                         <TableHeader>
                           <TableRow className="bg-[#4a7ebb] hover:bg-[#4a7ebb] h-8 border-none">
                             <TableHead className="w-[180px] font-black text-[9px] text-white uppercase h-8 border-r border-white/10 py-0"><LocalizedText text={"SABOR"} /></TableHead>
                             {visibleWeekDays.map((day, idx) => (
                               <TableHead key={idx} className="text-center font-black text-[9px] text-white uppercase h-8 border-r border-white/10 py-0 w-[88px]">
                                 {format(day, 'EEEE', { locale: dateLocale })}
                               </TableHead>
                             ))}
                             <TableHead className="text-center font-black text-[9px] text-white uppercase h-8 py-0 w-20"><LocalizedText text={"TOTAL"} /></TableHead>
                           </TableRow>
                         </TableHeader>
                         <TableBody>
                           {line.flavors.map((row, fIdx) => (
                             <TableRow key={fIdx} className={`${fIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'} hover:bg-slate-100/50 h-8`}>
                               <TableCell className="font-bold text-[9px] text-slate-700 uppercase border-r border-slate-100 py-0 px-2">
                                 {row.flavor}
                               </TableCell>
                               {row.dailyData.map((dayEntry, qIdx) => (
                                 <TableCell key={qIdx} className="p-0 text-center border-r border-slate-100">
                                   <span className="block w-full h-8 leading-8 font-bold text-[10px] tabular-nums text-slate-700">
                                     {dayEntry.real > 0 ? dayEntry.real.toLocaleString('es-ES') : '0'}
                                   </span>
                                 </TableCell>
                               ))}
                               <TableCell className="text-center font-black text-[10px] text-slate-900 tabular-nums bg-slate-50/30 py-0">
                                 {row.weeklyTotalReal > 0 ? row.weeklyTotalReal.toLocaleString('es-ES') : '0'}
                               </TableCell>
                             </TableRow>
                           ))}
                         </TableBody>
                         <tfoot className="bg-[#dce6f1] border-t-2 border-slate-200">
                           <TableRow className="h-8">
                             <TableCell className="font-black text-[9px] text-slate-900 uppercase border-r border-slate-200 px-2 py-0"><LocalizedText text={"TOTALES"} /></TableCell>
                             {visibleWeekDays.map((day, idx) => {
                               const dateKey = format(day, 'yyyy-MM-dd');
                               const dayTotal = line.flavors.reduce((acc, f) => acc + (realProductionAuto[line.lineId]?.[f.flavor]?.[dateKey] || 0), 0);
                               return (
                                 <TableCell key={idx} className="text-center font-black text-[10px] text-slate-900 tabular-nums border-r border-slate-200 py-0">
                                   {dayTotal > 0 ? dayTotal.toLocaleString('es-ES') : '0'}
                                 </TableCell>
                               );
                             })}
                            <TableCell className="text-center font-black text-[11px] text-primary tabular-nums bg-[#b8cce4] py-0">
                              {Math.round(line.lineWeeklyTotal).toLocaleString('es-ES')}
                            </TableCell>
                          </TableRow>
                        </tfoot>
                      </Table>
                    </Card>
                  </div>
                ))}
              </TooltipProvider>
            </div>
           </TabsContent>

            <TabsContent value="weekly-summary" className="m-0 animate-in fade-in-50 duration-500">
              <Card className="dark-management-summary-table p-0 bg-white border-slate-200 shadow-sm rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h3 className="text-[11px] font-black text-slate-900 uppercase tracking-widest"><LocalizedText text={"Resumen Semanal por Sabor y Línea"} /></h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[10px]">
                    <thead>
                      <tr className="bg-[#4a7ebb] text-white font-black uppercase">
                        <th className="px-3 py-1.5 border border-slate-900 text-left min-w-[140px]"><LocalizedText text={"SABOR / PRODUCTO"} /></th>
                        {ALL_LINES_SUMMARY.slice(0, 4).map(l => (
                          <th key={l} className="px-2 py-1.5 border border-slate-900 text-center w-16"><LocalizedText text={"L"} />{l}</th>
                        ))}
                        <th className="px-2 py-1.5 border border-slate-900 text-center bg-[#2f5597] w-20"><LocalizedText text={"TOTAL 2L"} /></th>
                        {ALL_LINES_SUMMARY.slice(4).map(l => (
                          <th key={l} className="px-2 py-1.5 border border-slate-900 text-center w-16"><LocalizedText text={"L"} />{l}</th>
                        ))}
                        <th className="px-3 py-1.5 border border-slate-900 text-center bg-[#2f5597] w-24"><LocalizedText text={"TOTAL"} /></th>
                      </tr>
                    </thead>
                    <tbody className="bg-[#dce6f1]">
                      {PRODUCT_LIST.map((flavor, fIdx) => {
                        const lineValues = ALL_LINES_SUMMARY.map(lineId => {
                          const daySum = visibleWeekDays.reduce((acc, day) => {
                            const key = format(day, 'yyyy-MM-dd');
                            return acc + (realProductionAuto[lineId]?.[flavor]?.[key] || 0);
                          }, 0);
                          return daySum;
                        });
                        const total2L = lineValues.slice(0, 4).reduce((a, b) => a + b, 0);
                        const total = lineValues.reduce((a, b) => a + b, 0);

                        return (
                          <tr key={fIdx} className={`font-bold text-slate-800 h-8 border-b border-slate-900/10 ${fIdx % 2 === 0 ? 'bg-[#dce6f1]' : 'bg-white'}`}>
                            <td className="px-3 py-0 border-r border-slate-900 font-bold uppercase">{flavor}</td>
                            {lineValues.slice(0, 4).map((val, lIdx) => (
                              <td key={lIdx} className="px-2 py-0 border-r border-slate-900 text-center tabular-nums">
                                {val > 0 ? val.toLocaleString('es-ES') : '0'}
                              </td>
                            ))}
                            <td className="px-2 py-0 border-r border-slate-900 text-center tabular-nums bg-[#b8cce4] font-black">
                              {total2L > 0 ? total2L.toLocaleString('es-ES') : '0'}
                            </td>
                            {lineValues.slice(4).map((val, lIdx) => (
                              <td key={lIdx + 4} className="px-2 py-0 border-r border-slate-900 text-center tabular-nums">
                                {val > 0 ? val.toLocaleString('es-ES') : '0'}
                              </td>
                            ))}
                            <td className="px-3 py-0 border-r border-slate-900 text-center tabular-nums bg-[#b8cce4] font-black">
                              {total > 0 ? total.toLocaleString('es-ES') : '0'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-[#b8cce4] font-black text-slate-900 border-t-2 border-slate-900">
                      <tr className="h-9">
                        <td className="px-3 py-0 border-r border-slate-900 uppercase"><LocalizedText text={"TOTALES"} /></td>
                        {ALL_LINES_SUMMARY.slice(0, 4).map(lineId => {
                          const colTotal = PRODUCT_LIST.reduce((acc, flavor) => {
                            return acc + visibleWeekDays.reduce((dayAcc, day) => {
                              const key = format(day, 'yyyy-MM-dd');
                              return dayAcc + (realProductionAuto[lineId]?.[flavor]?.[key] || 0);
                            }, 0);
                          }, 0);
                          return (
                            <td key={lineId} className="px-2 py-0 border-r border-slate-900 text-center tabular-nums text-[11px]">
                              {colTotal.toLocaleString('es-ES')}
                            </td>
                          );
                        })}
                        <td className="px-2 py-0 border-r border-slate-900 text-center tabular-nums bg-[#8aaad0] text-[11px]">
                          {PRODUCT_LIST.reduce((acc, flavor) => {
                            return acc + ALL_LINES_SUMMARY.slice(0, 4).reduce((lineAcc, lineId) => {
                              return lineAcc + visibleWeekDays.reduce((dayAcc, day) => {
                                const key = format(day, 'yyyy-MM-dd');
                                return dayAcc + (realProductionAuto[lineId]?.[flavor]?.[key] || 0);
                              }, 0);
                            }, 0);
                          }, 0).toLocaleString('es-ES')}
                        </td>
                        {ALL_LINES_SUMMARY.slice(4).map(lineId => {
                          const colTotal = PRODUCT_LIST.reduce((acc, flavor) => {
                            return acc + visibleWeekDays.reduce((dayAcc, day) => {
                              const key = format(day, 'yyyy-MM-dd');
                              return dayAcc + (realProductionAuto[lineId]?.[flavor]?.[key] || 0);
                            }, 0);
                          }, 0);
                          return (
                            <td key={lineId} className="px-2 py-0 border-r border-slate-900 text-center tabular-nums text-[11px]">
                              {colTotal.toLocaleString('es-ES')}
                            </td>
                          );
                        })}
                        <td className="px-3 py-0 border-r border-slate-900 text-center tabular-nums bg-[#8aaad0] text-[12px]">
                          {PRODUCT_LIST.reduce((acc, flavor) => {
                            return acc + ALL_LINES_SUMMARY.reduce((lineAcc, lineId) => {
                              return lineAcc + visibleWeekDays.reduce((dayAcc, day) => {
                                const key = format(day, 'yyyy-MM-dd');
                                return dayAcc + (realProductionAuto[lineId]?.[flavor]?.[key] || 0);
                              }, 0);
                            }, 0);
                          }, 0).toLocaleString('es-ES')}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </Card>
            </TabsContent>

           <TabsContent value="monthly" className="m-0 animate-in fade-in-50 duration-500">
            <Card className="dark-management-summary-table rounded-2xl border-slate-200 overflow-hidden bg-white shadow-sm">
              <div className="p-4 bg-slate-50 border-b flex justify-between items-center">
                <div>
                  <h2 className="text-sm font-headline font-black text-slate-900 uppercase"><LocalizedText text={"Resumen Mensual de Producción Real"} /></h2>
                  <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-0.5"><LocalizedText text={"Visión ejecutiva de Planta"} /></p>
                </div>
                <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 px-3 py-1 font-black uppercase text-[9px]">
                  {format(new Date(parseInt(selectedYear) || CURRENT_YEAR, (parseInt(selectedMonth) || 1) - 1), 'MMMM yyyy', { locale: dateLocale })}
                </Badge>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-[#4a7ebb] text-white text-[9px] font-black uppercase tracking-wider">
                      <th className="px-3 py-2 border border-white/10 text-left min-w-[150px]"><LocalizedText text={"SABOR"} /></th>
                      {ALL_LINES_SUMMARY.slice(0, 4).map(l => (
                        <th key={l} className="px-1 py-2 border border-white/10 text-center"><LocalizedText text={"L"} />{l}</th>
                      ))}
                      <th className="px-2 py-2 border border-white/10 text-center bg-[#2f5597]"><LocalizedText text={"TOTAL 2L"} /></th>
                      {ALL_LINES_SUMMARY.slice(4).map(l => (
                        <th key={l} className="px-1 py-2 border border-white/10 text-center"><LocalizedText text={"L"} />{l}</th>
                      ))}
                      <th className="px-2 py-2 border border-white/10 text-center bg-[#2f5597]"><LocalizedText text={"TOTAL"} /></th>
                    </tr>
                  </thead>
                  <tbody>
                    {PRODUCT_LIST.map((flavor, idx) => {
                      const monthStart = startOfMonth(new Date(parseInt(selectedYear), parseInt(selectedMonth) - 1));
                      const monthEnd = endOfMonth(monthStart);
                      
                      const lineValsFiltered = ALL_LINES_SUMMARY.map(l => {
                        let lineProd = 0;
                         const data = realProductionAuto[l]?.[flavor] || {};
                        Object.entries(data).forEach(([dateKey, qty]) => {
                          const date = parseISO(dateKey);
                          if (isWithinInterval(date, { start: monthStart, end: monthEnd })) lineProd += qty;
                        });
                        return lineProd;
                      });

                      const total2L = lineValsFiltered.slice(0, 4).reduce((a, b) => a + b, 0);
                      const totalSabor = lineValsFiltered.reduce((a, b) => a + b, 0);

                      return (
                        <tr key={idx} className="hover:bg-slate-50 transition-none text-[10px] font-bold text-slate-700 h-7">
                          <td className="px-3 py-0 border border-slate-100 uppercase bg-slate-50/30">{flavor}</td>
                          {lineValsFiltered.slice(0, 4).map((val, lIdx) => (
                            <td key={lIdx} className="px-1 py-0 border border-slate-100 text-center tabular-nums">
                              {val > 0 ? val.toLocaleString('es-ES') : '0'}
                            </td>
                          ))}
                          <td className="px-2 py-0 border border-slate-100 text-center tabular-nums bg-[#dce6f1] font-black">
                            {total2L > 0 ? total2L.toLocaleString('es-ES') : '0'}
                          </td>
                          {lineValsFiltered.slice(4).map((val, lIdx) => (
                            <td key={lIdx + 4} className="px-1 py-0 border border-slate-100 text-center tabular-nums">
                              {val > 0 ? val.toLocaleString('es-ES') : '0'}
                            </td>
                          ))}
                          <td className="px-2 py-0 border border-slate-100 text-center tabular-nums bg-[#dce6f1] font-black">
                            {totalSabor > 0 ? totalSabor.toLocaleString('es-ES') : '0'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-[#dce6f1] text-slate-900 font-black text-[11px]">
                    <tr className="h-9">
                      <td className="px-3 py-0 border border-slate-200 uppercase"><LocalizedText text={"TOTALES"} /></td>
                      {ALL_LINES_SUMMARY.slice(0, 4).map(l => {
                        const monthStart = startOfMonth(new Date(parseInt(selectedYear), parseInt(selectedMonth) - 1));
                        const monthEnd = endOfMonth(monthStart);
                        let colTotal = 0;
                        PRODUCT_LIST.forEach(f => {
                          const data = realProductionAuto[l]?.[f] || {};
                          Object.entries(data).forEach(([dateKey, qty]) => {
                            const date = parseISO(dateKey);
                            if (isWithinInterval(date, { start: monthStart, end: monthEnd })) colTotal += qty;
                          });
                        });
                        return (
                          <td key={l} className="px-1 py-0 border border-slate-200 text-center tabular-nums">
                            {colTotal.toLocaleString('es-ES')}
                          </td>
                        );
                      })}
                      <td className="px-2 py-0 border border-slate-200 text-center tabular-nums bg-[#b8cce4]">
                        {LINES.slice(0, 4).reduce((acc, l) => {
                          let lineTotal = 0;
                          const monthStart = startOfMonth(new Date(parseInt(selectedYear), parseInt(selectedMonth) - 1));
                          const monthEnd = endOfMonth(monthStart);
                          PRODUCT_LIST.forEach(f => {
                            const data = realProductionAuto[l]?.[f] || {};
                            Object.entries(data).forEach(([dateKey, qty]) => {
                              const date = parseISO(dateKey);
                              if (isWithinInterval(date, { start: monthStart, end: monthEnd })) lineTotal += qty;
                            });
                          });
                          return acc + lineTotal;
                        }, 0).toLocaleString('es-ES')}
                      </td>
                      {ALL_LINES_SUMMARY.slice(4).map(l => {
                        const monthStart = startOfMonth(new Date(parseInt(selectedYear), parseInt(selectedMonth) - 1));
                        const monthEnd = endOfMonth(monthStart);
                        let colTotal = 0;
                        PRODUCT_LIST.forEach(f => {
                          const data = realProductionAuto[l]?.[f] || {};
                          Object.entries(data).forEach(([dateKey, qty]) => {
                            const date = parseISO(dateKey);
                            if (isWithinInterval(date, { start: monthStart, end: monthEnd })) colTotal += qty;
                          });
                        });
                        return (
                          <td key={l} className="px-1 py-0 border border-slate-200 text-center tabular-nums">
                            {colTotal.toLocaleString('es-ES')}
                          </td>
                        );
                      })}
                      <td className="px-2 py-0 border border-slate-200 text-center tabular-nums bg-[#b8cce4]">
                        {LINES.reduce((acc, l) => {
                          let lineTotal = 0;
                          const monthStart = startOfMonth(new Date(parseInt(selectedYear), parseInt(selectedMonth) - 1));
                          const monthEnd = endOfMonth(monthStart);
                          PRODUCT_LIST.forEach(f => {
                            const data = realProductionAuto[l]?.[f] || {};
                            Object.entries(data).forEach(([dateKey, qty]) => {
                              const date = parseISO(dateKey);
                              if (isWithinInterval(date, { start: monthStart, end: monthEnd })) lineTotal += qty;
                            });
                          });
                          return acc + lineTotal;
                        }, 0).toLocaleString('es-ES')}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      {view === 'compliance' && (
        <Tabs value={complianceSubTab} onValueChange={setComplianceTab} className="w-full">
          <div className="space-y-4">
            <div className="mb-6">
              <div className="flex items-center bg-slate-100/50 p-1 rounded-full h-11 border border-slate-200 no-print overflow-x-auto -mx-1 scroll-smooth">
                <TabsList className="bg-transparent h-auto p-0 flex-nowrap">
                  <TabsTrigger value="weekly" className={tabsTriggerClass}>
                    <CalendarDays className="h-3.5 w-3.5" /> <LocalizedText text={"Detalle Semanal"} />
                  </TabsTrigger>
                  <TabsTrigger value="monthly" className={tabsTriggerClass}>
                    <BarChart3 className="h-3.5 w-3.5" /> <LocalizedText text={"Resumen Mensual"} />
                  </TabsTrigger>
                </TabsList>
              </div>
              <div className="flex items-center gap-2 mt-2">
              {complianceSubTab === 'weekly' ? (
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={onPrintCompliance}
                  className="pointer-events-auto gap-2 font-bold text-primary border-primary/20 hover:bg-primary/5 h-10 px-4 rounded-xl text-xs active:scale-100 active:transform-none transition-none"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <LocalizedText text={"Exportar Reporte Cumplimiento"} />
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                    <SelectTrigger className="w-36 bg-white border-slate-200 font-bold uppercase text-[10px] tracking-widest rounded-xl h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 12 }).map((_, i) => (
                        <SelectItem key={i} value={(i + 1).toString().padStart(2, '0')} className="font-bold uppercase text-[9px]">
                          {format(new Date(CURRENT_YEAR, i, 1), 'MMMM', { locale: dateLocale }).toUpperCase()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input 
                    type="number"
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(e.target.value)}
                    className="w-24 bg-white border-slate-200 font-bold text-center rounded-xl h-10 text-[10px] focus:ring-primary/20"
                    placeholder={translate("Año")}
                  />
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => onPrintMonthlyCompliance?.(selectedMonth, selectedYear)}
                    className="pointer-events-auto gap-2 font-bold text-primary border-primary/20 hover:bg-primary/5 h-10 px-4 rounded-xl text-xs active:scale-100 active:transform-none transition-none"
                  >
                    <FileDown className="h-4 w-4" />
                    <LocalizedText text={"Exportar Reporte Mensual"} />
                  </Button>
                </div>
              )}
            </div>
            </div>

             <TabsContent value="weekly" className="m-0 animate-in fade-in-50 duration-500 space-y-8">
               <div className="flex items-center justify-between mb-6 no-print">
                 <div className="flex items-center gap-2">
                   <Select value={weekSelectorMonth} onValueChange={setWeekSelectorMonth}>
                     <SelectTrigger className="w-40 bg-white border-slate-200 font-bold uppercase text-[10px] tracking-widest rounded-xl h-10">
                       <SelectValue />
                     </SelectTrigger>
                     <SelectContent>
                       {Array.from({ length: 12 }).map((_, i) => (
                         <SelectItem key={i} value={`${format(new Date(), 'yyyy')}-${(i + 1).toString().padStart(2, '0')}`} className="font-bold uppercase text-[9px]">
                           {format(new Date(CURRENT_YEAR, i, 1), 'MMMM yyyy', { locale: dateLocale }).toUpperCase()}
                         </SelectItem>
                       ))}
                     </SelectContent>
                   </Select>
                   <Select value={selectedWeekStart} onValueChange={handleWeekChange}>
                     <SelectTrigger className="w-44 bg-white border-slate-200 font-bold uppercase text-[10px] tracking-widest rounded-xl h-10">
                       <SelectValue />
                     </SelectTrigger>
                     <SelectContent>
                       {weekOptions.map((opt) => (
                         <SelectItem key={opt.value} value={opt.value} className="font-bold uppercase text-[9px]">
                           {opt.label}
                         </SelectItem>
                       ))}
                     </SelectContent>
                   </Select>
                 </div>
               </div>

              {selectedTasks.length === 0 ? (
                  <Card className="p-6 bg-white border-slate-200 shadow-sm rounded-2xl">
                    <p className="text-sm font-bold text-slate-500"><LocalizedText text={"Sin tareas planificadas para la semana seleccionada."} /></p>
                  </Card>
                ) : (
                  LINES.map(lineId => {
                    const dailyStats = visibleWeekDays.map(day => {
                      const dateKey = format(day, 'yyyy-MM-dd');
                      const planned = getLineDailyPlanned(lineId, day);
                      const real = PRODUCT_LIST.reduce((acc, flavor) => 
                        acc + (realProductionAuto[lineId]?.[flavor]?.[dateKey] || 0), 0);
                      const compliance = planned > 0 ? (real / planned) * 100 : (real > 0 ? 100 : 0);
                      return { day, planned, real, compliance };
                    });

                    return (
                      <div key={lineId} className="space-y-2">
                        <h3 className="text-[11px] font-black text-slate-900 uppercase tracking-widest text-center border-b border-slate-200 pb-1">
                          <LocalizedText text={"LINEA DE PRODUCCION N°"} />{lineId}
                        </h3>
                        <div className="dark-management-compliance-table overflow-hidden border border-slate-900 rounded shadow-sm">
                          <table className="w-full border-collapse text-[10px]">
                            <thead>
                              <tr className="bg-[#4a7ebb] text-white font-black uppercase">
                                <th className="px-3 py-1.5 border border-slate-900 text-left"><LocalizedText text={"FECHA"} /></th>
                                <th className="px-3 py-1.5 border border-slate-900 text-left"><LocalizedText text={"DIAS"} /></th>
                                <th className="px-3 py-1.5 border border-slate-900 text-right"><LocalizedText text={"PLANIFICADO"} /></th>
                                 <th className="px-3 py-1.5 border border-slate-900 text-right"><LocalizedText text={"PRODUCCION"} /></th>
                                 <th className="px-3 py-1.5 border border-slate-900 text-right"><LocalizedText text={"FALTANTE"} /></th>
                                 <th className="px-3 py-1.5 border border-slate-900 text-right"><LocalizedText text={"CUMPLIMIENTO"} /></th>
                              </tr>
                            </thead>
                            <tbody className="bg-[#dce6f1]">
                              {dailyStats.map((stat, idx) => (
                                <tr key={idx} className="font-bold text-slate-800 hover:bg-slate-200/50 transition-none">
                                  <td className="px-3 py-1 border border-slate-900 tabular-nums">
                                    {format(stat.day, 'd/M/yyyy')}
                                  </td>
                                  <td className="px-3 py-1 border border-slate-900 uppercase">
                                    {format(stat.day, 'EEEE', { locale: dateLocale })}
                                  </td>
                                  <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                                    {stat.planned > 0 ? Math.round(stat.planned).toLocaleString('es-ES') : ''}
                                  </td>
                                  <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                                    {stat.real > 0 ? Math.round(stat.real).toLocaleString('es-ES') : '0'}
                                  </td>
                                  <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                                    {(() => {
                                      const missing = Math.round(stat.planned) - Math.round(stat.real);
                                      return missing !== 0 ? missing.toLocaleString('es-ES') : '0';
                                    })()}
                                  </td>
                                  <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                                    {stat.compliance.toFixed(2)}%
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot className="bg-[#b8cce4] font-black text-slate-900 border-t-2 border-slate-900">
                              <tr className="h-8">
                                <td className="px-3 py-1 border border-slate-900 uppercase"><LocalizedText text={"TOTAL"} /></td>
                                <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                                  {dailyStats.length}
                                </td>
                                <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                                  {Math.round(dailyStats.reduce((a, b) => a + b.planned, 0)).toLocaleString('es-ES')}
                                </td>
                                <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                                  {Math.round(dailyStats.reduce((a, b) => a + b.real, 0)).toLocaleString('es-ES')}
                                </td>
                                <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                                  {(() => {
                                    const totalPlanned = Math.round(dailyStats.reduce((a, b) => a + b.planned, 0));
                                    const totalReal = Math.round(dailyStats.reduce((a, b) => a + b.real, 0));
                                    const missing = totalPlanned - totalReal;
                                    return missing !== 0 ? missing.toLocaleString('es-ES') : '0';
                                  })()}
                                </td>
                                <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                                  {(() => {
                                    const totalPlanned = dailyStats.reduce((a, b) => a + b.planned, 0);
                                    const totalReal = dailyStats.reduce((a, b) => a + b.real, 0);
                                    return totalPlanned > 0 ? ((totalReal / totalPlanned) * 100).toFixed(2) + '%' : (totalReal > 0 ? '100.00%' : '0.00%');
                                  })()}
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </div>
                    );
                  })
                )}
              </TabsContent>

             <TabsContent value="monthly" className="m-0 animate-in fade-in-50 duration-500 space-y-8">
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 items-start">
                <div className="space-y-4">
                  <div className="flex items-center gap-2 mb-2">
                    <TrendingUp className="h-5 w-5 text-primary" />
                    <h3 className="text-sm font-black text-slate-900 uppercase tracking-widest"><LocalizedText text={"Resumen Comparativo Mensual"} /></h3>
                  </div>
                  
                  <div className="dark-management-compliance-table overflow-hidden border border-slate-900 rounded shadow-md">
                    <table className="w-full border-collapse text-[10px]">
                      <thead>
                        <tr className="bg-[#4a7ebb] text-white font-black uppercase text-center">
                          <th className="px-3 py-2 border border-slate-900 text-left"><LocalizedText text={"LINEAS"} /></th>
                          <th className="px-3 py-2 border border-slate-900 text-right"><LocalizedText text={"PLANIFICADO"} /></th>
                           <th className="px-3 py-2 border border-slate-900 text-right"><LocalizedText text={"PRODUCCION"} /></th>
                           <th className="px-3 py-2 border border-slate-900 text-right"><LocalizedText text={"FALTANTE"} /></th>
                           <th className="px-3 py-2 border border-slate-900 text-right"><LocalizedText text={"CUMPLIMIENTO"} /></th>
                        </tr>
                      </thead>
                      <tbody className="bg-[#dce6f1]">
                        {monthlyComplianceData.map((data, idx) => (
                          <tr key={idx} className="font-bold text-slate-800 hover:bg-white/40 transition-none h-10">
                            <td className="px-3 py-1 border border-slate-900 uppercase">{data.lineLabel}</td>
                            <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                              {data.planned.toLocaleString('es-ES')}
                            </td>
                            <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                              {data.real.toLocaleString('es-ES')}
                            </td>
                            <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                              {(() => {
                                const missing = data.planned - data.real;
                                return missing !== 0 ? missing.toLocaleString('es-ES') : '0';
                              })()}
                            </td>
                            <td className="px-3 py-1 border border-slate-900 text-right tabular-nums font-black text-slate-900">
                              {data.compliance.toFixed(2)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-[#b8cce4] font-black text-slate-900 border-t-2 border-slate-900">
                        <tr className="h-10">
                          <td className="px-3 py-1 border border-slate-900 uppercase"><LocalizedText text={"TOTAL PLANTA"} /></td>
                          <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                            {monthlyComplianceData.reduce((a, b) => a + b.planned, 0).toLocaleString('es-ES')}
                          </td>
                          <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                            {monthlyComplianceData.reduce((a, b) => a + b.real, 0).toLocaleString('es-ES')}
                          </td>
                          <td className="px-3 py-1 border border-slate-900 text-right tabular-nums">
                            {(() => {
                              const totalPlanned = monthlyComplianceData.reduce((a, b) => a + b.planned, 0);
                              const totalReal = monthlyComplianceData.reduce((a, b) => a + b.real, 0);
                              const missing = totalPlanned - totalReal;
                              return missing !== 0 ? missing.toLocaleString('es-ES') : '0';
                            })()}
                          </td>
                          <td className="px-3 py-1 border border-slate-900 text-right tabular-nums text-slate-900 text-xs">
                            {(monthlyComplianceData.reduce((a, b) => a + b.real, 0) / (monthlyComplianceData.reduce((a, b) => a + b.planned, 0) || 1) * 100).toFixed(2)}%
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                <Card className="p-6 bg-white border-slate-200 shadow-sm rounded-2xl h-[450px] flex flex-col">
                  <div className="flex justify-between items-center mb-6">
                    <h3 className="text-sm font-black text-slate-900 uppercase tracking-widest"><LocalizedText text={"Planificado vs Real (Mensual)"} /></h3>
                    <div className="flex items-center gap-4">
                      <div className="flex items-center gap-1.5">
                        <div className="w-3 h-3 bg-primary rounded-sm"></div>
                        <span className="text-[9px] font-black text-slate-400 uppercase"><LocalizedText text={"Plan"} /></span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <div className="w-3 h-3 bg-emerald-500 rounded-sm"></div>
                        <span className="text-[9px] font-black text-slate-400 uppercase"><LocalizedText text={"Real"} /></span>
                      </div>
                    </div>
                  </div>
                  
                  <ChartContainer config={chartConfig} className="flex-1 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={monthlyComplianceData} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis 
                          dataKey="lineShort" 
                          axisLine={false} 
                          tickLine={false} 
                          tick={{ fontSize: 10, fontWeight: 700, fill: '#64748b' }}
                          dy={10}
                        />
                        <YAxis 
                          yAxisId="left"
                          axisLine={false} 
                          tickLine={false} 
                          tick={{ fontSize: 9, fontWeight: 700, fill: '#94a3b8' }}
                          tickFormatter={(val) => val >= 1000 ? `${(val/1000).toFixed(0)}k` : val}
                        />
                        <YAxis 
                          yAxisId="right" 
                          orientation="right" 
                          domain={[0, 120]}
                          axisLine={false} 
                          tickLine={false} 
                          tick={{ fontSize: 9, fontWeight: 700, fill: '#94a3b8' }}
                          tickFormatter={(val) => `${val}%`}
                        />
                        <Tooltip 
                          content={<ChartTooltipContent />} 
                          cursor={{ fill: '#f8fafc' }}
                        />
                        <Bar 
                          yAxisId="left" 
                          dataKey="planned" 
                          fill="var(--color-planned)" 
                          radius={[4, 4, 0, 0]} 
                          barSize={30} 
                          name="Planificado"
                        />
                        <Bar 
                          yAxisId="left" 
                          dataKey="real" 
                          fill="var(--color-real)" 
                          radius={[4, 4, 0, 0]} 
                          barSize={30} 
                          name="Producción"
                        />
                        <Line 
                          yAxisId="right" 
                          type="monotone" 
                          dataKey="compliance" 
                          stroke="var(--color-compliance)" 
                          strokeWidth={3} 
                          dot={{ r: 4, fill: 'var(--color-compliance)', strokeWidth: 2, stroke: '#fff' }}
                          name="Cumplimiento %"
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </ChartContainer>
                </Card>
              </div>
            </TabsContent>
          </div>
        </Tabs>
      )}
    </div>
  );
}
