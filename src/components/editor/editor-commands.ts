export type EditorCommandId =
  | "edit.undo"
  | "edit.redo"
  | "edit.cut"
  | "edit.copy"
  | "edit.copyAsMarkdown"
  | "edit.copyAsRichText"
  | "edit.paste"
  | "edit.selectAll"
  | "edit.moveBlockUp"
  | "edit.moveBlockDown"
  | "paragraph.heading1"
  | "paragraph.heading2"
  | "paragraph.heading3"
  | "paragraph.heading4"
  | "paragraph.heading5"
  | "paragraph.heading6"
  | "paragraph.paragraph"
  | "paragraph.upgradeHeading"
  | "paragraph.downgradeHeading"
  | "paragraph.table"
  | "paragraph.codeBlock"
  | "paragraph.mathBlock"
  | "paragraph.mermaid"
  | "paragraph.blockquote"
  | "paragraph.callout"
  | "paragraph.toc"
  | "paragraph.orderedList"
  | "paragraph.bulletList"
  | "paragraph.taskList"
  | "paragraph.hr"
  | "format.bold"
  | "format.italic"
  | "format.strikethrough"
  | "format.highlight"
  | "format.inlineCode"
  | "format.inlineMath"
  | "format.link"
  | "format.image"
  | "format.clearFormat"
  | "table.addRowBefore"
  | "table.addRowAfter"
  | "table.deleteRow"
  | "table.addColBefore"
  | "table.addColAfter"
  | "table.deleteCol"
  | "table.alignLeft"
  | "table.alignCenter"
  | "table.alignRight"
  | "table.deleteTable";

export interface EditorCommandPayload {
  rows?: number;
  cols?: number;
  href?: string;
  text?: string;
  src?: string;
  alt?: string;
  language?: string;
  calloutKind?: "note" | "tip" | "important" | "warning" | "caution";
}

export interface EditorCommandResult {
  handled: boolean;
  copiedMarkdown?: boolean;
}

export function isEditorCommandId(id: string): id is EditorCommandId {
  return (
    id.startsWith("edit.") ||
    id.startsWith("paragraph.") ||
    id.startsWith("format.") ||
    id.startsWith("table.")
  );
}
