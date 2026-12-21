# woo-supplier-csv-lint

[![npm version](https://img.shields.io/npm/v/woo-supplier-csv-lint.svg)](https://www.npmjs.com/package/woo-supplier-csv-lint)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

Catch silent WooCommerce supplier CSV bugs locally in your terminal before running a store import.

Zero runtime dependencies. Works directly via `npx` from npm with no setup.

## Why?

WooCommerce's built-in CSV importer silently turns subtle spreadsheet quirks into live catalog incidents:

- Blank `Stock` cells on update CSVs can overwrite live inventory to `0`
- European comma decimals (`18,50`, `1.299,00`) import as `0.00` or abort
- Placeholder strings (`TBD`, `Call for price`, `Consultar`, `-`) break price parsing
- Excel strips leading zeros from numeric SKUs (`00412` -> `412`) or turns long barcodes into `1.23E+11`
- Supplier pack-size changes (each vs. case of 12) cause silent `10x` price jumps
- Trailing spaces in CSV headers (`"Regular price "`) break WooCommerce auto-mapping

## Quick Start

Run directly with `npx` (requires Node.js 18+):

```bash
npx -y woo-supplier-csv-lint supplier.csv
```

Compare against your current WooCommerce product export to catch pack-size price jumps and Excel-stripped leading zeros:

```bash
npx -y woo-supplier-csv-lint supplier.csv --baseline woo-export.csv
```

Try it on the bundled example files:

```bash
npx -y woo-supplier-csv-lint examples/messy-supplier.csv --baseline examples/woo-baseline.csv
```

## CLI Usage

```text
woo-supplier-csv-lint <supplier.csv> [options]
woo-supplier-csv-lint --supplier <supplier.csv> [--baseline <woo-export.csv>] [options]
```

### Options

| Flag | Description |
| --- | --- |
| `--supplier <file>` | Supplier CSV file path (optional when passed positionally) |
| `--baseline <file>` | Existing WooCommerce CSV export for price-jump & leading-zero checks |
| `--json` | Emit machine-readable JSON diagnostics |
| `--strict` | Treat warnings as errors (exit code `1`) |
| `-h`, `--help` | Show CLI help |
| `-v`, `--version` | Show version |

### Exit Codes

- `0`: Clean (or warnings only when `--strict` is not set)
- `1`: One or more errors found (or warnings found with `--strict`)
- `2`: Invalid CLI arguments or unreadable CSV file

## Lint Rules

| Rule ID | Severity | What It Catches |
| --- | --- | --- |
| `WOO-STOCK-01` | `error` | Blank or whitespace-only `Stock` cells on update CSVs that can wipe live inventory to `0`. |
| `WOO-DEC-02` | `error` | European comma decimals (`18,50`, `1.299,00`, `1 450,25`) in price columns. |
| `WOO-NONNUM-03` | `error` | Non-numeric placeholder strings (`TBD`, `Call for price`, `N/A`, `Consultar`, `-`) in price columns. |
| `WOO-SKU-04` | `error` / `warning` | Missing or duplicate SKUs (`error`); trailing/leading SKU whitespace, Excel scientific notation, or likely Excel-stripped leading zeros (`warning`). |
| `WOO-JUMP-05` | `error` / `warning` | Extreme price jump/drop vs `--baseline`: `>= 3x` / `<= 1/3x` pack-size traps (`error`) or `>= 50%` swings (`warning`). |
| `WOO-HDR-06` | `error` | Leading/trailing whitespace in CSV headers or missing required `SKU` / `ID` identifier column. |

## Programmatic Usage

```ts
import { lintCsv } from "woo-supplier-csv-lint";

const result = lintCsv({
  supplierCsv,
  baselineCsv,
  strict: false,
});

console.log(result.summary, result.issues);
```

## Need Visual Multi-Sheet XLSX Margin Audits & Client Approval Reports?

If you handle multi-tab `.xlsx` supplier catalogs, need interactive side-by-side margin/diff review, or want exportable client sign-off reports without uploading sensitive supplier sheets to a server:

- **Zero-upload browser app (PriceGuard):** https://lightkittools.site/priceguard/
- **WooCommerce CSV Troubleshooting Guides:** https://lightkittools.site/priceguard/guides/

## License

MIT © LightKit Tools
