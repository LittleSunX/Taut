import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import type { OutlineHeading } from "@/utils/outline";

const ROW_HEIGHT = 28;
const OVERSCAN_ROWS = 8;

export interface OutlineProps {
  onSelectHeading: (heading: OutlineHeading) => void;
}

export function Outline({ onSelectHeading }: OutlineProps) {
  const headings = useWorkspaceStore((s) => s.headings);
  const activeHeadingIndex = useWorkspaceStore((s) => s.activeHeadingIndex);
  const { t } = useI18n();

  const containerRef = useRef<HTMLElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(500);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    setViewportHeight(el.clientHeight || 500);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setViewportHeight(entry.contentRect.height || 500);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [headings.length]);

  if (headings.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-5 text-center text-xs opacity-60">
        {t("outline.empty")}
      </div>
    );
  }

  let minLevel = 6;
  for (let i = 0; i < headings.length; i++) {
    if (headings[i].level < minLevel) minLevel = headings[i].level;
  }

  const totalHeight = headings.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN_ROWS);
  const endIndex = Math.min(
    headings.length,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN_ROWS,
  );
  const visibleHeadings = headings.slice(startIndex, endIndex);

  return (
    <nav
      ref={containerRef}
      aria-label={t("sidebar.tabOutline")}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      className="min-h-0 flex-1 overflow-y-auto px-1.5 py-2"
    >
      <div className="relative w-full" style={{ height: totalHeight }}>
        {visibleHeadings.map((heading, offset) => {
          const rowIndex = startIndex + offset;
          const isActive = heading.index === activeHeadingIndex;
          const indentPx = Math.max(0, heading.level - minLevel) * 12 + 8;

          return (
            <button
              key={`${heading.index}-${heading.line}`}
              type="button"
              onClick={() => onSelectHeading(heading)}
              style={{
                position: "absolute",
                top: rowIndex * ROW_HEIGHT,
                left: 0,
                right: 0,
                height: ROW_HEIGHT,
                paddingLeft: indentPx,
                color: isActive ? "var(--taut-accent)" : "var(--taut-text)",
              }}
              className={`block w-full truncate rounded px-2 text-left text-xs transition-colors ${
                isActive ? "bg-blue-500/10 font-medium" : "opacity-80 taut-hover hover:opacity-100"
              }`}
              title={heading.text}
            >
              {heading.text}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
