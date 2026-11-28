import type { QueryClient } from "@tanstack/react-query";

interface SystemSyncStatus {
  lastSyncRevision?: string | null;
}

/** Reuse the shell's existing status reads to keep mounted Analytics queries current. */
export function observeAnalyticsSync(client: QueryClient) {
  const statusKey = ["system-status"];
  let lastRevision = client.getQueryData<SystemSyncStatus>(statusKey)?.lastSyncRevision;

  return client.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    const { queryKey, state } = event.query;
    if (queryKey.length !== 1 || queryKey[0] !== statusKey[0]) return;
    const revision = (state.data as SystemSyncStatus | undefined)?.lastSyncRevision;
    if (lastRevision === undefined) {
      lastRevision = revision;
      return;
    }
    if (!revision || revision === lastRevision) return;
    lastRevision = revision;
    void client.invalidateQueries({ queryKey: ["analytics"] });
    void client.invalidateQueries({ queryKey: ["kpis", "operation"] });
  });
}
