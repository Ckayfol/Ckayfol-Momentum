"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Pencil, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { isAltEnterSubmit } from "@/lib/keyboard-submit";

type ServerFormAction = (formData: FormData) => void | Promise<void>;

type TaskHeaderProps = {
    taskId: number;
    title: string;
    parentTask?: {
        id: number;
        title: string;
    } | null;
    updateTitleAction: ServerFormAction;
};

function getErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return "Failed to update subject";
}

function TaskNumberTrail({
    taskId,
    parentTask,
}: {
    taskId: number;
    parentTask?: {
        id: number;
        title: string;
    } | null;
}) {
    return (
        <div className="flex shrink-0 items-baseline gap-2 text-2xl font-semibold">
            {parentTask ? (
                <>
                    <Link
                        href={`/tasks/${parentTask.id}`}
                        className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                        title={parentTask.title}
                    >
                        №{parentTask.id}
                    </Link>

                    <span className="text-muted-foreground">&gt;</span>
                </>
            ) : null}

            <span className="text-muted-foreground">№{taskId}</span>
        </div>
    );
}

export function TaskHeader({
    taskId,
    title,
    parentTask,
    updateTitleAction,
}: TaskHeaderProps) {
    const router = useRouter();

    const [isEditing, setIsEditing] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    async function handleSubmit(formData: FormData) {
        setIsSubmitting(true);
        setErrorMessage(null);

        try {
            await updateTitleAction(formData);
            setIsEditing(false);
            router.refresh();
        } catch (error) {
            setErrorMessage(getErrorMessage(error));
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <section className="rounded-xl border bg-card px-3 py-3">
            {isEditing ? (
                <form
                    action={handleSubmit}
                    className="space-y-2"
                    onKeyDown={(event) => {
                        if (isAltEnterSubmit(event)) {
                            event.preventDefault();
                            event.currentTarget.requestSubmit();
                        }
                    }}
                >
                    <div className="flex items-center gap-3">
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 shrink-0"
                            asChild
                            aria-label="Back to tasks"
                            title="Back to tasks"
                        >
                            <Link href="/tasks">
                                <ArrowLeft className="h-4 w-4" />
                            </Link>
                        </Button>

                        <TaskNumberTrail taskId={taskId} parentTask={parentTask} />

                        <input
                            name="title"
                            defaultValue={title}
                            disabled={isSubmitting}
                            autoFocus
                            required
                            className="min-w-0 flex-1 rounded-md border bg-background px-3 py-1.5 text-2xl font-semibold tracking-tight outline-none focus:ring-2 focus:ring-ring"
                        />

                        <Button
                            type="submit"
                            size="icon"
                            className="h-8 w-8 shrink-0"
                            disabled={isSubmitting}
                            aria-label="Save subject"
                            title="Save subject"
                        >
                            <Check className="h-4 w-4" />
                        </Button>

                        <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="h-8 w-8 shrink-0"
                            disabled={isSubmitting}
                            onClick={() => {
                                setIsEditing(false);
                                setErrorMessage(null);
                            }}
                            aria-label="Cancel subject edit"
                            title="Cancel subject edit"
                        >
                            <X className="h-4 w-4" />
                        </Button>
                    </div>

                    {errorMessage ? (
                        <p className="pl-11 text-sm text-destructive">
                            {errorMessage}
                        </p>
                    ) : null}
                </form>
            ) : (
                <div className="group flex items-center gap-3">
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        asChild
                        aria-label="Back to tasks"
                        title="Back to tasks"
                    >
                        <Link href="/tasks">
                            <ArrowLeft className="h-4 w-4" />
                        </Link>
                    </Button>

                    <div
                        role="button"
                        tabIndex={0}
                        className="min-w-0 flex-1 select-text text-left"
                        onDoubleClick={() => setIsEditing(true)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") {
                                setIsEditing(true);
                            }
                        }}
                        title="Double click to edit subject"
                    >
                        <div className="flex min-w-0 items-baseline gap-3">
                            <TaskNumberTrail taskId={taskId} parentTask={parentTask} />

                            <h1 className="truncate text-2xl font-semibold tracking-tight">
                                {title}
                            </h1>
                        </div>
                    </div>

                    <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                        onClick={() => setIsEditing(true)}
                        aria-label="Edit subject"
                        title="Edit subject"
                    >
                        <Pencil className="h-4 w-4" />
                    </Button>
                </div>
            )}
        </section>
    );
}