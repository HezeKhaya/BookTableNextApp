"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Banknote,
  CreditCard,
  Upload,
  FileText,
  X,
  CheckCircle2,
  Clock,
  Loader2,
} from "lucide-react";
import { Order } from "@/types/database.types";
import { collectAndPayOrder } from "@/app/actions/orders";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastContext";
import { formatRand } from "./formatters";
import styles from "./CollectAndPayModal.module.css";

const MAX_POP_BYTES = 5 * 1024 * 1024; // 5MB

export interface CollectAndPayModalProps {
  order: Order | null;
  onClose: () => void;
  onCompleted: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function CollectAndPayModal({
  order,
  onClose,
  onCompleted,
}: CollectAndPayModalProps) {
  const { showToast } = useToast();
  const [paymentType, setPaymentType] = useState<"CASH" | "EFT">("CASH");
  const [popFile, setPopFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!order) return;
    setPaymentType("CASH");
    setPopFile(null);
    setError(null);
  }, [order]);

  useEffect(() => {
    if (!popFile || !popFile.type.startsWith("image/")) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(popFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [popFile]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) return;

    if (file.size > MAX_POP_BYTES) {
      setError("Proof of Payment must be 5 MB or smaller.");
      event.target.value = "";
      return;
    }

    setPopFile(file);
  };

  const clearFile = () => {
    setPopFile(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async () => {
    if (!order) return;
    setSubmitting(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("orderId", order.id);
      formData.append("paymentType", paymentType);
      if (paymentType === "EFT" && popFile) {
        formData.append("popFile", popFile);
      }

      const res = await collectAndPayOrder(formData);
      if (res.error) {
        setError(res.error);
        showToast(res.error, "error");
        return;
      }

      if (res.paymentStatus === "PENDING") {
        showToast("Order collected · Sale saved as Pending EFT", "info");
      } else {
        showToast("Order collected and marked Paid", "success");
      }

      onCompleted();
      onClose();
    } catch {
      const msg = "Failed to complete order collection.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const customerName = order?.customers
    ? `${order.customers.first_name} ${order.customers.last_name}`.trim()
    : "Customer";
  const customerPhone = order?.customers?.phone_number ?? "";
  const items = order?.order_items ?? [];
  const totalFormatted = formatRand(order?.total_amount ?? 0);

  const ctaLabel =
    paymentType === "CASH"
      ? `Complete Cash Collection · ${totalFormatted}`
      : popFile
      ? `Complete Paid EFT · ${totalFormatted}`
      : `Mark Collected (Pending EFT) · ${totalFormatted}`;

  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      title="Collect & Pay"
      subtitle="Hand over books and record the linked sale without affecting shelf stock."
      maxWidth={480}
      disableBackdropClose={submitting}
      footer={
        <div className={styles.footerStack}>
          <button
            type="button"
            className={styles.submitBtn}
            onClick={handleSubmit}
            disabled={submitting}
          >
            {submitting ? (
              <>
                <Loader2 size={18} strokeWidth={2} className={styles.spinner} />
                <span>Completing…</span>
              </>
            ) : (
              <span>{ctaLabel}</span>
            )}
          </button>
        </div>
      }
    >
      <div className={styles.container}>
        {/* Order summary */}
        <div className={styles.summaryWell}>
          <div className={styles.summaryCustomer}>
            <span className={styles.customerName}>{customerName}</span>
            {customerPhone && (
              <span className={styles.customerPhone}>{customerPhone}</span>
            )}
          </div>

          <div className={styles.summaryBooks}>
            {items.map((item) => (
              <div key={item.id} className={styles.bookLine}>
                <span className={styles.bookTitle}>
                  <span className={styles.bookQty}>{item.quantity} ×</span>
                  {item.books?.title || "Book"}
                </span>
                <span className={styles.bookLineTotal}>
                  {formatRand(item.price * item.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className={styles.summaryTotalRow}>
            <span className={styles.totalLabel}>Total Due</span>
            <span className={styles.totalAmount}>{totalFormatted}</span>
          </div>
        </div>

        {/* Payment Method Toggle */}
        <div className={styles.section}>
          <span className={styles.sectionLabel}>Payment Method</span>
          <div
            className={styles.segmented}
            role="radiogroup"
            aria-label="Payment method"
          >
            <button
              type="button"
              role="radio"
              aria-checked={paymentType === "CASH"}
              className={`${styles.segBtn} ${
                paymentType === "CASH" ? styles.segBtnActive : ""
              }`}
              onClick={() => {
                setPaymentType("CASH");
                setError(null);
              }}
              disabled={submitting}
            >
              <Banknote size={17} strokeWidth={2} />
              <span>CASH</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={paymentType === "EFT"}
              className={`${styles.segBtn} ${
                paymentType === "EFT" ? styles.segBtnActive : ""
              }`}
              onClick={() => {
                setPaymentType("EFT");
                setError(null);
              }}
              disabled={submitting}
            >
              <CreditCard size={17} strokeWidth={2} />
              <span>EFT</span>
            </button>
          </div>
        </div>

        {/* EFT PoP Upload Dropzone */}
        {paymentType === "EFT" ? (
          <div className={styles.section}>
            <span className={styles.sectionLabel}>
              Proof of Payment (optional now)
            </span>

            {popFile ? (
              <div className={styles.fileCard}>
                <div className={styles.fileCardLeft}>
                  {previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewUrl}
                      alt="Proof of payment preview"
                      className={styles.fileThumb}
                    />
                  ) : (
                    <span className={styles.fileIconBox} aria-hidden="true">
                      <FileText size={20} strokeWidth={2} />
                    </span>
                  )}
                  <div className={styles.fileMeta}>
                    <div className={styles.fileName}>{popFile.name}</div>
                    <div className={styles.fileSize}>
                      {formatFileSize(popFile.size)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.removeFileBtn}
                  onClick={clearFile}
                  aria-label="Remove attached file"
                  disabled={submitting}
                >
                  <X size={16} strokeWidth={2} />
                </button>
              </div>
            ) : (
              <label className={styles.dropzone}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.pdf"
                  className={styles.fileInput}
                  onChange={handleFileChange}
                  disabled={submitting}
                />
                <span className={styles.dropIcon} aria-hidden="true">
                  <Upload size={18} strokeWidth={2} />
                </span>
                <span className={styles.dropTitle}>
                  Tap to attach Proof of Payment
                </span>
                <span className={styles.dropHint}>
                  Photo or PDF · Max 5 MB
                </span>
              </label>
            )}

            <div
              className={`${styles.helperBanner} ${
                popFile ? styles.helperPaid : styles.helperPending
              }`}
            >
              {popFile ? (
                <>
                  <CheckCircle2
                    size={16}
                    strokeWidth={2}
                    className={styles.helperIcon}
                  />
                  <span>
                    Proof of Payment attached — this order will be marked{" "}
                    <strong>Collected</strong> and the linked sale marked{" "}
                    <strong>Paid</strong> immediately.
                  </span>
                </>
              ) : (
                <>
                  <Clock
                    size={16}
                    strokeWidth={2}
                    className={styles.helperIcon}
                  />
                  <span>
                    Attaching Proof of Payment marks the sale{" "}
                    <strong>Paid</strong> immediately. Skipping marks the order{" "}
                    <strong>Collected</strong> and creates a{" "}
                    <strong>Pending EFT</strong> sale for follow-up in Sales.
                  </span>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className={`${styles.helperBanner} ${styles.helperPaid}`}>
            <CheckCircle2
              size={16}
              strokeWidth={2}
              className={styles.helperIcon}
            />
            <span>
              Cash received — marks the order <strong>Collected</strong> and
              records a <strong>Paid</strong> cash sale immediately.
            </span>
          </div>
        )}

        {error && <div className={styles.errorBox}>{error}</div>}
      </div>
    </Modal>
  );
}

export default CollectAndPayModal;
