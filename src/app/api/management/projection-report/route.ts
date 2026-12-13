import { generateProductionProjectionReport } from '@/ai/flows/generate-production-projection-report';
import { authorizeModuleRead } from '@/lib/server-auth';
import { ProductionProjectionReportInputSchema } from '@/lib/production-projection-report-schema';

export async function POST(request: Request) {
  const moduleDenied = await authorizeModuleRead(request, 'management');
  if (moduleDenied) return moduleDenied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'La solicitud del informe no contiene JSON válido.' }, { status: 400 });
  }

  const parsed = ProductionProjectionReportInputSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'Los datos del informe deben incluir una línea y sus cantidades válidas.' }, { status: 400 });
  }

  const section = parsed.data.line.line === 'Global de Planta'
    ? `projection-report.global-planta.${parsed.data.periodType === 'day' ? 'semanal' : 'mensual'}`
    : parsed.data.periodType === 'day'
      ? 'projection-report.informe-proyeccion'
      : 'projection-report.mensual';
  const denied = await authorizeModuleRead(request, 'management', section);
  if (denied) return denied;

  try {
    const report = await generateProductionProjectionReport(parsed.data);
    return Response.json(report);
  } catch (error) {
    console.error('[MANAGEMENT_PROJECTION_REPORT] Failed to generate report', error);
    return Response.json({ error: 'No se pudo generar el informe con Gemini. Intenta nuevamente.' }, { status: 502 });
  }
}
