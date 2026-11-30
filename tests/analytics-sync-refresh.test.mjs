import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { observeAnalyticsSync } from "../src/lib/analytics/sync-refresh.ts";

test("atualiza o Analytics aberto quando a consulta de status observa mudanças sincronizadas", async () => {
  const client = new QueryClient();
  const statusKey = ["system-status"];
  const analyticsKey = ["analytics", "aggregates", "admin-fixture", 10];
  const operationKey = ["kpis", "operation", "fixture"];
  const unrelatedKey = ["billing", "index"];
  const initial = { issuances: 1, installments: 1, paidUsdCents: 0, active: 1 };
  const synchronized = { issuances: 2, installments: 2, paidUsdCents: 7500, active: 2 };
  const recovered = { issuances: 2, installments: 3, paidUsdCents: 9500, active: 1 };
  let position = initial;
  let aggregateReads = 0;
  let operationReads = 0;
  let unrelatedReads = 0;
  const firstRevision = "run-1:success";
  const secondRevision = "run-2:partial:0";
  const recoveredRevision = "run-2:success:1";

  const options = [
    {
      queryKey: analyticsKey,
      queryFn: async () => {
        aggregateReads++;
        return position;
      },
    },
    {
      queryKey: operationKey,
      queryFn: async () => ++operationReads,
    },
    {
      queryKey: unrelatedKey,
      queryFn: async () => ++unrelatedReads,
    },
  ];
  await Promise.all(options.map((query) => client.fetchQuery(query)));
  const unmount = options.map((query) =>
    new QueryObserver(client, { ...query, staleTime: Infinity }).subscribe(() => {}),
  );
  client.setQueryData(statusKey, { lastSyncRevision: firstRevision });
  let stop = observeAnalyticsSync(client);
  try {
    client.setQueryData(statusKey, { lastSyncRevision: firstRevision });
    client.setQueryData(statusKey, { lastSyncRevision: null, lastSyncStatus: "running" });
    assert.equal(aggregateReads, 1);

    position = synchronized;
    client.setQueryData(statusKey, { lastSyncRevision: secondRevision, lastSyncStatus: "partial" });
    await new Promise(setImmediate);
    assert.deepEqual(client.getQueryData(analyticsKey), synchronized);
    assert.equal(client.getQueryData(operationKey), 2);
    assert.equal(aggregateReads, 2);

    client.setQueryData(statusKey, { lastSyncRevision: secondRevision, lastSyncStatus: "partial" });
    assert.equal(aggregateReads, 2);

    position = recovered;
    client.setQueryData(statusKey, { lastSyncRevision: recoveredRevision, lastSyncStatus: "success" });
    await new Promise(setImmediate);
    assert.deepEqual(client.getQueryData(analyticsKey), recovered);
    assert.equal(aggregateReads, 3);
    assert.equal(unrelatedReads, 1);

    stop();
    stop = observeAnalyticsSync(client);
    client.setQueryData(statusKey, { lastSyncRevision: recoveredRevision, lastSyncStatus: "success" });
    assert.equal(aggregateReads, 3);
  } finally {
    stop();
    unmount.forEach((unsubscribe) => unsubscribe());
    client.clear();
  }
});
