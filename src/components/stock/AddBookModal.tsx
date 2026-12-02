"use client";

import React, { useState, useEffect } from "react";
import {
  Sparkles,
  PenLine,
  Search,
  Loader2,
  Library,
  CheckCircle2,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastContext";
import { Book, SupplierBookDto } from "@/types/database.types";
import { createBook } from "@/app/actions/book";
import { fetchBookDetailsFromSupplier } from "@/app/actions/orders";
import styles from "./Stock.module.css";

interface AddBookModalProps {
  open: boolean;
  onClose: () => void;
  onBookCreated: (book: Book) => void;
}

type AddMode = "autofill" | "manual";

interface NormalizedSupplierBook {
  title: string;
  author: string;
  price: number;
  retail: number;
  discount: number;
  sku: string;
  code: string;
  supplier: string;
  category: string;
  publisher: string;
  imageUrl: string | null;
  cover: string;
  mass: number;
  extendedTitle: string | null;
}

const SUPPLIER_PRESETS = ["GOOD NEIGHBOURS", "PRIVATE"] as const;

function normalizeSupplierDto(dto: SupplierBookDto): NormalizedSupplierBook {
  const title = (dto.title ?? dto.Title ?? "").trim();
  const author = (dto.author ?? dto.Author ?? "").trim();
  const rawPrice = dto.price ?? dto.Price ?? 0;
  const rawRetail = dto.retail ?? dto.Retail ?? rawPrice;
  const rawDiscount = dto.discount ?? dto.Discount ?? 0;
  const barcode = String(dto.barcode ?? dto.Barcode ?? "").trim();
  const code = String(dto.code ?? dto.Code ?? "").trim();
  const supplier = (dto.supplier ?? dto.Supplier ?? "GOOD NEIGHBOURS").trim();
  const category = (dto.category ?? dto.Category ?? "Uncategorized").trim();
  const publisher = (dto.publisher ?? dto.Publisher ?? "").trim();
  const imageUrl = (dto.imageUrl ?? dto.ImageUrl ?? "").trim() || null;
  const cover = (dto.cover ?? dto.Cover ?? "Paperback").trim();
  const mass = Number(dto.mass ?? dto.Mass ?? 0) || 0;
  const extendedTitle = (dto.extendedTitle ?? dto.ExtendedTitle ?? null) || null;

  return {
    title,
    author,
    price: Number(rawPrice) || 0,
    retail: Number(rawRetail) || Number(rawPrice) || 0,
    discount: Number(rawDiscount) || 0,
    sku: barcode || code,
    code: code || barcode,
    supplier: supplier || "GOOD NEIGHBOURS",
    category: category || "Uncategorized",
    publisher,
    imageUrl,
    cover,
    mass,
    extendedTitle,
  };
}

function formatRand(amount: number): string {
  const num = Number(amount) || 0;
  return `R ${num.toLocaleString("en-ZA", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function AddBookModal({
  open,
  onClose,
  onBookCreated,
}: AddBookModalProps) {
  const { showToast } = useToast();

  const [mode, setMode] = useState<AddMode>("autofill");
  const [identifier, setIdentifier] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [autofilledBook, setAutofilledBook] =
    useState<NormalizedSupplierBook | null>(null);

  // Shared editable fields
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [price, setPrice] = useState("");
  const [retail, setRetail] = useState("");
  const [qtyInStock, setQtyInStock] = useState("1");
  const [skuNumber, setSkuNumber] = useState("");
  const [supplier, setSupplier] = useState("GOOD NEIGHBOURS");
  const [category, setCategory] = useState("");

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Reset form cleanly whenever the modal opens
  useEffect(() => {
    if (open) {
      setMode("autofill");
      setIdentifier("");
      setLookingUp(false);
      setLookupError(null);
      setAutofilledBook(null);
      setTitle("");
      setAuthor("");
      setPrice("");
      setRetail("");
      setQtyInStock("1");
      setSkuNumber("");
      setSupplier("GOOD NEIGHBOURS");
      setCategory("");
      setSaving(false);
      setFormError(null);
    }
  }, [open]);

  const handleModeSwitch = (nextMode: AddMode) => {
    setMode(nextMode);
    setFormError(null);
    setLookupError(null);
    if (nextMode === "manual" && !autofilledBook && !supplier) {
      setSupplier("PRIVATE");
    }
  };

  const handleLookup = async () => {
    const trimmed = identifier.trim();
    if (!trimmed) {
      setLookupError("Enter an ISBN, barcode, or Good Neighbours book code.");
      return;
    }

    setLookingUp(true);
    setLookupError(null);
    setFormError(null);

    try {
      const res = await fetchBookDetailsFromSupplier(trimmed);
      if (res.error || !res.book) {
        setAutofilledBook(null);
        setLookupError(
          res.error || "Could not find a book matching that code."
        );
        return;
      }

      const normalized = normalizeSupplierDto(res.book);
      setAutofilledBook(normalized);
      setTitle(normalized.title);
      setAuthor(normalized.author);
      setPrice(normalized.price > 0 ? String(normalized.price) : "");
      setRetail(normalized.retail > 0 ? String(normalized.retail) : "");
      setSkuNumber(normalized.sku || trimmed);
      setSupplier(normalized.supplier || "GOOD NEIGHBOURS");
      setCategory(normalized.category || "");
      setQtyInStock("1");
      showToast("Book details loaded from Good Neighbours", "info");
    } catch (err) {
      console.error("Autofill lookup error:", err);
      setAutofilledBook(null);
      setLookupError("Something went wrong while contacting the supplier.");
    } finally {
      setLookingUp(false);
    }
  };

  const handleSwitchToManualWithCode = () => {
    const code = identifier.trim();
    setMode("manual");
    setLookupError(null);
    setFormError(null);
    if (code && !skuNumber) {
      setSkuNumber(code);
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    const trimmedAuthor = author.trim();
    const parsedPrice = Number(price);
    const parsedRetail = retail.trim() === "" ? parsedPrice : Number(retail);
    const parsedQty = Number(qtyInStock);

    if (!trimmedTitle) {
      setFormError("Book title is required.");
      return;
    }
    if (!trimmedAuthor) {
      setFormError("Author name is required.");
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
      const res = await createBook({
        title: trimmedTitle,
        author: trimmedAuthor,
        price: parsedPrice,
        retail: parsedRetail,
        qty_in_stock: parsedQty,
        sku_number: skuNumber.trim() || undefined,
        code: autofilledBook?.code || undefined,
        discount: autofilledBook?.discount ?? 0,
        supplier: supplier.trim() || "Manual",
        category: category.trim() || "Uncategorized",
        publisher: autofilledBook?.publisher || undefined,
        image_url: autofilledBook?.imageUrl || null,
        cover: autofilledBook?.cover || undefined,
        mass: autofilledBook?.mass ?? 0,
        extended_title: autofilledBook?.extendedTitle || null,
      });

      if (res.error || !res.book) {
        const msg = res.error || "Failed to add book.";
        setFormError(msg);
        showToast(msg, "error");
        return;
      }

      showToast(`Added "${res.book.title}" to stock`, "success");
      onBookCreated(res.book);
      onClose();
    } catch (err) {
      console.error("Error saving book:", err);
      setFormError("An unexpected error occurred while saving.");
      showToast("Failed to add book", "error");
    } finally {
      setSaving(false);
    }
  };

  const showFormFields = mode === "manual" || autofilledBook !== null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Book"
      subtitle="Autofill from Good Neighbours or enter book details manually"
      maxWidth={520}
      footer={
        <div className={styles.modalFooterSplit}>
          <div className={styles.modalFooterRight}>
            <button
              type="button"
              className={styles.softBtn}
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => handleSave()}
              disabled={saving || !showFormFields}
            >
              {saving ? (
                <>
                  <Loader2 size={16} strokeWidth={2} className={styles.spin} />
                  <span>Saving…</span>
                </>
              ) : (
                <span>Add to Stock</span>
              )}
            </button>
          </div>
        </div>
      }
    >
      {/* Segmented Mode Toggle */}
      <div className={styles.modeTrack} role="tablist" aria-label="Add book mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "autofill"}
          className={`${styles.modeBtn} ${
            mode === "autofill" ? styles.modeBtnActive : ""
          }`}
          onClick={() => handleModeSwitch("autofill")}
        >
          <Sparkles size={15} strokeWidth={2} />
          <span>GN Autofill</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "manual"}
          className={`${styles.modeBtn} ${
            mode === "manual" ? styles.modeBtnActive : ""
          }`}
          onClick={() => handleModeSwitch("manual")}
        >
          <PenLine size={15} strokeWidth={2} />
          <span>Manual</span>
        </button>
      </div>

      {/* GN Autofill Lookup Box */}
      {mode === "autofill" && (
        <div className={styles.lookupBox}>
          <label htmlFor="gn-identifier" className={styles.label}>
            ISBN, Barcode, or Good Neighbours Code
          </label>
          <div className={styles.lookupRow}>
            <input
              id="gn-identifier"
              type="text"
              className={styles.lookupInput}
              placeholder="e.g. 9781433563423 or GN code"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleLookup();
                }
              }}
              disabled={lookingUp}
            />
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={handleLookup}
              disabled={lookingUp || !identifier.trim()}
            >
              {lookingUp ? (
                <>
                  <Loader2 size={16} strokeWidth={2} className={styles.spin} />
                  <span>Finding…</span>
                </>
              ) : (
                <>
                  <Search size={16} strokeWidth={2} />
                  <span>Autofill</span>
                </>
              )}
            </button>
          </div>
          <p className={styles.lookupHint}>
            Looks up the title, author, SKU, and pricing from Good Neighbours so
            you can review before saving.
          </p>

          {lookupError && (
            <div className={styles.lookupError} role="alert">
              <span>{lookupError}</span>
              <button
                type="button"
                className={styles.switchManualLink}
                onClick={handleSwitchToManualWithCode}
              >
                Enter this book manually instead &rarr;
              </button>
            </div>
          )}
        </div>
      )}

      {/* Autofill Preview Card */}
      {mode === "autofill" && autofilledBook && (
        <div className={styles.previewCard}>
          {autofilledBook.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={autofilledBook.imageUrl}
              alt={autofilledBook.title}
              className={styles.previewThumb}
            />
          ) : (
            <div className={styles.previewFallback} aria-hidden="true">
              <Library size={22} strokeWidth={2} />
            </div>
          )}
          <div className={styles.previewBody}>
            <div className={styles.previewBadge}>
              <CheckCircle2 size={14} strokeWidth={2.25} />
              <span>Catalog match found — verify details below</span>
            </div>
            <div className={styles.previewTitle}>{autofilledBook.title}</div>
            <div className={styles.previewMeta}>
              {autofilledBook.author || "Unknown Author"}
              {autofilledBook.sku && (
                <>
                  {" · "}
                  <span className="font-mono">{autofilledBook.sku}</span>
                </>
              )}
              {autofilledBook.price > 0 && (
                <>
                  {" · "}
                  <span className="tabular-nums">
                    {formatRand(autofilledBook.price)}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Editable Book Fields */}
      {showFormFields && (
        <form onSubmit={handleSave} className={styles.formStack}>
          {formError && (
            <div className={styles.formError} role="alert">
              {formError}
            </div>
          )}

          <div className={styles.field}>
            <label htmlFor="add-book-title" className={styles.label}>
              Title<span className={styles.requiredMark}>*</span>
            </label>
            <input
              id="add-book-title"
              type="text"
              className={styles.input}
              placeholder="e.g. Knowing God"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="add-book-author" className={styles.label}>
              Author<span className={styles.requiredMark}>*</span>
            </label>
            <input
              id="add-book-author"
              type="text"
              className={styles.input}
              placeholder="e.g. J.I. Packer"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              required
            />
          </div>

          <div className={styles.formGrid}>
            <div className={styles.field}>
              <label htmlFor="add-book-price" className={styles.label}>
                Selling Price (R)<span className={styles.requiredMark}>*</span>
              </label>
              <input
                id="add-book-price"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                className={`${styles.input} ${styles.inputNum}`}
                placeholder="245"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="add-book-qty" className={styles.label}>
                Initial Stock Qty<span className={styles.requiredMark}>*</span>
              </label>
              <input
                id="add-book-qty"
                type="number"
                inputMode="numeric"
                step="1"
                min="0"
                className={`${styles.input} ${styles.inputNum}`}
                placeholder="1"
                value={qtyInStock}
                onChange={(e) => setQtyInStock(e.target.value)}
                required
              />
            </div>
          </div>

          <div className={styles.formGrid}>
            <div className={styles.field}>
              <label htmlFor="add-book-retail" className={styles.label}>
                Retail Price (R)
              </label>
              <input
                id="add-book-retail"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                className={`${styles.input} ${styles.inputNum}`}
                placeholder="Optional"
                value={retail}
                onChange={(e) => setRetail(e.target.value)}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="add-book-sku" className={styles.label}>
                SKU / ISBN
              </label>
              <input
                id="add-book-sku"
                type="text"
                className={`${styles.input} ${styles.inputMono}`}
                placeholder="Auto-generated if blank"
                value={skuNumber}
                onChange={(e) => setSkuNumber(e.target.value)}
              />
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor="add-book-supplier" className={styles.label}>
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
              id="add-book-supplier"
              type="text"
              className={styles.input}
              placeholder="GOOD NEIGHBOURS, PRIVATE, or custom"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="add-book-category" className={styles.label}>
              Category
            </label>
            <input
              id="add-book-category"
              type="text"
              className={styles.input}
              placeholder="e.g. Christian Living, Theology, Children"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </div>
        </form>
      )}
    </Modal>
  );
}

export default AddBookModal;
