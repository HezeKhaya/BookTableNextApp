import React from "react";
import styles from "./StatusPill.module.css";

export type StatusPillVariant =
  | "paid"
  | "pending"
  | "requested"
  | "ready"
  | "collected"
  | "danger"
  | "neutral"
  | "primary";

export interface StatusPillProps {
  variant: StatusPillVariant;
  children: React.ReactNode;
  icon?: React.ReactNode;
  size?: "sm" | "md";
  className?: string;
}

export function StatusPill({
  variant,
  children,
  icon,
  size = "md",
  className,
}: StatusPillProps) {
  return (
    <span
      className={[
        styles.pill,
        styles[variant],
        size === "sm" ? styles.sm : "",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {icon && <span className={styles.icon}>{icon}</span>}
      {children}
    </span>
  );
}

export default StatusPill;
