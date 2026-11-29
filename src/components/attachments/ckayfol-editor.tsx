"use client";

import { useRef, useState } from "react";
import { EditorContent, JSONContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import TextAlign from "@tiptap/extension-text-align";
import Highlight from "@tiptap/extension-highlight";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Placeholder from "@tiptap/extension-placeholder";
import { isAltEnterSubmit } from "@/lib/keyboard-submit";
import {
    AlignCenter,
    AlignLeft,
    AlignRight,
    Bold,
    Check,
    Code,
    Eraser,
    Highlighter,
    Italic,
    LinkIcon,
    List,
    ListChecks,
    ListOrdered,
    Minus,
    MoreHorizontal,
    Paperclip,
    Pilcrow,
    Quote,
    Redo2,
    Strikethrough,
    UnderlineIcon,
    Undo2,
    Unlink,
    X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    CkayfolAttachment,
    type CkayfolAttachmentAttrs,
} from "@/components/attachments/tiptap-attachment-extension";

type UploadedAttachment = {
    id: number;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    type: string;
};

type UploadResult = {
    attachment: UploadedAttachment;
};

type CkayfolEditorProps = {
    taskId: number;
    name: string;
    defaultValue?: string;
    placeholder?: string;
    embedded?: boolean;
    toolbarActions?: React.ReactNode;
    onAltEnterSubmit?: () => void;
    onTemporaryAttachmentUploaded?: (attachmentId: number) => void;
    onEditorAttachmentIdsChanged?: (attachmentIds: number[]) => void;
};

type LinkEditRange = {
    from: number;
    to: number;
};

type ToolbarMenuName = "block" | "align" | "more" | null;

const emptyDoc: JSONContent = {
    type: "doc",
    content: [
        {
            type: "paragraph",
        },
    ],
};

function parseEditorContent(value?: string): JSONContent {
    if (!value) return emptyDoc;

    try {
        const parsed = JSON.parse(value) as JSONContent;

        if (parsed && parsed.type === "doc") {
            if (!parsed.content || parsed.content.length === 0) {
                return emptyDoc;
            }

            return parsed;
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

function getDefaultAttachmentWidth(mimeType: string): number | null {
    if (mimeType.startsWith("image/")) return 320;
    if (mimeType.startsWith("video/")) return 420;
    return null;
}

function getBlockFormatLabel(editor: Editor): string {
    if (editor.isActive("heading", { level: 1 })) return "H1";
    if (editor.isActive("heading", { level: 2 })) return "H2";
    if (editor.isActive("heading", { level: 3 })) return "H3";
    if (editor.isActive("blockquote")) return "Quote";
    if (editor.isActive("codeBlock")) return "Code";
    return "Text";
}

function ToolbarButton({
    title,
    active,
    disabled,
    children,
    onClick,
}: {
    title: string;
    active?: boolean;
    disabled?: boolean;
    children: React.ReactNode;
    onClick: () => void;
}) {
    return (
        <Button
            type="button"
            variant={active ? "secondary" : "ghost"}
            size="icon"
            title={title}
            aria-label={title}
            disabled={disabled}
            className={[
                "h-8 w-8 rounded-md",
                active ? "bg-muted text-foreground" : "text-muted-foreground",
            ].join(" ")}
            onMouseDown={(event) => {
                event.preventDefault();
            }}
            onClick={onClick}
        >
            {children}
        </Button>
    );
}

function ToolbarGroup({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex items-center gap-0.5 rounded-md border bg-background p-1">
            {children}
        </div>
    );
}

function ToolbarPopover({
    open,
    align = "left",
    children,
}: {
    open: boolean;
    align?: "left" | "right";
    children: React.ReactNode;
}) {
    if (!open) return null;

    return (
        <div
            className={[
                "absolute top-full z-50 mt-1 min-w-44 rounded-md border bg-popover p-1 text-sm shadow-lg",
                align === "right" ? "right-0" : "left-0",
            ].join(" ")}
        >
            {children}
        </div>
    );
}

function ToolbarMenuItem({
    active,
    children,
    onClick,
}: {
    active?: boolean;
    children: React.ReactNode;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            className={[
                "flex w-full items-center justify-between gap-3 rounded-sm px-2 py-1.5 text-left hover:bg-muted",
                active ? "bg-muted text-foreground" : "text-muted-foreground",
            ].join(" ")}
            onMouseDown={(event) => {
                event.preventDefault();
            }}
            onClick={onClick}
        >
            <span>{children}</span>
            {active ? <Check className="h-4 w-4" /> : null}
        </button>
    );
}

export function CkayfolEditor({
    taskId,
    name,
    embedded = false,
    defaultValue = "",
    placeholder = "Write here...",
    toolbarActions,
    onAltEnterSubmit,
    onTemporaryAttachmentUploaded,
    onEditorAttachmentIdsChanged,
}: CkayfolEditorProps) {
    const initialContent = parseEditorContent(defaultValue);

    const [jsonValue, setJsonValue] = useState(() =>
        JSON.stringify(initialContent)
    );
    const [uploading, setUploading] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);

    const [openToolbarMenu, setOpenToolbarMenu] =
        useState<ToolbarMenuName>(null);

    const [isLinkPanelOpen, setIsLinkPanelOpen] = useState(false);
    const [linkUrl, setLinkUrl] = useState("");
    const [linkLabel, setLinkLabel] = useState("");
    const [linkRange, setLinkRange] = useState<LinkEditRange | null>(null);

    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const manualInsertPositionRef = useRef<number | null>(null);

    function getAttachmentIdsFromEditor(editorInstance: Editor): number[] {
        const ids = new Set<number>();

        editorInstance.state.doc.descendants((node) => {
            if (node.type.name !== "ckayfolAttachment") return true;

            const attachmentId = Number(node.attrs.id);

            if (Number.isInteger(attachmentId) && attachmentId > 0) {
                ids.add(attachmentId);
            }

            return true;
        });

        return Array.from(ids);
    }

    function syncEditorState(editorInstance: Editor) {
        setJsonValue(JSON.stringify(editorInstance.getJSON()));
        onEditorAttachmentIdsChanged?.(getAttachmentIdsFromEditor(editorInstance));
    }

    const editor = useEditor({
        extensions: [
            StarterKit.configure({
                heading: {
                    levels: [1, 2, 3],
                },
                link: false,
                underline: false,
            }),
            Placeholder.configure({
                placeholder,
                emptyEditorClass: "ckayfol-editor-empty",
                showOnlyCurrent: false,
            }),
            Underline,
            Link.configure({
                openOnClick: false,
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

        content: initialContent,
        immediatelyRender: false,

        editorProps: {
            attributes: {
                class: [
                    "ckayfol-editor-surface ckayfol-thin-scrollbar max-h-72 overflow-y-auto text-sm outline-none",
                    embedded
                        ? "min-h-20 bg-transparent px-3 py-3"
                        : "min-h-20 rounded-b-md border border-t-0 bg-background px-4 py-3",
                ].join(" "),
            },

            handleKeyDown(_view, event) {
                if (onAltEnterSubmit && isAltEnterSubmit(event)) {
                    event.preventDefault();
                    onAltEnterSubmit();

                    return true;
                }

                return false;
            },

            handlePaste(view, event) {
                const files = event.clipboardData?.files;

                if (files && files.length > 0) {
                    event.preventDefault();

                    const insertAt = view.state.selection.from;
                    void uploadFiles(Array.from(files), insertAt);

                    return true;
                }

                return false;
            },

            handleDrop(view, event) {
                const files = event.dataTransfer?.files;

                if (files && files.length > 0) {
                    event.preventDefault();

                    const coordinates = view.posAtCoords({
                        left: event.clientX,
                        top: event.clientY,
                    });

                    const insertAt = coordinates?.pos ?? view.state.selection.from;
                    void uploadFiles(Array.from(files), insertAt);

                    return true;
                }

                return false;
            },
        },

        onUpdate({ editor }) {
            syncEditorState(editor);
        },
    });

    function uploadOneFile(
        file: File,
        onProgress: (progress: number) => void
    ): Promise<UploadedAttachment> {
        return new Promise((resolve, reject) => {
            const formData = new FormData();
            formData.append("taskId", String(taskId));
            formData.append("file", file);
            formData.append("source", "inline");

            const request = new XMLHttpRequest();

            request.open("POST", "/api/attachments/upload");

            request.upload.onprogress = (event) => {
                if (!event.lengthComputable) return;

                const progress = Math.max(
                    1,
                    Math.min(99, Math.round((event.loaded / event.total) * 100))
                );

                onProgress(progress);
            };

            request.onload = () => {
                let payload: UploadResult | { error?: string };

                try {
                    payload = JSON.parse(request.responseText) as UploadResult | { error?: string };
                } catch {
                    reject(new Error(`Failed to upload ${file.name}`));
                    return;
                }

                if (request.status < 200 || request.status >= 300) {
                    reject(
                        new Error(
                            "error" in payload && payload.error
                                ? payload.error
                                : `Failed to upload ${file.name}`
                        )
                    );
                    return;
                }

                if (!("attachment" in payload) || !payload.attachment?.id) {
                    reject(new Error("Upload response did not include attachment id"));
                    return;
                }

                onProgress(100);
                resolve(payload.attachment);
            };

            request.onerror = () => {
                reject(new Error(`Failed to upload ${file.name}`));
            };

            request.send(formData);
        });
    }

    function updateAttachmentNodeById(
        attachmentId: number,
        attrs: Partial<CkayfolAttachmentAttrs>
    ) {
        if (!editor) return;

        let foundPosition: number | null = null;

        editor.state.doc.descendants((node, position) => {
            if (
                node.type.name === "ckayfolAttachment" &&
                Number(node.attrs.id) === attachmentId
            ) {
                foundPosition = position;
                return false;
            }

            return true;
        });

        if (foundPosition === null) return;

        editor
            .chain()
            .focus()
            .command(({ tr, dispatch }) => {
                if (!dispatch || foundPosition === null) return true;

                const node = tr.doc.nodeAt(foundPosition);

                if (!node) return true;

                tr.setNodeMarkup(foundPosition, undefined, {
                    ...node.attrs,
                    ...attrs,
                });

                dispatch(tr);

                return true;
            })
            .run();

        syncEditorState(editor);
    }

    function insertUploadPlaceholder(
        file: File,
        insertAt: number,
        temporaryId: number
    ) {
        if (!editor) return;

        const attrs: CkayfolAttachmentAttrs = {
            id: temporaryId,
            fileName: file.name,
            mimeType: file.type || "application/octet-stream",
            width: getDefaultAttachmentWidth(file.type || "application/octet-stream"),
            uploadStatus: "uploading",
            uploadProgress: 1,
            uploadError: null,
        };

        editor
            .chain()
            .focus()
            .insertContentAt(
                insertAt,
                [
                    {
                        type: "ckayfolAttachment",
                        attrs,
                    },
                    {
                        type: "paragraph",
                    },
                ],
                {
                    updateSelection: true,
                }
            )
            .run();

        syncEditorState(editor);
    }

    async function uploadFiles(files: File[], insertAt: number) {
        if (!editor || files.length === 0) return;

        setUploading(true);
        setUploadError(null);

        let currentInsertPosition = insertAt;

        try {
            for (const file of files) {
                const temporaryId = -Date.now() - Math.floor(Math.random() * 100000);

                insertUploadPlaceholder(file, currentInsertPosition, temporaryId);

                currentInsertPosition = editor.state.selection.from;

                try {
                    const attachment = await uploadOneFile(file, (progress) => {
                        updateAttachmentNodeById(temporaryId, {
                            uploadStatus: "uploading",
                            uploadProgress: progress,
                            uploadError: null,
                        });
                    });

                    onTemporaryAttachmentUploaded?.(attachment.id);

                    updateAttachmentNodeById(temporaryId, {
                        id: attachment.id,
                        fileName: attachment.fileName,
                        mimeType: attachment.mimeType,
                        width: getDefaultAttachmentWidth(attachment.mimeType),
                        uploadStatus: null,
                        uploadProgress: null,
                        uploadError: null,
                    });
                } catch (error) {
                    const message =
                        error instanceof Error
                            ? error.message
                            : `Failed to upload ${file.name}`;

                    updateAttachmentNodeById(temporaryId, {
                        uploadStatus: "error",
                        uploadProgress: null,
                        uploadError: message,
                    });

                    setUploadError(message);
                }
            }
        } finally {
            setUploading(false);
        }
    }

    async function handleManualFileSelect(files: FileList | null) {
        if (!editor || !files || files.length === 0) return;

        const insertAt =
            manualInsertPositionRef.current ?? editor.state.selection.from;

        manualInsertPositionRef.current = null;

        await uploadFiles(Array.from(files), insertAt);

        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
    }

    function normalizeLinkUrl(value: string): string {
        const trimmed = value.trim();

        if (!trimmed) return "";

        if (
            trimmed.startsWith("http://") ||
            trimmed.startsWith("https://") ||
            trimmed.startsWith("mailto:")
        ) {
            return trimmed;
        }

        return `https://${trimmed}`;
    }

    function getTextInRange(range: LinkEditRange): string {
        if (!editor) return "";

        return editor.state.doc.textBetween(range.from, range.to, " ");
    }

    function openLinkPanel() {
        if (!editor) return;

        setOpenToolbarMenu(null);

        let from = editor.state.selection.from;
        let to = editor.state.selection.to;

        const previousUrl = editor.getAttributes("link").href as string | undefined;

        if (editor.isActive("link") && from === to) {
            editor.chain().focus().extendMarkRange("link").run();

            from = editor.state.selection.from;
            to = editor.state.selection.to;
        }

        const range = { from, to };
        const selectedText = editor.state.doc.textBetween(from, to, " ");

        setLinkRange(range);
        setLinkLabel(selectedText);
        setLinkUrl(previousUrl || "");
        setIsLinkPanelOpen(true);
    }

    function closeLinkPanel() {
        setIsLinkPanelOpen(false);
        setLinkUrl("");
        setLinkLabel("");
        setLinkRange(null);
    }

    function applyLink() {
        if (!editor) return;

        const href = normalizeLinkUrl(linkUrl);

        if (!href) {
            removeLink();
            return;
        }

        const range = linkRange || {
            from: editor.state.selection.from,
            to: editor.state.selection.to,
        };

        const existingText = getTextInRange(range);
        const finalLabel = linkLabel.trim() || existingText || href;

        editor
            .chain()
            .focus()
            .insertContentAt(
                {
                    from: range.from,
                    to: range.to,
                },
                {
                    type: "text",
                    text: finalLabel,
                    marks: [
                        {
                            type: "link",
                            attrs: {
                                href,
                            },
                        },
                    ],
                }
            )
            .run();

        closeLinkPanel();
    }

    function removeLink() {
        if (!editor) return;

        const range = linkRange;

        if (range && range.from !== range.to) {
            editor
                .chain()
                .focus()
                .setTextSelection({
                    from: range.from,
                    to: range.to,
                })
                .unsetLink()
                .run();
        } else {
            editor.chain().focus().extendMarkRange("link").unsetLink().run();
        }

        closeLinkPanel();
    }

    function toggleToolbarMenu(menuName: Exclude<ToolbarMenuName, null>) {
        setIsLinkPanelOpen(false);
        setOpenToolbarMenu((current) => (current === menuName ? null : menuName));
    }

    if (!editor) {
        return null;
    }

    return (
        <div className="space-y-2">
            <input type="hidden" name={name} value={jsonValue} />

            <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(event) => {
                    void handleManualFileSelect(event.target.files);
                }}
            />

            <div
                className={
                    embedded
                        ? "relative overflow-visible"
                        : "relative overflow-visible rounded-md border bg-card"
                }
            >
                <div
                    className={[
                        "relative z-20 flex items-start justify-between gap-2",
                        embedded
                            ? "border-b bg-muted/30 px-3 py-2"
                            : "border-b bg-muted/30 p-2",
                    ].join(" ")}
                >
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                        <div className="relative">
                            <ToolbarGroup>
                                <Button
                                    type="button"
                                    variant={
                                        openToolbarMenu === "block"
                                            ? "secondary"
                                            : "ghost"
                                    }
                                    title="Text style"
                                    aria-label="Text style"
                                    className="h-8 min-w-16 rounded-md px-2 text-xs text-muted-foreground"
                                    onMouseDown={(event) => {
                                        event.preventDefault();
                                    }}
                                    onClick={() => toggleToolbarMenu("block")}
                                >
                                    <Pilcrow className="mr-1.5 h-4 w-4" />
                                    {getBlockFormatLabel(editor)}
                                </Button>
                            </ToolbarGroup>

                            <ToolbarPopover open={openToolbarMenu === "block"}>
                                <ToolbarMenuItem
                                    active={editor.isActive("paragraph")}
                                    onClick={() => {
                                        editor.chain().focus().setParagraph().run();
                                        setOpenToolbarMenu(null);
                                    }}
                                >
                                    Paragraph
                                </ToolbarMenuItem>

                                <ToolbarMenuItem
                                    active={editor.isActive("heading", { level: 1 })}
                                    onClick={() => {
                                        editor
                                            .chain()
                                            .focus()
                                            .toggleHeading({ level: 1 })
                                            .run();
                                        setOpenToolbarMenu(null);
                                    }}
                                >
                                    Heading 1
                                </ToolbarMenuItem>

                                <ToolbarMenuItem
                                    active={editor.isActive("heading", { level: 2 })}
                                    onClick={() => {
                                        editor
                                            .chain()
                                            .focus()
                                            .toggleHeading({ level: 2 })
                                            .run();
                                        setOpenToolbarMenu(null);
                                    }}
                                >
                                    Heading 2
                                </ToolbarMenuItem>

                                <ToolbarMenuItem
                                    active={editor.isActive("heading", { level: 3 })}
                                    onClick={() => {
                                        editor
                                            .chain()
                                            .focus()
                                            .toggleHeading({ level: 3 })
                                            .run();
                                        setOpenToolbarMenu(null);
                                    }}
                                >
                                    Heading 3
                                </ToolbarMenuItem>

                                <ToolbarMenuItem
                                    active={editor.isActive("blockquote")}
                                    onClick={() => {
                                        editor
                                            .chain()
                                            .focus()
                                            .toggleBlockquote()
                                            .run();
                                        setOpenToolbarMenu(null);
                                    }}
                                >
                                    Quote
                                </ToolbarMenuItem>

                                <ToolbarMenuItem
                                    active={editor.isActive("codeBlock")}
                                    onClick={() => {
                                        editor.chain().focus().toggleCodeBlock().run();
                                        setOpenToolbarMenu(null);
                                    }}
                                >
                                    Code block
                                </ToolbarMenuItem>
                            </ToolbarPopover>
                        </div>

                        <ToolbarGroup>
                            <ToolbarButton
                                title="Bold"
                                active={editor.isActive("bold")}
                                onClick={() => editor.chain().focus().toggleBold().run()}
                            >
                                <Bold className="h-4 w-4" />
                            </ToolbarButton>

                            <ToolbarButton
                                title="Italic"
                                active={editor.isActive("italic")}
                                onClick={() => editor.chain().focus().toggleItalic().run()}
                            >
                                <Italic className="h-4 w-4" />
                            </ToolbarButton>

                            <ToolbarButton
                                title="Underline"
                                active={editor.isActive("underline")}
                                onClick={() => editor.chain().focus().toggleUnderline().run()}
                            >
                                <UnderlineIcon className="h-4 w-4" />
                            </ToolbarButton>

                            <ToolbarButton
                                title="Strike"
                                active={editor.isActive("strike")}
                                onClick={() => editor.chain().focus().toggleStrike().run()}
                            >
                                <Strikethrough className="h-4 w-4" />
                            </ToolbarButton>

                            <ToolbarButton
                                title="Inline code"
                                active={editor.isActive("code")}
                                onClick={() => editor.chain().focus().toggleCode().run()}
                            >
                                <Code className="h-4 w-4" />
                            </ToolbarButton>

                            <ToolbarButton
                                title="Highlight"
                                active={editor.isActive("highlight")}
                                onClick={() => editor.chain().focus().toggleHighlight().run()}
                            >
                                <Highlighter className="h-4 w-4" />
                            </ToolbarButton>
                        </ToolbarGroup>

                        <ToolbarGroup>
                            <ToolbarButton
                                title="Bullet list"
                                active={editor.isActive("bulletList")}
                                onClick={() => editor.chain().focus().toggleBulletList().run()}
                            >
                                <List className="h-4 w-4" />
                            </ToolbarButton>

                            <ToolbarButton
                                title="Ordered list"
                                active={editor.isActive("orderedList")}
                                onClick={() => editor.chain().focus().toggleOrderedList().run()}
                            >
                                <ListOrdered className="h-4 w-4" />
                            </ToolbarButton>

                            <ToolbarButton
                                title="Task list"
                                active={editor.isActive("taskList")}
                                onClick={() => editor.chain().focus().toggleTaskList().run()}
                            >
                                <ListChecks className="h-4 w-4" />
                            </ToolbarButton>

                            <ToolbarButton
                                title="Quote"
                                active={editor.isActive("blockquote")}
                                onClick={() => editor.chain().focus().toggleBlockquote().run()}
                            >
                                <Quote className="h-4 w-4" />
                            </ToolbarButton>
                        </ToolbarGroup>

                        <div className="relative">
                            <ToolbarGroup>
                                <ToolbarButton
                                    title="Add or edit link"
                                    active={editor.isActive("link") || isLinkPanelOpen}
                                    onClick={openLinkPanel}
                                >
                                    <LinkIcon className="h-4 w-4" />
                                </ToolbarButton>

                                <ToolbarButton
                                    title="Remove link"
                                    disabled={!editor.isActive("link")}
                                    onClick={removeLink}
                                >
                                    <Unlink className="h-4 w-4" />
                                </ToolbarButton>
                            </ToolbarGroup>

                            {isLinkPanelOpen ? (
                                <div className="absolute right-0 top-full z-50 mt-2 w-[min(34rem,calc(100vw-3rem))] origin-top-right rounded-lg border bg-popover p-3 shadow-xl">
                                    <div className="mb-3 flex items-center justify-between gap-3">
                                        <div className="text-sm font-medium">Edit link</div>

                                        <Button
                                            type="button"
                                            size="icon"
                                            variant="ghost"
                                            className="h-7 w-7"
                                            onClick={closeLinkPanel}
                                            aria-label="Close link editor"
                                        >
                                            <X className="h-4 w-4" />
                                        </Button>
                                    </div>

                                    <div className="grid gap-3">
                                        <div className="space-y-1">
                                            <label className="text-xs font-medium text-muted-foreground">
                                                Text
                                            </label>

                                            <input
                                                type="text"
                                                value={linkLabel}
                                                placeholder="Link text"
                                                className="h-9 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                                                onChange={(event) =>
                                                    setLinkLabel(event.target.value)
                                                }
                                                onKeyDown={(event) => {
                                                    if (event.key === "Enter") {
                                                        event.preventDefault();
                                                        applyLink();
                                                    }

                                                    if (event.key === "Escape") {
                                                        event.preventDefault();
                                                        closeLinkPanel();
                                                    }
                                                }}
                                            />
                                        </div>

                                        <div className="space-y-1">
                                            <label className="text-xs font-medium text-muted-foreground">
                                                URL
                                            </label>

                                            <input
                                                type="url"
                                                value={linkUrl}
                                                autoFocus
                                                placeholder="https://example.com"
                                                className="h-9 w-full rounded-md border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                                                onChange={(event) =>
                                                    setLinkUrl(event.target.value)
                                                }
                                                onKeyDown={(event) => {
                                                    if (event.key === "Enter") {
                                                        event.preventDefault();
                                                        applyLink();
                                                    }

                                                    if (event.key === "Escape") {
                                                        event.preventDefault();
                                                        closeLinkPanel();
                                                    }
                                                }}
                                            />
                                        </div>

                                        <div className="flex justify-end gap-2">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={closeLinkPanel}
                                            >
                                                Cancel
                                            </Button>

                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                disabled={
                                                    !editor.isActive("link") &&
                                                    !linkRange
                                                }
                                                onClick={removeLink}
                                            >
                                                <Unlink className="mr-2 h-4 w-4" />
                                                Remove
                                            </Button>

                                            <Button
                                                type="button"
                                                size="sm"
                                                onClick={applyLink}
                                            >
                                                <Check className="mr-2 h-4 w-4" />
                                                Apply
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            ) : null}
                        </div>

                        <ToolbarGroup>
                            <ToolbarButton
                                title="Insert file, image or video"
                                disabled={uploading}
                                onClick={() => {
                                    editor.chain().focus().run();
                                    manualInsertPositionRef.current =
                                        editor.state.selection.from;
                                    fileInputRef.current?.click();
                                }}
                            >
                                <Paperclip className="h-4 w-4" />
                            </ToolbarButton>
                        </ToolbarGroup>

                        <ToolbarGroup>
                            <ToolbarButton
                                title="Undo"
                                onClick={() => editor.chain().focus().undo().run()}
                            >
                                <Undo2 className="h-4 w-4" />
                            </ToolbarButton>

                            <ToolbarButton
                                title="Redo"
                                onClick={() => editor.chain().focus().redo().run()}
                            >
                                <Redo2 className="h-4 w-4" />
                            </ToolbarButton>
                        </ToolbarGroup>

                        <div className="relative">
                            <ToolbarGroup>
                                <ToolbarButton
                                    title="More formatting"
                                    active={openToolbarMenu === "more"}
                                    onClick={() => toggleToolbarMenu("more")}
                                >
                                    <MoreHorizontal className="h-4 w-4" />
                                </ToolbarButton>
                            </ToolbarGroup>

                            <ToolbarPopover
                                open={openToolbarMenu === "more"}
                                align="right"
                            >
                                <ToolbarMenuItem
                                    active={editor.isActive({ textAlign: "left" })}
                                    onClick={() => {
                                        editor
                                            .chain()
                                            .focus()
                                            .setTextAlign("left")
                                            .run();
                                        setOpenToolbarMenu(null);
                                    }}
                                >
                                    <span className="inline-flex items-center gap-2">
                                        <AlignLeft className="h-4 w-4" />
                                        Align left
                                    </span>
                                </ToolbarMenuItem>

                                <ToolbarMenuItem
                                    active={editor.isActive({ textAlign: "center" })}
                                    onClick={() => {
                                        editor
                                            .chain()
                                            .focus()
                                            .setTextAlign("center")
                                            .run();
                                        setOpenToolbarMenu(null);
                                    }}
                                >
                                    <span className="inline-flex items-center gap-2">
                                        <AlignCenter className="h-4 w-4" />
                                        Align center
                                    </span>
                                </ToolbarMenuItem>

                                <ToolbarMenuItem
                                    active={editor.isActive({ textAlign: "right" })}
                                    onClick={() => {
                                        editor
                                            .chain()
                                            .focus()
                                            .setTextAlign("right")
                                            .run();
                                        setOpenToolbarMenu(null);
                                    }}
                                >
                                    <span className="inline-flex items-center gap-2">
                                        <AlignRight className="h-4 w-4" />
                                        Align right
                                    </span>
                                </ToolbarMenuItem>

                                <div className="my-1 border-t" />

                                <ToolbarMenuItem
                                    onClick={() => {
                                        editor
                                            .chain()
                                            .focus()
                                            .unsetAllMarks()
                                            .clearNodes()
                                            .run();
                                        setOpenToolbarMenu(null);
                                    }}
                                >
                                    <span className="inline-flex items-center gap-2">
                                        <Eraser className="h-4 w-4" />
                                        Clear formatting
                                    </span>
                                </ToolbarMenuItem>

                                <ToolbarMenuItem
                                    onClick={() => {
                                        editor
                                            .chain()
                                            .focus()
                                            .setHorizontalRule()
                                            .run();
                                        setOpenToolbarMenu(null);
                                    }}
                                >
                                    <span className="inline-flex items-center gap-2">
                                        <Minus className="h-4 w-4" />
                                        Horizontal rule
                                    </span>
                                </ToolbarMenuItem>
                            </ToolbarPopover>
                        </div>

                    </div>

                    {toolbarActions ? (
                        <div className="flex shrink-0 items-center gap-1 self-start rounded-md p-1">
                            {toolbarActions}
                        </div>
                    ) : null}
                </div>

                <div>
                    <EditorContent editor={editor} />
                </div>
            </div>

            {uploadError ? (
                <p className="text-xs text-destructive">{uploadError}</p>
            ) : null}
        </div>
    );
}