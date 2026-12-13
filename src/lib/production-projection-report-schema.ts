import { z } from 'genkit';

export const PRODUCTION_PROJECTION_REPORT_LINE_LABELS = [
  'Línea 1',
  'Línea 2',
  'Línea 3',
  'Línea 4',
  'Línea 5',
  'Línea 6',
  'Línea 7',
] as const;

export const PRODUCTION_PROJECTION_REPORT_PERIOD_TYPES = ['day', 'week'] as const;

const ProductionProjectionReportLineSchema = z.object({
  line: z.string().trim().min(1).max(80),
  plannedBoxes: z.number().finite().nonnegative(),
  producedBoxes: z.number().finite().nonnegative(),
  projectionBoxes: z.number().finite().nonnegative(),
  dailyValues: z.array(z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    dayLabel: z.string().trim().min(1).max(80),
    plannedBoxes: z.number().finite().nonnegative(),
    producedBoxes: z.number().finite().nonnegative(),
    projectionBoxes: z.number().finite().nonnegative(),
  }).strict()).min(1).max(7),
}).strict();

export const ProductionProjectionReportInputSchema = z.object({
  periodLabel: z.string().trim().min(1).max(100),
  periodType: z.enum(PRODUCTION_PROJECTION_REPORT_PERIOD_TYPES).default('day'),
  line: ProductionProjectionReportLineSchema,
}).strict();

export const ProductionProjectionReportOutputSchema = z.object({
  line: z.string().trim().min(1).max(80),
  summary: z.string().trim().min(1).max(2000),
  observations: z.array(z.string().trim().min(1).max(500)).max(4),
}).strict();

export type ProductionProjectionReportInput = z.infer<typeof ProductionProjectionReportInputSchema>;
export type ProductionProjectionReportOutput = z.infer<typeof ProductionProjectionReportOutputSchema>;
export type ProductionProjectionReportPeriodType = (typeof PRODUCTION_PROJECTION_REPORT_PERIOD_TYPES)[number];
