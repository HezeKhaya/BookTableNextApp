"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Clock, RefreshCw, LogOut } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/ToastContext";
import styles from "./page.module.css";

export default function PendingApprovalPage() {
  const router = useRouter();
  const { user, refreshUser, logout } = useAuth();
  const { showToast } = useToast();
  const [checking, setChecking] = useState(false);

  const handleCheckStatus = async () => {
    setChecking(true);
    try {
      const updated = await refreshUser();
      if (updated && updated.role_id > 1) {
        showToast("Account approved! Welcome to BookTable Admin.", "success");
        router.push("/");
        router.refresh();
      } else {
        showToast(
          "Still waiting for approval. Ask a System Admin to activate your account.",
          "info"
        );
      }
    } catch {
      showToast("Could not check status right now. Please try again.", "error");
    } finally {
      setChecking(false);
    }
  };

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <div className={styles.brandBadge} aria-hidden="true">
          <BookOpen size={24} strokeWidth={2} />
        </div>

        <div className={styles.pillWrap}>
          <StatusPill variant="pending" icon={<Clock size={14} strokeWidth={2} />}>
            Pending Approval
          </StatusPill>
        </div>

        <h1 className={styles.title}>Waiting for Admin Approval</h1>
        <p className={styles.message}>
          Your account has been created. Once a BookTable System Admin approves
          your staff access, you&apos;ll be able to record sales, manage orders,
          and update stock.
        </p>

        {user?.email && (
          <div className={styles.accountBox}>
            Signed in as{" "}
            <span className={styles.accountEmail}>{user.email}</span>
          </div>
        )}

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={handleCheckStatus}
            disabled={checking}
          >
            <RefreshCw
              size={17}
              strokeWidth={2}
              className={checking ? styles.spin : ""}
            />
            <span>{checking ? "Checking Status…" : "Check Status"}</span>
          </button>

          <button
            type="button"
            className={styles.softBtn}
            onClick={() => logout()}
          >
            <LogOut size={17} strokeWidth={2} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </main>
  );
}
