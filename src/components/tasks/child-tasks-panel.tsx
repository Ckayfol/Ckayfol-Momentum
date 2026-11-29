"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { formatHoursX100 } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type ChildTaskItem = {
    id: number;
    title: string;
    status: string;
    priority: string;
    etaHoursX100: number;
    childCount: number;
};

type ChildTasksPanelProps = {
    childTasks: ChildTaskItem[];
    createChildTaskAction: (formData: FormData) => void | Promise<void>;
};

function getStatusLabel(value: string): string {
    const labels: Record<string, string> = {
        todo: "Todo",
        in_progress: "In progress",
        done: "Done",
        archived: "Archived",
    };

    return labels[value] || value;
}

function getPriorityLabel(value: string): string {
    const labels: Record<string, string> = {
        low: "Low",
        normal: "Normal",
        high: "High",
        urgent: "Urgent",
    };

    return labels[value] || value;
}

function getErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return "Failed to create child task";
}

export function ChildTasksPanel({
    childTasks,
    createChildTaskAction,
}: ChildTasksPanelProps) {
    const router = useRouter();
    const rootRef = useRef<HTMLDivElement | null>(null);
    const formRef = useRef<HTMLFormElement | null>(null);

    const [isOpen, setIsOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen) return;

        function handlePointerDown(event: PointerEvent) {
            if (!rootRef.current) return;

            if (!rootRef.current.contains(event.target as Node)) {
                setIsOpen(false);
                setErrorMessage(null);
            }
        }

        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === "Escape") {
                setIsOpen(false);
                setErrorMessage(null);
            }
        }

        document.addEventListener("pointerdown", handlePointerDown);
        document.addEventListener("keydown", handleKeyDown);

        return () => {
            document.removeEventListener("pointerdown", handlePointerDown);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [isOpen]);

    async function handleCreate(formData: FormData) {
        setIsSubmitting(true);
        setErrorMessage(null);

        try {
            await createChildTaskAction(formData);

            formRef.current?.reset();
            router.refresh();
        } catch (error) {
            setErrorMessage(getErrorMessage(error));
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <div ref={rootRef} className="relative z-30">
            <div
                className={[
                    "relative rounded-xl border bg-card",
                    isOpen ? "rounded-b-none border-b-0" : "",
                ].join(" ")}
            >
                <div
                    role="button"
                    tabIndex={0}
                    className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 py-0"
                    onClick={() => setIsOpen((current) => !current)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setIsOpen((current) => !current);
                        }
                    }}
                    aria-expanded={isOpen}
                >
                    <div className="min-w-0 flex-1 text-left">
                        <div className="flex items-center gap-2">
                            <div className="text-sm font-medium">Child tasks</div>

                            {childTasks.length > 0 ? (
                                <div className="text-xs text-muted-foreground">
                                    {childTasks.length}
                                </div>
                            ) : null}
                        </div>
                    </div>

                    <div
                        className="flex shrink-0 items-center gap-2"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 rounded-md border bg-card"
                            onClick={() => setIsOpen(true)}
                            aria-label="Create child task"
                            title="Create child task"
                        >
                            <Plus className="h-4 w-4" />
                        </Button>

                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => setIsOpen((current) => !current)}
                            aria-label={
                                isOpen ? "Collapse child tasks" : "Expand child tasks"
                            }
                            title={
                                isOpen ? "Collapse child tasks" : "Expand child tasks"
                            }
                        >
                            <ChevronDown
                                className={[
                                    "h-4 w-4 text-muted-foreground transition-transform",
                                    isOpen ? "rotate-180" : "",
                                ].join(" ")}
                            />
                        </Button>
                    </div>
                </div>
            </div>

            {isOpen ? (
                <div className="absolute left-0 right-0 top-full z-50 -mt-px rounded-b-xl border border-t-0 bg-card p-3">
                    <form
                        ref={formRef}
                        action={handleCreate}
                        className="mb-3 flex gap-2"
                    >
                        <Input
                            name="title"
                            placeholder="Child task title"
                            required
                            disabled={isSubmitting}
                            className="h-9"
                        />

                        <Button
                            type="submit"
                            size="sm"
                            className="h-9 shrink-0"
                            disabled={isSubmitting}
                        >
                            {isSubmitting ? "Creating..." : "Create"}
                        </Button>
                    </form>

                    {errorMessage ? (
                        <p className="mb-3 text-xs text-destructive">
                            {errorMessage}
                        </p>
                    ) : null}

                    {childTasks.length > 0 ? (
                        <div className="max-h-72 overflow-y-auto rounded-lg border bg-background">
                            {childTasks.map((childTask) => (
                                <Link
                                    key={childTask.id}
                                    href={`/tasks/${childTask.id}`}
                                    className="block border-b px-3 py-2 last:border-b-0 hover:bg-muted/40"
                                    onClick={() => setIsOpen(false)}
                                >
                                    <div className="flex min-w-0 items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="truncate text-sm font-medium">
                                                №{childTask.id} {childTask.title}
                                            </div>

                                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                                                <span>
                                                    {getStatusLabel(childTask.status)}
                                                </span>

                                                <span>·</span>

                                                <span>
                                                    {getPriorityLabel(childTask.priority)}
                                                </span>

                                                {childTask.childCount > 0 ? (
                                                    <>
                                                        <span>·</span>
                                                        <span>
                                                            {childTask.childCount} child
                                                            {childTask.childCount === 1
                                                                ? ""
                                                                : "ren"}
                                                        </span>
                                                    </>
                                                ) : null}
                                            </div>
                                        </div>

                                        <div className="shrink-0 text-sm font-medium">
                                            {childTask.etaHoursX100
                                                ? formatHoursX100(childTask.etaHoursX100)
                                                : "0h"}
                                        </div>
                                    </div>
                                </Link>
                            ))}
                        </div>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}