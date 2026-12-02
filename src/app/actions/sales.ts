'use server';

import { createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';
import { Sale } from '@/types/database.types';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB
const POP_BUCKET = 'proofs_of_payment';

export type SaleItemInput = {
    bookId: number;
    quantity: number;
    price: number;
};

export type SalesFilter = {
    search?: string;
    paymentStatus?: 'ALL' | 'PAID' | 'PENDING';
    paymentType?: 'ALL' | 'CASH' | 'EFT';
    startDate?: string;
    endDate?: string;
};

export type EditableSaleItemInput = {
    id: string;
    book_id: number | null;
    quantity: number;
    price_at_sale: number;
};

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

function revalidateSalesPaths() {
    revalidatePath('/');
    revalidatePath('/sales');
    revalidatePath('/orders');
    revalidatePath('/stock');
}

export async function recordSale(formData: FormData): Promise<{
    success?: boolean;
    saleId?: string;
    paymentStatus?: 'PENDING' | 'PAID';
    error?: string;
}> {
    const supabase = await createClient();

    const itemsRaw = formData.get('items') as string | null;
    const paymentType = formData.get('paymentType') as 'CASH' | 'EFT' | null;
    const rawCustomerId = (formData.get('customerId') as string | null)?.trim() || null;
    const adminNotes = (formData.get('adminNotes') as string | null)?.trim() || null;
    const popFileEntry = formData.get('popFile');
    const popFile = popFileEntry instanceof File && popFileEntry.size > 0 ? popFileEntry : null;

    if (!itemsRaw) {
        return { error: 'At least one book is required to record a sale.' };
    }

    let items: SaleItemInput[];
    try {
        items = JSON.parse(itemsRaw);
    } catch {
        return { error: 'Invalid items payload.' };
    }

    if (!Array.isArray(items) || items.length === 0) {
        return { error: 'At least one book is required to record a sale.' };
    }

    for (const item of items) {
        if (!item.bookId || !Number.isInteger(item.quantity) || item.quantity <= 0 || typeof item.price !== 'number' || item.price < 0) {
            return { error: 'Each sale item must have a valid book, positive quantity, and price.' };
        }
    }

    if (paymentType !== 'CASH' && paymentType !== 'EFT') {
        return { error: 'Payment type must be CASH or EFT.' };
    }

    if (popFile && popFile.size > MAX_FILE_SIZE_BYTES) {
        return { error: 'Proof of payment file exceeds the 5MB limit.' };
    }

    // Determine payment status and customer requirement
    let paymentStatus: 'PENDING' | 'PAID';
    if (paymentType === 'CASH') {
        paymentStatus = 'PAID';
    } else if (popFile) {
        paymentStatus = 'PAID';
    } else {
        paymentStatus = 'PENDING';
        if (!rawCustomerId) {
            return { error: 'A customer (name and phone) is required for Pending EFT sales.' };
        }
    }

    // Aggregate quantities per book to validate stock safely before writing
    const qtyByBookId = new Map<number, number>();
    for (const item of items) {
        qtyByBookId.set(item.bookId, (qtyByBookId.get(item.bookId) || 0) + item.quantity);
    }

    const bookIds = Array.from(qtyByBookId.keys());
    const { data: books, error: booksError } = await supabase
        .from('books')
        .select('id, title, qty_in_stock')
        .in('id', bookIds);

    if (booksError || !books) {
        console.error('Error checking stock before sale:', booksError);
        return { error: 'Failed to verify book stock availability.' };
    }

    const bookMap = new Map(books.map((b) => [b.id, b]));
    for (const [bookId, requestedQty] of qtyByBookId.entries()) {
        const book = bookMap.get(bookId);
        if (!book) {
            return { error: `Book #${bookId} could not be found.` };
        }
        if (book.qty_in_stock < requestedQty) {
            return {
                error: `Insufficient stock for "${book.title}" (available: ${book.qty_in_stock}, requested: ${requestedQty}).`,
            };
        }
    }

    // Upload Proof of Payment if EFT + popFile provided
    let popFilePath: string | null = null;
    if (paymentType === 'EFT' && popFile) {
        const fileExt = popFile.name.split('.').pop() || 'bin';
        popFilePath = `pop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${fileExt}`;

        const { error: uploadError } = await supabase.storage
            .from(POP_BUCKET)
            .upload(popFilePath, popFile);

        if (uploadError) {
            console.error('PoP upload error during sale capture:', uploadError);
            return { error: 'Failed to upload Proof of Payment file.' };
        }
    }

    const totalAmount = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

    const { data: sale, error: saleError } = await supabase
        .from('sales')
        .insert({
            customer_id: rawCustomerId,
            total_amount: totalAmount,
            payment_type: paymentType,
            payment_status: paymentStatus,
            pop_file_url: popFilePath,
            admin_notes: adminNotes,
        })
        .select('id')
        .single();

    if (saleError || !sale) {
        console.error('Error creating sale:', saleError);
        if (popFilePath) {
            await supabase.storage.from(POP_BUCKET).remove([popFilePath]);
        }
        return { error: 'Failed to record sale.' };
    }

    const saleItemRows = items.map((item) => ({
        sale_id: sale.id,
        book_id: item.bookId,
        quantity: item.quantity,
        price_at_sale: item.price,
    }));

    const { error: itemsError } = await supabase.from('sale_items').insert(saleItemRows);

    if (itemsError) {
        console.error('Error inserting sale items:', itemsError);
        await supabase.from('sales').delete().eq('id', sale.id);
        if (popFilePath) {
            await supabase.storage.from(POP_BUCKET).remove([popFilePath]);
        }
        return { error: 'Failed to save sale line items.' };
    }

    // Decrement stock safely for each book
    for (const [bookId, requestedQty] of qtyByBookId.entries()) {
        const book = bookMap.get(bookId)!;
        const newStock = Math.max(0, book.qty_in_stock - requestedQty);
        const { error: stockError } = await supabase
            .from('books')
            .update({ qty_in_stock: newStock })
            .eq('id', bookId);

        if (stockError) {
            console.error(`Error decrementing stock for book ${bookId}:`, stockError);
        }
    }

    revalidateSalesPaths();
    return { success: true, saleId: sale.id, paymentStatus };
}

export async function getSalesHistory(
    page: number = 1,
    pageSize: number = 20,
    filters: SalesFilter = {}
): Promise<{
    sales: Sale[];
    count: number;
    allCount: number;
    pendingCount: number;
    paidCount: number;
    error?: string;
}> {
    const supabase = await createClient();
    const safePage = Math.max(1, page);
    const safePageSize = Math.max(1, Math.min(100, pageSize));
    const from = (safePage - 1) * safePageSize;
    const to = from + safePageSize - 1;

    // Fetch status counts in parallel (exclude any uncleaned legacy ORDERED shadow rows)
    const [allRes, pendingRes, paidRes] = await Promise.all([
        supabase
            .from('sales')
            .select('id', { count: 'exact', head: true })
            .in('payment_status', ['PENDING', 'PAID']),
        supabase
            .from('sales')
            .select('id', { count: 'exact', head: true })
            .eq('payment_status', 'PENDING'),
        supabase
            .from('sales')
            .select('id', { count: 'exact', head: true })
            .eq('payment_status', 'PAID'),
    ]);

    const allCount = allRes.count || 0;
    const pendingCount = pendingRes.count || 0;
    const paidCount = paidRes.count || 0;

    let query = supabase
        .from('sales')
        .select(
            `
            *,
            customers ( id, first_name, last_name, phone_number, email ),
            sale_items ( id, sale_id, book_id, quantity, price_at_sale, books ( id, title, author, sku_number, image_url ) )
        `,
            { count: 'exact' }
        )
        .in('payment_status', ['PENDING', 'PAID']);

    if (filters.paymentStatus && filters.paymentStatus !== 'ALL') {
        query = query.eq('payment_status', filters.paymentStatus);
    }

    if (filters.paymentType && filters.paymentType !== 'ALL') {
        query = query.eq('payment_type', filters.paymentType);
    }

    if (filters.startDate) {
        query = query.gte('created_at', filters.startDate);
    }

    if (filters.endDate) {
        const endDateObj = new Date(filters.endDate);
        if (!Number.isNaN(endDateObj.getTime())) {
            endDateObj.setDate(endDateObj.getDate() + 1);
            query = query.lt('created_at', endDateObj.toISOString());
        }
    }

    const search = filters.search?.trim();
    if (search) {
        const escaped = search.replace(/[%_]/g, '\\$&');

        const [{ data: customerRows }, { data: bookRows }] = await Promise.all([
            supabase
                .from('customers')
                .select('id')
                .or(`first_name.ilike.%${escaped}%,last_name.ilike.%${escaped}%,phone_number.ilike.%${escaped}%`),
            supabase
                .from('books')
                .select('id')
                .or(`title.ilike.%${escaped}%,author.ilike.%${escaped}%,sku_number.ilike.%${escaped}%`),
        ]);

        let relevantSaleIds: string[] = [];
        if (bookRows && bookRows.length > 0) {
            const { data: matchingSaleItems } = await supabase
                .from('sale_items')
                .select('sale_id')
                .in('book_id', bookRows.map((b) => b.id));
            if (matchingSaleItems) {
                relevantSaleIds = Array.from(new Set(matchingSaleItems.map((si) => si.sale_id)));
            }
        }

        const validCustomerIds = (customerRows || []).map((c) => c.id);
        const conditions: string[] = [];
        if (validCustomerIds.length > 0) {
            conditions.push(`customer_id.in.(${validCustomerIds.join(',')})`);
        }
        if (relevantSaleIds.length > 0) {
            conditions.push(`id.in.(${relevantSaleIds.join(',')})`);
        }

        if (conditions.length > 0) {
            query = query.or(conditions.join(','));
        } else {
            return { sales: [], count: 0, allCount, pendingCount, paidCount };
        }
    }

    query = query.order('created_at', { ascending: false }).range(from, to);

    const { data: sales, count, error } = await query;

    if (error) {
        console.error('Error fetching sales history:', error);
        return { sales: [], count: 0, allCount, pendingCount, paidCount, error: 'Failed to load sales history.' };
    }

    const salesWithSignedUrls = await Promise.all(
        (sales || []).map(async (sale) => {
            if (!sale.pop_file_url) return sale as Sale;

            const path = extractStoragePath(sale.pop_file_url, POP_BUCKET);
            const { data } = await supabase.storage
                .from(POP_BUCKET)
                .createSignedUrl(path, 60 * 60);

            return {
                ...sale,
                pop_file_url: data?.signedUrl || sale.pop_file_url,
            } as Sale;
        })
    );

    return {
        sales: salesWithSignedUrls,
        count: count || 0,
        allCount,
        pendingCount,
        paidCount,
    };
}

export async function uploadProofOfPayment(formData: FormData): Promise<{
    success?: boolean;
    error?: string;
}> {
    const supabase = await createClient();
    const saleId = (formData.get('saleId') as string | null)?.trim();
    const fileEntry = formData.get('file');
    const file = fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;

    if (!saleId || !file) {
        return { error: 'Sale ID and Proof of Payment file are required.' };
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
        return { error: 'Proof of payment file exceeds the 5MB limit.' };
    }

    const fileExt = file.name.split('.').pop() || 'bin';
    const filePath = `pop-${saleId}-${Date.now()}.${fileExt}`;

    const { error: uploadError } = await supabase.storage
        .from(POP_BUCKET)
        .upload(filePath, file);

    if (uploadError) {
        console.error('PoP upload error:', uploadError);
        return { error: 'Failed to upload Proof of Payment.' };
    }

    const { error: updateError } = await supabase
        .from('sales')
        .update({
            pop_file_url: filePath,
            payment_status: 'PAID',
        })
        .eq('id', saleId);

    if (updateError) {
        console.error('Error updating sale with PoP:', updateError);
        await supabase.storage.from(POP_BUCKET).remove([filePath]);
        return { error: 'Failed to update sale record.' };
    }

    revalidateSalesPaths();
    return { success: true };
}

export async function updateSaleDetails(
    saleId: string,
    newPaymentType: 'CASH' | 'EFT',
    items: EditableSaleItemInput[]
): Promise<{ success?: boolean; error?: string }> {
    const supabase = await createClient();

    if (!saleId) {
        return { error: 'Sale ID is required.' };
    }

    if (newPaymentType !== 'CASH' && newPaymentType !== 'EFT') {
        return { error: 'Invalid payment type.' };
    }

    if (!Array.isArray(items) || items.length === 0) {
        return { error: 'Sale must contain at least one item.' };
    }

    const { data: currentSale, error: fetchError } = await supabase
        .from('sales')
        .select(
            `
            id,
            order_id,
            payment_type,
            payment_status,
            pop_file_url,
            sale_items ( id, book_id, quantity )
        `
        )
        .eq('id', saleId)
        .single();

    if (fetchError || !currentSale) {
        console.error('Error fetching current sale details:', fetchError);
        return { error: 'Sale could not be found.' };
    }

    // Enforce payment status rules: EFT -> PAID strictly requires an existing pop_file_url
    const newStatus: 'PENDING' | 'PAID' =
        newPaymentType === 'CASH'
            ? 'PAID'
            : currentSale.pop_file_url
              ? 'PAID'
              : 'PENDING';

    const isOrderLinked = Boolean(currentSale.order_id);
    const currentItemsMap = new Map<string, number>(
        (currentSale.sale_items || []).map((i: { id: string; quantity: number }) => [i.id, i.quantity])
    );

    for (const item of items) {
        if (!Number.isInteger(item.quantity) || item.quantity < 0) {
            return { error: 'Item quantity must be zero or greater.' };
        }
    }

    // If this is a regular in-stock sale (order_id IS NULL), validate stock before increasing quantities
    const stockDiffByBookId = new Map<number, number>();
    if (!isOrderLinked) {
        for (const item of items) {
            const oldQty = currentItemsMap.get(item.id) || 0;
            const diff = item.quantity - oldQty;
            if (diff !== 0 && item.book_id) {
                stockDiffByBookId.set(item.book_id, (stockDiffByBookId.get(item.book_id) || 0) + diff);
            }
        }

        const bookIdsToCheck = Array.from(stockDiffByBookId.keys());
        if (bookIdsToCheck.length > 0) {
            const { data: booksToCheck, error: stockFetchError } = await supabase
                .from('books')
                .select('id, title, qty_in_stock')
                .in('id', bookIdsToCheck);

            if (stockFetchError || !booksToCheck) {
                return { error: 'Failed to verify stock availability for edit.' };
            }

            const checkMap = new Map(booksToCheck.map((b) => [b.id, b]));
            for (const [bookId, diff] of stockDiffByBookId.entries()) {
                if (diff > 0) {
                    const book = checkMap.get(bookId);
                    if (!book || book.qty_in_stock < diff) {
                        return {
                            error: `Insufficient stock for "${book?.title || `Book #${bookId}`}" (available: ${book?.qty_in_stock ?? 0}, additional needed: ${diff}).`,
                        };
                    }
                }
            }
        }
    }

    const totalAmount = items.reduce((sum, item) => sum + item.price_at_sale * item.quantity, 0);

    const { error: updateSaleError } = await supabase
        .from('sales')
        .update({
            payment_type: newPaymentType,
            payment_status: newStatus,
            total_amount: totalAmount,
        })
        .eq('id', saleId);

    if (updateSaleError) {
        console.error('Error updating sale:', updateSaleError);
        return { error: 'Failed to update sale.' };
    }

    for (const item of items) {
        const oldQuantity = currentItemsMap.get(item.id) || 0;
        const diff = item.quantity - oldQuantity;

        if (diff !== 0) {
            if (item.quantity === 0) {
                await supabase.from('sale_items').delete().eq('id', item.id);
            } else {
                await supabase
                    .from('sale_items')
                    .update({ quantity: item.quantity })
                    .eq('id', item.id);
            }
        }
    }

    // Adjust book stock ONLY if sale.order_id IS NULL
    if (!isOrderLinked && stockDiffByBookId.size > 0) {
        for (const [bookId, diff] of stockDiffByBookId.entries()) {
            const { data: book } = await supabase
                .from('books')
                .select('qty_in_stock')
                .eq('id', bookId)
                .single();

            if (book) {
                const newStock = Math.max(0, book.qty_in_stock - diff);
                await supabase.from('books').update({ qty_in_stock: newStock }).eq('id', bookId);
            }
        }
    }

    revalidateSalesPaths();
    return { success: true };
}

export async function deleteSale(saleId: string): Promise<{ success?: boolean; error?: string }> {
    const supabase = await createClient();

    if (!saleId) {
        return { error: 'Sale ID is required.' };
    }

    const { data: sale, error: fetchError } = await supabase
        .from('sales')
        .select('id, order_id, pop_file_url, sale_items ( book_id, quantity )')
        .eq('id', saleId)
        .single();

    if (fetchError || !sale) {
        console.error('Error fetching sale for deletion:', fetchError);
        return { error: 'Failed to fetch sale details before deletion.' };
    }

    // Restore stock ONLY if sale.order_id IS NULL (never restore shelf stock for order-linked sales!)
    if (!sale.order_id && Array.isArray(sale.sale_items)) {
        for (const item of sale.sale_items) {
            if (item.book_id && item.quantity > 0) {
                const { data: book } = await supabase
                    .from('books')
                    .select('qty_in_stock')
                    .eq('id', item.book_id)
                    .single();

                if (book) {
                    const newStock = book.qty_in_stock + item.quantity;
                    await supabase
                        .from('books')
                        .update({ qty_in_stock: newStock })
                        .eq('id', item.book_id);
                }
            }
        }
    }

    await supabase.from('sale_items').delete().eq('sale_id', saleId);

    const { error: deleteError } = await supabase
        .from('sales')
        .delete()
        .eq('id', saleId);

    if (deleteError) {
        console.error('Error deleting sale:', deleteError);
        return { error: 'Failed to delete sale.' };
    }

    // Clean up PoP storage file if present (non-fatal)
    if (sale.pop_file_url) {
        const storagePath = extractStoragePath(sale.pop_file_url, POP_BUCKET);
        if (storagePath) {
            await supabase.storage.from(POP_BUCKET).remove([storagePath]);
        }
    }

    revalidateSalesPaths();
    return { success: true };
}
