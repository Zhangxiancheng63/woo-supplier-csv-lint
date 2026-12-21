import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/csv.js";

describe("parseCsv", () => {
  it("strips UTF-8 BOM and preserves raw header whitespace", () => {
    const csv = "\uFEFFSKU ,Regular price ,Stock\r\nABC-1,19.99,10\r\n";
    const parsed = parseCsv(csv);

    expect(parsed.headers).toEqual(["SKU ", "Regular price ", "Stock"]);
    expect(parsed.rows).toEqual([
      { rowNumber: 2, cells: ["ABC-1", "19.99", "10"] },
    ]);
  });

  it("handles quoted commas, escaped quotes, and embedded newlines", () => {
    const csv = [
      'SKU,Name,"Regular price",Stock',
      'SKU-1,"Bracket, ""Heavy""",12.50,5',
      'SKU-2,"Line 1',
      'Line 2",20.00,8',
    ].join("\n");

    const parsed = parseCsv(csv);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toEqual({
      rowNumber: 2,
      cells: ["SKU-1", 'Bracket, "Heavy"', "12.50", "5"],
    });
    expect(parsed.rows[1]).toEqual({
      rowNumber: 3,
      cells: ["SKU-2", "Line 1\nLine 2", "20.00", "8"],
    });
  });

  it("returns empty headers and rows for empty input", () => {
    expect(parseCsv("")).toEqual({ headers: [], rows: [] });
  });
});
