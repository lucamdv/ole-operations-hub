import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Header } from "./header";
import { Sidebar } from "./sidebar";
import { CommandPalette } from "./command-palette";
import { useCurrentRole } from "@/hooks/use-current-role";
import { ForcePasswordChangeDialog } from "@/components/auth/force-password-change-dialog";
import { useOperationalEnvironment } from "@/hooks/use-operational-environment";
import { observeAnalyticsSync } from "@/lib/analytics/sync-refresh";

export function AppShell({ children }: { children: ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { data: roleInfo } = useCurrentRole();
  const environment = useOperationalEnvironment();
  const queryClient = useQueryClient();

  useEffect(() => observeAnalyticsSync(queryClient), [queryClient]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === "Escape") setPaletteOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-transparent text-foreground">
      <Sidebar />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Header onOpenPalette={() => setPaletteOpen(true)} />
        <main data-app-scroll className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain">
          <div className="mx-auto max-w-[1480px] px-3 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-5 lg:px-6">
            {environment.data?.dataScope === "homolog" && (
              <div
                role="status"
                className="mb-4 rounded-xl border border-warning/30 bg-warning/5 px-4 py-2 text-xs text-muted-foreground"
              >
                <strong className="font-medium text-warning">Homologação</strong> · Dados
                operacionais em <code>homolog</code>. Produção e agendamentos indisponíveis.
                {roleInfo?.mustChangePassword &&
                  " A senha compartilhada deve ser atualizada na plataforma de produção."}
              </div>
            )}
            {children}
          </div>
        </main>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <ForcePasswordChangeDialog
        open={
          environment.data?.environment === "production" && Boolean(roleInfo?.mustChangePassword)
        }
      />
    </div>
  );
}
