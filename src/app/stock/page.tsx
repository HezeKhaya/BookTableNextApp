import React, { Suspense } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { StockClient } from "@/components/stock/StockClient";
import { getBooks, getStockSnapshots } from "@/app/actions/book";

export const dynamic = "force-dynamic";

export default async function StockPage() {
  const [booksRes, snapshotsRes] = await Promise.all([
    getBooks(),
    getStockSnapshots(),
  ]);

  const initialError = booksRes.error || snapshotsRes.error;

  return (
    <AdminShell>
      <Suspense fallback={null}>
        <StockClient
          initialBooks={booksRes.books}
          initialSnapshots={snapshotsRes.snapshots}
          initialError={initialError}
        />
      </Suspense>
    </AdminShell>
  );
}
