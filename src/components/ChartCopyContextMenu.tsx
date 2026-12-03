"use client";

import { LocalizedText } from "@/components/LanguageProvider";
import { useEffect, useState } from "react";

type ChartTarget = SVGSVGElement | HTMLCanvasElement;
type MenuState = { x: number; y: number; target: ChartTarget };
type LegendEntry = { label: string; color: string; textColor: string; shape: "circle" | "line" | "square"; fontSize: number; fontFamily: string };
type ChartMetadata = {
  title: { text: string; color: string; fontSize: number; fontFamily: string; fontWeight: string } | null;
  legend: LegendEntry[];
  background: string;
};

const SVG_STYLE_PROPERTIES = [
  "color",
  "display",
  "dominant-baseline",
  "fill",
  "fill-opacity",
  "font-family",
  "font-size",
  "font-style",
  "font-weight",
  "opacity",
  "shape-rendering",
  "stroke",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-opacity",
  "stroke-width",
  "text-anchor",
  "visibility",
] as const;

function findChartTarget(target: EventTarget | null): ChartTarget | null {
  if (!(target instanceof Element)) return null;

  const chartContainer = target.closest<HTMLElement>(".recharts-wrapper, [data-chart]");
  const svg = target.closest<SVGSVGElement>("svg.recharts-surface") ??
    chartContainer?.querySelector<SVGSVGElement>("svg.recharts-surface, svg");
  if (svg) return svg;

  const canvas = target.closest<HTMLCanvasElement>("canvas");
  if (!canvas) return null;
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width < 140 || bounds.height < 100) return null;
  return canvas;
}

function getChartBackground(target: ChartTarget) {
  for (let element = target.parentElement; element && element !== document.body; element = element.parentElement) {
    const color = window.getComputedStyle(element).backgroundColor;
    if (color && color !== "transparent" && !color.endsWith(", 0)")) return color;
  }
  return "#ffffff";
}

function getChartMetadata(target: ChartTarget): ChartMetadata {
  let titleElement: HTMLElement | null = null;
  for (let ancestor = target.parentElement, depth = 0; ancestor && ancestor !== document.body && depth < 10; ancestor = ancestor.parentElement, depth += 1) {
    const precedingTitles = Array.from(ancestor.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6, [data-chart-title], .chart-title, [class*='font-black'][class*='uppercase']"))
      .filter((element) => element.textContent?.trim() && (element.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
    if (precedingTitles.length > 0) {
      titleElement = precedingTitles[precedingTitles.length - 1];
      break;
    }
  }
  const titleStyle = titleElement ? window.getComputedStyle(titleElement) : null;
  const title = titleElement && titleStyle ? {
    text: titleElement.textContent?.trim() ?? "",
    color: titleStyle.color,
    fontSize: Number.parseFloat(titleStyle.fontSize) || 14,
    fontFamily: titleStyle.fontFamily,
    fontWeight: titleStyle.fontWeight,
  } : null;

  const legendRoot = target instanceof SVGSVGElement
    ? target.closest<HTMLElement>(".recharts-wrapper, [data-chart]")
    : target.parentElement;
  const legend = Array.from(legendRoot?.querySelectorAll<HTMLElement>(".recharts-legend-item") ?? [])
    .map((item) => {
      const labelElement = item.querySelector<HTMLElement>(".recharts-legend-item-text");
      const label = labelElement?.textContent?.trim() || item.textContent?.trim() || "";
      const style = window.getComputedStyle(labelElement ?? item);
      const symbol = item.querySelector<SVGElement>("svg path, svg line, svg circle, svg rect");
      const symbolStyle = symbol ? window.getComputedStyle(symbol) : null;
      const tag = symbol?.tagName.toLowerCase();
      const color = symbolStyle?.getPropertyValue("fill") && symbolStyle.getPropertyValue("fill") !== "none"
        ? symbolStyle.getPropertyValue("fill")
        : symbolStyle?.getPropertyValue("stroke") || style.color;
      return {
        label,
        color,
        textColor: style.color,
        shape: tag === "circle" ? "circle" as const : tag === "line" ? "line" as const : "square" as const,
        fontSize: Number.parseFloat(style.fontSize) || 12,
        fontFamily: style.fontFamily,
      };
    })
    .filter((item) => item.label);

  return { title, legend, background: getChartBackground(target) };
}

function createSvgSnapshot(
  source: ChartTarget,
  metadata: ChartMetadata,
  embeddedImage?: string,
) {
  const bounds = source.getBoundingClientRect();
  const width = Math.max(1, Math.round(bounds.width));
  const height = Math.max(1, Math.round(bounds.height));
  const titleHeight = metadata.title ? Math.max(34, metadata.title.fontSize * 2.2) : 0;
  const legendFontSize = metadata.legend.reduce((size, item) => Math.max(size, item.fontSize), 0);
  const legendLineHeight = legendFontSize ? legendFontSize * 1.8 + 4 : 0;
  const legendRows: LegendEntry[][] = [];
  let currentRow: LegendEntry[] = [];
  let currentRowWidth = 12;
  metadata.legend.forEach((item) => {
    const entryWidth = item.label.length * item.fontSize * 0.62 + 28;
    if (currentRow.length > 0 && currentRowWidth + entryWidth > width - 12) {
      legendRows.push(currentRow);
      currentRow = [];
      currentRowWidth = 12;
    }
    currentRow.push(item);
    currentRowWidth += entryWidth;
  });
  if (currentRow.length > 0) legendRows.push(currentRow);
  const legendHeight = legendRows.length > 0 ? legendRows.length * legendLineHeight + 8 : 0;
  const totalHeight = titleHeight + height + legendHeight;
  const root = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  root.setAttribute("width", String(width));
  root.setAttribute("height", String(totalHeight));
  root.setAttribute("viewBox", `0 0 ${width} ${totalHeight}`);
  const background = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  background.setAttribute("width", String(width));
  background.setAttribute("height", String(totalHeight));
  background.setAttribute("fill", metadata.background);
  root.appendChild(background);

  if (metadata.title) {
    const title = document.createElementNS("http://www.w3.org/2000/svg", "text");
    title.textContent = metadata.title.text;
    title.setAttribute("x", "12");
    title.setAttribute("y", String(Math.max(metadata.title.fontSize + 4, titleHeight * 0.7)));
    title.setAttribute("fill", metadata.title.color);
    title.setAttribute("font-size", String(metadata.title.fontSize));
    title.setAttribute("font-family", metadata.title.fontFamily);
    title.setAttribute("font-weight", metadata.title.fontWeight);
    root.appendChild(title);
  }

  if (source instanceof SVGSVGElement) {
    const clone = source.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    if (!clone.hasAttribute("viewBox")) clone.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const sourceNodes = [source, ...Array.from(source.querySelectorAll("*"))];
    const cloneNodes = [clone, ...Array.from(clone.querySelectorAll("*"))];
    sourceNodes.forEach((sourceNode, index) => {
      const cloneNode = cloneNodes[index];
      if (!(cloneNode instanceof SVGElement)) return;
      const computed = window.getComputedStyle(sourceNode);
      SVG_STYLE_PROPERTIES.forEach((property) => {
        const value = computed.getPropertyValue(property);
        if (value) cloneNode.style.setProperty(property, value);
      });
    });
    root.appendChild(clone).setAttribute("y", String(titleHeight));
  } else if (embeddedImage) {
    const image = document.createElementNS("http://www.w3.org/2000/svg", "image");
    image.setAttribute("href", embeddedImage);
    image.setAttribute("x", "0");
    image.setAttribute("y", String(titleHeight));
    image.setAttribute("width", String(width));
    image.setAttribute("height", String(height));
    image.setAttribute("preserveAspectRatio", "none");
    root.appendChild(image);
  }

  legendRows.forEach((row, rowIndex) => {
    const rowY = titleHeight + height + rowIndex * legendLineHeight + legendFontSize;
    let x = 12;
    row.forEach((item) => {
      if (item.shape === "circle") {
        const symbol = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        symbol.setAttribute("cx", String(x + 5));
        symbol.setAttribute("cy", String(rowY - item.fontSize * 0.35));
        symbol.setAttribute("r", "4");
        symbol.setAttribute("fill", item.color);
        root.appendChild(symbol);
      } else if (item.shape === "line") {
        const symbol = document.createElementNS("http://www.w3.org/2000/svg", "line");
        symbol.setAttribute("x1", String(x));
        symbol.setAttribute("x2", String(x + 10));
        symbol.setAttribute("y1", String(rowY - item.fontSize * 0.35));
        symbol.setAttribute("y2", String(rowY - item.fontSize * 0.35));
        symbol.setAttribute("stroke", item.color);
        symbol.setAttribute("stroke-width", "2");
        root.appendChild(symbol);
      } else {
        const symbol = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        symbol.setAttribute("x", String(x + 1));
        symbol.setAttribute("y", String(rowY - item.fontSize * 0.35 - 4));
        symbol.setAttribute("width", "8");
        symbol.setAttribute("height", "8");
        symbol.setAttribute("fill", item.color);
        root.appendChild(symbol);
      }
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.textContent = item.label;
      label.setAttribute("x", String(x + 16));
      label.setAttribute("y", String(rowY));
      label.setAttribute("fill", item.textColor);
      label.setAttribute("font-size", String(item.fontSize));
      label.setAttribute("font-family", item.fontFamily);
      root.appendChild(label);
      x += item.label.length * item.fontSize * 0.62 + 28;
    });
  });

  return { markup: new XMLSerializer().serializeToString(root), width, height: totalHeight };
}

async function createPngBlob(target: HTMLCanvasElement) {
  const bounds = target.getBoundingClientRect();
  const width = Math.max(1, Math.round(bounds.width));
  const height = Math.max(1, Math.round(bounds.height));
  const scale = Math.max(1, Math.min(3, Math.sqrt(16_000_000 / (width * height))));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo preparar la imagen de la gráfica.");

  context.drawImage(target, 0, 0, canvas.width, canvas.height);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("No se pudo generar la imagen PNG de la gráfica."));
    }, "image/png");
  });
}

async function copyChart(target: ChartTarget) {
  const metadata = getChartMetadata(target);
  const embeddedImage = target instanceof HTMLCanvasElement ? await blobToDataUrl(await createPngBlob(target)) : undefined;
  const svgSnapshot = createSvgSnapshot(target, metadata, embeddedImage);
  const png = await renderSvgSnapshot(svgSnapshot);
  const html = new Blob([`<html><body><!--StartFragment-->${svgSnapshot.markup}<!--EndFragment--></body></html>`], { type: "text/html" });

  if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
    const clipboardData: Record<string, Blob> = {
      "image/png": png,
      "text/html": html,
    };
    if (typeof ClipboardItem.supports === "function" && ClipboardItem.supports("image/svg+xml")) {
      clipboardData["image/svg+xml"] = new Blob([svgSnapshot.markup], { type: "image/svg+xml" });
    }

    try {
      await navigator.clipboard.write([new ClipboardItem(clipboardData)]);
      return;
    } catch (clipboardError) {
      try {
        await copyImageWithLegacyClipboard(png);
        return;
      } catch (fallbackError) {
        throw new Error(
          `No se pudo copiar la gráfica. El portapapeles moderno falló (${getErrorMessage(clipboardError)}) y la alternativa del navegador también falló (${getErrorMessage(fallbackError)}).`,
        );
      }
    }
  }

  await copyImageWithLegacyClipboard(png);
}

async function copyImageWithLegacyClipboard(png: Blob) {
  const image = document.createElement("img");
  image.src = await blobToDataUrl(png);
  image.alt = "";

  const container = document.createElement("div");
  container.contentEditable = "true";
  container.tabIndex = -1;
  container.setAttribute("aria-hidden", "true");
  container.style.position = "fixed";
  container.style.left = "-10000px";
  container.style.top = "0";
  container.appendChild(image);
  document.body.appendChild(container);

  const selection = window.getSelection();
  const previousRanges = selection ? Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index).cloneRange()) : [];
  const previouslyFocused = document.activeElement;
  try {
    container.focus();
    const range = document.createRange();
    range.selectNode(image);
    selection?.removeAllRanges();
    selection?.addRange(range);
    if (!document.execCommand("copy")) {
      throw new Error("El navegador rechazó la copia compatible.");
    }
  } finally {
    selection?.removeAllRanges();
    previousRanges.forEach((range) => selection?.addRange(range));
    container.remove();
    if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
  }
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("No se pudo preparar la imagen para copiar."));
        return;
      }
      resolve(reader.result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("No se pudo leer la imagen de la gráfica."));
    reader.readAsDataURL(blob);
  });
}

async function renderSvgSnapshot(snapshot: ReturnType<typeof createSvgSnapshot>) {
  const scale = Math.max(1, Math.min(3, Math.sqrt(16_000_000 / (snapshot.width * snapshot.height))));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(snapshot.width * scale));
  canvas.height = Math.max(1, Math.round(snapshot.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo preparar la imagen de la gráfica.");
  const objectUrl = URL.createObjectURL(new Blob([snapshot.markup], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("No se pudo generar la imagen PNG de la gráfica."));
    }, "image/png");
  });
}

export function ChartCopyContextMenu() {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [status, setStatus] = useState<"idle" | "copying" | "copied" | "error">("idle");

  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      const target = findChartTarget(event.target);
      if (!target) return;
      event.preventDefault();
      const width = 230;
      const height = 50;
      setMenu({
        x: Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8)),
        y: Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8)),
        target,
      });
      setStatus("idle");
    };
    const closeMenu = () => setMenu(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("click", closeMenu);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    return () => {
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("click", closeMenu);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, []);

  if (!menu) return null;

  return (
    <div
      role="menu"
      aria-label="Opciones de gráfica"
      className="fixed z-[9999] min-w-56 rounded-lg border border-slate-200 bg-white p-1.5 text-slate-800 shadow-xl"
      style={{ left: menu.x, top: menu.y }}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        role="menuitem"
        disabled={status === "copying"}
        className="w-full rounded-md px-3 py-2 text-left text-sm font-semibold hover:bg-slate-100 disabled:cursor-wait disabled:opacity-60"
        onClick={async () => {
          setStatus("copying");
          try {
            await copyChart(menu.target);
            setStatus("copied");
          } catch (error) {
            console.error("No se pudo copiar la gráfica", error);
            setStatus("error");
          }
        }}
      >
        <LocalizedText text={status === "copying" ? "Copiando gráfica..." : "Copiar gráfica"} />
      </button>
      {status === "copied" && (
        <p role="status" className="px-3 py-1 text-xs text-emerald-700">
          <LocalizedText text={"Gráfica copiada. Pégala en PowerPoint, Word o Excel."} />
        </p>
      )}
      {status === "error" && (
        <p role="alert" className="px-3 py-1 text-xs text-red-700">
          <LocalizedText text={"No se pudo copiar la gráfica. Revisa los permisos del portapapeles. Si la usas por red, prueba con HTTPS."} />
        </p>
      )}
    </div>
  );
}
