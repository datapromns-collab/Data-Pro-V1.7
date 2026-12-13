import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import type {
  ProductionProjectionReportInput,
  ProductionProjectionReportOutput,
  ProductionProjectionReportPeriodType,
} from '@/lib/production-projection-report-schema';

type ProductionProjectionReportDocxInput = {
  periodLabel: string;
  periodType?: ProductionProjectionReportPeriodType;
  line: ProductionProjectionReportInput['line'];
  report: ProductionProjectionReportOutput;
};

type DailyValue = ProductionProjectionReportInput['line']['dailyValues'][number];

const colors = {
  navy: '1E3A5F',
  blue: '3B82F6',
  green: '10B981',
  paleBlue: 'EFF6FF',
  border: 'CBD5E1',
  text: '1F2937',
  muted: '64748B',
  white: 'FFFFFF',
};

const tableBorder = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: colors.border,
};

const numberFormat = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });

function reportCell(
  text: string,
  options: {
    fill?: string;
    color?: string;
    bold?: boolean;
    size?: number;
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
  } = {},
) {
  return new TableCell({
    children: [
      new Paragraph({
        alignment: options.alignment ?? AlignmentType.LEFT,
        children: [
          new TextRun({
            text,
            bold: options.bold,
            color: options.color ?? colors.text,
            font: 'Arial',
            size: options.size ?? 20,
          }),
        ],
      }),
    ],
    margins: { top: 100, bottom: 100, left: 80, right: 80 },
    shading: options.fill
      ? { fill: options.fill, color: 'auto', type: ShadingType.CLEAR }
      : undefined,
    verticalAlign: VerticalAlign.CENTER,
  });
}

function reportTable(rows: TableRow[], columnWidths: number[]) {
  return new Table({
    rows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    columnWidths,
    borders: {
      top: tableBorder,
      bottom: tableBorder,
      left: tableBorder,
      right: tableBorder,
      insideHorizontal: tableBorder,
      insideVertical: tableBorder,
    },
  });
}

function sectionHeading(text: string) {
  return new Paragraph({
    heading: 'Heading2',
    keepNext: true,
    spacing: { before: 280, after: 120 },
    children: [
      new TextRun({ text, bold: true, color: colors.navy, font: 'Arial', size: 26 }),
    ],
  });
}

function formattedPercent(value: number, target: number) {
  return target > 0
    ? `${((value / target) * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })}%`
    : '—';
}

function formattedGap(value: number, target: number) {
  const gap = value - target;
  return `${gap > 0 ? '+' : ''}${numberFormat.format(gap)}`;
}

function chartImage(
  line: string,
  dailyValues: DailyValue[],
  totals: { planned: number; projection: number; produced: number },
  periodLabel: string,
  periodType: ProductionProjectionReportPeriodType,
) {
  const canvas = document.createElement('canvas');
  canvas.width = 2760;
  canvas.height = 2640;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No se pudo crear la gráfica del informe.');

  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const chartColors = {
    planned: '#1E3A5F',
    projection: '#3B82F6',
    produced: '#10B981',
    deficit: '#FDEBEB',
    grid: '#CCCCCC',
    text: '#262626',
    title: '#1E293B',
  };
  const metrics = [
    { key: 'plannedBoxes', label: 'Planificado', color: chartColors.planned },
    { key: 'projectionBoxes', label: 'Proyección', color: chartColors.projection },
    { key: 'producedBoxes', label: 'Producción real', color: chartColors.produced },
  ] as const;
  const capitalize = (value: string) => `${value[0].toLocaleUpperCase('es-ES')}${value.slice(1)}`;
  const dateShort = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}`;
  const dayLabels = dailyValues.map(({ dayLabel, date }) => ({
    day: capitalize(dayLabel),
    date: dateShort(date),
  }));
  const projectionValues = dailyValues.map(({ projectionBoxes }) => Math.round(projectionBoxes));
  const hasConstantProjection = projectionValues.every((value) => value === projectionValues[0]);
  const projectionLegend = hasConstantProjection
    ? `Proyección ${numberFormat.format(projectionValues[0])} cjs/${periodType === 'day' ? 'día' : 'semana'} (${numberFormat.format(totals.projection)} cjs)`
    : `Proyección manual por ${periodType === 'day' ? 'día' : 'semana'} (${numberFormat.format(totals.projection)} cjs)`;
  const projectionTitle = hasConstantProjection
    ? `Proyección ${numberFormat.format(projectionValues[0])} cjs/${periodType === 'day' ? 'día' : 'semana'}`
    : `Proyección Manual ${periodType === 'day' ? 'Diaria' : 'Semanal'}`;
  const cumulativeProjectionLabel = hasConstantProjection
    ? `Proyección ${numberFormat.format(projectionValues[0])} cjs/${periodType === 'day' ? 'día' : 'semana'} Acumulada (${numberFormat.format(totals.projection)} cjs)`
    : `Proyección Manual Acumulada (${numberFormat.format(totals.projection)} cjs)`;
  const weeklyGap = totals.produced - totals.projection;
  const gapReference = hasConstantProjection
    ? `${numberFormat.format(projectionValues[0])} cjs/${periodType === 'day' ? 'día' : 'semana'}`
    : 'Proyección Manual';
  const gapLabel = weeklyGap < 0
    ? `Déficit Acumulado vs. ${gapReference} (${numberFormat.format(weeklyGap)} cjs)`
    : `Brecha Acumulada vs. ${gapReference} (${weeklyGap > 0 ? '+' : ''}${numberFormat.format(weeklyGap)} cjs)`;

  const drawLegend = (
    x: number,
    y: number,
    width: number,
    items: { label: string; color: string; marker?: 'circle' | 'square' | 'diamond' | 'fill' }[],
  ) => {
    const rowHeight = 48;
    const height = items.length * rowHeight + 20;
    context.fillStyle = 'rgba(255, 255, 255, 0.9)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = '#D6D6D6';
    context.lineWidth = 4;
    context.strokeRect(x, y, width, height);
    context.font = '27px Arial';
    context.textAlign = 'left';
    items.forEach((item, index) => {
      const centerY = y + 34 + index * rowHeight;
      context.strokeStyle = item.color;
      context.fillStyle = item.color;
      if (item.marker === 'circle' || item.marker === 'square' || item.marker === 'diamond') {
        context.lineWidth = 8;
        context.beginPath();
        context.moveTo(x + 24, centerY);
        context.lineTo(x + 92, centerY);
        context.stroke();
        if (item.marker === 'circle') {
          context.beginPath();
          context.arc(x + 58, centerY, 12, 0, Math.PI * 2);
          context.fill();
        } else if (item.marker === 'square') {
          context.fillRect(x + 46, centerY - 12, 24, 24);
        } else {
          context.beginPath();
          context.moveTo(x + 58, centerY - 15);
          context.lineTo(x + 73, centerY);
          context.lineTo(x + 58, centerY + 15);
          context.lineTo(x + 43, centerY);
          context.closePath();
          context.fill();
        }
      } else {
        context.fillRect(x + 24, centerY - 13, 64, 26);
      }
      context.fillStyle = chartColors.text;
      context.fillText(item.label, x + 112, centerY + 9);
    });
  };

  const niceScale = (value: number, targetTickCount: number) => {
    const scaledValue = Math.max(value, 1);
    const rawStep = scaledValue / targetTickCount;
    const magnitude = 10 ** Math.floor(Math.log10(rawStep));
    const normalized = rawStep / magnitude;
    const stepFactor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
    const step = stepFactor * magnitude;
    return { max: Math.ceil(scaledValue / step) * step, step };
  };

  const drawGrid = (
    left: number,
    right: number,
    top: number,
    bottom: number,
    scale: { max: number; step: number },
    axisTitle: string,
  ) => {
    context.font = '30px Arial';
    context.textAlign = 'right';
    context.fillStyle = chartColors.text;
    for (let value = 0; value <= scale.max; value += scale.step) {
      const y = bottom - ((bottom - top) * value) / scale.max;
      context.strokeStyle = chartColors.grid;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(left, y);
      context.lineTo(right, y);
      context.stroke();
      context.fillText(numberFormat.format(value), left - 18, y + 10);
    }
    context.save();
    context.translate(70, (top + bottom) / 2);
    context.rotate(-Math.PI / 2);
    context.textAlign = 'center';
    context.font = 'bold 34px Arial';
    context.fillText(axisTitle, 0, 0);
    context.restore();
  };

  const dailyLeft = 330;
  const dailyRight = 2690;
  const dailyTop = 190;
  const dailyBottom = 1160;
  const maxDailyValue = Math.max(1, ...dailyValues.flatMap((day) => [
    day.plannedBoxes,
    day.projectionBoxes,
    day.producedBoxes,
  ]));
  const dailyScale = niceScale(maxDailyValue, 7);

  context.fillStyle = chartColors.title;
  context.font = 'bold 48px Arial';
  context.textAlign = 'center';
  context.fillText(
    `Comparación ${periodType === 'day' ? 'Diaria' : 'Semanal'} ${line} — ${periodLabel}: Plan vs. ${projectionTitle} vs. Real`,
    canvas.width / 2,
    78,
  );
  drawGrid(dailyLeft, dailyRight, dailyTop, dailyBottom, dailyScale, 'Cajas (cjs)');
  drawLegend(1660, 145, 1010, [
    { label: `Planificado ${line} (${numberFormat.format(totals.planned)} cjs)`, color: chartColors.planned },
    { label: projectionLegend, color: chartColors.projection },
    { label: `Producción Real Ejecutada (${numberFormat.format(totals.produced)} cjs)`, color: chartColors.produced },
  ]);

  const groupWidth = (dailyRight - dailyLeft) / dailyValues.length;
  const barWidth = 86;
  const barGap = 20;
  dailyValues.forEach((day, index) => {
    const center = dailyLeft + groupWidth * (index + 0.5);
    const firstX = center - (barWidth * 3 + barGap * 2) / 2;
    metrics.forEach(({ key, color }, metricIndex) => {
      const value = day[key];
      const height = ((dailyBottom - dailyTop) * value) / dailyScale.max;
      const x = firstX + metricIndex * (barWidth + barGap);
      const y = dailyBottom - height;
      context.fillStyle = color;
      context.fillRect(x, y, barWidth, height);
      context.fillStyle = color;
      context.font = 'bold 28px Arial';
      context.textAlign = 'center';
      context.fillText(numberFormat.format(value), x + barWidth / 2, Math.max(dailyTop - 10, y - 14));
    });
    context.fillStyle = chartColors.text;
    context.font = 'bold 31px Arial';
    context.textAlign = 'center';
    context.fillText(dayLabels[index].day, center, dailyBottom + 48);
    context.fillText(`(${dayLabels[index].date})`, center, dailyBottom + 88);
  });

  const cumulative = dailyValues.reduce<{ planned: number[]; projection: number[]; produced: number[] }>((totals, day) => {
    totals.planned.push((totals.planned.at(-1) ?? 0) + day.plannedBoxes);
    totals.projection.push((totals.projection.at(-1) ?? 0) + day.projectionBoxes);
    totals.produced.push((totals.produced.at(-1) ?? 0) + day.producedBoxes);
    return totals;
  }, { planned: [], projection: [], produced: [] });
  const cumulativeLeft = 330;
  const cumulativeRight = 2690;
  const cumulativeTop = 1530;
  const cumulativeBottom = 2500;
  const cumulativeScale = niceScale(Math.max(
    cumulative.planned.at(-1) ?? 0,
    cumulative.projection.at(-1) ?? 0,
    cumulative.produced.at(-1) ?? 0,
  ), 8);

  context.fillStyle = chartColors.title;
  context.font = 'bold 48px Arial';
  context.textAlign = 'center';
  context.fillText(
    `Curva Acumulada de Producción ${periodType === 'day' ? 'Semanal' : 'Mensual'} — ${line} (${periodLabel})`,
    canvas.width / 2,
    1390,
  );
  drawGrid(cumulativeLeft, cumulativeRight, cumulativeTop, cumulativeBottom, cumulativeScale, 'Cajas Acumuladas (cjs)');
  drawLegend(350, 1470, 1120, [
    { label: `Planificado Acumulado (${numberFormat.format(totals.planned)} cjs)`, color: chartColors.planned, marker: 'circle' },
    { label: cumulativeProjectionLabel, color: chartColors.projection, marker: 'square' },
    { label: `Producción Real Acumulada (${numberFormat.format(totals.produced)} cjs)`, color: chartColors.produced, marker: 'diamond' },
    { label: gapLabel, color: chartColors.deficit, marker: 'fill' },
  ]);

  const pointX = dailyValues.map((_, index) => dailyLeft + groupWidth * (index + 0.5));
  const valueY = (value: number) => cumulativeBottom - ((cumulativeBottom - cumulativeTop) * value) / cumulativeScale.max;
  const projectionPoints = cumulative.projection.map((value, index) => ({ x: pointX[index], y: valueY(value) }));
  const producedPoints = cumulative.produced.map((value, index) => ({ x: pointX[index], y: valueY(value) }));

  context.beginPath();
  projectionPoints.forEach((point, index) => {
    if (index === 0) context.moveTo(point.x, point.y);
    else context.lineTo(point.x, point.y);
  });
  producedPoints.slice().reverse().forEach((point) => context.lineTo(point.x, point.y));
  context.closePath();
  context.fillStyle = chartColors.deficit;
  context.fill();

  const series = [
    { values: cumulative.planned, color: chartColors.planned, marker: 'circle', offset: -28 },
    { values: cumulative.projection, color: chartColors.projection, marker: 'square', offset: -34 },
    { values: cumulative.produced, color: chartColors.produced, marker: 'diamond', offset: 42 },
  ] as const;
  series.forEach(({ values, color, marker, offset }) => {
    context.beginPath();
    values.forEach((value, index) => {
      const x = pointX[index];
      const y = valueY(value);
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.strokeStyle = color;
    context.lineWidth = 10;
    context.stroke();

    values.forEach((value, index) => {
      const x = pointX[index];
      const y = valueY(value);
      context.fillStyle = color;
      if (marker === 'circle') {
        context.beginPath();
        context.arc(x, y, 15, 0, Math.PI * 2);
        context.fill();
      } else if (marker === 'square') {
        context.fillRect(x - 15, y - 15, 30, 30);
      } else {
        context.beginPath();
        context.moveTo(x, y - 18);
        context.lineTo(x + 18, y);
        context.lineTo(x, y + 18);
        context.lineTo(x - 18, y);
        context.closePath();
        context.fill();
      }
      context.fillStyle = color;
      context.font = 'bold 27px Arial';
      context.textAlign = 'center';
      context.fillText(numberFormat.format(value), x, y + offset);
    });
  });

  pointX.forEach((x, index) => {
    context.fillStyle = chartColors.text;
    context.font = 'bold 31px Arial';
    context.textAlign = 'center';
    context.fillText(dayLabels[index].day, x, cumulativeBottom + 48);
    context.fillText(`(${dayLabels[index].date})`, x, cumulativeBottom + 88);
  });

  const dataUrl = canvas.toDataURL('image/png');
  const binary = window.atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function reportFileName(line: string, periodLabel: string) {
  const normalize = (value: string) => value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `Proyeccion_y_Comparacion_Produccion_${normalize(line)}_${normalize(periodLabel)}.docx`;
}

function dailyReportRow(day: DailyValue) {
  const dateLabel = `${day.date.slice(8, 10)}/${day.date.slice(5, 7)}/${day.date.slice(0, 4)}`;
  return new TableRow({
    children: [
      reportCell(dateLabel, { size: 16 }),
      reportCell(day.dayLabel.toLocaleUpperCase('es-ES'), { size: 15 }),
      reportCell(numberFormat.format(day.plannedBoxes), { size: 16, alignment: AlignmentType.RIGHT }),
      reportCell(numberFormat.format(day.projectionBoxes), { size: 16, alignment: AlignmentType.RIGHT }),
      reportCell(numberFormat.format(day.producedBoxes), { size: 16, alignment: AlignmentType.RIGHT }),
      reportCell(formattedGap(day.producedBoxes, day.projectionBoxes), { size: 16, alignment: AlignmentType.RIGHT }),
      reportCell(formattedPercent(day.producedBoxes, day.projectionBoxes), { size: 16, alignment: AlignmentType.RIGHT }),
      reportCell(formattedGap(day.producedBoxes, day.plannedBoxes), { size: 16, alignment: AlignmentType.RIGHT }),
      reportCell(formattedPercent(day.producedBoxes, day.plannedBoxes), { size: 16, alignment: AlignmentType.RIGHT }),
    ],
  });
}

export async function downloadProductionProjectionReportDocx({
  periodLabel,
  periodType = 'day',
  line,
  report,
}: ProductionProjectionReportDocxInput) {
  if (report.line !== line.line) {
    throw new Error('La línea del informe no coincide con los datos seleccionados.');
  }

  const planned = line.plannedBoxes;
  const produced = line.producedBoxes;
  const projection = line.projectionBoxes;
  const achievement = formattedPercent(produced, projection);
  const totalPeriods = line.dailyValues.length;
  const periodUnit = periodType === 'day' ? 'día' : 'semana';
  const periodUnitPlural = periodType === 'day' ? 'días' : 'semanas';
  const periodNoun = periodType === 'day' ? 'semanal' : 'mensual';
  const chart = chartImage(line.line, line.dailyValues, { planned, projection, produced }, periodLabel, periodType);
  const contentWidth = 10080;
  const headerFill = colors.navy;
  const dailyColumns = [1000, 1000, 1200, 1200, 1200, 1200, 1050, 1200, 1030];

  const documentFile = new Document({
    creator: 'Data Pro',
    title: `Informe de proyección — ${line.line}`,
    subject: periodLabel,
    sections: [{
      properties: {
        page: {
          margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 },
        },
      },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 100 },
          children: [
            new TextRun({
              text: `INFORME DE PROYECCIÓN Y CUMPLIMIENTO ${periodNoun.toUpperCase()} — ${line.line.toUpperCase()}`,
              bold: true,
              color: colors.navy,
              font: 'Arial',
              size: 30,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 260 },
          children: [
            new TextRun({
              text: `${periodLabel} — Planificado vs. proyección vs. real`,
              color: colors.muted,
              font: 'Arial',
              size: 22,
            }),
          ],
        }),
        reportTable([
          new TableRow({
            children: [
              reportCell(`RESUMEN EJECUTIVO DE CIERRE ${periodNoun.toUpperCase()} (${line.line.toUpperCase()})`, {
                fill: headerFill,
                color: colors.white,
                bold: true,
              }),
            ],
          }),
          new TableRow({
            children: [
              reportCell(report.summary, { fill: colors.paleBlue }),
            ],
          }),
        ], [contentWidth]),
        sectionHeading(`1. Indicadores clave de desempeño (${periodLabel})`),
        reportTable([
          new TableRow({
            children: [
              reportCell(`Planificado ${periodNoun}`, { fill: colors.navy, color: colors.white, bold: true, alignment: AlignmentType.CENTER }),
              reportCell(`Proyección ${periodNoun}`, { fill: colors.blue, color: colors.white, bold: true, alignment: AlignmentType.CENTER }),
              reportCell('Producción real total', { fill: colors.green, color: colors.white, bold: true, alignment: AlignmentType.CENTER }),
              reportCell('Cumplimiento vs. proyección', { fill: colors.navy, color: colors.white, bold: true, alignment: AlignmentType.CENTER }),
            ],
          }),
          new TableRow({
            children: [
              reportCell(`${numberFormat.format(planned)} cjs`, { bold: true, alignment: AlignmentType.CENTER }),
              reportCell(`${numberFormat.format(projection)} cjs`, { bold: true, alignment: AlignmentType.CENTER }),
              reportCell(`${numberFormat.format(produced)} cjs`, { bold: true, alignment: AlignmentType.CENTER }),
              reportCell(`${achievement} (${formattedGap(produced, projection)} cjs)`, { bold: true, alignment: AlignmentType.CENTER }),
            ],
          }),
        ], [2520, 2520, 2520, 2520]),
        sectionHeading(`2. Cuadro comparativo por ${periodUnit} y cierre ${periodNoun} — ${line.line} (cajas)`),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({
              text: periodType === 'day'
                ? `La tabla consolida los valores de planificación, proyección ajustada a las horas planificadas (24 horas equivalen a un día completo) y producción real por ${periodUnit}.`
                : `La tabla consolida los valores de planificación, proyección manual y producción real por ${periodUnit}.`,
              color: colors.muted,
              font: 'Arial',
              size: 18,
            }),
          ],
        }),
        reportTable([
          new TableRow({
            tableHeader: true,
            children: [
              reportCell('Fecha', { fill: headerFill, color: colors.white, bold: true, size: 15 }),
              reportCell(periodType === 'day' ? 'Día' : 'Semana', { fill: headerFill, color: colors.white, bold: true, size: 15 }),
              reportCell('Planificado', { fill: headerFill, color: colors.white, bold: true, size: 15 }),
              reportCell('Proyección', { fill: headerFill, color: colors.white, bold: true, size: 15 }),
              reportCell('Producción real', { fill: headerFill, color: colors.white, bold: true, size: 15 }),
              reportCell('Brecha vs. proy.', { fill: headerFill, color: colors.white, bold: true, size: 15 }),
              reportCell('Cumpl. proy.', { fill: headerFill, color: colors.white, bold: true, size: 15 }),
              reportCell('Brecha vs. plan', { fill: headerFill, color: colors.white, bold: true, size: 15 }),
              reportCell('Cumpl. plan', { fill: headerFill, color: colors.white, bold: true, size: 15 }),
            ],
          }),
          ...line.dailyValues.map(dailyReportRow),
          new TableRow({
            children: [
              reportCell(`TOTAL ${periodLabel.toLocaleUpperCase('es-ES')}`, { fill: 'B8CCE4', bold: true, size: 15 }),
              reportCell(`${totalPeriods} ${periodUnitPlural}`, { fill: 'B8CCE4', bold: true, size: 15 }),
              reportCell(numberFormat.format(planned), { fill: 'B8CCE4', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
              reportCell(numberFormat.format(projection), { fill: 'B8CCE4', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
              reportCell(numberFormat.format(produced), { fill: 'B8CCE4', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
              reportCell(formattedGap(produced, projection), { fill: 'B8CCE4', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
              reportCell(achievement, { fill: 'B8CCE4', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
              reportCell(formattedGap(produced, planned), { fill: 'B8CCE4', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
              reportCell(formattedPercent(produced, planned), { fill: 'B8CCE4', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
            ],
          }),
          new TableRow({
            children: [
              reportCell(`PROMEDIO ${periodUnit.toLocaleUpperCase('es-ES')}`, { fill: 'E2E8F0', bold: true, size: 15 }),
              reportCell(`${totalPeriods} ${periodUnitPlural}`, { fill: 'E2E8F0', bold: true, size: 15 }),
              reportCell(numberFormat.format(planned / totalPeriods), { fill: 'E2E8F0', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
              reportCell(numberFormat.format(projection / totalPeriods), { fill: 'E2E8F0', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
              reportCell(numberFormat.format(produced / totalPeriods), { fill: 'E2E8F0', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
              reportCell(numberFormat.format((produced - projection) / totalPeriods), { fill: 'E2E8F0', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
              reportCell(achievement, { fill: 'E2E8F0', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
              reportCell(numberFormat.format((produced - planned) / totalPeriods), { fill: 'E2E8F0', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
              reportCell(formattedPercent(produced, planned), { fill: 'E2E8F0', bold: true, size: 15, alignment: AlignmentType.RIGHT }),
            ],
          }),
        ], dailyColumns),
        sectionHeading(`3. Gráficas comparativas y curva acumulada ${periodNoun} — ${line.line}`),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 120 },
          children: [
            new ImageRun({
              data: chart,
              transformation: { width: 650, height: 600 },
              type: 'png',
              altText: {
                title: `Comparación por ${periodUnit} y curva acumulada ${periodNoun}`,
                description: `Planificado, proyección manual y producción real por ${periodUnit}`,
              },
            }),
          ],
        }),
        sectionHeading(`4. Hallazgos clave del cierre ${periodNoun} (${line.line})`),
        ...report.observations.map((observation) => new Paragraph({
          bullet: { level: 0 },
          indent: { left: 360 },
          spacing: { after: 100 },
          children: [
            new TextRun({ text: observation, color: colors.text, font: 'Arial', size: 21 }),
          ],
        })),
        new Paragraph({
          spacing: { before: 240 },
          children: [
            new TextRun({
              text: `Este informe utiliza únicamente cajas planificadas, proyección manual y producción real por ${periodUnit}. No incluye productos, paradas ni causas operativas.`,
              italics: true,
              color: colors.muted,
              font: 'Arial',
              size: 18,
            }),
          ],
        }),
      ],
    }],
  });

  const blob = await Packer.toBlob(documentFile);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = reportFileName(line.line, periodLabel);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
