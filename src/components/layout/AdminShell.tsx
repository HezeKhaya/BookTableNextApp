"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Home,
  CreditCard,
  ClipboardCheck,
  Library,
  FileText,
  Users,
  Plus,
  LogOut,
  Upload,
  ChevronRight,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { getDashboardData } from "@/app/actions/dashboard";
import { Modal } from "@/components/ui/Modal";
import styles from "./AdminShell.module.css";

export interface NavBadgeCounts {
  pendingEftCount: number;
  readyOrdersCount: number;
  pendingUsersCount: number;
}

export interface AdminShellProps {
  children: React.ReactNode;
  counts?: Partial<NavBadgeCounts>;
}

function getUserInitials(
  firstName?: string | null,
  lastName?: string | null,
  email?: string | null
): string {
  const f = firstName?.trim()[0] ?? "";
  const l = lastName?.trim()[0] ?? "";
  if (f || l) return (f + l).toUpperCase();
  if (email) return email.slice(0, 2).toUpperCase();
  return "BT";
}

export function AdminShell({ children, counts: providedCounts }: AdminShellProps) {
  const pathname = usePathname();
  const { user, role, logout } = useAuth();

  const [fetchedCounts, setFetchedCounts] = useState<NavBadgeCounts>({
    pendingEftCount: providedCounts?.pendingEftCount ?? 0,
    readyOrdersCount: providedCounts?.readyOrdersCount ?? 0,
    pendingUsersCount: providedCounts?.pendingUsersCount ?? 0,
  });

  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);

  const hasProvidedCounts = providedCounts !== undefined;

  useEffect(() => {
    if (hasProvidedCounts) return;

    let active = true;
    getDashboardData()
      .then((res) => {
        if (!active || !res?.data) return;
        setFetchedCounts({
          pendingEftCount: res.data.pendingEftCount ?? 0,
          readyOrdersCount: res.data.readyOrdersCount ?? 0,
          pendingUsersCount: res.data.pendingUsersCount ?? 0,
        });
      })
      .catch((err) => {
        console.error("Failed to fetch nav badge counts:", err);
      });

    return () => {
      active = false;
    };
  }, [hasProvidedCounts, pathname]);

  const counts: NavBadgeCounts = hasProvidedCounts
    ? {
        pendingEftCount: providedCounts?.pendingEftCount ?? 0,
        readyOrdersCount: providedCounts?.readyOrdersCount ?? 0,
        pendingUsersCount: providedCounts?.pendingUsersCount ?? 0,
      }
    : fetchedCounts;

  const isRouteActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const displayName = user
    ? `${user.first_name ?? ""} ${user.last_name ?? ""}`.trim() || user.email
    : "BookTable Staff";
  const initials = getUserInitials(
    user?.first_name,
    user?.last_name,
    user?.email
  );
  const displayRole = role ?? "Book Keeper";

  const sidebarNavItems = [
    {
      href: "/",
      label: "Home",
      icon: Home,
      badge: 0,
      badgeTone: "pending" as const,
    },
    {
      href: "/sales",
      label: "Sales",
      icon: CreditCard,
      badge: counts.pendingEftCount,
      badgeTone: "pending" as const,
    },
    {
      href: "/orders",
      label: "Orders",
      icon: ClipboardCheck,
      badge: counts.readyOrdersCount,
      badgeTone: "ready" as const,
    },
    {
      href: "/stock",
      label: "Stock",
      icon: Library,
      badge: 0,
      badgeTone: "pending" as const,
    },
    {
      href: "/invoices",
      label: "Invoices",
      icon: FileText,
      badge: 0,
      badgeTone: "pending" as const,
    },
    {
      href: "/users",
      label: "Users",
      icon: Users,
      badge: counts.pendingUsersCount,
      badgeTone: "pending" as const,
    },
  ];

  return (
    <div className={styles.shell}>
      {/* ── Desktop Persistent Left Sidebar ── */}
      <aside className={styles.sidebar} aria-label="Primary navigation">
        <Link href="/" className={styles.sidebarBrand}>
          <span className={styles.sidebarBrandIcon} aria-hidden="true">
            <BookOpen size={20} strokeWidth={2} />
          </span>
          <div>
            <div className={styles.sidebarBrandName}>BookTable</div>
            <div className={styles.sidebarBrandSub}>Admin</div>
          </div>
        </Link>

        <nav className={styles.sidebarNav}>
          {sidebarNavItems.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`${styles.navItem} ${
                  active ? styles.navItemActive : ""
                }`}
                aria-current={active ? "page" : undefined}
              >
                <span className={styles.navItemLeft}>
                  <Icon size={19} strokeWidth={2} />
                  <span>{item.label}</span>
                </span>
                {item.badge > 0 && (
                  <span
                    className={`${styles.navBadge} ${
                      item.badgeTone === "ready"
                        ? styles.navBadgeReady
                        : styles.navBadgePending
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className={styles.profileCard}>
          <div className={styles.profileTop}>
            <span className={styles.profileAvatar} aria-hidden="true">
              {initials}
            </span>
            <div className={styles.profileMeta}>
              <div className={styles.profileName}>{displayName}</div>
              <div className={styles.profileRole}>{displayRole}</div>
            </div>
          </div>
          <button
            type="button"
            className={styles.signOutBtn}
            onClick={() => logout()}
          >
            <LogOut size={15} strokeWidth={2} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* ── Mobile Compact Top Header ── */}
      <header className={styles.mobileHeader}>
        <Link href="/" className={styles.mobileBrand}>
          <span className={styles.mobileBrandIcon} aria-hidden="true">
            <BookOpen size={18} strokeWidth={2} />
          </span>
          <span className={styles.mobileBrandText}>BookTable</span>
        </Link>

        <div className={styles.mobileHeaderRight}>
          <Link
            href="/invoices"
            className={`${styles.invoicesPill} ${
              isRouteActive("/invoices") ? styles.invoicesPillActive : ""
            }`}
          >
            <FileText size={15} strokeWidth={2} />
            <span>Invoices</span>
          </Link>

          <button
            type="button"
            className={styles.avatarBtn}
            onClick={() => setAccountSheetOpen(true)}
            aria-label="Account and team menu"
          >
            {initials}
            {counts.pendingUsersCount > 0 && (
              <span className={styles.avatarDot} aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* ── Main Content Column ── */}
      <main className={styles.main}>
        <div className={styles.contentInner}>{children}</div>
      </main>

      {/* ── Mobile Floating Bottom Pill Dock ── */}
      <div className={styles.mobileDockWrap}>
        <nav className={styles.mobileDock} aria-label="Bottom navigation">
          <Link
            href="/"
            className={`${styles.dockItem} ${
              isRouteActive("/") ? styles.dockItemActive : ""
            }`}
            aria-current={isRouteActive("/") ? "page" : undefined}
          >
            <span className={styles.dockIconWrap}>
              <Home size={20} strokeWidth={2} />
            </span>
            <span className={styles.dockLabel}>Home</span>
          </Link>

          <Link
            href="/sales"
            className={`${styles.dockItem} ${
              isRouteActive("/sales") ? styles.dockItemActive : ""
            }`}
            aria-current={isRouteActive("/sales") ? "page" : undefined}
          >
            <span className={styles.dockIconWrap}>
              <CreditCard size={20} strokeWidth={2} />
              {counts.pendingEftCount > 0 && (
                <span className={styles.dockDotPending} aria-hidden="true" />
              )}
            </span>
            <span className={styles.dockLabel}>Sales</span>
          </Link>

          <div className={styles.fabSlot}>
            <button
              type="button"
              className={styles.fabBtn}
              onClick={() => setQuickActionsOpen(true)}
              aria-label="Open Quick Actions"
            >
              <Plus size={24} strokeWidth={2.25} />
            </button>
          </div>

          <Link
            href="/orders"
            className={`${styles.dockItem} ${
              isRouteActive("/orders") ? styles.dockItemActive : ""
            }`}
            aria-current={isRouteActive("/orders") ? "page" : undefined}
          >
            <span className={styles.dockIconWrap}>
              <ClipboardCheck size={20} strokeWidth={2} />
              {counts.readyOrdersCount > 0 && (
                <span className={styles.dockDotReady} aria-hidden="true" />
              )}
            </span>
            <span className={styles.dockLabel}>Orders</span>
          </Link>

          <Link
            href="/stock"
            className={`${styles.dockItem} ${
              isRouteActive("/stock") ? styles.dockItemActive : ""
            }`}
            aria-current={isRouteActive("/stock") ? "page" : undefined}
          >
            <span className={styles.dockIconWrap}>
              <Library size={20} strokeWidth={2} />
            </span>
            <span className={styles.dockLabel}>Stock</span>
          </Link>
        </nav>
      </div>

      {/* ── Mobile Quick Actions Bottom Sheet ── */}
      <Modal
        open={quickActionsOpen}
        onClose={() => setQuickActionsOpen(false)}
        title="Quick Actions"
        subtitle="Record a Sunday sale, order, or supplier invoice"
      >
        <div className={styles.quickGrid}>
          <Link
            href="/sales?new=1"
            className={`${styles.quickActionCard} ${styles.quickActionPrimary}`}
            onClick={() => setQuickActionsOpen(false)}
          >
            <span className={styles.quickActionIcon} aria-hidden="true">
              <CreditCard size={20} strokeWidth={2} />
            </span>
            <div className={styles.quickActionBody}>
              <div className={styles.quickActionTitle}>New Sale</div>
              <div className={styles.quickActionDesc}>
                Record an in-stock cash or EFT book sale
              </div>
            </div>
            <ChevronRight size={18} strokeWidth={2} />
          </Link>

          <Link
            href="/orders?new=1"
            className={styles.quickActionCard}
            onClick={() => setQuickActionsOpen(false)}
          >
            <span className={styles.quickActionIcon} aria-hidden="true">
              <ClipboardCheck size={20} strokeWidth={2} />
            </span>
            <div className={styles.quickActionBody}>
              <div className={styles.quickActionTitle}>New Customer Order</div>
              <div className={styles.quickActionDesc}>
                Request out-of-stock titles for a church member
              </div>
            </div>
            <ChevronRight size={18} strokeWidth={2} />
          </Link>

          <Link
            href="/invoices?new=1"
            className={styles.quickActionCard}
            onClick={() => setQuickActionsOpen(false)}
          >
            <span className={styles.quickActionIcon} aria-hidden="true">
              <Upload size={20} strokeWidth={2} />
            </span>
            <div className={styles.quickActionBody}>
              <div className={styles.quickActionTitle}>
                Upload Supplier Invoice
              </div>
              <div className={styles.quickActionDesc}>
                Log a PDF or photo of a supplier invoice
              </div>
            </div>
            <ChevronRight size={18} strokeWidth={2} />
          </Link>

          <div className={styles.quickDivider} />

          <div className={styles.quickShortcuts}>
            <Link
              href="/invoices"
              className={styles.shortcutBtn}
              onClick={() => setQuickActionsOpen(false)}
            >
              <FileText size={16} strokeWidth={2} />
              <span>Invoices</span>
            </Link>

            <Link
              href="/users"
              className={styles.shortcutBtn}
              onClick={() => setQuickActionsOpen(false)}
            >
              <Users size={16} strokeWidth={2} />
              <span>Users</span>
              {counts.pendingUsersCount > 0 && (
                <span className={styles.shortcutBadge}>
                  {counts.pendingUsersCount}
                </span>
              )}
            </Link>
          </div>
        </div>
      </Modal>

      {/* ── Mobile Account & Team Sheet ── */}
      <Modal
        open={accountSheetOpen}
        onClose={() => setAccountSheetOpen(false)}
        title="Account"
      >
        <div className={styles.accountSheetCard}>
          <span className={styles.accountAvatarLg} aria-hidden="true">
            {initials}
          </span>
          <div>
            <div className={styles.accountName}>{displayName}</div>
            <div className={styles.accountRole}>{displayRole}</div>
          </div>
        </div>

        <div className={styles.accountActions}>
          <Link
            href="/users"
            className={styles.accountLinkBtn}
            onClick={() => setAccountSheetOpen(false)}
          >
            <span className={styles.accountLinkLeft}>
              <Users size={18} strokeWidth={2} />
              <span>Manage Staff &amp; Approvals</span>
            </span>
            {counts.pendingUsersCount > 0 ? (
              <span className={styles.shortcutBadge}>
                {counts.pendingUsersCount} pending
              </span>
            ) : (
              <ChevronRight size={18} strokeWidth={2} />
            )}
          </Link>

          <button
            type="button"
            className={styles.signOutFullBtn}
            onClick={() => {
              setAccountSheetOpen(false);
              logout();
            }}
          >
            <LogOut size={17} strokeWidth={2} />
            <span>Sign Out</span>
          </button>
        </div>
      </Modal>
    </div>
  );
}

export default AdminShell;
