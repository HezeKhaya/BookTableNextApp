"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Banknote, Building2, Minus, Plus, Link2, Loader2 } from "lucide-react";
import { Sale } from "@/types/database.types";
import {
  updateSaleDetails,
  EditableSaleItemInput,
} from "@/app/actions/sales";
import { Modal } from "@/components/ui/Modal";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/ToastContext";
import styles from "./EditSaleModal.module.css";

interface EditableRow extends EditableSaleItemInput {
  title: string;
}

export interface EditSaleModalProps {
  sale: Sale | null;
  onClose: () => void;
  onSaleUpdated: () => void;
}

function formatRand(amount: number): string {
  const num = Number(amount) || 0;
  return `R ${num.toLocaleString("en-ZA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-ZA", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function EditSaleModal({
  sale,
  onClose,
  onSaleUpdated,
}: EditSaleModalProps) {
  const { showToast } = useToast();
  const [paymentType, setPaymentType] = useState<"CASH" | "EFT">("CASH");
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!sale) return;
    setPaymentType(sale.payment_type);
    setRows(
      (sale.sale_items || []).map((item) => ({
        id: item.id,
        book_id: item.book_id,
        quantity: item.quantity,
        price_at_sale: Number(item.price_at_sale) || 0,
        title: item.books?.title || "Book",
      }))
    );
    setErrorMsg(null);
  }, [sale]);

  const updatedTotal = useMemo(
    () => rows.reduce((sum, item) => sum + item.price_at_sale * item.quantity, 0),
    [rows]
  );

  const activeUnits = useMemo(
    () => rows.reduce((sum, item) => sum + item.quantity, 0),
    [rows]
  );

  const willBePaid =
    paymentType === "CASH" || Boolean(sale?.pop_file_url);

  const handleStep = (itemId: string, delta: number) => {
    setErrorMsg(null);
    setRows((prev) =>
      prev.map((row) =>
        row.id === itemId
          ? { ...row, quantity: Math.max(0, row.quantity + delta) }
          : row
      )
    );
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!sale) return;

    if (activeUnits <= 0) {
      setErrorMsg(
        "A sale must keep at least 1 book. To cancel the entire sale, use Delete instead."
      );
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const payload: EditableSaleItemInput[] = rows.map(
        ({ id, book_id, quantity, price_at_sale }) => ({
          id,
          book_id,
          quantity,
          price_at_sale,
        })
      );

      const res = await updateSaleDetails(sale.id, paymentType, payload);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }

      showToast("Sale details updated", "success");
      onSaleUpdated();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to update sale."
      );
    } finally {
      setSaving(false);
    }
  };

  const customerLabel = sale?.customers
    ? `${sale.customers.first_name} ${sale.customers.last_name}`.trim()
    : "Walk-in";

  return (
    <Modal
      open={Boolean(sale)}
      onClose={() => {
        if (!saving) onClose();
      }}
      title="Edit Sale"
      subtitle="Adjust payment method or book quantities"
      maxWidth={500}
      disableBackdropClose={saving}
      footer={
        <div className={styles.footerActions}>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="edit-sale-form"
            className={styles.saveBtn}
            disabled={saving || activeUnits <= 0}
          >
            {saving && (
              <Loader2 size={16} strokeWidth={2} className={styles.spinner} />
            )}
            <span>{saving ? "Saving…" : `Save · ${formatRand(updatedTotal)}`}</span>
          </button>
        </div>
      }
    >
      {sale && (
        <form id="edit-sale-form" className={styles.form} onSubmit={handleSave}>
          <div className={styles.metaBanner}>
            <div className={styles.metaTop}>
              <span className={styles.customerName}>{customerLabel}</span>
              <StatusPill variant={willBePaid ? "paid" : "pending"} size="sm">
                {willBePaid ? "Paid" : "Pending EFT"}
              </StatusPill>
            </div>
            <div className={styles.metaSub}>
              {sale.customers?.phone_number && (
                <span className={styles.phone}>
                  {sale.customers.phone_number}
                </span>
              )}
              <span>{formatDate(sale.created_at)}</span>
            </div>
          </div>

          {sale.order_id && (
            <div className={styles.orderNotice}>
              <Link2 size={15} strokeWidth={2} />
              <span>
                Linked to a Customer Order — editing quantities here will not
                modify shelf stock.
              </span>
            </div>
          )}

          {/* ── Payment Method ── */}
          <div className={styles.section}>
            <span className={styles.label}>Payment Method</span>
            <div
              className={styles.segmented}
              role="radiogroup"
              aria-label="Payment method"
            >
              <button
                type="button"
                role="radio"
                aria-checked={paymentType === "CASH"}
                className={`${styles.segmentBtn} ${
                  paymentType === "CASH" ? styles.segmentBtnActive : ""
                }`}
                onClick={() => setPaymentType("CASH")}
              >
                <Banknote size={17} strokeWidth={2} />
                <span>CASH</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={paymentType === "EFT"}
                className={`${styles.segmentBtn} ${
                  paymentType === "EFT" ? styles.segmentBtnActive : ""
                }`}
                onClick={() => setPaymentType("EFT")}
              >
                <Building2 size={17} strokeWidth={2} />
                <span>EFT</span>
              </button>
            </div>

            <div
              className={
                willBePaid ? styles.statusHintPaid : styles.statusHintPending
              }
            >
              {paymentType === "CASH"
                ? "Cash sales are marked Paid immediately."
                : sale.pop_file_url
                ? "Proof of Payment is on file — this EFT sale remains Paid."
                : "No Proof of Payment on file yet — saving as EFT marks this sale Pending EFT until PoP is uploaded."}
            </div>
          </div>

          {/* ── Line Items ── */}
          <div className={styles.section}>
            <span className={styles.label}>Line Items</span>
            <div className={styles.itemsList}>
              {rows.map((row) => {
                const removed = row.quantity === 0;
                return (
                  <div
                    key={row.id}
                    className={`${styles.itemWell} ${
                      removed ? styles.itemWellRemoved : ""
                    }`}
                  >
                    <div className={styles.itemInfo}>
                      <div className={styles.itemTitle}>{row.title}</div>
                      <div className={styles.itemSub}>
                        {removed ? (
                          <span className={styles.removedTag}>
                            Will be removed from sale
                          </span>
                        ) : (
                          <>
                            {formatRand(row.price_at_sale)} each · Line{" "}
                            {formatRand(row.price_at_sale * row.quantity)}
                          </>
                        )}
                      </div>
                    </div>

                    <div
                      className={styles.stepper}
                      aria-label={`Quantity for ${row.title}`}
                    >
                      <button
                        type="button"
                        className={styles.stepperBtn}
                        onClick={() => handleStep(row.id, -1)}
                        disabled={row.quantity <= 0}
                        aria-label={`Decrease quantity for ${row.title}`}
                      >
                        <Minus size={15} strokeWidth={2.25} />
                      </button>
                      <span className={styles.stepperQty}>{row.quantity}</span>
                      <button
                        type="button"
                        className={styles.stepperBtn}
                        onClick={() => handleStep(row.id, 1)}
                        aria-label={`Increase quantity for ${row.title}`}
                      >
                        <Plus size={15} strokeWidth={2.25} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className={styles.totalRow}>
            <span>Updated Total</span>
            <span className={styles.totalValue}>
              {formatRand(updatedTotal)}
            </span>
          </div>

          {errorMsg && (
            <div className={styles.errorBanner} role="alert">
              {errorMsg}
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}

export default EditSaleModal;
