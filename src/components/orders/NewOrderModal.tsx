"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  Sparkles,
  PenLine,
  Plus,
  Minus,
  Trash2,
  Loader2,
  BookOpen,
} from "lucide-react";
import { Book, Customer, SupplierBookDto } from "@/types/database.types";
import { searchBooks } from "@/app/actions/book";
import {
  createOrder,
  CreateOrderItemInput,
  fetchBookDetailsFromSupplier,
} from "@/app/actions/orders";
import { Modal } from "@/components/ui/Modal";
import { CustomerPicker } from "@/components/ui/CustomerPicker";
import { useToast } from "@/components/ui/ToastContext";
import { extractSupplierBookFields, formatRand } from "./formatters";
import styles from "./NewOrderModal.module.css";

type BuilderMode = "catalog" | "supplier" | "manual";

interface DraftOrderItem {
  key: string;
  source: "Catalog" | "GN" | "Manual";
  title: string;
  author: string;
  sku?: string;
  quantity: number;
  price: number;
  priceInput: string;
  bookId?: number;
  bookDto?: SupplierBookDto;
  manualBook?: {
    title: string;
    author: string;
    price: number;
    sku_number?: string;
    supplier?: string;
  };
}

export interface NewOrderModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export function NewOrderModal({
  open,
  onClose,
  onCreated,
}: NewOrderModalProps) {
  const { showToast } = useToast();

  // Builder mode
  const [mode, setMode] = useState<BuilderMode>("catalog");

  // Local Catalog search state
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogResults, setCatalogResults] = useState<Book[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const catalogReqRef = useRef(0);

  // Good Neighbours lookup state
  const [gnCode, setGnCode] = useState("");
  const [gnLoading, setGnLoading] = useState(false);
  const [gnError, setGnError] = useState<string | null>(null);
  const [gnPreview, setGnPreview] = useState<SupplierBookDto | null>(null);

  // Manual book entry state
  const [manualTitle, setManualTitle] = useState("");
  const [manualAuthor, setManualAuthor] = useState("");
  const [manualPrice, setManualPrice] = useState("");
  const [manualSku, setManualSku] = useState("");
  const [manualSupplier, setManualSupplier] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);

  // Order draft state
  const [items, setItems] = useState<DraftOrderItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(
    null
  );
  const [notes, setNotes] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Reset form when modal opens/closes
  useEffect(() => {
    if (!open) return;
    setMode("catalog");
    setCatalogQuery("");
    setGnCode("");
    setGnError(null);
    setGnPreview(null);
    setManualTitle("");
    setManualAuthor("");
    setManualPrice("");
    setManualSku("");
    setManualSupplier("");
    setManualError(null);
    setItems([]);
    setSelectedCustomer(null);
    setNotes("");
    setSubmitError(null);
  }, [open]);

  // Debounced Local Catalog search (inStockOnly: false so admins can pick out-of-stock books)
  useEffect(() => {
    if (!open || mode !== "catalog") return;

    const reqId = ++catalogReqRef.current;
    setCatalogLoading(true);

    const timer = window.setTimeout(async () => {
      try {
        const res = await searchBooks(catalogQuery, { inStockOnly: false });
        if (reqId !== catalogReqRef.current) return;
        setCatalogResults(res.books ?? []);
      } catch (err) {
        console.error("Book search error:", err);
        if (reqId === catalogReqRef.current) setCatalogResults([]);
      } finally {
        if (reqId === catalogReqRef.current) setCatalogLoading(false);
      }
    }, catalogQuery.trim() ? 220 : 0);

    return () => window.clearTimeout(timer);
  }, [open, mode, catalogQuery]);

  const totalAmount = useMemo(
    () => items.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [items]
  );

  const totalQty = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  // Add from Local Catalog
  const handleAddCatalogBook = (book: Book) => {
    setSubmitError(null);
    const key = `catalog-${book.id}`;
    setItems((prev) => {
      const existing = prev.find((it) => it.key === key);
      if (existing) {
        return prev.map((it) =>
          it.key === key ? { ...it, quantity: it.quantity + 1 } : it
        );
      }
      const numericPrice = Number(book.price) || 0;
      return [
        ...prev,
        {
          key,
          source: "Catalog",
          title: book.title,
          author: book.author || "Unknown Author",
          sku: book.sku_number || book.code,
          quantity: 1,
          price: numericPrice,
          priceInput: String(numericPrice),
          bookId: book.id,
        },
      ];
    });
  };

  // Lookup from Good Neighbours
  const handleLookupGn = async () => {
    const trimmed = gnCode.trim();
    if (!trimmed) {
      setGnError("Enter a Good Neighbours code, SKU, or ISBN to look up.");
      return;
    }

    setGnLoading(true);
    setGnError(null);
    setGnPreview(null);

    try {
      const res = await fetchBookDetailsFromSupplier(trimmed);
      if (res.error || !res.book) {
        setGnError(res.error || "Book not found for that code.");
        return;
      }
      setGnPreview(res.book);
    } catch {
      setGnError("Could not reach Good Neighbours catalog.");
    } finally {
      setGnLoading(false);
    }
  };

  // Add from Good Neighbours preview
  const handleAddGnPreview = () => {
    if (!gnPreview) return;
    setSubmitError(null);
    const parsed = extractSupplierBookFields(gnPreview);
    const key = `gn-${parsed.sku || parsed.title.toLowerCase()}`;

    setItems((prev) => {
      const existing = prev.find((it) => it.key === key);
      if (existing) {
        return prev.map((it) =>
          it.key === key ? { ...it, quantity: it.quantity + 1 } : it
        );
      }
      return [
        ...prev,
        {
          key,
          source: "GN",
          title: parsed.title,
          author: parsed.author,
          sku: parsed.sku || undefined,
          quantity: 1,
          price: parsed.price,
          priceInput: String(parsed.price),
          bookDto: gnPreview,
        },
      ];
    });

    setGnCode("");
    setGnPreview(null);
    setGnError(null);
  };

  // Add from Manual entry
  const handleAddManualBook = () => {
    setManualError(null);
    setSubmitError(null);

    const title = manualTitle.trim();
    const author = manualAuthor.trim() || "Unknown Author";
    const parsedPrice = parseFloat(manualPrice);

    if (!title) {
      setManualError("Book title is required.");
      return;
    }

    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setManualError("Enter a valid price (0 or more).");
      return;
    }

    const sku = manualSku.trim() || undefined;
    const supplier = manualSupplier.trim() || undefined;
    const key = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    setItems((prev) => [
      ...prev,
      {
        key,
        source: "Manual",
        title,
        author,
        sku,
        quantity: 1,
        price: parsedPrice,
        priceInput: String(parsedPrice),
        manualBook: {
          title,
          author,
          price: parsedPrice,
          sku_number: sku,
          supplier,
        },
      },
    ]);

    setManualTitle("");
    setManualAuthor("");
    setManualPrice("");
    setManualSku("");
    setManualSupplier("");
  };

  const updateItemQty = (key: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((it) =>
          it.key === key ? { ...it, quantity: it.quantity + delta } : it
        )
        .filter((it) => it.quantity > 0)
    );
  };

  const updateItemPrice = (key: string, rawValue: string) => {
    const parsed = rawValue.trim() === "" ? 0 : parseFloat(rawValue);
    if (rawValue.trim() !== "" && (Number.isNaN(parsed) || parsed < 0)) return;
    const safePrice = Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;

    setItems((prev) =>
      prev.map((it) => {
        if (it.key !== key) return it;
        return {
          ...it,
          price: safePrice,
          priceInput: rawValue,
          manualBook: it.manualBook
            ? { ...it.manualBook, price: safePrice }
            : undefined,
        };
      })
    );
  };

  const normalizeItemPriceInput = (key: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.key === key && it.priceInput.trim() === ""
          ? { ...it, price: 0, priceInput: "0" }
          : it
      )
    );
  };

  const removeItem = (key: string) => {
    setItems((prev) => prev.filter((it) => it.key !== key));
  };

  const handleSubmit = async () => {
    setSubmitError(null);

    if (items.length === 0) {
      setSubmitError("Add at least one book to the order.");
      return;
    }

    if (!selectedCustomer) {
      setSubmitError("Select or create a customer for this order.");
      return;
    }

    setSubmitting(true);
    try {
      const payloadItems: CreateOrderItemInput[] = items.map((item) => ({
        bookId: item.bookId,
        bookDto: item.bookDto,
        manualBook: item.manualBook,
        quantity: item.quantity,
        price: item.price,
      }));

      const res = await createOrder(
        selectedCustomer.id,
        payloadItems,
        notes.trim() || undefined
      );

      if (res.error) {
        setSubmitError(res.error);
        showToast(res.error, "error");
        return;
      }

      showToast("Customer order created", "success");
      onCreated();
      onClose();
    } catch {
      const msg = "Failed to create customer order.";
      setSubmitError(msg);
      showToast(msg, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const gnFields = gnPreview ? extractSupplierBookFields(gnPreview) : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New Customer Order"
      subtitle="Add books from your catalog, Good Neighbours, or manually."
      maxWidth={560}
      disableBackdropClose={submitting}
      footer={
        <button
          type="button"
          className={styles.submitBtn}
          onClick={handleSubmit}
          disabled={submitting || items.length === 0 || !selectedCustomer}
        >
          {submitting ? (
            <>
              <Loader2 size={18} strokeWidth={2} className={styles.spinner} />
              <span>Saving Order…</span>
            </>
          ) : (
            <span>
              Create Order · {formatRand(totalAmount)}
            </span>
          )}
        </button>
      }
    >
      <div className={styles.container}>
        {/* ── 1. Multi-Book Builder ── */}
        <div className={styles.section}>
          <span className={styles.sectionLabel}>Add Books</span>

          <div
            className={styles.modeTrack}
            role="tablist"
            aria-label="Book source"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "catalog"}
              className={`${styles.modeBtn} ${
                mode === "catalog" ? styles.modeBtnActive : ""
              }`}
              onClick={() => setMode("catalog")}
            >
              <Search size={14} strokeWidth={2} />
              <span>Local Catalog</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "supplier"}
              className={`${styles.modeBtn} ${
                mode === "supplier" ? styles.modeBtnActive : ""
              }`}
              onClick={() => setMode("supplier")}
            >
              <Sparkles size={14} strokeWidth={2} />
              <span>Good Neighbours</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "manual"}
              className={`${styles.modeBtn} ${
                mode === "manual" ? styles.modeBtnActive : ""
              }`}
              onClick={() => setMode("manual")}
            >
              <PenLine size={14} strokeWidth={2} />
              <span>Manual</span>
            </button>
          </div>

          {/* Mode 1: Local Catalog */}
          {mode === "catalog" && (
            <>
              <div className={styles.searchBox}>
                <Search
                  size={16}
                  strokeWidth={2}
                  className={styles.searchIcon}
                  aria-hidden="true"
                />
                <input
                  type="text"
                  className={`${styles.input} ${styles.searchInput}`}
                  placeholder="Search by title, author, or SKU…"
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                />
                {catalogLoading && (
                  <Loader2
                    size={16}
                    strokeWidth={2}
                    className={styles.spinnerRight}
                    aria-hidden="true"
                  />
                )}
              </div>

              <div className={styles.catalogResults}>
                {catalogResults.length === 0 ? (
                  <div className={styles.catalogEmpty}>
                    {catalogLoading
                      ? "Searching catalog…"
                      : "No matching books in your catalog. Try Good Neighbours or Manual."}
                  </div>
                ) : (
                  catalogResults.map((book) => {
                    const existing = items.find(
                      (it) => it.key === `catalog-${book.id}`
                    );
                    const isOut = book.qty_in_stock <= 0;
                    return (
                      <button
                        key={book.id}
                        type="button"
                        className={styles.catalogRow}
                        onClick={() => handleAddCatalogBook(book)}
                      >
                        <div className={styles.catalogInfo}>
                          <div className={styles.catalogTitle}>{book.title}</div>
                          <div className={styles.catalogMeta}>
                            <span>{book.author || "Unknown Author"}</span>
                            {book.sku_number && (
                              <>
                                <span>·</span>
                                <span className={styles.skuText}>
                                  {book.sku_number}
                                </span>
                              </>
                            )}
                            <span
                              className={`${styles.stockTag} ${
                                isOut ? styles.stockTagOut : styles.stockTagIn
                              }`}
                            >
                              {isOut
                                ? "Out of stock"
                                : `${book.qty_in_stock} in stock`}
                            </span>
                          </div>
                        </div>
                        <div className={styles.catalogRight}>
                          <span className={styles.catalogPrice}>
                            {formatRand(book.price)}
                          </span>
                          <span
                            className={`${styles.addChip} ${
                              existing ? styles.addChipAdded : ""
                            }`}
                          >
                            <Plus size={13} strokeWidth={2.5} />
                            <span>
                              {existing ? `In order (${existing.quantity})` : "Add"}
                            </span>
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </>
          )}

          {/* Mode 2: Good Neighbours Lookup */}
          {mode === "supplier" && (
            <>
              <div className={styles.lookupRow}>
                <input
                  type="text"
                  className={`${styles.input} ${styles.inputMono}`}
                  placeholder="Enter GN code, SKU, or ISBN…"
                  value={gnCode}
                  onChange={(e) => setGnCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleLookupGn();
                    }
                  }}
                />
                <button
                  type="button"
                  className={styles.lookupBtn}
                  onClick={handleLookupGn}
                  disabled={gnLoading}
                >
                  {gnLoading ? (
                    <Loader2 size={16} strokeWidth={2} className={styles.spinner} />
                  ) : (
                    <span>Look up</span>
                  )}
                </button>
              </div>

              {gnError && <div className={styles.errorBox}>{gnError}</div>}

              {gnFields && (
                <div className={styles.previewCard}>
                  <div className={styles.previewTop}>
                    {gnFields.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={gnFields.imageUrl}
                        alt={gnFields.title}
                        className={styles.previewCover}
                      />
                    ) : (
                      <div
                        className={styles.previewCoverPlaceholder}
                        aria-hidden="true"
                      >
                        <BookOpen size={22} strokeWidth={1.8} />
                      </div>
                    )}
                    <div className={styles.previewDetails}>
                      <div className={styles.previewTitle}>{gnFields.title}</div>
                      <div className={styles.previewAuthor}>
                        {gnFields.author}
                      </div>
                      <div className={styles.previewMetaRow}>
                        {gnFields.sku && (
                          <span className={styles.skuText}>{gnFields.sku}</span>
                        )}
                        {gnFields.cover && <span>· {gnFields.cover}</span>}
                      </div>
                      <div className={styles.previewMetaRow}>
                        <span className={styles.previewPrice}>
                          {formatRand(gnFields.price)}
                        </span>
                        {gnFields.retail > 0 &&
                          gnFields.retail !== gnFields.price && (
                            <span className={styles.previewRetail}>
                              Retail {formatRand(gnFields.retail)}
                            </span>
                          )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.addFromModeBtn}
                    onClick={handleAddGnPreview}
                  >
                    <Plus size={16} strokeWidth={2.25} />
                    <span>Add to Order</span>
                  </button>
                </div>
              )}
            </>
          )}

          {/* Mode 3: Manual Entry */}
          {mode === "manual" && (
            <div className={styles.manualForm}>
              <div className={styles.fieldWrap}>
                <label className={styles.fieldLabel} htmlFor="manual-title">
                  Title *
                </label>
                <input
                  id="manual-title"
                  type="text"
                  className={styles.manualInput}
                  placeholder="e.g. Gentle and Lowly"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                />
              </div>

              <div className={styles.manualGrid}>
                <div className={styles.fieldWrap}>
                  <label className={styles.fieldLabel} htmlFor="manual-author">
                    Author
                  </label>
                  <input
                    id="manual-author"
                    type="text"
                    className={styles.manualInput}
                    placeholder="e.g. Dane Ortlund"
                    value={manualAuthor}
                    onChange={(e) => setManualAuthor(e.target.value)}
                  />
                </div>

                <div className={styles.fieldWrap}>
                  <label className={styles.fieldLabel} htmlFor="manual-price">
                    Price (R) *
                  </label>
                  <div className={styles.priceInputWrap}>
                    <span className={styles.currencyPrefix}>R</span>
                    <input
                      id="manual-price"
                      type="number"
                      min="0"
                      step="0.01"
                      className={`${styles.manualInput} ${styles.priceField}`}
                      placeholder="0.00"
                      value={manualPrice}
                      onChange={(e) => setManualPrice(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className={styles.manualGrid}>
                <div className={styles.fieldWrap}>
                  <label className={styles.fieldLabel} htmlFor="manual-sku">
                    SKU / ISBN (optional)
                  </label>
                  <input
                    id="manual-sku"
                    type="text"
                    className={`${styles.manualInput} ${styles.inputMono}`}
                    placeholder="e.g. 9781433566134"
                    value={manualSku}
                    onChange={(e) => setManualSku(e.target.value)}
                  />
                </div>

                <div className={styles.fieldWrap}>
                  <label
                    className={styles.fieldLabel}
                    htmlFor="manual-supplier"
                  >
                    Supplier (optional)
                  </label>
                  <input
                    id="manual-supplier"
                    type="text"
                    className={styles.manualInput}
                    placeholder="e.g. Good Neighbours"
                    value={manualSupplier}
                    onChange={(e) => setManualSupplier(e.target.value)}
                  />
                </div>
              </div>

              {manualError && (
                <div className={styles.errorBox}>{manualError}</div>
              )}

              <button
                type="button"
                className={styles.addFromModeBtn}
                onClick={handleAddManualBook}
              >
                <Plus size={16} strokeWidth={2.25} />
                <span>Add to Order</span>
              </button>
            </div>
          )}
        </div>

        {/* ── 2. Selected Order Items ── */}
        {items.length > 0 && (
          <div className={styles.section}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionLabel}>Order Books</span>
              <span className={styles.itemCountBadge}>
                {totalQty} {totalQty === 1 ? "copy" : "copies"}
              </span>
            </div>

            <div className={styles.itemsList}>
              {items.map((item) => (
                <div key={item.key} className={styles.orderItemCard}>
                  <div className={styles.orderItemTop}>
                    <div className={styles.orderItemInfo}>
                      <div className={styles.orderItemTitleRow}>
                        <span className={styles.orderItemTitle}>
                          {item.title}
                        </span>
                        <span className={styles.sourceTag}>{item.source}</span>
                      </div>
                      <div className={styles.orderItemAuthor}>
                        {item.author}
                        {item.sku ? (
                          <>
                            {" · "}
                            <span className={styles.skuText}>{item.sku}</span>
                          </>
                        ) : null}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={styles.removeItemBtn}
                      onClick={() => removeItem(item.key)}
                      aria-label={`Remove ${item.title}`}
                    >
                      <Trash2 size={15} strokeWidth={2} />
                    </button>
                  </div>

                  <div className={styles.orderItemControls}>
                    <div className={styles.stepper}>
                      <button
                        type="button"
                        className={styles.stepBtn}
                        onClick={() => updateItemQty(item.key, -1)}
                        aria-label={`Decrease quantity for ${item.title}`}
                      >
                        <Minus size={14} strokeWidth={2.25} />
                      </button>
                      <span className={styles.stepQty}>{item.quantity}</span>
                      <button
                        type="button"
                        className={styles.stepBtn}
                        onClick={() => updateItemQty(item.key, 1)}
                        aria-label={`Increase quantity for ${item.title}`}
                      >
                        <Plus size={14} strokeWidth={2.25} />
                      </button>
                    </div>

                    <div className={styles.unitPriceGroup}>
                      <span className={styles.unitPriceLabel}>Unit</span>
                      <div className={styles.unitPriceBox}>
                        <span className={styles.unitCurrency}>R</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          aria-label={`Unit price for ${item.title}`}
                          className={styles.unitPriceInput}
                          value={item.priceInput}
                          onChange={(e) =>
                            updateItemPrice(item.key, e.target.value)
                          }
                          onBlur={() => normalizeItemPriceInput(item.key)}
                        />
                      </div>
                    </div>

                    <span className={styles.lineSubtotal}>
                      {formatRand(item.price * item.quantity)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className={styles.totalBar}>
              <span className={styles.totalLabel}>Order Total</span>
              <span className={styles.totalValue}>
                {formatRand(totalAmount)}
              </span>
            </div>
          </div>
        )}

        {/* ── 3. Customer (Required) ── */}
        <CustomerPicker
          selectedCustomer={selectedCustomer}
          onSelect={(c) => {
            setSelectedCustomer(c);
            setSubmitError(null);
          }}
          required={true}
          label="Customer"
          placeholder="Search customer by name or phone…"
          helperText="Customer name and phone number are required so we can notify them when books arrive."
        />

        {/* ── 4. Optional Notes ── */}
        <div className={styles.section}>
          <label className={styles.sectionLabel} htmlFor="order-notes">
            Notes (optional)
          </label>
          <textarea
            id="order-notes"
            className={styles.textarea}
            placeholder="e.g. Prefers hardcover, collecting next Sunday…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
          />
        </div>

        {submitError && <div className={styles.errorBox}>{submitError}</div>}
      </div>
    </Modal>
  );
}

export default NewOrderModal;
