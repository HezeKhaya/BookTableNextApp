'use server';

import { createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';
import { Book, StockSnapshot } from '@/types/database.types';

export type CreateBookInput = {
    title: string;
    author: string;
    price: number;
    qty_in_stock: number;
    sku_number?: string;
    code?: string | number;
    retail?: number;
    discount?: number;
    category?: string;
    publisher?: string;
    supplier?: string;
    image_url?: string | null;
    cover?: string;
    mass?: number;
    extended_title?: string | null;
};

export type UpdateBookInput = {
    title?: string;
    author?: string;
    price?: number;
    retail?: number;
    qty_in_stock?: number;
    supplier?: string;
    category?: string;
    sku_number?: string;
};

function revalidateStockPaths() {
    revalidatePath('/');
    revalidatePath('/stock');
    revalidatePath('/sales');
    revalidatePath('/orders');
}

export async function getBooks(): Promise<{ books: Book[]; error?: string }> {
    const supabase = await createClient();
    const { data: books, error } = await supabase
        .from('books')
        .select('*')
        .order('title', { ascending: true });

    if (error) {
        console.error('Error fetching books:', error);
        return { books: [], error: 'Failed to fetch books.' };
    }

    return { books: (books || []) as Book[] };
}

export async function searchBooks(
    query: string,
    options: { inStockOnly?: boolean } = {}
): Promise<{ books: Book[]; error?: string }> {
    const supabase = await createClient();
    const trimmed = query?.trim();

    let dbQuery = supabase.from('books').select('*');

    if (options.inStockOnly) {
        dbQuery = dbQuery.gt('qty_in_stock', 0);
    }

    if (trimmed) {
        const escaped = trimmed.replace(/[%_]/g, '\\$&');
        dbQuery = dbQuery.or(
            `title.ilike.%${escaped}%,author.ilike.%${escaped}%,sku_number.ilike.%${escaped}%,code.ilike.%${escaped}%`
        );
    }

    const { data: books, error } = await dbQuery
        .order('title', { ascending: true })
        .limit(20);

    if (error) {
        console.error('Error searching books:', error);
        return { books: [], error: 'Failed to search books.' };
    }

    return { books: (books || []) as Book[] };
}

export async function updateStock(
    bookId: number,
    newQuantity: number
): Promise<{ success?: boolean; error?: string }> {
    if (!bookId || !Number.isInteger(newQuantity) || newQuantity < 0) {
        return { error: 'Stock quantity must be a whole number of 0 or more.' };
    }

    const supabase = await createClient();
    const { error } = await supabase
        .from('books')
        .update({ qty_in_stock: newQuantity })
        .eq('id', bookId);

    if (error) {
        console.error('Error updating stock:', error);
        return { error: 'Failed to update stock.' };
    }

    revalidateStockPaths();
    return { success: true };
}

export async function deleteBook(bookId: number): Promise<{ success?: boolean; error?: string }> {
    if (!bookId) return { error: 'Book ID is required.' };

    const supabase = await createClient();
    const { error } = await supabase
        .from('books')
        .delete()
        .eq('id', bookId);

    if (error) {
        console.error('Error deleting book:', error);
        return { error: 'Failed to delete book.' };
    }

    revalidateStockPaths();
    return { success: true };
}

export async function createBook(
    data: CreateBookInput
): Promise<{ success?: boolean; book?: Book; error?: string }> {
    const title = data.title?.trim();
    const author = data.author?.trim() || 'Unknown Author';

    if (!title) {
        return { error: 'Book title is required.' };
    }

    if (typeof data.price !== 'number' || Number.isNaN(data.price) || data.price < 0) {
        return { error: 'A valid non-negative price is required.' };
    }

    if (!Number.isInteger(data.qty_in_stock) || data.qty_in_stock < 0) {
        return { error: 'Stock quantity must be a whole number of 0 or more.' };
    }

    const supabase = await createClient();

    const sku =
        data.sku_number?.trim() ||
        `BK-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    const code =
        data.code !== undefined && data.code !== null && String(data.code).trim() !== ''
            ? String(data.code).trim()
            : String(Math.floor(1000 + Math.random() * 9000));

    const retail =
        data.retail !== undefined && !Number.isNaN(data.retail) && data.retail >= 0
            ? data.retail
            : data.price;

    const { data: book, error } = await supabase
        .from('books')
        .insert({
            title,
            author,
            price: data.price,
            retail,
            discount: data.discount ?? 0,
            qty_in_stock: data.qty_in_stock,
            sku_number: sku,
            code,
            category: data.category?.trim() || 'Uncategorized',
            publisher: data.publisher?.trim() || 'Unknown',
            supplier: data.supplier?.trim() || 'Manual',
            image_url: data.image_url?.trim() || null,
            cover: data.cover?.trim() || 'Paperback',
            mass: data.mass !== undefined && !Number.isNaN(data.mass) ? Math.round(data.mass) : 0,
            extended_title: data.extended_title?.trim() || null,
        })
        .select('*')
        .single();

    if (error || !book) {
        console.error('Error creating book:', error);
        return { error: 'Failed to create book.' };
    }

    revalidateStockPaths();
    return { success: true, book: book as Book };
}

export async function updateBook(
    bookId: number,
    data: UpdateBookInput
): Promise<{ success?: boolean; book?: Book; error?: string }> {
    if (!bookId) {
        return { error: 'Book ID is required.' };
    }

    const updatePayload: Partial<
        Pick<
            Book,
            'title' | 'author' | 'price' | 'retail' | 'qty_in_stock' | 'supplier' | 'category' | 'sku_number'
        >
    > = {};

    if (data.title !== undefined) {
        const trimmed = data.title.trim();
        if (!trimmed) return { error: 'Book title cannot be empty.' };
        updatePayload.title = trimmed;
    }
    if (data.author !== undefined) {
        updatePayload.author = data.author.trim() || 'Unknown Author';
    }
    if (data.price !== undefined) {
        if (Number.isNaN(data.price) || data.price < 0) {
            return { error: 'Price must be 0 or greater.' };
        }
        updatePayload.price = data.price;
    }
    if (data.retail !== undefined) {
        if (Number.isNaN(data.retail) || data.retail < 0) {
            return { error: 'Retail price must be 0 or greater.' };
        }
        updatePayload.retail = data.retail;
    }
    if (data.qty_in_stock !== undefined) {
        if (!Number.isInteger(data.qty_in_stock) || data.qty_in_stock < 0) {
            return { error: 'Stock quantity must be a whole number of 0 or more.' };
        }
        updatePayload.qty_in_stock = data.qty_in_stock;
    }
    if (data.supplier !== undefined) {
        updatePayload.supplier = data.supplier.trim() || 'Manual';
    }
    if (data.category !== undefined) {
        updatePayload.category = data.category.trim() || 'Uncategorized';
    }
    if (data.sku_number !== undefined) {
        const trimmedSku = data.sku_number.trim();
        if (!trimmedSku) return { error: 'SKU number cannot be empty.' };
        updatePayload.sku_number = trimmedSku;
    }

    if (Object.keys(updatePayload).length === 0) {
        return { error: 'No fields provided to update.' };
    }

    const supabase = await createClient();
    const { data: book, error } = await supabase
        .from('books')
        .update(updatePayload)
        .eq('id', bookId)
        .select('*')
        .single();

    if (error || !book) {
        console.error('Error updating book:', error);
        return { error: 'Failed to update book details.' };
    }

    revalidateStockPaths();
    return { success: true, book: book as Book };
}

export async function getStockSnapshots(): Promise<{ snapshots: StockSnapshot[]; error?: string }> {
    const supabase = await createClient();
    const { data: snapshots, error } = await supabase
        .from('stock_snapshots')
        .select('*')
        .order('snapshot_date', { ascending: false });

    if (error) {
        console.error('Error fetching stock snapshots:', error);
        return { snapshots: [], error: 'Failed to fetch stock snapshots.' };
    }

    const userIds = Array.from(
        new Set((snapshots || []).map((s) => s.created_by).filter((id): id is string => Boolean(id)))
    );

    let userMap: Record<string, string> = {};
    if (userIds.length > 0) {
        const { data: usersData, error: usersError } = await supabase
            .from('users')
            .select('id, first_name')
            .in('id', userIds);

        if (!usersError && usersData) {
            userMap = usersData.reduce(
                (acc, user) => {
                    acc[user.id] = user.first_name;
                    return acc;
                },
                {} as Record<string, string>
            );
        }
    }

    const formattedSnapshots: StockSnapshot[] = (snapshots || []).map((s) => ({
        ...s,
        created_by_user: { first_name: userMap[s.created_by] || 'Unknown' },
    }));

    return { snapshots: formattedSnapshots };
}

export async function createStockSnapshot(userId: string): Promise<{
    success?: boolean;
    snapshot?: StockSnapshot;
    error?: string;
}> {
    if (!userId) {
        return { error: 'User ID is required to create a snapshot.' };
    }

    const supabase = await createClient();

    const { data: books, error: booksError } = await supabase.from('books').select('*');

    if (booksError || !books) {
        console.error('Error fetching books for snapshot:', booksError);
        return { error: 'Failed to fetch current stock for snapshot.' };
    }

    let totalBooksCount = 0;
    let totalValue = 0;

    const snapshotData = books.map((book) => {
        totalBooksCount += book.qty_in_stock;
        totalValue += book.price * book.qty_in_stock;

        return {
            id: book.id,
            sku_number: book.sku_number,
            title: book.title,
            author: book.author,
            qty_in_stock: book.qty_in_stock,
            price: book.price,
        };
    });

    const { data: snapshot, error: snapshotError } = await supabase
        .from('stock_snapshots')
        .insert({
            total_books_count: totalBooksCount,
            total_value: totalValue,
            created_by: userId,
            data: snapshotData,
        })
        .select('*')
        .single();

    if (snapshotError || !snapshot) {
        console.error('Error creating stock snapshot:', snapshotError);
        return { error: 'Failed to save stock snapshot.' };
    }

    revalidatePath('/stock');
    return { success: true, snapshot: snapshot as StockSnapshot };
}
