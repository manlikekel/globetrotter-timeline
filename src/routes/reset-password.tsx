import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plane } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Choose a new password — Flightpath" },
      { name: "description", content: "Choose a new password for your Flightpath account." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const nav = useNavigate();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  // The emailed link signs the user in; without that session there is nothing to reset.
  const [link, setLink] = useState<"checking" | "ok" | "expired">("checking");
  useEffect(() => {
    supabase.auth.getSession().then(
      ({ data }) => setLink(data.session ? "ok" : "expired"),
      () => setLink("expired"),
    );
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Password changed");
    nav({ to: "/trips" });
  };

  return (
    <main className="globe-bg grid min-h-screen place-items-center px-5">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <Plane className="mx-auto h-8 w-8 text-primary" />
          <h1 className="mt-3 font-display text-4xl">Choose a new password</h1>
        </div>
        <div className="glass rounded-2xl p-6">
          {link === "expired" ? (
            <div className="space-y-4 text-center text-sm">
              <p>This reset link has expired or was already used.</p>
              <Link to="/auth" className="btn-primary inline-block">
                Get a new link
              </Link>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <input
                className="field"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                aria-label="New password"
                placeholder="New password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
              />
              <button className="btn-primary w-full" disabled={busy || link !== "ok"}>
                Save password
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
