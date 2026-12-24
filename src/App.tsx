import { useEffect } from "react";
import { WysiwygEditor } from "@/components/editor/WysiwygEditor";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { Titlebar } from "@/components/titlebar/Titlebar";
import { useI18n } from "@/i18n/useI18n";
import {
  getPendingOpenFiles,
  getPlatform,
  initSpikeAssetDemo,
  onMenuAction,
  onOpenFileFromOs,
  openNewWindow,
} from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { subscribeLocaleChanges, useSettingsStore } from "@/stores/settingsStore";

export function App() {
  const platform = useEditorStore((s) => s.platform);
  const documentVersion = useEditorStore((s) => s.documentVersion);
  const content = useEditorStore((s) => s.content);
  const assetToken = useEditorStore((s) => s.assetToken);
  const mode = useEditorStore((s) => s.mode);
  const sidebarOpen = useEditorStore((s) => s.sidebarOpen);
  const focusMode = useEditorStore((s) => s.focusMode);
  const wordCount = useEditorStore((s) => s.wordCount);
  const lineCount = useEditorStore((s) => s.lineCount);

  const setPlatform = useEditorStore((s) => s.setPlatform);
  const setAssetToken = useEditorStore((s) => s.setAssetToken);
  const updateContent = useEditorStore((s) => s.updateContent);
  const resetDocument = useEditorStore((s) => s.resetDocument);
  const toggleMode = useEditorStore((s) => s.toggleMode);
  const toggleSidebar = useEditorStore((s) => s.toggleSidebar);
  const toggleFocusMode = useEditorStore((s) => s.toggleFocusMode);

  const initSettings = useSettingsStore((s) => s.initSettings);
  const applyExternalLocaleSetting = useSettingsStore((s) => s.applyExternalLocaleSetting);
  const toggleSettings = useSettingsStore((s) => s.toggleSettings);
  const openSettings = useSettingsStore((s) => s.openSettings);
  const { t } = useI18n();

  useEffect(() => {
    let active = true;

    void (async () => {
      await initSettings();
      const detectedPlatform = await getPlatform();
      if (!active) return;
      setPlatform(detectedPlatform);

      const spikeDemo = await initSpikeAssetDemo().catch(() => null);
      if (active && spikeDemo) {
        setAssetToken(spikeDemo.token);
      }

      // Consume any cold-start OS file-open paths (wired fully to read_markdown in Phase 1).
      await getPendingOpenFiles().catch(() => []);
    })();

    let unlistenMenu: (() => void) | undefined;
    let unlistenOsOpen: (() => void) | undefined;
    let unlistenLocale: (() => void) | undefined;

    void onMenuAction((actionId) => {
      switch (actionId) {
        case "file.new":
          resetDocument(null, "");
          break;
        case "app.preferences":
          openSettings();
          break;
        case "view.toggle_sidebar":
          toggleSidebar();
          break;
        case "view.toggle_source":
          toggleMode();
          break;
        case "view.toggle_focus":
          toggleFocusMode();
          break;
        default:
          break;
      }
    }).then((fn) => {
      unlistenMenu = fn;
    });

    void onOpenFileFromOs((_path) => {
      // Phase 1 will invoke read_markdown here.
    }).then((fn) => {
      unlistenOsOpen = fn;
    });

    void subscribeLocaleChanges((nextSetting) => {
      applyExternalLocaleSetting(nextSetting);
    }).then((fn) => {
      unlistenLocale = fn;
    });

    return () => {
      active = false;
      unlistenMenu?.();
      unlistenOsOpen?.();
      unlistenLocale?.();
    };
  }, [
    applyExternalLocaleSetting,
    initSettings,
    openSettings,
    resetDocument,
    setAssetToken,
    setPlatform,
    toggleFocusMode,
    toggleMode,
    toggleSidebar,
  ]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;

      if (event.key === "/") {
        event.preventDefault();
        toggleMode();
      } else if (event.key === ",") {
        event.preventDefault();
        toggleSettings();
      } else if (event.shiftKey && event.key.toLowerCase() === "l") {
        event.preventDefault();
        toggleSidebar();
      } else if (event.shiftKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        void openNewWindow();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleMode, toggleSettings, toggleSidebar]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden" data-theme="taut-light">
      <Titlebar />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {sidebarOpen && (
          <aside
            className="flex w-60 shrink-0 flex-col border-r p-4 text-xs"
            style={{
              backgroundColor: "var(--taut-bg-subtle)",
              borderColor: "var(--taut-border)",
              color: "var(--taut-text-muted)",
            }}
          >
            <div className="mb-3 font-semibold uppercase tracking-wider opacity-70">
              {t("sidebar.title")}
            </div>
            <p className="leading-relaxed">{t("sidebar.phase0Hint")}</p>
            <div
              className="mt-4 space-y-1.5 border-t pt-3"
              style={{ borderColor: "var(--taut-border)" }}
            >
              <div>{t("sidebar.platform", { value: platform })}</div>
              <div>{t("sidebar.assetToken", { value: assetToken ?? t("sidebar.webPreview") })}</div>
              <div>
                {t("sidebar.mode", {
                  value: mode === "wysiwyg" ? t("status.modeWysiwyg") : t("status.modeSource"),
                })}
              </div>
            </div>
          </aside>
        )}

        <main
          className="min-h-0 flex-1 overflow-y-auto"
          style={{ backgroundColor: "var(--taut-bg)" }}
        >
          {mode === "wysiwyg" ? (
            <WysiwygEditor
              key={documentVersion}
              initialContent={content}
              assetToken={assetToken}
              platform={platform}
              focusMode={focusMode}
              onChange={updateContent}
            />
          ) : (
            <div
              className="mx-auto h-full w-full px-8 py-8"
              style={{ maxWidth: "var(--taut-editor-max-width)" }}
            >
              <textarea
                aria-label={t("editor.sourceAriaLabel")}
                value={content}
                onChange={(e) => updateContent(e.target.value)}
                spellCheck={false}
                className="h-full min-h-[calc(100vh-140px)] w-full resize-none bg-transparent text-sm leading-7 outline-none"
                style={{
                  fontFamily: "var(--taut-font-mono)",
                  color: "var(--taut-text)",
                }}
              />
            </div>
          )}
        </main>
      </div>

      <footer
        className="flex h-6 shrink-0 select-none items-center justify-between border-t px-3 text-[11px]"
        style={{
          backgroundColor: "var(--taut-bg-subtle)",
          borderColor: "var(--taut-border)",
          color: "var(--taut-text-muted)",
        }}
      >
        <div className="flex items-center gap-3">
          <span>{t("status.words", { count: wordCount })}</span>
          <span>{t("status.lines", { count: lineCount })}</span>
        </div>
        <button
          type="button"
          onClick={toggleMode}
          className="rounded px-1.5 py-0.5 transition-colors hover:bg-black/5"
        >
          {mode === "wysiwyg" ? t("status.modeWysiwyg") : t("status.modeSource")}
        </button>
      </footer>

      <SettingsModal />
    </div>
  );
}

export default App;
