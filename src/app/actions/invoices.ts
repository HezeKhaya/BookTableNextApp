'use server';

import { createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';
import { Invoice } from '@/types/database.types';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB
const INVOICES_BUCKET = 'invoices';

function extractStoragePath(fileUrl: string, bucket: string): string {
    if (!fileUrl) return '';
    if (fileUrl.startsWith('http')) {
        const marker = `/${bucket}/`;
        const idx = fileUrl.indexOf(marker);
        if (idx !== -1) {
            const rest = fileUrl.slice(idx + marker.length);
            return decodeURIComponent(rest.split('?')[0]);
        }
    }
    return fileUrl;
}

function revalidateInvoicePaths() {
    revalidatePath('/');
    revalidatePath('/invoices');
    revalidatePath('/orders');
}

export async function getInvoices(): Promise<{ invoices: Invoice[]; error?: string }> {
    const supabase = await createClient();

    const [{ data: invoices, error }, { data: linkedOrders }] = await Promise.all([
        supabase
            .from('invoices')
            .select('*')
            .order('invoice_date', { ascending: false })
            .order('created_at', { ascending: false }),
        supabase
            .from('orders')
            .select('invoice_id')
            .not('invoice_id', 'is', null),
    ]);

    if (error) {
        console.error('Error fetching invoices:', error);
        return { invoices: [], error: 'Failed to fetch invoices.' };
    }

    const countsByInvoiceId = new Map<string, number>();
    for (const row of linkedOrders || []) {
        if (row.invoice_id) {
            countsByInvoiceId.set(row.invoice_id, (countsByInvoiceId.get(row.invoice_id) || 0) + 1);
        }
    }

    const invoicesWithSignedUrls = await Promise.all(
        (invoices || []).map(async (invoice) => {
            const storagePath = extractStoragePath(invoice.file_url, INVOICES_BUCKET);
            const { data } = await supabase.storage
                .from(INVOICES_BUCKET)
                .createSignedUrl(storagePath, 60 * 60);

            return {
                ...invoice,
                storage_path: storagePath,
                file_url: data?.signedUrl || invoice.file_url,
                linked_orders_count: countsByInvoiceId.get(invoice.id) || 0,
            } as Invoice;
        })
    );

    return { invoices: invoicesWithSignedUrls };
}

export async function uploadInvoice(formData: FormData): Promise<{
    success?: boolean;
    invoice?: Invoice;
    error?: string;
}> {
    const supabase = await createClient();

    const fileEntry = formData.get('file');
    const file = fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;
    const supplierName = (formData.get('supplierName') as string | null)?.trim();
    const invoiceDate = (formData.get('invoiceDate') as string | null)?.trim();
    const amountRaw = formData.get('amount') as string | null;
    const amount = amountRaw !== null ? parseFloat(amountRaw) : NaN;
    const orderIdsRaw = (formData.get('orderIds') as string | null)?.trim();

    if (!file || !supplierName || !invoiceDate || Number.isNaN(amount) || amount < 0) {
        return { error: 'File, supplier name, invoice date, and valid amount are required.' };
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
        return { error: 'Invoice file exceeds the 5MB limit.' };
    }

    let orderIds: string[] = [];
    if (orderIdsRaw) {
        try {
            const parsed = JSON.parse(orderIdsRaw);
            if (Array.isArray(parsed)) {
                orderIds = parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
            }
        } catch {
            return { error: 'Invalid orderIds payload.' };
        }
    }

    const fileExt = file.name.split('.').pop() || 'pdf';
    const filePath = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${fileExt}`;

    const { error: uploadError } = await supabase.storage
        .from(INVOICES_BUCKET)
        .upload(filePath, file);

    if (uploadError) {
        console.error('Invoice upload error:', uploadError);
        return { error: 'Failed to upload invoice file.' };
    }

    const { data: createdInvoice, error: dbError } = await supabase
        .from('invoices')
        .insert({
            file_url: filePath,
            supplier_name: supplierName,
            invoice_date: invoiceDate,
            amount,
        })
        .select('*')
        .single();

    if (dbError || !createdInvoice) {
        console.error('Invoice DB insert error:', dbError);
        await supabase.storage.from(INVOICES_BUCKET).remove([filePath]);
        return { error: 'Failed to save invoice record.' };
    }

    if (orderIds.length > 0) {
        const { error: linkError } = await supabase
            .from('orders')
            .update({ invoice_id: createdInvoice.id })
            .in('id', orderIds);

        if (linkError) {
            console.error('Error batch-linking orders to invoice:', linkError);
        }
    }

    revalidateInvoicePaths();
    return {
        success: true,
        invoice: {
            ...createdInvoice,
            storage_path: filePath,
            linked_orders_count: orderIds.length,
        } as Invoice,
    };
}

export async function deleteInvoice(id: string, fileUrl?: string): Promise<{
    success?: boolean;
    error?: string;
}> {
    const supabase = await createClient();

    if (!id) {
        return { error: 'Invoice ID is required.' };
    }

    // Fetch raw stored file_url before deleting so we always remove the exact storage object
    const { data: existingInvoice } = await supabase
        .from('invoices')
        .select('file_url')
        .eq('id', id)
        .maybeSingle();

    const { error: dbError } = await supabase
        .from('invoices')
        .delete()
        .eq('id', id);

    if (dbError) {
        console.error('Error deleting invoice record:', dbError);
        return { error: 'Failed to delete invoice record.' };
    }

    const rawPath = existingInvoice?.file_url || fileUrl || '';
    const storagePath = extractStoragePath(rawPath, INVOICES_BUCKET);
    if (storagePath) {
        const { error: storageError } = await supabase.storage
            .from(INVOICES_BUCKET)
            .remove([storagePath]);

        if (storageError) {
            console.error('Error removing invoice object from storage:', storageError);
        }
    }

    revalidateInvoicePaths();
    return { success: true };
}
