import { create } from "zustand";
import type { FileNode } from "@/services/tauri-api";
import { collectAncestorFolderPaths } from "@/utils/file-tree";
import type { OutlineHeading } from "@/utils/outline";

export type SidebarTab = "files" | "outline" | "search";

export interface ExternalConflict {
  path: string;
  mtimeMs: number;
}

interface WorkspaceStoreState {
  rootPath: string | null;
  tree: FileNode | null;
  expandedPaths: Set<string>;
  activeTab: SidebarTab;
  headings: OutlineHeading[];
  activeHeadingIndex: number;
  externalConflict: ExternalConflict | null;
  setWorkspace: (tree: FileNode) => void;
  updateTree: (tree: FileNode) => void;
  toggleExpand: (path: string) => void;
  expandPath: (path: string) => void;
  expandAncestorsForFile: (filePath: string) => void;
  setActiveTab: (tab: SidebarTab) => void;
  setHeadings: (headings: OutlineHeading[]) => void;
  setActiveHeadingIndex: (index: number) => void;
  setExternalConflict: (conflict: ExternalConflict | null) => void;
  clearWorkspace: () => void;
}

export const useWorkspaceStore = create<WorkspaceStoreState>((set) => ({
  rootPath: null,
  tree: null,
  expandedPaths: new Set<string>(),
  activeTab: "files",
  headings: [],
  activeHeadingIndex: 0,
  externalConflict: null,

  setWorkspace: (tree) =>
    set({
      rootPath: tree.path,
      tree,
      expandedPaths: new Set<string>([tree.path]),
    }),

  updateTree: (tree) =>
    set({
      rootPath: tree.path,
      tree,
    }),

  toggleExpand: (path) =>
    set((state) => {
      const next = new Set(state.expandedPaths);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return { expandedPaths: next };
    }),

  expandPath: (path) =>
    set((state) => {
      if (state.expandedPaths.has(path)) {
        return state;
      }
      const next = new Set(state.expandedPaths);
      next.add(path);
      return { expandedPaths: next };
    }),

  expandAncestorsForFile: (filePath) =>
    set((state) => {
      const ancestors = collectAncestorFolderPaths(state.tree, filePath);
      if (ancestors.length === 0) {
        return state;
      }
      const next = new Set(state.expandedPaths);
      ancestors.forEach((p) => next.add(p));
      return { expandedPaths: next };
    }),

  setActiveTab: (activeTab) => set({ activeTab }),
  setHeadings: (headings) => set({ headings }),
  setActiveHeadingIndex: (activeHeadingIndex) => set({ activeHeadingIndex }),
  setExternalConflict: (externalConflict) => set({ externalConflict }),

  clearWorkspace: () =>
    set({
      rootPath: null,
      tree: null,
      expandedPaths: new Set<string>(),
    }),
}));
