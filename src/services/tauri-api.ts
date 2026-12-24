import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Locale } from "@/i18n";
import type { Platform } from "./asset-url";

export interface SpikeAssetDemo {
  token: string;
  relativePath: string;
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
