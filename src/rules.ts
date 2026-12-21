export const IDENTIFIER_HEADERS = new Set([
  "sku",
  "product sku",
  "item sku",
  "id",
  "product id",
]);

export const SKU_HEADERS = ["sku", "product sku", "item sku"];
export const ID_HEADERS = ["id", "product id"];

export const STOCK_HEADERS = new Set([
  "stock",
  "stock quantity",
  "qty",
  "quantity",
  "inventory",
  "stock_qty",
]);

export const PRICE_HEADERS_PRIORITY = [
  "regular price",
  "price",
  "unit price",
  "cost",
  "cost price",
  "wholesale price",
  "sale price",
  "msrp",
  "rrp",
  "list price",
];

export const PRICE_HEADERS = new Set(PRICE_HEADERS_PRIORITY);

export function normalizeHeader(header: string): string {
  return header.trim().toLowerCase();
}

export function stripCurrency(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:[$€£¥₹]|USD|EUR|GBP|CAD|AUD)\s*/i, "")
    .replace(/\s*(?:USD|EUR|GBP|CAD|AUD)$/i, "")
    .trim();
}

/**
 * Detects European comma-decimal values like "18,50", "1.299,00", or "1 299,50".
 * Returns a dot-decimal suggestion when matched, or null otherwise.
 */
export function detectEuropeanCommaDecimal(raw: string): string | null {
  const cleaned = stripCurrency(raw);
  if (!cleaned) return null;

  // Pattern 1: Dot or space thousands separator + comma decimal: 1.299,00 or 1 299,50
  if (/^[+-]?\d{1,3}(?:[.\s]\d{3})+,\d{1,4}$/.test(cleaned)) {
    return cleaned.replace(/[.\s]/g, "").replace(",", ".");
  }

  // Pattern 2: Unambiguous comma decimal with 1-2 or 4 decimal digits: 18,50 or 9,5 or 18,5000
  if (/^[+-]?\d+,(?:\d{1,2}|\d{4})$/.test(cleaned)) {
    return cleaned.replace(",", ".");
  }

  return null;
}

/**
 * Parses a standard numeric price (dot decimal, optional US thousands commas).
 * Returns null if the string is non-numeric or European comma-decimal.
 */
export function parseStandardPrice(raw: string): number | null {
  const cleaned = stripCurrency(raw);
  if (!cleaned) return null;
  if (detectEuropeanCommaDecimal(raw) !== null) return null;

  let normalized = cleaned;
  if (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(cleaned)) {
    normalized = cleaned.replace(/,/g, "");
  }

  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isScientificNotationSku(sku: string): boolean {
  return /^\d+(?:\.\d+)?[eE][+-]?\d+$/.test(sku.trim());
}

export function isAllDigits(value: string): boolean {
  return /^\d+$/.test(value);
}

export const RULE_DOCS: ReadonlyArray<{
  id: string;
  severity: string;
  summary: string;
}> = [
  {
    id: "WOO-STOCK-01",
    severity: "error",
    summary: "Blank Stock cells that can wipe live inventory to 0 on update.",
  },
  {
    id: "WOO-DEC-02",
    severity: "error",
    summary: "European comma decimals (e.g. 18,50 or 1.299,00) in price columns.",
  },
  {
    id: "WOO-NONNUM-03",
    severity: "error",
    summary: "Non-numeric placeholders (TBD, Call for price, N/A, Consultar, -) in price columns.",
  },
  {
    id: "WOO-SKU-04",
    severity: "error / warning",
    summary: "Missing or duplicate SKUs (error); SKU whitespace, scientific notation, or stripped leading zeros (warning).",
  },
  {
    id: "WOO-JUMP-05",
    severity: "error / warning",
    summary: "Extreme >= 3x / <= 1/3x pack-size price jumps (error) or >= 50% swings (warning) vs --baseline.",
  },
  {
    id: "WOO-HDR-06",
    severity: "error",
    summary: "Trailing/leading whitespace in CSV headers or missing SKU/ID identifier column.",
  },
];
