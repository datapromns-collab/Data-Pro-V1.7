'use server';

import { z } from 'genkit';
import { ai } from '@/ai/genkit';
import {
  ProductionProjectionReportInputSchema,
  ProductionProjectionReportOutputSchema,
  type ProductionProjectionReportInput,
  type ProductionProjectionReportOutput,
  type ProductionProjectionReportPeriodType,
} from '@/lib/production-projection-report-schema';

export async function generateProductionProjectionReport(
  input: ProductionProjectionReportInput,
): Promise<ProductionProjectionReportOutput> {
  return generateProductionProjectionReportFlow(input);
}

const boxFormat = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const percentFormat = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

const formatSignedBoxes = (value: number) =>
  `${value > 0 ? '+' : ''}${boxFormat.format(value)}`;

const formatSignedPercent = (value: number) =>
  `${value > 0 ? '+' : ''}${percentFormat.format(value)}%`;

function buildAnalysisContext(
  line: ProductionProjectionReportInput['line'],
  periodType: ProductionProjectionReportPeriodType,
) {
  const compareWeeklyTotal = (targetName: string, target: number) => {
    const gap = line.producedBoxes - target;
    const achievement = target > 0
      ? `${percentFormat.format((line.producedBoxes / target) * 100)}%`
      : 'no calculable porque el objetivo es 0';
    const relativeGap = target > 0
      ? ` (${formatSignedPercent((gap / target) * 100)})`
      : '';

    return `Producción frente a ${targetName}: ${boxFormat.format(line.producedBoxes)} cjs producidas vs. ${boxFormat.format(target)} cjs; brecha ${formatSignedBoxes(gap)} cjs${relativeGap}; cumplimiento ${achievement}.`;
  };

  const comparePeriodValues = (
    targetName: string,
    targetKey: 'plannedBoxes' | 'projectionBoxes',
  ) => {
    const differences = line.dailyValues.map((day) => ({
      label: `${day.dayLabel} (${day.date})`,
      gap: day.producedBoxes - day[targetKey],
    }));
    const best = differences.reduce((current, day) => (day.gap > current.gap ? day : current));
    const worst = differences.reduce((current, day) => (day.gap < current.gap ? day : current));
    const above = differences.filter(({ gap }) => gap > 0).length;
    const below = differences.filter(({ gap }) => gap < 0).length;
    const onTarget = differences.length - above - below;
    const periodUnit = periodType === 'day' ? 'días' : 'semanas';
    const bestGap = above > 0
      ? `mayor brecha favorable ${best.label} (${formatSignedBoxes(best.gap)} cjs)`
      : `ningún ${periodType === 'day' ? 'día' : 'período'} superó el objetivo`;
    const worstGap = below > 0
      ? `mayor brecha desfavorable ${worst.label} (${formatSignedBoxes(worst.gap)} cjs)`
      : `ningún ${periodType === 'day' ? 'día' : 'período'} quedó bajo el objetivo`;

    return `${periodUnit} frente a ${targetName}: ${above} sobre el objetivo, ${below} bajo y ${onTarget} en el objetivo; ${bestGap}; ${worstGap}.`;
  };

  const summarizeHalf = (periods: typeof line.dailyValues) => {
    const produced = periods.reduce((total, period) => total + period.producedBoxes, 0);
    const projection = periods.reduce((total, period) => total + period.projectionBoxes, 0);
    return {
      produced,
      projection,
      gap: produced - projection,
    };
  };

  const midpoint = Math.ceil(line.dailyValues.length / 2);
  const firstHalf = summarizeHalf(line.dailyValues.slice(0, midpoint));
  const secondHalf = summarizeHalf(line.dailyValues.slice(midpoint));
  const unit = periodType === 'day' ? 'días' : 'semanas';

  return [
    compareWeeklyTotal('la proyección', line.projectionBoxes),
    compareWeeklyTotal('lo planificado', line.plannedBoxes),
    comparePeriodValues(`la proyección por ${unit}`, 'projectionBoxes'),
    comparePeriodValues(`el plan por ${unit}`, 'plannedBoxes'),
    ...(secondHalf.produced || secondHalf.projection
      ? [`Evolución de la brecha vs. proyección: primera parte ${boxFormat.format(firstHalf.produced)} cjs producidas vs. ${boxFormat.format(firstHalf.projection)} cjs proyectadas (brecha ${formatSignedBoxes(firstHalf.gap)} cjs); segunda parte ${boxFormat.format(secondHalf.produced)} cjs vs. ${boxFormat.format(secondHalf.projection)} cjs (brecha ${formatSignedBoxes(secondHalf.gap)} cjs).`]
      : []),
  ].join('\n');
}

const productionProjectionReportPrompt = ai.definePrompt({
  name: 'productionProjectionReportPrompt',
  input: {
    schema: ProductionProjectionReportInputSchema.extend({
      dailyValuesText: z.string(),
      analysisContextText: z.string().describe('Comparaciones y brechas calculadas exactamente desde los datos de entrada.'),
    }),
  },
  output: { schema: ProductionProjectionReportOutputSchema },
  prompt: `Eres un analista de producción. Redacta en español un informe breve y objetivo para {{{line.line}}}, correspondiente al período {{{periodLabel}}}.

Usa únicamente estos totales del período seleccionado para {{{line.line}}}:
- Cajas planificadas: {{{line.plannedBoxes}}}
- Cajas producidas: {{{line.producedBoxes}}}
- Cajas de proyección: {{{line.projectionBoxes}}}

Valores por período:
{{dailyValuesText}}

Comparaciones calculadas para apoyar el análisis:
{{analysisContextText}}

Entrega un resumen de 2 a 4 frases y de 3 a 4 hallazgos clave cuando los datos lo permitan, todos exclusivamente sobre {{{line.line}}}. Analiza el período {{{periodLabel}}} y el nivel temporal indicado en los valores suministrados. Ordena los hallazgos por relevancia. Cada hallazgo debe presentar una conclusión analítica respaldada por cifras: contrasta producción real con proyección y planificación, cuantifica brechas y porcentajes de cumplimiento, e identifica los períodos con mejor y peor resultado. Considera el cambio entre la primera y segunda parte de la serie solo si revela una tendencia clara. No te limites a enumerar cantidades ni repitas la misma conclusión con otras palabras.
Usa exclusivamente estas tres series de datos. No inventes productos, paradas, causas, personal, insumos, capacidad ni recomendaciones. No atribuyas resultados a motivos que no aparecen en los datos y no compares ni menciones otras líneas.
Usa las comparaciones calculadas como referencia exacta; no recalcules ni cambies sus valores. Solo expresa porcentajes cuando el objetivo sea mayor que cero. Si el objetivo es cero, informa la brecha absoluta y aclara que el porcentaje no es calculable.
Las comparaciones y porcentajes deben derivarse directamente de cajas planificadas, producidas o de proyección. No agregues métricas basadas en otros datos.
En la respuesta, el campo line debe ser exactamente {{{line.line}}}.`,
});

const generateProductionProjectionReportFlow = ai.defineFlow(
  {
    name: 'generateProductionProjectionReportFlow',
    inputSchema: ProductionProjectionReportInputSchema,
    outputSchema: ProductionProjectionReportOutputSchema,
  },
  async (input) => {
    const dailyValuesText = input.line.dailyValues
      .map(({ dayLabel, date, plannedBoxes, projectionBoxes, producedBoxes }) =>
        `- ${dayLabel} (${date}): planificado ${plannedBoxes}, proyección ${projectionBoxes}, producido ${producedBoxes}`,
      )
      .join('\n');
    const analysisContextText = buildAnalysisContext(input.line, input.periodType);
    const { output } = await productionProjectionReportPrompt({
      ...input,
      dailyValuesText,
      analysisContextText,
    });
    if (!output) {
      throw new Error('Gemini no devolvió un informe de proyección.');
    }
    if (output.line !== input.line.line) {
      throw new Error('Gemini devolvió un informe para una línea diferente.');
    }
    return output;
  },
);
