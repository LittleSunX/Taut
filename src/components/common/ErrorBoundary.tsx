import { AlertTriangle, Check, Code2, Copy, RefreshCw } from "lucide-react";
import { Component, Fragment, type ErrorInfo, type ReactNode } from "react";
import { translate, type TranslationKey } from "@/i18n";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";

interface BaseBoundaryProps {
  children: ReactNode;
}

interface BaseBoundaryState {
  error: Error | null;
  copied: boolean;
  resetCount: number;
}

function tr(key: TranslationKey): string {
  const locale = useSettingsStore.getState().locale;
  return translate(locale, key);
}

async function copyCurrentMarkdownSafe(): Promise<boolean> {
  const markdown = useEditorStore.getState().content;
  if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
    return false;
  }
  try {
    await navigator.clipboard.writeText(markdown);
    return true;
  } catch {
    return false;
  }
}

/**
 * Protects the main editor pane so unexpected Milkdown/ProseMirror/render errors
 * degrade gracefully without losing in-memory document text or crashing the shell.
 */
export class EditorErrorBoundary extends Component<BaseBoundaryProps, BaseBoundaryState> {
  state: BaseBoundaryState = {
    error: null,
    copied: false,
    resetCount: 0,
  };

  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  static getDerivedStateFromError(error: Error): Partial<BaseBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[Taut] Editor rendering error:", error, info.componentStack);
  }

  componentWillUnmount(): void {
    if (this.copyTimer !== null) {
      clearTimeout(this.copyTimer);
      this.copyTimer = null;
    }
  }

  private handleSwitchToSource = (): void => {
    useEditorStore.getState().setMode("source");
    this.setState((prev) => ({
      error: null,
      copied: false,
      resetCount: prev.resetCount + 1,
    }));
  };

  private handleReloadEditor = (): void => {
    this.setState((prev) => ({
      error: null,
      copied: false,
      resetCount: prev.resetCount + 1,
    }));
  };

  private handleCopyMarkdown = (): void => {
    void copyCurrentMarkdownSafe().then((ok) => {
      if (!ok) return;
      this.setState({ copied: true });
      if (this.copyTimer !== null) {
        clearTimeout(this.copyTimer);
      }
      this.copyTimer = setTimeout(() => {
        this.copyTimer = null;
        this.setState({ copied: false });
      }, 2000);
    });
  };

  render(): ReactNode {
    if (!this.state.error) {
      return <Fragment key={this.state.resetCount}>{this.props.children}</Fragment>;
    }

    const mode = useEditorStore.getState().mode;
    const message = this.state.error.message || String(this.state.error);

    return (
      <div
        role="alert"
        className="flex min-h-0 flex-1 items-center justify-center p-8"
        style={{ backgroundColor: "var(--taut-bg)", color: "var(--taut-text)" }}
      >
        <div
          className="w-full max-w-lg rounded-xl border p-6 shadow-sm"
          style={{
            backgroundColor: "var(--taut-bg-subtle)",
            borderColor: "var(--taut-border)",
          }}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold">{tr("errorBoundary.editorTitle")}</h2>
              <p
                className="mt-1.5 text-xs leading-relaxed"
                style={{ color: "var(--taut-text-muted)" }}
              >
                {tr("errorBoundary.editorHint")}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {mode !== "source" && (
              <button
                type="button"
                onClick={this.handleSwitchToSource}
                className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700"
              >
                <Code2 className="h-3.5 w-3.5" />
                <span>{tr("errorBoundary.switchToSource")}</span>
              </button>
            )}
            <button
              type="button"
              onClick={this.handleCopyMarkdown}
              style={{ borderColor: "var(--taut-border)" }}
              className="taut-hover flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium"
            >
              {this.state.copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>
                {this.state.copied ? tr("errorBoundary.copied") : tr("errorBoundary.copyMarkdown")}
              </span>
            </button>
            <button
              type="button"
              onClick={this.handleReloadEditor}
              style={{ borderColor: "var(--taut-border)" }}
              className="taut-hover flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{tr("errorBoundary.reloadEditor")}</span>
            </button>
          </div>

          <details
            className="mt-4 rounded-md border px-3 py-2 text-[11px]"
            style={{
              backgroundColor: "var(--taut-bg)",
              borderColor: "var(--taut-border)",
              color: "var(--taut-text-muted)",
            }}
          >
            <summary className="cursor-pointer select-none font-medium">
              {tr("errorBoundary.details")}
            </summary>
            <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-all font-mono">
              {message}
            </pre>
          </details>
        </div>
      </div>
    );
  }
}

/**
 * Top-level fallback boundary so even an unrecoverable shell error offers
 * copy-to-clipboard protection and one-click window reload instead of a blank screen.
 */
export class AppErrorBoundary extends Component<BaseBoundaryProps, BaseBoundaryState> {
  state: BaseBoundaryState = {
    error: null,
    copied: false,
    resetCount: 0,
  };

  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  static getDerivedStateFromError(error: Error): Partial<BaseBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[Taut] Uncaught application error:", error, info.componentStack);
  }

  componentWillUnmount(): void {
    if (this.copyTimer !== null) {
      clearTimeout(this.copyTimer);
      this.copyTimer = null;
    }
  }

  private handleCopyMarkdown = (): void => {
    void copyCurrentMarkdownSafe().then((ok) => {
      if (!ok) return;
      this.setState({ copied: true });
      if (this.copyTimer !== null) {
        clearTimeout(this.copyTimer);
      }
      this.copyTimer = setTimeout(() => {
        this.copyTimer = null;
        this.setState({ copied: false });
      }, 2000);
    });
  };

  render(): ReactNode {
    if (!this.state.error) {
      return this.props.children;
    }

    const message = this.state.error.message || String(this.state.error);
    const hasContent = useEditorStore.getState().content.trim().length > 0;

    return (
      <div
        role="alert"
        className="flex h-screen w-screen items-center justify-center p-8"
        style={{ backgroundColor: "var(--taut-bg)", color: "var(--taut-text)" }}
      >
        <div
          className="w-full max-w-lg rounded-xl border p-6 shadow-md"
          style={{
            backgroundColor: "var(--taut-bg-subtle)",
            borderColor: "var(--taut-border)",
          }}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
            <div className="min-w-0 flex-1">
              <h1 className="text-sm font-semibold">{tr("errorBoundary.appTitle")}</h1>
              <p
                className="mt-1.5 text-xs leading-relaxed"
                style={{ color: "var(--taut-text-muted)" }}
              >
                {tr("errorBoundary.appHint")}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {hasContent && (
              <button
                type="button"
                onClick={this.handleCopyMarkdown}
                style={{ borderColor: "var(--taut-border)" }}
                className="taut-hover flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium"
              >
                {this.state.copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {this.state.copied
                    ? tr("errorBoundary.copied")
                    : tr("errorBoundary.copyMarkdown")}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{tr("errorBoundary.reloadApp")}</span>
            </button>
          </div>

          <details
            className="mt-4 rounded-md border px-3 py-2 text-[11px]"
            style={{
              backgroundColor: "var(--taut-bg)",
              borderColor: "var(--taut-border)",
              color: "var(--taut-text-muted)",
            }}
          >
            <summary className="cursor-pointer select-none font-medium">
              {tr("errorBoundary.details")}
            </summary>
            <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-all font-mono">
              {message}
            </pre>
          </details>
        </div>
      </div>
    );
  }
}
