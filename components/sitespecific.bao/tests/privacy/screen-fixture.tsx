import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { MaskModeProvider } from "@/privacy/MaskMode";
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
  <QueryClientProvider client={client}><TooltipProvider><MaskModeProvider>
    <BaoCaseFixture />
  </MaskModeProvider></TooltipProvider></QueryClientProvider>,
);
