
"use client";


import { LocalizedText , useLanguage } from '@/components/LanguageProvider';import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { format } from 'date-fns';
import { Package, BarChart3, Loader2, Calendar } from 'lucide-react';

const LINES = ["1", "2", "3", "4", "5", "6", "7", "8"];
const PRODUCT_LIST = [
  "GLUP COLA", "GLUP FRESH", "GLUP UVA", "GLUP PIÑA", "GLUP NARANJA", "GLUP KOLITA",
  "GLUP MANZANA VERDE", "GLUP PONCHE", "GLUP CHICLE", "GLUP PIÑA PARCHITA", "GLUP MANZANA ROJA", 
  "JUSTY NARANJA", "JUSTY DURAZNO", "JUSTY MANDARINA", "JUSTY SANDIA", "JUSTY LIMON", 
  "JUSTY TAMARINDO", "JUSTY MANZANA", "JUSTY PERA", "VITA TEA DURAZNO", "VITA TEA LIMON"
];

interface ProductionEntryDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (lineId: string, flavor: string, dateKey: string, quantity: number) => void;
}

export function ProductionEntryDialog({ isOpen, onClose, onSave }: ProductionEntryDialogProps) {
  const { translate } = useLanguage();
  const [dateStr, setDateStr] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [lineId, setLineId] = useState<string>("");
  const [flavor, setFlavor] = useState<string>("");
  const [quantity, setQuantity] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = () => {
    if (!dateStr || !lineId || !flavor || !quantity) return;
    
    setIsSaving(true);
    
    setTimeout(() => {
      onSave(lineId, flavor, dateStr, Number(quantity));
      setIsSaving(false);
      resetAndClose();
    }, 400);
  };

  const resetAndClose = () => {
    setLineId("");
    setFlavor("");
    setQuantity("");
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[450px] rounded-3xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <div className="flex items-center gap-3 mb-2">
            <div className="bg-emerald-500/10 p-2.5 rounded-2xl">
              <BarChart3 className="h-6 w-6 text-emerald-600" />
            </div>
            <div>
              <DialogTitle className="font-headline text-2xl text-slate-900"><LocalizedText text={"Cargar Producción Real"} /></DialogTitle>
              <DialogDescription className="text-slate-500"><LocalizedText text={"Registra el resultado final de la jornada."} /></DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="grid gap-6 py-4">
          <div className="grid gap-2">
            <Label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1"><LocalizedText text={"Fecha de Producción"} /></Label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-500 z-10" />
              <Input
                type="date"
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="h-12 pl-10 rounded-2xl border-slate-100 bg-slate-50 font-bold focus:bg-white transition-all"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1"><LocalizedText text={"Línea"} /></Label>
              <Select value={lineId} onValueChange={setLineId}>
                <SelectTrigger className="h-12 rounded-2xl border-slate-100 bg-slate-50 font-bold">
                  <SelectValue placeholder={translate("Línea")} />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {LINES.map(l => <SelectItem key={l} value={l} className="font-bold"><LocalizedText text={"Línea"} /> {l}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1"><LocalizedText text={"Producto"} /></Label>
              <Select value={flavor} onValueChange={setFlavor}>
                <SelectTrigger className="h-12 rounded-2xl border-slate-100 bg-slate-50 font-bold">
                  <SelectValue placeholder={translate("Sabor")} />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {PRODUCT_LIST.map(p => <SelectItem key={p} value={p} className="font-bold">{p}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-2">
            <Label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 text-emerald-600"><LocalizedText text={"Producción Real (Cajas)"} /></Label>
            <div className="relative">
              <Package className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-emerald-500" />
              <Input
                type="number"
                placeholder={translate("0")}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="h-16 pl-12 rounded-2xl border-emerald-100 bg-emerald-50/30 font-black text-2xl text-emerald-700 focus:ring-emerald-500/20"
              />
            </div>
          </div>
        </div>

        <DialogFooter className="gap-3 mt-4">
          <Button variant="ghost" onClick={resetAndClose} className="rounded-2xl h-12 font-bold px-6">
            <LocalizedText text={"Cancelar"} />
          </Button>
          <Button 
            onClick={handleSave} 
            disabled={!lineId || !flavor || !quantity || isSaving}
            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl h-12 font-black uppercase text-[10px] tracking-widest flex-1 shadow-lg shadow-emerald-200 transition-all hover:translate-y-[-1px]"
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Guardar Producción"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
