import { describe, expect, it } from "vitest";
import { buildCsv, csvCell } from "./csv";

describe("csv helpers", () => {
  it("quotes commas, double quotes, and newlines", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a, b")).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("handles null and undefined as empty strings", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(0)).toBe("0");
  });

  it("neutralizes spreadsheet formula prefixes", () => {
    expect(csvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(csvCell("+123")).toBe("'+123");
    expect(csvCell("-42")).toBe("'-42");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("\tfoo")).toBe("'\tfoo");
    expect(csvCell("\rbar")).toBe('"\'\rbar"');
  });

  it("builds a BOM-prefixed CRLF CSV document", () => {
    const out = buildCsv(
      ["Name", "Amount"],
      [
        ["Alpha, LLP", 100],
        ["=1+1", null],
      ],
    );
    expect(out).toBe('\uFEFFName,Amount\r\n"Alpha, LLP",100\r\n\'=1+1,\r\n');
  });
});
