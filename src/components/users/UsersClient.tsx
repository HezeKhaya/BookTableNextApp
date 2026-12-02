"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Users as UsersIcon,
  UserCheck,
  Clock,
  ShieldCheck,
  Phone,
  Pencil,
  Check,
  X,
  ChevronDown,
  Info,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { StatusPill } from "@/components/ui/StatusPill";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast, useConfirm } from "@/components/ui/ToastContext";
import {
  UserWithRole,
  approveUser,
  updateUserRole,
  updateUserPhone,
} from "@/app/actions/user-management";
import styles from "./Users.module.css";

interface UsersClientProps {
  initialUsers: UserWithRole[];
  initialError?: string;
}

const ROLE_OPTIONS = [
  { id: 1, label: "Pending / General" },
  { id: 2, label: "Book Keeper" },
  { id: 3, label: "System Admin" },
] as const;

function getRoleLabel(roleId: number): string {
  switch (roleId) {
    case 3:
      return "System Admin";
    case 2:
      return "Book Keeper";
    default:
      return "Pending Approval";
  }
}

function getInitials(u: Pick<UserWithRole, "first_name" | "last_name" | "email">): string {
  const f = u.first_name?.trim()[0] ?? "";
  const l = u.last_name?.trim()[0] ?? "";
  if (f || l) return (f + l).toUpperCase();
  if (u.email) return u.email.slice(0, 2).toUpperCase();
  return "BT";
}

function getFullName(u: Pick<UserWithRole, "first_name" | "last_name" | "email">): string {
  const full = `${u.first_name ?? ""} ${u.last_name ?? ""}`.trim();
  return full || u.email || "Unnamed User";
}

export function UsersClient({ initialUsers, initialError }: UsersClientProps) {
  const router = useRouter();
  const { user, role, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();

  const [users, setUsers] = useState<UserWithRole[]>(initialUsers);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);

  // Inline phone editing state
  const [editingPhoneUserId, setEditingPhoneUserId] = useState<string | null>(
    null
  );
  const [phoneDraft, setPhoneDraft] = useState("");
  const [savingPhone, setSavingPhone] = useState(false);

  useEffect(() => {
    setUsers(initialUsers);
  }, [initialUsers]);

  useEffect(() => {
    if (initialError) {
      showToast(initialError, "error");
    }
  }, [initialError, showToast]);

  const isSystemAdmin =
    user?.role_id === 3 || role === "System Admin";

  const { pendingUsers, activeTeam } = useMemo(() => {
    const pending: UserWithRole[] = [];
    const active: UserWithRole[] = [];

    for (const u of users) {
      if (u.role_id === 1) {
        pending.push(u);
      } else {
        active.push(u);
      }
    }

    // Sort active team: System Admins first, then Book Keepers, then alphabetically
    active.sort((a, b) => {
      if (b.role_id !== a.role_id) return b.role_id - a.role_id;
      return getFullName(a).localeCompare(getFullName(b));
    });

    pending.sort((a, b) => getFullName(a).localeCompare(getFullName(b)));

    return { pendingUsers: pending, activeTeam: active };
  }, [users]);

  const handleApprove = async (target: UserWithRole) => {
    if (!isSystemAdmin || !user?.id) return;

    setApprovingId(target.id);
    try {
      const res = await approveUser(target.id, user.id);
      if (res.error) {
        showToast(res.error, "error");
        return;
      }

      setUsers((prev) =>
        prev.map((u) =>
          u.id === target.id
            ? { ...u, role_id: 2, role_name: "Book Keeper" }
            : u
        )
      );
      showToast(`Approved ${getFullName(target)} as Book Keeper`, "success");
      router.refresh();
    } catch (err) {
      console.error("Failed to approve user:", err);
      showToast("Could not approve user.", "error");
    } finally {
      setApprovingId(null);
    }
  };

  const handleRoleChange = async (target: UserWithRole, nextRoleId: number) => {
    if (!isSystemAdmin || !user?.id || target.id === user.id) return;
    if (nextRoleId === target.role_id) return;

    if (nextRoleId === 1) {
      const ok = await confirm({
        title: "Move to Pending Approval?",
        message: `Changing ${getFullName(target)} to Pending / General will pause their admin access until approved again.`,
        confirmLabel: "Move to Pending",
        cancelLabel: "Cancel",
        destructive: true,
      });
      if (!ok) return;
    }

    setUpdatingRoleId(target.id);
    try {
      const res = await updateUserRole(target.id, nextRoleId, user.id);
      if (res.error) {
        showToast(res.error, "error");
        return;
      }

      const nextLabel = getRoleLabel(nextRoleId);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === target.id
            ? { ...u, role_id: nextRoleId, role_name: nextLabel }
            : u
        )
      );
      showToast(`Updated ${getFullName(target)} to ${nextLabel}`, "success");
      router.refresh();
    } catch (err) {
      console.error("Failed to update role:", err);
      showToast("Failed to update user role.", "error");
    } finally {
      setUpdatingRoleId(null);
    }
  };

  const startPhoneEdit = (target: UserWithRole) => {
    setEditingPhoneUserId(target.id);
    setPhoneDraft(target.phone_number || "");
  };

  const cancelPhoneEdit = () => {
    setEditingPhoneUserId(null);
    setPhoneDraft("");
  };

  const handleSavePhone = async (target: UserWithRole) => {
    if (!isSystemAdmin || !user?.id) return;

    setSavingPhone(true);
    try {
      const trimmed = phoneDraft.trim();
      const res = await updateUserPhone(target.id, trimmed, user.id);
      if (res.error) {
        showToast(res.error, "error");
        return;
      }

      setUsers((prev) =>
        prev.map((u) =>
          u.id === target.id ? { ...u, phone_number: trimmed } : u
        )
      );
      setEditingPhoneUserId(null);
      setPhoneDraft("");
      showToast(`Updated phone number for ${getFullName(target)}`, "success");
    } catch (err) {
      console.error("Failed to update phone:", err);
      showToast("Failed to update phone number.", "error");
    } finally {
      setSavingPhone(false);
    }
  };

  return (
    <div className={styles.page}>
      {/* Page Header */}
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <span className={styles.titleIcon} aria-hidden="true">
            <UsersIcon size={21} strokeWidth={2} />
          </span>
          <div>
            <h1 className={styles.pageTitle}>Users</h1>
            <p className={styles.pageSubtitle}>
              Approve new volunteers and manage BookTable Admin roles
            </p>
          </div>
        </div>

        <div className={styles.headerStats}>
          <StatusPill variant="primary" size="md">
            <span className="tabular-nums">{activeTeam.length}</span> active
          </StatusPill>
          {pendingUsers.length > 0 && (
            <StatusPill variant="pending" size="md">
              <span className="tabular-nums">{pendingUsers.length}</span>{" "}
              pending
            </StatusPill>
          )}
        </div>
      </header>

      {/* Calm note for Book Keepers (non-System Admins) */}
      {!authLoading && !isSystemAdmin && (
        <div className={styles.readOnlyNotice} role="note">
          <Info size={18} strokeWidth={2} className={styles.readOnlyIcon} />
          <span>
            You are signed in as a <strong>Book Keeper</strong>. Only System
            Admins can approve pending accounts, edit contact numbers, or change
            staff roles.
          </span>
        </div>
      )}

      {/* Pending Approval Top Banner */}
      {pendingUsers.length > 0 && (
        <section
          className={styles.pendingBanner}
          aria-label="Accounts pending approval"
        >
          <div className={styles.pendingHeader}>
            <div className={styles.pendingHeaderLeft}>
              <span className={styles.pendingIconBadge} aria-hidden="true">
                <Clock size={20} strokeWidth={2} />
              </span>
              <div>
                <h2 className={styles.pendingTitle}>
                  Pending Approval (
                  <span className="tabular-nums">{pendingUsers.length}</span>)
                </h2>
                <p className={styles.pendingSubtitle}>
                  New accounts wait here until a System Admin grants Book Keeper
                  access.
                </p>
              </div>
            </div>
          </div>

          <div className={styles.pendingList}>
            {pendingUsers.map((pendingUser) => {
              const isApproving = approvingId === pendingUser.id;
              return (
                <div key={pendingUser.id} className={styles.pendingRow}>
                  <div className={styles.pendingUserInfo}>
                    <span className={styles.pendingAvatar} aria-hidden="true">
                      {getInitials(pendingUser)}
                    </span>
                    <div className={styles.pendingMeta}>
                      <span className={styles.memberName}>
                        {getFullName(pendingUser)}
                      </span>
                      <span className={styles.memberEmail}>
                        {pendingUser.email}
                      </span>
                      {pendingUser.phone_number && (
                        <span className={styles.phoneValue}>
                          <Phone size={12} strokeWidth={2} />
                          {pendingUser.phone_number}
                        </span>
                      )}
                    </div>
                  </div>

                  {isSystemAdmin ? (
                    <button
                      type="button"
                      className={styles.approveBtn}
                      onClick={() => handleApprove(pendingUser)}
                      disabled={isApproving}
                    >
                      {isApproving ? (
                        <>
                          <Loader2
                            size={16}
                            strokeWidth={2}
                            className={styles.spin}
                          />
                          <span>Approving…</span>
                        </>
                      ) : (
                        <>
                          <UserCheck size={16} strokeWidth={2.25} />
                          <span>Approve</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <StatusPill variant="pending" size="md">
                      Awaiting System Admin
                    </StatusPill>
                  )}
                </div>
              );
            })}
          </div>

          {!authLoading && !isSystemAdmin && (
            <div className={styles.pendingReadOnlyNote}>
              Only System Admins can approve new accounts or change staff roles.
            </div>
          )}
        </section>
      )}

      {/* Active Team Section */}
      <section className={styles.section} aria-label="Active team">
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Active Team</h2>
          <span className={styles.sectionCount}>
            {activeTeam.length}{" "}
            {activeTeam.length === 1 ? "member" : "members"}
          </span>
        </div>

        {activeTeam.length === 0 ? (
          <EmptyState
            icon={<UsersIcon size={24} strokeWidth={2} />}
            title="No active team members found"
            hint="Approved Book Keepers and System Admins will appear here."
          />
        ) : (
          <div className={styles.teamList}>
            {activeTeam.map((member) => {
              const isSelf = user?.id === member.id;
              const isAdminMember = member.role_id === 3;
              const isEditingPhone = editingPhoneUserId === member.id;
              const isUpdatingRole = updatingRoleId === member.id;
              const roleSelectDisabled =
                !isSystemAdmin || isSelf || isUpdatingRole;

              return (
                <article key={member.id} className={styles.memberCard}>
                  <div className={styles.memberTop}>
                    <span
                      className={`${styles.avatar} ${
                        isAdminMember ? styles.avatarAdmin : ""
                      }`}
                      aria-hidden="true"
                    >
                      {getInitials(member)}
                    </span>

                    <div className={styles.memberIdentity}>
                      <div className={styles.nameRow}>
                        <span className={styles.memberName}>
                          {getFullName(member)}
                        </span>
                        {isSelf && <span className={styles.youTag}>You</span>}
                        <StatusPill
                          variant={isAdminMember ? "paid" : "neutral"}
                          size="sm"
                          icon={
                            isAdminMember ? (
                              <ShieldCheck size={12} strokeWidth={2.25} />
                            ) : undefined
                          }
                        >
                          {getRoleLabel(member.role_id)}
                        </StatusPill>
                      </div>

                      <div className={styles.memberEmail}>{member.email}</div>

                      {/* Monospace Phone + Inline Edit for System Admins */}
                      {isEditingPhone ? (
                        <form
                          className={styles.phoneEditForm}
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleSavePhone(member);
                          }}
                        >
                          <input
                            type="tel"
                            className={styles.phoneInput}
                            value={phoneDraft}
                            onChange={(e) => setPhoneDraft(e.target.value)}
                            placeholder="082 123 4567"
                            aria-label={`Phone number for ${getFullName(member)}`}
                            autoFocus
                            disabled={savingPhone}
                          />
                          <button
                            type="submit"
                            className={styles.phoneSaveBtn}
                            disabled={savingPhone}
                          >
                            {savingPhone ? (
                              <Loader2
                                size={14}
                                strokeWidth={2}
                                className={styles.spin}
                              />
                            ) : (
                              <Check size={14} strokeWidth={2.25} />
                            )}
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            className={styles.phoneCancelBtn}
                            onClick={cancelPhoneEdit}
                            disabled={savingPhone}
                            aria-label="Cancel editing phone number"
                          >
                            <X size={15} strokeWidth={2} />
                          </button>
                        </form>
                      ) : (
                        <div className={styles.phoneRow}>
                          <span
                            className={`${styles.phoneValue} ${
                              !member.phone_number ? styles.phoneEmpty : ""
                            }`}
                          >
                            <Phone size={13} strokeWidth={2} />
                            {member.phone_number || "No phone number"}
                          </span>

                          {isSystemAdmin && (
                            <button
                              type="button"
                              className={styles.inlineEditBtn}
                              onClick={() => startPhoneEdit(member)}
                              aria-label={`Edit phone number for ${getFullName(member)}`}
                            >
                              <Pencil size={12} strokeWidth={2} />
                              <span>Edit</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Role Selector Pill/Dropdown */}
                  <div className={styles.memberControls}>
                    <div className={styles.roleSelectWrap}>
                      <select
                        className={styles.roleSelect}
                        value={member.role_id}
                        disabled={roleSelectDisabled}
                        aria-label={`Role for ${getFullName(member)}`}
                        title={
                          isSelf
                            ? "You cannot change your own role"
                            : !isSystemAdmin
                            ? "Only System Admins can change roles"
                            : "Change staff role"
                        }
                        onChange={(e) =>
                          handleRoleChange(member, Number(e.target.value))
                        }
                      >
                        {ROLE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        size={15}
                        strokeWidth={2}
                        className={styles.roleChevron}
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default UsersClient;
