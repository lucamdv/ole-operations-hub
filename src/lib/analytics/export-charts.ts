import { jsPDF } from "jspdf";
import { toPng, toSvg } from "html-to-image";
import type { AnalyticsTable } from "@/components/analytics/analytics-data-table";

function pad(n: number) {
  return n.toString().padStart(2, "0");
}
function stamp(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

function scopeFor(panel: HTMLElement, fallback?: string | null) {
  const scope = new Set<string>();
  for (const marker of panel.querySelectorAll<HTMLElement>("[data-analytics-table]")) {
    const table = JSON.parse(marker.textContent ?? "null") as AnalyticsTable | null;
    for (const label of table?.scope ?? []) scope.add(label);
  }
  return scope.size ? Array.from(scope).join(" · ") : (fallback ?? null);
}

function assertReadyForCapture(panel: HTMLElement) {
  if (panel.matches("[data-analytics-pending]") || panel.querySelector("[data-analytics-pending]")) {
    throw new Error("Aguardando os dados do recorte para exportar.");
  }
}

export async function exportChartsPdf(
  nodes: HTMLElement[],
  periodLabel?: string | null,
  scopes?: readonly (string | null)[],
) {
  if (nodes.length === 0) return;
  nodes.forEach(assertReadyForCapture);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4", compress: true });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 36;

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    assertReadyForCapture(node);
    const title = node.dataset.title ?? `Gráfico ${i + 1}`;
    const dataUrl = await toPng(node, {
      pixelRatio: 2,
      backgroundColor: getComputedStyle(node).backgroundColor || "#0b0f1a",
      cacheBust: true,
    });

    if (i > 0) doc.addPage();

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, margin);

    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const scope = scopeFor(node, scopes?.[i] ?? periodLabel);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    const scopeLines: string[] = scope ? doc.splitTextToSize(scope, pageW - margin * 2) : [];

    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2 - 30 - scopeLines.length * 10;
    const ratio = Math.min(maxW / img.width, maxH / img.height);
    const w = img.width * ratio;
    const h = img.height * ratio;
    const x = (pageW - w) / 2;
    const y = margin + 16;
    doc.addImage(dataUrl, "PNG", x, y, w, h);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    if (scopeLines.length) doc.text(scopeLines, margin, pageH - 21 - scopeLines.length * 10);
    doc.text(
      `OLÉ COPILOT — Analytics  ·  ${new Date().toLocaleString("pt-BR")}`,
      margin,
      pageH - 16,
    );
    doc.text(`Página ${i + 1} de ${nodes.length}`, pageW - margin, pageH - 16, {
      align: "right",
    });
  }

  doc.save(`analytics-graficos-${stamp()}.pdf`);
}

function filename(title: string, extension: "png" | "svg" | "xlsx") {
  const stem = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${stem || "analytics"}-${stamp()}.${extension}`;
}

function download(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
}

export async function exportChartImage(
  panel: HTMLElement,
  format: "png" | "svg",
  scope?: string | null,
) {
  assertReadyForCapture(panel);
  const captionScope = scopeFor(panel, scope);
  let caption: HTMLParagraphElement | undefined;
  if (captionScope) {
    caption = document.createElement("p");
    caption.textContent = captionScope;
    caption.style.cssText = "font-size:12px;padding-top:12px";
    panel.append(caption);
  }
  try {
    const capture = format === "svg" ? toSvg : toPng;
    const url = await capture(panel, {
      pixelRatio: 2,
      backgroundColor: getComputedStyle(panel).backgroundColor,
      skipAutoScale: false,
    });
    download(url, filename(panel.dataset.title ?? "Analytics", format));
  } finally {
    caption?.remove();
  }
}

export async function exportAnalyticsWorkbook(title: string, tables: AnalyticsTable[]) {
  const { Workbook } = await import("exceljs");
  const workbook = new Workbook();
  for (const [index, table] of tables.entries()) {
    const sheet = workbook.addWorksheet(`Dados ${index + 1}`);
    sheet.addRow([table.title]);
    for (const scope of table.scope) sheet.addRow([scope]);
    sheet.addRow([]);
    sheet.addRow(table.columns).font = { bold: true };
    for (const row of table.rows) sheet.addRow(row);
    sheet.columns.forEach((column, i) => {
      column.width = i === 0 ? 29 : 22;
    });
  }
  const bytes = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  try {
    download(url, filename(title, "xlsx"));
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
