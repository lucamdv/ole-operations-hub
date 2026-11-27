export interface AnalyticsTable {
  title: string;
  columns: string[];
  rows: (string | number | null)[][];
  scope: string[];
}

export function AnalyticsDataTable({ table }: { table: AnalyticsTable }) {
  return (
    <div hidden data-analytics-table>
      {JSON.stringify(table)}
    </div>
  );
}
