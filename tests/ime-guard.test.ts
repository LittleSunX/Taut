import { InputRule } from "@milkdown/kit/prose/inputrules";
import type { EditorState, Transaction } from "@milkdown/kit/prose/state";
import { describe, expect, it, vi } from "vitest";
import { wrapInputRuleForIme } from "@/components/editor/milkdown/imeSafeRules";

describe("IME-safe InputRule wrapper", () => {
  it("blocks rule execution while IME composition is active and resumes afterward", () => {
    let composing = true;
    const mockTr = { id: "tx" } as unknown as Transaction;
    const handler = vi.fn(() => mockTr);
    const baseRule = new InputRule(/^#\s$/, handler);

    const safeRule = wrapInputRuleForIme(baseRule, () => composing) as unknown as {
      handler: (
        state: EditorState,
        match: RegExpMatchArray,
        start: number,
        end: number,
      ) => Transaction | null;
    };

    const dummyState = {} as EditorState;
    const match = "# ".match(/^#\s$/)!;

    // While composing: must return null and never invoke underlying structural transform
    expect(safeRule.handler(dummyState, match, 1, 3)).toBeNull();
    expect(handler).not.toHaveBeenCalled();

    // After composition finishes: underlying InputRule runs normally
    composing = false;
    expect(safeRule.handler(dummyState, match, 1, 3)).toBe(mockTr);
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
