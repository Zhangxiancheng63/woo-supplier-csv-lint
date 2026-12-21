import { parseCsv } from "./csv.js";
import {
  IDENTIFIER_HEADERS,
  ID_HEADERS,
  PRICE_HEADERS,
  PRICE_HEADERS_PRIORITY,
  SKU_HEADERS,
  STOCK_HEADERS,
  detectEuropeanCommaDecimal,
  isAllDigits,
  isScientificNotationSku,
  normalizeHeader,
  parseStandardPrice,
} from "./rules.js";
import type { LintIssue, LintOptions, LintResult, ParsedCsv } from "./types.js";

interface ColumnMap {
  skuIndex: number;
  idIndex: number;
  stockIndices: number[];
  priceIndices: number[];
  primaryPriceIndex: number;
  salePriceIndex: number;
}

function mapColumns(headers: string[]): ColumnMap {
  let skuIndex = -1;
  let idIndex = -1;
  const stockIndices: number[] = [];
  const priceIndices: number[] = [];
  const normalized = headers.map(normalizeHeader);

  for (const candidate of SKU_HEADERS) {
    const idx = normalized.indexOf(candidate);
    if (idx !== -1) {
      skuIndex = idx;
      break;
    }
  }

  for (const candidate of ID_HEADERS) {
    const idx = normalized.indexOf(candidate);
    if (idx !== -1) {
      idIndex = idx;
      break;
    }
  }

  normalized.forEach((name, idx) => {
    if (STOCK_HEADERS.has(name)) {
      stockIndices.push(idx);
    }
    if (PRICE_HEADERS.has(name)) {
      priceIndices.push(idx);
    }
  });

  let primaryPriceIndex = -1;
  for (const candidate of PRICE_HEADERS_PRIORITY) {
    const idx = normalized.indexOf(candidate);
    if (idx !== -1) {
      primaryPriceIndex = idx;
      break;
    }
  }

  const salePriceIndex = normalized.indexOf("sale price");

  return {
    skuIndex,
    idIndex,
    stockIndices,
    priceIndices,
    primaryPriceIndex,
    salePriceIndex,
  };
}

interface BaselineEntry {
  sku: string;
  primaryPrice: number | null;
  salePrice: number | null;
}

interface BaselineIndex {
  byKey: Map<string, BaselineEntry>;
  zeroPaddedNumericByStripped: Map<string, string[]>;
  rowCount: number;
}

function buildBaselineIndex(parsed: ParsedCsv): BaselineIndex {
  const cols = mapColumns(parsed.headers);
  const byKey = new Map<string, BaselineEntry>();
  const zeroPaddedNumericByStripped = new Map<string, string[]>();

  for (const row of parsed.rows) {
    const rawSku =
      cols.skuIndex !== -1 ? (row.cells[cols.skuIndex] ?? "").trim() : "";
    const rawId =
      cols.idIndex !== -1 ? (row.cells[cols.idIndex] ?? "").trim() : "";
    const keySource = rawSku || rawId;
    if (!keySource) continue;

    const primaryRaw =
      cols.primaryPriceIndex !== -1
        ? (row.cells[cols.primaryPriceIndex] ?? "")
        : "";
    const saleRaw =
      cols.salePriceIndex !== -1 ? (row.cells[cols.salePriceIndex] ?? "") : "";

    const primaryPrice = parseStandardPrice(primaryRaw);
    const salePrice = parseStandardPrice(saleRaw);

    byKey.set(keySource.toLowerCase(), {
      sku: keySource,
      primaryPrice,
      salePrice,
    });

    if (rawSku && isAllDigits(rawSku) && rawSku.startsWith("0")) {
      const stripped = rawSku.replace(/^0+/, "") || "0";
      const list = zeroPaddedNumericByStripped.get(stripped) ?? [];
      if (!list.includes(rawSku)) {
        list.push(rawSku);
        zeroPaddedNumericByStripped.set(stripped, list);
      }
    }
  }

  return {
    byKey,
    zeroPaddedNumericByStripped,
    rowCount: parsed.rows.length,
  };
}

function getRowSkuLabel(cells: string[], cols: ColumnMap): string | undefined {
  if (cols.skuIndex !== -1) {
    const v = (cells[cols.skuIndex] ?? "").trim();
    if (v) return v;
  }
  if (cols.idIndex !== -1) {
    const v = (cells[cols.idIndex] ?? "").trim();
    if (v) return v;
  }
  return undefined;
}

function checkPriceJump(
  issues: LintIssue[],
  rowNumber: number,
  columnName: string,
  sku: string,
  oldPrice: number,
  newPrice: number
): void {
  if (oldPrice <= 0 || newPrice <= 0) return;

  const ratio = newPrice / oldPrice;
  const pct = ((newPrice - oldPrice) / oldPrice) * 100;
  const pctFormatted = `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`;

  if (ratio >= 3 || ratio <= 1 / 3) {
    const direction =
      ratio >= 3
        ? `${ratio.toFixed(1)}x price jump`
        : `${(1 / ratio).toFixed(1)}x price drop`;
    issues.push({
      rule: "WOO-JUMP-05",
      severity: "error",
      row: rowNumber,
      column: columnName,
      sku,
      value: newPrice.toFixed(2),
      message: `Extreme ${direction} (${oldPrice.toFixed(2)} -> ${newPrice.toFixed(2)}, ${pctFormatted}). Possible case-vs-each pack-size mismatch.`,
    });
  } else if (Math.abs(newPrice - oldPrice) / oldPrice >= 0.5) {
    const verb = pct >= 0 ? "jump" : "drop";
    issues.push({
      rule: "WOO-JUMP-05",
      severity: "warning",
      row: rowNumber,
      column: columnName,
      sku,
      value: newPrice.toFixed(2),
      message: `Large price ${verb} >= 50% (${oldPrice.toFixed(2)} -> ${newPrice.toFixed(2)}, ${pctFormatted}).`,
    });
  }
}

export function lintCsv(options: LintOptions): LintResult {
  const strict = Boolean(options.strict);
  const parsed = parseCsv(options.supplierCsv);
  const issues: LintIssue[] = [];

  if (parsed.headers.length === 0) {
    issues.push({
      rule: "WOO-HDR-06",
      severity: "error",
      row: 1,
      message: "CSV file is empty or missing a header row.",
    });

    return {
      file: options.supplierPath ?? "<input>",
      baselineFile: options.baselinePath,
      strict,
      summary: {
        rowsScanned: 0,
        baselineRows: 0,
        errors: 1,
        warnings: 0,
        passed: false,
      },
      issues,
    };
  }

  // WOO-HDR-06: Header whitespace and required identifier check
  let hasIdentifier = false;
  parsed.headers.forEach((rawHeader) => {
    const trimmed = rawHeader.trim();
    if (rawHeader !== trimmed) {
      issues.push({
        rule: "WOO-HDR-06",
        severity: "error",
        row: 1,
        column: rawHeader,
        value: rawHeader,
        message: `Header "${rawHeader}" has leading or trailing whitespace. WooCommerce may fail to auto-map this column.`,
      });
    }
    if (IDENTIFIER_HEADERS.has(normalizeHeader(rawHeader))) {
      hasIdentifier = true;
    }
  });

  if (!hasIdentifier) {
    issues.push({
      rule: "WOO-HDR-06",
      severity: "error",
      row: 1,
      message:
        'Missing required identifier column ("SKU" or "ID"). WooCommerce needs a SKU or ID to match existing products.',
    });
  }

  const cols = mapColumns(parsed.headers);
  const baseline = options.baselineCsv
    ? buildBaselineIndex(parseCsv(options.baselineCsv))
    : undefined;

  // Pre-scan zero-padded numeric SKU lengths for intra-file Excel leading-zero detection
  const zeroPaddedLengths = new Map<number, number>();
  if (cols.skuIndex !== -1) {
    for (const row of parsed.rows) {
      const s = (row.cells[cols.skuIndex] ?? "").trim();
      if (s && isAllDigits(s) && s.startsWith("0") && s.length >= 4) {
        zeroPaddedLengths.set(s.length, (zeroPaddedLengths.get(s.length) ?? 0) + 1);
      }
    }
  }
  const commonZeroPaddedLength = Array.from(zeroPaddedLengths.entries())
    .filter(([, count]) => count >= 2)
    .map(([len]) => len)
    .sort((a, b) => b - a)[0];

  const seenSkus = new Map<string, number>();

  for (const row of parsed.rows) {
    const skuLabel = getRowSkuLabel(row.cells, cols);

    // WOO-SKU-04: SKU column checks
    if (cols.skuIndex !== -1) {
      const rawSku = row.cells[cols.skuIndex] ?? "";
      const trimmedSku = rawSku.trim();
      const skuHeader = parsed.headers[cols.skuIndex]!.trim() || "SKU";

      if (!trimmedSku) {
        issues.push({
          rule: "WOO-SKU-04",
          severity: "error",
          row: row.rowNumber,
          column: skuHeader,
          message: `Missing SKU value at row ${row.rowNumber}.`,
        });
      } else {
        if (rawSku !== trimmedSku) {
          issues.push({
            rule: "WOO-SKU-04",
            severity: "warning",
            row: row.rowNumber,
            column: skuHeader,
            sku: trimmedSku,
            value: rawSku,
            message: `SKU "${rawSku}" has leading or trailing whitespace, which can create duplicate products instead of updating.`,
          });
        }

        if (isScientificNotationSku(trimmedSku)) {
          issues.push({
            rule: "WOO-SKU-04",
            severity: "warning",
            row: row.rowNumber,
            column: skuHeader,
            sku: trimmedSku,
            value: trimmedSku,
            message: `SKU "${trimmedSku}" uses Excel scientific notation; precision or trailing digits may be corrupted.`,
          });
        }

        const key = trimmedSku.toLowerCase();
        const firstRow = seenSkus.get(key);
        if (firstRow !== undefined) {
          issues.push({
            rule: "WOO-SKU-04",
            severity: "error",
            row: row.rowNumber,
            column: skuHeader,
            sku: trimmedSku,
            value: trimmedSku,
            message: `Duplicate SKU "${trimmedSku}" (first seen at row ${firstRow}).`,
          });
        } else {
          seenSkus.set(key, row.rowNumber);
        }

        // Excel-stripped leading zero detection
        if (isAllDigits(trimmedSku) && !trimmedSku.startsWith("0")) {
          const normalizedDigits = trimmedSku.replace(/^0+/, "") || "0";
          const baselineMatches =
            baseline && !baseline.byKey.has(key)
              ? baseline.zeroPaddedNumericByStripped.get(normalizedDigits)
              : undefined;

          if (baselineMatches && baselineMatches.length > 0) {
            issues.push({
              rule: "WOO-SKU-04",
              severity: "warning",
              row: row.rowNumber,
              column: skuHeader,
              sku: trimmedSku,
              value: trimmedSku,
              message: `SKU "${trimmedSku}" likely had leading zeros stripped by Excel (baseline has "${baselineMatches[0]}").`,
            });
          } else if (
            commonZeroPaddedLength !== undefined &&
            trimmedSku.length < commonZeroPaddedLength
          ) {
            issues.push({
              rule: "WOO-SKU-04",
              severity: "warning",
              row: row.rowNumber,
              column: skuHeader,
              sku: trimmedSku,
              value: trimmedSku,
              message: `SKU "${trimmedSku}" is shorter than ${commonZeroPaddedLength}-digit zero-padded SKUs in this file; check for Excel-stripped leading zeros.`,
            });
          }
        }
      }
    }

    // WOO-STOCK-01: Blank stock cells
    for (const stockIdx of cols.stockIndices) {
      const rawStock = row.cells[stockIdx] ?? "";
      const colName = parsed.headers[stockIdx]!.trim() || "Stock";
      if (rawStock.trim() === "") {
        issues.push({
          rule: "WOO-STOCK-01",
          severity: "error",
          row: row.rowNumber,
          column: colName,
          sku: skuLabel,
          value: rawStock,
          message: `Blank "${colName}" cell can overwrite live WooCommerce inventory to 0 or out-of-stock.`,
        });
      }
    }

    // WOO-DEC-02 & WOO-NONNUM-03: Price format validation
    for (const priceIdx of cols.priceIndices) {
      const rawPrice = row.cells[priceIdx] ?? "";
      const trimmedPrice = rawPrice.trim();
      if (!trimmedPrice) continue;

      const colName = parsed.headers[priceIdx]!.trim() || "Price";
      const suggested = detectEuropeanCommaDecimal(trimmedPrice);
      if (suggested !== null) {
        issues.push({
          rule: "WOO-DEC-02",
          severity: "error",
          row: row.rowNumber,
          column: colName,
          sku: skuLabel,
          value: trimmedPrice,
          message: `European comma decimal "${trimmedPrice}" in "${colName}". WooCommerce expects "${suggested}".`,
        });
        continue;
      }

      if (parseStandardPrice(trimmedPrice) === null) {
        issues.push({
          rule: "WOO-NONNUM-03",
          severity: "error",
          row: row.rowNumber,
          column: colName,
          sku: skuLabel,
          value: trimmedPrice,
          message: `Non-numeric placeholder "${trimmedPrice}" in "${colName}".`,
        });
      }
    }

    // WOO-JUMP-05: Extreme price change vs baseline
    if (baseline && skuLabel) {
      const baseEntry = baseline.byKey.get(skuLabel.toLowerCase());
      if (baseEntry) {
        if (cols.primaryPriceIndex !== -1 && baseEntry.primaryPrice !== null) {
          const rawNew = row.cells[cols.primaryPriceIndex] ?? "";
          const newPrice = parseStandardPrice(rawNew);
          if (newPrice !== null) {
            const colName =
              parsed.headers[cols.primaryPriceIndex]!.trim() || "Price";
            checkPriceJump(
              issues,
              row.rowNumber,
              colName,
              skuLabel,
              baseEntry.primaryPrice,
              newPrice
            );
          }
        }

        if (
          cols.salePriceIndex !== -1 &&
          cols.salePriceIndex !== cols.primaryPriceIndex &&
          baseEntry.salePrice !== null
        ) {
          const rawSale = row.cells[cols.salePriceIndex] ?? "";
          const newSale = parseStandardPrice(rawSale);
          if (newSale !== null) {
            const colName =
              parsed.headers[cols.salePriceIndex]!.trim() || "Sale price";
            checkPriceJump(
              issues,
              row.rowNumber,
              colName,
              skuLabel,
              baseEntry.salePrice,
              newSale
            );
          }
        }
      }
    }
  }

  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.filter((i) => i.severity === "warning").length;
  const passed = errors === 0 && (!strict || warnings === 0);

  return {
    file: options.supplierPath ?? "<input>",
    baselineFile: options.baselinePath,
    strict,
    summary: {
      rowsScanned: parsed.rows.length,
      baselineRows: baseline?.rowCount ?? 0,
      errors,
      warnings,
      passed,
    },
    issues,
  };
}
