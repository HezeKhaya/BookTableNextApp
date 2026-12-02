"use client";

import React, { useState, useMemo } from "react";
import {
  Camera,
  Loader2,
  Eye,
  User as UserIcon,
  Search,
  X,
  ClipboardList,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/ToastContext";
import { StockSnapshot } from "@/types/database.types";
import { createStockSnapshot, getStockSnapshots } from "@/app/actions/book";
import styles from "./Stock.module.css";

interface SnapshotsTabProps {
  snapshots: StockSnapshot[];
  onSnapshotsChange: (snapshots: StockSnapshot[]) => void;
}

function formatRand(amount: number): string {
  const num = Number(amount) || 0;
  return `R ${num.toLocaleString("en-ZA", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatSnapshotDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-ZA", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function SnapshotsTab({
  snapshots,
  onSnapshotsChange,
}: SnapshotsTabProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [recording, setRecording] = useState(false);
  const [selectedSnapshot, setSelectedSnapshot] =
    useState<StockSnapshot | null>(null);
  const [detailSearch, setDetailSearch] = useState("");

  const handleRecordSnapshot = async () => {
    if (!user?.id) {
      showToast("Please wait for your session to finish loading.", "error");
      return;
    }

    setRecording(true);
    try {
      const res = await createStockSnapshot(user.id);
      if (res.error || !res.snapshot) {
        showToast(res.error || "Failed to record snapshot.", "error");
        return;
      }

      const refreshed = await getStockSnapshots();
      if (!refreshed.error && refreshed.snapshots) {
        onSnapshotsChange(refreshed.snapshots);
      } else {
        const enriched: StockSnapshot = {
          ...res.snapshot,
          created_by_user: {
            first_name: user.first_name || "You",
          },
        };
        onSnapshotsChange([enriched, ...snapshots]);
      }

      showToast("Stock snapshot recorded", "success");
    } catch (err) {
      console.error("Failed to create snapshot:", err);
      showToast("Failed to record snapshot.", "error");
    } finally {
      setRecording(false);
    }
  };

  const filteredDetailItems = useMemo(() => {
    if (!selectedSnapshot || !Array.isArray(selectedSnapshot.data)) return [];
    const q = detailSearch.trim().toLowerCase();
    const sorted = [...selectedSnapshot.data].sort((a, b) =>
      (a.title || "").localeCompare(b.title || "")
    );
    if (!q) return sorted;
    return sorted.filter(
      (item) =>
        (item.title || "").toLowerCase().includes(q) ||
        (item.author || "").toLowerCase().includes(q) ||
        (item.sku_number || "").toLowerCase().includes(q)
    );
  }, [selectedSnapshot, detailSearch]);

  return (
    <>
      {/* Top Highlighted Primary-Soft Banner */}
      <section className={styles.snapshotBanner} aria-label="Record snapshot">
        <div className={styles.snapshotBannerText}>
          <span className={styles.snapshotBannerIcon} aria-hidden="true">
            <Camera size={20} strokeWidth={2} />
          </span>
          <div>
            <h2 className={styles.snapshotBannerTitle}>
              Point-in-Time Stock Audit
            </h2>
            <p className={styles.snapshotBannerDesc}>
              Capture a permanent record of current book quantities and total
              stock value for church financial reporting.
            </p>
          </div>
        </div>

        <button
          type="button"
          className={styles.primaryBtn}
          onClick={handleRecordSnapshot}
          disabled={recording || !user?.id}
        >
          {recording ? (
            <>
              <Loader2 size={16} strokeWidth={2} className={styles.spin} />
              <span>Recording…</span>
            </>
          ) : (
            <>
              <Camera size={16} strokeWidth={2} />
              <span>Record New Snapshot</span>
            </>
          )}
        </button>
      </section>

      {/* Historical Audit Cards */}
      {snapshots.length === 0 ? (
        <EmptyState
          icon={<ClipboardList size={24} strokeWidth={2} />}
          title="No stock snapshots yet"
          hint="Record your first snapshot after a Sunday stock count to keep an audit trail of copies and total value."
          actionLabel="Record New Snapshot"
          onAction={handleRecordSnapshot}
        />
      ) : (
        <div className={styles.snapshotList}>
          {snapshots.map((snap) => {
            const titleCount = Array.isArray(snap.data) ? snap.data.length : 0;
            const capturedBy = snap.created_by_user?.first_name || "Unknown";

            return (
              <article key={snap.id} className={styles.snapshotCard}>
                <div className={styles.snapshotCardTop}>
                  <div>
                    <div className={styles.snapshotDate}>
                      {formatSnapshotDate(snap.snapshot_date)}
                    </div>
                    <div className={styles.snapshotBy}>
                      <UserIcon size={13} strokeWidth={2} />
                      <span>Captured by {capturedBy}</span>
                    </div>
                  </div>
                </div>

                <div className={styles.snapshotMetrics}>
                  <div className={styles.snapshotMetric}>
                    <span className={styles.snapshotMetricLabel}>Titles</span>
                    <span className={styles.snapshotMetricValue}>
                      {titleCount.toLocaleString("en-ZA")}
                    </span>
                  </div>
                  <div className={styles.snapshotMetric}>
                    <span className={styles.snapshotMetricLabel}>
                      Total Books
                    </span>
                    <span className={styles.snapshotMetricValue}>
                      {(snap.total_books_count ?? 0).toLocaleString("en-ZA")}
                    </span>
                  </div>
                  <div className={styles.snapshotMetric}>
                    <span className={styles.snapshotMetricLabel}>
                      Total Value
                    </span>
                    <span className={styles.snapshotMetricValue}>
                      {formatRand(snap.total_value)}
                    </span>
                  </div>
                </div>

                <div className={styles.snapshotCardFooter}>
                  <button
                    type="button"
                    className={styles.viewDetailsBtn}
                    onClick={() => {
                      setDetailSearch("");
                      setSelectedSnapshot(snap);
                    }}
                  >
                    <Eye size={16} strokeWidth={2} />
                    <span>View Details</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Snapshot Details Modal */}
      <Modal
        open={selectedSnapshot !== null}
        onClose={() => setSelectedSnapshot(null)}
        title="Snapshot Details"
        subtitle={
          selectedSnapshot
            ? `${formatSnapshotDate(selectedSnapshot.snapshot_date)} · Captured by ${
                selectedSnapshot.created_by_user?.first_name || "Unknown"
              }`
            : undefined
        }
        maxWidth={780}
        footer={
          <button
            type="button"
            className={styles.softBtn}
            onClick={() => setSelectedSnapshot(null)}
          >
            Close
          </button>
        }
      >
        {selectedSnapshot && (
          <>
            <div className={styles.snapshotDetailSummary}>
              <div className={styles.detailStat}>
                <div className={styles.detailStatLabel}>Titles</div>
                <div className={styles.detailStatValue}>
                  {(selectedSnapshot.data?.length ?? 0).toLocaleString("en-ZA")}
                </div>
              </div>
              <div className={styles.detailStat}>
                <div className={styles.detailStatLabel}>Total Copies</div>
                <div className={styles.detailStatValue}>
                  {(selectedSnapshot.total_books_count ?? 0).toLocaleString(
                    "en-ZA"
                  )}
                </div>
              </div>
              <div className={styles.detailStat}>
                <div className={styles.detailStatLabel}>Inventory Value</div>
                <div className={styles.detailStatValue}>
                  {formatRand(selectedSnapshot.total_value)}
                </div>
              </div>
              <div className={styles.detailStat}>
                <div className={styles.detailStatLabel}>Captured By</div>
                <div className={styles.detailStatValue}>
                  {selectedSnapshot.created_by_user?.first_name || "Unknown"}
                </div>
              </div>
            </div>

            <div className={styles.searchWrap} style={{ marginBottom: 12 }}>
              <Search
                size={16}
                strokeWidth={2}
                className={styles.searchIcon}
                aria-hidden="true"
              />
              <input
                type="search"
                className={styles.searchInput}
                placeholder="Filter snapshot by title, author, or SKU…"
                value={detailSearch}
                onChange={(e) => setDetailSearch(e.target.value)}
                aria-label="Filter snapshot books"
              />
              {detailSearch && (
                <button
                  type="button"
                  className={styles.clearSearchBtn}
                  onClick={() => setDetailSearch("")}
                  aria-label="Clear filter"
                >
                  <X size={15} strokeWidth={2} />
                </button>
              )}
            </div>

            {filteredDetailItems.length === 0 ? (
              <EmptyState
                icon={<Search size={22} strokeWidth={2} />}
                title="No matching books"
                hint="Try a different title, author, or SKU."
              />
            ) : (
              <div className={styles.tableScroll}>
                <table className={styles.detailTable}>
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Title</th>
                      <th>Author</th>
                      <th className={styles.numCol}>Qty</th>
                      <th className={styles.numCol}>Price</th>
                      <th className={styles.numCol}>Line Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDetailItems.map((item, index) => {
                      const lineValue =
                        (Number(item.qty_in_stock) || 0) *
                        (Number(item.price) || 0);
                      return (
                        <tr key={`${item.id}-${index}`}>
                          <td className={styles.monoCell}>
                            {item.sku_number || "—"}
                          </td>
                          <td className={styles.detailTitleCell}>
                            {item.title}
                          </td>
                          <td className={styles.detailAuthorCell}>
                            {item.author}
                          </td>
                          <td className={styles.numCol}>
                            {(item.qty_in_stock ?? 0).toLocaleString("en-ZA")}
                          </td>
                          <td className={styles.numCol}>
                            {formatRand(item.price)}
                          </td>
                          <td className={styles.numCol}>
                            <strong>{formatRand(lineValue)}</strong>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Modal>
    </>
  );
}

export default SnapshotsTab;
