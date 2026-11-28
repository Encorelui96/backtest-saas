"use client";

import { Link, useT } from "@/lib/client/i18n";

/**
 * An address with no page, inside the site's frame: the bars stay, so nobody is stuck on a blank page.
 * The phone app has no back button: Next.js's bare 404 left its users with no way out.
 */
export default function NotFound() {
  const tl = useT();
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <p className="num text-5xl font-semibold text-accent">404</p>
      <h1 className="text-xl font-semibold">{tl("Page introuvable")}</h1>
      <p className="text-sm text-muted">{tl("Cette adresse ne mène à aucune page de Backtest Lab. Le lien est peut-être ancien ou mal recopié.")}</p>
      <Link href="/" className="mt-2 rounded-md bg-accent px-5 py-2.5 font-medium text-white hover:brightness-110">
        {tl("Retour à l'accueil")}
      </Link>
    </div>
  );
}
