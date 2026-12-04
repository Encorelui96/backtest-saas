import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { McpConsent } from "@/components/mcp-consent";
import { pageLang } from "@/lib/i18n/page";

export async function generateMetadata({ params }: PageProps<"/[lang]/autoriser-ia">): Promise<Metadata> {
  const { t } = await pageLang(params);
  return { title: t("Connecter une IA · Backtest Lab"), robots: { index: false, follow: false } };
}

/** OAuth's authorization page (lib/server/oauth.ts): an AI asks to act for the account, the user answers. */
export default function AuthorizeAiPage() {
  return (
    <Suspense fallback={<Loading />}>
      <McpConsent />
    </Suspense>
  );
}
