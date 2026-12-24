import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Locale } from "@/i18n";
import type { Platform } from "./asset-url";

export type LineEnding = "lf" | "crlf";
export type UnsavedChoice = "save" | "discard" | "cancel";

export interface SpikeAssetDemo {
  token: string;
  relativePath: string;
}

export interface DocumentPayload {
  path: string;
  fileName: string;
  content: string;
  mtimeMs: number;
  lineEnding: LineEnding;
  hasBom: boolean;
  assetToken: string;
}

export interface SaveResult {
  path: string;
  fileName: string;
  mtimeMs: number;
  assetToken: string;
}

export interface ConfirmUnsavedOptions {
  title: string;
  message: string;
  saveLabel: string;
  discardLabel: string;
  cancelLabel: string;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function getPlatform(): Promise<Platform> {
  if (!isTauriRuntime()) {
    return "web";
  }
  return invoke<Platform>("get_platform");
}

export async function openNewWindow(path?: string): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return invoke<string>("open_new_window", { path: path ?? null });
}

export async function initSpikeAssetDemo(): Promise<SpikeAssetDemo | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return invoke<SpikeAssetDemo>("init_spike_asset_demo");
}

export async function getPendingOpenFiles(): Promise<string[]> {
  if (!isTauriRuntime()) {
    return [];
  }
  return invoke<string[]>("get_pending_open_files");
}

export async function syncNativeLocale(locale: Locale): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke("set_app_locale", { locale });
}

export async function pickOpenMarkdownDialog(
  title: string,
  filterName: string,
): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return invoke<string | null>("pick_open_markdown_dialog", { title, filterName });
}

export async function pickSaveMarkdownDialog(
  title: string,
  filterName: string,
  defaultName?: string,
): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return invoke<string | null>("pick_save_markdown_dialog", {
    title,
    filterName,
    defaultName: defaultName ?? null,
  });
}

export async function confirmUnsavedChanges(
  options: ConfirmUnsavedOptions,
): Promise<UnsavedChoice> {
  if (!isTauriRuntime()) {
    const discard = window.confirm(options.message);
    return discard ? "discard" : "cancel";
  }
  return invoke<UnsavedChoice>("confirm_unsaved_changes", {
    title: options.title,
    message: options.message,
    saveLabel: options.saveLabel,
    discardLabel: options.discardLabel,
    cancelLabel: options.cancelLabel,
  });
}

export async function readMarkdown(path: string): Promise<DocumentPayload> {
  return invoke<DocumentPayload>("read_markdown", { path });
}

export async function saveMarkdown(
  path: string,
  content: string,
  lineEnding: LineEnding,
  hasBom: boolean,
): Promise<SaveResult> {
  return invoke<SaveResult>("save_markdown", {
    path,
    content,
    lineEnding,
    hasBom,
  });
}

export async function onMenuAction(handler: (actionId: string) => void): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<string>("menu:action", (event) => handler(event.payload));
}

export async function onOpenFileFromOs(handler: (path: string) => void): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<{ path: string }>("app:open-file-from-os", (event) => handler(event.payload.path));
}
