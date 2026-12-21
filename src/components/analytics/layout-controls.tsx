import { useState } from "react";
import { ChevronDown, ChevronUp, GripVertical, Presentation, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  ANALYTICS_MODULES,
  ANALYTICS_TABS,
  type AnalyticsChartId,
} from "@/lib/analytics/module-config";
import {
  normalizeAnalyticsLayout,
  reorderAnalyticsModules,
  type AnalyticsLayout,
} from "@/lib/analytics/layout-preferences";
import { ANALYTICS_CATALOG } from "./dashboard-charts";

const labelFor = (id: AnalyticsChartId) =>
  ANALYTICS_CATALOG.find((entry) => entry.id === id)?.title ?? id;

export function AnalyticsLayoutControl({
  layout,
  onChange,
}: {
  layout: AnalyticsLayout;
  onChange: (layout: AnalyticsLayout) => void;
}) {
  const [dragged, setDragged] = useState<AnalyticsChartId>();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" className="analytics-command min-h-11" title="Personalizar">
          <Settings2 aria-hidden="true" className="size-4" />
          <span className="analytics-command-label">Personalizar</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-lg grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Personalizar Analytics</DialogTitle>
          <DialogDescription>
            Os ajustes ficam salvos para sua conta neste navegador.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 overflow-y-auto px-1">
          {ANALYTICS_TABS.filter(({ id }) => id !== "overview").map(({ id: tab, label }) => {
            const items = layout.order.filter((id) => ANALYTICS_MODULES[id].tab === tab);
            return (
              <section key={tab}>
                <h3 className="mb-1 text-sm font-semibold">{label}</h3>
                <ol className="divide-y divide-border">
                  {items.map((id, index) => (
                    <li
                      key={id}
                      className="grid min-h-12 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 py-1 text-sm"
                      onDragOver={(event) => {
                        if (dragged && ANALYTICS_MODULES[dragged].tab === tab)
                          event.preventDefault();
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        if (dragged) onChange(reorderAnalyticsModules(layout, dragged, id));
                        setDragged(undefined);
                      }}
                    >
                      <span
                        draggable
                        title="Arrastar para reorganizar"
                        className="hidden cursor-grab items-center justify-center text-muted-foreground sm:flex"
                        onDragStart={(event) => {
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", labelFor(id));
                          setDragged(id);
                        }}
                        onDragEnd={() => setDragged(undefined)}
                      >
                        <GripVertical aria-hidden="true" className="size-4" />
                      </span>
                      <span className="max-sm:col-span-2">{labelFor(id)}</span>
                      <div className="flex items-center">
                        {([-1, 1] as const).map((delta) => {
                          const other = items[index + delta];
                          const Icon = delta < 0 ? ChevronUp : ChevronDown;
                          return (
                            <button
                              key={delta}
                              type="button"
                              className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-2 disabled:opacity-30"
                              aria-label={`Mover ${labelFor(id)} para ${delta < 0 ? "cima" : "baixo"}`}
                              disabled={!other}
                              onClick={() =>
                                other && onChange(reorderAnalyticsModules(layout, id, other))
                              }
                            >
                              <Icon aria-hidden="true" className="size-4" />
                            </button>
                          );
                        })}
                        <Switch
                          checked={!layout.hidden.includes(id)}
                          aria-label={`Exibir ${labelFor(id)}`}
                          onCheckedChange={(visible) =>
                            onChange({
                              ...layout,
                              hidden: visible
                                ? layout.hidden.filter((module) => module !== id)
                                : [...layout.hidden, id],
                            })
                          }
                        />
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            );
          })}
        </div>
        <div className="border-t border-border pt-2">
          <Button variant="ghost" onClick={() => onChange(normalizeAnalyticsLayout(null))}>
            Restaurar padrão
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AnalyticsPresentationControl({
  ids,
  onStart,
  onReport,
}: {
  ids: AnalyticsChartId[];
  onStart: (ids: AnalyticsChartId[]) => void;
  onReport: (ids: AnalyticsChartId[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<AnalyticsChartId[]>([]);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setSelected(ids);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" className="analytics-command min-h-11" title="Apresentar" data-analytics-presentation disabled={ids.length === 0}>
          <Presentation aria-hidden="true" className="size-4" />
          <span className="analytics-command-label">Apresentar</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-sm grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden">
        <DialogHeader>
          <DialogTitle>Selecionar gráficos</DialogTitle>
          <DialogDescription>A apresentação usa os recortes atuais desta área.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto">
          {ids.map((id) => (
            <label key={id} className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={selected.includes(id)}
                onChange={({ target }) =>
                  setSelected((current) =>
                    target.checked ? [...current, id] : current.filter((value) => value !== id),
                  )
                }
              />
              {labelFor(id)}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <Button
            variant="outline"
            disabled={selected.length === 0}
            onClick={() => {
              onReport(ids.filter((id) => selected.includes(id)));
            }}
          >
            Relatório PDF
          </Button>
          <Button
            disabled={selected.length === 0}
            onClick={() => {
              setOpen(false);
              onStart(ids.filter((id) => selected.includes(id)));
            }}
          >
            Iniciar apresentação
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
