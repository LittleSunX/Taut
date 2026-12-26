import { create } from "zustand";
import pkg from "../../package.json";

export type UpdateStatus =
  "idle" | "checking" | "available" | "up-to-date" | "downloading" | "installing" | "error";

export function computeDownloadPercent(
  downloadedBytes: number,
  totalBytes: number | null,
): number | null {
  if (totalBytes === null || !Number.isFinite(totalBytes) || totalBytes <= 0) {
    return null;
  }
  const safeDownloaded = Math.max(0, downloadedBytes);
  return Math.min(100, Math.round((safeDownloaded / totalBytes) * 100));
}

export function formatBytes(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
}

interface UpdaterStoreState {
  currentVersion: string;
  modalOpen: boolean;
  status: UpdateStatus;
  availableVersion: string | null;
  releaseNotes: string | null;
  releaseDate: string | null;
  downloadedBytes: number;
  totalBytes: number | null;
  downloadedReady: boolean;
  errorMessage: string | null;
  dismissedVersion: string | null;
  lastCheckedAt: number | null;

  openModal: () => void;
  closeModal: () => void;
  setCurrentVersion: (version: string) => void;
  setChecking: () => void;
  setAvailable: (info: {
    version: string;
    notes: string | null;
    date: string | null;
    clearDismissed?: boolean;
  }) => void;
  setUpToDate: () => void;
  setDownloading: (downloadedBytes: number, totalBytes: number | null) => void;
  setDownloadedReady: () => void;
  setInstalling: () => void;
  setError: (message: string) => void;
  setIdle: () => void;
  dismissVersion: (version: string) => void;
  reset: () => void;
}

const INITIAL_STATE = {
  currentVersion: pkg.version,
  modalOpen: false,
  status: "idle" as UpdateStatus,
  availableVersion: null as string | null,
  releaseNotes: null as string | null,
  releaseDate: null as string | null,
  downloadedBytes: 0,
  totalBytes: null as number | null,
  downloadedReady: false,
  errorMessage: null as string | null,
  dismissedVersion: null as string | null,
  lastCheckedAt: null as number | null,
};

export const useUpdaterStore = create<UpdaterStoreState>((set) => ({
  ...INITIAL_STATE,

  openModal: () => set({ modalOpen: true }),
  closeModal: () => set({ modalOpen: false }),

  setCurrentVersion: (currentVersion) => set({ currentVersion }),

  setChecking: () =>
    set({
      status: "checking",
      errorMessage: null,
    }),

  setAvailable: ({ version, notes, date, clearDismissed }) =>
    set((state) => ({
      status: "available",
      availableVersion: version,
      releaseNotes: notes,
      releaseDate: date,
      downloadedBytes: state.availableVersion === version ? state.downloadedBytes : 0,
      totalBytes: state.availableVersion === version ? state.totalBytes : null,
      downloadedReady: state.availableVersion === version ? state.downloadedReady : false,
      errorMessage: null,
      dismissedVersion: clearDismissed ? null : state.dismissedVersion,
      lastCheckedAt: Date.now(),
    })),

  setUpToDate: () =>
    set({
      status: "up-to-date",
      availableVersion: null,
      releaseNotes: null,
      releaseDate: null,
      downloadedBytes: 0,
      totalBytes: null,
      downloadedReady: false,
      errorMessage: null,
      lastCheckedAt: Date.now(),
    }),

  setDownloading: (downloadedBytes, totalBytes) =>
    set({
      status: "downloading",
      downloadedBytes: Math.max(0, downloadedBytes),
      totalBytes,
      errorMessage: null,
    }),

  setDownloadedReady: () =>
    set((state) => ({
      status: "available",
      downloadedReady: true,
      downloadedBytes: state.totalBytes ?? state.downloadedBytes,
    })),

  setInstalling: () =>
    set({
      status: "installing",
      errorMessage: null,
    }),

  setError: (errorMessage) =>
    set({
      status: "error",
      downloadedReady: false,
      errorMessage,
    }),

  setIdle: () =>
    set({
      status: "idle",
      errorMessage: null,
    }),

  dismissVersion: (version) => set({ dismissedVersion: version }),

  reset: () => set({ ...INITIAL_STATE }),
}));
