"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import {
  Library,
  Plus,
  Search,
  X,
  Minus,
  Pencil,
  AlertTriangle,
  History,
  Package,
} from "lucide-react";
import { StatusPill } from "@/components/ui/StatusPill";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/ToastContext";
import { Book, StockSnapshot } from "@/types/database.types";
import { updateStock } from "@/app/actions/book";
import { AddBookModal } from "./AddBookModal";
import { EditBookModal } from "./EditBookModal";
import { SnapshotsTab } from "./SnapshotsTab";
import styles from "./Stock.module.css";

interface StockClientProps {
  initialBooks: Book[];
  initialSnapshots: StockSnapshot[];
  initialError?: string;
}

type StockTab = "inventory" | "snapshots";

function formatRand(amount: number): string {
  const num = Number(amount) || 0;
  return `R ${num.toLocaleString("en-ZA", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function StockClient({
  initialBooks,
  initialSnapshots,
  initialError,
}: StockClientProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { showToast } = useToast();

  const tabParam = searchParams.get("tab");
  const filterParam = searchParams.get("filter");

  const [activeTab, setActiveTab] = useState<StockTab>(
    tabParam === "snapshots" ? "snapshots" : "inventory"
  );
  const [lowStockOnly, setLowStockOnly] = useState<boolean>(
    filterParam === "low"
  );
  const [searchQuery, setSearchQuery] = useState("");

  const [books, setBooks] = useState<Book[]>(initialBooks);
  const [snapshots, setSnapshots] = useState<StockSnapshot[]>(initialSnapshots);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<Book | null>(null);

  // Track latest mutation token per book so rapid stepper taps stay consistent
  const stockUpdateTokenRef = useRef<Record<number, number>>({});
  const lastCommittedQtyRef = useRef<Record<number, number>>({});

  useEffect(() => {
    setBooks(initialBooks);
  }, [initialBooks]);

  useEffect(() => {
    setSnapshots(initialSnapshots);
  }, [initialSnapshots]);

  useEffect(() => {
    if (initialError) {
      showToast(initialError, "error");
    }
  }, [initialError, showToast]);

  // Keep tab & filter synced if URL query params change via navigation
  useEffect(() => {
    if (tabParam === "snapshots") {
      setActiveTab("snapshots");
    } else if (tabParam === "inventory") {
      setActiveTab("inventory");
    }
  }, [tabParam]);

  useEffect(() => {
    if (filterParam === "low") {
      setLowStockOnly(true);
      if (tabParam !== "snapshots") {
        setActiveTab("inventory");
      }
    }
  }, [filterParam, tabParam]);

  const updateUrlParams = (nextTab: StockTab, nextLowFilter: boolean) => {
    const params = new URLSearchParams();
    if (nextTab === "snapshots") {
      params.set("tab", "snapshots");
    } else if (nextLowFilter) {
      params.set("filter", "low");
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const handleTabChange = (nextTab: StockTab) => {
    setActiveTab(nextTab);
    updateUrlParams(nextTab, lowStockOnly);
  };

  const handleToggleLowFilter = () => {
    const next = !lowStockOnly;
    setLowStockOnly(next);
    updateUrlParams("inventory", next);
  };

  const summary = useMemo(() => {
    let totalCopies = 0;
    let outOfStock = 0;
    let lowStock = 0;

    for (const book of books) {
      const qty = Number(book.qty_in_stock) || 0;
      totalCopies += qty;
      if (qty === 0) {
        outOfStock += 1;
      } else if (qty <= 2) {
        lowStock += 1;
      }
    }

    return {
      totalTitles: books.length,
      totalCopies,
      outOfStock,
      lowStock,
      lowOrOutCount: outOfStock + lowStock,
    };
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((book) => {
      if (lowStockOnly && (Number(book.qty_in_stock) || 0) > 2) {
        return false;
      }
      if (!q) return true;
      return (
        (book.title || "").toLowerCase().includes(q) ||
        (book.author || "").toLowerCase().includes(q) ||
        (book.sku_number || "").toLowerCase().includes(q) ||
        (book.code || "").toLowerCase().includes(q) ||
        (book.supplier || "").toLowerCase().includes(q)
      );
    });
  }, [books, lowStockOnly, searchQuery]);

  const handleAdjustStock = async (
    e: React.MouseEvent,
    book: Book,
    delta: number
  ) => {
    e.stopPropagation();

    const currentQty = Number(book.qty_in_stock) || 0;
    const nextQty = Math.max(0, currentQty + delta);
    if (nextQty === currentQty) return;

    // Remember the last server-confirmed quantity before an optimistic burst
    if (lastCommittedQtyRef.current[book.id] === undefined) {
      lastCommittedQtyRef.current[book.id] = currentQty;
    }

    const token = (stockUpdateTokenRef.current[book.id] ?? 0) + 1;
    stockUpdateTokenRef.current[book.id] = token;

    // Optimistic update
    setBooks((prev) =>
      prev.map((item) =>
        item.id === book.id ? { ...item, qty_in_stock: nextQty } : item
      )
    );

    try {
      const res = await updateStock(book.id, nextQty);

      // Ignore out-of-order stale response if user tapped again
      if (stockUpdateTokenRef.current[book.id] !== token) return;

      if (res.error) {
        const rollbackQty = lastCommittedQtyRef.current[book.id] ?? currentQty;
        setBooks((prev) =>
          prev.map((item) =>
            item.id === book.id ? { ...item, qty_in_stock: rollbackQty } : item
          )
        );
        delete lastCommittedQtyRef.current[book.id];
        showToast(res.error || "Failed to update stock", "error");
        return;
      }

      lastCommittedQtyRef.current[book.id] = nextQty;
      delete lastCommittedQtyRef.current[book.id];
    } catch (err) {
      console.error("Failed to update stock:", err);
      if (stockUpdateTokenRef.current[book.id] !== token) return;

      const rollbackQty = lastCommittedQtyRef.current[book.id] ?? currentQty;
      setBooks((prev) =>
        prev.map((item) =>
          item.id === book.id ? { ...item, qty_in_stock: rollbackQty } : item
        )
      );
      delete lastCommittedQtyRef.current[book.id];
      showToast("Could not save stock change. Reverted.", "error");
    }
  };

  const handleBookCreated = (created: Book) => {
    setBooks((prev) =>
      [...prev, created].sort((a, b) =>
        (a.title || "").localeCompare(b.title || "")
      )
    );
  };

  const handleBookUpdated = (updated: Book) => {
    setBooks((prev) =>
      prev
        .map((item) => (item.id === updated.id ? updated : item))
        .sort((a, b) => (a.title || "").localeCompare(b.title || ""))
    );
  };

  const handleBookDeleted = (bookId: number) => {
    setBooks((prev) => prev.filter((item) => item.id !== bookId));
  };

  return (
    <div className={styles.page}>
      {/* Page Header */}
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <span className={styles.titleIcon} aria-hidden="true">
            <Library size={21} strokeWidth={2} />
          </span>
          <div>
            <h1 className={styles.pageTitle}>Stock</h1>
            <p className={styles.pageSubtitle}>
              Manage shelf quantities, book prices, and audit snapshots
            </p>
          </div>
        </div>

        {activeTab === "inventory" && (
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => setAddModalOpen(true)}
          >
            <Plus size={17} strokeWidth={2.25} />
            <span>Add Book</span>
          </button>
        )}
      </header>

      {/* Segmented Pill Switcher */}
      <div
        className={styles.segmentedTrack}
        role="tablist"
        aria-label="Stock sections"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "inventory"}
          className={`${styles.segmentedTab} ${
            activeTab === "inventory" ? styles.segmentedTabActive : ""
          }`}
          onClick={() => handleTabChange("inventory")}
        >
          <Package size={15} strokeWidth={2} />
          <span>Inventory</span>
          <span className={styles.tabBadge}>{summary.totalTitles}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "snapshots"}
          className={`${styles.segmentedTab} ${
            activeTab === "snapshots" ? styles.segmentedTabActive : ""
          }`}
          onClick={() => handleTabChange("snapshots")}
        >
          <History size={15} strokeWidth={2} />
          <span>Snapshots</span>
          <span className={styles.tabBadge}>{snapshots.length}</span>
        </button>
      </div>

      {/* Inventory Tab */}
      {activeTab === "inventory" ? (
        <>
          {/* Compact Summary Strip */}
          <section
            className={styles.summaryStrip}
            aria-label="Inventory summary"
          >
            <div className={styles.summaryCard}>
              <span className={styles.summaryLabel}>Total Titles</span>
              <span className={styles.summaryValue}>
                {summary.totalTitles.toLocaleString("en-ZA")}
              </span>
            </div>

            <div className={styles.summaryCard}>
              <span className={styles.summaryLabel}>Total Copies</span>
              <span className={styles.summaryValue}>
                {summary.totalCopies.toLocaleString("en-ZA")}
              </span>
            </div>

            <button
              type="button"
              className={`${styles.summaryCard} ${styles.summaryCardInteractive} ${
                summary.outOfStock > 0 ? styles.summaryCardDanger : ""
              }`}
              onClick={() => {
                setLowStockOnly(true);
                updateUrlParams("inventory", true);
              }}
              title="Show out of stock and low stock books"
            >
              <span className={styles.summaryLabel}>Out of Stock</span>
              <span className={styles.summaryValue}>
                {summary.outOfStock.toLocaleString("en-ZA")}
              </span>
            </button>

            <button
              type="button"
              className={`${styles.summaryCard} ${styles.summaryCardInteractive} ${
                summary.lowStock > 0 ? styles.summaryCardPending : ""
              }`}
              onClick={() => {
                setLowStockOnly(true);
                updateUrlParams("inventory", true);
              }}
              title="Show low stock books"
            >
              <span className={styles.summaryLabel}>Low Stock (1–2)</span>
              <span className={styles.summaryValue}>
                {summary.lowStock.toLocaleString("en-ZA")}
              </span>
            </button>
          </section>

          {/* Search & Low/Out-of-Stock Filter Toolbar */}
          <div className={styles.toolbar}>
            <div className={styles.searchWrap}>
              <Search
                size={17}
                strokeWidth={2}
                className={styles.searchIcon}
                aria-hidden="true"
              />
              <input
                type="search"
                className={styles.searchInput}
                placeholder="Search by title, author, SKU, or code…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search books in stock"
              />
              {searchQuery && (
                <button
                  type="button"
                  className={styles.clearSearchBtn}
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                >
                  <X size={15} strokeWidth={2} />
                </button>
              )}
            </div>

            <div className={styles.filterRow}>
              <button
                type="button"
                className={`${styles.filterPill} ${
                  lowStockOnly ? styles.filterPillActive : ""
                }`}
                onClick={handleToggleLowFilter}
                aria-pressed={lowStockOnly}
              >
                <AlertTriangle size={15} strokeWidth={2} />
                <span>Low / Out of Stock</span>
                <span className={styles.filterPillCount}>
                  {summary.lowOrOutCount}
                </span>
              </button>

              {(searchQuery || lowStockOnly) && (
                <span className={styles.resultCount}>
                  {filteredBooks.length} of {books.length} shown
                </span>
              )}
            </div>
          </div>

          {/* Book Inventory List */}
          {books.length === 0 ? (
            <EmptyState
              icon={<Library size={24} strokeWidth={2} />}
              title="No books in stock yet"
              hint="Add your first book using Good Neighbours autofill or manual entry to start tracking shelf copies."
              actionLabel="Add First Book"
              onAction={() => setAddModalOpen(true)}
            />
          ) : filteredBooks.length === 0 ? (
            <EmptyState
              icon={<Search size={24} strokeWidth={2} />}
              title={
                lowStockOnly && !searchQuery
                  ? "Everything is well stocked"
                  : "No matching books found"
              }
              hint={
                lowStockOnly && !searchQuery
                  ? "No titles currently have 2 or fewer copies left."
                  : "Try a different title, author, SKU, or clear your active filters."
              }
              actionLabel="Show All Books"
              onAction={() => {
                setSearchQuery("");
                setLowStockOnly(false);
                updateUrlParams("inventory", false);
              }}
            />
          ) : (
            <div className={styles.bookList}>
              {filteredBooks.map((book) => {
                const qty = Number(book.qty_in_stock) || 0;
                const isOut = qty === 0;
                const isLow = qty >= 1 && qty <= 2;
                const skuDisplay = book.sku_number || book.code;

                return (
                  <article
                    key={book.id}
                    className={`${styles.bookCard} ${
                      isOut
                        ? styles.bookCardOut
                        : isLow
                        ? styles.bookCardLow
                        : ""
                    }`}
                    onClick={() => setEditingBook(book)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setEditingBook(book);
                      }
                    }}
                    aria-label={`Edit ${book.title}`}
                  >
                    <div className={styles.bookMain}>
                      <div className={styles.bookTitleRow}>
                        <span className={styles.bookTitle}>{book.title}</span>
                        {isOut && (
                          <StatusPill variant="danger" size="sm">
                            Out
                          </StatusPill>
                        )}
                        {isLow && (
                          <StatusPill variant="pending" size="sm">
                            Low
                          </StatusPill>
                        )}
                      </div>

                      <div className={styles.bookMeta}>
                        <span className={styles.bookAuthor}>
                          {book.author || "Unknown Author"}
                        </span>
                        {skuDisplay && (
                          <span className={styles.bookSku}>{skuDisplay}</span>
                        )}
                        {book.supplier && (
                          <span className={styles.supplierTag}>
                            {book.supplier}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className={styles.bookActionsRow}>
                      <div className={styles.priceGroup}>
                        <span className={styles.bookPrice}>
                          {formatRand(book.price)}
                        </span>
                        {book.retail > 0 && book.retail !== book.price && (
                          <span className={styles.bookRetail}>
                            Retail {formatRand(book.retail)}
                          </span>
                        )}
                      </div>

                      <div className={styles.rightControls}>
                        {/* Tactile Pill Quantity Stepper */}
                        <div
                          className={styles.stepper}
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                          role="group"
                          aria-label={`Quantity in stock for ${book.title}`}
                        >
                          <button
                            type="button"
                            className={styles.stepperBtn}
                            onClick={(e) => handleAdjustStock(e, book, -1)}
                            disabled={qty <= 0}
                            aria-label={`Decrease stock for ${book.title}`}
                          >
                            <Minus size={15} strokeWidth={2.25} />
                          </button>

                          <span
                            className={`${styles.stepperValue} ${
                              isOut
                                ? styles.stepperValueOut
                                : isLow
                                ? styles.stepperValueLow
                                : ""
                            }`}
                            aria-live="polite"
                          >
                            {qty}
                          </span>

                          <button
                            type="button"
                            className={styles.stepperBtn}
                            onClick={(e) => handleAdjustStock(e, book, 1)}
                            aria-label={`Increase stock for ${book.title}`}
                          >
                            <Plus size={15} strokeWidth={2.25} />
                          </button>
                        </div>

                        <button
                          type="button"
                          className={styles.editIconBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingBook(book);
                          }}
                          aria-label={`Edit details for ${book.title}`}
                          title="Edit book details"
                        >
                          <Pencil size={16} strokeWidth={2} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <SnapshotsTab
          snapshots={snapshots}
          onSnapshotsChange={setSnapshots}
        />
      )}

      {/* Add Book Modal */}
      <AddBookModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onBookCreated={handleBookCreated}
      />

      {/* Edit Book Modal */}
      <EditBookModal
        book={editingBook}
        onClose={() => setEditingBook(null)}
        onBookUpdated={handleBookUpdated}
        onBookDeleted={handleBookDeleted}
      />
    </div>
  );
}

export default StockClient;
