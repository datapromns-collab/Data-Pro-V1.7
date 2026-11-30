"use client"


import { LocalizedText, useLanguage } from '@/components/LanguageProvider';
import { useAppUpdate } from "@/hooks/use-service-worker-update"
import { useToast } from "@/hooks/use-toast"
import { useEffect } from "react"
import { Button } from "@/components/ui/button"
import { RefreshCw } from "lucide-react"

export function UpdateBanner() {
  const { translate: translateUI } = useLanguage()
  const { updateAvailable, applyUpdate } = useAppUpdate()
  const { toast } = useToast()

  useEffect(() => {
    if (updateAvailable) {
      toast({
        title: translateUI("Actualización disponible"),
        description: translateUI("Hay una nueva versión de Data Pro. Tocá Actualizar para aplicar los cambios."),
        duration: Infinity,
      })
    }
  }, [updateAvailable, toast, translateUI])

  if (!updateAvailable) return null

  return (
    <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2">
      <div className="flex items-center gap-3 rounded-lg border bg-white px-4 py-3 shadow-lg">
        <RefreshCw className="h-4 w-4 animate-spin text-blue-600" />
        <p className="text-sm"><LocalizedText text={"Nueva versión disponible"} /></p>
        <Button size="sm" onClick={applyUpdate}>
          <LocalizedText text={"Actualizar"} /></Button>
      </div>
    </div>
  )
}
