"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";

type ExpandableContentFrameProps = {
    children: React.ReactNode;
    headerContent?: React.ReactNode;
    headerClassName?: string;
    contentClassName?: string;
    headerWithActionClassName?: string;
    headerWithoutActionClassName?: string;
    collapsedMaxHeight?: number;
    expandLabel?: string;
    collapseLabel?: string;
    footerContent?: React.ReactNode;
};

export function ExpandableContentFrame({
    children,
    headerContent,
    headerClassName,
    headerWithActionClassName,
    headerWithoutActionClassName,
    contentClassName,
    collapsedMaxHeight = 360,
    expandLabel = "Expand content",
    collapseLabel = "Collapse content",
    footerContent,
}: ExpandableContentFrameProps) {
    const contentRef = useRef<HTMLDivElement | null>(null);
    const hadActiveEditorRef = useRef(false);

    const [isExpanded, setIsExpanded] = useState(false);
    const [canExpand, setCanExpand] = useState(false);
    const [hasOverflow, setHasOverflow] = useState(false);
    const [hasActiveEditor, setHasActiveEditor] = useState(false);

    useLayoutEffect(() => {
        const content = contentRef.current;

        if (!content) return;

        let animationFrameId = 0;

        function measure() {
            if (!contentRef.current) return;

            const content = contentRef.current;

            const editorSurface = content.querySelector(
                ".ckayfol-editor-surface"
            ) as HTMLElement | null;

            const nextHasActiveEditor = Boolean(editorSurface);
            const enteredEditMode =
                nextHasActiveEditor && !hadActiveEditorRef.current;

            if (enteredEditMode) {
                content.scrollTop = 0;

                if (editorSurface) {
                    editorSurface.scrollTop = 0;
                }
            }

            hadActiveEditorRef.current = nextHasActiveEditor;

            const contentHasOverflow =
                content.scrollHeight > collapsedMaxHeight + 8;

            const editorHasOverflow = editorSurface
                ? editorSurface.scrollHeight > editorSurface.clientHeight + 8
                : false;

            const nextHasOverflow = contentHasOverflow || editorHasOverflow;

            setHasActiveEditor(nextHasActiveEditor);
            setHasOverflow(nextHasOverflow);
            setCanExpand(nextHasOverflow || nextHasActiveEditor);
        }

        function scheduleMeasure() {
            window.cancelAnimationFrame(animationFrameId);
            animationFrameId = window.requestAnimationFrame(measure);
        }

        scheduleMeasure();

        const resizeObserver = new ResizeObserver(scheduleMeasure);
        resizeObserver.observe(content);

        const mutationObserver = new MutationObserver(scheduleMeasure);
        mutationObserver.observe(content, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ["class", "style"],
        });

        return () => {
            window.cancelAnimationFrame(animationFrameId);
            resizeObserver.disconnect();
            mutationObserver.disconnect();
        };
    }, [collapsedMaxHeight, children]);

    const shouldConstrain = !isExpanded && canExpand;
    const shouldShowScrollbar = shouldConstrain && hasOverflow && !hasActiveEditor;

    const expandButton =
        canExpand || hasOverflow || hasActiveEditor ? (
            <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0 rounded-1 border-0 bg-transparent p-0 text-muted-foreground shadow-none hover:bg-transparent hover:text-foreground focus-visible:ring-0 focus-visible:ring-offset-0"
                onClick={() => setIsExpanded((current) => !current)}
                aria-label={isExpanded ? collapseLabel : expandLabel}
                title={isExpanded ? collapseLabel : expandLabel}
            >
                {isExpanded ? (
                    <Minimize2 className="h-4 w-4" />
                ) : (
                    <Maximize2 className="h-4 w-4" />
                )}
            </Button>
        ) : null;

    return (
        <div className="relative">
            {headerContent ? (
                <div
                    className={[
                        "flex items-center justify-between gap-3",
                        headerClassName || "",
                        expandButton
                            ? headerWithActionClassName || ""
                            : headerWithoutActionClassName || "",
                    ].join(" ")}
                >
                    <div className="min-w-0">{headerContent}</div>

                    <div className="flex h-8 w-8 shrink-0 items-center justify-center border-0 bg-transparent shadow-none">
                        {expandButton}
                    </div>
                </div>
            ) : null}

            <div
                ref={contentRef}
                className={[
                    "ckayfol-thin-scrollbar transition-[max-height] duration-200",
                    shouldShowScrollbar ? "overflow-y-auto pr-0" : "overflow-hidden",
                    contentClassName || "",
                ].join(" ")}
                style={{
                    maxHeight: shouldConstrain ? `${collapsedMaxHeight}px` : undefined,
                }}
            >
                {children}
            </div>

            {footerContent ? (
                <div className="mt-3 flex items-center justify-between gap-3 border-t px-2 py-2">
                    <div className="min-w-0">{footerContent}</div>
                    {!headerContent ? expandButton : null}
                </div>
            ) : !headerContent && expandButton ? (
                <div className="pointer-events-none absolute bottom-2 right-2 z-20">
                    <div className="pointer-events-auto">{expandButton}</div>
                </div>
            ) : null}
        </div>
    );
}