"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CreditCard,
  FileText,
  ExternalLink,
  Undo2,
  PackagePlus,
  Trash2,
  StickyNote,
  Loader2,
  CheckCircle2,
  Clock,
  Banknote,
} from "lucide-react";
import { Order } from "@/types/database.types";
import { StatusPill } from "@/components/ui/StatusPill";
import {
  formatInvoiceDate,
  formatInvoiceRef,
  formatOrderDate,
  formatRand,
} from "./formatters";
import styles from "./OrderCard.module.css";

export interface OrderCardProps {
  order: Order;
  busyAction: string | null;
  onMarkReady: (order: Order) => void;
  onCollectAndPay: (order: Order) => void;
  onLinkInvoice: (order: Order) => void;
  onRevertToRequested: (order: Order) => void;
  onMoveToStock: (order: Order) => void;
  onDelete: (order: Order) => void;
}

export function OrderCard({
  order,
  busyAction,
  onMarkReady,
  onCollectAndPay,
  onLinkInvoice,
  onRevertToRequested,
  onMoveToStock,
  onDelete,
}: OrderCardProps) {
  const isBusy = busyAction !== null;
  const customerName = order.customers
    ? `${order.customers.first_name} ${order.customers.last_name}`.trim()
    : "Unnamed Customer";
  const customerPhone = order.customers?.phone_number || "";
  const { relative, formatted } = formatOrderDate(order.created_at);
  const items = order.order_items ?? [];

  const statusMeta =
    order.status === "REQUESTED"
      ? { variant: "requested" as const, label: "Requested" }
      : order.status === "READY"
      ? { variant: "ready" as const, label: "Ready" }
      : { variant: "collected" as const, label: "Collected" };

  // Linked invoice details (modern invoice relation or legacy invoice_file_url)
  const linkedInvoiceUrl =
    order.invoices?.file_url || order.invoice_file_url || null;
  const linkedInvoiceLabel = order.invoices
    ? `${order.invoices.supplier_name} · ${formatInvoiceDate(
        order.invoices.invoice_date
      )}`
    : order.invoice_file_url
    ? "Supplier Invoice"
    : null;
  const linkedInvoiceRef = order.invoices
    ? formatInvoiceRef(order.invoices.id)
    : null;

  const linkedSale = order.linked_sale ?? null;
  const isCollectedPendingEft =
    order.status === "COLLECTED" && linkedSale?.payment_status === "PENDING";

  return (
    <article className={styles.card}>
      <div className={styles.cardBody}>
        {/* Header */}
        <div className={styles.cardHeader}>
          <div className={styles.customerBlock}>
            <h3 className={styles.customerName}>{customerName}</h3>
            <div className={styles.metaRow}>
              {customerPhone && (
                <span className={styles.phone}>{customerPhone}</span>
              )}
              {customerPhone && relative && (
                <span className={styles.metaDot} aria-hidden="true">
                  ·
                </span>
              )}
              {relative && (
                <time dateTime={order.created_at} title={formatted}>
                  {relative}
                </time>
              )}
            </div>
          </div>

          <div className={styles.headerRight}>
            <span className={styles.totalAmount}>
              {formatRand(order.total_amount)}
            </span>
            <StatusPill variant={statusMeta.variant} size="sm">
              {statusMeta.label}
            </StatusPill>
          </div>
        </div>

        {/* Book list inside recessed --bg-surface-alt 16px well */}
        <div className={styles.booksWell}>
          {items.length === 0 ? (
            <span className={styles.emptyBooks}>No books listed on order.</span>
          ) : (
            items.map((item) => (
              <div key={item.id} className={styles.bookRow}>
                <div className={styles.bookInfo}>
                  <div className={styles.bookTitleLine}>
                    <span className={styles.qtyBadge}>{item.quantity} ×</span>
                    <span>{item.books?.title || "Book"}</span>
                  </div>
                  {(item.books?.author || item.books?.sku_number) && (
                    <div className={styles.bookAuthor}>
                      {item.books?.author && <span>{item.books.author}</span>}
                      {item.books?.author && item.books?.sku_number && (
                        <span aria-hidden="true">·</span>
                      )}
                      {item.books?.sku_number && (
                        <span className={styles.bookSku}>
                          {item.books.sku_number}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <span className={styles.bookUnitPrice}>
                  {formatRand(item.price)}
                </span>
              </div>
            ))
          )}
        </div>

        {/* Optional Notes */}
        {order.notes && (
          <div className={styles.notesBox}>
            <StickyNote
              size={14}
              strokeWidth={2}
              className={styles.notesIcon}
              aria-hidden="true"
            />
            <span>{order.notes}</span>
          </div>
        )}

        {/* Linked Invoice & Linked Sale Pills */}
        {(linkedInvoiceLabel || (order.status === "COLLECTED" && linkedSale)) && (
          <div className={styles.pillsStrip}>
            {linkedInvoiceLabel &&
              (linkedInvoiceUrl ? (
                <a
                  href={linkedInvoiceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${styles.invoicePill} ${styles.invoicePillLink}`}
                  title="Open supplier invoice"
                >
                  <FileText size={13} strokeWidth={2} />
                  <span>{linkedInvoiceLabel}</span>
                  {linkedInvoiceRef && (
                    <span className={styles.invoiceRefText}>
                      ({linkedInvoiceRef})
                    </span>
                  )}
                  <ExternalLink size={12} strokeWidth={2} />
                </a>
              ) : (
                <span className={styles.invoicePill}>
                  <FileText size={13} strokeWidth={2} />
                  <span>{linkedInvoiceLabel}</span>
                  {linkedInvoiceRef && (
                    <span className={styles.invoiceRefText}>
                      ({linkedInvoiceRef})
                    </span>
                  )}
                </span>
              ))}

            {order.status === "COLLECTED" && linkedSale && (
              <>
                <StatusPill
                  variant={
                    linkedSale.payment_status === "PAID" ? "paid" : "pending"
                  }
                  size="sm"
                  icon={
                    linkedSale.payment_status === "PAID" ? (
                      <CheckCircle2 size={12} strokeWidth={2.25} />
                    ) : (
                      <Clock size={12} strokeWidth={2.25} />
                    )
                  }
                >
                  {linkedSale.payment_status === "PAID"
                    ? `Paid · ${linkedSale.payment_type}`
                    : linkedSale.payment_type === "EFT"
                    ? "Pending EFT"
                    : `Pending · ${linkedSale.payment_type}`}
                </StatusPill>

                {isCollectedPendingEft && (
                  <Link
                    href="/sales?status=PENDING"
                    className={styles.pendingFollowupLink}
                  >
                    <span>Upload PoP in Sales</span>
                    <ArrowRight size={12} strokeWidth={2.25} />
                  </Link>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className={styles.actionsFooter}>
        {order.status === "REQUESTED" && (
          <>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => onMarkReady(order)}
              disabled={isBusy}
            >
              {busyAction === "markReady" ? (
                <>
                  <Loader2
                    size={16}
                    strokeWidth={2}
                    className={styles.spinner}
                  />
                  <span>Marking Ready…</span>
                </>
              ) : (
                <>
                  <span>Mark Ready</span>
                  <ArrowRight size={16} strokeWidth={2.25} />
                </>
              )}
            </button>

            <div className={styles.secondaryRow}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => onLinkInvoice(order)}
                disabled={isBusy}
              >
                <FileText size={14} strokeWidth={2} />
                <span>
                  {order.invoice_id ? "Change Invoice" : "Link Invoice"}
                </span>
              </button>

              <button
                type="button"
                className={`${styles.secondaryBtn} ${styles.dangerBtn}`}
                onClick={() => onDelete(order)}
                disabled={isBusy}
              >
                {busyAction === "delete" ? (
                  <Loader2
                    size={14}
                    strokeWidth={2}
                    className={styles.spinner}
                  />
                ) : (
                  <Trash2 size={14} strokeWidth={2} />
                )}
                <span>Delete</span>
              </button>
            </div>
          </>
        )}

        {order.status === "READY" && (
          <>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => onCollectAndPay(order)}
              disabled={isBusy}
            >
              <CreditCard size={16} strokeWidth={2} />
              <span>Collect &amp; Pay</span>
            </button>

            <div className={styles.secondaryRow}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => onLinkInvoice(order)}
                disabled={isBusy}
              >
                <FileText size={14} strokeWidth={2} />
                <span>
                  {order.invoice_id ? "Change Invoice" : "Link Invoice"}
                </span>
              </button>

              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => onRevertToRequested(order)}
                disabled={isBusy}
              >
                {busyAction === "revert" ? (
                  <Loader2
                    size={14}
                    strokeWidth={2}
                    className={styles.spinner}
                  />
                ) : (
                  <Undo2 size={14} strokeWidth={2} />
                )}
                <span>Revert to Requested</span>
              </button>

              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => onMoveToStock(order)}
                disabled={isBusy}
              >
                {busyAction === "moveToStock" ? (
                  <Loader2
                    size={14}
                    strokeWidth={2}
                    className={styles.spinner}
                  />
                ) : (
                  <PackagePlus size={14} strokeWidth={2} />
                )}
                <span>Move to Stock</span>
              </button>

              <button
                type="button"
                className={`${styles.secondaryBtn} ${styles.dangerBtn}`}
                onClick={() => onDelete(order)}
                disabled={isBusy}
              >
                {busyAction === "delete" ? (
                  <Loader2
                    size={14}
                    strokeWidth={2}
                    className={styles.spinner}
                  />
                ) : (
                  <Trash2 size={14} strokeWidth={2} />
                )}
                <span>Delete</span>
              </button>
            </div>
          </>
        )}

        {order.status === "COLLECTED" && (
          <div className={styles.secondaryRow}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => onLinkInvoice(order)}
              disabled={isBusy}
            >
              <FileText size={14} strokeWidth={2} />
              <span>
                {order.invoice_id ? "Change Invoice" : "Link Invoice"}
              </span>
            </button>

            {linkedInvoiceUrl && (
              <a
                href={linkedInvoiceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.secondaryBtn}
              >
                <ExternalLink size={14} strokeWidth={2} />
                <span>View Invoice</span>
              </a>
            )}

            {linkedSale?.pop_file_url && (
              <a
                href={linkedSale.pop_file_url}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.secondaryBtn}
              >
                <Banknote size={14} strokeWidth={2} />
                <span>View PoP</span>
              </a>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export default OrderCard;
