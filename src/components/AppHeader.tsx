import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Plane } from "lucide-react";
import type { ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";

export function AppHeader({ children, guest = false }: { children?: ReactNode; guest?: boolean }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const out = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    nav({ to: "/auth", replace: true });
  };
  return (
    <header className="glass sticky top-0 z-20 flex items-center gap-3 px-4 py-3">
      <Link to={guest ? "/" : "/trips"} className="flex items-center gap-2 font-display text-2xl">
        <Plane className="h-5 w-5 text-primary" /> Flightpath
      </Link>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        {children}
        {!guest && (
          <button onClick={out} className="icon-btn" aria-label="Sign out">
            <LogOut className="h-4 w-4" />
          </button>
        )}
      </div>
    </header>
  );
}
