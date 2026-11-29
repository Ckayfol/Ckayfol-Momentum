"use client";

import { useRef, useState, type ReactNode } from "react";
import { Check, Pencil, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { isAltEnterSubmit } from "@/lib/keyboard-submit";

type InlinePlainTextFieldProps = {
    name: string;
    value: string;
    emptyText: string;
    action: (formData: FormData) => void | Promise<void>;
    toolbarActions?: ReactNode;
};

function getErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return "Failed to save changes";
}

export function InlinePlainTextField({
    name,
    value,
    emptyText,
    action,
    toolbarActions,
}: InlinePlainTextFieldProps) {
    const router = useRouter();
    const formRef = useRef<HTMLFormElement | null>(null);

    const [localSavedValue, setLocalSavedValue] = useState<{
        baseValue: string;
        value: string;
    } | null>(null);

    const currentValue =
        localSavedValue && localSavedValue.baseValue === value
            ? localSavedValue.value
            : value;

    const [isEditing, setIsEditing] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    async function handleSave(formData: FormData) {
        const nextValue = String(formData.get(name) || "");

        setIsSaving(true);
        setErrorMessage(null);

        try {
            await action(formData);

            setLocalSavedValue({
                baseValue: value,
                value: nextValue,
            });

            setIsEditing(false);
            router.refresh();
        } catch (error) {
            setErrorMessage(getErrorMessage(error));
        } finally {
            setIsSaving(false);
        }
    }

    function cancelEditing() {
        setErrorMessage(null);
        setIsEditing(false);
    }

    function startEditingFromMouse(event: React.MouseEvent<HTMLDivElement>) {
        if (event.detail < 2) return;

        event.preventDefault();
        event.stopPropagation();

        setIsEditing(true);
    }

    if (isEditing) {
        return (
            <div className="relative">
                <div className="absolute right-2 top-2 z-20 flex items-center gap-1">
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-md border bg-card/95 shadow-sm backdrop-blur hover:bg-muted"
                        disabled={isSaving}
                        onClick={cancelEditing}
                        aria-label="Cancel editing"
                        title="Cancel editing"
                    >
                        <X className="h-4 w-4" />
                    </Button>

                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-md border bg-card/95 shadow-sm backdrop-blur hover:bg-muted"
                        disabled={isSaving}
                        onClick={() => {
                            formRef.current?.requestSubmit();
                        }}
                        aria-label="Save changes"
                        title="Save changes"
                    >
                        <Check className="h-4 w-4" />
                    </Button>

                    {toolbarActions}
                </div>

                <form
                    ref={formRef}
                    action={handleSave}
                    className="space-y-2"
                    onKeyDown={(event) => {
                        if (isAltEnterSubmit(event)) {
                            event.preventDefault();
                            event.currentTarget.requestSubmit();
                        }
                    }}
                >
                    <Textarea
                        name={name}
                        defaultValue={currentValue}
                        rows={3}
                        autoFocus
                        className="min-h-24 pr-24"
                        disabled={isSaving}
                    />

                    {errorMessage ? (
                        <p className="text-sm text-destructive">
                            {errorMessage}
                        </p>
                    ) : null}
                </form>
            </div>
        );
    }

    return (
        <div
            className="group relative rounded-md border border-transparent p-2 pr-20 transition-colors hover:border-border hover:bg-muted/20"
            onMouseDown={startEditingFromMouse}
            onDoubleClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
            }}
        >
            <div className="absolute right-1 top-1 z-10 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onMouseDown={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                    }}
                    onClick={() => {
                        setErrorMessage(null);
                        setIsEditing(true);
                    }}
                    aria-label="Edit"
                    title="Edit"
                >
                    <Pencil className="h-4 w-4" />
                </Button>

                {toolbarActions}
            </div>

            {currentValue ? (
                <div className="whitespace-pre-wrap text-sm text-muted-foreground">
                    {currentValue}
                </div>
            ) : (
                <div className="text-sm text-muted-foreground">{emptyText}</div>
            )}
        </div>
    );
}