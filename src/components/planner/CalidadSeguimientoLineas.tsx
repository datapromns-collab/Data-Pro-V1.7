"use client";


import { useLanguage } from '@/components/LanguageProvider';export function CalidadSeguimientoLineas() {
  const { translate } = useLanguage();
  return <section aria-label={translate("Seguimiento en Lineas")} className="min-h-0 flex-1 rounded-2xl bg-slate-50/70 p-3" />;
}
