"use client";

import { useEffect } from "react";
import { authClient } from "@/lib/client/auth-client";
import { SOURCE_TTL_MS, sourceOfParams, type CampaignSource } from "@/lib/campaign-source";

const KEY = "backtest-lab:source";

function saved(): (CampaignSource & { at: number }) | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!v || typeof v.at !== "number" || Date.now() - v.at > SOURCE_TTL_MS) return null;
    return v;
  } catch {
    return null;
  }
}

function forget() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

/**
 * On every page: a link from a campaign (utm_source…) is remembered for 30 days; once signed in, the label is sent
 * once, and the server keeps it only for an account opened in the last day (lib/campaign-source).
 */
export function CampaignSourceTracker() {
  const { data: session } = authClient.useSession();

  useEffect(() => {
    const s = sourceOfParams(new URLSearchParams(window.location.search));
    if (!s) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...s, at: Date.now() }));
    } catch {}
  }, []);

  useEffect(() => {
    if (!session) return;
    const s = saved();
    if (!s) return;
    const { source, medium, campaign } = s;
    fetch("/api/me/source", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ source, medium, campaign }) })
      .then((r) => {
        if (r.ok) forget();
      })
      .catch(() => {});
  }, [session]);

  return null;
}
