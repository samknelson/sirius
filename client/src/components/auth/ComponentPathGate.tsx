import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { componentForPath } from "@shared/route-component-gates";

/** Refuses any page under a gated path, core or contributed, while its component is off. */
export function ComponentPathGate({ children }: { children: ReactNode }) {
  const { isAuthenticated, hasComponent } = useAuth();
  const [location] = useLocation();
  const component = componentForPath(location);
  // Signed-out visitors go on to the route's own login redirect.
  if (!component || !isAuthenticated || hasComponent(component)) return <>{children}</>;
  return (
    <div className="flex items-center justify-center min-h-screen bg-background">
      <div className="text-center max-w-md p-6">
        <h1 className="text-xl md:text-2xl font-bold text-foreground mb-2">Feature Not Available</h1>
        <p className="text-muted-foreground">This feature is not currently enabled for this application.</p>
        <p className="mt-4"><Link href="/" className="text-primary underline-offset-4 hover:underline">Go to Home</Link></p>
      </div>
    </div>
  );
}
