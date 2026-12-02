import React, { Suspense } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { SalesPageClient } from "@/components/sales/SalesPageClient";

export const dynamic = "force-dynamic";

function SalesFallback() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div
        style={{
          height: 44,
          width: 180,
          borderRadius: 14,
          background: "var(--bg-surface-alt)",
        }}
      />
      <div
        style={{
          height: 120,
          borderRadius: 20,
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
        }}
      />
      <div
        style={{
          height: 120,
          borderRadius: 20,
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
        }}
      />
    </div>
  );
}

export default function SalesPage() {
  return (
    <AdminShell>
      <Suspense fallback={<SalesFallback />}>
        <SalesPageClient />
      </Suspense>
    </AdminShell>
  );
}
