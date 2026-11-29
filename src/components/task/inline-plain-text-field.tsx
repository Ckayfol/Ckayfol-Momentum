"use client";

import { useState } from "react";
import { Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type InlinePlainTextFieldProps = {
    name: string;
    value: string;
    emptyText: string;
    action: (formData: FormData) => void | Promise<void>;
};

export function InlinePlainTextField({
    name,
    value,
    emptyText,
    action,
}: InlinePlainTextFieldProps) {
    const [isEditing, setIsEditing] = useState(false);

    if (isEditing) {
        return (
            <form action={action} className="space-y-2">
                <Textarea name={name} defaultValue={value} rows={3} />

                <div className="flex justify-end gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setIsEditing(false)}
                    >
                        <X className="mr-2 h-4 w-4" />
                        Cancel
                    </Button>

                    <Button type="submit" size="sm">
                        Save
                    </Button>
                </div>
            </form>
        );
    }

    return (
        <div
            className="group relative rounded-md border border-transparent p-2 pr-10 transition-colors hover:border-border hover:bg-muted/20"
            onDoubleClick={() => setIsEditing(true)}
        >
            <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-1 top-1 h-7 w-7 opacity-0 transition-opacity group-hover:opacity-100"
                onClick={() => setIsEditing(true)}
                aria-label="Edit"
            >
                <Pencil className="h-4 w-4" />
            </Button>

            {value ? (
                <div className="whitespace-pre-wrap text-sm text-muted-foreground">
                    {value}
                </div>
            ) : (
                <div className="text-sm text-muted-foreground">{emptyText}</div>
            )}
        </div>
    );
}