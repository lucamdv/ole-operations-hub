import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import { parseAnalyticsPeriods, type AnalyticsPeriods } from "@/lib/analytics/period-preferences";

const authenticated = getRouteApi("/_authenticated");

function readPeriods(key: string) {
  try {
    return parseAnalyticsPeriods(localStorage.getItem(key));
  } catch {
    return parseAnalyticsPeriods(null);
  }
}

export function useAnalyticsPeriods() {
  const { user } = authenticated.useRouteContext();
  const key = `ole.analytics.periods.v1:${user.id}`;
  const [saved, setSaved] = useState(() => ({ key, periods: readPeriods(key) }));
  const periods = saved.key === key ? saved.periods : readPeriods(key);
  function setPeriods(next: AnalyticsPeriods) {
    setSaved({ key, periods: next });
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // A preferência continua disponível no painel em memória.
    }
  }
  return { periods, setPeriods };
}
