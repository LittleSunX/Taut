import { formatShortcut, SHORTCUT_GROUPS } from "@/constants/shortcuts";
import { useI18n } from "@/i18n/useI18n";
import { useEditorStore } from "@/stores/editorStore";

export function ShortcutsTab() {
  const platform = useEditorStore((s) => s.platform);
  const { t } = useI18n();
  const isMac = platform === "macos";

  return (
    <div className="space-y-4">
      {SHORTCUT_GROUPS.map((group) => (
        <div key={group.titleKey} className="space-y-1.5">
          <div className="text-xs font-semibold" style={{ color: "var(--taut-text-muted)" }}>
            {t(group.titleKey)}
          </div>
          <div className="divide-y rounded-md border" style={{ borderColor: "var(--taut-border)" }}>
            {group.items.map((item) => (
              <div
                key={item.labelKey}
                className="flex items-center justify-between px-3 py-1.5 text-xs"
              >
                <span>{t(item.labelKey)}</span>
                <kbd
                  className="rounded border px-1.5 py-0.5 font-mono text-[11px]"
                  style={{
                    backgroundColor: "var(--taut-bg-subtle)",
                    borderColor: "var(--taut-border)",
                    color: "var(--taut-text-muted)",
                  }}
                >
                  {formatShortcut(item.shortcutId, isMac)}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
