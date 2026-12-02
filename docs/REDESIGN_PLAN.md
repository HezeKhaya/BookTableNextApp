# BookTable Admin-First Redesign & Simplification Plan

This document captures the full scope of what to **cut**, **simplify**, and **redesign** in `BookTableNextApp` (while preserving live Supabase data and keeping `BookTable.FunctionApp` as a fast Good Neighbours catalog autofill helper).

---

## 1. Guiding Principles (Agreed Decisions)

| Area | New Design |
| :--- | :--- |
| **App Identity** | Admin-only tool behind `/login`. No public storefront, book detail pages, or shopping cart. |
| **Devices & Layout** | Mobile-first for Sunday book table use (bottom navigation + touch-friendly cards/forms), scaling to a persistent left sidebar on desktop for mid-week admin tasks. |
| **Sales vs. Orders** | Two clear, non-overlapping lifecycles: **Sales** (in-stock table purchases) and **Customer Orders** (out-of-stock requests managed end-to-end on Orders). No shadow `ORDERED` records in `sales`. |
| **Order Payment** | Customers pay on collection. Clicking **Collect & Pay** on a `READY` order records Cash (Sale → `PAID`), EFT + PoP now (Sale → `PAID`), or EFT without PoP yet (Sale → `PENDING` in Pending EFTs), creates a linked `sales` record (without decrementing stock), and marks the order `COLLECTED` in one step. |
| **Supplier Invoices** | Single centralized **Invoices** log (supplier, date, amount, file), completely decoupled from Order status transitions, with optional linking (`orders.invoice_id`) either from an Order card or in batch when uploading an invoice. |
| **EFT Proof of Payment** | Upload PoP either **right during sale capture** (marking it `PAID` immediately) or **inline on any Pending EFT row** in the Sales list. PoP remains required to mark an EFT sale `PAID`. |
| **Customers on Sales** | **Optional ("Walk-in")** for immediately Paid sales; **required (name + phone)** for Pending EFT sales and Customer Orders. |
| **Stock & Good Neighbours** | Keep `BookTable.FunctionApp` as an optional "Autofill by Code/SKU" helper in Stock & Orders, plus full **manual book add/edit** (title, author, price, qty, supplier) and **multi-book orders** from local catalog or Good Neighbours. |
| **Snapshots & Docs** | Move **Stock Snapshots** into a tab inside **Stock**. Remove `/admin/docs` and replace with brief inline guidance/empty states. |
| **Auth & Onboarding** | Keep Sign Up & Google Sign-In on `/login`, but default new accounts to `role_id = 1` (Pending) with a friendly **"Waiting for Admin Approval"** screen until a System Admin activates them. |
| **Database Safety** | Live production Supabase data: strictly additive/backwards-compatible SQL migrations with safe handling of existing `CAPTURED`/`READY` orders and legacy `ORDERED` sales. |

---

## 2. What to Trim / Remove

### Routes & Pages to Remove
- `src/app/page.tsx` (public storefront catalog) — *replaced with the Admin Dashboard*
- `src/app/book/[id]/` — public book detail page
- `src/app/cart/page.tsx` — public shopping cart page
- `src/app/add-book/page.tsx` — orphaned route outside `/admin`; *folded into a modal inside Stock*
- `src/app/admin/record-keeping/` — catch-all page eliminated (*Invoices* becomes top-level; *Stock Snapshots* moves into *Stock*)
- `src/app/admin/docs/` and `src/docs/` — static markdown/mermaid docs replaced by lightweight inline UI hints

### Components, Contexts & Actions to Remove
- Storefront components: `ClientHome.tsx`, `BookCard.tsx`, `FilterChips.tsx`, `AddToCartButton.tsx` (and their CSS modules)
- Cart system: `src/context/CartContext.tsx`, `src/app/actions/cart.ts`
- Old navigation chrome: storefront `Header.tsx` (shopping bag icon, public search bar, "EARLY ACCESS" badge) & hidden `SideMenu.tsx` drawer — *replaced by an always-visible Admin Shell*
- Separate `PendingSalesList.tsx` widget — *merged directly into the unified Sales view with a Pending EFT tab/badge and inline PoP upload*
- Doc rendering components: `MarkdownRenderer.tsx`, `MermaidChart.tsx`
- Dead code: unused placeholder `addBook` action in `src/app/actions/book.ts`, legacy `src/lib/categoryUtils.ts` (storefront filter chips)

### Unused Packages to Remove from `package.json`
- `mermaid`
- `react-markdown` and `remark-gfm`
- `bcryptjs` and `@types/bcryptjs`

---

## 3. New Information Architecture & Navigation

All authenticated admins (`role_id >= 2`) use a single, consistent **Admin Shell** (bottom tab bar on mobile + persistent left sidebar on desktop). Legacy `/admin/*` URLs redirect to the clean routes so existing bookmarks don't break.

| Route | Label | Purpose |
| :--- | :--- | :--- |
| `/` | **Home (Dashboard)** | At-a-glance status cards (**Pending EFTs**, **Outstanding Orders**, **Ready for Pickup**, **Out of Stock**) + 1-tap quick actions (**New Sale**, **New Order**, **Upload Invoice**). |
| `/sales` | **Sales** | **New Sale** (fast checkout flow) + **Sales History** with quick status filter tabs (`All`, `Pending EFT` with count badge, `Paid`), inline PoP upload on Pending rows, edit & delete. |
| `/orders` | **Orders** | **Customer Orders** list filtered by status (`Requested`, `Ready`, `Collected`), **New Order** (multi-book, local search or GN autofill), 1-tap `Mark Ready`, optional supplier invoice link, recovery actions (`Revert to Requested`, `Move to Stock`, `Delete`), and **Collect & Pay** modal. |
| `/stock` | **Stock** | Two tabs: **Inventory** (search, low/out-of-stock filter, inline/modal edit of qty, price & metadata, **Add Book** with GN autofill or manual form) and **Snapshots** (point-in-time inventory audit). |
| `/invoices` | **Invoices** | Centralized **Supplier Invoices** log (supplier, date, amount, PDF/image preview, upload, delete, plus count of linked orders). |
| `/users` | **Users** | Staff accounts & role management (`Pending / General`, `Book Keeper`, `System Admin`), with a clear "Pending Approval" highlight at the top for System Admins. |
| `/login` | **Login** | Clean admin-branded Login / Sign Up / Google Sign-In screen. |
| `/pending-approval` | **Pending Approval** | Friendly holding page shown to signed-in users with `role_id = 1` (with a refresh/check button and Log Out button). |

---

## 4. Simplified Core Workflows

### A. Sales & EFT Proof of Payment (`/sales`)
```mermaid
flowchart TD
    A["New Sale"] --> B["Add In-Stock Books"]
    B --> C{"Payment Method?"}
    C -- "Cash" --> D["Customer Optional (Walk-in default)"]
    D --> E["Save as PAID (Stock Decremented)"]
    C -- "EFT" --> F{"PoP File Available Now?"}
    F -- "Yes" --> G["Attach PoP + Customer Optional"]
    G --> E
    F -- "No" --> H["Customer Required (Name + Phone)"]
    H --> I["Save as PENDING (Stock Decremented)"]
    I --> J["Later: Upload PoP Inline in Sales List"]
    J --> K["Auto-marked PAID"]
```
**Key bug fixes included:**
- Prevent deleting/editing an order-linked sale from wrongly adding stock back (check `sales.order_id IS NULL` before touching `books.qty_in_stock`).
- Validate stock availability cleanly when recording or editing quantities.
- Replace browser `alert()` / `confirm()` popups with clean inline toasts and confirmation dialogs.

### B. Customer Orders → Collection Handoff (`/orders`)
```mermaid
flowchart TD
    A["New Customer Order"] --> B["Add 1 or More Books (Local Search / GN Autofill / Manual)"]
    B --> C["Select or Create Customer (Required)"]
    C --> D["Saved as REQUESTED"]
    D --> E["1-Tap Mark READY (Fetched from Supplier)"]
    E --> F{"Outcome"}
    F -- "Member Picks Up" --> G["Click Collect & Pay (Cash / EFT + Optional PoP)"]
    G --> H["Creates Linked Sale (order_id FK, No Stock Change) + Marks Order COLLECTED"]
    F -- "Member Cancels After Fetch" --> I["Move to Stock (Increments Shelf Qty + Removes Order)"]
    F -- "Mis-tap" --> J["Revert to REQUESTED"]
```
**What disappears:**
- No artificial `ORDERED` step — only the 3 real-world states (`REQUESTED` → `READY` → `COLLECTED`).
- No more uploading an invoice just to move an order to `READY`.
- No more silent `ORDERED` shadow rows polluting the Sales History table.
- No more regex parsing of `admin_notes` (`Linked to Order <uuid>`).

### C. Centralized Supplier Invoices (`/invoices`)
- Single table and upload flow (Supplier, Invoice Date, Amount, File — raising the file size limit from 1MB to 5MB so phone photos of paper invoices don't fail).
- Optional order linking works from either side: link an invoice on an individual Order card, OR batch-select unlinked Orders when uploading a supplier invoice on `/invoices` — never blocking `Mark Ready`.
- Fix `deleteInvoice` so it also removes the file from Supabase Storage.

### D. Stock Management (`/stock`)
- **Add Book Modal**: Two modes — **Lookup by Good Neighbours Code/SKU** (calls `/api/catalog/{identifier}` to preview & autofill fields before saving) or **Manual Entry** (title, author, price, quantity, supplier, optional ISBN/SKU).
- **Edit Book**: Edit quantity quickly inline OR edit full details (title, author, price, retail, supplier) in an edit modal.
- **Snapshots Tab**: Reuses existing `stock_snapshots` data, moved next to Inventory.

---

## 5. Safe Production Database Migration Plan

All SQL changes are **additive and backwards-compatible** so live production data in Supabase is never lost (`src/db/migrate_admin_redesign.sql`):

1. **Link Orders ↔ Invoices & Sales cleanly with Foreign Keys**:
   - `ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL;`
   - `ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS notes text;`
   - `ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL;`
2. **Rename `CAPTURED` → `REQUESTED` cleanly (keeping 3 statuses)**:
   - Temporarily allow `('REQUESTED', 'READY', 'COLLECTED', 'CAPTURED')`, migrate `CAPTURED` → `REQUESTED`, then tighten the check constraint to `('REQUESTED', 'READY', 'COLLECTED')`.
   - Preserve existing `orders.invoice_file_url` column as read-only fallback for historical orders.
3. **Migrate legacy `ORDERED` shadow sales safely**:
   - Backfill `sales.order_id` on existing sales whose `admin_notes` matches `Linked to Order <uuid>`.
   - Include a dry-run `SELECT` check to inspect any legacy `sales` rows still in `payment_status = 'ORDERED'` before removing shadow rows whose parent order is still `READY`.
4. **Harden `handle_new_user()` Auth Trigger**:
   - Update `public.handle_new_user()` to default `v_role_id := 1` (Pending / General) instead of `2` (Book Keeper), and remove `role_id: 2` from `src/app/actions/auth.ts`.
5. **Server-side Auth Enforcement**:
   - Update `src/utils/supabase/middleware.ts` so all routes except `/login`, `/auth/callback`, and `/pending-approval` require an authenticated user, and users with `role_id <= 1` are routed to `/pending-approval`.

---

## 6. UI Surfaces to Design (For Visual Redesign / `docs/DESIGN.md`)

When prototyping the new look and feel, cover these core components and states (both **mobile ~390px** and **desktop ~1280px**):

1. **App Shell**: Mobile bottom tab bar (`Home`, `Sales`, `Orders`, `Stock`, `More/Invoices/Users`) + compact top bar with user menu; Desktop persistent left sidebar + clean content header.
2. **Dashboard (`/`)**: 4 KPI status cards (Pending EFTs, Outstanding Orders, Ready for Pickup, Out of Stock), quick action buttons, recent activity feed.
3. **Sales (`/sales`)**:
   - Fast checkout capture form (Book search + cart line items + Cash/EFT toggle + inline PoP dropzone/camera upload + optional Walk-in vs Customer search/create).
   - Sales list (card layout on mobile, clean table on desktop) with filter pills (`All`, `Pending EFT`, `Paid`), payment badges (`CASH`, `EFT`), status badges (`PAID`, `PENDING`), and inline `Upload PoP` action.
4. **Customer Orders (`/orders`)**:
   - Status filter pills (`Requested`, `Ready`, `Collected`) with counts.
   - Order cards/rows showing customer, books, total, optional linked invoice pill, primary next-step action (`Mark Ready →` / `Collect & Pay`), plus secondary actions (`Link Invoice`, `Revert to Requested`, `Move to Stock`, `Delete`).
   - **New Order** modal (multi-book: local search / Good Neighbours code lookup / manual) and **Collect & Pay** modal (Cash/EFT + optional PoP).
5. **Stock (`/stock`)**: Inventory & Snapshots tabs, search + Low/Out-of-Stock filter, stock quantity stepper/inline edit, **Add/Edit Book** modal (GN autofill + manual).
6. **Invoices (`/invoices`)** & **Users (`/users`)**: Clean list/table layouts, Upload Invoice modal, Pending Approval highlight banner on Users.
7. **Auth Screens**: `/login` (email/password + Google Sign-In) and `/pending-approval` waiting state.
8. **Shared Primitives**: Color tokens (surfaces, primary accent, semantic status colors for Paid/Pending/Requested/Ready/Collected/Low Stock), typography scale, buttons, form inputs, modals/bottom sheets, toasts, and empty states.

---

## 7. Phased Implementation Roadmap

1. **Phase 1 — Foundation, Design Tokens, Auth Guard & Admin Shell**
2. **Phase 2 — Redesigned Sales (`/sales`) & Centralized Invoices (`/invoices`)**
3. **Phase 3 — Redesigned Customer Orders (`/orders`)**
4. **Phase 4 — Stock Management (`/stock`) & Users (`/users`)**
5. **Phase 5 — Verification, Responsive QA & Cleanup**
