export type RuleId =
  | "WOO-STOCK-01"
  | "WOO-DEC-02"
  | "WOO-NONNUM-03"
  | "WOO-SKU-04"
  | "WOO-JUMP-05"
  | "WOO-HDR-06";

export type Severity = "error" | "warning";

export interface LintIssue {
  rule: RuleId;
  severity: Severity;
  row: number;
  column?: string;
  sku?: string;
  value?: string;
  message: string;
}

export interface LintSummary {
  rowsScanned: number;
  baselineRows: number;
  errors: number;
  warnings: number;
  passed: boolean;
}

export interface LintResult {
  file: string;
  baselineFile?: string;
  strict: boolean;
  summary: LintSummary;
  issues: LintIssue[];
}

export interface LintOptions {
  supplierCsv: string;
  supplierPath?: string;
  baselineCsv?: string;
  baselinePath?: string;
  strict?: boolean;
}

export interface ParsedCsvRow {
  rowNumber: number;
  cells: string[];
}

export interface ParsedCsv {
  headers: string[];
  rows: ParsedCsvRow[];
}
