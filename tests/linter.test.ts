import { describe, expect, it } from "vitest";
import { lintCsv } from "../src/linter.js";

describe("lintCsv rules", () => {
  it("passes cleanly on valid WooCommerce CSV", () => {
    const csv = [
      "SKU,Regular price,Sale price,Stock",
      "SKU-001,29.99,,15",
      "SKU-002,$1,299.00,1099.00,4",
    ].join("\n");
    // Quote the US thousands price properly
    const validCsv = [
      "SKU,Regular price,Sale price,Stock",
      "SKU-001,29.99,,15",
      'SKU-002,"$1,299.00",1099.00,4',
    ].join("\n");

    const res = lintCsv({ supplierCsv: validCsv });
    expect(res.summary.passed).toBe(true);
    expect(res.summary.errors).toBe(0);
    expect(res.summary.warnings).toBe(0);
    expect(res.issues).toEqual([]);
    expect(csv.length).toBeGreaterThan(0);
  });

  it("WOO-STOCK-01: catches blank Stock cells", () => {
    const csv = [
      "SKU,Regular price,Stock",
      "SKU-100,19.99,",
      "SKU-101,24.00,   ",
    ].join("\n");

    const res = lintCsv({ supplierCsv: csv });
    const stockIssues = res.issues.filter((i) => i.rule === "WOO-STOCK-01");
    expect(stockIssues).toHaveLength(2);
    expect(stockIssues.every((i) => i.severity === "error")).toBe(true);
    expect(res.summary.passed).toBe(false);
  });

  it("WOO-DEC-02: catches European comma decimals in price columns", () => {
    const csv = [
      "SKU,Regular price,Sale price,Stock",
      'SKU-1,"18,50",,10',
      'SKU-2,"1.299,00","€9,95",5',
      'SKU-3,"1 450,25",,2',
    ].join("\n");

    const res = lintCsv({ supplierCsv: csv });
    const decIssues = res.issues.filter((i) => i.rule === "WOO-DEC-02");
    expect(decIssues).toHaveLength(4);
    expect(decIssues[0]?.message).toContain("18.50");
    expect(decIssues[1]?.message).toContain("1299.00");
    expect(decIssues[2]?.message).toContain("9.95");
    expect(decIssues[3]?.message).toContain("1450.25");
  });

  it("WOO-NONNUM-03: catches TBD, Call for price, N/A, Consultar, and dash placeholders", () => {
    const csv = [
      "SKU,Regular price,Stock",
      "SKU-1,TBD,10",
      "SKU-2,Call for price,10",
      "SKU-3,N/A,10",
      "SKU-4,Consultar,10",
      "SKU-5,-,10",
    ].join("\n");

    const res = lintCsv({ supplierCsv: csv });
    const nonNumIssues = res.issues.filter((i) => i.rule === "WOO-NONNUM-03");
    expect(nonNumIssues).toHaveLength(5);
    expect(nonNumIssues.map((i) => i.value)).toEqual([
      "TBD",
      "Call for price",
      "N/A",
      "Consultar",
      "-",
    ]);
  });

  it("WOO-SKU-04: catches missing SKUs, duplicates, whitespace, scientific notation, and stripped leading zeros", () => {
    const baseline = [
      "SKU,Regular price,Stock",
      "00412,14.50,10",
      "SKU-A,20.00,10",
    ].join("\n");

    const supplier = [
      "SKU,Regular price,Stock",
      ",10.00,5",
      "412,14.50,10",
      "SKU-A ,20.00,10",
      "sku-a,20.00,10",
      "1.23E+11,25.00,8",
    ].join("\n");

    const res = lintCsv({ supplierCsv: supplier, baselineCsv: baseline });
    const skuIssues = res.issues.filter((i) => i.rule === "WOO-SKU-04");

    expect(skuIssues.some((i) => i.severity === "error" && i.row === 2)).toBe(true);
    expect(skuIssues.some((i) => i.severity === "warning" && i.row === 3 && i.message.includes("00412"))).toBe(true);
    expect(skuIssues.some((i) => i.severity === "warning" && i.row === 4 && i.message.includes("whitespace"))).toBe(true);
    expect(skuIssues.some((i) => i.severity === "error" && i.row === 5 && i.message.includes("Duplicate"))).toBe(true);
    expect(skuIssues.some((i) => i.severity === "warning" && i.row === 6 && i.message.includes("scientific"))).toBe(true);
  });

  it("WOO-SKU-04: flags intra-file stripped leading zeros without baseline", () => {
    const supplier = [
      "SKU,Regular price,Stock",
      "00101,10.00,5",
      "00102,12.00,5",
      "103,14.00,5",
    ].join("\n");

    const res = lintCsv({ supplierCsv: supplier });
    const skuIssues = res.issues.filter((i) => i.rule === "WOO-SKU-04");
    expect(skuIssues).toHaveLength(1);
    expect(skuIssues[0]?.severity).toBe("warning");
    expect(skuIssues[0]?.row).toBe(4);
  });

  it("WOO-JUMP-05: catches >= 3x pack-size jumps (error) and >= 50% swings (warning) vs baseline", () => {
    const baseline = [
      "SKU,Regular price,Stock",
      "PACK-TRAP,12.00,100",
      "DROP-TRAP,90.00,50",
      "SWING-UP,20.00,40",
      "SWING-DOWN,40.00,40",
      "NORMAL,10.00,40",
    ].join("\n");

    const supplier = [
      "SKU,Price,Stock",
      "PACK-TRAP,144.00,100",
      "DROP-TRAP,15.00,50",
      "SWING-UP,32.00,40",
      "SWING-DOWN,18.00,40",
      "NORMAL,11.50,40",
    ].join("\n");

    const res = lintCsv({ supplierCsv: supplier, baselineCsv: baseline });
    const jumpIssues = res.issues.filter((i) => i.rule === "WOO-JUMP-05");
    expect(jumpIssues).toHaveLength(4);
    expect(jumpIssues[0]?.severity).toBe("error");
    expect(jumpIssues[0]?.message).toContain("12.0x");
    expect(jumpIssues[1]?.severity).toBe("error");
    expect(jumpIssues[1]?.message).toContain("6.0x price drop");
    expect(jumpIssues[2]?.severity).toBe("warning");
    expect(jumpIssues[3]?.severity).toBe("warning");
  });

  it("WOO-HDR-06: catches trailing whitespace in headers and missing SKU/ID identifier", () => {
    const csvTrailing = [
      "SKU ,Regular price ,Stock",
      "SKU-1,10.00,5",
    ].join("\n");
    const res1 = lintCsv({ supplierCsv: csvTrailing });
    const hdr1 = res1.issues.filter((i) => i.rule === "WOO-HDR-06");
    expect(hdr1).toHaveLength(2);

    const csvNoId = [
      "Name,Regular price,Stock",
      "Widget,10.00,5",
    ].join("\n");
    const res2 = lintCsv({ supplierCsv: csvNoId });
    const hdr2 = res2.issues.filter((i) => i.rule === "WOO-HDR-06");
    expect(hdr2).toHaveLength(1);
    expect(hdr2[0]?.message).toContain("Missing required identifier");
  });

  it("supports strict mode turning warnings into failures", () => {
    const warningOnlyCsv = [
      "SKU,Regular price,Stock",
      "SKU-1 ,10.00,5",
    ].join("\n");

    const nonStrict = lintCsv({ supplierCsv: warningOnlyCsv, strict: false });
    expect(nonStrict.summary.errors).toBe(0);
    expect(nonStrict.summary.warnings).toBe(1);
    expect(nonStrict.summary.passed).toBe(true);

    const strict = lintCsv({ supplierCsv: warningOnlyCsv, strict: true });
    expect(strict.summary.errors).toBe(0);
    expect(strict.summary.warnings).toBe(1);
    expect(strict.summary.passed).toBe(false);
  });
});
