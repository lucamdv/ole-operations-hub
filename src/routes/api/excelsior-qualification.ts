import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/excelsior-qualification")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleExcelsiorQualification } = await import("@/lib/excelsior-qualification.server");
        return handleExcelsiorQualification(request);
      },
    },
  },
});
