import { createFileRoute, Link } from "@tanstack/react-router";
import { Plane } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Flightpath — Animate your travels on a 3D globe" },
    { name: "description", content: "Log the places you've traveled, watch a plane fly between them on a 3D globe, and export it as a video." },
    { property: "og:title", content: "Flightpath — Animate your travels" },
    { property: "og:description", content: "Map your trips on a spinning 3D globe and export a video." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Index,
});

function Index() {
  return (
    <main className="globe-bg grid min-h-screen place-items-center px-6 text-center">
      <div className="max-w-xl">
        <Plane className="mx-auto h-10 w-10 text-primary" />
        <h1 className="mt-4 font-display text-6xl sm:text-7xl">Flightpath</h1>
        <p className="mt-4 text-lg text-muted-foreground">Log every place you've been. Watch a plane fly your route across a 3D globe — then export it as a video.</p>
        <Link to="/trips" className="btn-primary mt-8 inline-block px-8 py-3 text-base">Start mapping</Link>
      </div>
    </main>
  );
}
