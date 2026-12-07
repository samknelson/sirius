// Synthetic browser fixture only: uses the actual page, dialogs and help renderer.
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { TerminologyProvider } from "@/contexts/TerminologyContext";
import { queryClient } from "@/lib/queryClient";
import Workers from "@/pages/workers";
import { HelpDisplay } from "@/components/HelpDisplay";
import { Toaster } from "@/components/ui/toaster";
import "@/index.css";

function Fixture() {
  const auth = useAuth();
  if (!auth.authReady) return <p>Loading identity</p>;
  return <><HelpDisplay /><Workers /><Toaster /></>;
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}><AuthProvider><TerminologyProvider><Fixture /></TerminologyProvider></AuthProvider></QueryClientProvider>,
);
