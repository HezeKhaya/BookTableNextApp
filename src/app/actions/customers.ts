'use server';

import { createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';
import { Customer } from '@/types/database.types';

export async function searchCustomers(query: string): Promise<{ customers: Customer[]; error?: string }> {
    const trimmed = query?.trim();
    if (!trimmed) return { customers: [] };

    const supabase = await createClient();
    const escaped = trimmed.replace(/[%_]/g, '\\$&');

    const { data: customers, error } = await supabase
        .from('customers')
        .select('*')
        .or(`first_name.ilike.%${escaped}%,last_name.ilike.%${escaped}%,phone_number.ilike.%${escaped}%,email.ilike.%${escaped}%`)
        .order('first_name', { ascending: true })
        .limit(15);

    if (error) {
        console.error('Error searching customers:', error);
        return { customers: [], error: 'Failed to search customers' };
    }

    return { customers: (customers || []) as Customer[] };
}

export async function createCustomer(data: {
    firstName: string;
    lastName: string;
    phone: string;
    email?: string;
}): Promise<{ customer?: Customer; error?: string }> {
    const firstName = data.firstName?.trim();
    const lastName = data.lastName?.trim();
    const phone = data.phone?.trim();
    const email = data.email?.trim() || null;

    if (!firstName || !lastName || !phone) {
        return { error: 'First name, last name, and phone number are required.' };
    }

    const supabase = await createClient();
    const { data: customer, error } = await supabase
        .from('customers')
        .insert({
            first_name: firstName,
            last_name: lastName,
            phone_number: phone,
            email,
        })
        .select('*')
        .single();

    if (error || !customer) {
        console.error('Error creating customer:', error);
        return { error: 'Failed to create customer' };
    }

    revalidatePath('/sales');
    revalidatePath('/orders');

    return { customer: customer as Customer };
}
