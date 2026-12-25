import { beforeEach, describe, expect, it } from "vitest";
import { countWords, getWelcomeMarkdown, useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";

describe("editorStore dirty tracking & document lifecycle", () => {
  beforeEach(() => {
    useEditorStore.getState().newDocument();
  });

  it("loads a document cleanly without marking dirty and preserves encoding metadata", () => {
    useEditorStore.getState().loadDocument({
      path: "D:/notes/demo.md",
      fileName: "demo.md",
      content: "---\ntitle: Demo\n---\n\n# 标题\n\nHello 世界\n",
      mtimeMs: 1700000000000,
      lineEnding: "crlf",
      hasBom: true,
      assetToken: "tok-7",
    });

    const s = useEditorStore.getState();
    expect(s.isDirty).toBe(false);
    expect(s.filePath).toBe("D:/notes/demo.md");
    expect(s.lineEnding).toBe("crlf");
    expect(s.hasBom).toBe(true);
    expect(s.assetToken).toBe("tok-7");
    // Word count excludes YAML Frontmatter: 标 题 (2) + Hello (1) + 世 界 (2) = 5
    expect(s.wordCount).toBe(5);
  });

  it("marks dirty only when content or line ending differs from baseline", () => {
    useEditorStore.getState().loadDocument({
      path: "D:/notes/a.md",
      fileName: "a.md",
      content: "# Hello\n",
      mtimeMs: 1,
      lineEnding: "lf",
      hasBom: false,
      assetToken: "tok-1",
    });

    // Identical content update keeps clean
    useEditorStore.getState().updateContent("# Hello\n");
    expect(useEditorStore.getState().isDirty).toBe(false);

    // Real edit marks dirty
    useEditorStore.getState().updateContent("# Hello World\n");
    expect(useEditorStore.getState().isDirty).toBe(true);

    // Reverting to baseline clears dirty flag
    useEditorStore.getState().updateContent("# Hello\n");
    expect(useEditorStore.getState().isDirty).toBe(false);

    // Changing line ending marks dirty
    useEditorStore.getState().setLineEnding("crlf");
    expect(useEditorStore.getState().isDirty).toBe(true);
  });

  it("keeps dirty true if newer edits arrive while an async save is in flight", () => {
    useEditorStore.getState().loadDocument({
      path: "D:/notes/b.md",
      fileName: "b.md",
      content: "v1",
      mtimeMs: 1,
      lineEnding: "lf",
      hasBom: false,
      assetToken: "tok-1",
    });

    useEditorStore.getState().updateContent("v2");
    // User continues typing v3 before v2 save response returns
    useEditorStore.getState().updateContent("v3");
    useEditorStore
      .getState()
      .markSaved(
        { path: "D:/notes/b.md", fileName: "b.md", mtimeMs: 2, assetToken: "tok-1" },
        "v2",
        "lf",
      );

    expect(useEditorStore.getState().isDirty).toBe(true);
    expect(useEditorStore.getState().baselineContent).toBe("v2");
  });

  it("counts mixed CJK and Latin words while ignoring YAML Frontmatter", () => {
    const md = "---\ntitle: Ignored Header\n---\n\nRust 与 Tauri 2.0 极速启动";
    // Rust(1) + 与(1) + Tauri(1) + 2(1) + 0(1) + 极速启动(4) = 9
    expect(countWords(md)).toBe(9);
  });

  it("updates and retains auto-save preferences in settingsStore", async () => {
    await useSettingsStore.getState().setAutoSaveEnabled(true);
    await useSettingsStore.getState().setAutoSaveDelayMs(3000);
    expect(useSettingsStore.getState().autoSaveEnabled).toBe(true);
    expect(useSettingsStore.getState().autoSaveDelayMs).toBe(3000);

    await useSettingsStore.getState().setAutoSaveEnabled(false);
    expect(useSettingsStore.getState().autoSaveEnabled).toBe(false);
  });

  it("switches untouched welcome document with locale without marking dirty, and ignores once edited", () => {
    const enWelcome = getWelcomeMarkdown("en");
    const zhWelcome = getWelcomeMarkdown("zh-CN");

    useEditorStore.setState({
      filePath: null,
      title: null,
      baselineContent: enWelcome,
      content: enWelcome,
      isDirty: false,
      isInitialWelcome: true,
    });

    const versionBefore = useEditorStore.getState().documentVersion;
    useEditorStore.getState().syncWelcomeLocale("zh-CN");

    const afterZh = useEditorStore.getState();
    expect(afterZh.content).toBe(zhWelcome);
    expect(afterZh.baselineContent).toBe(zhWelcome);
    expect(afterZh.isDirty).toBe(false);
    expect(afterZh.isInitialWelcome).toBe(true);
    expect(afterZh.documentVersion).toBe(versionBefore + 1);

    // Once user edits even slightly, locale switching must never overwrite their text
    useEditorStore.getState().updateContent(`${zhWelcome}\n自定义内容`);
    expect(useEditorStore.getState().isDirty).toBe(true);
    expect(useEditorStore.getState().isInitialWelcome).toBe(false);

    useEditorStore.getState().syncWelcomeLocale("en");
    expect(useEditorStore.getState().content).toContain("自定义内容");
  });
});
