import { mergeAttributes, Node } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { CkayfolAttachmentNodeView } from "@/components/attachments/ckayfol-attachment-node-view";

export type CkayfolAttachmentAttrs = {
  id: number;
  fileName: string;
  mimeType: string;
  width?: number | null;
  uploadStatus?: "uploading" | "error" | null;
  uploadProgress?: number | null;
  uploadError?: string | null;
};

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    ckayfolAttachment: {
      insertCkayfolAttachment: (attrs: CkayfolAttachmentAttrs) => ReturnType;
    };
  }
}

export const CkayfolAttachment = Node.create({
  name: "ckayfolAttachment",

  group: "block",

  atom: true,

  draggable: true,

  selectable: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => Number(element.getAttribute("data-attachment-id")),
        renderHTML: (attributes) => ({
          "data-attachment-id": attributes.id,
        }),
      },
      fileName: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-file-name") || "",
        renderHTML: (attributes) => ({
          "data-file-name": attributes.fileName,
        }),
      },
      mimeType: {
        default: "application/octet-stream",
        parseHTML: (element) =>
          element.getAttribute("data-mime-type") || "application/octet-stream",
        renderHTML: (attributes) => ({
          "data-mime-type": attributes.mimeType,
        }),
      },
      width: {
        default: null,
        parseHTML: (element) => {
          const raw = element.getAttribute("data-width");
          return raw ? Number(raw) : null;
        },
        renderHTML: (attributes) => ({
          "data-width": attributes.width || null,
        }),
      },
      uploadStatus: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-upload-status") || null,
        renderHTML: (attributes) => ({
          "data-upload-status": attributes.uploadStatus || null,
        }),
      },
      uploadProgress: {
        default: null,
        parseHTML: (element) => {
          const raw = element.getAttribute("data-upload-progress");
          return raw ? Number(raw) : null;
        },
        renderHTML: (attributes) => ({
          "data-upload-progress": attributes.uploadProgress ?? null,
        }),
      },
      uploadError: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-upload-error") || null,
        renderHTML: (attributes) => ({
          "data-upload-error": attributes.uploadError || null,
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-type="ckayfol-attachment"]',
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-type": "ckayfol-attachment",
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CkayfolAttachmentNodeView);
  },

  addCommands() {
    return {
      insertCkayfolAttachment:
        (attrs) =>
          ({ commands }) => {
            return commands.insertContent({
              type: this.name,
              attrs,
            });
          },
    };
  },
});