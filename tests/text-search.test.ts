import { describe, expect, it } from "vitest";
import { findTextMatches, replaceAllMatches, replaceMatchAt } from "@/utils/text-search";

describe("in-file text search & replace engine", () => {
  const sample = "# Taut Editor\nTaut is taut.\nVersion 2026.\n";

  it("finds literal matches with case-insensitive and case-sensitive modes", () => {
    const ins = findTextMatches(sample, "taut", { caseSensitive: false, useRegex: false });
    expect(ins.error).toBeNull();
    expect(ins.matches.length).toBe(3);
    expect(ins.matches[0]).toMatchObject({ line: 1, column: 2, text: "Taut" });
    expect(ins.matches[2]).toMatchObject({ line: 2, column: 8, text: "taut" });

    const sens = findTextMatches(sample, "Taut", { caseSensitive: true, useRegex: false });
    expect(sens.matches.length).toBe(2);
  });

  it("supports regex search, zero-length guards, and clean error reporting", () => {
    const rx = findTextMatches(sample, "Version\\s+(\\d+)", {
      caseSensitive: false,
      useRegex: true,
    });
    expect(rx.error).toBeNull();
    expect(rx.matches.length).toBe(1);
    expect(rx.matches[0].line).toBe(3);

    const zeroLen = findTextMatches("abc\ndef", "^", { caseSensitive: false, useRegex: true });
    expect(zeroLen.error).toBeNull();
    expect(zeroLen.matches.length).toBeGreaterThan(0);

    const bad = findTextMatches(sample, "[unclosed", { caseSensitive: false, useRegex: true });
    expect(bad.error).not.toBeNull();
    expect(bad.matches).toEqual([]);
  });

  it("replaces single match and all matches accurately", () => {
    const { matches } = findTextMatches(sample, "taut", { caseSensitive: false, useRegex: false });
    const single = replaceMatchAt(sample, matches[1], "Rust", "taut", {
      caseSensitive: false,
      useRegex: false,
    });
    expect(single).toBe("# Taut Editor\nRust is taut.\nVersion 2026.\n");

    const all = replaceAllMatches(sample, "taut", "Taut2", {
      caseSensitive: false,
      useRegex: false,
    });
    expect(all.count).toBe(3);
    expect(all.nextContent).toBe("# Taut2 Editor\nTaut2 is Taut2.\nVersion 2026.\n");
  });
});
