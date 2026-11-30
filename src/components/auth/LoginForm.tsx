"use client";


import { LocalizedText , useLanguage } from '@/components/LanguageProvider';import { useState } from 'react';
import Image from 'next/image';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Lock, User, AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

interface LoginFormProps {
  onLogin: (id: string, pass: string) => Promise<boolean>;
}

export function LoginForm({ onLogin }: LoginFormProps) {
  const { translate } = useLanguage();
  const [id, setId] = useState('');
  const [pass, setPass] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const success = await onLogin(id, pass);
      if (!success) setError('Credenciales incorrectas o acceso temporalmente no disponible');
    } catch (submitError) {
      console.error('[LoginForm] Server sign-in failed', submitError);
      setError(submitError instanceof Error
        ? submitError.message
        : 'No se pudo iniciar sesión. Verifica la conexión o contacta al administrador.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f8fafc] p-4">
      <Card className="w-full max-w-[400px] p-8 shadow-2xl border-slate-200 rounded-3xl bg-white/80 backdrop-blur-xl">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="bg-white p-3 rounded-2xl shadow-xl border border-slate-100 mb-4 w-20 h-20 flex items-center justify-center">
            <Image src="/logo.svg" alt={translate("Data Pro")} width={64} height={64} className="object-contain" />
          </div>
          <h1 className="text-2xl font-headline font-bold text-slate-900"><LocalizedText text={"Data Pro"} /></h1>
          <p className="text-sm text-slate-500 mt-1"><LocalizedText text={"Ingresa tus credenciales para continuar"} /></p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <Label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1"><LocalizedText text={"ID de Usuario"} /></Label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-sky-500 z-10" />
              <Input 
                className="pl-10 h-12 bg-slate-50 border-sky-200 rounded-xl focus:bg-white focus:border-sky-500 focus-visible:ring-sky-500/20 focus-visible:ring-2 ring-offset-0 transition-all"
                placeholder={translate("Ingresa tu ID")}
                value={id}
                onChange={(e) => setId(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1"><LocalizedText text={"Contraseña"} /></Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-sky-500 z-10" />
              <Input 
                type="password"
                className="pl-10 h-12 bg-slate-50 border-sky-200 rounded-xl focus:bg-white focus:border-sky-500 focus-visible:ring-sky-500/20 focus-visible:ring-2 ring-offset-0 transition-all"
                placeholder={translate("••••••••")}
                value={pass}
                onChange={(e) => setPass(e.target.value)}
                required
              />
            </div>
          </div>

          {error && (
            <Alert variant="destructive" className="py-2 px-3 rounded-xl border-destructive/20 bg-destructive/5">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="text-xs font-bold">{error}</AlertDescription>
            </Alert>
          )}

          <Button 
            type="submit" 
            disabled={isSubmitting}
            className="w-full h-12 rounded-xl font-black uppercase text-xs tracking-[0.2em] shadow-lg bg-sky-500 hover:bg-sky-600 text-white shadow-sky-200 border-0 hover:translate-y-[-1px] transition-all"
          >
            {isSubmitting ? 'Validando…' : 'Iniciar Sesión'}
          </Button>
        </form>

        <div className="mt-8 pt-6 border-t border-slate-100 text-center">
          <p className="text-[10px] font-black text-slate-300 uppercase tracking-widest leading-relaxed">
            <LocalizedText text={"Multinacional de Sabores"} /><br/>
            <LocalizedText text={"Sistema de Gestión de Producción"} />
          </p>
        </div>
      </Card>
    </div>
  );
}
