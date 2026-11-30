"use client";


import { LocalizedText , useLanguage } from '@/components/LanguageProvider';import { useMemo } from 'react';
import Image from 'next/image';
import { PlaceHolderImages } from '@/lib/placeholder-images';
import { format, startOfMonth, endOfMonth, parseISO, isWithinInterval } from 'date-fns';
import { es } from 'date-fns/locale';
import { PRODUCT_LIST, ALL_LINES_SUMMARY } from '@/lib/planner-utils';

interface MonthlyReportProps {
  realProduction: Record<string, Record<string, Record<string, number>>>;
  selectedMonth: string;
  selectedYear: string;
  month?: string;
  year?: string;
  showSignature?: boolean;
  signaturePath?: string;
  realProductionAuto?: Record<string, Record<string, Record<string, number>>>;
}

export function MonthlyReport({ realProduction, selectedMonth, selectedYear, month, year, showSignature = false, signaturePath = "/logos/FIRMA_N.png", realProductionAuto, onReady }: MonthlyReportProps & { onReady?: () => void }) {
  const { dateLocale, translate } = useLanguage();
  const glupLogo = PlaceHolderImages.find(img => img.id === 'glup-logo');

  const monthlyData = useMemo(() => {
    const yearNum = parseInt(year || selectedYear);
    const monthNum = parseInt(month || selectedMonth);
    if (isNaN(yearNum) || isNaN(monthNum)) return {};

    const monthStart = startOfMonth(new Date(yearNum, monthNum - 1));
    const monthEnd = endOfMonth(monthStart);

    const totals: Record<string, Record<string, number>> = {};
    const source = realProductionAuto || realProduction;
    
    PRODUCT_LIST.forEach(product => {
      totals[product] = {};
      ALL_LINES_SUMMARY.forEach(lineId => {
        let lineProductTotal = 0;
        const lineRealData = source[lineId]?.[product] || {};
        
        Object.entries(lineRealData).forEach(([dateKey, qty]) => {
          const date = parseISO(dateKey);
          if (isWithinInterval(date, { start: monthStart, end: monthEnd })) {
            lineProductTotal += qty;
          }
        });
        totals[product][lineId] = lineProductTotal;
      });
    });

    return totals;
  }, [realProduction, selectedMonth, selectedYear, month, year, realProductionAuto]);

  const monthName = useMemo(() => {
    const y = parseInt(year || selectedYear);
    const m = parseInt(month || selectedMonth);
    try {
      return format(new Date(y, m - 1), 'MMMM yyyy', { locale: dateLocale }).toUpperCase();
    } catch (e) {
      return "REPORTE MENSUAL";
    }
  }, [selectedMonth, selectedYear, month, year]);

  return (
    <div className="bg-white w-full monthly-report-print overflow-hidden flex flex-col p-1" style={{ pageBreakInside: 'avoid' }}>
      <div className="mb-0.5 border-b-2 border-slate-900 pb-0.5 flex justify-between items-center shrink-0">
        <div className="flex-1">
          <h1 className="text-xl font-headline font-black text-slate-900 leading-none"><LocalizedText text={"RESUMEN MENSUAL DE PRODUCCIÓN"} /></h1>
          <p className="text-primary font-black text-[9px] uppercase tracking-widest mt-0.5"><LocalizedText text={"Reporte Ejecutivo de Cajas Reales"} /></p>
        </div>
        <div className={`flex-1 flex justify-center ${showSignature ? 'hidden' : ''}`}>
          {glupLogo && <Image src={glupLogo.imageUrl} alt={translate("Logo")} width={100} height={35} className="object-contain" />}
        </div>
        <div className="flex-1 text-right">
          <p className="text-[6px] font-black text-slate-400 uppercase tracking-[0.2em] mb-0.5"><LocalizedText text={"Confidencial - Planta"} /></p>
          <p className="text-xl font-black text-slate-900 leading-none">{monthName}</p>
        </div>
      </div>

      <div className="flex-none overflow-hidden border border-slate-900 rounded-sm w-full h-[16cm]">
        <table className="w-full border-collapse text-[6pt] h-full">
          <thead>
            <tr className="bg-[#4a7ebb] text-white font-black uppercase">
              <th className="px-1 py-0 border border-slate-900 text-left min-w-[140px]"><LocalizedText text={"SABOR / PRODUCTO"} /></th>
              {ALL_LINES_SUMMARY.slice(0, 4).map(l => (
                <th key={l} className="px-0.5 py-0 border border-slate-900 text-center"><LocalizedText text={"LÍNEA"} /> {l}</th>
              ))}
              <th className="px-1 py-0 border border-slate-900 text-center bg-[#2f5597] w-14 text-[6pt]"><LocalizedText text={"TOTAL 2L"} /></th>
              {ALL_LINES_SUMMARY.slice(4).map(l => (
                <th key={l} className="px-0.5 py-0 border border-slate-900 text-center"><LocalizedText text={"LÍNEA"} /> {l}</th>
              ))}
              <th className="px-1 py-0 border border-slate-900 text-center bg-[#2f5597] w-14 text-[6.5pt]"><LocalizedText text={"TOTAL"} /></th>
            </tr>
          </thead>
          <tbody>
            {PRODUCT_LIST.map((flavor, idx) => {
              const lineVals = ALL_LINES_SUMMARY.map(l => monthlyData[flavor]?.[l] || 0);
              const total2L = lineVals.slice(0, 4).reduce((a, b) => a + b, 0);
              const totalSabor = lineVals.reduce((a, b) => a + b, 0);

              return (
                <tr key={idx} className={`font-bold text-slate-800 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}>
                  <td className="px-1 py-0 border border-slate-300 uppercase leading-none">{flavor}</td>
                  {lineVals.slice(0, 4).map((val, lIdx) => (
                    <td key={lIdx} className="px-0.5 py-0 border border-slate-300 text-center tabular-nums">
                      {val > 0 ? val.toLocaleString('es-ES') : '0'}
                    </td>
                  ))}
                  <td className="px-1 py-0 border border-slate-300 text-center tabular-nums bg-[#dce6f1] font-black">
                    {total2L > 0 ? total2L.toLocaleString('es-ES') : '0'}
                  </td>
                  {lineVals.slice(4).map((val, lIdx) => (
                    <td key={lIdx + 4} className="px-0.5 py-0 border border-slate-300 text-center tabular-nums">
                      {val > 0 ? val.toLocaleString('es-ES') : '0'}
                    </td>
                  ))}
                  <td className="px-1 py-0 border border-slate-300 text-center tabular-nums bg-[#dce6f1] font-black">
                    {totalSabor > 0 ? totalSabor.toLocaleString('es-ES') : '0'}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="bg-[#dce6f1] text-slate-900 font-black">
            <tr className="h-5">
              <td className="px-1 py-0 border border-slate-900 uppercase"><LocalizedText text={"TOTALES"} /></td>
              {ALL_LINES_SUMMARY.slice(0, 4).map(l => {
                const colTotal = PRODUCT_LIST.reduce((acc: number, flavor) => acc + (monthlyData[flavor]?.[l] || 0), 0);
                return (
                  <td key={l} className="px-0.5 py-0 border border-slate-900 text-center tabular-nums text-[8pt]">
                    {colTotal.toLocaleString('es-ES')}
                  </td>
                );
              })}
              <td className="px-1 py-0 border border-slate-900 text-center tabular-nums bg-[#b8cce4] text-[8pt]">
                {PRODUCT_LIST.reduce((acc, flavor) => {
                  const lineVals = ALL_LINES_SUMMARY.slice(0, 4).map(l => monthlyData[flavor]?.[l] || 0);
                  return acc + lineVals.reduce((a, b) => a + b, 0);
                }, 0).toLocaleString('es-ES')}
              </td>
              {ALL_LINES_SUMMARY.slice(4).map(l => {
                const colTotal = PRODUCT_LIST.reduce((acc: number, flavor) => acc + (monthlyData[flavor]?.[l] || 0), 0);
                return (
                  <td key={l} className="px-0.5 py-0 border border-slate-900 text-center tabular-nums text-[8pt]">
                    {colTotal.toLocaleString('es-ES')}
                  </td>
                );
              })}
              <td className="px-1 py-0 border border-slate-900 text-center tabular-nums bg-[#b8cce4] text-[8.5pt]">
                {PRODUCT_LIST.reduce((acc, flavor) => {
                  const lineVals = ALL_LINES_SUMMARY.map(l => monthlyData[flavor]?.[l] || 0);
                  return acc + lineVals.reduce((a, b) => a + b, 0);
                }, 0).toLocaleString('es-ES')}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="mt-0.5 flex justify-between items-end border-t border-slate-200 pt-0.5 text-[6.5px] font-black text-slate-400 uppercase tracking-widest shrink-0">
        <div className="space-y-0.5">
          <p><LocalizedText text={"SISTEMA DE GESTIÓN DE PLANTA"} /></p>
          <p><LocalizedText text={"EMITIDO:"} /> {format(new Date(), 'dd/MM/yyyy HH:mm', { locale: dateLocale })}</p>
        </div>
        <div className="text-right">
          <p><LocalizedText text={"MULTINACIONAL DE SABORES"} /></p>
        </div>
      </div>
      {showSignature && signaturePath && (
        <div className="monthly-signature-print">
          <img src={signaturePath} alt={translate("Firma")} width={120} height={60} className="object-contain" />
        </div>
      )}
    </div>
  );
}
