"use client";

import React, { useState, useEffect, useRef } from "react";
import { Search, UserPlus, X, Loader2 } from "lucide-react";
import { Customer } from "@/types/database.types";
import { searchCustomers, createCustomer } from "@/app/actions/customers";
import { useToast } from "./ToastContext";
import styles from "./CustomerPicker.module.css";

export interface CustomerPickerProps {
  selectedCustomer: Customer | null;
  onSelect: (customer: Customer | null) => void;
  required?: boolean;
  label?: string;
  placeholder?: string;
  helperText?: string;
}

function getInitials(customer: Customer): string {
  const first = customer.first_name?.trim()[0] ?? "";
  const last = customer.last_name?.trim()[0] ?? "";
  return (first + last).toUpperCase() || "?";
}

export function CustomerPicker({
  selectedCustomer,
  onSelect,
  required = false,
  label = "Customer",
  placeholder = "Search by name or phone…",
  helperText,
}: CustomerPickerProps) {
  const { showToast } = useToast();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Customer[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  // Inline create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const searchRequestId = useRef(0);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setSearching(false);
      return;
    }

    const requestId = ++searchRequestId.current;
    setSearching(true);

    const timer = window.setTimeout(async () => {
      try {
        const res = await searchCustomers(trimmed);
        if (requestId !== searchRequestId.current) return;

        setResults(res.customers ?? []);
        setDropdownOpen(true);
      } catch (err) {
        console.error("Customer search error:", err);
        if (requestId === searchRequestId.current) {
          setResults([]);
        }
      } finally {
        if (requestId === searchRequestId.current) {
          setSearching(false);
        }
      }
    }, 220);

    return () => window.clearTimeout(timer);
  }, [query]);

  const handleSelectCustomer = (customer: Customer) => {
    onSelect(customer);
    setQuery("");
    setResults([]);
    setDropdownOpen(false);
    setShowCreateForm(false);
  };

  const openCreateForm = () => {
    setCreateError(null);
    // Pre-fill first name or phone from search query if helpful
    const trimmed = query.trim();
    if (trimmed) {
      if (/^[\d+\s-]+$/.test(trimmed)) {
        setPhone(trimmed.replace(/\s+/g, ""));
      } else {
        const parts = trimmed.split(/\s+/);
        setFirstName(parts[0] ?? "");
        if (parts.length > 1) {
          setLastName(parts.slice(1).join(" "));
        }
      }
    }
    setDropdownOpen(false);
    setShowCreateForm(true);
  };

  const handleCreateSubmit = async () => {
    setCreateError(null);

    if (!firstName.trim() || !lastName.trim() || !phone.trim()) {
      setCreateError("First name, last name, and phone number are required.");
      return;
    }

    setCreating(true);
    try {
      const res = await createCustomer({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
      });

      if (res.error || !res.customer) {
        setCreateError(res.error || "Could not save customer.");
        return;
      }

      handleSelectCustomer(res.customer);
      setFirstName("");
      setLastName("");
      setPhone("");
      setEmail("");
      showToast("Customer added", "success");
    } catch (err: unknown) {
      setCreateError(
        err instanceof Error ? err.message : "Failed to create customer."
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.labelRow}>
        <div className={styles.labelGroup}>
          <span className={styles.label}>{label}</span>
          <span
            className={`${styles.modeTag} ${
              required ? styles.modeTagRequired : ""
            }`}
          >
            {required ? "Required" : "Optional · Walk-in"}
          </span>
        </div>

        {!selectedCustomer && !showCreateForm && (
          <button
            type="button"
            className={styles.newToggleBtn}
            onClick={openCreateForm}
          >
            <UserPlus size={14} strokeWidth={2} />
            New Customer
          </button>
        )}
      </div>

      {selectedCustomer ? (
        <div className={styles.selectedCard}>
          <div className={styles.selectedInfo}>
            <span className={styles.avatar} aria-hidden="true">
              {getInitials(selectedCustomer)}
            </span>
            <div className={styles.selectedMeta}>
              <div className={styles.selectedName}>
                {selectedCustomer.first_name} {selectedCustomer.last_name}
              </div>
              <div className={styles.selectedPhone}>
                {selectedCustomer.phone_number}
              </div>
            </div>
          </div>
          <button
            type="button"
            className={styles.clearBtn}
            onClick={() => onSelect(null)}
            aria-label="Clear selected customer"
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>
      ) : showCreateForm ? (
        <div className={styles.createCard}>
          <div className={styles.createHeader}>
            <span className={styles.createTitle}>New Customer</span>
          </div>

          <div className={styles.createGrid}>
            <input
              type="text"
              className={styles.createInput}
              placeholder="First name *"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
            <input
              type="text"
              className={styles.createInput}
              placeholder="Last name *"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </div>

          <input
            type="tel"
            className={styles.createInput}
            placeholder="Phone number (e.g. 0821234567) *"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />

          <input
            type="email"
            className={styles.createInput}
            placeholder="Email (optional)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          {createError && <div className={styles.createError}>{createError}</div>}

          <div className={styles.createActions}>
            <button
              type="button"
              className={styles.cancelSmallBtn}
              onClick={() => {
                setShowCreateForm(false);
                setCreateError(null);
              }}
              disabled={creating}
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles.saveSmallBtn}
              onClick={handleCreateSubmit}
              disabled={creating}
            >
              {creating ? "Saving…" : "Save Customer"}
            </button>
          </div>
        </div>
      ) : (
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
            placeholder={placeholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => {
              if (query.trim()) setDropdownOpen(true);
            }}
          />
          {searching && (
            <Loader2
              size={16}
              strokeWidth={2}
              className={styles.spinner}
              aria-hidden="true"
            />
          )}

          {dropdownOpen && query.trim().length > 0 && !searching && (
            <div className={styles.dropdown} role="listbox">
              {results.length > 0 ? (
                results.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={styles.resultItem}
                    onClick={() => handleSelectCustomer(c)}
                    role="option"
                    aria-selected={false}
                  >
                    <span className={styles.resultName}>
                      {c.first_name} {c.last_name}
                    </span>
                    <span className={styles.resultPhone}>{c.phone_number}</span>
                  </button>
                ))
              ) : (
                <div className={styles.noResults}>
                  <span>No matching customer</span>
                  <button
                    type="button"
                    className={styles.inlineCreateLink}
                    onClick={openCreateForm}
                  >
                    + Add &ldquo;{query.trim()}&rdquo;
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {helperText && !selectedCustomer && !showCreateForm && (
        <span className={styles.helper}>{helperText}</span>
      )}
    </div>
  );
}

export default CustomerPicker;
