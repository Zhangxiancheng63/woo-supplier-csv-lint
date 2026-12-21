import type { ParsedCsv, ParsedCsvRow } from "./types.js";

/**
 * Parses an RFC 4180 CSV string while preserving raw header whitespace
 * and 1-based physical line numbers for accurate diagnostics.
 */
export function parseCsv(input: string): ParsedCsv {
  const text = input.startsWith("\uFEFF") ? input.slice(1) : input;
  if (text.length === 0) {
    return { headers: [], rows: [] };
  }

  const rawRows: Array<{ lineNumber: number; cells: string[] }> = [];
  let currentCells: string[] = [];
  let currentField = "";
  let inQuotes = false;
  let lineNumber = 1;
  let rowStartLine = 1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === "\r" && next === "\n") {
          currentField += "\n";
          i++;
          lineNumber++;
        } else if (ch === "\n" || ch === "\r") {
          currentField += "\n";
          lineNumber++;
        } else {
          currentField += ch;
        }
      }
      continue;
    }

    if (ch === '"' && currentField.length === 0) {
      inQuotes = true;
    } else if (ch === ",") {
      currentCells.push(currentField);
      currentField = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && next === "\n") {
        i++;
      }
      currentCells.push(currentField);
      const isTrailingEmptyLine =
        currentCells.length === 1 && currentCells[0] === "";
      if (!isTrailingEmptyLine) {
        rawRows.push({ lineNumber: rowStartLine, cells: currentCells });
      }
      currentCells = [];
      currentField = "";
      lineNumber++;
      rowStartLine = lineNumber;
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentCells.length > 0) {
    currentCells.push(currentField);
    const isTrailingEmptyLine =
      currentCells.length === 1 && currentCells[0] === "";
    if (!isTrailingEmptyLine) {
      rawRows.push({ lineNumber: rowStartLine, cells: currentCells });
    }
  }

  if (rawRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = rawRows[0]!.cells;
  const rows: ParsedCsvRow[] = rawRows.slice(1).map((r) => ({
    rowNumber: r.lineNumber,
    cells: r.cells,
  }));

  return { headers, rows };
}
