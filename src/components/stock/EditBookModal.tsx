"use client";

import React, { useState, useEffect } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useToast, useConfirm } from "@/components/ui/ToastContext";
import { Book } from "@/types/database.types";
import { updateBook, deleteBook } from "@/app/actions/book";
import styles from "./Stock.module.css";

interface EditBookModalProps {
  book: Book | null;
  onClose: () => void;
  onBookUpdated: (book: Book) => void;
  onBookDeleted: (bookId: number) => void;
}

const SUPPLIER_PRESETS = ["GOOD NEIGHBOURS", "PRIVATE"] as const;

export function EditBookModal({
  book,
  onClose,
  onBookUpdated,
  onBookDeleted,
}: EditBookModalProps) {
  const { showToast } = useToast();
  const confirm = useConfirm();

  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [price, setPrice] = useState("");
  const [retail, setRetail] = useState("");
  const [qtyInStock, setQtyInStock] = useState("");
  const [skuNumber, setSkuNumber] = useState("");
  const [supplier, setSupplier] = useState("");
  const [category, setCategory] = useState("");

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (book) {
      setTitle(book.title ?? "");
      setAuthor(book.author ?? "");
      setPrice(String(book.price ?? 0));
      setRetail(String(book.retail ?? book.price ?? 0));
      setQtyInStock(String(book.qty_in_stock ?? 0));
      setSkuNumber(book.sku_number ?? "");
      setSupplier(book.supplier ?? "");
      setCategory(book.category ?? "");
      setFormError(null);
      setSaving(false);
      setDeleting(false);
    }
  }, [book]);

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!book) return;

    setFormError(null);

    const trimmedTitle = title.trim();
    const trimmedAuthor = author.trim();
    const trimmedSku = skuNumber.trim();
    const parsedPrice = Number(price);
    const parsedRetail = retail.trim() === "" ? parsedPrice : Number(retail);
    const parsedQty = Number(qtyInStock);

    if (!trimmedTitle) {
      setFormError("Book title cannot be empty.");
      return;
    }
    if (!trimmedAuthor) {
      setFormError("Author name is required.");
      return;
    }
    if (!trimmedSku) {
      setFormError("SKU number cannot be empty.");
      return;
    }
    if (price.trim() === "" || Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setFormError("Enter a valid selling price (R 0 or more).");
      return;
    }
    if (Number.isNaN(parsedRetail) || parsedRetail < 0) {
      setFormError("Retail price must be R 0 or more.");
      return;
    }
    if (
      qtyInStock.trim() === "" ||
      !Number.isInteger(parsedQty) ||
      parsedQty < 0
    ) {
      setFormError("Quantity in stock must be a whole number of 0 or more.");
      return;
    }

    setSaving(true);
    try {
      const res = await updateBook(book.id, {
        title: trimmedTitle,
        author: trimmedAuthor,
        price: parsedPrice,
        retail: parsedRetail,
        qty_in_stock: parsedQty,
        sku_number: trimmedSku,
        supplier: supplier.trim() || "Manual",
        category: category.trim() || "Uncategorized",
      });

      if (res.error || !res.book) {
        const msg = res.error || "Failed to update book.";
        setFormError(msg);
        showToast(msg, "error");
        return;
      }

      showToast("Book details updated", "success");
      onBookUpdated(res.book);
      onClose();
    } catch (err) {
      console.error("Error updating book:", err);
      setFormError("An unexpected error occurred while saving.");
      showToast("Failed to update book", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!book) return;

    const confirmed = await confirm({
      title: "Delete Book",
      message: `Remove "${book.title}" from your stock inventory? Existing sales and orders keep their historical records, but this book will no longer appear in stock.`,
      confirmLabel: "Delete Book",
      cancelLabel: "Keep Book",
      destructive: true,
    });

    if (!confirmed) return;

    setDeleting(true);
    setFormError(null);

    try {
      const res = await deleteBook(book.id);
      if (res.error) {
        setFormError(res.error);
        showToast(res.error, "error");
        return;
      }

      showToast(`Deleted "${book.title}"`, "success");
      onBookDeleted(book.id);
      onClose();
    } catch (err) {
      console.error("Error deleting book:", err);
      setFormError("Failed to delete book.");
      showToast("Failed to delete book", "error");
    } finally {
      setDeleting(false);
    }
  };

  const busy = saving || deleting;

  return (
    <Modal
      open={book !== null}
      onClose={onClose}
      title="Edit Book"
      subtitle={book ? `SKU: ${book.sku_number || book.code}` : undefined}
      maxWidth={520}
      footer={
        <div className={styles.modalFooterSplit}>
          <button
            type="button"
            className={styles.dangerSoftBtn}
            onClick={handleDelete}
            disabled={busy}
          >
            {deleting ? (
              <>
                <Loader2 size={15} strokeWidth={2} className={styles.spin} />
                <span>Deleting…</span>
              </>
            ) : (
              <>
                <Trash2 size={15} strokeWidth={2} />
                <span>Delete Book</span>
              </>
            )}
          </button>

          <div className={styles.modalFooterRight}>
            <button
              type="button"
              className={styles.softBtn}
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => handleSave()}
              disabled={busy}
            >
              {saving ? (
                <>
                  <Loader2 size={16} strokeWidth={2} className={styles.spin} />
                  <span>Saving…</span>
                </>
              ) : (
                <span>Save Changes</span>
              )}
            </button>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSave} className={styles.formStack}>
        {formError && (
          <div className={styles.formError} role="alert">
            {formError}
          </div>
        )}

        <div className={styles.field}>
          <label htmlFor="edit-book-title" className={styles.label}>
            Title<span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="edit-book-title"
            type="text"
            className={styles.input}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="edit-book-author" className={styles.label}>
            Author<span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="edit-book-author"
            type="text"
            className={styles.input}
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            required
          />
        </div>

        <div className={styles.formGrid}>
          <div className={styles.field}>
            <label htmlFor="edit-book-price" className={styles.label}>
              Selling Price (R)<span className={styles.requiredMark}>*</span>
            </label>
            <input
              id="edit-book-price"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              className={`${styles.input} ${styles.inputNum}`}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="edit-book-retail" className={styles.label}>
              Retail Price (R)
            </label>
            <input
              id="edit-book-retail"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              className={`${styles.input} ${styles.inputNum}`}
              value={retail}
              onChange={(e) => setRetail(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.formGrid}>
          <div className={styles.field}>
            <label htmlFor="edit-book-qty" className={styles.label}>
              Quantity in Stock<span className={styles.requiredMark}>*</span>
            </label>
            <input
              id="edit-book-qty"
              type="number"
              inputMode="numeric"
              step="1"
              min="0"
              className={`${styles.input} ${styles.inputNum}`}
              value={qtyInStock}
              onChange={(e) => setQtyInStock(e.target.value)}
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="edit-book-sku" className={styles.label}>
              SKU / ISBN<span className={styles.requiredMark}>*</span>
            </label>
            <input
              id="edit-book-sku"
              type="text"
              className={`${styles.input} ${styles.inputMono}`}
              value={skuNumber}
              onChange={(e) => setSkuNumber(e.target.value)}
              required
            />
          </div>
        </div>

        <div className={styles.field}>
          <label htmlFor="edit-book-supplier" className={styles.label}>
            Supplier
          </label>
          <div className={styles.supplierPresets}>
            {SUPPLIER_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`${styles.presetChip} ${
                  supplier.toUpperCase() === preset
                    ? styles.presetChipActive
                    : ""
                }`}
                onClick={() => setSupplier(preset)}
              >
                {preset}
              </button>
            ))}
          </div>
          <input
            id="edit-book-supplier"
            type="text"
            className={styles.input}
            value={supplier}
            onChange={(e) => setSupplier(e.target.value)}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="edit-book-category" className={styles.label}>
            Category
          </label>
          <input
            id="edit-book-category"
            type="text"
            className={styles.input}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />
        </div>
      </form>
    </Modal>
  );
}

export default EditBookModal;
