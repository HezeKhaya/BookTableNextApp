"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Plus,
  Search,
  X,
  FileText,
  ExternalLink,
  Trash2,
  Link2,
  Loader2,
} from "lucide-react";
import { Invoice } from "@/types/database.types";
import { getInvoices, deleteInvoice } from "@/app/actions/invoices";
import { StatusPill, StatusPillVariant } from "@/components/ui/StatusPill";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast, useConfirm } from "@/components/ui/ToastContext";
import { UploadInvoiceModal } from "./UploadInvoiceModal";
import styles from "./InvoicesPageClient.module.css";

type SupplierFilter = "ALL" | "GOOD NEIGHBOURS" | "PRIVATE" | "OTHER";

function formatRand(amount: number): string {
  const num = Number(amount) || 0;
  return `R ${num.toLocaleString("en-ZA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatInvoiceDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString("en-ZA", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatInvoiceRef(invoice: Invoice): string {
  const yearMatch = invoice.invoice_date?.slice(0, 4);
  const year = yearMatch && /^\d{4}$/.test(yearMatch) ? yearMatch : "INV";
  const shortId = invoice.id.replace(/-/g, "").slice(0, 4).toUpperCase();
  return `INV-${year}-${shortId}`;
}

function getSupplierBadgeVariant(supplierName: string): StatusPillVariant {
  const upper = supplierName.trim().toUpperCase();
  if (upper === "GOOD NEIGHBOURS") return "primary";
  if (upper === "PRIVATE") return "requested";
  return "neutral";
}

function normalizeSupplierBucket(supplierName: string): SupplierFilter {
  const upper = supplierName.trim().toUpperCase();
  if (upper === "GOOD NEIGHBOURS") return "GOOD NEIGHBOURS";
  if (upper === "PRIVATE") return "PRIVATE";
  return "OTHER";
}

export function InvoicesPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const confirm = useConfirm();

  const newParam = searchParams.get("new");

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [supplierFilter, setSupplierFilter] = useState<SupplierFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [uploadModalOpen, setUploadModalOpen] = useState(() => newParam === "1");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (newParam === "1") {
      setUploadModalOpen(true);
    }
  }, [newParam]);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res = await getInvoices();
      if (res.error) {
        setFetchError(res.error);
      }
      setInvoices(res.invoices);
    } catch (err) {
      console.error("Failed to fetch invoices:", err);
      setFetchError("Could not load supplier invoices.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const handleCloseUploadModal = () => {
    setUploadModalOpen(false);
    if (searchParams.get("new") === "1") {
      const nextParams = new URLSearchParams(searchParams.toString());
      nextParams.delete("new");
      const qs = nextParams.toString();
      router.replace(qs ? `/invoices?${qs}` : "/invoices", { scroll: false });
    }
  };

  const handleDelete = async (invoice: Invoice) => {
    const linkedCount = invoice.linked_orders_count ?? 0;
    const confirmed = await confirm({
      title: "Delete supplier invoice?",
      message:
        linkedCount > 0
          ? `This will permanently delete the ${invoice.supplier_name} invoice (${formatRand(
              invoice.amount
            )}) and its uploaded file. ${linkedCount} linked ${
              linkedCount === 1 ? "order" : "orders"
            } will remain intact with the invoice unlinked.`
          : `This will permanently delete the ${invoice.supplier_name} invoice (${formatRand(
              invoice.amount
            )}) and remove the file from storage.`,
      confirmLabel: "Delete Invoice",
      cancelLabel: "Keep Invoice",
      destructive: true,
    });

    if (!confirmed) return;

    setDeletingId(invoice.id);
    try {
      const res = await deleteInvoice(
        invoice.id,
        invoice.storage_path || invoice.file_url
      );
      if (res.error) {
        showToast(res.error, "error");
        return;
      }

      showToast("Invoice deleted", "success");
      await loadInvoices();
      router.refresh();
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : "Failed to delete invoice.",
        "error"
      );
    } finally {
      setDeletingId(null);
    }
  };

  const counts = useMemo(() => {
    let gn = 0;
    let priv = 0;
    let other = 0;
    for (const inv of invoices) {
      const bucket = normalizeSupplierBucket(inv.supplier_name);
      if (bucket === "GOOD NEIGHBOURS") gn++;
      else if (bucket === "PRIVATE") priv++;
      else other++;
    }
    return { all: invoices.length, gn, priv, other };
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (
        supplierFilter !== "ALL" &&
        normalizeSupplierBucket(inv.supplier_name) !== supplierFilter
      ) {
        return false;
      }
      if (!q) return true;
      const ref = formatInvoiceRef(inv).toLowerCase();
      const dateFormatted = formatInvoiceDate(inv.invoice_date).toLowerCase();
      return (
        inv.supplier_name.toLowerCase().includes(q) ||
        inv.invoice_date.toLowerCase().includes(q) ||
        dateFormatted.includes(q) ||
        ref.includes(q) ||
        String(inv.amount).includes(q)
      );
    });
  }, [invoices, supplierFilter, searchQuery]);

  const filteredTotal = useMemo(
    () =>
      filteredInvoices.reduce((sum, inv) => sum + (Number(inv.amount) || 0), 0),
    [filteredInvoices]
  );

  return (
    <div className={styles.page}>
      {/* ── Page Header ── */}
      <header className={styles.header}>
        <div className={styles.headerTitleGroup}>
          <h1 className={styles.title}>Invoices</h1>
          <p className={styles.subtitle}>
            Central log of supplier invoices and linked customer orders
          </p>
        </div>

        <button
          type="button"
          className={styles.primaryBtn}
          onClick={() => setUploadModalOpen(true)}
        >
          <Plus size={18} strokeWidth={2.25} />
          <span>Upload Invoice</span>
        </button>
      </header>

      {/* ── Filter & Summary Bar ── */}
      {invoices.length > 0 && (
        <section className={styles.toolbar} aria-label="Filter invoices">
          <div className={styles.filterRow} role="tablist" aria-label="Supplier filter">
            {(
              [
                { key: "ALL", label: `All (${counts.all})` },
                { key: "GOOD NEIGHBOURS", label: `Good Neighbours (${counts.gn})` },
                { key: "PRIVATE", label: `Private (${counts.priv})` },
                ...(counts.other > 0
                  ? [{ key: "OTHER" as const, label: `Other (${counts.other})` }]
                  : []),
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={supplierFilter === tab.key}
                className={`${styles.filterPill} ${
                  supplierFilter === tab.key ? styles.filterPillActive : ""
                }`}
                onClick={() => setSupplierFilter(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className={styles.searchAndSummary}>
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
                placeholder="Search supplier, date, or ref…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className={styles.clearBtn}
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear invoice search"
                >
                  <X size={15} strokeWidth={2} />
                </button>
              )}
            </div>

            <div className={styles.summaryPill}>
              <span>
                {filteredInvoices.length}{" "}
                {filteredInvoices.length === 1 ? "invoice" : "invoices"}
              </span>
              <span className={styles.summaryAmount}>
                {formatRand(filteredTotal)}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* ── Invoice List / Table / Empty States ── */}
      {loading && invoices.length === 0 ? (
        <div className={styles.skeletonList} aria-label="Loading invoices">
          <div className={styles.skeletonCard} />
          <div className={styles.skeletonCard} />
          <div className={styles.skeletonCard} />
        </div>
      ) : fetchError && invoices.length === 0 ? (
        <EmptyState
          icon={<FileText size={24} strokeWidth={2} />}
          title="Could not load invoices"
          hint={fetchError}
          actionLabel="Try Again"
          onAction={loadInvoices}
        />
      ) : invoices.length === 0 ? (
        <EmptyState
          icon={<FileText size={24} strokeWidth={2} />}
          title="No supplier invoices yet"
          hint="Upload a PDF or photo of a supplier invoice and optionally link customer orders in one step."
          actionLabel="Upload Invoice"
          onAction={() => setUploadModalOpen(true)}
        />
      ) : filteredInvoices.length === 0 ? (
        <EmptyState
          icon={<Search size={24} strokeWidth={2} />}
          title="No matching invoices"
          hint="Try clearing your supplier filter or search term."
          actionLabel="Clear Filters"
          onAction={() => {
            setSupplierFilter("ALL");
            setSearchQuery("");
          }}
        />
      ) : (
        <>
          {/* ── Mobile Card List (< 768px) ── */}
          <div className={styles.mobileList}>
            {filteredInvoices.map((invoice) => {
              const linkedCount = invoice.linked_orders_count ?? 0;
              const isDeleting = deletingId === invoice.id;

              return (
                <article key={invoice.id} className={styles.invoiceCard}>
                  <div className={styles.cardTop}>
                    <div className={styles.cardLeft}>
                      <StatusPill
                        variant={getSupplierBadgeVariant(invoice.supplier_name)}
                        size="sm"
                      >
                        {invoice.supplier_name}
                      </StatusPill>
                      <div className={styles.cardMetaRow}>
                        <span className={styles.cardDate}>
                          {formatInvoiceDate(invoice.invoice_date)}
                        </span>
                        <span className={styles.invoiceRef}>
                          {formatInvoiceRef(invoice)}
                        </span>
                      </div>
                    </div>

                    <span className={styles.cardAmount}>
                      {formatRand(invoice.amount)}
                    </span>
                  </div>

                  {linkedCount > 0 && (
                    <div>
                      <StatusPill
                        variant="paid"
                        size="sm"
                        icon={<Link2 size={12} strokeWidth={2.25} />}
                      >
                        <span className="tabular-nums">
                          {linkedCount} linked{" "}
                          {linkedCount === 1 ? "order" : "orders"}
                        </span>
                      </StatusPill>
                    </div>
                  )}

                  <div className={styles.cardDivider} />

                  <div className={styles.cardActions}>
                    <a
                      href={invoice.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.openFileBtn}
                    >
                      <ExternalLink size={15} strokeWidth={2} />
                      <span>Open file</span>
                    </a>

                    <button
                      type="button"
                      className={styles.deleteIconBtn}
                      onClick={() => handleDelete(invoice)}
                      disabled={isDeleting}
                      aria-label={`Delete ${invoice.supplier_name} invoice`}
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
                    <th>Supplier</th>
                    <th>Invoice Date</th>
                    <th>Linked Orders</th>
                    <th className={styles.colRight}>Amount</th>
                    <th className={styles.colRight}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map((invoice) => {
                    const linkedCount = invoice.linked_orders_count ?? 0;
                    const isDeleting = deletingId === invoice.id;

                    return (
                      <tr key={invoice.id}>
                        <td>
                          <div className={styles.supplierCell}>
                            <StatusPill
                              variant={getSupplierBadgeVariant(
                                invoice.supplier_name
                              )}
                              size="sm"
                            >
                              {invoice.supplier_name}
                            </StatusPill>
                            <span className={styles.invoiceRef}>
                              {formatInvoiceRef(invoice)}
                            </span>
                          </div>
                        </td>

                        <td className={styles.tableDate}>
                          {formatInvoiceDate(invoice.invoice_date)}
                        </td>

                        <td>
                          {linkedCount > 0 ? (
                            <StatusPill
                              variant="paid"
                              size="sm"
                              icon={<Link2 size={12} strokeWidth={2.25} />}
                            >
                              <span className="tabular-nums">
                                {linkedCount} linked{" "}
                                {linkedCount === 1 ? "order" : "orders"}
                              </span>
                            </StatusPill>
                          ) : (
                            <span className={styles.tableMuted}>None</span>
                          )}
                        </td>

                        <td className={`${styles.colRight} ${styles.tableAmount}`}>
                          {formatRand(invoice.amount)}
                        </td>

                        <td className={styles.colRight}>
                          <div className={styles.tableActions}>
                            <a
                              href={invoice.file_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={styles.tableOpenBtn}
                            >
                              <ExternalLink size={13} strokeWidth={2} />
                              <span>Open file</span>
                            </a>

                            <button
                              type="button"
                              className={styles.tableDeleteBtn}
                              onClick={() => handleDelete(invoice)}
                              disabled={isDeleting}
                              aria-label={`Delete ${invoice.supplier_name} invoice`}
                              title="Delete invoice"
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
        </>
      )}

      {/* ── Upload Invoice Modal ── */}
      <UploadInvoiceModal
        open={uploadModalOpen}
        onClose={handleCloseUploadModal}
        onUploaded={() => {
          loadInvoices();
          router.refresh();
        }}
      />
    </div>
  );
}

export default InvoicesPageClient;
