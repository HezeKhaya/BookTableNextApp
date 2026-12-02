"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Plus,
  Search,
  X,
  ClipboardCheck,
  PackageCheck,
  Archive,
} from "lucide-react";
import { Order, OrderStatus } from "@/types/database.types";
import {
  deleteOrder,
  getOrders,
  markOrderReady,
  moveOrderToStock,
  revertOrderToRequested,
} from "@/app/actions/orders";
import { EmptyState } from "@/components/ui/EmptyState";
import { useConfirm, useToast } from "@/components/ui/ToastContext";
import { OrderCard } from "./OrderCard";
import { NewOrderModal } from "./NewOrderModal";
import { CollectAndPayModal } from "./CollectAndPayModal";
import { LinkInvoiceModal } from "./LinkInvoiceModal";
import styles from "./OrdersClient.module.css";

type StatusTab = OrderStatus | "ALL";

function parseStatusParam(raw: string | null): StatusTab {
  const upper = (raw || "").trim().toUpperCase();
  if (upper === "REQUESTED") return "REQUESTED";
  if (upper === "READY") return "READY";
  if (upper === "COLLECTED") return "COLLECTED";
  if (upper === "ALL") return "ALL";
  return "REQUESTED";
}

export interface OrdersClientProps {
  initialOrders?: Order[];
  initialCounts?: {
    requestedCount: number;
    readyCount: number;
    collectedCount: number;
  };
  initialStatus?: StatusTab;
  initialError?: string | null;
}

export function OrdersClient({
  initialOrders,
  initialCounts,
  initialStatus = "REQUESTED",
  initialError = null,
}: OrdersClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const confirm = useConfirm();

  const statusParamRaw = searchParams.get("status");
  const newParamRaw = searchParams.get("new");

  const resolvedUrlStatus = parseStatusParam(statusParamRaw);
  const [activeTab, setActiveTab] = useState<StatusTab>(
    statusParamRaw ? resolvedUrlStatus : initialStatus
  );

  const [orders, setOrders] = useState<Order[]>(initialOrders ?? []);
  const [counts, setCounts] = useState({
    requestedCount: initialCounts?.requestedCount ?? 0,
    readyCount: initialCounts?.readyCount ?? 0,
    collectedCount: initialCounts?.collectedCount ?? 0,
  });

  const [loading, setLoading] = useState(!initialOrders);
  const [error, setError] = useState<string | null>(initialError);
  const [searchQuery, setSearchQuery] = useState("");

  // Modals state
  const [newOrderOpen, setNewOrderOpen] = useState(newParamRaw === "1");
  const [collectOrder, setCollectOrder] = useState<Order | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);

  // Per-order busy action map
  const [busyByOrder, setBusyByOrder] = useState<Record<string, string>>({});

  const fetchSeqRef = useRef(0);
  const hasSkippedInitialFetch = useRef(false);

  // Sync URL query params into state when navigating via dashboard tiles or quick actions
  useEffect(() => {
    if (statusParamRaw) {
      const nextTab = parseStatusParam(statusParamRaw);
      setActiveTab((prev) => (prev === nextTab ? prev : nextTab));
    }
  }, [statusParamRaw]);

  useEffect(() => {
    if (newParamRaw === "1") {
      setNewOrderOpen(true);
    }
  }, [newParamRaw]);

  const fetchOrdersForTab = useCallback(async (tab: StatusTab) => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const res = await getOrders(tab);
      if (seq !== fetchSeqRef.current) return;

      if (res.error) {
        setError(res.error);
      } else {
        setOrders(res.orders ?? []);
        setCounts({
          requestedCount: res.requestedCount,
          readyCount: res.readyCount,
          collectedCount: res.collectedCount,
        });
      }
    } catch {
      if (seq === fetchSeqRef.current) {
        setError("Failed to load customer orders.");
      }
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    // Skip the very first client fetch if server already provided exact matching tab data
    if (
      !hasSkippedInitialFetch.current &&
      initialOrders !== undefined &&
      activeTab === initialStatus
    ) {
      hasSkippedInitialFetch.current = true;
      return;
    }
    hasSkippedInitialFetch.current = true;
    fetchOrdersForTab(activeTab);
  }, [activeTab, fetchOrdersForTab, initialOrders, initialStatus]);

  const updateTab = (nextTab: StatusTab) => {
    setActiveTab(nextTab);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("new");
    params.set("status", nextTab);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const handleCloseNewOrder = () => {
    setNewOrderOpen(false);
    if (searchParams.get("new")) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("new");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
  };

  const refreshCurrent = useCallback(async () => {
    await fetchOrdersForTab(activeTab);
    router.refresh();
  }, [activeTab, fetchOrdersForTab, router]);

  const setOrderBusy = (orderId: string, action: string | null) => {
    setBusyByOrder((prev) => {
      const next = { ...prev };
      if (action === null) {
        delete next[orderId];
      } else {
        next[orderId] = action;
      }
      return next;
    });
  };

  const handleMarkReady = async (order: Order) => {
    setOrderBusy(order.id, "markReady");
    try {
      const res = await markOrderReady(order.id);
      if (res.error) {
        showToast(res.error, "error");
        return;
      }
      showToast("Order marked Ready for pickup", "success");
      await refreshCurrent();
    } catch {
      showToast("Failed to mark order as ready.", "error");
    } finally {
      setOrderBusy(order.id, null);
    }
  };

  const handleRevertToRequested = async (order: Order) => {
    setOrderBusy(order.id, "revert");
    try {
      const res = await revertOrderToRequested(order.id);
      if (res.error) {
        showToast(res.error, "error");
        return;
      }
      showToast("Order reverted to Requested", "info");
      await refreshCurrent();
    } catch {
      showToast("Failed to revert order status.", "error");
    } finally {
      setOrderBusy(order.id, null);
    }
  };

  const handleMoveToStock = async (order: Order) => {
    const customerName = order.customers
      ? `${order.customers.first_name} ${order.customers.last_name}`.trim()
      : "this customer";

    const ok = await confirm({
      title: "Move books to shelf stock?",
      message: `This will add the book quantities from ${customerName}'s order directly to your shelf stock and permanently remove the customer order.`,
      confirmLabel: "Move to Stock",
      cancelLabel: "Cancel",
    });

    if (!ok) return;

    setOrderBusy(order.id, "moveToStock");
    try {
      const res = await moveOrderToStock(order.id);
      if (res.error) {
        showToast(res.error, "error");
        return;
      }
      showToast("Order moved to shelf stock", "success");
      await refreshCurrent();
    } catch {
      showToast("Failed to move order to stock.", "error");
    } finally {
      setOrderBusy(order.id, null);
    }
  };

  const handleDeleteOrder = async (order: Order) => {
    const customerName = order.customers
      ? `${order.customers.first_name} ${order.customers.last_name}`.trim()
      : "this customer";

    const ok = await confirm({
      title: "Delete customer order?",
      message: `Are you sure you want to delete ${customerName}'s order? This action cannot be undone.`,
      confirmLabel: "Delete Order",
      cancelLabel: "Keep Order",
      destructive: true,
    });

    if (!ok) return;

    setOrderBusy(order.id, "delete");
    try {
      const res = await deleteOrder(order.id);
      if (res.error) {
        showToast(res.error, "error");
        return;
      }
      showToast("Order deleted", "success");
      await refreshCurrent();
    } catch {
      showToast("Failed to delete order.", "error");
    } finally {
      setOrderBusy(order.id, null);
    }
  };

  const handleOrderCreated = async () => {
    if (activeTab !== "REQUESTED") {
      updateTab("REQUESTED");
      router.refresh();
    } else {
      await fetchOrdersForTab("REQUESTED");
      router.refresh();
    }
  };

  // Client-side search across customer name, phone, book title, author, SKU
  const filteredOrders = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();
    if (!trimmed) return orders;

    return orders.filter((order) => {
      const fullName = order.customers
        ? `${order.customers.first_name} ${order.customers.last_name}`.toLowerCase()
        : "";
      const phone = (order.customers?.phone_number || "").toLowerCase();
      const notes = (order.notes || "").toLowerCase();

      if (
        fullName.includes(trimmed) ||
        phone.includes(trimmed) ||
        notes.includes(trimmed)
      ) {
        return true;
      }

      return (order.order_items ?? []).some((item) => {
        const title = (item.books?.title || "").toLowerCase();
        const author = (item.books?.author || "").toLowerCase();
        const sku = (item.books?.sku_number || "").toLowerCase();
        return (
          title.includes(trimmed) ||
          author.includes(trimmed) ||
          sku.includes(trimmed)
        );
      });
    });
  }, [orders, searchQuery]);

  const allCount =
    counts.requestedCount + counts.readyCount + counts.collectedCount;

  const emptyConfig = useMemo(() => {
    if (searchQuery.trim()) {
      return {
        icon: <Search size={24} strokeWidth={2} />,
        title: "No matching orders",
        hint: `No orders in this tab match "${searchQuery.trim()}". Try clearing the search or switching status tabs.`,
        actionLabel: "Clear Search",
        onAction: () => setSearchQuery(""),
      };
    }

    switch (activeTab) {
      case "REQUESTED":
        return {
          icon: <ClipboardCheck size={24} strokeWidth={2} />,
          title: "No requested orders",
          hint: "When a member asks for an out-of-stock book, record it here and mark it Ready once fetched from the supplier.",
          actionLabel: "+ New Order",
          onAction: () => setNewOrderOpen(true),
        };
      case "READY":
        return {
          icon: <PackageCheck size={24} strokeWidth={2} />,
          title: "No orders waiting for pickup",
          hint: "Tap Mark Ready on any Requested order once the book arrives so volunteers can hand it over on Sunday.",
          actionLabel: "View Requested",
          onAction: () => updateTab("REQUESTED"),
        };
      case "COLLECTED":
        return {
          icon: <Archive size={24} strokeWidth={2} />,
          title: "No collected orders yet",
          hint: "Completed collections with their Cash or EFT payment status will appear here.",
          actionLabel: undefined,
          onAction: undefined,
        };
      default:
        return {
          icon: <ClipboardCheck size={24} strokeWidth={2} />,
          title: "No customer orders yet",
          hint: "Capture your first customer book request to track it from Requested to Ready and Collected.",
          actionLabel: "+ New Order",
          onAction: () => setNewOrderOpen(true),
        };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, searchQuery]);

  return (
    <div className={styles.page}>
      {/* Page Header */}
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Orders</h1>
          <p className={styles.subtitle}>
            Track customer book requests from Requested to Ready and Collected.
          </p>
        </div>

        <button
          type="button"
          className={styles.newOrderBtn}
          onClick={() => setNewOrderOpen(true)}
        >
          <Plus size={18} strokeWidth={2.25} />
          <span>New Order</span>
        </button>
      </header>

      {/* Filter Pills & Quick Search */}
      <div className={styles.toolbar}>
        <div
          className={styles.pillsRow}
          role="tablist"
          aria-label="Filter orders by status"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "REQUESTED"}
            className={`${styles.filterPill} ${
              activeTab === "REQUESTED" ? styles.filterPillActive : ""
            }`}
            onClick={() => updateTab("REQUESTED")}
          >
            <span
              className={`${styles.pillDot} ${styles.dotRequested}`}
              aria-hidden="true"
            />
            <span>Requested</span>
            <span aria-hidden="true">·</span>
            <span className={styles.pillCount}>{counts.requestedCount}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "READY"}
            className={`${styles.filterPill} ${
              activeTab === "READY" ? styles.filterPillActive : ""
            }`}
            onClick={() => updateTab("READY")}
          >
            <span
              className={`${styles.pillDot} ${styles.dotReady}`}
              aria-hidden="true"
            />
            <span>Ready</span>
            <span aria-hidden="true">·</span>
            <span className={styles.pillCount}>{counts.readyCount}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "COLLECTED"}
            className={`${styles.filterPill} ${
              activeTab === "COLLECTED" ? styles.filterPillActive : ""
            }`}
            onClick={() => updateTab("COLLECTED")}
          >
            <span
              className={`${styles.pillDot} ${styles.dotCollected}`}
              aria-hidden="true"
            />
            <span>Collected</span>
            <span aria-hidden="true">·</span>
            <span className={styles.pillCount}>{counts.collectedCount}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "ALL"}
            className={`${styles.filterPill} ${
              activeTab === "ALL" ? styles.filterPillActive : ""
            }`}
            onClick={() => updateTab("ALL")}
          >
            <span>All</span>
            <span aria-hidden="true">·</span>
            <span className={styles.pillCount}>{allCount}</span>
          </button>
        </div>

        <div className={styles.searchBox}>
          <Search
            size={16}
            strokeWidth={2}
            className={styles.searchIcon}
            aria-hidden="true"
          />
          <input
            type="text"
            className={styles.searchInput}
            placeholder="Search customer, phone, or book…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search orders"
          />
          {searchQuery && (
            <button
              type="button"
              className={styles.clearSearchBtn}
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
            >
              <X size={14} strokeWidth={2} />
            </button>
          )}
        </div>
      </div>

      {/* Error state */}
      {error && (
        <div className={styles.errorBanner} role="alert">
          <span>{error}</span>
          <button
            type="button"
            className={styles.retryBtn}
            onClick={() => fetchOrdersForTab(activeTab)}
          >
            Retry
          </button>
        </div>
      )}

      {/* Orders Grid / Loading / Empty State */}
      {loading ? (
        <div className={styles.grid} aria-label="Loading orders">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className={styles.skeletonCard}>
              <div className={styles.skeletonLine} style={{ width: "55%" }} />
              <div className={styles.skeletonWell} />
              <div className={styles.skeletonBtn} />
            </div>
          ))}
        </div>
      ) : filteredOrders.length === 0 ? (
        <EmptyState
          icon={emptyConfig.icon}
          title={emptyConfig.title}
          hint={emptyConfig.hint}
          actionLabel={emptyConfig.actionLabel}
          onAction={emptyConfig.onAction}
        />
      ) : (
        <section className={styles.grid} aria-label="Customer orders">
          {filteredOrders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              busyAction={busyByOrder[order.id] ?? null}
              onMarkReady={handleMarkReady}
              onCollectAndPay={setCollectOrder}
              onLinkInvoice={setInvoiceOrder}
              onRevertToRequested={handleRevertToRequested}
              onMoveToStock={handleMoveToStock}
              onDelete={handleDeleteOrder}
            />
          ))}
        </section>
      )}

      {/* Modals */}
      <NewOrderModal
        open={newOrderOpen}
        onClose={handleCloseNewOrder}
        onCreated={handleOrderCreated}
      />

      <CollectAndPayModal
        order={collectOrder}
        onClose={() => setCollectOrder(null)}
        onCompleted={refreshCurrent}
      />

      <LinkInvoiceModal
        order={invoiceOrder}
        onClose={() => setInvoiceOrder(null)}
        onUpdated={refreshCurrent}
      />
    </div>
  );
}

export default OrdersClient;
