import {
  editorStateTimerCtx,
  inputRulesCtx,
  prosePluginsCtx,
  SchemaReady,
} from "@milkdown/kit/core";
import { createTimer, type MilkdownPlugin } from "@milkdown/kit/ctx";
import { InputRule } from "@milkdown/kit/prose/inputrules";
import { type EditorState, Plugin, PluginKey, type Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

export interface ImeGuardState {
  composing: boolean;
  lastCompositionEndAt: number;
}

type InputRuleHandler = (
  state: EditorState,
  match: RegExpMatchArray,
  start: number,
  end: number,
  text: string,
) => Transaction | null;

export const imeGuardPluginKey = new PluginKey<ImeGuardState>("taut-ime-guard");
export const ImeSafeRulesReady = createTimer("ImeSafeRulesReady");

const COMPOSITION_END_COOLDOWN_MS = 32;

export function isImeComposing(view: EditorView | null | undefined, now = Date.now()): boolean {
  if (!view) {
    return false;
  }
  if (view.composing) {
    return true;
  }
  const pluginState = imeGuardPluginKey.getState(view.state);
  if (!pluginState) {
    return false;
  }
  if (pluginState.composing) {
    return true;
  }
  return now - pluginState.lastCompositionEndAt < COMPOSITION_END_COOLDOWN_MS;
}

/**
 * Wraps a ProseMirror InputRule so it never mutates document structure while
 * an IME composition session is active (e.g. Microsoft Pinyin, Sogou, macOS IME).
 */
export function wrapInputRuleForIme(rule: InputRule, isComposingFn: () => boolean): InputRule {
  const raw = rule as unknown as {
    match: RegExp;
    handler: InputRuleHandler;
    inCode?: boolean;
    inCodeMark?: boolean;
  };

  return new InputRule(
    raw.match,
    (state, match, start, end, text) => {
      if (isComposingFn()) {
        return null;
      }
      return raw.handler(state, match, start, end, text);
    },
    {
      inCode: raw.inCode,
      inCodeMark: raw.inCodeMark,
    },
  );
}

export function createImeGuardProsePlugin(stateRef: ImeGuardState): Plugin<ImeGuardState> {
  return new Plugin<ImeGuardState>({
    key: imeGuardPluginKey,
    state: {
      init: () => stateRef,
      apply: (_tr, value) => value,
    },
    props: {
      handleDOMEvents: {
        compositionstart: () => {
          stateRef.composing = true;
          return false;
        },
        compositionend: () => {
          stateRef.composing = false;
          stateRef.lastCompositionEndAt = Date.now();
          return false;
        },
      },
    },
  });
}

export const imeSafePlugin: MilkdownPlugin = (ctx) => {
  const guardState: ImeGuardState = {
    composing: false,
    lastCompositionEndAt: 0,
  };

  const isComposingNow = () =>
    guardState.composing ||
    Date.now() - guardState.lastCompositionEndAt < COMPOSITION_END_COOLDOWN_MS;

  ctx.record(ImeSafeRulesReady);
  ctx.update(editorStateTimerCtx, (prev) => [...prev, ImeSafeRulesReady]);

  return async () => {
    await ctx.wait(SchemaReady);
    // Allow preset $inputRule plugins waiting on SchemaReady to register first.
    await Promise.resolve();

    ctx.update(prosePluginsCtx, (prev) => [createImeGuardProsePlugin(guardState), ...prev]);
    ctx.update(inputRulesCtx, (rules) =>
      rules.map((rule) => wrapInputRuleForIme(rule, isComposingNow)),
    );

    ctx.done(ImeSafeRulesReady);
  };
};
