# BookTable Admin — Design System & UI Specification (`Botanical Sanctuary`)

This document defines the finalized visual direction, design tokens, typography, iconography, responsive shell, and component rules for the redesigned **BookTable Admin** application (paired with `docs/REDESIGN_PLAN.md`).

---

## 1. Visual Direction & Core Decisions

- **Theme Name**: **Botanical Sanctuary** (*Sage, Ink & Honey*)
- **Personality**: Calm, welcoming, modern, and legible in bright church-foyer lighting during busy Sunday mornings, while staying structured and efficient for mid-week desktop admin tasks.
- **Light Mode Only**: **New design decision.** BookTable Admin is intentionally **light-mode only** (`color-scheme: light`). Do not add `@media (prefers-color-scheme: dark)` overrides or a theme switcher. Keeping a single tuned light palette guarantees predictable contrast for volunteers on any phone or laptop screen.
- **Plain, Human Copy**: Avoid retail/hardware jargon such as `"POS"`. Use plain labels everywhere (`"New Sale"`, `"Sales"`, `"Orders"`, `"Stock"`, `"Invoices"`, `"Users"`).
- **Mobile-First Ergonomics**: All primary actions are reachable one-handed with touch targets `≥ 44px × 44px`, pill buttons, bottom sheets on mobile, and a floating bottom dock with an elevated center `+` Quick Actions launcher.

---

## 2. Design Tokens (`src/app/globals.css`)

Drop these tokens directly into `:root` in `src/app/globals.css` (replacing the legacy white/bronze & dark-navy/gold variables).

```css
:root {
  color-scheme: light;

  /* ── Surfaces ────────────────────────────────────────────── */
  --bg-canvas: #F1F5F2;          /* Soft sage mist page background */
  --bg-surface: #FFFFFF;         /* Crisp white cards, modals, sheets */
  --bg-surface-alt: #E7EFEA;     /* Eucalyptus recessed wells, inputs, steppers */
  --bg-sidebar: #EBF2EE;         /* Desktop persistent left rail */

  /* ── Borders ─────────────────────────────────────────────── */
  --border-subtle: #D5E2DA;      /* Default card & divider border */
  --border-strong: #B8CBC0;      /* Hover borders, focus rings, search dropdowns */

  /* ── Ink / Text Hierarchy ────────────────────────────────── */
  --text-primary: #10241E;       /* Deep forest ink — headings, KPI numerals, primary copy */
  --text-secondary: #314B42;     /* Supporting copy, table cells, secondary labels */
  --text-muted: #536E64;         /* Metadata, timestamps, placeholders */

  /* ── Brand Primary (Deep Botanical Forest) ───────────────── */
  --primary: #1B5E4B;            /* Primary CTAs, active tabs, hero banner, FAB */
  --primary-hover: #144A3B;      /* Hover / pressed primary */
  --primary-soft: #E0F2EA;       /* Tinted primary pill / badge fill */
  --primary-border: #A8DAC5;     /* Tinted primary border */
  --primary-foreground: #FFFFFF; /* Text/icons on --primary */

  /* ── Semantic Status Palette (WCAG AA+ on light surfaces) ── */
  /* Paid / Ready for Pickup / Approved */
  --status-paid-fg: #1B5E4B;
  --status-paid-bg: #E0F2EA;
  --status-paid-border: #A8DAC5;

  /* Pending EFT / Low Stock / Pending Approval */
  --status-pending-fg: #9A4E04;
  --status-pending-bg: #FEF3DC;
  --status-pending-border: #F5CF86;

  /* Order Requested */
  --status-requested-fg: #552B87;
  --status-requested-bg: #F3EBFC;
  --status-requested-border: #D4BCF2;

  /* Order Collected / Neutral Metadata */
  --status-collected-fg: #314B42;
  --status-collected-bg: #E7EFEA;
  --status-collected-border: #D5E2DA;

  /* Out of Stock / Destructive Actions / Validation Errors */
  --status-danger-fg: #9F1239;
  --status-danger-bg: #FFE8EE;
  --status-danger-border: #F5B5C6;

  /* ── Radii ───────────────────────────────────────────────── */
  --radius-sm: 10px;             /* Small inline badges / compact buttons */
  --radius-md: 14px;             /* Form inputs, nested well rows */
  --radius-lg: 20px;             /* Standard cards */
  --radius-xl: 24px;             /* Hero strips, KPI tiles, modals/sheets */
  --radius-pill: 9999px;         /* Primary buttons, filter chips, pills, mobile dock */

  /* ── Elevation / Shadows ─────────────────────────────────── */
  --shadow-card: 0 2px 10px rgba(16, 36, 30, 0.05);
  --shadow-float: 0 10px 28px rgba(16, 36, 30, 0.14);
  --shadow-fab: 0 6px 18px rgba(27, 94, 75, 0.36);

  /* ── Spacing & Layout ────────────────────────────────────── */
  --sidebar-width: 240px;
  --mobile-dock-height: 76px;
  --content-max-width: 1120px;

  /* ── Z-Index Layers ──────────────────────────────────────── */
  --z-nav: 20;
  --z-popover: 30;
  --z-modal: 40;
  --z-toast: 50;
}
```

---

## 3. Typography

Wire Google Fonts in `src/app/layout.tsx` via `next/font/google`:

- **Display / Headings & Buttons**: `Plus_Jakarta_Sans` (`600`, `700`) — warm, friendly geometric-humanist feel that echoes rounded modern UI cleanly across iOS, Android, and desktop browsers.
- **Body & Forms**: `Geist` (`400`, `500`, `600`) — crisp legibility for dense lists, book titles, and form inputs.
- **Monospace Data**: `Geist_Mono` (`400`, `500`) — SKUs (`GN-4012`), invoice references (`INV-2026-114`), and phone numbers.
- **Currency & Counts**: Always apply `font-variant-numeric: tabular-nums;` on `R` amounts, KPI figures, and stock counters.

| Role | Font | Size | Weight | Tracking / Line Height |
| :--- | :--- | :--- | :--- | :--- |
| **Page Title** | Display | `24px` (`1.5rem`) | `700` | `-0.02em` / `1.2` |
| **Hero / Modal Title** | Display | `20px` (`1.25rem`) | `700` | `-0.015em` / `1.25` |
| **Section / Card Title** | Display | `16px` (`1rem`) | `700` | `-0.01em` / `1.3` |
| **KPI Numeral** | Display + Tabular | `30px` (`1.875rem`) | `700` | `-0.02em` / `1.05` |
| **Body / List Item** | Body | `14px` (`0.875rem`) | `500–600` | `0` / `1.45` |
| **Button Label** | Display | `13px–14px` | `600` | `0` / `1` |
| **Meta / Badge / Caption** | Body | `12px` (`0.75rem`) | `500–600` | `0` / `1.35` (strict `12px` minimum) |

---

## 4. Iconography (`lucide-react`)

All icons use `lucide-react` (`strokeWidth={2}` default, `18px–20px` in nav/buttons, `15px–16px` in badges/inputs).

> **Important distinction**: The **Brand Logo** uses an open book (`BookOpen`), while the **Stock** section uses a bookshelf spine icon (`Library`) so the two are never visually confused.

| Surface / Concept | `lucide-react` Icon | Notes |
| :--- | :--- | :--- |
| **App Brand Mark (Logo)** | `BookOpen` | Inside a circular or `16px`-rounded `--primary` badge |
| **Home (Dashboard)** | `Home` | Bottom dock & desktop sidebar |
| **Sales** | `CreditCard` | Bottom dock & desktop sidebar |
| **Orders** | `ClipboardCheck` | Bottom dock & desktop sidebar |
| **Stock** | `Library` | Distinct shelf-spines icon (not `BookOpen`) |
| **Invoices** | `FileText` | Desktop sidebar & mobile top-bar pill / Quick Actions |
| **Users / Team** | `Users` | Desktop sidebar & mobile user avatar / Quick Actions |
| **Quick Actions Center Button** | `Plus` | Elevated center circular FAB in mobile dock |
| **Search Input** | `Search` | Book search in New Sale, Stock search |
| **Upload PoP / Invoice** | `Upload` | Inline PoP buttons & dropzones |

---

## 5. Responsive App Shell

### Mobile Shell (`< 768px`, 390px target)
1. **Compact Top Header** (`background: var(--bg-canvas)`):
   - Left: `BookOpen` circular forest badge + `BookTable` wordmark.
   - Right: Compact `Invoices` pill button + circular user initials button (e.g. `KM`) with a `--status-pending-fg` notification dot if any users are pending approval; tapping opens `/users` or account menu.
2. **Scrollable Content Area**:
   - `padding: 0 16px calc(var(--mobile-dock-height) + env(safe-area-inset-bottom) + 24px)`.
3. **Floating Bottom Pill Dock**:
   - Fixed `12px` from bottom/left/right (`bottom: calc(12px + env(safe-area-inset-bottom))`), `border-radius: 9999px`, `background: var(--bg-surface)`, `border: 1px solid var(--border-subtle)`, `box-shadow: var(--shadow-float)`.
   - 5-column grid: `Home`, `Sales` (dot if pending EFTs > 0), **Center Elevated `+` FAB** (`48px × 48px`, `-24px` vertical offset, `--primary` fill, `--shadow-fab`), `Orders` (dot if ready pickups > 0), `Stock`.
   - Tapping `+` opens the **Quick Actions Bottom Sheet** with 1-tap cards for **New Sale**, **New Customer Order**, **Upload Supplier Invoice**, plus shortcuts to **Invoices** and **Users**.

### Desktop Shell (`>= 768px`, 1280px target)
1. **Persistent Left Sidebar (`240px` fixed width)**:
   - `background: var(--bg-sidebar)`, `border-right: 1px solid var(--border-subtle)`.
   - Top brand header (`BookOpen` rounded tile + `BookTable Admin`).
   - Full 6-item pill navigation: `Home`, `Sales` (count badge for Pending EFTs), `Orders` (count badge for Ready pickups), `Stock`, `Invoices`, `Users` (count badge for Pending Approvals).
   - Active nav item: `background: var(--primary)`, `color: var(--primary-foreground)`, `border-radius: 9999px`.
   - Bottom profile card (`--bg-surface`, user name, role, Sign Out link).
2. **Main Content Column**:
   - `background: var(--bg-canvas)`, centered inner container (`max-width: 1120px`), `padding: 28px 32px`.

---

## 6. Screen & Component Specifications

### A. Dashboard (`/`)
- **Welcome Hero Strip**: Full-width `24px`-rounded card in `--primary` (`#1B5E4B`) with greeting, `"Sunday Book Table"` title, and quick pill buttons (`+ New Sale` in crisp white with dark ink, `+ New Order`, and `Upload Invoice` on desktop).
- **Tonal Pastel KPI Tiles** (2×2 grid on mobile, 4×1 grid on desktop):
  - **Style**: Full-bleed soft tonal pastel `24px`-rounded tiles (`padding: 16px`) using each status's `--status-*-bg` fill, subtle `1px solid var(--status-*-border)` outline, and sharpened WCAG AA+ `--status-*-fg` text at full opacity (`font-weight: 700` on heading & `30px` tabular numeral, `font-weight: 600` on CTA link).
  - **The 4 Dashboard Tiles (Exact Headings & CTAs)**:
    | Tile Heading | Token Set | CTA Link | Target View |
    | :--- | :--- | :--- | :--- |
    | **Pending EFTs** | `--status-pending-*` (Honey) | `Upload PoP →` | `/sales` (`Pending EFT` tab) |
    | **Outstanding Orders** | `--status-requested-*` (Plum) | `Mark as Ready →` | `/orders` (`Requested` tab) |
    | **Ready for Pickup** | `--status-paid-*` (Forest) | `Collect & Pay →` | `/orders` (`Ready` tab) |
    | **Out of Stock** | `--status-danger-*` (Berry) | `Restock list →` | `/stock` (`Low / Out of Stock` filter) |
  - Clicking any tile navigates directly to its corresponding filtered queue.
- **Recent Activity Card**: White `20px`-rounded card containing soft `--bg-surface-alt` nested rows (`16px` radius) showing book summary, customer, date, `R` total, and status pill.

### B. Sales (`/sales`) & New Sale Modal
- **Filter Pills**: Horizontal scrollable pill row: `All (N)`, `Pending EFT (N)`, `Paid`.
- **Sales List**:
  - Mobile: Stacked `20px` white cards with book summary, customer/phone, `R` total, divider, `CASH`/`EFT` + `Paid`/`Pending EFT` pills, and an inline **`Upload PoP`** primary pill button directly on any Pending EFT card.
  - Desktop: 2-column card grid or clean table with inline `Upload PoP` button on Pending EFT rows.
- **New Sale Modal / Bottom Sheet**:
  - **Searchable Book Picker (Required — No `<select>` Dropdown)**:
    - Text input (`Search by title, author, or SKU…`) with leading `Search` icon.
    - Live filtered results dropdown below the input showing title, author, monospace SKU, `R` price, and `+ Add (X)` (or disabled `Out of stock` indicator if `qty === 0`).
    - Supports adding **multiple books** to a sale cart. Each cart row sits in a `--bg-surface-alt` `16px` pill-well with `-` / `qty` / `+` steppers capped at `qty_in_stock` (stepping to `0` removes the book).
  - **Payment Toggle**: 2-column pill segmented toggle (`CASH` | `EFT`).
  - **Inline PoP Upload (EFT only)**: Tappable card/dropzone allowing immediate PoP upload (`marks PAID`) or skipping (`saves as PENDING EFT`).
  - **Customer Fields**: Dynamically displays `"Optional · Walk-in"` for Paid Cash/EFT sales and requires **Customer Name + Phone** when saving a Pending EFT.
  - **Primary CTA**: Full-width pill button showing exact outcome & live total (e.g., `Save Paid Sale · R 430` or `Save Pending EFT · R 245`).

### C. Customer Orders (`/orders`)
- **Status Filter Pills**: `Requested · N`, `Ready · N`, `Collected · N`.
- **Order Cards**: Customer name, phone, relative date, `R` total, book list inside a `--bg-surface-alt` inset box, status pill + optional linked invoice pill (`INV-2026-114`), a single clear primary next-step pill button, and compact secondary overflow/icon actions:
  - `REQUESTED` → Primary: `Mark Ready →` (one-tap). Secondary: `Link Invoice`, `Delete`.
  - `READY` → Primary: `Collect & Pay` (opens the **Collect & Pay** modal with `CASH`/`EFT` + optional PoP; Cash or EFT+PoP marks the linked Sale `PAID`, while EFT without PoP marks the Order `COLLECTED` and the linked Sale `PENDING` — never decrementing shelf stock). Secondary: `Link Invoice`, `Revert to Requested`, `Move to Stock`, `Delete`.
  - `COLLECTED` → Shows linked sale status pill (`Paid` or `Pending EFT`) and optional linked invoice pill.
- **New Order Modal**: Supports multi-book lookup (local searchable input, Good Neighbours code lookup, or manual entry) + required customer name & phone.

### D. Stock (`/stock`)
- **Segmented Pill Switcher**: `Inventory` | `Snapshots` inside a `--bg-surface-alt` pill track.
- **Inventory Toolbar**: Full-width rounded search box + `Low / Out of Stock` filter pill.
- **Book Rows**: Title + `Low` / `Out` pill, author + monospace SKU + `R` price, and a tactile pill-shaped inline quantity stepper (`−` `qty` `+`) with `32px–36px` circular buttons. Tapping a row opens the Edit Book modal.
- **Add Book Modal**: Segmented toggle between `GN Autofill` (SKU/ISBN input + `Autofill` button calling `BookTable.FunctionApp`) and `Manual` entry.
- **Snapshots Tab**: Top highlighted `--primary-soft` action banner (`Record New Snapshot`) above historical audit cards.

### E. Invoices (`/invoices`) & Users (`/users`)
- **Invoices**: Clean list of supplier cards/rows showing supplier, invoice ref, date, linked order count, `R` amount, `Open file` action, and `Upload` modal supporting PDF & phone photos up to `5 MB`.
- **Users**: Highlighted `--status-pending-bg` banner at the top listing all `role_id = 1` accounts with 1-tap `Approve` button, followed by active staff cards with role pills (`System Admin`, `Book Keeper`).

### F. Auth Screens (`/login` & `/pending-approval`)
- Centered `max-width: 380px` white `24px`-rounded card on `--bg-canvas`, topped with a `48px` `--primary-soft` rounded square containing the `BookOpen` icon.
- `/pending-approval`: Friendly holding message, tinted `--status-pending-bg` account status pill, `Check Status` primary button, and `Sign Out` soft button.

---

## 7. Shared Primitives & Interaction Rules

| Primitive | Styling & Behavior |
| :--- | :--- |
| **Primary Button** | `--primary` background, `--primary-foreground` text, `border-radius: 9999px`, min height `40px` (`44px` on primary mobile forms), `active: scale(0.975)`. |
| **Soft / Secondary Button** | `--bg-surface-alt` background, `--text-primary` text, `border-radius: 9999px`. |
| **Text Input** | `--bg-surface-alt` fill, `1.5px solid transparent`, `border-radius: 14px`, `10px 14px` padding, `14px` font (use `16px` on iOS mobile inputs to prevent auto-zoom if needed). Focus transitions to `--bg-surface` fill + `--primary` border. |
| **Status Pill** | `border-radius: 9999px`, `padding: 2px 10px`, `12px` semibold text using the semantic `*-bg` and `*-fg` pair. |
| **Modal / Bottom Sheet** | Mobile: bottom-anchored sheet (`border-radius: 24px 24px 0 0`) with a centered `40px × 4px` grab handle (`--border-strong`). Desktop: centered modal (`max-width: 460px`, `border-radius: 24px`). Backdrop: `rgba(16, 36, 30, 0.42)`. |
| **Toasts & Confirmations** | Replace all native `alert()` / `confirm()` dialogs. Toasts appear as floating `--text-primary` dark-forest pills (`#10241E` with white text & emerald check icon) anchored above the bottom dock on mobile and bottom-right on desktop (`2.8s` auto-dismiss). |
| **Empty States** | Centered card with muted icon, 1-line title, 1-line helpful inline hint (replacing `/admin/docs`), and optional primary CTA button. |
