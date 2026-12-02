"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Search,
  FileText,
  ExternalLink,
  Check,
  Unlink,
  Upload,
  Loader2,
} from "lucide-react";
import { Invoice, Order } from "@/types/database.types";
import { getInvoices } from "@/app/actions/invoices";
import { linkInvoiceToOrder } from "@/app/actions/orders";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastContext";
import {
  formatInvoiceDate,
  formatInvoiceRef,
  formatRand,
} from "./formatters";
import styles from "./LinkInvoiceModal.module.css";

export interface LinkInvoiceModalProps {
  order: Order | null;
  onClose: () => void;
  onUpdated: () => void;
}

export function LinkInvoiceModal({
  order,
  onClose,
  onUpdated,
}: LinkInvoiceModalProps) {
  const { showToast } = useToast();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;

    let active = true;
    setLoading(true);
    setError(null);
    setQuery("");

    getInvoices()
      .then((res) => {
        if (!active) return;
        if (res.error) {
          setError(res.error);
        } else {
          setInvoices(res.invoices ?? []);
        }
      })
      .catch(() => {
        if (active) setError("Could not load supplier invoices.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [order]);

  const filteredInvoices = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return invoices;
    return invoices.filter((inv) => {
      const ref = formatInvoiceRef(inv.id).toLowerCase();
      return (
        inv.supplier_name.toLowerCase().includes(trimmed) ||
        inv.invoice_date.toLowerCase().includes(trimmed) ||
        ref.includes(trimmed)
      );
    });
  }, [invoices, query]);

  const handleLink = async (invoiceId: string | null) => {
    if (!order) return;
    setSavingId(invoiceId ?? "__unlink__");
    setError(null);
    try {
      const res = await linkInvoiceToOrder(order.id, invoiceId);
      if (res.error) {
        setError(res.error);
        showToast(res.error, "error");
        return;
      }

      showToast(
        invoiceId ? "Invoice linked to order" : "Invoice unlinked from order",
        "success"
      );
      onUpdated();
      onClose();
    } catch {
      const msg = "Failed to update invoice link.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      setSavingId(null);
    }
  };

  const customerLabel = order?.customers
    ? `${order.customers.first_name} ${order.customers.last_name}`.trim()
    : "Customer order";

  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      title="Link Supplier Invoice"
      subtitle={`Attach an existing supplier invoice to ${customerLabel}'s order.`}
      maxWidth={500}
      footer={
        <div className={styles.footerRow}>
          <Link href="/invoices?new=1" className={styles.uploadShortcut}>
            <Upload size={15} strokeWidth={2} />
            <span>Upload New Invoice</span>
          </Link>
          <button
            type="button"
            className={styles.closeFooterBtn}
            onClick={onClose}
            disabled={savingId !== null}
          >
            Close
          </button>
        </div>
      }
    >
      <div className={styles.container}>
        {order?.invoice_id && (
          <div className={styles.currentBanner}>
            <div className={styles.currentInfo}>
              <span className={styles.currentLabel}>Currently Linked</span>
              <span className={styles.currentMeta}>
                {order.invoices?.supplier_name || "Supplier Invoice"}
              </span>
              <span className={styles.currentSub}>
                <span className="font-mono">
                  {formatInvoiceRef(order.invoice_id)}
                </span>
                {order.invoices?.invoice_date
                  ? ` · ${formatInvoiceDate(order.invoices.invoice_date)}`
                  : ""}
                {order.invoices?.amount !== undefined
                  ? ` · ${formatRand(order.invoices.amount)}`
                  : ""}
              </span>
            </div>
            <button
              type="button"
              className={styles.unlinkBtn}
              onClick={() => handleLink(null)}
              disabled={savingId !== null}
            >
              {savingId === "__unlink__" ? (
                <Loader2 size={14} strokeWidth={2} className={styles.spinner} />
              ) : (
                <Unlink size={14} strokeWidth={2} />
              )}
              <span>Unlink</span>
            </button>
          </div>
        )}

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
            placeholder="Filter by supplier, date, or ref…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {error && <div className={styles.errorBox}>{error}</div>}

        {loading ? (
          <div className={styles.loadingState}>
            <Loader2 size={22} strokeWidth={2} className={styles.spinner} />
            <span>Loading supplier invoices…</span>
          </div>
        ) : filteredInvoices.length === 0 ? (
          <div className={styles.emptyBox}>
            <FileText size={22} strokeWidth={1.8} />
            <span>
              {invoices.length === 0
                ? "No supplier invoices uploaded yet."
                : "No invoices match your search."}
            </span>
          </div>
        ) : (
          <div className={styles.list}>
            {filteredInvoices.map((inv) => {
              const isLinked = order?.invoice_id === inv.id;
              const isBusy = savingId === inv.id;
              const linkedCount = inv.linked_orders_count ?? 0;

              return (
                <div
                  key={inv.id}
                  className={`${styles.invoiceRow} ${
                    isLinked ? styles.invoiceRowLinked : ""
                  }`}
                >
                  <div className={styles.invoiceMain}>
                    <div className={styles.invoiceTopLine}>
                      <span className={styles.supplierName}>
                        {inv.supplier_name}
                      </span>
                      <span className={styles.invoiceRef}>
                        {formatInvoiceRef(inv.id)}
                      </span>
                    </div>

                    <div className={styles.invoiceMeta}>
                      <span>{formatInvoiceDate(inv.invoice_date)}</span>
                      <span>·</span>
                      <span className={styles.amount}>
                        {formatRand(inv.amount)}
                      </span>
                      {linkedCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="tabular-nums">
                            {linkedCount}{" "}
                            {linkedCount === 1 ? "order" : "orders"}
                          </span>
                        </>
                      )}
                      {inv.file_url && (
                        <>
                          <span>·</span>
                          <a
                            href={inv.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.fileLink}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span>Open</span>
                            <ExternalLink size={12} strokeWidth={2} />
                          </a>
                        </>
                      )}
                    </div>
                  </div>

                  {isLinked ? (
                    <span className={styles.linkedBadge}>
                      <Check size={14} strokeWidth={2.5} />
                      <span>Linked</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={styles.selectBtn}
                      onClick={() => handleLink(inv.id)}
                      disabled={savingId !== null}
                    >
                      {isBusy ? (
                        <Loader2
                          size={14}
                          strokeWidth={2}
                          className={styles.spinner}
                        />
                      ) : (
                        <span>Link</span>
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}

export default LinkInvoiceModal;
