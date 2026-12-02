"use client";

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useRef,
  ReactNode,
} from "react";
import { CheckCircle2, AlertCircle, Info } from "lucide-react";
import { Modal } from "./Modal";
import styles from "./Toast.module.css";

export type ToastType = "success" | "error" | "info";

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
}

interface PendingConfirm {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(
    null
  );
  const nextIdRef = useRef(1);

  const showToast = useCallback((message: string, type: ToastType = "success") => {
    const id = nextIdRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, message, type }]);

    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 2800);
  }, []);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      setPendingConfirm({ options, resolve });
    });
  }, []);

  const handleConfirmClose = useCallback(
    (result: boolean) => {
      if (pendingConfirm) {
        pendingConfirm.resolve(result);
        setPendingConfirm(null);
      }
    },
    [pendingConfirm]
  );

  return (
    <ToastContext.Provider value={{ showToast, confirm }}>
      {children}

      {toasts.length > 0 && (
        <div
          className={styles.container}
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {toasts.map((toast) => (
            <div key={toast.id} className={styles.toast}>
              <span
                className={`${styles.icon} ${
                  toast.type === "error"
                    ? styles.iconError
                    : toast.type === "info"
                    ? styles.iconInfo
                    : styles.iconSuccess
                }`}
                aria-hidden="true"
              >
                {toast.type === "error" ? (
                  <AlertCircle size={18} strokeWidth={2} />
                ) : toast.type === "info" ? (
                  <Info size={18} strokeWidth={2} />
                ) : (
                  <CheckCircle2 size={18} strokeWidth={2} />
                )}
              </span>
              <span className={styles.message}>{toast.message}</span>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={pendingConfirm !== null}
        onClose={() => handleConfirmClose(false)}
        title={pendingConfirm?.options.title}
        maxWidth={420}
        footer={
          <div className={styles.confirmActions}>
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={() => handleConfirmClose(false)}
            >
              {pendingConfirm?.options.cancelLabel ?? "Cancel"}
            </button>
            <button
              type="button"
              className={`${styles.confirmBtn} ${
                pendingConfirm?.options.destructive
                  ? styles.confirmBtnDestructive
                  : ""
              }`}
              onClick={() => handleConfirmClose(true)}
            >
              {pendingConfirm?.options.confirmLabel ?? "Confirm"}
            </button>
          </div>
        }
      >
        <p className={styles.confirmMessage}>
          {pendingConfirm?.options.message}
        </p>
      </Modal>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}

export function useConfirm() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useConfirm must be used within a ToastProvider");
  }
  return ctx.confirm;
}
