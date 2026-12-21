import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import { normalizeAnalyticsLayout, type AnalyticsLayout } from "@/lib/analytics/layout-preferences";

const authenticated = getRouteApi("/_authenticated");

function readLayout(key: string) {
  try {
    return normalizeAnalyticsLayout(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return normalizeAnalyticsLayout(null);
  }
}

export function useAnalyticsLayout() {
  const { user } = authenticated.useRouteContext();
  const key = `ole.analytics.layout.v1:${user.id}`;
  const [saved, setSaved] = useState(() => ({ key, layout: readLayout(key) }));
  const layout = saved.key === key ? saved.layout : readLayout(key);
  function setLayout(next: AnalyticsLayout) {
    setSaved({ key, layout: next });
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Keep the active preference available when storage is restricted.
    }
  }
  return { layout, setLayout };
}
