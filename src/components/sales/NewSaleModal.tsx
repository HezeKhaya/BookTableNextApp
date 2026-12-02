"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Search,
  Plus,
  Minus,
  Upload,
  FileCheck2,
  X,
  Banknote,
  Building2,
  Loader2,
} from "lucide-react";
import { Book, Customer } from "@/types/database.types";
import { searchBooks } from "@/app/actions/book";
import { recordSale } from "@/app/actions/sales";
import { Modal } from "@/components/ui/Modal";
import { CustomerPicker } from "@/components/ui/CustomerPicker";
import { useToast } from "@/components/ui/ToastContext";
import styles from "./NewSaleModal.module.css";

const MAX_POP_BYTES = 5 * 1024 * 1024;

interface CartItem {
  book: Book;
  quantity: number;
}

export interface NewSaleModalProps {
  open: boolean;
  onClose: () => void;
  onSaleRecorded: () => void;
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

export function NewSaleModal({
  open,
  onClose,
  onSaleRecorded,
}: NewSaleModalProps) {
  const { showToast } = useToast();

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Book[]>([]);
  const [searching, setSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentType, setPaymentType] = useState<"CASH" | "EFT">("CASH");
  const [popFile, setPopFile] = useState<File | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(
    null
  );
  const [adminNotes, setAdminNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchReqIdRef = useRef(0);

  // Reset form state whenever modal opens
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setCart([]);
    setPaymentType("CASH");
    setPopFile(null);
    setSelectedCustomer(null);
    setAdminNotes("");
    setErrorMsg(null);
    setShowResults(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [open]);

  // Search books (debounced) whenever modal is open and query or showResults changes
  useEffect(() => {
    if (!open) return;
    if (!showResults && !query.trim()) return;

    const reqId = ++searchReqIdRef.current;
    setSearching(true);

    const delay = query.trim() ? 220 : 0;
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchBooks(query.trim(), { inStockOnly: false });
        if (reqId !== searchReqIdRef.current) return;
        setResults(res.books ?? []);
      } catch (err) {
        console.error("Failed to search books:", err);
        if (reqId === searchReqIdRef.current) {
          setResults([]);
        }
      } finally {
        if (reqId === searchReqIdRef.current) {
          setSearching(false);
        }
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [open, query, showResults]);

  const cartQtyByBookId = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of cart) {
      map.set(item.book.id, item.quantity);
    }
    return map;
  }, [cart]);

  const totalAmount = useMemo(
    () => cart.reduce((sum, item) => sum + item.book.price * item.quantity, 0),
    [cart]
  );

  const totalUnits = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const isPendingEft = paymentType === "EFT" && !popFile;

  const handleAddBook = (book: Book) => {
    if (book.qty_in_stock <= 0) return;
    setErrorMsg(null);

    setCart((prev) => {
      const existing = prev.find((item) => item.book.id === book.id);
      if (existing) {
        if (existing.quantity >= book.qty_in_stock) return prev;
        return prev.map((item) =>
          item.book.id === book.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { book, quantity: 1 }];
    });
  };

  const handleStepQuantity = (bookId: number, delta: number) => {
    setErrorMsg(null);
    setCart((prev) =>
      prev.flatMap((item) => {
        if (item.book.id !== bookId) return [item];
        const nextQty = item.quantity + delta;
        if (nextQty <= 0) return [];
        const capped = Math.min(nextQty, item.book.qty_in_stock);
        return [{ ...item, quantity: capped }];
      })
    );
  };

  const handlePopFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (!file) return;

    if (file.size > MAX_POP_BYTES) {
      const msg = "Proof of Payment file must be 5 MB or smaller.";
      setErrorMsg(msg);
      showToast(msg, "error");
      event.target.value = "";
      return;
    }

    setErrorMsg(null);
    setPopFile(file);
  };

  const handleClearPop = () => {
    setPopFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handlePaymentTypeChange = (next: "CASH" | "EFT") => {
    setPaymentType(next);
    setErrorMsg(null);
    if (next === "CASH") {
      handleClearPop();
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);

    if (cart.length === 0) {
      setErrorMsg("Add at least one in-stock book to record a sale.");
      return;
    }

    if (isPendingEft && !selectedCustomer) {
      setErrorMsg(
        "Please select or add a customer (name and phone) for a Pending EFT sale."
      );
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append(
        "items",
        JSON.stringify(
          cart.map((item) => ({
            bookId: item.book.id,
            quantity: item.quantity,
            price: Number(item.book.price) || 0,
          }))
        )
      );
      formData.append("paymentType", paymentType);
      if (selectedCustomer) {
        formData.append("customerId", selectedCustomer.id);
      }
      if (paymentType === "EFT" && popFile) {
        formData.append("popFile", popFile);
      }
      if (adminNotes.trim()) {
        formData.append("adminNotes", adminNotes.trim());
      }

      const res = await recordSale(formData);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }

      showToast(
        res.paymentStatus === "PENDING"
          ? `Pending EFT saved (${formatRand(totalAmount)})`
          : `Paid sale recorded (${formatRand(totalAmount)})`,
        "success"
      );
      onSaleRecorded();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to record sale."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const ctaLabel =
    cart.length === 0
      ? "Add books to continue"
      : isPendingEft
      ? `Save Pending EFT · ${formatRand(totalAmount)}`
      : `Save Paid Sale · ${formatRand(totalAmount)}`;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="New Sale"
      subtitle="Search in-stock books and record a cash or EFT purchase"
      maxWidth={540}
      disableBackdropClose={submitting}
      footer={
        <button
          type="submit"
          form="new-sale-form"
          className={styles.submitBtn}
          disabled={submitting || cart.length === 0}
        >
          {submitting && (
            <Loader2 size={17} strokeWidth={2} className={styles.spinner} />
          )}
          <span>{submitting ? "Saving sale…" : ctaLabel}</span>
        </button>
      }
    >
      <form id="new-sale-form" className={styles.form} onSubmit={handleSubmit}>
        {/* ── Searchable Book Picker ── */}
        <div className={styles.section}>
          <div className={styles.labelRow}>
            <label htmlFor="sale-book-search" className={styles.label}>
              Books
            </label>
            <span className={styles.labelMeta}>Tap to add to sale</span>
          </div>

          <div className={styles.searchWrap}>
            <Search
              size={17}
              strokeWidth={2}
              className={styles.searchIcon}
              aria-hidden="true"
            />
            <input
              id="sale-book-search"
              type="text"
              className={styles.searchInput}
              placeholder="Search by title, author, or SKU…"
              value={query}
              onFocus={() => setShowResults(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowResults(true);
              }}
              autoComplete="off"
            />
            {searching ? (
              <span className={styles.searchRightAction} aria-hidden="true">
                <Loader2 size={16} strokeWidth={2} className={styles.spinner} />
              </span>
            ) : query ? (
              <button
                type="button"
                className={styles.searchRightAction}
                onClick={() => setQuery("")}
                aria-label="Clear book search"
              >
                <X size={15} strokeWidth={2} />
              </button>
            ) : null}
          </div>

          {showResults && (
            <div className={styles.resultsBox} role="listbox" aria-label="Book search results">
              <div className={styles.resultsHeader}>
                <span>
                  {query.trim()
                    ? `Matches for "${query.trim()}"`
                    : "Catalog books"}
                </span>
                <button
                  type="button"
                  className={styles.resultsDismiss}
                  onClick={() => setShowResults(false)}
                >
                  Done
                </button>
              </div>

              {searching && results.length === 0 ? (
                <div className={styles.emptySearch}>Searching books…</div>
              ) : results.length === 0 ? (
                <div className={styles.emptySearch}>
                  No books matched that search.
                </div>
              ) : (
                results.map((book) => {
                  const inCartQty = cartQtyByBookId.get(book.id) || 0;
                  const outOfStock = book.qty_in_stock <= 0;
                  const maxedOut = !outOfStock && inCartQty >= book.qty_in_stock;

                  return (
                    <div key={book.id} className={styles.resultRow}>
                      <div className={styles.resultInfo}>
                        <div className={styles.resultTitle}>{book.title}</div>
                        <div className={styles.resultMeta}>
                          {book.author && <span>{book.author}</span>}
                          {book.sku_number && (
                            <span className={styles.resultSku}>
                              {book.sku_number}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className={styles.resultRight}>
                        <span className={styles.resultPrice}>
                          {formatRand(book.price)}
                        </span>
                        {outOfStock ? (
                          <button
                            type="button"
                            className={`${styles.addBookBtn} ${styles.addBookBtnDisabled}`}
                            disabled
                          >
                            Out of stock
                          </button>
                        ) : maxedOut ? (
                          <button
                            type="button"
                            className={`${styles.addBookBtn} ${styles.addBookBtnMaxed}`}
                            disabled
                          >
                            Max ({book.qty_in_stock})
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={styles.addBookBtn}
                            onClick={() => handleAddBook(book)}
                          >
                            <Plus size={13} strokeWidth={2.5} />
                            <span>
                              {inCartQty > 0
                                ? `Add (${book.qty_in_stock - inCartQty} left)`
                                : `Add (${book.qty_in_stock} in stock)`}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* ── Selected Cart Wells ── */}
          {cart.length > 0 && (
            <>
              <div className={styles.cartList}>
                {cart.map(({ book, quantity }) => (
                  <div key={book.id} className={styles.cartWell}>
                    <div className={styles.cartItemInfo}>
                      <div className={styles.cartItemTitle}>{book.title}</div>
                      <div className={styles.cartItemSub}>
                        <span>{formatRand(book.price)} each</span>
                        <span>·</span>
                        <span>
                          Line: {formatRand(book.price * quantity)}
                        </span>
                        {book.sku_number && (
                          <>
                            <span>·</span>
                            <span className={styles.cartItemSku}>
                              {book.sku_number}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div
                      className={styles.stepper}
                      aria-label={`Quantity for ${book.title}`}
                    >
                      <button
                        type="button"
                        className={styles.stepperBtn}
                        onClick={() => handleStepQuantity(book.id, -1)}
                        aria-label={
                          quantity === 1
                            ? `Remove ${book.title}`
                            : `Decrease quantity for ${book.title}`
                        }
                      >
                        <Minus size={15} strokeWidth={2.25} />
                      </button>
                      <span className={styles.stepperQty}>{quantity}</span>
                      <button
                        type="button"
                        className={styles.stepperBtn}
                        onClick={() => handleStepQuantity(book.id, 1)}
                        disabled={quantity >= book.qty_in_stock}
                        aria-label={`Increase quantity for ${book.title}`}
                      >
                        <Plus size={15} strokeWidth={2.25} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className={styles.cartSummaryBar}>
                <span className="tabular-nums">
                  {totalUnits} {totalUnits === 1 ? "book" : "books"} selected
                </span>
                <span className={styles.cartSummaryTotal}>
                  {formatRand(totalAmount)}
                </span>
              </div>
            </>
          )}
        </div>

        {/* ── Payment Method Toggle ── */}
        <div className={styles.section}>
          <span className={styles.label}>Payment Method</span>
          <div className={styles.segmented} role="radiogroup" aria-label="Payment method">
            <button
              type="button"
              role="radio"
              aria-checked={paymentType === "CASH"}
              className={`${styles.segmentBtn} ${
                paymentType === "CASH" ? styles.segmentBtnActive : ""
              }`}
              onClick={() => handlePaymentTypeChange("CASH")}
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
              onClick={() => handlePaymentTypeChange("EFT")}
            >
              <Building2 size={17} strokeWidth={2} />
              <span>EFT</span>
            </button>
          </div>
        </div>

        {/* ── Inline PoP Upload (EFT only) ── */}
        {paymentType === "EFT" && (
          <div className={styles.popBox}>
            <div className={styles.labelRow}>
              <span className={styles.label}>Proof of Payment (PoP)</span>
              <span className={styles.labelMeta}>Optional right now</span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              className={styles.hiddenInput}
              onChange={handlePopFileChange}
            />

            {popFile ? (
              <div className={styles.popFileCard}>
                <div className={styles.popFileLeft}>
                  <span className={styles.popFileIcon} aria-hidden="true">
                    <FileCheck2 size={18} strokeWidth={2} />
                  </span>
                  <div className={styles.popFileMeta}>
                    <div className={styles.popFileName}>{popFile.name}</div>
                    <div className={styles.popFileSize}>
                      {formatFileSize(popFile.size)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.popClearBtn}
                  onClick={handleClearPop}
                  aria-label="Remove attached Proof of Payment"
                >
                  <X size={16} strokeWidth={2} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className={styles.popDropzone}
                onClick={() => fileInputRef.current?.click()}
              >
                <span className={styles.popDropIcon} aria-hidden="true">
                  <Upload size={18} strokeWidth={2} />
                </span>
                <span className={styles.popDropText}>
                  <span className={styles.popDropTitle}>
                    Tap to attach Proof of Payment
                  </span>
                  <span className={styles.popDropSub}>
                    Screenshot, photo, or PDF · up to 5 MB
                  </span>
                </span>
              </button>
            )}

            <div
              className={popFile ? styles.popHintPaid : styles.popHintPending}
            >
              {popFile
                ? "Attaching PoP marks this sale Paid immediately."
                : "Attaching PoP marks the sale Paid immediately; skipping saves it as Pending EFT."}
            </div>
          </div>
        )}

        {/* ── Customer Picker ── */}
        <CustomerPicker
          selectedCustomer={selectedCustomer}
          onSelect={(customer) => {
            setSelectedCustomer(customer);
            setErrorMsg(null);
          }}
          required={isPendingEft}
          helperText={
            isPendingEft
              ? "Customer name & phone are required for Pending EFT follow-up."
              : "Leave blank for a walk-in sale."
          }
        />

        {/* ── Optional Notes ── */}
        <div className={styles.section}>
          <label htmlFor="sale-admin-notes" className={styles.label}>
            Notes <span className={styles.labelMeta}>(Optional)</span>
          </label>
          <input
            id="sale-admin-notes"
            type="text"
            className={styles.notesInput}
            placeholder="Add a brief note or reference…"
            value={adminNotes}
            onChange={(e) => setAdminNotes(e.target.value)}
            maxLength={240}
          />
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

export default NewSaleModal;
