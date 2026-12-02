"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Upload,
  FileCheck2,
  X,
  ChevronDown,
  ChevronUp,
  Link2,
  Loader2,
} from "lucide-react";
import { Order } from "@/types/database.types";
import { uploadInvoice } from "@/app/actions/invoices";
import { getOrders } from "@/app/actions/orders";
import { Modal } from "@/components/ui/Modal";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/ToastContext";
import styles from "./UploadInvoiceModal.module.css";

const MAX_INVOICE_BYTES = 5 * 1024 * 1024;

type SupplierPreset = "GOOD NEIGHBOURS" | "PRIVATE" | "OTHER";

export interface UploadInvoiceModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: () => void;
}

function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatRand(amount: number): string {
  const num = Number(amount) || 0;
  return `R ${num.toLocaleString("en-ZA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function summarizeOrderBooks(order: Order): string {
  const items = order.order_items || [];
  if (items.length === 0) return "Customer order";
  const parts = items.map(
    (item) => `${item.quantity}× ${item.books?.title || "Book"}`
  );
  if (parts.length <= 2) return parts.join(", ");
  return `${parts.slice(0, 2).join(", ")} + ${parts.length - 2} more`;
}

export function UploadInvoiceModal({
  open,
  onClose,
  onUploaded,
}: UploadInvoiceModalProps) {
  const { showToast } = useToast();

  const [supplierPreset, setSupplierPreset] =
    useState<SupplierPreset>("GOOD NEIGHBOURS");
  const [customSupplier, setCustomSupplier] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(getTodayDateString);
  const [amount, setAmount] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);

  // Batch order linking state
  const [unlinkedOrders, setUnlinkedOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [linkSectionOpen, setLinkSectionOpen] = useState(false);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;

    setSupplierPreset("GOOD NEIGHBOURS");
    setCustomSupplier("");
    setInvoiceDate(getTodayDateString());
    setAmount("");
    setFile(null);
    setDragging(false);
    setSelectedOrderIds([]);
    setLinkSectionOpen(false);
    setErrorMsg(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }

    let active = true;
    setLoadingOrders(true);
    getOrders("ALL")
      .then((res) => {
        if (!active) return;
        const eligible = (res.orders || []).filter(
          (o) => !o.invoice_id && o.status !== "COLLECTED"
        );
        setUnlinkedOrders(eligible);
      })
      .catch((err) => {
        console.error("Failed to fetch unlinked orders:", err);
        if (active) setUnlinkedOrders([]);
      })
      .finally(() => {
        if (active) setLoadingOrders(false);
      });

    return () => {
      active = false;
    };
  }, [open]);

  const acceptFile = (incoming: File | null) => {
    if (!incoming) return;
    if (incoming.size > MAX_INVOICE_BYTES) {
      const msg = "Invoice file must be 5 MB or smaller.";
      setErrorMsg(msg);
      showToast(msg, "error");
      return;
    }
    setErrorMsg(null);
    setFile(incoming);
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    acceptFile(selected);
    event.target.value = "";
  };

  const handleDrop = (event: React.DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files?.[0] ?? null;
    acceptFile(dropped);
  };

  const toggleOrderSelection = (orderId: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId)
        ? prev.filter((id) => id !== orderId)
        : [...prev, orderId]
    );
  };

  const handleToggleSelectAll = () => {
    if (selectedOrderIds.length === unlinkedOrders.length) {
      setSelectedOrderIds([]);
    } else {
      setSelectedOrderIds(unlinkedOrders.map((o) => o.id));
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);

    const resolvedSupplier =
      supplierPreset === "OTHER" ? customSupplier.trim() : supplierPreset;

    if (!resolvedSupplier) {
      setErrorMsg("Please enter a supplier name.");
      return;
    }

    if (!invoiceDate) {
      setErrorMsg("Please select an invoice date.");
      return;
    }

    const parsedAmount = parseFloat(amount);
    if (Number.isNaN(parsedAmount) || parsedAmount < 0) {
      setErrorMsg("Please enter a valid invoice amount in Rand.");
      return;
    }

    if (!file) {
      setErrorMsg("Please attach the invoice PDF or photo.");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("supplierName", resolvedSupplier);
      formData.append("invoiceDate", invoiceDate);
      formData.append("amount", String(parsedAmount));
      if (selectedOrderIds.length > 0) {
        formData.append("orderIds", JSON.stringify(selectedOrderIds));
      }

      const res = await uploadInvoice(formData);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }

      showToast(
        selectedOrderIds.length > 0
          ? `Invoice uploaded & linked to ${selectedOrderIds.length} ${
              selectedOrderIds.length === 1 ? "order" : "orders"
            }`
          : "Supplier invoice uploaded",
        "success"
      );
      onUploaded();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to upload invoice."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const ctaLabel =
    selectedOrderIds.length > 0
      ? `Upload & Link ${selectedOrderIds.length} ${
          selectedOrderIds.length === 1 ? "Order" : "Orders"
        }`
      : "Upload Invoice";

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Upload Supplier Invoice"
      subtitle="Log a supplier invoice PDF or photo and optionally link customer orders"
      maxWidth={540}
      disableBackdropClose={submitting}
      footer={
        <button
          type="submit"
          form="upload-invoice-form"
          className={styles.submitBtn}
          disabled={submitting}
        >
          {submitting && (
            <Loader2 size={17} strokeWidth={2} className={styles.spinner} />
          )}
          <span>{submitting ? "Uploading…" : ctaLabel}</span>
        </button>
      }
    >
      <form
        id="upload-invoice-form"
        className={styles.form}
        onSubmit={handleSubmit}
      >
        {/* ── Supplier Selector ── */}
        <div className={styles.section}>
          <span className={styles.label}>Supplier</span>
          <div
            className={styles.supplierGroup}
            role="radiogroup"
            aria-label="Supplier"
          >
            {(
              [
                { value: "GOOD NEIGHBOURS", label: "Good Neighbours" },
                { value: "PRIVATE", label: "Private" },
                { value: "OTHER", label: "Other" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={supplierPreset === opt.value}
                className={`${styles.supplierBtn} ${
                  supplierPreset === opt.value ? styles.supplierBtnActive : ""
                }`}
                onClick={() => {
                  setSupplierPreset(opt.value);
                  setErrorMsg(null);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {supplierPreset === "OTHER" && (
            <input
              type="text"
              className={styles.input}
              placeholder="Enter supplier name (e.g. Christian Art)"
              value={customSupplier}
              onChange={(e) => setCustomSupplier(e.target.value)}
              required
            />
          )}
        </div>

        {/* ── Date & Total Amount ── */}
        <div className={styles.twoCol}>
          <div className={styles.section}>
            <label htmlFor="invoice-date-input" className={styles.label}>
              Invoice Date
            </label>
            <input
              id="invoice-date-input"
              type="date"
              className={styles.input}
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              required
            />
          </div>

          <div className={styles.section}>
            <label htmlFor="invoice-amount-input" className={styles.label}>
              Total Amount (ZAR)
            </label>
            <div className={styles.amountWrap}>
              <span className={styles.currencyPrefix} aria-hidden="true">
                R
              </span>
              <input
                id="invoice-amount-input"
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                className={`${styles.input} ${styles.amountInput}`}
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
          </div>
        </div>

        {/* ── File Dropzone ── */}
        <div className={styles.section}>
          <div className={styles.labelRow}>
            <span className={styles.label}>Invoice File</span>
            <span className={styles.labelMeta}>PDF or image, up to 5 MB</span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/*,.pdf"
            className={styles.hiddenInput}
            onChange={handleFileChange}
          />

          {file ? (
            <div className={styles.fileCard}>
              <div className={styles.fileLeft}>
                <span className={styles.fileIcon} aria-hidden="true">
                  <FileCheck2 size={18} strokeWidth={2} />
                </span>
                <div className={styles.fileMeta}>
                  <div className={styles.fileName}>{file.name}</div>
                  <div className={styles.fileSize}>
                    {formatFileSize(file.size)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className={styles.clearFileBtn}
                onClick={() => setFile(null)}
                aria-label="Remove selected invoice file"
              >
                <X size={16} strokeWidth={2} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={`${styles.dropzone} ${
                dragging ? styles.dropzoneDragging : ""
              }`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
            >
              <span className={styles.dropIcon} aria-hidden="true">
                <Upload size={20} strokeWidth={2} />
              </span>
              <span className={styles.dropText}>
                <span className={styles.dropTitle}>
                  Tap to choose or drop invoice file
                </span>
                <span className={styles.dropSub}>
                  PDF or photo of paper invoice · up to 5 MB
                </span>
              </span>
            </button>
          )}
        </div>

        {/* ── Collapsible Optional Batch Order Linking ── */}
        <div className={styles.linkCard}>
          <button
            type="button"
            className={styles.linkToggle}
            onClick={() => setLinkSectionOpen((prev) => !prev)}
            aria-expanded={linkSectionOpen}
          >
            <div className={styles.linkToggleLeft}>
              <span className={styles.linkToggleIcon} aria-hidden="true">
                <Link2 size={16} strokeWidth={2} />
              </span>
              <div>
                <div className={styles.linkToggleTitle}>
                  Link Customer Orders (Optional)
                </div>
                <div className={styles.linkToggleSub}>
                  Attach this batch invoice to unlinked Requested or Ready orders
                </div>
              </div>
            </div>

            <div className={styles.linkToggleRight}>
              {selectedOrderIds.length > 0 ? (
                <span className={styles.selectedBadge}>
                  {selectedOrderIds.length} selected
                </span>
              ) : (
                <span className={styles.unlinkedCountBadge}>
                  {loadingOrders ? "…" : `${unlinkedOrders.length} open`}
                </span>
              )}
              {linkSectionOpen ? (
                <ChevronUp size={18} strokeWidth={2} />
              ) : (
                <ChevronDown size={18} strokeWidth={2} />
              )}
            </div>
          </button>

          {linkSectionOpen && (
            <div className={styles.linkBody}>
              {loadingOrders ? (
                <div className={styles.ordersEmpty}>
                  Loading unlinked customer orders…
                </div>
              ) : unlinkedOrders.length === 0 ? (
                <div className={styles.ordersEmpty}>
                  No unlinked Requested or Ready customer orders right now.
                </div>
              ) : (
                <>
                  <div className={styles.linkBodyHeader}>
                    <span className="tabular-nums">
                      {unlinkedOrders.length} unlinked{" "}
                      {unlinkedOrders.length === 1 ? "order" : "orders"}
                    </span>
                    {unlinkedOrders.length > 1 && (
                      <button
                        type="button"
                        className={styles.selectAllBtn}
                        onClick={handleToggleSelectAll}
                      >
                        {selectedOrderIds.length === unlinkedOrders.length
                          ? "Clear all"
                          : "Select all"}
                      </button>
                    )}
                  </div>

                  <div className={styles.ordersChecklist}>
                    {unlinkedOrders.map((order) => {
                      const checked = selectedOrderIds.includes(order.id);
                      const customerName = order.customers
                        ? `${order.customers.first_name} ${order.customers.last_name}`.trim()
                        : "Customer";

                      return (
                        <label
                          key={order.id}
                          className={`${styles.orderRow} ${
                            checked ? styles.orderRowSelected : ""
                          }`}
                        >
                          <input
                            type="checkbox"
                            className={styles.checkbox}
                            checked={checked}
                            onChange={() => toggleOrderSelection(order.id)}
                          />
                          <div className={styles.orderRowMain}>
                            <div className={styles.orderRowTop}>
                              <span className={styles.orderCustomer}>
                                {customerName}
                              </span>
                              <span className={styles.orderAmount}>
                                {formatRand(order.total_amount)}
                              </span>
                            </div>
                            <div className={styles.orderBooks}>
                              {summarizeOrderBooks(order)}
                            </div>
                            <div className={styles.orderMeta}>
                              <StatusPill
                                variant={
                                  order.status === "READY"
                                    ? "ready"
                                    : "requested"
                                }
                                size="sm"
                              >
                                {order.status === "READY"
                                  ? "Ready"
                                  : "Requested"}
                              </StatusPill>
                              {order.customers?.phone_number && (
                                <span className={styles.monoPhone}>
                                  {order.customers.phone_number}
                                </span>
                              )}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {errorMsg && (
          <div className={styles.errorBanner} role="alert">
            {errorMsg}
          </div>
        )}
      </form>
    </Modal>
  );
}

export default UploadInvoiceModal;
