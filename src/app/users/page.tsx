import React from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { UsersClient } from "@/components/users/UsersClient";
import { getUsers } from "@/app/actions/user-management";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const { users, error } = await getUsers();

  return (
    <AdminShell>
      <UsersClient initialUsers={users} initialError={error} />
    </AdminShell>
  );
}
