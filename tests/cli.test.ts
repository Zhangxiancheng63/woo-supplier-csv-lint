import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { parseCliArgs, runCli } from "../src/cli.js";
import { lintCsv } from "../src/linter.js";

describe("CLI integration", () => {
  it("parses positional and flag arguments cleanly", () => {
    expect(
      parseCliArgs([
        "supplier.csv",
        "--baseline",
        "base.csv",
        "--json",
        "--strict",
      ])
    ).toEqual({
      supplierPath: "supplier.csv",
      baselinePath: "base.csv",
      json: true,
      strict: true,
      help: false,
      version: false,
    });

    expect(
      parseCliArgs(["--supplier", "supplier.csv", "--baseline", "base.csv"])
    ).toEqual({
      supplierPath: "supplier.csv",
      baselinePath: "base.csv",
      json: false,
      strict: false,
      help: false,
      version: false,
    });
  });

  it("catches all 6 rules on examples/messy-supplier.csv vs examples/woo-baseline.csv", () => {
    const supplierCsv = readFileSync(
      resolve("examples/messy-supplier.csv"),
      "utf8"
    );
    const baselineCsv = readFileSync(
      resolve("examples/woo-baseline.csv"),
      "utf8"
    );

    const result = lintCsv({
      supplierCsv,
      supplierPath: "examples/messy-supplier.csv",
      baselineCsv,
      baselinePath: "examples/woo-baseline.csv",
    });

    const rulesFound = new Set(result.issues.map((i) => i.rule));
    expect(rulesFound).toEqual(
      new Set([
        "WOO-STOCK-01",
        "WOO-DEC-02",
        "WOO-NONNUM-03",
        "WOO-SKU-04",
        "WOO-JUMP-05",
        "WOO-HDR-06",
      ])
    );
    expect(result.summary.passed).toBe(false);
  });

  it("returns exit code 0 on --help and 1 on messy example with --json", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect(runCli(["--help"])).toBe(0);
      expect(
        runCli([
          "examples/messy-supplier.csv",
          "--baseline",
          "examples/woo-baseline.csv",
          "--json",
        ])
      ).toBe(1);

      const jsonOut = logSpy.mock.calls.at(-1)?.[0];
      expect(typeof jsonOut).toBe("string");
      const parsed = JSON.parse(jsonOut as string);
      expect(parsed.summary.errors).toBeGreaterThan(0);
      expect(parsed.summary.warnings).toBeGreaterThan(0);
    } finally {
      logSpy.mockRestore();
    }
  });

  it("returns exit code 0 on clean baseline file and 2 on missing file", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(runCli(["examples/woo-baseline.csv"])).toBe(0);
      expect(runCli(["does-not-exist.csv"])).toBe(2);
    } finally {
      logSpy.mockRestore();
      errSpy.mockRestore();
    }
  });
});
