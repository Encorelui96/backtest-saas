"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { BatchResults } from "@/components/batch-results";
import { RequireAuth } from "@/components/require-auth";

/** A batch of backtests an AI launched (mcp-batch.ts): the page its end-of-batch e-mail opens. */
function Batch() {
  const { id } = useParams<{ id: string }>();
  return (
    <RequireAuth>
      <BatchResults key={id} id={id} />
    </RequireAuth>
  );
}

export default function BatchPage() {
  return (
    <Suspense fallback={<p className="text-muted">Chargement…</p>}>
      <Batch />
    </Suspense>
  );
}
