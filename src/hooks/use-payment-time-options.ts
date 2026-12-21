import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import { normalizePaymentTimeOptions, type PaymentTimeOptions } from "@/lib/analytics/payment-time";

function readOptions(key: string) {
  try {
    return normalizePaymentTimeOptions(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return normalizePaymentTimeOptions(null);
  }
}

export function usePaymentTimeOptions() {
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const key = `ole.analytics.payment-time.v1:${user.id}`;
  const [saved, setSaved] = useState(() => ({ key, options: readOptions(key) }));
  const options = saved.key === key ? saved.options : readOptions(key);

  function setOptions(next: PaymentTimeOptions) {
    setSaved({ key, options: next });
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Preserva o filtro atual quando o navegador bloqueia o armazenamento.
    }
  }
  return { options, setOptions };
}
