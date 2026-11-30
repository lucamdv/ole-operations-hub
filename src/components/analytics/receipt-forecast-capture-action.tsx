import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useCurrentRole } from "@/hooks/use-current-role";
import { captureReceiptForecastInitial } from "@/lib/receipt-forecast.functions";

export function ReceiptForecastCaptureAction() {
  const role = useCurrentRole();
  const queryClient = useQueryClient();
  const capture = useMutation({
    mutationFn: () => captureReceiptForecastInitial(),
    onSuccess: async ({ status }) => {
      if (status === "unavailable") {
        toast.error("Sem previsão disponível para registrar neste ambiente.");
        return;
      }
      toast.success(
        status === "created"
          ? "Expectativa inicial registrada."
          : "Já existe uma expectativa para este mês.",
      );
      await queryClient.invalidateQueries({ queryKey: ["analytics", "aggregates"] });
    },
    onError: () => toast.error("Falha ao registrar a expectativa inicial."),
  });
  if (!role.data?.isAdmin) return null;
  return (
    <button
      type="button"
      onClick={() => capture.mutate()}
      disabled={capture.isPending}
      title="O primeiro registro do mês permanece fixo para comparação."
      className="min-h-11 rounded-lg border border-border px-3 text-xs font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    >
      {capture.isPending ? "Registrando…" : "Registrar expectativa inicial"}
    </button>
  );
}
