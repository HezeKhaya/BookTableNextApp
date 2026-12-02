import React from "react";
import Link from "next/link";
import styles from "./EmptyState.module.css";

export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  hint: string;
  actionLabel?: string;
  onAction?: () => void;
  actionHref?: string;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  hint,
  actionLabel,
  onAction,
  actionHref,
  className,
}: EmptyStateProps) {
  return (
    <div className={`${styles.card} ${className ?? ""}`}>
      <div className={styles.iconBadge} aria-hidden="true">
        {icon}
      </div>
      <h3 className={styles.title}>{title}</h3>
      <p className={styles.hint}>{hint}</p>
      {actionLabel && actionHref ? (
        <Link href={actionHref} className={styles.cta}>
          {actionLabel}
        </Link>
      ) : actionLabel && onAction ? (
        <button type="button" className={styles.cta} onClick={onAction}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export default EmptyState;
