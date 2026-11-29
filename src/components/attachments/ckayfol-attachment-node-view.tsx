"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";

type ResizeDirection =
    | "left"
    | "right"
    | "top-left"
    | "top-right"
    | "bottom-left"
    | "bottom-right";

type AttachmentMetadata = {
    id: number;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    type: string;
    description: string;
    createdAt: string;
    updatedAt: string;
    fileUrl: string;
};

const MIN_MEDIA_WIDTH = 180;
const MAX_MEDIA_WIDTH = 1400;

function clampWidth(width: number) {
    return Math.max(MIN_MEDIA_WIDTH, Math.min(MAX_MEDIA_WIDTH, Math.round(width)));
}

async function writeAttachmentToClipboard(options: {
    fileUrl: string;
    fileName: string;
    mimeType: string;
}) {
    const { fileUrl, fileName, mimeType } = options;

    const absoluteFileUrl = `${window.location.origin}${fileUrl}`;
    const plainText = `${fileName}\n${absoluteFileUrl}`;
    const html = `<a href="${absoluteFileUrl}">${fileName}</a>`;

    if (!navigator.clipboard) {
        return;
    }

    if (
        mimeType.startsWith("image/") &&
        "ClipboardItem" in window &&
        navigator.clipboard.write
    ) {
        try {
            const response = await fetch(fileUrl, {
                cache: "no-store",
            });
            const blob = await response.blob();

            if (blob.type === "image/png") {
                await navigator.clipboard.write([
                    new ClipboardItem({
                        "image/png": blob,
                        "text/html": new Blob([html], { type: "text/html" }),
                        "text/plain": new Blob([plainText], { type: "text/plain" }),
                    }),
                ]);
                return;
            }
        } catch {
            // fall back to html/text
        }
    }

    if ("ClipboardItem" in window && navigator.clipboard.write) {
        try {
            await navigator.clipboard.write([
                new ClipboardItem({
                    "text/html": new Blob([html], { type: "text/html" }),
                    "text/plain": new Blob([plainText], { type: "text/plain" }),
                }),
            ]);
            return;
        } catch {
            // fall back to plain text
        }
    }

    await navigator.clipboard.writeText(plainText);
}

export function CkayfolAttachmentNodeView(props: NodeViewProps) {
    const {
        node,
        selected,
        updateAttributes,
        deleteNode,
        editor,
        getPos,
    } = props;

    const wrapperRef = useRef<HTMLDivElement | null>(null);


    const [isResizing, setIsResizing] = useState(false);
    const [metadata, setMetadata] = useState<AttachmentMetadata | null>(null);
    const [contextMenu, setContextMenu] = useState<{
        x: number;
        y: number;
    } | null>(null);

    const id = Number(node.attrs.id);
    const fallbackFileName = String(node.attrs.fileName || "attachment");
    const fallbackMimeType = String(
        node.attrs.mimeType || "application/octet-stream"
    );
    const width = node.attrs.width ? Number(node.attrs.width) : null;

    const uploadStatus = node.attrs.uploadStatus
        ? String(node.attrs.uploadStatus)
        : null;
    const uploadProgress =
        typeof node.attrs.uploadProgress === "number"
            ? Number(node.attrs.uploadProgress)
            : null;
    const uploadError = node.attrs.uploadError
        ? String(node.attrs.uploadError)
        : null;

    const isUploadPlaceholder = id < 0 || uploadStatus === "uploading" || uploadStatus === "error";

    useEffect(() => {
        if (!Number.isInteger(id) || id < 0) return;

        let cancelled = false;

        async function loadMetadata() {
            try {
                const response = await fetch(`/api/attachments/${id}`);

                if (!response.ok) return;

                const payload = await response.json();

                if (!cancelled) {
                    setMetadata(payload.attachment as AttachmentMetadata);
                }
            } catch {
                // fallback to node attrs
            }
        }

        void loadMetadata();

        return () => {
            cancelled = true;
        };
    }, [id]);

    const fileName = metadata?.fileName || fallbackFileName;
    const mimeType = metadata?.mimeType || fallbackMimeType;
    const fileUrl = metadata?.fileUrl || "";

    const isImage = mimeType.startsWith("image/");
    const isVideo = mimeType.startsWith("video/");
    const canEditAttachment = editor.isEditable;
    const isResizable = canEditAttachment && (isImage || isVideo);
    const fallbackWidth = isImage ? 420 : isVideo ? 520 : null;

    const mediaStyle = useMemo<React.CSSProperties>(() => {
        return {
            width: width
                ? `${width}px`
                : fallbackWidth
                    ? `${fallbackWidth}px`
                    : "100%",
            maxWidth: "100%",
            maxHeight: "640px",
        };
    }, [width, fallbackWidth]);

    const selectThisNode = useCallback(() => {
        if (!canEditAttachment) return;

        const position = typeof getPos === "function" ? getPos() : null;

        if (typeof position !== "number") return;

        editor
            .chain()
            .focus()
            .command(({ tr, dispatch }) => {
                if (!dispatch) return true;

                tr.setSelection(NodeSelection.create(tr.doc, position));
                dispatch(tr);

                return true;
            })
            .run();
    }, [editor, getPos, canEditAttachment]);

    const closeContextMenu = useCallback(() => {
        setContextMenu(null);
    }, []);

    const openContextMenu = useCallback(
        (event: React.MouseEvent) => {
            if (!canEditAttachment) return;

            event.preventDefault();
            event.stopPropagation();

            selectThisNode();

            setContextMenu({
                x: event.clientX,
                y: event.clientY,
            });
        },
        [canEditAttachment, selectThisNode]
    );

    const deleteAttachmentFromEditor = useCallback(() => {
        deleteNode();
        closeContextMenu();
    }, [deleteNode, closeContextMenu]);

    useEffect(() => {
        if (!contextMenu) return;

        function handlePointerDown() {
            setContextMenu(null);
        }

        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === "Escape") {
                setContextMenu(null);
            }
        }

        window.addEventListener("pointerdown", handlePointerDown);
        window.addEventListener("keydown", handleKeyDown);

        return () => {
            window.removeEventListener("pointerdown", handlePointerDown);
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, [contextMenu]);

    const handleCopy = useCallback(async () => {
        await writeAttachmentToClipboard({
            fileUrl,
            fileName,
            mimeType,
        });
    }, [fileUrl, fileName, mimeType]);

    const handleCut = useCallback(async () => {
        await writeAttachmentToClipboard({
            fileUrl,
            fileName,
            mimeType,
        });

        deleteNode();
    }, [fileUrl, fileName, mimeType, deleteNode]);

    const resetSize = useCallback(() => {
        if (!isResizable) return;

        updateAttributes({
            width: fallbackWidth || null,
        });

        closeContextMenu();
    }, [isResizable, updateAttributes, fallbackWidth, closeContextMenu]);

    function startResize(direction: ResizeDirection, event: React.PointerEvent) {
        if (!isResizable) return;

        event.preventDefault();
        event.stopPropagation();

        selectThisNode();

        const wrapper = wrapperRef.current;
        if (!wrapper) return;

        const rect = wrapper.getBoundingClientRect();
        const startX = event.clientX;
        const startWidth = rect.width;

        setIsResizing(true);

        const handlePointerMove = (moveEvent: PointerEvent) => {
            const deltaX = moveEvent.clientX - startX;

            const nextWidth =
                direction === "left" ||
                    direction === "top-left" ||
                    direction === "bottom-left"
                    ? startWidth - deltaX
                    : startWidth + deltaX;

            updateAttributes({
                width: clampWidth(nextWidth),
            });
        };

        const handlePointerUp = () => {
            setIsResizing(false);

            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", handlePointerUp);

            editor.commands.focus();
        };

        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", handlePointerUp);
    }

    useEffect(() => {
        if (!selected || !canEditAttachment) return;

        function handleKeyDown(event: KeyboardEvent) {
            const key = event.key.toLowerCase();

            const isCopy = (event.ctrlKey || event.metaKey) && key === "c";
            const isCut = (event.ctrlKey || event.metaKey) && key === "x";
            const isDelete = event.key === "Backspace" || event.key === "Delete";

            if (!isCopy && !isCut && !isDelete) return;

            event.preventDefault();

            if (isCopy) {
                void handleCopy();
                return;
            }

            if (isCut) {
                void handleCut();
                return;
            }

            if (isDelete) {
                void deleteAttachmentFromEditor();
            }
        }

        document.addEventListener("keydown", handleKeyDown);

        return () => {
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [
        selected,
        canEditAttachment,
        handleCopy,
        handleCut,
        deleteAttachmentFromEditor,
    ]);

    if (isUploadPlaceholder) {
        return (
            <NodeViewWrapper
                as="div"
                className="ckayfol-attachment-node-view w-fit max-w-full"
            >
                <div
                    className="ckayfol-file-card min-w-80"
                    contentEditable={false}
                >
                    <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-3">
                            <span className="truncate">
                                📎 {fallbackFileName}
                            </span>

                            <span className="shrink-0 text-xs text-muted-foreground">
                                {uploadStatus === "error"
                                    ? "Failed"
                                    : `${uploadProgress || 1}%`}
                            </span>
                        </div>

                        {uploadStatus === "error" ? (
                            <div className="text-xs text-destructive">
                                {uploadError || "Upload failed"}
                            </div>
                        ) : (
                            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                                <div
                                    className="h-full rounded-full bg-foreground transition-all"
                                    style={{
                                        width: `${uploadProgress || 1}%`,
                                    }}
                                />
                            </div>
                        )}
                    </div>
                </div>
            </NodeViewWrapper>
        );
    }

    if (!fileUrl) {
        return (
            <NodeViewWrapper
                as="div"
                className="ckayfol-attachment-node-view w-fit max-w-full"
            >
                <div className="ckayfol-file-card">
                    📎 Loading attachment...
                </div>
            </NodeViewWrapper>
        );
    }

    return (
        <NodeViewWrapper
            as="div"
            data-drag-handle={canEditAttachment ? "" : undefined}
            className={[
                "ckayfol-attachment-node-view w-fit max-w-full",
                selected && canEditAttachment ? "ckayfol-attachment-selected" : "",
                isResizing ? "ckayfol-attachment-resizing" : "",
            ].join(" ")}
        >
            <div
                ref={wrapperRef}
                className="ckayfol-attachment-frame"
                style={mediaStyle}
                contentEditable={false}
                onClick={canEditAttachment ? selectThisNode : undefined}
                onContextMenu={canEditAttachment ? openContextMenu : undefined}
            >
                {isImage ? (
                    canEditAttachment ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={fileUrl} alt={fileName} draggable={false} />
                    ) : (
                        <a href={fileUrl} target="_blank" rel="noreferrer">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={fileUrl} alt={fileName} draggable={false} />
                        </a>
                    )
                ) : null}

                {isVideo ? (
                    <video
                        src={fileUrl}
                        controls={!canEditAttachment}
                        draggable={false}
                    />
                ) : null}

                {!isImage && !isVideo ? (
                    canEditAttachment ? (
                        <div className="ckayfol-file-card">📎 {fileName}</div>
                    ) : (
                        <a
                            href={fileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="ckayfol-file-card"
                        >
                            📎 {fileName}
                        </a>
                    )
                ) : null}

                {selected && canEditAttachment && isResizable ? (
                    <>
                        <button
                            type="button"
                            aria-label="Resize left"
                            className="ckayfol-resize-handle ckayfol-resize-left"
                            onPointerDown={(event) => startResize("left", event)}
                        />
                        <button
                            type="button"
                            aria-label="Resize right"
                            className="ckayfol-resize-handle ckayfol-resize-right"
                            onPointerDown={(event) => startResize("right", event)}
                        />
                        <button
                            type="button"
                            aria-label="Resize top left"
                            className="ckayfol-resize-handle ckayfol-resize-top-left"
                            onPointerDown={(event) => startResize("top-left", event)}
                        />
                        <button
                            type="button"
                            aria-label="Resize top right"
                            className="ckayfol-resize-handle ckayfol-resize-top-right"
                            onPointerDown={(event) => startResize("top-right", event)}
                        />
                        <button
                            type="button"
                            aria-label="Resize bottom left"
                            className="ckayfol-resize-handle ckayfol-resize-bottom-left"
                            onPointerDown={(event) => startResize("bottom-left", event)}
                        />
                        <button
                            type="button"
                            aria-label="Resize bottom right"
                            className="ckayfol-resize-handle ckayfol-resize-bottom-right"
                            onPointerDown={(event) => startResize("bottom-right", event)}
                        />
                    </>
                ) : null}

                {contextMenu && canEditAttachment ? (
                    <div
                        className="fixed z-[100] min-w-44 rounded-md border bg-popover p-1 text-sm shadow-xl"
                        style={{
                            left: contextMenu.x,
                            top: contextMenu.y,
                        }}
                        onPointerDown={(event) => {
                            event.stopPropagation();
                        }}
                        onClick={(event) => {
                            event.stopPropagation();
                        }}
                    >
                        <button
                            type="button"
                            className="flex w-full items-center rounded-sm px-2 py-1.5 text-left hover:bg-muted"
                            onClick={() => {
                                void handleCopy();
                                closeContextMenu();
                            }}
                        >
                            Copy
                        </button>

                        <button
                            type="button"
                            className="flex w-full items-center rounded-sm px-2 py-1.5 text-left hover:bg-muted"
                            onClick={() => {
                                void handleCut();
                                closeContextMenu();
                            }}
                        >
                            Cut
                        </button>

                        {isResizable ? (
                            <>
                                <div className="my-1 border-t" />

                                <button
                                    type="button"
                                    className="flex w-full items-center rounded-sm px-2 py-1.5 text-left hover:bg-muted"
                                    onClick={resetSize}
                                >
                                    Reset size
                                </button>
                            </>
                        ) : null}

                        <div className="my-1 border-t" />

                        <button
                            type="button"
                            className="flex w-full items-center rounded-sm px-2 py-1.5 text-left text-destructive hover:bg-destructive/10"
                            onClick={() => {
                                deleteAttachmentFromEditor();
                            }}
                        >
                            Delete
                        </button>
                    </div>
                ) : null}
            </div>

            <div
                className="ckayfol-attachment-caption"
                contentEditable={false}
                onClick={canEditAttachment ? selectThisNode : undefined}
                onContextMenu={canEditAttachment ? openContextMenu : undefined}
            >
                {fileName}
            </div>
        </NodeViewWrapper>
    );
}
