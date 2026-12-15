import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { ComponentWrappers } from "@/lib/component-contributions";
import { BaoCaseFixture } from "./case-fixture";
import "@/index.css";

const client = new QueryClient({ defaultOptions: { queries: {
  retry: false, queryFn: async ({ queryKey }) => {
    const response = await fetch(queryKey.join("/"));
    if (!response.ok) throw new Error("Fixture request failed");
    return response.json();
  },
} } });
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <TooltipProvider>
      <AuthProvider>
        <ComponentWrappers name="app.presentation" props={{}}>
          <BaoCaseFixture />
        </ComponentWrappers>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>,
);
