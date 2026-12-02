'use server';

import { createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';
import { User } from '@/types/database.types';

const ROLE_LABELS: Record<number, string> = {
    1: 'Pending Approval',
    2: 'Book Keeper',
    3: 'System Admin',
};

function getRoleLabel(roleId: number, dbRoleName?: string | null): string {
    if (roleId === 1) return 'Pending Approval';
    if (roleId === 2) return 'Book Keeper';
    if (roleId === 3) return 'System Admin';
    return dbRoleName || ROLE_LABELS[roleId] || 'Pending Approval';
}

export async function signupAction(formData: FormData) {
    const firstName = (formData.get('firstName') as string)?.trim();
    const lastName = (formData.get('lastName') as string)?.trim();
    const email = (formData.get('email') as string)?.trim();
    const password = formData.get('password') as string;
    const phoneNumber = (formData.get('phoneNumber') as string)?.trim();

    if (!email || !password || !firstName || !lastName || !phoneNumber) {
        return { error: 'All fields are required' };
    }

    // Validate South African Phone Number (10 digits starting with 0)
    const phoneRegex = /^0\d{9}$/;
    if (!phoneRegex.test(phoneNumber)) {
        return { error: 'Invalid phone number. It must be a valid South African number (10 digits starting with 0).' };
    }

    try {
        const supabase = await createClient();

        const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: {
                data: {
                    first_name: firstName,
                    last_name: lastName,
                    phone_number: phoneNumber,
                    role_id: 1, // Pending Approval until a System Admin activates the account
                },
            },
        });

        if (error) {
            return { error: 'Failed to create account: ' + error.message };
        }

        if (!data.user) {
            return { error: 'Failed to create account. User not returned.' };
        }

        const newUser: User = {
            id: data.user.id,
            email,
            first_name: firstName,
            last_name: lastName,
            phone_number: phoneNumber,
            role_id: 1,
        };

        return { user: newUser };
    } catch (error: unknown) {
        if (error instanceof Error) {
            return { error: error.message };
        }
        return { error: 'An error occurred during signup' };
    }
}

export async function loginAction(formData: FormData) {
    const email = (formData.get('email') as string)?.trim();
    const password = formData.get('password') as string;

    if (!email || !password) {
        return { error: 'Email and password are required' };
    }

    try {
        const supabase = await createClient();

        const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password,
        });

        if (error) {
            return { error: error.message };
        }

        if (!data.user) {
            return { error: 'Invalid email or password' };
        }

        const { data: userProfile, error: profileError } = await supabase
            .from('users')
            .select('*')
            .eq('id', data.user.id)
            .single();

        if (profileError || !userProfile) {
            return { error: `Profile Fetch Error: ${profileError?.message || 'User profile not found in database.'}` };
        }

        return { user: userProfile as User };
    } catch (error: unknown) {
        if (error instanceof Error) {
            return { error: error.message };
        }
        return { error: 'An error occurred during login' };
    }
}

export async function signOutAction() {
    try {
        const supabase = await createClient();
        const { error } = await supabase.auth.signOut();
        if (error) {
            return { error: error.message };
        }
        revalidatePath('/', 'layout');
        return { success: true };
    } catch (error: unknown) {
        if (error instanceof Error) {
            return { error: error.message };
        }
        return { error: 'Failed to sign out' };
    }
}

export async function getClientProfile(userId: string) {
    if (!userId) return { error: 'No user ID provided' };

    try {
        const supabase = await createClient();

        const { data: userProfile, error: profileError } = await supabase
            .from('users')
            .select('*')
            .eq('id', userId)
            .maybeSingle();

        if (profileError || !userProfile) {
            console.error('Failed to fetch user profile:', profileError);
            return { error: 'User profile not found in database.' };
        }

        let dbRoleName: string | null = null;
        if (userProfile.role_id) {
            const { data: roleData } = await supabase
                .from('roles')
                .select('name')
                .eq('id', userProfile.role_id)
                .maybeSingle();
            dbRoleName = roleData?.name ?? null;
        }

        const roleName = getRoleLabel(userProfile.role_id, dbRoleName);

        return { user: userProfile as User, roleName };
    } catch (error: unknown) {
        console.error('getClientProfile error:', error);
        return { error: 'An unexpected error occurred.' };
    }
}
