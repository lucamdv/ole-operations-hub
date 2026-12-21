import { useState } from "react";
import { Ellipsis, Maximize2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { AnalyticsTable } from "./analytics-data-table";

type Format = "png" | "svg" | "xlsx" | "pdf";

function tablesFrom(panel: HTMLElement | null): AnalyticsTable[] {
  return Array.from(
    panel?.querySelectorAll<HTMLElement>("[data-analytics-table]") ?? [],
    (marker) => JSON.parse(marker.textContent ?? "null") as AnalyticsTable,
  ).filter(Boolean);
}

export function AnalyticsPanelTools({
  title,
  findPanel,
  onExpand,
  visualScope,
}: {
  title: string;
  findPanel: () => HTMLElement | null;
  onExpand?: () => void;
  visualScope?: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [tables, setTables] = useState<AnalyticsTable[]>([]);

  async function download(format: Format) {
    const panel = findPanel();
    if (!panel || busy) return;
    setBusy(true);
    try {
      const exports = await import("@/lib/analytics/export-charts");
      if (format === "pdf") await exports.exportChartsPdf([panel], visualScope);
      else if (format === "xlsx") {
        const data = tablesFrom(panel);
        if (!data.length) {
          toast.info("Este recorte ainda não oferece uma tabela de dados.");
          return;
        }
        await exports.exportAnalyticsWorkbook(title, data);
      } else await exports.exportChartImage(panel, format, visualScope);
    } catch {
      toast.error("Falha ao exportar o painel.");
    } finally {
      setBusy(false);
    }
  }

  function showTable() {
    const data = tablesFrom(findPanel());
    if (data.length) setTables(data);
    else toast.info("Este recorte ainda não oferece uma tabela de dados.");
  }

  return (
    <div className="analytics-panel-actions analytics-glass flex items-center">
      {onExpand && (
        <Button
          type="button"
          variant="ghost"
          className="size-11 p-0"
          title="Expandir painel"
          data-analytics-expand
          aria-label={`Expandir ${title}`}
          onClick={onExpand}
        >
          <Maximize2 aria-hidden="true" className="size-4" />
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className="size-11 p-0"
            disabled={busy}
            aria-label={`Opções de ${title}`}
          >
            <Ellipsis aria-hidden="true" className="size-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="analytics-glass analytics-glass-popup min-w-40 rounded-xl">
          <DropdownMenuItem onSelect={showTable}>Ver detalhes</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void download("png")}>Exportar PNG</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void download("svg")}>Exportar SVG</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void download("xlsx")}>Exportar Excel</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void download("pdf")}>Gerar PDF</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={tables.length > 0} onOpenChange={(open) => !open && setTables([])}>
        <DialogContent className="max-h-[90dvh] max-w-2xl grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
          <DialogHeader>
            <DialogTitle>Dados do recorte</DialogTitle>
            <DialogDescription>{title}</DialogDescription>
          </DialogHeader>
          <div className="min-w-0 space-y-4 overflow-auto">
            {tables.map((data, index) => (
              <section key={index}>
                <h3 className="text-sm font-semibold">{data.title}</h3>
                <p className="mb-2 text-xs text-muted-foreground">{data.scope.join(" · ")}</p>
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      {data.columns.map((column) => (
                        <th
                          scope="col"
                          key={column}
                          className="border-b border-border p-2 text-left font-medium"
                        >
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((row, i) => (
                      <tr key={i}>
                        {row.map((value, j) => (
                          <td key={j} className="border-b border-border/70 p-2 tabular-nums">
                            {typeof value === "number"
                              ? value.toLocaleString("pt-BR")
                              : (value ?? "—")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
