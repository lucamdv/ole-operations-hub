import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  PRESET_LABELS,
  formatPanelPeriod,
  type DateRangeState,
  type DateRangePreset,
} from "@/lib/analytics/date-filter";

export interface PanelPeriodControl {
  value: DateRangeState;
  own: boolean;
  onChange: (value: DateRangeState) => void;
  onUseGlobal?: () => void;
  onReset?: () => void;
  label: string;
  description?: string;
}

export function ContextualFilters({
  label,
  summary,
  description = "Alterações aplicadas neste painel.",
  children,
}: {
  label: string;
  summary: string;
  description?: string;
  children: ReactNode;
}) {
  const mobile = useIsMobile();
  const trigger = (
    <button
      type="button"
      aria-label={`${label}. ${summary}`}
      className="analytics-glass inline-flex min-h-11 max-w-full items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 text-left text-xs outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="min-w-0">
        <span className="block font-medium">{label}</span>
        <span className="block break-words text-[11px] text-muted-foreground">{summary}</span>
      </span>
      <ChevronDown aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />
    </button>
  );
  if (mobile) {
    return (
      <Sheet>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent
          side="bottom"
          className="analytics-glass left-3 right-3 bottom-2 max-h-[85dvh] overflow-y-auto rounded-2xl border border-border px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] motion-reduce:animate-none!"
        >
          <SheetTitle className="pr-8 text-base">{label}</SheetTitle>
          <SheetDescription className="mb-3 text-xs">{description}</SheetDescription>
          <div className="space-y-4">{children}</div>
          <SheetClose asChild>
            <button
              type="button"
              className="mt-3 min-h-11 w-full rounded-lg border border-border text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring"
            >
              Concluir
            </button>
          </SheetClose>
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={12}
        sideOffset={6}
        aria-label={label}
        className="analytics-glass w-72 max-w-[calc(100vw-1.5rem)] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto space-y-4 rounded-2xl motion-reduce:animate-none!"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

export function PanelPeriodFields({ period }: { period: PanelPeriodControl }) {
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-semibold">{period.label}</legend>
      <select
        aria-label={period.label}
        value={period.value.preset}
        className="min-h-11 w-full rounded-md border border-border bg-surface px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring"
        onChange={(event) => {
          const preset = event.currentTarget.value as DateRangePreset;
          period.onChange(
            preset === "custom" ? { ...period.value, preset } : { preset, from: null, to: null },
          );
        }}
      >
        {Object.entries(PRESET_LABELS).map(([preset, label]) => (
          <option key={preset} value={preset}>
            {label}
          </option>
        ))}
      </select>
      {period.value.preset === "custom" && (
        <div className="grid gap-2">
          <label className="grid gap-1 text-xs">
            Data inicial
            <input
              type="date"
              className="min-h-11 min-w-0 rounded-md border border-border bg-surface px-2 text-sm"
              value={period.value.from ?? ""}
              onChange={(event) =>
                period.onChange({ ...period.value, from: event.currentTarget.value || null })
              }
            />
          </label>
          <label className="grid gap-1 text-xs">
            Data final
            <input
              type="date"
              className="min-h-11 min-w-0 rounded-md border border-border bg-surface px-2 text-sm"
              value={period.value.to ?? ""}
              onChange={(event) =>
                period.onChange({ ...period.value, to: event.currentTarget.value || null })
              }
            />
          </label>
        </div>
      )}
      {period.onUseGlobal && (
        <button
          type="button"
          onClick={period.own ? period.onUseGlobal : () => period.onChange(period.value)}
          className="min-h-11 text-xs font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring"
        >
          {period.own ? "Usar período geral" : "Usar período próprio"}
        </button>
      )}
      {period.onReset && (
        <button
          type="button"
          onClick={period.onReset}
          className="min-h-11 text-xs font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring"
        >
          Limpar período
        </button>
      )}
    </fieldset>
  );
}

export function PeriodFilter({ period }: { period: PanelPeriodControl }) {
  return (
    <ContextualFilters
      label={period.label}
      summary={formatPanelPeriod(period.value, period.own)}
      description={period.description}
    >
      <PanelPeriodFields period={period} />
    </ContextualFilters>
  );
}
