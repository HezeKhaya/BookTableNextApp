import { SupplierBookDto } from "@/types/database.types";

/**
 * Formats a numeric value in South African Rand (e.g. "R 245.00").
 */
export function formatRand(amount: number): string {
  const num = Number(amount);
  const safe = Number.isFinite(num) ? num : 0;
  return `R ${safe.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Formats an ISO timestamp into a concise human-readable relative/formatted date.
 */
export function formatOrderDate(iso: string): {
  relative: string;
  formatted: string;
} {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return { relative: "", formatted: "" };
  }

  const formatted = date.toLocaleDateString("en-ZA", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  let relative = formatted;
  if (diffMs < 0) {
    relative = formatted;
  } else if (diffMins < 1) {
    relative = "Just now";
  } else if (diffMins < 60) {
    relative = `${diffMins}m ago`;
  } else if (diffHours < 24 && date.getDate() === now.getDate()) {
    relative = `Today`;
  } else if (diffDays === 1 || (diffHours < 48 && date.getDate() === now.getDate() - 1)) {
    relative = "Yesterday";
  } else if (diffDays < 7) {
    relative = `${diffDays}d ago`;
  } else {
    relative = date.toLocaleDateString("en-ZA", {
      day: "numeric",
      month: "short",
    });
  }

  return { relative, formatted };
}

/**
 * Formats an invoice date string (YYYY-MM-DD or ISO).
 */
export function formatInvoiceDate(dateStr: string): string {
  if (!dateStr) return "";
  // Handle pure YYYY-MM-DD safely without timezone shifts
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? new Date(`${dateStr}T00:00:00`)
    : new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString("en-ZA", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Produces a short monospace invoice reference from an invoice id (e.g. "INV-A3F91C").
 */
export function formatInvoiceRef(invoiceId: string): string {
  const clean = (invoiceId || "").replace(/-/g, "").slice(0, 6).toUpperCase();
  return clean ? `INV-${clean}` : "INV";
}

/**
 * Normalizes camelCase / PascalCase SupplierBookDto fields from BookTable.FunctionApp.
 */
export function extractSupplierBookFields(dto: SupplierBookDto) {
  const title = (dto.title || dto.Title || "Untitled Book").trim();
  const author = (dto.author || dto.Author || "Unknown Author").trim();
  const rawPrice = dto.price ?? dto.Price ?? dto.retail ?? dto.Retail ?? 0;
  const rawRetail = dto.retail ?? dto.Retail ?? rawPrice;
  const price = Number.isFinite(Number(rawPrice)) ? Number(rawPrice) : 0;
  const retail = Number.isFinite(Number(rawRetail)) ? Number(rawRetail) : price;
  const sku = String(
    dto.barcode ?? dto.Barcode ?? dto.code ?? dto.Code ?? ""
  ).trim();
  const cover = (dto.cover || dto.Cover || "").trim();
  const supplier = (dto.supplier || dto.Supplier || "Good Neighbours").trim();
  const imageUrl = (dto.imageUrl || dto.ImageUrl || "").trim() || null;

  return {
    title,
    author,
    price,
    retail,
    sku,
    cover,
    supplier,
    imageUrl,
  };
}
