import { useI18n } from "@/i18n/useI18n";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import type { OutlineHeading } from "@/utils/outline";

export interface OutlineProps {
  onSelectHeading: (heading: OutlineHeading) => void;
}

export function Outline({ onSelectHeading }: OutlineProps) {
  const headings = useWorkspaceStore((s) => s.headings);
  const activeHeadingIndex = useWorkspaceStore((s) => s.activeHeadingIndex);
  const { t } = useI18n();

  if (headings.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-5 text-center text-xs opacity-60">
        {t("outline.empty")}
      </div>
    );
  }

  const minLevel = headings.reduce((min, h) => Math.min(min, h.level), 6);

  return (
    <nav aria-label={t("sidebar.tabOutline")} className="min-h-0 flex-1 overflow-y-auto py-2">
      <ul className="space-y-0.5 px-1.5">
        {headings.map((heading) => {
          const isActive = heading.index === activeHeadingIndex;
          const indentPx = Math.max(0, heading.level - minLevel) * 12 + 8;

          return (
            <li key={`${heading.index}-${heading.line}`}>
              <button
                type="button"
                onClick={() => onSelectHeading(heading)}
                style={{
                  paddingLeft: indentPx,
                  color: isActive ? "var(--taut-accent)" : "var(--taut-text)",
                }}
                className={`block w-full truncate rounded px-2 py-1 text-left text-xs transition-colors ${
                  isActive
                    ? "bg-blue-500/10 font-medium"
                    : "opacity-80 hover:bg-black/5 hover:opacity-100"
                }`}
                title={heading.text}
              >
                {heading.text}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
