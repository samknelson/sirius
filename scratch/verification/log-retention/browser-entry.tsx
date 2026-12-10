import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { Route, Switch } from "wouter";
import { queryClient } from "@/lib/queryClient";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { TerminologyProvider } from "@/contexts/TerminologyContext";
import { TooltipProvider } from "@/components/ui/tooltip";
import { HelpDisplay } from "@/components/HelpDisplay";
import LogRetentionPage from "@/pages/config/log-retention";
import LogsPage from "@/pages/config/logs";
import HelpsConfigPage from "@/pages/config/helps";
import "@/index.css";
function App() {
  const auth = useAuth();
  if (!auth.authReady || !auth.isAuthenticated) return <p>Waiting for fixture authentication</p>;
  return <TerminologyProvider><HelpDisplay /><Switch>
    <Route path="/config/logs/retention"><LogRetentionPage /></Route>
    <Route path="/config/logs"><LogsPage /></Route>
    <Route path="/config/helps"><HelpsConfigPage /></Route>
    <Route><p>Unrelated page</p></Route>
  </Switch></TerminologyProvider>;
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}><AuthProvider><TooltipProvider><App /></TooltipProvider></AuthProvider></QueryClientProvider>,
);
