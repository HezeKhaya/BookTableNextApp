'use server';

import { createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';
import { Book, Order, OrderStatus, SupplierBookDto } from '@/types/database.types';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB
const INVOICES_BUCKET = 'invoices';
const POP_BUCKET = 'proofs_of_payment';

export type ManualOrderBookInput = {
    title: string;
    author: string;
    price: number;
    sku_number?: string;
    supplier?: string;
};

export type CreateOrderItemInput = {
    bookId?: number;
    bookDto?: SupplierBookDto | Record<string, unknown>;
    manualBook?: ManualOrderBookInput;
    quantity: number;
    price: number;
};

type LinkedInvoiceRow = {
    id: string;
    supplier_name: string;
    invoice_date: string;
    amount: number;
    file_url: string;
};

type LinkedSaleRow = {
    id: string;
    order_id: string | null;
    payment_type: 'CASH' | 'EFT';
    payment_status: 'PENDING' | 'PAID';
    pop_file_url: string | null;
    total_amount: number;
    created_at: string;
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

function revalidateOrderPaths() {
    revalidatePath('/');
    revalidatePath('/orders');
    revalidatePath('/sales');
    revalidatePath('/stock');
    revalidatePath('/invoices');
}

export async function fetchBookDetailsFromSupplier(identifier: string): Promise<{
    book?: SupplierBookDto;
    error?: string;
}> {
    const trimmed = identifier?.trim();
    if (!trimmed) return { error: 'Identifier is required.' };

    const baseUrl = (process.env.NEXT_PUBLIC_API_URL || 'https://bt-catalog.azurewebsites.net/api').replace(/\/+$/, '');

    try {
        const response = await fetch(`${baseUrl}/catalog/${encodeURIComponent(trimmed)}`, {
            cache: 'no-store',
        });

        if (!response.ok) {
            if (response.status === 404) {
                return { error: `Book not found for identifier: ${trimmed}` };
            }
            return { error: `Failed to fetch book from supplier: ${response.statusText}` };
        }

        const textResponse = await response.text();
        let bookDto: SupplierBookDto | null = null;

        // Parse RSC payload stream format if present
        const lines = textResponse.split('\n');
        for (const line of lines) {
            try {
                const jsonStr = line.replace(/^\d+:[A-Z]?/, '');
                if (jsonStr.startsWith('{')) {
                    const parsed = JSON.parse(jsonStr);
                    if (parsed.book || parsed.title || parsed.Title) {
                        bookDto = parsed.book || parsed;
                        break;
                    }
                }
            } catch {
                // Ignore non-JSON lines
            }
        }

        if (!bookDto) {
            try {
                const parsed = JSON.parse(textResponse);
                bookDto = parsed.book || parsed;
            } catch {
                console.error('Failed to parse supplier response:', textResponse);
                return { error: 'Invalid response format from supplier.' };
            }
        }

        if (!bookDto) {
            return { error: 'No book data returned from supplier.' };
        }

        return { book: bookDto };
    } catch (e: unknown) {
        console.error('Error in fetchBookDetailsFromSupplier:', e);
        return { error: 'Failed to contact supplier API.' };
    }
}

async function ensureBookExistsFromDto(
    bookDto: SupplierBookDto | Record<string, unknown>
): Promise<Book | null> {
    const supabase = await createClient();
    if (!bookDto) return null;

    const dto = bookDto as Record<string, unknown>;
    const pickString = (...keys: string[]): string | null => {
        for (const key of keys) {
            const val = dto[key];
            if (val !== undefined && val !== null && String(val).trim() !== '') {
                return String(val).trim();
            }
        }
        return null;
    };

    const pickNumber = (...keys: string[]): number | null => {
        for (const key of keys) {
            const val = dto[key];
            if (val !== undefined && val !== null && val !== '') {
                const parsed = Number(val);
                if (!Number.isNaN(parsed)) return parsed;
            }
        }
        return null;
    };

    const sku =
        pickString('barcode', 'Barcode', 'sku_number', 'code', 'Code') ||
        `GN-${Date.now().toString(36).toUpperCase()}`;

    const { data: existingBook } = await supabase
        .from('books')
        .select('*')
        .eq('sku_number', sku)
        .maybeSingle();

    if (existingBook) {
        return existingBook as Book;
    }

    const parsedWeight = pickNumber('mass', 'Mass') ?? 0;
    const rawCode = pickString('code', 'Code');
    const finalCode = rawCode ?? sku.replace(/B$/i, '').slice(-4).padStart(4, '0');

    const price = pickNumber('price', 'Price', 'retail', 'Retail') ?? 0;
    const retail = pickNumber('retail', 'Retail') ?? price;

    const { data: newBook, error } = await supabase
        .from('books')
        .insert({
            sku_number: sku,
            code: finalCode,
            title: pickString('title', 'Title') || 'Unknown Title',
            author: pickString('author', 'Author') || 'Unknown Author',
            extended_title: pickString('extendedTitle', 'ExtendedTitle'),
            image_url: pickString('imageUrl', 'ImageUrl'),
            price,
            qty_in_stock: 0,
            retail,
            discount: pickNumber('discount', 'Discount') ?? 0,
            category: pickString('category', 'Category') || 'Uncategorized',
            mass: Math.round(parsedWeight),
            cover: pickString('cover', 'Cover') || 'Paperback',
            publisher: pickString('publisher', 'Publisher') || 'Unknown',
            supplier: pickString('supplier', 'Supplier') || 'Good Neighbours',
        })
        .select('*')
        .single();

    if (error || !newBook) {
        console.error('Failed to insert supplier book during order creation:', error);
        return null;
    }

    return newBook as Book;
}

async function createManualBookForOrder(manualBook: ManualOrderBookInput): Promise<Book | null> {
    const supabase = await createClient();
    const title = manualBook.title?.trim();
    const author = manualBook.author?.trim() || 'Unknown Author';

    if (!title) return null;

    const sku = manualBook.sku_number?.trim() || `ORD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    // Reuse existing book if exact SKU was provided and already exists
    if (manualBook.sku_number?.trim()) {
        const { data: existing } = await supabase
            .from('books')
            .select('*')
            .eq('sku_number', sku)
            .maybeSingle();
        if (existing) return existing as Book;
    }

    const fallbackCode = String(Math.floor(1000 + Math.random() * 9000));
    const price = Number(manualBook.price) || 0;

    const { data: newBook, error } = await supabase
        .from('books')
        .insert({
            sku_number: sku,
            code: fallbackCode,
            title,
            author,
            price,
            retail: price,
            discount: 0,
            qty_in_stock: 0,
            cover: 'Paperback',
            mass: 0,
            category: 'Uncategorized',
            publisher: 'Unknown',
            supplier: manualBook.supplier?.trim() || 'Manual',
            image_url: null,
            extended_title: null,
        })
        .select('*')
        .single();

    if (error || !newBook) {
        console.error('Failed to insert manual book during order creation:', error);
        return null;
    }

    return newBook as Book;
}

export async function createOrder(
    customerId: string,
    items: CreateOrderItemInput[],
    notes?: string
): Promise<{ success?: boolean; orderId?: string; error?: string }> {
    const supabase = await createClient();

    if (!customerId?.trim()) {
        return { error: 'A customer is required to create an order.' };
    }

    if (!Array.isArray(items) || items.length === 0) {
        return { error: 'At least one book is required to create an order.' };
    }

    // Resolve all book IDs first so we never create orphaned orders
    const resolvedItems: { book_id: number; quantity: number; price: number }[] = [];

    for (const item of items) {
        if (!Number.isInteger(item.quantity) || item.quantity <= 0 || typeof item.price !== 'number' || item.price < 0) {
            return { error: 'Each order item must have a valid positive quantity and price.' };
        }

        let resolvedBookId: number | null = null;

        if (item.bookId) {
            resolvedBookId = item.bookId;
        } else if (item.bookDto) {
            const book = await ensureBookExistsFromDto(item.bookDto);
            if (!book) {
                return { error: 'Failed to save supplier book details for order.' };
            }
            resolvedBookId = book.id;
        } else if (item.manualBook) {
            const book = await createManualBookForOrder(item.manualBook);
            if (!book) {
                return { error: 'Failed to save manual book details for order.' };
            }
            resolvedBookId = book.id;
        } else {
            return { error: 'Each order item must specify a local book, supplier book, or manual book.' };
        }

        resolvedItems.push({
            book_id: resolvedBookId,
            quantity: item.quantity,
            price: item.price,
        });
    }

    const totalAmount = resolvedItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

    const { data: order, error: orderError } = await supabase
        .from('orders')
        .insert({
            customer_id: customerId.trim(),
            total_amount: totalAmount,
            status: 'REQUESTED',
            notes: notes?.trim() || null,
        })
        .select('id')
        .single();

    if (orderError || !order) {
        console.error('Error creating order:', orderError);
        return { error: 'Failed to create customer order.' };
    }

    const orderItemRows = resolvedItems.map((item) => ({
        order_id: order.id,
        book_id: item.book_id,
        quantity: item.quantity,
        price: item.price,
    }));

    const { error: itemsError } = await supabase.from('order_items').insert(orderItemRows);

    if (itemsError) {
        console.error('Error inserting order items:', itemsError);
        await supabase.from('orders').delete().eq('id', order.id);
        return { error: 'Failed to save order line items.' };
    }

    revalidateOrderPaths();
    return { success: true, orderId: order.id };
}

export async function getOrders(
    statusFilter: 'ALL' | OrderStatus = 'ALL'
): Promise<{
    orders: Order[];
    requestedCount: number;
    readyCount: number;
    collectedCount: number;
    error?: string;
}> {
    const supabase = await createClient();

    // Fetch per-status counts in parallel (also count legacy 'CAPTURED' into requestedCount safely)
    const [reqCountRes, readyCountRes, collectedCountRes] = await Promise.all([
        supabase
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .in('status', ['REQUESTED', 'CAPTURED']),
        supabase
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'READY'),
        supabase
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'COLLECTED'),
    ]);

    const requestedCount = reqCountRes.count || 0;
    const readyCount = readyCountRes.count || 0;
    const collectedCount = collectedCountRes.count || 0;

    let query = supabase
        .from('orders')
        .select(
            `
            *,
            customers ( id, first_name, last_name, phone_number, email ),
            order_items ( id, order_id, book_id, quantity, price, books ( id, title, author, sku_number, image_url, price, qty_in_stock ) )
        `
        )
        .order('created_at', { ascending: false });

    if (statusFilter === 'REQUESTED') {
        query = query.in('status', ['REQUESTED', 'CAPTURED']);
    } else if (statusFilter === 'READY' || statusFilter === 'COLLECTED') {
        query = query.eq('status', statusFilter);
    }

    const { data: rawOrders, error } = await query;

    if (error) {
        console.error('Error fetching orders:', error);
        return { orders: [], requestedCount, readyCount, collectedCount, error: 'Failed to fetch orders.' };
    }

    const ordersList = rawOrders || [];
    const orderIds = ordersList.map((o) => o.id);
    const invoiceIds = Array.from(
        new Set(ordersList.map((o) => o.invoice_id).filter((id): id is string => Boolean(id)))
    );

    // Fetch linked invoices and linked sales in parallel
    const [invoicesRes, salesRes] = await Promise.all([
        invoiceIds.length > 0
            ? supabase
                  .from('invoices')
                  .select('id, supplier_name, invoice_date, amount, file_url')
                  .in('id', invoiceIds)
            : Promise.resolve({ data: [] as LinkedInvoiceRow[], error: null }),
        orderIds.length > 0
            ? supabase
                  .from('sales')
                  .select('id, order_id, payment_type, payment_status, pop_file_url, total_amount, created_at')
                  .in('order_id', orderIds)
                  .in('payment_status', ['PENDING', 'PAID'])
                  .order('created_at', { ascending: false })
            : Promise.resolve({ data: [] as LinkedSaleRow[], error: null }),
    ]);

    // Sign linked invoice URLs
    const invoiceMap = new Map<string, Order['invoices']>();
    await Promise.all(
        (invoicesRes.data || []).map(async (inv) => {
            const storagePath = extractStoragePath(inv.file_url, INVOICES_BUCKET);
            const { data } = await supabase.storage
                .from(INVOICES_BUCKET)
                .createSignedUrl(storagePath, 60 * 60);

            invoiceMap.set(inv.id, {
                id: inv.id,
                supplier_name: inv.supplier_name,
                invoice_date: inv.invoice_date,
                amount: inv.amount,
                file_url: data?.signedUrl || inv.file_url,
            });
        })
    );

    // Sign linked sale PoP URLs and index by order_id (latest sale wins if multiple)
    const saleByOrderId = new Map<string, Order['linked_sale']>();
    await Promise.all(
        (salesRes.data || []).map(async (sale) => {
            if (!sale.order_id || saleByOrderId.has(sale.order_id)) return;

            let signedPopUrl: string | null = sale.pop_file_url || null;
            if (signedPopUrl) {
                const path = extractStoragePath(signedPopUrl, POP_BUCKET);
                const { data } = await supabase.storage.from(POP_BUCKET).createSignedUrl(path, 60 * 60);
                signedPopUrl = data?.signedUrl || signedPopUrl;
            }

            saleByOrderId.set(sale.order_id, {
                id: sale.id,
                payment_type: sale.payment_type,
                payment_status: sale.payment_status,
                pop_file_url: signedPopUrl,
                total_amount: sale.total_amount,
                created_at: sale.created_at,
            });
        })
    );

    // Sign legacy invoice_file_url fallbacks and assemble final Order objects
    const hydratedOrders: Order[] = await Promise.all(
        ordersList.map(async (order) => {
            let legacySignedInvoiceUrl: string | null = order.invoice_file_url || null;
            if (legacySignedInvoiceUrl) {
                const path = extractStoragePath(legacySignedInvoiceUrl, INVOICES_BUCKET);
                const { data } = await supabase.storage
                    .from(INVOICES_BUCKET)
                    .createSignedUrl(path, 60 * 60);
                legacySignedInvoiceUrl = data?.signedUrl || legacySignedInvoiceUrl;
            }

            const normalizedStatus: OrderStatus =
                order.status === 'CAPTURED' ? 'REQUESTED' : (order.status as OrderStatus);

            return {
                ...order,
                status: normalizedStatus,
                invoice_file_url: legacySignedInvoiceUrl,
                invoices: order.invoice_id ? invoiceMap.get(order.invoice_id) || null : null,
                linked_sale: saleByOrderId.get(order.id) || null,
            } as Order;
        })
    );

    return {
        orders: hydratedOrders,
        requestedCount,
        readyCount,
        collectedCount,
    };
}

export async function markOrderReady(orderId: string): Promise<{ success?: boolean; error?: string }> {
    const supabase = await createClient();
    if (!orderId) return { error: 'Order ID is required.' };

    const { data: order, error: fetchError } = await supabase
        .from('orders')
        .select('id, status')
        .eq('id', orderId)
        .single();

    if (fetchError || !order) {
        return { error: 'Order not found.' };
    }

    if (order.status !== 'REQUESTED' && order.status !== 'CAPTURED') {
        return { error: `Only requested orders can be marked ready (current status: ${order.status}).` };
    }

    const { error: updateError } = await supabase
        .from('orders')
        .update({ status: 'READY' })
        .eq('id', orderId);

    if (updateError) {
        console.error('Failed to mark order ready:', updateError);
        return { error: 'Failed to mark order as ready.' };
    }

    revalidateOrderPaths();
    return { success: true };
}

export async function revertOrderToRequested(orderId: string): Promise<{ success?: boolean; error?: string }> {
    const supabase = await createClient();
    if (!orderId) return { error: 'Order ID is required.' };

    const { data: order, error: fetchError } = await supabase
        .from('orders')
        .select('id, status')
        .eq('id', orderId)
        .single();

    if (fetchError || !order) {
        return { error: 'Order not found.' };
    }

    if (order.status !== 'READY') {
        return { error: 'Only Ready orders can be reverted to Requested.' };
    }

    const { error: updateError } = await supabase
        .from('orders')
        .update({ status: 'REQUESTED' })
        .eq('id', orderId);

    if (updateError) {
        console.error('Failed to revert order to requested:', updateError);
        return { error: 'Failed to revert order status.' };
    }

    revalidateOrderPaths();
    return { success: true };
}

export async function linkInvoiceToOrder(
    orderId: string,
    invoiceId: string | null
): Promise<{ success?: boolean; error?: string }> {
    const supabase = await createClient();
    if (!orderId) return { error: 'Order ID is required.' };

    const { error } = await supabase
        .from('orders')
        .update({ invoice_id: invoiceId || null })
        .eq('id', orderId);

    if (error) {
        console.error('Error linking invoice to order:', error);
        return { error: 'Failed to link invoice to order.' };
    }

    revalidateOrderPaths();
    return { success: true };
}

export async function collectAndPayOrder(formData: FormData): Promise<{
    success?: boolean;
    saleId?: string;
    paymentStatus?: 'PENDING' | 'PAID';
    error?: string;
}> {
    const supabase = await createClient();

    const orderId = (formData.get('orderId') as string | null)?.trim();
    const paymentType = formData.get('paymentType') as 'CASH' | 'EFT' | null;
    const popFileEntry = formData.get('popFile');
    const popFile = popFileEntry instanceof File && popFileEntry.size > 0 ? popFileEntry : null;

    if (!orderId) {
        return { error: 'Order ID is required.' };
    }

    if (paymentType !== 'CASH' && paymentType !== 'EFT') {
        return { error: 'Payment type must be CASH or EFT.' };
    }

    if (popFile && popFile.size > MAX_FILE_SIZE_BYTES) {
        return { error: 'Proof of payment file exceeds the 5MB limit.' };
    }

    const { data: order, error: orderError } = await supabase
        .from('orders')
        .select('id, customer_id, total_amount, status, order_items ( id, book_id, quantity, price )')
        .eq('id', orderId)
        .single();

    if (orderError || !order) {
        return { error: 'Order not found.' };
    }

    if (order.status !== 'READY') {
        return { error: 'Only Ready orders can be collected and paid.' };
    }

    // Determine payment status & upload optional PoP for EFT
    let paymentStatus: 'PENDING' | 'PAID';
    let popFilePath: string | null = null;

    if (paymentType === 'CASH') {
        paymentStatus = 'PAID';
    } else if (popFile) {
        const fileExt = popFile.name.split('.').pop() || 'bin';
        popFilePath = `pop-order-${orderId}-${Date.now()}.${fileExt}`;

        const { error: uploadError } = await supabase.storage
            .from(POP_BUCKET)
            .upload(popFilePath, popFile);

        if (uploadError) {
            console.error('PoP upload error during order collection:', uploadError);
            return { error: 'Failed to upload Proof of Payment.' };
        }
        paymentStatus = 'PAID';
    } else {
        paymentStatus = 'PENDING';
    }

    // Create linked sale record WITHOUT touching books.qty_in_stock
    const { data: sale, error: saleError } = await supabase
        .from('sales')
        .insert({
            customer_id: order.customer_id,
            order_id: order.id,
            total_amount: order.total_amount,
            payment_type: paymentType,
            payment_status: paymentStatus,
            pop_file_url: popFilePath,
            admin_notes: 'Collected from Customer Order',
        })
        .select('id')
        .single();

    if (saleError || !sale) {
        console.error('Error creating sale on order collection:', saleError);
        if (popFilePath) {
            await supabase.storage.from(POP_BUCKET).remove([popFilePath]);
        }
        return { error: 'Failed to record sale for order collection.' };
    }

    const orderItems = (order.order_items || []) as Array<{
        book_id: number | null;
        quantity: number;
        price: number;
    }>;

    if (orderItems.length > 0) {
        const saleItemRows = orderItems.map((item) => ({
            sale_id: sale.id,
            book_id: item.book_id,
            quantity: item.quantity,
            price_at_sale: item.price,
        }));

        const { error: saleItemsError } = await supabase.from('sale_items').insert(saleItemRows);
        if (saleItemsError) {
            console.error('Error creating sale items on order collection:', saleItemsError);
            await supabase.from('sales').delete().eq('id', sale.id);
            if (popFilePath) {
                await supabase.storage.from(POP_BUCKET).remove([popFilePath]);
            }
            return { error: 'Failed to save collected sale items.' };
        }
    }

    // Mark the order COLLECTED
    const { error: statusError } = await supabase
        .from('orders')
        .update({ status: 'COLLECTED' })
        .eq('id', orderId);

    if (statusError) {
        console.error('Error marking order COLLECTED:', statusError);
        return { error: 'Sale recorded, but failed to update order status to Collected.' };
    }

    revalidateOrderPaths();
    return { success: true, saleId: sale.id, paymentStatus };
}

export async function moveOrderToStock(orderId: string): Promise<{ success?: boolean; error?: string }> {
    const supabase = await createClient();
    if (!orderId) return { error: 'Order ID is required.' };

    const { data: order, error: fetchError } = await supabase
        .from('orders')
        .select('id, status, order_items ( book_id, quantity )')
        .eq('id', orderId)
        .single();

    if (fetchError || !order) {
        return { error: 'Order not found.' };
    }

    if (order.status !== 'READY') {
        return { error: 'Only Ready orders can be moved to shelf stock.' };
    }

    const orderItems = (order.order_items || []) as Array<{ book_id: number | null; quantity: number }>;

    for (const item of orderItems) {
        if (item.book_id && item.quantity > 0) {
            const { data: book } = await supabase
                .from('books')
                .select('qty_in_stock')
                .eq('id', item.book_id)
                .single();

            if (book) {
                await supabase
                    .from('books')
                    .update({ qty_in_stock: book.qty_in_stock + item.quantity })
                    .eq('id', item.book_id);
            }
        }
    }

    const { error: deleteError } = await supabase
        .from('orders')
        .delete()
        .eq('id', orderId);

    if (deleteError) {
        console.error('Error deleting order after moving to stock:', deleteError);
        return { error: 'Stock incremented, but failed to remove the order.' };
    }

    revalidateOrderPaths();
    return { success: true };
}

export async function deleteOrder(orderId: string): Promise<{ success?: boolean; error?: string }> {
    const supabase = await createClient();
    if (!orderId) return { error: 'Order ID is required.' };

    const { data: order, error: fetchError } = await supabase
        .from('orders')
        .select('id, status')
        .eq('id', orderId)
        .single();

    if (fetchError || !order) {
        return { error: 'Order not found.' };
    }

    if (order.status === 'COLLECTED') {
        return {
            error: 'Cannot delete a collected order. Manage its linked sale from the Sales page instead.',
        };
    }

    const { error: deleteError } = await supabase
        .from('orders')
        .delete()
        .eq('id', orderId);

    if (deleteError) {
        console.error('Error deleting order:', deleteError);
        return { error: 'Failed to delete order.' };
    }

    revalidateOrderPaths();
    return { success: true };
}
