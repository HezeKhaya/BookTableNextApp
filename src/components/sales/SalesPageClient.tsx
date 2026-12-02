"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Plus,
  Search,
  X,
  Upload,
  ExternalLink,
  Pencil,
  Trash2,
  Calendar,
  CreditCard,
  Link2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import { Sale } from "@/types/database.types";
import {
  getSalesHistory,
  uploadProofOfPayment,
  deleteSale,
} from "@/app/actions/sales";
import { StatusPill } from "@/components/ui/StatusPill";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast, useConfirm } from "@/components/ui/ToastContext";
import { NewSaleModal } from "./NewSaleModal";
import { EditSaleModal } from "./EditSaleModal";
import styles from "./SalesPageClient.module.css";

const PAGE_SIZE = 20;
const MAX_POP_BYTES = 5 * 1024 * 1024;

type StatusFilter = "ALL" | "PENDING" | "PAID";
type PaymentTypeFilter = "ALL" | "CASH" | "EFT";

function parseStatusParam(raw: string | null): StatusFilter {
  const upper = raw?.toUpperCase();
  if (upper === "PENDING") return "PENDING";
  if (upper === "PAID") return "PAID";
  return "ALL";
}

function formatRand(amount: number): string {
  const num = Number(amount) || 0;
  return `R ${num.toLocaleString("en-ZA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatSaleDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);

  if (diffMins >= 0 && diffMins < 1) return "Just now";
  if (diffMins >= 1 && diffMins < 60) return `${diffMins}m ago`;

  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return `Today, ${date.toLocaleTimeString("en-ZA", {
      hour: "2-digit",
      minute: "2-digit",
    })}`;
  }

  return date.toLocaleDateString("en-ZA", {
    day: "numeric",
    month: "short",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

function summarizeSaleBooks(sale: Sale): { primary: string; extra: string | null } {
  const items = sale.sale_items || [];
  if (items.length === 0) {
    return { primary: "Book sale", extra: null };
  }

  const first = items[0];
  const firstTitle = first.books?.title || "Book";
  const primary = `${first.quantity}× ${firstTitle}`;

  if (items.length === 1) {
    return { primary, extra: null };
  }

  const remaining = items
    .slice(1)
    .map((item) => `${item.quantity}× ${item.books?.title || "Book"}`)
    .join(", ");

  return {
    primary,
    extra: `+ ${items.length - 1} more: ${remaining}`,
  };
}

export function SalesPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const confirm = useConfirm();

  const statusParam = searchParams.get("status");
  const newParam = searchParams.get("new");

  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() =>
    parseStatusParam(statusParam)
  );
  const [paymentType, setPaymentType] = useState<PaymentTypeFilter>("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [showDateFilter, setShowDateFilter] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);

  const [sales, setSales] = useState<Sale[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [allCount, setAllCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [paidCount, setPaidCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [newSaleOpen, setNewSaleOpen] = useState(() => newParam === "1");
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [uploadingSaleId, setUploadingSaleId] = useState<string | null>(null);
  const [deletingSaleId, setDeletingSaleId] = useState<string | null>(null);

  const popInputRef = useRef<HTMLInputElement | null>(null);
  const popTargetSaleIdRef = useRef<string | null>(null);
  const fetchReqIdRef = useRef(0);

  // Sync URL query params (?new=1 and ?status=PENDING|PAID)
  useEffect(() => {
    if (newParam === "1") {
      setNewSaleOpen(true);
    }
  }, [newParam]);

  useEffect(() => {
    if (statusParam) {
      const parsed = parseStatusParam(statusParam);
      setStatusFilter(parsed);
      setPage(1);
    }
  }, [statusParam]);

  // Debounce search text
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadSales = useCallback(async () => {
    const reqId = ++fetchReqIdRef.current;
    setLoading(true);
    setFetchError(null);

    try {
      const res = await getSalesHistory(page, PAGE_SIZE, {
        paymentStatus: statusFilter,
        paymentType,
        search: debouncedSearch || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });

      if (reqId !== fetchReqIdRef.current) return;

      if (res.error) {
        setFetchError(res.error);
      }
      setSales(res.sales);
      setTotalCount(res.count);
      setAllCount(res.allCount);
      setPendingCount(res.pendingCount);
      setPaidCount(res.paidCount);
    } catch (err) {
      console.error("Failed to fetch sales:", err);
      if (reqId === fetchReqIdRef.current) {
        setFetchError("Could not load sales history.");
      }
    } finally {
      if (reqId === fetchReqIdRef.current) {
        setLoading(false);
      }
    }
  }, [page, statusFilter, paymentType, debouncedSearch, startDate, endDate]);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const handleCloseNewModal = () => {
    setNewSaleOpen(false);
    if (searchParams.get("new") === "1") {
      const nextParams = new URLSearchParams(searchParams.toString());
      nextParams.delete("new");
      const qs = nextParams.toString();
      router.replace(qs ? `/sales?${qs}` : "/sales", { scroll: false });
    }
  };

  const handleStatusTabChange = (next: StatusFilter) => {
    setStatusFilter(next);
    setPage(1);

    const nextParams = new URLSearchParams(searchParams.toString());
    if (next === "ALL") {
      nextParams.delete("status");
    } else {
      nextParams.set("status", next);
    }
    const qs = nextParams.toString();
    router.replace(qs ? `/sales?${qs}` : "/sales", { scroll: false });
  };

  const handleTriggerInlinePop = (saleId: string) => {
    popTargetSaleIdRef.current = saleId;
    if (popInputRef.current) {
      popInputRef.current.value = "";
      popInputRef.current.click();
    }
  };

  const handleInlinePopFileSelected = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0] ?? null;
    const saleId = popTargetSaleIdRef.current;
    event.target.value = "";

    if (!file || !saleId) return;

    if (file.size > MAX_POP_BYTES) {
      showToast("Proof of Payment file must be 5 MB or smaller.", "error");
      return;
    }

    setUploadingSaleId(saleId);
    try {
      const formData = new FormData();
      formData.append("saleId", saleId);
      formData.append("file", file);

      const res = await uploadProofOfPayment(formData);
      if (res.error) {
        showToast(res.error, "error");
        return;
      }

      showToast("Proof of Payment uploaded — marked Paid", "success");
      await loadSales();
      router.refresh();
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : "Failed to upload PoP.",
        "error"
      );
    } finally {
      setUploadingSaleId(null);
      popTargetSaleIdRef.current = null;
    }
  };

  const handleDeleteSale = async (sale: Sale) => {
    const summary = summarizeSaleBooks(sale).primary;
    const isOrderLinked = Boolean(sale.order_id);

    const confirmed = await confirm({
      title: "Delete sale?",
      message: isOrderLinked
        ? `This sale (${summary} · ${formatRand(sale.total_amount)}) is linked to a Customer Order. Deleting it removes the sale record without changing shelf stock.`
        : `Deleting this sale (${summary} · ${formatRand(sale.total_amount)}) will permanently remove the record and restore the sold books back to shelf stock.`,
      confirmLabel: "Delete Sale",
      cancelLabel: "Keep Sale",
      destructive: true,
    });

    if (!confirmed) return;

    setDeletingSaleId(sale.id);
    try {
      const res = await deleteSale(sale.id);
      if (res.error) {
        showToast(res.error, "error");
        return;
      }

      showToast(
        isOrderLinked
          ? "Sale deleted (shelf stock unchanged)"
          : "Sale deleted and stock restored",
        "success"
      );
      await loadSales();
      router.refresh();
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : "Failed to delete sale.",
        "error"
      );
    } finally {
      setDeletingSaleId(null);
    }
  };

  const hasActiveFilters =
    statusFilter !== "ALL" ||
    paymentType !== "ALL" ||
    Boolean(debouncedSearch) ||
    Boolean(startDate) ||
    Boolean(endDate);

  const handleClearFilters = () => {
    setStatusFilter("ALL");
    setPaymentType("ALL");
    setSearchInput("");
    setDebouncedSearch("");
    setStartDate("");
    setEndDate("");
    setShowDateFilter(false);
    setPage(1);
    router.replace("/sales", { scroll: false });
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const rangeStart = totalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, totalCount);

  return (
    <div className={styles.page}>
      {/* Hidden shared file input for inline PoP uploads on Pending EFT rows */}
      <input
        ref={popInputRef}
        type="file"
        accept="image/*,.pdf"
        className={styles.hiddenInput}
        onChange={handleInlinePopFileSelected}
      />

      {/* ── Page Header ── */}
      <header className={styles.header}>
        <div className={styles.headerTitleGroup}>
          <h1 className={styles.title}>Sales</h1>
          <p className={styles.subtitle}>
            Record table sales and clear pending EFT proofs of payment
          </p>
        </div>

        <button
          type="button"
          className={styles.primaryBtn}
          onClick={() => setNewSaleOpen(true)}
        >
          <Plus size={18} strokeWidth={2.25} />
          <span>New Sale</span>
        </button>
      </header>

      {/* ── Filter Bar ── */}
      <section className={styles.filterCard} aria-label="Filter sales">
        <div className={styles.statusTabs} role="tablist" aria-label="Sale status">
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === "ALL"}
            className={`${styles.statusTab} ${
              statusFilter === "ALL" ? styles.statusTabActive : ""
            }`}
            onClick={() => handleStatusTabChange("ALL")}
          >
            <span>All</span>
            <span className={styles.tabCount}>{allCount}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === "PENDING"}
            className={`${styles.statusTab} ${
              statusFilter === "PENDING" ? styles.statusTabActive : ""
            }`}
            onClick={() => handleStatusTabChange("PENDING")}
          >
            <span>Pending EFT</span>
            <span
              className={`${styles.tabCount} ${
                pendingCount > 0 ? styles.tabCountPending : ""
              }`}
            >
              {pendingCount}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === "PAID"}
            className={`${styles.statusTab} ${
              statusFilter === "PAID" ? styles.statusTabActive : ""
            }`}
            onClick={() => handleStatusTabChange("PAID")}
          >
            <span>Paid</span>
            <span className={styles.tabCount}>{paidCount}</span>
          </button>
        </div>

        <div className={styles.controlsRow}>
          <div className={styles.searchWrap}>
            <Search
              size={16}
              strokeWidth={2}
              className={styles.searchIcon}
              aria-hidden="true"
            />
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Search customer, phone, book, or SKU…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            {searchInput && (
              <button
                type="button"
                className={styles.clearInputBtn}
                onClick={() => setSearchInput("")}
                aria-label="Clear search"
              >
                <X size={15} strokeWidth={2} />
              </button>
            )}
          </div>

          <div className={styles.secondaryControls}>
            <div className={styles.typeTrack} role="group" aria-label="Payment type">
              {(["ALL", "CASH", "EFT"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`${styles.typePill} ${
                    paymentType === type ? styles.typePillActive : ""
                  }`}
                  onClick={() => {
                    setPaymentType(type);
                    setPage(1);
                  }}
                >
                  {type === "ALL" ? "All" : type}
                </button>
              ))}
            </div>

            <button
              type="button"
              className={`${styles.dateToggleBtn} ${
                showDateFilter || startDate || endDate
                  ? styles.dateToggleBtnActive
                  : ""
              }`}
              onClick={() => setShowDateFilter((prev) => !prev)}
            >
              <Calendar size={15} strokeWidth={2} />
              <span>
                {startDate || endDate ? "Dates active" : "Date range"}
              </span>
            </button>
          </div>
        </div>

        {showDateFilter && (
          <div className={styles.dateRow}>
            <label className={styles.dateField}>
              <span className={styles.dateLabel}>From</span>
              <input
                type="date"
                className={styles.dateInput}
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label className={styles.dateField}>
              <span className={styles.dateLabel}>To</span>
              <input
                type="date"
                className={styles.dateInput}
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            {(startDate || endDate) && (
              <div className={styles.dateClearWrap}>
                <button
                  type="button"
                  className={styles.dateClearBtn}
                  onClick={() => {
                    setStartDate("");
                    setEndDate("");
                    setPage(1);
                  }}
                >
                  Clear dates
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* ── Sales List / Table / Empty States ── */}
      {loading && sales.length === 0 ? (
        <div className={styles.skeletonList} aria-label="Loading sales">
          <div className={styles.skeletonCard} />
          <div className={styles.skeletonCard} />
          <div className={styles.skeletonCard} />
        </div>
      ) : fetchError && sales.length === 0 ? (
        <EmptyState
          icon={<CreditCard size={24} strokeWidth={2} />}
          title="Could not load sales"
          hint={fetchError}
          actionLabel="Try Again"
          onAction={loadSales}
        />
      ) : sales.length === 0 ? (
        statusFilter === "PENDING" && !debouncedSearch && paymentType === "ALL" && !startDate && !endDate ? (
          <EmptyState
            icon={<CheckCircle2 size={24} strokeWidth={2} />}
            title="No pending EFTs"
            hint="Every EFT sale has its Proof of Payment uploaded and settled."
            actionLabel="View All Sales"
            onAction={() => handleStatusTabChange("ALL")}
          />
        ) : hasActiveFilters ? (
          <EmptyState
            icon={<Search size={24} strokeWidth={2} />}
            title="No matching sales"
            hint="Try adjusting your search text, payment method, or date range."
            actionLabel="Clear Filters"
            onAction={handleClearFilters}
          />
        ) : (
          <EmptyState
            icon={<CreditCard size={24} strokeWidth={2} />}
            title="No sales recorded yet"
            hint="Record your first cash or EFT book sale at the Sunday book table."
            actionLabel="New Sale"
            onAction={() => setNewSaleOpen(true)}
          />
        )
      ) : (
        <>
          {/* ── Mobile Card List (< 768px) ── */}
          <div className={styles.mobileList}>
            {sales.map((sale) => {
              const summary = summarizeSaleBooks(sale);
              const isPending = sale.payment_status === "PENDING";
              const isUploading = uploadingSaleId === sale.id;
              const isDeleting = deletingSaleId === sale.id;
              const customerName = sale.customers
                ? `${sale.customers.first_name} ${sale.customers.last_name}`.trim()
                : null;

              return (
                <article
                  key={sale.id}
                  className={`${styles.saleCard} ${
                    isPending ? styles.saleCardPending : ""
                  }`}
                >
                  <div className={styles.cardTop}>
                    <div className={styles.cardMain}>
                      <div className={styles.cardBooks}>{summary.primary}</div>
                      {summary.extra && (
                        <div className={styles.cardMoreBooks}>
                          {summary.extra}
                        </div>
                      )}
                    </div>
                    <span className={styles.cardAmount}>
                      {formatRand(sale.total_amount)}
                    </span>
                  </div>

                  <div className={styles.cardMeta}>
                    {customerName ? (
                      <span className={styles.customerLabel}>
                        {customerName}
                      </span>
                    ) : (
                      <span className={styles.walkInLabel}>Walk-in</span>
                    )}
                    {sale.customers?.phone_number && (
                      <span className={styles.monoPhone}>
                        {sale.customers.phone_number}
                      </span>
                    )}
                    <span className={styles.cardDate}>
                      {formatSaleDate(sale.created_at)}
                    </span>
                  </div>

                  {sale.admin_notes && (
                    <div className={styles.cardNotes}>{sale.admin_notes}</div>
                  )}

                  <div className={styles.cardDivider} />

                  <div className={styles.cardBottom}>
                    <div className={styles.badgeRow}>
                      <span className={styles.methodPill}>
                        {sale.payment_type}
                      </span>
                      <StatusPill
                        variant={isPending ? "pending" : "paid"}
                        size="sm"
                      >
                        {isPending ? "Pending EFT" : "Paid"}
                      </StatusPill>
                      {sale.order_id && (
                        <StatusPill
                          variant="requested"
                          size="sm"
                          icon={<Link2 size={12} strokeWidth={2.25} />}
                        >
                          Linked Order
                        </StatusPill>
                      )}
                    </div>

                    <div className={styles.cardActions}>
                      <div className={styles.cardPrimaryActions}>
                        {isPending && (
                          <button
                            type="button"
                            className={styles.uploadPopBtn}
                            onClick={() => handleTriggerInlinePop(sale.id)}
                            disabled={isUploading}
                          >
                            {isUploading ? (
                              <Loader2
                                size={15}
                                strokeWidth={2}
                                className={styles.spinner}
                              />
                            ) : (
                              <Upload size={15} strokeWidth={2} />
                            )}
                            <span>
                              {isUploading ? "Uploading…" : "Upload PoP"}
                            </span>
                          </button>
                        )}

                        {sale.pop_file_url && (
                          <a
                            href={sale.pop_file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.viewPopLink}
                          >
                            <ExternalLink size={13} strokeWidth={2} />
                            <span>View PoP</span>
                          </a>
                        )}
                      </div>

                      <div className={styles.cardIconActions}>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          onClick={() => setEditingSale(sale)}
                          aria-label="Edit sale"
                        >
                          <Pencil size={16} strokeWidth={2} />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                          onClick={() => handleDeleteSale(sale)}
                          disabled={isDeleting}
                          aria-label="Delete sale"
                        >
                          {isDeleting ? (
                            <Loader2
                              size={16}
                              strokeWidth={2}
                              className={styles.spinner}
                            />
                          ) : (
                            <Trash2 size={16} strokeWidth={2} />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* ── Desktop Table (>= 768px) ── */}
          <div className={styles.desktopTableCard}>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Books</th>
                    <th>Customer</th>
                    <th>Date</th>
                    <th>Payment</th>
                    <th className={styles.colRight}>Total</th>
                    <th className={styles.colRight}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((sale) => {
                    const summary = summarizeSaleBooks(sale);
                    const isPending = sale.payment_status === "PENDING";
                    const isUploading = uploadingSaleId === sale.id;
                    const isDeleting = deletingSaleId === sale.id;
                    const customerName = sale.customers
                      ? `${sale.customers.first_name} ${sale.customers.last_name}`.trim()
                      : null;

                    return (
                      <tr
                        key={sale.id}
                        className={
                          isPending ? styles.tableRowPending : undefined
                        }
                      >
                        <td>
                          <div className={styles.tableBookTitle}>
                            {summary.primary}
                          </div>
                          {(summary.extra || sale.order_id || sale.admin_notes) && (
                            <div className={styles.tableBookSub}>
                              {summary.extra && <span>{summary.extra}</span>}
                              {sale.order_id && (
                                <StatusPill
                                  variant="requested"
                                  size="sm"
                                  icon={<Link2 size={11} strokeWidth={2.25} />}
                                >
                                  Linked Order
                                </StatusPill>
                              )}
                              {sale.admin_notes && (
                                <span>· {sale.admin_notes}</span>
                              )}
                            </div>
                          )}
                        </td>

                        <td>
                          <div className={styles.tableCustomer}>
                            {customerName ? (
                              <span className={styles.customerLabel}>
                                {customerName}
                              </span>
                            ) : (
                              <span className={styles.walkInLabel}>
                                Walk-in
                              </span>
                            )}
                            {sale.customers?.phone_number && (
                              <span className={styles.monoPhone}>
                                {sale.customers.phone_number}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className={styles.tableDate}>
                          {formatSaleDate(sale.created_at)}
                        </td>

                        <td>
                          <div className={styles.tablePaymentCell}>
                            <span className={styles.methodPill}>
                              {sale.payment_type}
                            </span>
                            <StatusPill
                              variant={isPending ? "pending" : "paid"}
                              size="sm"
                            >
                              {isPending ? "Pending EFT" : "Paid"}
                            </StatusPill>
                            {sale.pop_file_url && (
                              <a
                                href={sale.pop_file_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={styles.viewPopLink}
                              >
                                <ExternalLink size={12} strokeWidth={2} />
                                <span>PoP</span>
                              </a>
                            )}
                          </div>
                        </td>

                        <td className={`${styles.colRight} ${styles.tableTotal}`}>
                          {formatRand(sale.total_amount)}
                        </td>

                        <td className={styles.colRight}>
                          <div className={styles.tableActions}>
                            {isPending && (
                              <button
                                type="button"
                                className={styles.tableUploadBtn}
                                onClick={() => handleTriggerInlinePop(sale.id)}
                                disabled={isUploading}
                              >
                                {isUploading ? (
                                  <Loader2
                                    size={13}
                                    strokeWidth={2}
                                    className={styles.spinner}
                                  />
                                ) : (
                                  <Upload size={13} strokeWidth={2} />
                                )}
                                <span>
                                  {isUploading ? "Uploading…" : "Upload PoP"}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              className={styles.tableIconBtn}
                              onClick={() => setEditingSale(sale)}
                              aria-label="Edit sale"
                              title="Edit sale"
                            >
                              <Pencil size={15} strokeWidth={2} />
                            </button>
                            <button
                              type="button"
                              className={`${styles.tableIconBtn} ${styles.tableIconBtnDanger}`}
                              onClick={() => handleDeleteSale(sale)}
                              disabled={isDeleting}
                              aria-label="Delete sale"
                              title="Delete sale"
                            >
                              {isDeleting ? (
                                <Loader2
                                  size={15}
                                  strokeWidth={2}
                                  className={styles.spinner}
                                />
                              ) : (
                                <Trash2 size={15} strokeWidth={2} />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* ── Pagination ── */}
          {totalCount > PAGE_SIZE && (
            <nav className={styles.pagination} aria-label="Sales pagination">
              <span className={styles.paginationInfo}>
                Showing {rangeStart}–{rangeEnd} of {totalCount} sales (Page{" "}
                {page} of {totalPages})
              </span>

              <div className={styles.paginationBtns}>
                <button
                  type="button"
                  className={styles.pageBtn}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1 || loading}
                >
                  <ChevronLeft size={16} strokeWidth={2} />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  className={styles.pageBtn}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages || loading}
                >
                  <span>Next</span>
                  <ChevronRight size={16} strokeWidth={2} />
                </button>
              </div>
            </nav>
          )}
        </>
      )}

      {/* ── Modals ── */}
      <NewSaleModal
        open={newSaleOpen}
        onClose={handleCloseNewModal}
        onSaleRecorded={() => {
          setPage(1);
          loadSales();
          router.refresh();
        }}
      />

      <EditSaleModal
        sale={editingSale}
        onClose={() => setEditingSale(null)}
        onSaleUpdated={() => {
          loadSales();
          router.refresh();
        }}
      />
    </div>
  );
}

export default SalesPageClient;
