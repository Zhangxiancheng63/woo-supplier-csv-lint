import type { LintResult } from "./types.js";

export function formatHuman(result: LintResult): string {
  const lines: string[] = [];
  lines.push(`woo-supplier-csv-lint: ${result.file}`);
  if (result.baselineFile) {
    lines.push(
      `Baseline: ${result.baselineFile} (${result.summary.baselineRows} products indexed)`
    );
  }
  lines.push("");

  if (result.issues.length === 0) {
    lines.push(
      `PASS: 0 issues found across ${result.summary.rowsScanned} rows.`
    );
    return lines.join("\n");
  }

  for (const issue of result.issues) {
    const tag = issue.severity === "error" ? "ERR " : "WARN";
    const locParts = [`row ${issue.row}`];
    if (issue.column) locParts.push(`col "${issue.column}"`);
    if (issue.sku) locParts.push(`sku ${issue.sku}`);
    lines.push(
      `[${tag}] ${issue.rule} (${locParts.join(", ")}): ${issue.message}`
    );
  }

  lines.push("");
  const status = result.summary.passed ? "PASS" : "FAIL";
  const strictNote = result.strict ? " [strict]" : "";
  lines.push(
    `${status}${strictNote}: ${result.summary.errors} error(s), ${result.summary.warnings} warning(s) across ${result.summary.rowsScanned} rows.`
  );

  return lines.join("\n");
}

export function formatJson(result: LintResult): string {
  return JSON.stringify(result, null, 2);
}
