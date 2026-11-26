import { PeriodFilter } from "@/components/analytics/contextual-filters";
import { DEFAULT_RANGE, type DateRangeState } from "@/lib/analytics/date-filter";

export function DateRangeFilter({
  value,
  onChange,
}: {
  value: DateRangeState;
  onChange: (next: DateRangeState) => void;
}) {
  return (
    <PeriodFilter
      period={{
        value,
        onChange,
        own: false,
        label: "Período do painel",
        onReset: value.preset === "all" ? undefined : () => onChange(DEFAULT_RANGE),
      }}
    />
  );
}
