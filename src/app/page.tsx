import Link from "next/link";
import {
  Plus,
  Upload,
  CreditCard,
  ClipboardCheck,
  Sparkles,
} from "lucide-react";
import { AdminShell } from "@/components/layout/AdminShell";
import { StatusPill, StatusPillVariant } from "@/components/ui/StatusPill";
import { EmptyState } from "@/components/ui/EmptyState";
import { getDashboardData } from "@/app/actions/dashboard";
import { createClient } from "@/utils/supabase/server";
import styles from "./page.module.css";

export const dynamic = "force-dynamic";

function formatRand(amount: number): string {
  const num = Number(amount) || 0;
  return `R ${num.toLocaleString("en-ZA", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-ZA", {
    day: "numeric",
    month: "short",
  });
}

function mapActivityStatus(status: string): {
  variant: StatusPillVariant;
  label: string;
} {
  switch (status.toUpperCase()) {
    case "PAID":
      return { variant: "paid", label: "Paid" };
    case "PENDING":
      return { variant: "pending", label: "Pending EFT" };
    case "REQUESTED":
      return { variant: "requested", label: "Requested" };
    case "READY":
      return { variant: "ready", label: "Ready" };
    case "COLLECTED":
      return { variant: "collected", label: "Collected" };
    default:
      return { variant: "neutral", label: status };
  }
}

export default async function DashboardPage() {
  const [dashboardRes, supabase] = await Promise.all([
    getDashboardData(),
    createClient(),
  ]);

  const data = dashboardRes.data ?? {
    pendingEftCount: 0,
    requestedOrdersCount: 0,
    readyOrdersCount: 0,
    outOfStockCount: 0,
    lowStockCount: 0,
    pendingUsersCount: 0,
    recentActivity: [],
  };

  let firstName = "";
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data: profile } = await supabase
        .from("users")
        .select("first_name")
        .eq("id", user.id)
        .maybeSingle();
      firstName =
        profile?.first_name ||
        (typeof user.user_metadata?.first_name === "string"
          ? user.user_metadata.first_name
          : "");
    }
  } catch {
    // Non-critical greeting personalization
  }

  const greeting = firstName ? `Welcome back, ${firstName}` : "Welcome back";

  return (
    <AdminShell
      counts={{
        pendingEftCount: data.pendingEftCount,
        readyOrdersCount: data.readyOrdersCount,
        pendingUsersCount: data.pendingUsersCount,
      }}
    >
      <div className={styles.page}>
        {/* ── Welcome Hero Strip ── */}
        <section className={styles.hero} aria-label="Quick actions">
          <div className={styles.heroTop}>
            <span className={styles.heroGreeting}>{greeting}</span>
            <h1 className={styles.heroTitle}>Sunday Book Table</h1>
          </div>

          <div className={styles.heroActions}>
            <Link href="/sales?new=1" className={styles.heroPrimaryBtn}>
              <Plus size={17} strokeWidth={2.25} />
              <span>New Sale</span>
            </Link>
            <Link href="/orders?new=1" className={styles.heroSecondaryBtn}>
              <Plus size={17} strokeWidth={2.25} />
              <span>New Order</span>
            </Link>
            <Link
              href="/invoices?new=1"
              className={`${styles.heroSecondaryBtn} ${styles.desktopOnlyAction}`}
            >
              <Upload size={16} strokeWidth={2} />
              <span>Upload Invoice</span>
            </Link>
          </div>
        </section>

        {/* ── 4 Tonal Pastel KPI Tiles ── */}
        <section className={styles.kpiGrid} aria-label="Book table overview">
          <Link
            href="/sales?status=PENDING"
            className={`${styles.kpiTile} ${styles.kpiPending}`}
          >
            <div>
              <div className={styles.kpiHeading}>Pending EFTs</div>
              <div className={styles.kpiNumber}>{data.pendingEftCount}</div>
            </div>
            <span className={styles.kpiCta}>Upload PoP &rarr;</span>
          </Link>

          <Link
            href="/orders?status=REQUESTED"
            className={`${styles.kpiTile} ${styles.kpiRequested}`}
          >
            <div>
              <div className={styles.kpiHeading}>Outstanding Orders</div>
              <div className={styles.kpiNumber}>
                {data.requestedOrdersCount}
              </div>
            </div>
            <span className={styles.kpiCta}>Mark as Ready &rarr;</span>
          </Link>

          <Link
            href="/orders?status=READY"
            className={`${styles.kpiTile} ${styles.kpiReady}`}
          >
            <div>
              <div className={styles.kpiHeading}>Ready for Pickup</div>
              <div className={styles.kpiNumber}>{data.readyOrdersCount}</div>
            </div>
            <span className={styles.kpiCta}>Collect &amp; Pay &rarr;</span>
          </Link>

          <Link
            href="/stock?filter=low"
            className={`${styles.kpiTile} ${styles.kpiDanger}`}
          >
            <div>
              <div className={styles.kpiHeading}>Out of Stock</div>
              <div className={styles.kpiNumber}>{data.outOfStockCount}</div>
            </div>
            <span className={styles.kpiCta}>Restock list &rarr;</span>
          </Link>
        </section>

        {/* ── Recent Activity Card ── */}
        {data.recentActivity.length === 0 ? (
          <EmptyState
            icon={<Sparkles size={24} strokeWidth={2} />}
            title="No recent activity yet"
            hint="Sales and customer orders recorded at the Sunday book table will appear here."
            actionLabel="Record First Sale"
            actionHref="/sales?new=1"
          />
        ) : (
          <section className={styles.activityCard} aria-label="Recent activity">
            <div className={styles.activityHeader}>
              <h2 className={styles.activityTitle}>Recent Activity</h2>
              <div className={styles.activityLinks}>
                <Link href="/sales" className={styles.activityLink}>
                  Sales
                </Link>
                <Link href="/orders" className={styles.activityLink}>
                  Orders
                </Link>
              </div>
            </div>

            <div className={styles.activityList}>
              {data.recentActivity.map((item) => {
                const badge = mapActivityStatus(item.status);
                const href = item.kind === "SALE" ? "/sales" : "/orders";
                const dateLabel = formatShortDate(item.createdAt);
                const metaLine = [
                  item.subtitle,
                  item.paymentType,
                  dateLabel,
                ]
                  .filter(Boolean)
                  .join(" · ");

                return (
                  <Link
                    key={`${item.kind}-${item.id}`}
                    href={href}
                    className={styles.activityRow}
                  >
                    <div className={styles.activityLeft}>
                      <span className={styles.activityIcon} aria-hidden="true">
                        {item.kind === "SALE" ? (
                          <CreditCard size={18} strokeWidth={2} />
                        ) : (
                          <ClipboardCheck size={18} strokeWidth={2} />
                        )}
                      </span>
                      <div className={styles.activityMeta}>
                        <div className={styles.activityItemTitle}>
                          {item.title}
                        </div>
                        <div className={styles.activityItemSub}>{metaLine}</div>
                      </div>
                    </div>

                    <div className={styles.activityRight}>
                      <span className={styles.activityAmount}>
                        {formatRand(item.amount)}
                      </span>
                      <StatusPill variant={badge.variant} size="sm">
                        {badge.label}
                      </StatusPill>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </AdminShell>
  );
}
