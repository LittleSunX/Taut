import { create } from "zustand";
import {
  clearRecentItems,
  getRecentItems,
  type RecentEntry,
  type RecentStoreData,
} from "@/services/tauri-api";

interface RecentStoreState {
  files: RecentEntry[];
  workspaces: RecentEntry[];
  lastFile: string | null;
  lastWorkspace: string | null;
  loaded: boolean;
  setRecentData: (data: RecentStoreData) => void;
  refreshRecent: () => Promise<RecentStoreData>;
  clearRecent: () => Promise<void>;
}

export const useRecentStore = create<RecentStoreState>((set) => ({
  files: [],
  workspaces: [],
  lastFile: null,
  lastWorkspace: null,
  loaded: false,

  setRecentData: (data) =>
    set({
      files: data.files,
      workspaces: data.workspaces,
      lastFile: data.lastFile,
      lastWorkspace: data.lastWorkspace,
      loaded: true,
    }),

  refreshRecent: async () => {
    try {
      const data = await getRecentItems();
      set({
        files: data.files,
        workspaces: data.workspaces,
        lastFile: data.lastFile,
        lastWorkspace: data.lastWorkspace,
        loaded: true,
      });
      return data;
    } catch {
      const fallback: RecentStoreData = {
        files: [],
        workspaces: [],
        lastFile: null,
        lastWorkspace: null,
      };
      set({ ...fallback, loaded: true });
      return fallback;
    }
  },

  clearRecent: async () => {
    const cleared = await clearRecentItems();
    set({
      files: cleared.files,
      workspaces: cleared.workspaces,
      lastFile: cleared.lastFile,
      lastWorkspace: cleared.lastWorkspace,
      loaded: true,
    });
  },
}));
