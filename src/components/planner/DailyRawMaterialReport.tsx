"use client";


import { LocalizedText , useLanguage } from '@/components/LanguageProvider';import { useMemo } from 'react';
import Image from 'next/image';
import { PlaceHolderImages } from '@/lib/placeholder-images';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { 
  SUGAR_DATA, 
  CONCENTRATES_SOFT_DRINKS, 
  CONCENTRATES_JUICES, 
  SOLIDS_DATA, 
  ADDITIVES_DATA,
  PRODUCT_LIST
} from '@/lib/planner-utils';

interface DailyRawMaterialReportProps {
  workingDate: Date;
  rawMaterialStock: any;
  manualUBB: Record<string, Record<string, number>>;
  initialUBBTanksDaily: Record<string, Record<string, number>>;
  finalUBBTanksDaily: Record<string, Record<string, number>>;
  recipes: Record<string, Record<string, number>>;
}

const ALL_MATERIALS = [
  ...SUGAR_DATA,
  ...CONCENTRATES_SOFT_DRINKS,
  ...CONCENTRATES_JUICES,
  ...SOLIDS_DATA,
  ...ADDITIVES_DATA
];

export function DailyRawMaterialReport({
  workingDate,
  rawMaterialStock,
  manualUBB,
  initialUBBTanksDaily,
  finalUBBTanksDaily,
  recipes
}: DailyRawMaterialReportProps) {
  const { dateLocale , translate} = useLanguage();
  const glupLogo = PlaceHolderImages.find(img => img.id === 'glup-logo');
  const dateKey = format(workingDate, 'yyyy-MM-dd');

  // Cálculo de Consumo Teórico Diario: Basado en Consumo (Inicial + Preparado - Final)
  const theoreticalConsumption = useMemo(() => {
    const consumption: Record<string, number> = {};
    PRODUCT_LIST.forEach(flavor => {
      const recipe = recipes[flavor];
      if (!recipe) return;
      
      const initial = initialUBBTanksDaily[flavor]?.[dateKey] || 0;
      const prepared = manualUBB[flavor]?.[dateKey] || 0;
      const final = finalUBBTanksDaily[flavor]?.[dateKey] || 0;
      
      const ubbConsumed = (initial + prepared) - final;
      
      if (ubbConsumed > 0) {
        Object.entries(recipe).forEach(([matCode, factor]) => {
          consumption[matCode] = (consumption[matCode] || 0) + (ubbConsumed * factor);
        });
      }
    });
    return consumption;
  }, [manualUBB, initialUBBTanksDaily, finalUBBTanksDaily, recipes, dateKey]);

  // Cálculo de Materiales en Tanques Iniciales
  const materialsInTanks = useMemo(() => {
    const inTanks: Record<string, number> = {};
    PRODUCT_LIST.forEach(flavor => {
      const recipe = recipes[flavor];
      const ubbInTanks = initialUBBTanksDaily[flavor]?.[dateKey] || 0;
      if (recipe && ubbInTanks > 0) {
        Object.entries(recipe).forEach(([matCode, factor]) => {
          inTanks[matCode] = (inTanks[matCode] || 0) + (ubbInTanks * factor);
        });
      }
    });
    return inTanks;
  }, [initialUBBTanksDaily, recipes, dateKey]);

  // Cálculo de Materiales en Tanques Finales
  const materialsInFinalTanks = useMemo(() => {
    const inTanks: Record<string, number> = {};
    PRODUCT_LIST.forEach(flavor => {
      const recipe = recipes[flavor];
      const ubbInTanks = finalUBBTanksDaily[flavor]?.[dateKey] || 0;
      if (recipe && ubbInTanks > 0) {
        Object.entries(recipe).forEach(([matCode, factor]) => {
          inTanks[matCode] = (inTanks[matCode] || 0) + (ubbInTanks * factor);
        });
      }
    });
    return inTanks;
  }, [finalUBBTanksDaily, recipes, dateKey]);

  const renderHeader = (title: string, subtitle: string) => (
    <div className="mb-2 border-b-2 border-slate-900 pb-1 flex justify-between items-center shrink-0">
      <div className="flex-1">
        <h1 className="text-xl font-headline font-black text-slate-900 uppercase leading-none">{title}</h1>
        <p className="text-primary font-black text-[9px] uppercase tracking-widest mt-0.5">{subtitle}</p>
      </div>
      <div className="flex-1 flex justify-center">
        {glupLogo && <Image src={glupLogo.imageUrl} alt={translate("Logo")} width={100} height={35} className="object-contain" />}
      </div>
      <div className="flex-1 text-right">
        <p className="text-[6px] font-black text-slate-400 uppercase tracking-[0.2em] mb-0.5"><LocalizedText text={"Confidencial - Planta"} /></p>
        <p className="text-lg font-black text-slate-900 uppercase leading-none">{format(workingDate, "EEEE dd/MM", { locale: dateLocale })}</p>
        <p className="text-[7px] text-slate-500 font-bold uppercase mt-0.5">{format(workingDate, "dd 'de' MMMM yyyy", { locale: dateLocale })}</p>
      </div>
    </div>
  );

  const renderFooter = (info: string) => (
    <div className="mt-2 flex justify-between items-end border-t border-slate-200 pt-1 text-[6.5px] font-black text-slate-400 uppercase tracking-widest shrink-0">
      <div className="space-y-0.5">
        <p>{info}</p>
        <p><LocalizedText text={"EMITIDO:"} /> {format(new Date(), 'dd/MM/yyyy HH:mm', { locale: dateLocale })}</p>
      </div>
      <div className="text-right">
        <p><LocalizedText text={"MULTINACIONAL DE SABORES"} /></p>
      </div>
    </div>
  );

  return (
    <div className="bg-white w-full print:p-0">
      {/* PÁGINA 1: BALANCE DE MATERIA PRIMA */}
      <div className="page-break-section p-1 flex flex-col h-screen" style={{ pageBreakAfter: 'always', pageBreakInside: 'avoid' }}>
        {renderHeader('Balance Diario de Materia Prima', 'Reporte Diario: Físico vs Teórico')}

        <div className="flex-1 overflow-hidden border border-slate-900 rounded-sm w-full">
          <table className="w-full border-collapse text-[7pt]">
            <thead>
              <tr className="bg-[#4a7ebb] text-white font-black uppercase h-7">
                <th style={{ width: '5cm' }} className="px-1.5 py-0 border border-slate-900 text-left"><LocalizedText text={"MATERIAL"} /></th>
                <th className="px-1 py-0 border border-slate-900 text-right"><LocalizedText text={"INICIAL"} /></th>
                <th className="px-1 py-0 border border-slate-900 text-right bg-[#2f5597]"><LocalizedText text={"I. TANQUES"} /></th>
                <th className="px-1 py-0 border border-slate-900 text-right"><LocalizedText text={"RECEPCIÓN"} /></th>
                <th className="px-1 py-0 border border-slate-900 text-right"><LocalizedText text={"FINAL"} /></th>
                <th className="px-1 py-0 border border-slate-900 text-right bg-[#2f5597]"><LocalizedText text={"F. TANQUES"} /></th>
                <th className="px-1 py-0 border border-slate-900 text-right text-yellow-300"><LocalizedText text={"C. FÍSICO"} /></th>
                <th className="px-1 py-0 border border-slate-900 text-right text-emerald-300"><LocalizedText text={"C. TEÓRICO"} /></th>
                <th className="px-1 py-0 border border-slate-900 text-right"><LocalizedText text={"DIF"} /></th>
                <th className="px-1 py-0 border border-slate-900 text-right"><LocalizedText text={"VAR %"} /></th>
              </tr>
            </thead>
            <tbody>
              {ALL_MATERIALS.map((mat, idx) => {
                const stock = rawMaterialStock[mat.code] || { initialDaily: {}, receptions: {}, finalDaily: {} };
                const initial = stock.initialDaily?.[dateKey] || 0;
                const initialInTanks = materialsInTanks[mat.code] || 0;
                const reception = stock.receptions?.[dateKey] || 0;
                const final = stock.finalDaily?.[dateKey] || 0;
                const finalInTanks = materialsInFinalTanks[mat.code] || 0;
                
                const physical = (initial + initialInTanks + reception) - (final + finalInTanks);
                const theoretical = theoreticalConsumption[mat.code] || 0;
                const variance = physical - theoretical;
                const variancePct = theoretical > 0 ? (variance / theoretical) * 100 : 0;

                return (
                  <tr key={mat.code} className={`h-5 font-bold ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}>
                    <td style={{ width: '5cm' }} className="px-1.5 py-0 border border-slate-300 uppercase truncate leading-none">{mat.description}</td>
                    <td className="px-1 py-0 border border-slate-300 text-right tabular-nums">{initial.toLocaleString('es-ES', { maximumFractionDigits: 1 })}</td>
                    <td className="px-1 py-0 border border-slate-300 text-right tabular-nums bg-indigo-50/50">{initialInTanks.toLocaleString('es-ES', { maximumFractionDigits: 1 })}</td>
                    <td className="px-1 py-0 border border-slate-300 text-right tabular-nums">{reception.toLocaleString('es-ES', { maximumFractionDigits: 1 })}</td>
                    <td className="px-1 py-0 border border-slate-300 text-right tabular-nums">{final.toLocaleString('es-ES', { maximumFractionDigits: 1 })}</td>
                    <td className="px-1 py-0 border border-slate-300 text-right tabular-nums bg-purple-50/50">{finalInTanks.toLocaleString('es-ES', { maximumFractionDigits: 1 })}</td>
                    <td className="px-1 py-0 border border-slate-300 text-right tabular-nums bg-amber-50/20 font-black">{physical.toLocaleString('es-ES', { maximumFractionDigits: 1 })}</td>
                    <td className="px-1 py-0 border border-slate-300 text-right tabular-nums bg-emerald-50/20 font-black">{theoretical.toLocaleString('es-ES', { maximumFractionDigits: 1 })}</td>
                    <td className="px-1 py-0 border border-slate-300 text-right tabular-nums text-slate-700">
                      {variance.toLocaleString('es-ES', { maximumFractionDigits: 1 })}
                    </td>
                    <td className={`px-1 py-0 border border-slate-300 text-right tabular-nums ${Math.abs(variancePct) > 10 ? 'text-red-600 font-black' : 'text-slate-600'}`}>
                      {variancePct > 0 ? '+' : ''}{variancePct.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {renderFooter('SISTEMA DE GESTIÓN DE MATERIA PRIMA - BALANCE DIARIO (PÁGINA 1 DE 2)')}
      </div>

      {/* PÁGINA 2: REGISTRO DE PRODUCCIÓN UBB */}
      <div className="page-break-section p-1 flex flex-col h-screen" style={{ pageBreakInside: 'avoid' }}>
        {renderHeader('Registro de Producción (UBB)', 'Desglose Diario de Preparación y Consumo')}

        <div className="flex-1 overflow-hidden border border-slate-900 rounded-sm w-full">
          <table className="w-full border-collapse text-[7.5pt] h-full">
            <thead>
              <tr className="bg-[#10b981] text-white font-black uppercase h-7">
                <th style={{ width: '6cm' }} className="px-4 py-0 border border-slate-900 text-left"><LocalizedText text={"PRODUCTO (SABOR)"} /></th>
                <th className="px-4 py-0 border border-slate-900 text-right"><LocalizedText text={"UBB INICIAL"} /></th>
                <th className="px-4 py-0 border border-slate-900 text-right"><LocalizedText text={"UBB PREPARADO"} /></th>
                <th className="px-4 py-0 border border-slate-900 text-right bg-[#065f46]"><LocalizedText text={"DISPONIBLE"} /></th>
                <th className="px-4 py-0 border border-slate-900 text-right"><LocalizedText text={"UBB FINAL"} /></th>
                <th className="px-4 py-0 border border-slate-900 text-right bg-[#064e3b] text-yellow-300"><LocalizedText text={"CONSUMO"} /></th>
              </tr>
            </thead>
            <tbody>
              {PRODUCT_LIST.map((flavor, idx) => {
                const initial = initialUBBTanksDaily[flavor]?.[dateKey] || 0;
                const prepared = manualUBB[flavor]?.[dateKey] || 0;
                const final = finalUBBTanksDaily[flavor]?.[dateKey] || 0;
                
                const available = initial + prepared;
                const consumption = available - final;

                return (
                  <tr key={flavor} className={`h-6 font-bold ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}>
                    <td style={{ width: '6cm' }} className="px-4 py-0 border border-slate-300 uppercase leading-none">{flavor}</td>
                    <td className="px-4 py-0 border border-slate-300 text-right tabular-nums">{initial.toLocaleString('es-ES', { minimumFractionDigits: 1 })}</td>
                    <td className="px-4 py-0 border border-slate-300 text-right tabular-nums bg-emerald-50/30">{prepared.toLocaleString('es-ES', { minimumFractionDigits: 1 })}</td>
                    <td className="px-4 py-0 border border-slate-300 text-right tabular-nums font-black">{available.toLocaleString('es-ES', { minimumFractionDigits: 1 })}</td>
                    <td className="px-4 py-0 border border-slate-300 text-right tabular-nums">{final.toLocaleString('es-ES', { minimumFractionDigits: 1 })}</td>
                    <td className="px-4 py-0 border border-slate-300 text-right tabular-nums bg-emerald-100/50 font-black text-emerald-900">
                      {consumption.toLocaleString('es-ES', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-emerald-100 text-slate-900 font-black">
              <tr className="h-8">
                <td style={{ width: '6cm' }} className="px-4 py-0 border border-slate-900 uppercase"><LocalizedText text={"TOTALES DIARIOS"} /></td>
                <td className="px-4 py-0 border border-slate-900 text-right tabular-nums">
                  {PRODUCT_LIST.reduce((a, f) => a + (initialUBBTanksDaily[f]?.[dateKey] || 0), 0).toLocaleString('es-ES', { minimumFractionDigits: 1 })}
                </td>
                <td className="px-4 py-0 border border-slate-900 text-right tabular-nums">
                  {PRODUCT_LIST.reduce((a, f) => a + (manualUBB[f]?.[dateKey] || 0), 0).toLocaleString('es-ES', { minimumFractionDigits: 1 })}
                </td>
                <td className="px-4 py-0 border border-slate-900 text-right tabular-nums">
                  {PRODUCT_LIST.reduce((a, f) => a + (initialUBBTanksDaily[f]?.[dateKey] || 0) + (manualUBB[f]?.[dateKey] || 0), 0).toLocaleString('es-ES', { minimumFractionDigits: 1 })}
                </td>
                <td className="px-4 py-0 border border-slate-900 text-right tabular-nums">
                  {PRODUCT_LIST.reduce((a, f) => a + (finalUBBTanksDaily[f]?.[dateKey] || 0), 0).toLocaleString('es-ES', { minimumFractionDigits: 1 })}
                </td>
                <td className="px-4 py-0 border border-slate-900 text-right tabular-nums bg-emerald-200 text-[10pt]">
                  {PRODUCT_LIST.reduce((a, f) => {
                    const init = initialUBBTanksDaily[f]?.[dateKey] || 0;
                    const prep = manualUBB[f]?.[dateKey] || 0;
                    const fin = finalUBBTanksDaily[f]?.[dateKey] || 0;
                    return a + ((init + prep) - fin);
                  }, 0).toLocaleString('es-ES', { minimumFractionDigits: 2 })}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {renderFooter('SISTEMA DE GESTIÓN DE MATERIA PRIMA - REGISTRO DE UBB (PÁGINA 2 DE 2)')}
      </div>
    </div>
  );
}