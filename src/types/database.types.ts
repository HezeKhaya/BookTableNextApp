export interface Book {
    id: number;
    sku_number: string;
    code: string;
    author: string;
    title: string;
    extended_title?: string | null;
    qty_in_stock: number;
    retail: number;
    discount: number;
    price: number;
    cover: string;
    mass: number;
    category: string;
    publisher: string;
    supplier: string;
    created_at: string;
    image_url: string | null;
}

export interface SupplierBookDto {
    barcode?: string;
    Barcode?: string;
    code?: string;
    Code?: string;
    author?: string;
    Author?: string;
    title?: string;
    Title?: string;
    extendedTitle?: string | null;
    ExtendedTitle?: string | null;
    qty?: number;
    Qty?: number;
    retail?: number;
    Retail?: number;
    discount?: number;
    Discount?: number;
    price?: number;
    Price?: number;
    cover?: string;
    Cover?: string;
    mass?: number;
    Mass?: number;
    category?: string;
    Category?: string;
    publisher?: string;
    Publisher?: string;
    supplier?: string;
    Supplier?: string;
    imageUrl?: string;
    ImageUrl?: string;
}

export interface User {
    id: string; // uuid
    first_name: string;
    last_name: string;
    email: string;
    phone_number?: string | null;
    role_id: number;
}

export interface Role {
    id: number;
    name: string;
}

export interface Customer {
    id: string;
    first_name: string;
    last_name: string;
    phone_number: string;
    email?: string | null;
    linked_user_id?: string | null;
    created_at: string;
}

export interface Invoice {
    id: string;
    file_url: string;
    storage_path?: string;
    supplier_name: string;
    invoice_date: string;
    amount: number;
    created_at: string;
    linked_orders_count?: number;
}

export type OrderStatus = 'REQUESTED' | 'READY' | 'COLLECTED';

export interface OrderItem {
    id: string;
    order_id: string;
    book_id: number | null;
    quantity: number;
    price: number;
    books?: {
        id?: number;
        title: string;
        author?: string | null;
        sku_number?: string | null;
        image_url?: string | null;
        price?: number;
        qty_in_stock?: number;
    } | null;
}

export interface SaleItem {
    id: string;
    sale_id: string;
    book_id: number | null;
    quantity: number;
    price_at_sale: number;
    books?: {
        id?: number;
        title: string;
        author?: string | null;
        sku_number?: string | null;
        image_url?: string | null;
    } | null;
}

export interface Sale {
    id: string;
    customer_id?: string | null;
    order_id?: string | null;
    total_amount: number;
    payment_type: 'CASH' | 'EFT';
    payment_status: 'PENDING' | 'PAID';
    pop_file_url?: string | null;
    admin_notes?: string | null;
    created_at: string;
    customers?: {
        id?: string;
        first_name: string;
        last_name: string;
        phone_number: string;
        email?: string | null;
    } | null;
    sale_items?: SaleItem[];
}

export interface Order {
    id: string;
    customer_id: string | null;
    total_amount: number;
    status: OrderStatus;
    invoice_id?: string | null;
    invoice_file_url?: string | null;
    notes?: string | null;
    created_at: string;
    customers?: {
        id?: string;
        first_name: string;
        last_name: string;
        phone_number: string;
        email?: string | null;
    } | null;
    order_items?: OrderItem[];
    invoices?: {
        id: string;
        supplier_name: string;
        invoice_date: string;
        amount: number;
        file_url: string;
    } | null;
    linked_sale?: {
        id: string;
        payment_type: 'CASH' | 'EFT';
        payment_status: 'PENDING' | 'PAID';
        pop_file_url?: string | null;
        total_amount: number;
        created_at: string;
    } | null;
}

export interface StockSnapshotItem {
    id: number;
    sku_number: string;
    title: string;
    author: string;
    qty_in_stock: number;
    price: number;
}

export interface StockSnapshot {
    id: string;
    snapshot_date: string;
    total_books_count: number;
    total_value: number;
    created_by: string;
    data: StockSnapshotItem[];
    created_by_user?: {
        first_name: string;
    } | null;
}

export interface DashboardActivityItem {
    id: string;
    kind: 'SALE' | 'ORDER';
    title: string;
    subtitle: string;
    amount: number;
    status: string;
    paymentType?: 'CASH' | 'EFT';
    createdAt: string;
}

export interface DashboardData {
    pendingEftCount: number;
    requestedOrdersCount: number;
    readyOrdersCount: number;
    outOfStockCount: number;
    lowStockCount: number;
    pendingUsersCount: number;
    recentActivity: DashboardActivityItem[];
}
