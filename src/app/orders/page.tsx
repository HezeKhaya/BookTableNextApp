import React, { Suspense } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { OrdersClient } from "@/components/orders/OrdersClient";
import { getOrders } from "@/app/actions/orders";
import { OrderStatus } from "@/types/database.types";

export const dynamic = "force-dynamic";

type SearchParamsInput = Promise<{
  status?: string | string[];
  new?: string | string[];
}>;

function parseInitialStatus(
  raw: string | string[] | undefined
): OrderStatus | "ALL" {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const upper = (value || "").trim().toUpperCase();
  if (upper === "REQUESTED") return "REQUESTED";
  if (upper === "READY") return "READY";
  if (upper === "COLLECTED") return "COLLECTED";
  if (upper === "ALL") return "ALL";
  return "REQUESTED";
}

function OrdersFallback() {
  return (
    <div style={{ padding: "24px 0", color: "var(--text-muted)" }}>
      Loading orders…
    </div>
  );
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams?: SearchParamsInput;
}) {
  const resolvedParams = searchParams ? await searchParams : undefined;
  const initialStatus = parseInitialStatus(resolvedParams?.status);
  const initialData = await getOrders(initialStatus);

  return (
    <AdminShell>
      <Suspense fallback={<OrdersFallback />}>
        <OrdersClient
          initialOrders={initialData.orders}
          initialCounts={{
            requestedCount: initialData.requestedCount,
            readyCount: initialData.readyCount,
            collectedCount: initialData.collectedCount,
          }}
          initialStatus={initialStatus}
          initialError={initialData.error ?? null}
        />
      </Suspense>
    </AdminShell>
  );
}
