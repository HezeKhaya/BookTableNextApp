'use server';

import { createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';

export type UserWithRole = {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    phone_number: string;
    role_id: number;
    role_name: string;
};

const ROLE_LABELS: Record<number, string> = {
    1: 'Pending Approval',
    2: 'Book Keeper',
    3: 'System Admin',
};

function revalidateUserPaths() {
    revalidatePath('/');
    revalidatePath('/users');
}

async function verifyAuthenticatedSystemAdmin(
    supabase: Awaited<ReturnType<typeof createClient>>,
    expectedAdminUserId?: string
): Promise<{ authorized: boolean; error?: string }> {
    const {
        data: { user: authUser },
        error: authError,
    } = await supabase.auth.getUser();

    if (authError || !authUser) {
        return { authorized: false, error: 'Unauthorized: You must be signed in.' };
    }

    if (expectedAdminUserId && expectedAdminUserId !== authUser.id) {
        return { authorized: false, error: 'Unauthorized: Caller session mismatch.' };
    }

    const { data: adminProfile, error: profileError } = await supabase
        .from('users')
        .select('role_id')
        .eq('id', authUser.id)
        .single();

    if (profileError || !adminProfile || adminProfile.role_id !== 3) {
        return { authorized: false, error: 'Unauthorized: Only System Admins can manage users.' };
    }

    return { authorized: true };
}

export async function getUsers(): Promise<{ users: UserWithRole[]; error?: string }> {
    const supabase = await createClient();

    const [{ data: users, error: usersError }, { data: roles }] = await Promise.all([
        supabase
            .from('users')
            .select('*')
            .order('first_name', { ascending: true }),
        supabase
            .from('roles')
            .select('id, name'),
    ]);

    if (usersError) {
        console.error('Error fetching users:', usersError);
        return { users: [], error: 'Failed to fetch users.' };
    }

    const dbRoleMap = (roles || []).reduce(
        (acc, r) => {
            acc[r.id] = r.name;
            return acc;
        },
        {} as Record<number, string>
    );

    const formattedUsers: UserWithRole[] = (users || []).map((u) => ({
        id: u.id,
        first_name: u.first_name,
        last_name: u.last_name,
        email: u.email,
        phone_number: u.phone_number || '',
        role_id: u.role_id,
        role_name: ROLE_LABELS[u.role_id] || dbRoleMap[u.role_id] || 'Unknown Role',
    }));

    return { users: formattedUsers };
}

export async function approveUser(
    userIdToApprove: string,
    adminUserId?: string
): Promise<{ success?: boolean; error?: string }> {
    if (!userIdToApprove) {
        return { error: 'Invalid user context.' };
    }

    const supabase = await createClient();
    const authCheck = await verifyAuthenticatedSystemAdmin(supabase, adminUserId);
    if (!authCheck.authorized) {
        return { error: authCheck.error || 'Unauthorized: Only System Admins can approve users.' };
    }

    const { error: updateError } = await supabase
        .from('users')
        .update({ role_id: 2 }) // Book Keeper
        .eq('id', userIdToApprove);

    if (updateError) {
        console.error('Failed to approve user:', updateError);
        return { error: 'A database error occurred while approving the user.' };
    }

    revalidateUserPaths();
    return { success: true };
}

export async function updateUserRole(
    userIdToEdit: string,
    newRoleId: number,
    adminUserId?: string
): Promise<{ success?: boolean; error?: string }> {
    if (!userIdToEdit) {
        return { error: 'Invalid user context.' };
    }

    const supabase = await createClient();
    const authCheck = await verifyAuthenticatedSystemAdmin(supabase, adminUserId);
    if (!authCheck.authorized) {
        return { error: authCheck.error || 'Unauthorized: Only System Admins can modify user roles.' };
    }

    const { error: updateError } = await supabase
        .from('users')
        .update({ role_id: newRoleId })
        .eq('id', userIdToEdit);

    if (updateError) {
        console.error('Failed to update user role:', updateError);
        return { error: 'A database error occurred while updating the role.' };
    }

    revalidateUserPaths();
    return { success: true };
}

export async function updateUserPhone(
    userIdToEdit: string,
    newPhone: string,
    adminUserId?: string
): Promise<{ success?: boolean; error?: string }> {
    if (!userIdToEdit) {
        return { error: 'Invalid user context.' };
    }

    const supabase = await createClient();
    const authCheck = await verifyAuthenticatedSystemAdmin(supabase, adminUserId);
    if (!authCheck.authorized) {
        return { error: authCheck.error || 'Unauthorized: Only System Admins can modify users.' };
    }

    const { error: updateError } = await supabase
        .from('users')
        .update({ phone_number: newPhone.trim() })
        .eq('id', userIdToEdit);

    if (updateError) {
        console.error('Failed to update phone number:', updateError);
        return { error: 'A database error occurred while updating the phone number.' };
    }

    revalidateUserPaths();
    return { success: true };
}
