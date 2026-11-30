'use client';


import { LocalizedText } from '@/components/LanguageProvider';import { useMemo, useState } from 'react';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Trash2 } from 'lucide-react';
import { SeguimientoOrdenLinea, LineaKey, useSeguimientoOrdenes } from '@/hooks/use-seguimiento-ordenes';

export interface SeguimientoOrdenFuente {
  id: string;
  sabor: string;
  codigoProducto: string;
  fechaInicio: string;
  fechaFin: string;
  numeroOrden: string;
  cajasCompletadas: number;
}

export function SeguimientoLineaTable({
  linea,
  label,
  filasAuto = [],
}: {
  linea: LineaKey;
  label: string;
  filasAuto?: SeguimientoOrdenFuente[];
}) {
  const { data, updateRow, deleteRow, autoOverrides, updateAutoOverride, syncError } = useSeguimientoOrdenes(linea);
  const [saborFilter, setSaborFilter] = useState<string>('all');

  const formatUbbTotal = (value: number): string =>
    (Math.round(((Number(value) || 0) + Number.EPSILON) * 100) / 100).toFixed(2);

  const handleUpdate = (id: string, updates: Partial<SeguimientoOrdenLinea>) => {
    updateRow(id, updates);
  };

  // Diferencia = Cajas completadas - Cajas Planificadas
  const recalcDiferencia = (planificadas: number, completadas: number) => {
    return (Number(completadas) || 0) - (Number(planificadas) || 0);
  };

  // Diferencia2 = Jarabe Real - Jarabe requerido
  const recalcDiferencia2 = (requerido: number, real: number) => {
    return (Number(real) || 0) - (Number(requerido) || 0);
  };

  const getLineMultiplier = (linea: LineaKey): number => {
    const n = parseInt(linea.replace('linea-', ''), 10);
    if (n >= 1 && n <= 4) return 6;
    if (n === 5 || n === 7) return 12;
    if (n === 6) return 15;
    return 6;
  };

  const getBebidaTerminadaMultiplier = (linea: LineaKey): number => {
    const n = parseInt(linea.replace('linea-', ''), 10);
    if (n >= 1 && n <= 4) return 2;
    if (n === 5) return 1.5;
    if (n === 6) return 0.4;
    if (n === 7) return 1;
    return 2;
  };

  const getRmMultiplier = (sabor: string): number | null => {
    const rmMap: Record<string, number> = {
      'GLUP COLA': 6,
      'GLUP KOLITA': 6,
      'GLUP FRESH': 6,
      'GLUP UVA': 5,
      'GLUP MANZANA VERDE': 6,
      'GLUP PIÑA': 5,
      'GLUP NARANJA': 5,
      'GLUP PIÑA PARCHITA': 5,
      'GLUP MANZANA ROJA': 5.8,
    };
    const upper = sabor.toUpperCase();
    if (upper.startsWith('JUSTY')) return null;
    return rmMap[upper] || 6;
  };

  const calcularJarabeRequerido = (row: { sabor: string; cajasCompletadas?: number; producto?: string | number; pnc?: number }, lineaKey: LineaKey): number => {
    const cajasCompletadas = Number(row.cajasCompletadas) || 0;
    const pnc = Number(row.pnc) || 0;
    const producto = Number(row.producto) || 0;
    const botellasT = (cajasCompletadas + pnc) * getLineMultiplier(lineaKey) + producto;
    const bebidaTerminada = botellasT * getBebidaTerminadaMultiplier(lineaKey);
    const rm = getRmMultiplier(row.sabor);
    return rm ? bebidaTerminada / rm : bebidaTerminada;
  };

  const saboresDisponibles = useMemo(
    () => ['all', ...Array.from(new Set([
      ...data.map((row) => row.sabor),
      ...filasAuto.map((row) => row.sabor),
    ].filter((sabor): sabor is string => Boolean(sabor?.trim())))).sort()],
    [data, filasAuto]
  );

  const filteredData = useMemo(
    () => data.filter((row) => saborFilter === 'all' || row.sabor === saborFilter),
    [data, saborFilter]
  );

  const filteredFilasAuto = useMemo(
    () => filasAuto.filter((row) => saborFilter === 'all' || row.sabor === saborFilter),
    [filasAuto, saborFilter]
  );

  const totales = useMemo(() => {
    // Solo se suman las filas manuales (las automáticas ya traen sus propios totales en cajasCompletadas)
    const manuales = filteredData.reduce(
      (acc, row) => {
        acc.cajasPlanificadas += Number(row.cajasPlanificadas) || 0;
        acc.cajasCompletadas += Number(row.cajasCompletadas) || 0;
        acc.diferencia += Number(row.diferencia) || 0;
        acc.jarabeRequerido += calcularJarabeRequerido(row, linea);
        acc.jarabeReal += Number(row.jarabeReal) || 0;
        acc.diferencia2 += (Number(row.jarabeReal) || 0) - calcularJarabeRequerido(row, linea);
        acc.botellasT += (Number(row.cajasCompletadas) || 0) * getLineMultiplier(linea) + (Number(row.producto) || 0);
        acc.ubb += Number(row.ubb) || 0;
        acc.pnc += Number(row.pnc) || 0;
        return acc;
      },
      { cajasPlanificadas: 0, cajasCompletadas: 0, diferencia: 0, jarabeRequerido: 0, jarabeReal: 0, diferencia2: 0, botellasT: 0, ubb: 0, pnc: 0 }
    );

    const autoCajasCompletadas = filteredFilasAuto.reduce((sum, f) => sum + (Number(f.cajasCompletadas) || 0), 0);
    const autoCajasPlanificadas = filteredFilasAuto.reduce((sum, f) => sum + (Number(autoOverrides[f.id]?.cajasPlanificadas) || 0), 0);
    const autoJarabeReal = filteredFilasAuto.reduce((sum, f) => sum + (Number(autoOverrides[f.id]?.jarabeReal) || 0), 0);
    const autoUbb = filteredFilasAuto.reduce((sum, f) => sum + (Number(autoOverrides[f.id]?.ubb) || 0), 0);
    const autoPnc = filteredFilasAuto.reduce((sum, f) => sum + (Number(autoOverrides[f.id]?.pnc) || 0), 0);
    // Diferencia = Cajas completadas - Cajas Planificadas | Diferencia2 = Jarabe Real - Jarabe requerido
    const autoDiferencia = filteredFilasAuto.reduce((sum, f) => sum + ((Number(f.cajasCompletadas) || 0) - (Number(autoOverrides[f.id]?.cajasPlanificadas) || 0)), 0);
    const autoBotellasT = filteredFilasAuto.reduce((sum, f) => {
      const overrideProducto = Number(autoOverrides[f.id]?.producto) || 0;
      return sum + ((Number(f.cajasCompletadas) || 0) * getLineMultiplier(linea) + overrideProducto);
    }, 0);
    const autoJarabeRequerido = filteredFilasAuto.reduce((sum, f) => {
      const overrideProducto = Number(autoOverrides[f.id]?.producto) || 0;
      const overridePnc = Number(autoOverrides[f.id]?.pnc) || 0;
      return sum + calcularJarabeRequerido({ ...f, producto: overrideProducto, pnc: overridePnc }, linea);
    }, 0);
    const autoDiferencia2 = filteredFilasAuto.reduce((sum, f) => {
      const overrideProducto = Number(autoOverrides[f.id]?.producto) || 0;
      const overridePnc = Number(autoOverrides[f.id]?.pnc) || 0;
      const req = calcularJarabeRequerido({ ...f, producto: overrideProducto, pnc: overridePnc }, linea);
      const real = Number(autoOverrides[f.id]?.jarabeReal) || 0;
      return sum + (real - req);
    }, 0);

    return {
      ...manuales,
      cajasPlanificadas: manuales.cajasPlanificadas + autoCajasPlanificadas,
      cajasCompletadas: manuales.cajasCompletadas + autoCajasCompletadas,
      diferencia: manuales.diferencia + autoDiferencia,
      jarabeRequerido: manuales.jarabeRequerido + autoJarabeRequerido,
      jarabeReal: manuales.jarabeReal + autoJarabeReal,
      diferencia2: manuales.diferencia2 + autoDiferencia2,
      ubb: manuales.ubb + autoUbb,
      pnc: manuales.pnc + autoPnc,
      botellasT: manuales.botellasT + autoBotellasT,
    };
  }, [filteredData, filteredFilasAuto, autoOverrides, linea]);

  const headers = [
    'Sabor',
    'Código de producto',
    'Fecha de inicio',
    'Fecha de finalización',
    'Número de orden',
    'Cajas Planificadas',
    'Cajas completadas',
    'Diferencia',
    'Jarabe requerido',
    'Jarabe Real',
    'Diferencia2',
    'Producto',
    'Botellas T',
    'UBB',
    'PNC',
    '',
  ];

  return (
    <div className="dark-order-followup-table border border-slate-200 rounded-[2rem] bg-slate-50/30 overflow-visible">
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-sky-500" />
          <h4 className="font-black text-[10px] uppercase tracking-widest text-slate-700">{label}</h4>
        </div>
        <div className="flex items-center gap-2">
          {filasAuto.length > 0 && (
            <span className="text-[9px] font-black uppercase tracking-widest text-emerald-600 bg-emerald-50 border border-emerald-200 rounded-full px-3 py-1">
              <LocalizedText text={"Auto · Carga Prodt"} />
            </span>
          )}
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-2 py-1.5">
            <label className="text-[9px] font-black uppercase tracking-widest text-slate-500"><LocalizedText text={"Sabor"} /></label>
            <select
              value={saborFilter}
              onChange={(e) => setSaborFilter(e.target.value)}
              className="h-8 min-w-[160px] rounded-md border border-slate-200 bg-white px-2 text-[10px] font-bold text-slate-700 outline-none"
            >
              {saboresDisponibles.map((sabor) => (
                <option key={sabor} value={sabor}>
                  {sabor === 'all' ? 'Todos' : sabor}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
      {syncError && (
        <p role="alert" className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {syncError}
        </p>
      )}
      <div className="p-2 sm:p-4 overflow-x-auto">
        <Table className="border-separate border-spacing-0">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {headers.map((h, i) => (
                <TableHead
                  key={i}
                  className={`text-[10px] font-black uppercase tracking-widest text-slate-500 h-11 first:rounded-l-xl last:rounded-r-xl ${
                    i === 0 ? 'pl-5' : ''
                  }                    ${i === 15 ? 'w-[60px] text-right pr-4' : 'text-center'}`}
                >
                  {h}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredData.length === 0 && filteredFilasAuto.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={16} className="text-center py-16">
                  <div className="flex flex-col items-center gap-2 text-slate-400">
                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center">
                      <Trash2 className="h-4 w-4" />
                    </div>
                    <p className="text-[10px] font-bold uppercase tracking-widest">
                      {saborFilter === 'all' ? 'Sin registros' : 'Sin registros para este sabor'}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              <>
                {filteredFilasAuto.map((row) => {
                  const ov = autoOverrides[row.id] ?? {};
                  const planificadas = Number(ov.cajasPlanificadas) || 0;
                  const jarabeReal = Number(ov.jarabeReal) || 0;
                  const jarabeRequerido = calcularJarabeRequerido({ ...row, producto: Number(ov.producto) || 0, pnc: Number(ov.pnc) || 0 }, linea);
                  const difCajas = (Number(row.cajasCompletadas) || 0) - planificadas;
                  const difJarabe = jarabeReal - jarabeRequerido;
                  return (
                  <TableRow key={`auto-${row.id}`} className="group bg-emerald-50/40 hover:bg-emerald-50/70 transition-colors">
                    <TableCell className="text-[11px] font-semibold text-slate-800 py-2.5 pl-5 border-b border-slate-100">{row.sabor}</TableCell>
                    <TableCell className="text-[11px] font-medium text-slate-700 py-2.5 border-b border-slate-100">{row.codigoProducto || '—'}</TableCell>
                    <TableCell className="text-[11px] font-medium text-slate-700 py-2.5 border-b border-slate-100">{row.fechaInicio}</TableCell>
                    <TableCell className="text-[11px] font-medium text-slate-700 py-2.5 border-b border-slate-100">{row.fechaFin}</TableCell>
                    <TableCell className="text-[11px] font-semibold text-slate-800 py-2.5 border-b border-slate-100">{row.numeroOrden}</TableCell>
                    <TableCell className="py-2 border-b border-slate-100">
                      <Input
                        type="number"
                        value={ov.cajasPlanificadas || ''}
                        onChange={(e) => updateAutoOverride(row.id, { cajasPlanificadas: Number(e.target.value) || 0 })}
                        className="h-7 w-24 text-center text-[11px] font-semibold rounded-md border-transparent bg-white/70 focus:bg-white focus:border-sky-300 focus:ring-2 focus:ring-sky-100 transition-all mx-auto"
                      />
                    </TableCell>
                    <TableCell className="text-[11px] font-black text-emerald-700 py-2.5 border-b border-slate-100 text-center">{row.cajasCompletadas}</TableCell>
                    <TableCell className="text-[11px] font-black text-slate-900 py-2.5 border-b border-slate-100 text-center">{difCajas}</TableCell>
                      <TableCell className="text-[11px] font-black text-slate-900 py-2.5 border-b border-slate-100 text-center">{calcularJarabeRequerido({ ...row, producto: Number(ov.producto) || 0, pnc: Number(ov.pnc) || 0 }, linea).toFixed(1)}</TableCell>
                    <TableCell className="py-2 border-b border-slate-100">
                      <Input
                        type="number"
                        value={ov.jarabeReal || ''}
                        onChange={(e) => updateAutoOverride(row.id, { jarabeReal: Number(e.target.value) || 0 })}
                        className="h-7 w-24 text-center text-[11px] font-semibold rounded-md border-transparent bg-white/70 focus:bg-white focus:border-sky-300 focus:ring-2 focus:ring-sky-100 transition-all mx-auto"
                      />
                    </TableCell>
                     <TableCell className="text-[11px] font-black text-slate-900 py-2.5 border-b border-slate-100 text-center">{difJarabe.toFixed(1)}</TableCell>
                    <TableCell className="py-2 border-b border-slate-100">
                      <Input
                        type="text"
                        value={ov.producto ?? ''}
                        onChange={(e) => updateAutoOverride(row.id, { producto: e.target.value })}
                        className="h-7 w-24 text-[11px] font-semibold rounded-md border-transparent bg-white/70 focus:bg-white focus:border-sky-300 focus:ring-2 focus:ring-sky-100 transition-all"
                       />
                     </TableCell>
                     <TableCell className="text-[11px] font-black text-slate-900 py-2.5 border-b border-slate-100 text-center">{(Number(row.cajasCompletadas) || 0) * getLineMultiplier(linea) + (Number(ov.producto) || 0)}</TableCell>
                     <TableCell className="py-2 border-b border-slate-100">
                        <Input
                          type="number"
                             step="0.01"
                          value={ov.ubb || ''}
                          onChange={(e) => updateAutoOverride(row.id, { ubb: Number(e.target.value) || 0 })}
                          className="h-7 w-24 text-center text-[11px] font-semibold rounded-md border-transparent bg-white/70 focus:bg-white focus:border-sky-300 focus:ring-2 focus:ring-sky-100 transition-all mx-auto"
                        />
                     </TableCell>
                     <TableCell className="py-2 border-b border-slate-100">
                        <Input
                          type="number"
                          value={ov.pnc || ''}
                          onChange={(e) => updateAutoOverride(row.id, { pnc: Number(e.target.value) || 0 })}
                          className="h-7 w-20 text-center text-[11px] font-semibold rounded-md border-transparent bg-white/70 focus:bg-white focus:border-sky-300 focus:ring-2 focus:ring-sky-100 transition-all mx-auto"
                        />
                     </TableCell>
                     <TableCell className="py-2.5 border-b border-slate-100 text-right pr-4" />
                  </TableRow>
                  );
                })}
                {filteredData.map((row) => (
                  <TableRow key={row.id} className="group hover:bg-sky-50/60 transition-colors">
                    <TableCell className="text-[11px] font-semibold text-slate-800 py-2.5 pl-5 border-b border-slate-100">{row.sabor}</TableCell>
                    <TableCell className="text-[11px] font-medium text-slate-600 py-2.5 border-b border-slate-100">{row.codigoProducto}</TableCell>
                    <TableCell className="text-[11px] font-medium text-slate-600 py-2.5 border-b border-slate-100">{row.fechaInicio}</TableCell>
                    <TableCell className="text-[11px] font-medium text-slate-600 py-2.5 border-b border-slate-100">{row.fechaFin}</TableCell>
                    <TableCell className="text-[11px] font-semibold text-slate-800 py-2.5 border-b border-slate-100">{row.numeroOrden}</TableCell>
                    <TableCell className="py-2 border-b border-slate-100">
                      <Input
                        type="number"
                        value={row.cajasPlanificadas || ''}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          const dif = recalcDiferencia(val, row.cajasCompletadas);
                          handleUpdate(row.id, { cajasPlanificadas: val, diferencia: dif });
                        }}
                        className="h-7 w-24 text-center text-[11px] font-semibold rounded-md border-transparent bg-slate-50 focus:bg-white focus:border-sky-300 focus:ring-2 focus:ring-sky-100 transition-all mx-auto"
                      />
                    </TableCell>
                    <TableCell className="py-2 border-b border-slate-100">
                      <Input
                        type="number"
                        value={row.cajasCompletadas || ''}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          const dif = recalcDiferencia(row.cajasPlanificadas, val);
                          handleUpdate(row.id, { cajasCompletadas: val, diferencia: dif });
                        }}
                        className="h-7 w-16 text-center text-[11px] font-semibold rounded-md border-transparent bg-slate-50 focus:bg-white focus:border-sky-300 focus:ring-2 focus:ring-sky-100 transition-all mx-auto"
                      />
                    </TableCell>
                    <TableCell className="text-[11px] font-black text-slate-900 py-2.5 border-b border-slate-100 text-center">{row.diferencia}</TableCell>
                     <TableCell className="text-[11px] font-black text-slate-900 py-2.5 border-b border-slate-100 text-center">{calcularJarabeRequerido(row, linea).toFixed(1)}</TableCell>
                    <TableCell className="py-2 border-b border-slate-100">
                      <Input
                        type="number"
                        value={row.jarabeReal || ''}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          const dif2 = recalcDiferencia2(row.jarabeRequerido, val);
                          handleUpdate(row.id, { jarabeReal: val, diferencia2: dif2 });
                        }}
                        className="h-7 w-24 text-center text-[11px] font-semibold rounded-md border-transparent bg-slate-50 focus:bg-white focus:border-sky-300 focus:ring-2 focus:ring-sky-100 transition-all mx-auto"
                      />
                    </TableCell>
                     <TableCell className="text-[11px] font-black text-slate-900 py-2.5 border-b border-slate-100 text-center">{((Number(row.jarabeReal) || 0) - calcularJarabeRequerido(row, linea)).toFixed(1)}</TableCell>
                    <TableCell className="text-[11px] font-medium text-slate-600 py-2.5 border-b border-slate-100">{row.producto}</TableCell>
                     <TableCell className="text-[11px] font-black text-slate-900 py-2.5 border-b border-slate-100 text-center">{(Number(row.cajasCompletadas) || 0) * getLineMultiplier(linea) + (Number(row.producto) || 0)}</TableCell>
                     <TableCell className="py-2 border-b border-slate-100">
                       <Input
                         type="number"
                         step="0.01"
                         value={row.ubb || ''}
                         onChange={(e) => handleUpdate(row.id, { ubb: Number(e.target.value) || 0 })}
                         className="h-7 w-24 text-center text-[11px] font-semibold rounded-md border-transparent bg-slate-50 focus:bg-white focus:border-sky-300 focus:ring-2 focus:ring-sky-100 transition-all mx-auto"
                       />
                     </TableCell>
                     <TableCell className="py-2 border-b border-slate-100">
                       <Input
                         type="number"
                         value={row.pnc || ''}
                         onChange={(e) => handleUpdate(row.id, { pnc: Number(e.target.value) || 0 })}
                         className="h-7 w-20 text-center text-[11px] font-semibold rounded-md border-transparent bg-slate-50 focus:bg-white focus:border-sky-300 focus:ring-2 focus:ring-sky-100 transition-all mx-auto"
                       />
                     </TableCell>
                     <TableCell className="py-2.5 border-b border-slate-100 text-right pr-4">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 text-slate-300 hover:text-red-600 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={() => deleteRow(row.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </>
            )}
          </TableBody>
          {(filteredData.length > 0 || filteredFilasAuto.length > 0) && (
            <TableFooter>
              <TableRow className="hover:bg-transparent bg-transparent">
                <TableCell colSpan={5} className="text-right font-black text-[10px] uppercase tracking-widest text-slate-700 py-4 pl-5 border-t-2 border-slate-200"><LocalizedText text={"TOTALES"} /></TableCell>
                <TableCell className="text-center font-black text-[11px] text-sky-700 py-4 border-t-2 border-slate-200">{totales.cajasPlanificadas}</TableCell>
                <TableCell className="text-center font-black text-[11px] text-sky-700 py-4 border-t-2 border-slate-200">{totales.cajasCompletadas}</TableCell>
                <TableCell className="text-center font-black text-[11px] text-sky-700 py-4 border-t-2 border-slate-200">{totales.diferencia}</TableCell>
                <TableCell className="text-center font-black text-[11px] text-sky-700 py-4 border-t-2 border-slate-200">{totales.jarabeRequerido.toFixed(2)}</TableCell>
                <TableCell className="text-center font-black text-[11px] text-sky-700 py-4 border-t-2 border-slate-200">{totales.jarabeReal.toFixed(2)}</TableCell>
                <TableCell className="text-center font-black text-[11px] text-sky-700 py-4 border-t-2 border-slate-200">{totales.diferencia2.toFixed(2)}</TableCell>
                <TableCell className="border-t-2 border-slate-200" />
                <TableCell className="text-center font-black text-[11px] text-sky-700 py-4 border-t-2 border-slate-200">{totales.botellasT}</TableCell>
                <TableCell className="text-center font-black text-[11px] text-sky-700 py-4 border-t-2 border-slate-200">{formatUbbTotal(totales.ubb)}</TableCell>
                <TableCell className="text-center font-black text-[11px] text-sky-700 py-4 border-t-2 border-slate-200">{totales.pnc}</TableCell>
                <TableCell className="border-t-2 border-slate-200" />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </div>
  );
}

export function SeguimientoLinea1Table() {
  return <SeguimientoLineaTable linea="linea-1" label="Línea 1" />;
}

export function SeguimientoLinea2Table() {
  return <SeguimientoLineaTable linea="linea-2" label="Línea 2" />;
}

export function SeguimientoLinea3Table() {
  return <SeguimientoLineaTable linea="linea-3" label="Línea 3" />;
}

export function SeguimientoLinea4Table() {
  return <SeguimientoLineaTable linea="linea-4" label="Línea 4" />;
}

export function SeguimientoLinea5Table() {
  return <SeguimientoLineaTable linea="linea-5" label="Línea 5" />;
}

export function SeguimientoLinea6Table() {
  return <SeguimientoLineaTable linea="linea-6" label="Línea 6" />;
}

export function SeguimientoLinea7Table() {
  return <SeguimientoLineaTable linea="linea-7" label="Línea 7" />;
}
