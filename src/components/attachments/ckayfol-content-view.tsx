"use client";

import { JSONContent, EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { CkayfolAttachment } from "@/components/attachments/tiptap-attachment-extension";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import TextAlign from "@tiptap/extension-text-align";
import Highlight from "@tiptap/extension-highlight";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";

type CkayfolContentViewProps = {
  value?: string;
};

const emptyDoc: JSONContent = {
  type: "doc",
  content: [],
};

function isEmptyTextNode(node: JSONContent): boolean {
  return node.type === "text" && !String(node.text || "").trim();
}

function isEmptyBlockNode(node: JSONContent): boolean {
  if (!node.content || node.content.length === 0) return true;

  return node.content.every((child) => isEmptyTextNode(child as JSONContent));
}

function trimTrailingEmptyBlocks(content: JSONContent[]): JSONContent[] {
  const nextContent = [...content];

  while (nextContent.length > 0) {
    const lastNode = nextContent[nextContent.length - 1];

    if (
      lastNode &&
      (lastNode.type === "paragraph" || lastNode.type === "blockquote") &&
      isEmptyBlockNode(lastNode)
    ) {
      nextContent.pop();
      continue;
    }

    break;
  }

  return nextContent;
}

function parseEditorContent(value?: string): JSONContent {
  if (!value) return emptyDoc;

  try {
    const parsed = JSON.parse(value) as JSONContent;

    if (parsed && parsed.type === "doc") {
      return {
        ...parsed,
        content: trimTrailingEmptyBlocks(parsed.content || []),
      };
    }

    return emptyDoc;
  } catch {
    return {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: value,
            },
          ],
        },
      ],
    };
  }
}

export function CkayfolContentView({ value }: CkayfolContentViewProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3],
        },
        link: false,
        underline: false,
      }),
      Underline,
      Link.configure({
        openOnClick: true,
        autolink: true,
        linkOnPaste: true,
        HTMLAttributes: {
          rel: "noopener noreferrer",
          target: "_blank",
        },
      }),
      TextAlign.configure({
        types: ["heading", "paragraph"],
      }),
      Highlight,
      TaskList,
      TaskItem.configure({
        nested: true,
      }),
      CkayfolAttachment,
    ],
    content: parseEditorContent(value),
    editable: false,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "ckayfol-content-view-prosemirror text-sm leading-6",
      },
    },
  });

  return (
    <div className="ckayfol-content-view">
      <EditorContent editor={editor} />
    </div>
  );
}