import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Locale } from "@/i18n";
import type { Platform } from "./asset-url";

export type LineEnding = "lf" | "crlf";
export type UnsavedChoice = "save" | "discard" | "cancel";
export type ImageSaveStrategy = "assets" | "same-name-assets";
export type PdfPaperSize = "a4" | "letter" | "legal";
export type PdfOrientation = "portrait" | "landscape";
export type PdfMarginPreset = "default" | "compact" | "wide" | "none";

export interface PdfExportPreset {
  paperSize: PdfPaperSize;
  orientation: PdfOrientation;
  marginPreset: PdfMarginPreset;
  printBackground: boolean;
  showHeaderFooter: boolean;
  forceLightPaper: boolean;
}

export interface NativePdfExportRequest {
  outputPath: string;
  paperSize: PdfPaperSize;
  orientation: PdfOrientation;
  marginPreset: PdfMarginPreset;
  printBackground: boolean;
  showHeaderFooter: boolean;
  headerTitle?: string | null;
}

export interface SaveImageResult {
  relativePath: string;
  assetToken: string;
}

export interface UnusedImageEntry {
  path: string;
  relativePath: string;
  fileName: string;
  sizeBytes: number;
}

export interface UnusedImagesReport {
  scopeRoot: string;
  scannedMarkdownFiles: number;
  totalImages: number;
  unused: UnusedImageEntry[];
  totalUnusedBytes: number;
}

export interface TrashImagesResult {
  trashedCount: number;
  freedBytes: number;
}

export interface UserThemeMeta {
  id: string;
  name: string;
  fileName: string;
}

export interface SearchMatch {
  path: string;
  relativePath: string;
  fileName: string;
  line: number;
  column: number;
  matchLen: number;
  lineText: string;
}

export interface SearchWorkspaceResult {
  matches: SearchMatch[];
  truncated: boolean;
  elapsedMs: number;
  scannedFiles: number;
}

export interface PandocInfo {
  available: boolean;
  version: string | null;
  resolvedPath: string;
  error: string | null;
}

export interface ImportPandocResult {
  markdown: string;
  suggestedTitle: string;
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

export interface FileNode {
  path: string;
  name: string;
  isDir: boolean;
  children?: FileNode[];
}

export interface RecentEntry {
  path: string;
  name: string;
  lastOpenedMs: number;
}

export interface RecentStoreData {
  files: RecentEntry[];
  workspaces: RecentEntry[];
  lastFile: string | null;
  lastWorkspace: string | null;
}

export interface TreeChangedPayload {
  root: string;
  paths: string[];
}

export interface ActiveFileModifiedPayload {
  path: string;
  mtimeMs: number;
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

export async function pickOpenWorkspaceDialog(title: string): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return invoke<string | null>("pick_open_workspace_dialog", { title });
}

export async function openWorkspace(path: string): Promise<FileNode> {
  return invoke<FileNode>("open_workspace", { path });
}

export async function refreshWorkspaceTree(root: string): Promise<FileNode> {
  return invoke<FileNode>("refresh_workspace_tree", { root });
}

export interface WatchFileResult {
  path: string;
  mtimeMs: number;
  assetToken: string | null;
  evictedDir: string | null;
  watchedExtraCount: number;
  maxExtraParents: number;
}

export async function watchStandaloneFile(path: string): Promise<WatchFileResult | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return invoke<WatchFileResult>("watch_standalone_file", { path });
}

export async function syncWatchedFiles(paths: string[]): Promise<number> {
  if (!isTauriRuntime()) {
    return 0;
  }
  return invoke<number>("sync_watched_files", { paths });
}

export async function createWorkspaceFile(parent: string, name: string): Promise<FileNode> {
  return invoke<FileNode>("create_file", { parent, name });
}

export async function createWorkspaceDir(parent: string, name: string): Promise<FileNode> {
  return invoke<FileNode>("create_dir", { parent, name });
}

export async function renameWorkspaceEntry(from: string, newName: string): Promise<FileNode> {
  return invoke<FileNode>("rename_entry", { from, newName });
}

export async function moveWorkspaceEntry(from: string, targetDir: string): Promise<FileNode> {
  return invoke<FileNode>("move_entry", { from, targetDir });
}

export async function deleteWorkspaceEntry(path: string): Promise<void> {
  await invoke("delete_entry", { path });
}

export async function revealInExplorer(path: string): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke("reveal_in_explorer", { path });
}

export async function savePastedImage(
  docPath: string,
  data: number[],
  ext: string,
  strategy: ImageSaveStrategy,
): Promise<SaveImageResult> {
  return invoke<SaveImageResult>("save_pasted_image", {
    docPath,
    data,
    ext,
    strategy,
  });
}

export async function scanUnusedImages(scopePath: string): Promise<UnusedImagesReport> {
  return invoke<UnusedImagesReport>("scan_unused_images", { scopePath });
}

export async function trashUnusedImages(
  scopePath: string,
  imagePaths: string[],
): Promise<TrashImagesResult> {
  return invoke<TrashImagesResult>("trash_unused_images", { scopePath, imagePaths });
}

export async function revealLocalImage(assetToken: string, relativePath: string): Promise<void> {
  await invoke("reveal_local_image", { assetToken, relativePath });
}

export async function trashLocalImage(docPath: string, relativePath: string): Promise<void> {
  await invoke("trash_local_image", { docPath, relativePath });
}

export async function listUserThemes(): Promise<UserThemeMeta[]> {
  if (!isTauriRuntime()) {
    return [];
  }
  return invoke<UserThemeMeta[]>("list_user_themes");
}

export async function readThemeCss(fileName: string): Promise<string> {
  return invoke<string>("read_theme_css", { fileName });
}

export async function openThemesDir(): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return invoke<string>("open_themes_dir");
}

export async function searchWorkspace(
  root: string,
  query: string,
  caseSensitive: boolean,
  useRegex: boolean,
): Promise<SearchWorkspaceResult> {
  return invoke<SearchWorkspaceResult>("search_workspace", {
    root,
    query,
    caseSensitive,
    useRegex,
  });
}

export async function pickExportFileDialog(
  title: string,
  filterName: string,
  extensions: string[],
  defaultName: string,
): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return invoke<string | null>("pick_export_file_dialog", {
    title,
    filterName,
    extensions,
    defaultName,
  });
}

export async function exportHtml(options: {
  docPath: string | null;
  htmlBody: string;
  title: string;
  themeCss: string;
  outputPath: string;
  inlineImages: boolean;
}): Promise<void> {
  await invoke("export_html", options);
}

export async function detectPandoc(customPath?: string): Promise<PandocInfo> {
  if (!isTauriRuntime()) {
    return {
      available: false,
      version: null,
      resolvedPath: customPath || "pandoc",
      error: "Pandoc detection requires desktop runtime",
    };
  }
  return invoke<PandocInfo>("detect_pandoc", { customPath: customPath || null });
}

export async function exportWithPandoc(options: {
  input: string;
  output: string;
  format: "docx" | "epub";
  pandocPath?: string;
}): Promise<string> {
  return invoke<string>("export_with_pandoc", {
    input: options.input,
    output: options.output,
    format: options.format,
    pandocPath: options.pandocPath || null,
  });
}

export async function exportNativePdf(options: NativePdfExportRequest): Promise<string> {
  return invoke<string>("export_native_pdf", { options });
}

export async function pickImportFileDialog(
  title: string,
  filterName: string,
): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return invoke<string | null>("pick_import_file_dialog", { title, filterName });
}

export async function importWithPandoc(options: {
  input: string;
  pandocPath?: string;
}): Promise<ImportPandocResult> {
  return invoke<ImportPandocResult>("import_with_pandoc", {
    input: options.input,
    pandocPath: options.pandocPath || null,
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

export async function onTreeChanged(
  handler: (payload: TreeChangedPayload) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<TreeChangedPayload>("fs:tree-changed", (event) => handler(event.payload));
}

export async function onActiveFileModified(
  handler: (payload: ActiveFileModifiedPayload) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<ActiveFileModifiedPayload>("fs:active-file-modified", (event) =>
    handler(event.payload),
  );
}

const EMPTY_RECENT: RecentStoreData = {
  files: [],
  workspaces: [],
  lastFile: null,
  lastWorkspace: null,
};

export async function getRecentItems(): Promise<RecentStoreData> {
  if (!isTauriRuntime()) {
    return { ...EMPTY_RECENT, files: [], workspaces: [] };
  }
  return invoke<RecentStoreData>("get_recent_items");
}

export async function clearRecentItems(): Promise<RecentStoreData> {
  if (!isTauriRuntime()) {
    return { ...EMPTY_RECENT, files: [], workspaces: [] };
  }
  return invoke<RecentStoreData>("clear_recent_items");
}

export async function authorizeRecentFile(path: string): Promise<string> {
  return invoke<string>("authorize_recent_file", { path });
}

export async function authorizeRecentWorkspace(path: string): Promise<string> {
  return invoke<string>("authorize_recent_workspace", { path });
}

export async function onRecentUpdated(
  handler: (payload: RecentStoreData) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<RecentStoreData>("recent:updated", (event) => handler(event.payload));
}
