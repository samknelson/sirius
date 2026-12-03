import type { ReactNode } from "react";
import { useLocation } from "wouter";
import Header from "@/components/layout/Header";
import { HelpDisplay } from "@/components/HelpDisplay";
import Footer from "@/components/layout/Footer";
import ConfigurationLayout from "@/components/layouts/ConfigurationLayout";
import { isConfigurationRoute } from "@/config/navigation-registry";

export default function AuthenticatedLayout({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  // Configuration-owned routes keep the configuration sidebar; an explicit
  // inner ConfigurationLayout collapses into this one (it detects nesting).
  const content = isConfigurationRoute(location)
    ? <ConfigurationLayout>{children}</ConfigurationLayout>
    : children;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex flex-col">
      <Header />
      <HelpDisplay />
      <main id="site-content" className="flex-1">{content}</main>
      <Footer />
    </div>
  );
}
