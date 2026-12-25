import { nodeViewCtx, SchemaReady } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import type { Node as ProseMirrorNode } from "@milkdown/kit/prose/model";
import type { EditorView, NodeView, NodeViewConstructor } from "@milkdown/kit/prose/view";
import {
  CODE_BLOCK_LANGUAGES,
  createEmbeddedCodeMirror,
  normalizeLanguageAlias,
} from "./cmCodeBlockLoader";
import { renderMermaidSvg } from "./mermaidLoader";

/**
 * Registers an enhanced ProseMirror NodeView for fenced `code_block` nodes:
 * - Lazy-loaded CodeMirror 6 embedded editor with on-demand language syntax highlighting
 * - Language dropdown selector & one-click copy button
 * - Live Mermaid.js diagram rendering (`securityLevel: "strict"`) with click-to-edit toggle
 * - CSS `content-visibility: auto` for smooth scrolling in long technical docs
 */
export const codeBlockViewPlugin: MilkdownPlugin = (ctx) => async () => {
  await ctx.wait(SchemaReady);

  const viewConstructor: NodeViewConstructor = (
    initialNode: ProseMirrorNode,
    view: EditorView,
    getPos: () => number | undefined,
  ): NodeView => {
    let currentNode = initialNode;
    let currentLang = normalizeLanguageAlias(String(initialNode.attrs.language ?? ""));
    let mermaidEditing = initialNode.textContent.trim().length === 0;
    let destroyed = false;
    let mermaidRenderToken = 0;

    let cmHandle: Awaited<ReturnType<typeof createEmbeddedCodeMirror>> | null = null;
    let cmMounting = false;

    const wrapper = document.createElement("div");
    wrapper.className = "taut-code-block";
    wrapper.dataset.language = currentLang;
    wrapper.contentEditable = "false";

    // Subtle header toolbar (language selector + Mermaid edit toggle + copy button)
    const header = document.createElement("div");
    header.className = "taut-code-block-header";

    const langSelect = document.createElement("select");
    langSelect.className = "taut-code-block-lang";
    langSelect.setAttribute("aria-label", "Code block language");

    const knownValues = new Set(CODE_BLOCK_LANGUAGES.map((l) => l.value));
    for (const option of CODE_BLOCK_LANGUAGES) {
      const el = document.createElement("option");
      el.value = option.value;
      el.textContent = option.label;
      langSelect.appendChild(el);
    }
    if (currentLang && !knownValues.has(currentLang)) {
      const customOpt = document.createElement("option");
      customOpt.value = currentLang;
      customOpt.textContent = currentLang;
      langSelect.appendChild(customOpt);
    }
    langSelect.value = currentLang;

    const actions = document.createElement("div");
    actions.className = "taut-code-block-actions";

    const toggleMermaidBtn = document.createElement("button");
    toggleMermaidBtn.type = "button";
    toggleMermaidBtn.className = "taut-code-block-btn";
    toggleMermaidBtn.textContent = "Edit";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "taut-code-block-btn";
    copyBtn.textContent = "Copy";

    actions.appendChild(toggleMermaidBtn);
    actions.appendChild(copyBtn);
    header.appendChild(langSelect);
    header.appendChild(actions);

    // Embedded CodeMirror host + fallback pre while lazy CM6 loads
    const editorHost = document.createElement("div");
    editorHost.className = "taut-code-block-editor";

    const fallbackPre = document.createElement("pre");
    fallbackPre.className = "taut-code-block-fallback";
    fallbackPre.textContent = initialNode.textContent;
    editorHost.appendChild(fallbackPre);

    // Mermaid live diagram surface
    const mermaidPreview = document.createElement("div");
    mermaidPreview.className = "taut-mermaid-preview";

    wrapper.appendChild(header);
    wrapper.appendChild(editorHost);
    wrapper.appendChild(mermaidPreview);

    const commitCodeToDoc = (nextCode: string) => {
      const pos = getPos();
      if (typeof pos !== "number") return;
      if (nextCode === currentNode.textContent) return;

      const from = pos + 1;
      const to = pos + currentNode.nodeSize - 1;
      const tr = view.state.tr;
      if (nextCode.length > 0) {
        tr.replaceWith(from, to, view.state.schema.text(nextCode));
      } else {
        tr.delete(from, to);
      }
      view.dispatch(tr);
    };

    const ensureCodeMirrorMounted = () => {
      if (cmHandle || cmMounting || destroyed) return;
      cmMounting = true;

      void createEmbeddedCodeMirror({
        parent: editorHost,
        initialCode: currentNode.textContent,
        language: currentLang,
        onChange: (nextCode) => {
          commitCodeToDoc(nextCode);
          if (currentLang === "mermaid") {
            renderMermaid(nextCode);
          }
        },
      })
        .then((handle) => {
          cmMounting = false;
          if (destroyed) {
            handle.destroy();
            return;
          }
          fallbackPre.remove();
          cmHandle = handle;
        })
        .catch(() => {
          cmMounting = false;
        });
    };

    const renderMermaid = (source: string) => {
      const myToken = ++mermaidRenderToken;
      if (!source.trim()) {
        mermaidPreview.textContent = "Mermaid diagram (click to edit)";
        return;
      }
      void renderMermaidSvg(source)
        .then((svg) => {
          if (destroyed || myToken !== mermaidRenderToken) return;
          mermaidPreview.innerHTML = svg;
          mermaidPreview.classList.remove("taut-mermaid-error");
        })
        .catch((err) => {
          if (destroyed || myToken !== mermaidRenderToken) return;
          mermaidPreview.textContent =
            err instanceof Error ? `Mermaid syntax error: ${err.message}` : "Mermaid render error";
          mermaidPreview.classList.add("taut-mermaid-error");
        });
    };

    const syncModeUi = () => {
      const isMermaid = currentLang === "mermaid";
      wrapper.dataset.language = currentLang;
      toggleMermaidBtn.style.display = isMermaid ? "inline-flex" : "none";
      toggleMermaidBtn.textContent = mermaidEditing ? "Preview" : "Edit";
      mermaidPreview.style.display = isMermaid ? "flex" : "none";
      editorHost.style.display = !isMermaid || mermaidEditing ? "block" : "none";

      if (!isMermaid || mermaidEditing) {
        ensureCodeMirrorMounted();
      }
      if (isMermaid) {
        renderMermaid(currentNode.textContent);
      }
    };

    langSelect.addEventListener("change", () => {
      const nextLang = langSelect.value;
      const pos = getPos();
      currentLang = normalizeLanguageAlias(nextLang);
      if (typeof pos === "number") {
        view.dispatch(
          view.state.tr.setNodeMarkup(pos, undefined, {
            ...currentNode.attrs,
            language: nextLang,
          }),
        );
      }
      void cmHandle?.setLanguage(currentLang);
      syncModeUi();
    });

    toggleMermaidBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      mermaidEditing = !mermaidEditing;
      syncModeUi();
    });

    mermaidPreview.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!mermaidEditing) {
        mermaidEditing = true;
        syncModeUi();
      }
    });

    copyBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void navigator.clipboard?.writeText(currentNode.textContent).then(() => {
        copyBtn.textContent = "Copied";
        window.setTimeout(() => {
          if (!destroyed) {
            copyBtn.textContent = "Copy";
          }
        }, 1400);
      });
    });

    const handleThemeChange = () => {
      if (!destroyed && currentLang === "mermaid") {
        renderMermaid(currentNode.textContent);
      }
    };
    window.addEventListener("taut:theme-changed", handleThemeChange);

    syncModeUi();

    return {
      dom: wrapper,
      update(updatedNode) {
        if (updatedNode.type.name !== "code_block") {
          return false;
        }
        currentNode = updatedNode;
        const nextLang = normalizeLanguageAlias(String(updatedNode.attrs.language ?? ""));
        if (nextLang !== currentLang) {
          currentLang = nextLang;
          langSelect.value = nextLang;
          void cmHandle?.setLanguage(nextLang);
          syncModeUi();
        }
        if (cmHandle) {
          cmHandle.setCode(updatedNode.textContent);
        } else {
          fallbackPre.textContent = updatedNode.textContent;
        }
        if (currentLang === "mermaid") {
          renderMermaid(updatedNode.textContent);
        }
        return true;
      },
      destroy() {
        destroyed = true;
        window.removeEventListener("taut:theme-changed", handleThemeChange);
        cmHandle?.destroy();
        cmHandle = null;
      },
      stopEvent: () => true,
      ignoreMutation: () => true,
    };
  };

  const entry: [string, NodeViewConstructor] = ["code_block", viewConstructor];
  ctx.update(nodeViewCtx, (prev) => [...prev.filter(([id]) => id !== "code_block"), entry]);
};
