import React, { Suspense } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { InvoicesPageClient } from "@/components/invoices/InvoicesPageClient";

export const dynamic = "force-dynamic";

function InvoicesFallback() {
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
          height: 112,
          borderRadius: 20,
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
        }}
      />
      <div
        style={{
          height: 112,
          borderRadius: 20,
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
        }}
      />
    </div>
  );
}

export default function InvoicesPage() {
  return (
    <AdminShell>
      <Suspense fallback={<InvoicesFallback />}>
        <InvoicesPageClient />
      </Suspense>
    </AdminShell>
  );
}
