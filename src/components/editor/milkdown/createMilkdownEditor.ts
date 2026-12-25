import {
  defaultValueCtx,
  Editor,
  preserveSourceCtx,
  remarkStringifyOptionsCtx,
  rootCtx,
} from "@milkdown/kit/core";
import { history } from "@milkdown/kit/plugin/history";
import { listener, listenerCtx } from "@milkdown/kit/plugin/listener";
import { commonmark } from "@milkdown/kit/preset/commonmark";
import { gfm, taskCheckboxPlugin } from "@milkdown/kit/preset/gfm";
import { getMarkdown } from "@milkdown/kit/utils";
import type { Platform } from "@/services/asset-url";
import { codeBlockViewPlugin } from "./codeBlockView";
import { focusBlockPlugin } from "./focusBlockPlugin";
import { frontmatterPlugins } from "./frontmatter";
import { createImageProxyPlugin } from "./imageNodeView";
import { createImagePastePlugin } from "./imagePastePlugin";
import { imeSafePlugin } from "./imeSafeRules";
import { mathPlugins } from "./mathPlugin";
import { rawHtmlViewPlugin } from "./rawHtmlView";

export interface CreateMilkdownEditorOptions {
  root: HTMLElement;
  defaultValue: string;
  getAssetToken: () => string | null;
  getPlatform: () => Platform;
  onSaveImage?: (bytes: number[], ext: string, alt: string) => Promise<string | null>;
  onChange?: (markdown: string) => void;
}

export async function createMilkdownEditor(options: CreateMilkdownEditorOptions): Promise<Editor> {
  const editor = Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, options.root);
      ctx.set(defaultValueCtx, options.defaultValue);
      ctx.set(preserveSourceCtx, true);
      ctx.set(remarkStringifyOptionsCtx, {
        bullet: "-",
        emphasis: "*",
        strong: "*",
        fence: "`",
        fences: true,
        rule: "-",
      });

      if (options.onChange) {
        const handleChange = options.onChange;
        ctx.get(listenerCtx).markdownUpdated((_ctx, markdown, prevMarkdown) => {
          if (markdown !== prevMarkdown) {
            handleChange(markdown);
          }
        });
      }
    })
    .use(commonmark)
    .use(gfm)
    .use(taskCheckboxPlugin)
    .use(history)
    .use(listener)
    .use(frontmatterPlugins)
    .use(mathPlugins)
    .use(focusBlockPlugin)
    .use(imeSafePlugin)
    .use(rawHtmlViewPlugin)
    .use(codeBlockViewPlugin)
    .use(
      createImageProxyPlugin({
        getAssetToken: options.getAssetToken,
        getPlatform: options.getPlatform,
      }),
    );

  if (options.onSaveImage) {
    editor.use(createImagePastePlugin({ onSaveImage: options.onSaveImage }));
  }

  return editor.create();
}

export async function roundtripMarkdown(
  markdown: string,
  options?: { assetToken?: string | null; platform?: Platform },
): Promise<{ markdown: string; root: HTMLDivElement }> {
  const root = document.createElement("div");
  document.body.appendChild(root);

  const editor = await createMilkdownEditor({
    root,
    defaultValue: markdown,
    getAssetToken: () => options?.assetToken ?? null,
    getPlatform: () => options?.platform ?? "web",
  });

  try {
    const serialized = editor.action(getMarkdown());
    return { markdown: serialized, root };
  } finally {
    await editor.destroy();
    root.remove();
  }
}
