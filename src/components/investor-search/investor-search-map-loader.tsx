"use client";

import dynamic from "next/dynamic";
import type { InvestorSearchMapProps } from "./investor-search-map";

/**
 * `ssr: false` is only permitted inside a Client Component (confirmed
 * against this project's installed Next.js docs — see the Batch 4 smoke
 * test's identical loader for the doc citation). This boundary exists
 * solely so `investor-search-map.tsx`, which imports `maplibre-gl` at
 * module scope, is never evaluated during SSR — `investor-search-client.tsx`
 * is itself a Client Component, but that alone doesn't prevent Next.js from
 * still pre-rendering its first HTML on the server.
 */
const InvestorSearchMap = dynamic(() => import("./investor-search-map").then((mod) => mod.InvestorSearchMap), {
  ssr: false,
  loading: () => (
    <div className="flex h-[520px] w-full items-center justify-center rounded-md border border-border-subtle bg-surface-muted text-sm text-ink-600 dark:text-ink-400">
      Loading map…
    </div>
  ),
});

export function InvestorSearchMapLoader(props: InvestorSearchMapProps) {
  return <InvestorSearchMap {...props} />;
}
