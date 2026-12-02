'use server';

import { createClient } from '@/utils/supabase/server';
import { DashboardActivityItem, DashboardData } from '@/types/database.types';

type BookTitleRelation = { title?: string | null } | Array<{ title?: string | null }> | null;
type ActivityItemRelation = { quantity?: number; books?: BookTitleRelation };
type CustomerNameRelation =
    | { first_name?: string | null; last_name?: string | null }
    | Array<{ first_name?: string | null; last_name?: string | null }>
    | null;

function summarizeBookTitles(
    items: ActivityItemRelation[] | null | undefined,
    fallback: string
): string {
    if (!items || items.length === 0) return fallback;

    const titles = items
        .map((item) => {
            if (!item.books) return null;
            if (Array.isArray(item.books)) return item.books[0]?.title || null;
            return item.books.title || null;
        })
        .filter((t): t is string => Boolean(t));

    if (titles.length === 0) return fallback;
    if (titles.length === 1) return titles[0];
    return `${titles[0]} + ${titles.length - 1} more`;
}

function formatCustomerName(
    customer: CustomerNameRelation | undefined,
    fallback: string
): string {
    if (!customer) return fallback;
    const c = Array.isArray(customer) ? customer[0] : customer;
    if (!c) return fallback;
    const full = `${c.first_name || ''} ${c.last_name || ''}`.trim();
    return full || fallback;
}

export async function getDashboardData(): Promise<{ data?: DashboardData; error?: string }> {
    const supabase = await createClient();

    try {
        const [
            pendingEftRes,
            requestedOrdersRes,
            readyOrdersRes,
            outOfStockRes,
            lowStockRes,
            pendingUsersRes,
            recentSalesRes,
            recentOrdersRes,
        ] = await Promise.all([
            supabase
                .from('sales')
                .select('id', { count: 'exact', head: true })
                .eq('payment_status', 'PENDING'),
            supabase
                .from('orders')
                .select('id', { count: 'exact', head: true })
                .in('status', ['REQUESTED', 'CAPTURED']),
            supabase
                .from('orders')
                .select('id', { count: 'exact', head: true })
                .eq('status', 'READY'),
            supabase
                .from('books')
                .select('id', { count: 'exact', head: true })
                .eq('qty_in_stock', 0),
            supabase
                .from('books')
                .select('id', { count: 'exact', head: true })
                .gte('qty_in_stock', 1)
                .lte('qty_in_stock', 2),
            supabase
                .from('users')
                .select('id', { count: 'exact', head: true })
                .eq('role_id', 1),
            supabase
                .from('sales')
                .select(
                    `
                    id,
                    total_amount,
                    payment_type,
                    payment_status,
                    created_at,
                    customers ( first_name, last_name ),
                    sale_items ( quantity, books ( title ) )
                `
                )
                .in('payment_status', ['PENDING', 'PAID'])
                .order('created_at', { ascending: false })
                .limit(8),
            supabase
                .from('orders')
                .select(
                    `
                    id,
                    total_amount,
                    status,
                    created_at,
                    customers ( first_name, last_name ),
                    order_items ( quantity, books ( title ) )
                `
                )
                .order('created_at', { ascending: false })
                .limit(8),
        ]);

        const saleActivities: DashboardActivityItem[] = (recentSalesRes.data || []).map((sale) => ({
            id: sale.id,
            kind: 'SALE',
            title: summarizeBookTitles(sale.sale_items as ActivityItemRelation[] | null, 'Book Sale'),
            subtitle: formatCustomerName(sale.customers as CustomerNameRelation, 'Walk-in'),
            amount: Number(sale.total_amount) || 0,
            status: sale.payment_status,
            paymentType: sale.payment_type as 'CASH' | 'EFT',
            createdAt: sale.created_at,
        }));

        const orderActivities: DashboardActivityItem[] = (recentOrdersRes.data || []).map((order) => ({
            id: order.id,
            kind: 'ORDER',
            title: summarizeBookTitles(order.order_items as ActivityItemRelation[] | null, 'Customer Order'),
            subtitle: formatCustomerName(order.customers as CustomerNameRelation, 'Customer'),
            amount: Number(order.total_amount) || 0,
            status: order.status === 'CAPTURED' ? 'REQUESTED' : order.status,
            createdAt: order.created_at,
        }));

        const recentActivity = [...saleActivities, ...orderActivities]
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .slice(0, 8);

        const data: DashboardData = {
            pendingEftCount: pendingEftRes.count || 0,
            requestedOrdersCount: requestedOrdersRes.count || 0,
            readyOrdersCount: readyOrdersRes.count || 0,
            outOfStockCount: outOfStockRes.count || 0,
            lowStockCount: lowStockRes.count || 0,
            pendingUsersCount: pendingUsersRes.count || 0,
            recentActivity,
        };

        return { data };
    } catch (error) {
        console.error('Error loading dashboard data:', error);
        return { error: 'Failed to load dashboard summary.' };
    }
}
