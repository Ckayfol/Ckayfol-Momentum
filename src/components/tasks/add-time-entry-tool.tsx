"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeDollarSign, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { isAltEnterSubmit } from "@/lib/keyboard-submit";
import { DateField } from "@/components/ui/date-field";
import type { DateDisplayFormat } from "@/lib/date-format";

type AddTimeEntryToolProps = {
    action: (formData: FormData) => void | Promise<void>;
    dateDisplayFormat: DateDisplayFormat;
};

function getTodayIsoDate(): string {
    return new Date().toISOString().slice(0, 10);
}

function getErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return "Failed to add time entry";
}

export function AddTimeEntryTool({
    action,
    dateDisplayFormat,
}: AddTimeEntryToolProps) {
    const router = useRouter();

    const [isOpen, setIsOpen] = useState(false);
    const [isBillable, setIsBillable] = useState(true);
    const [formKey, setFormKey] = useState(0);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    async function handleSubmit(formData: FormData) {
        setIsSubmitting(true);
        setErrorMessage(null);

        formData.set("billable", isBillable ? "true" : "false");

        try {
            await action(formData);

            setFormKey((current) => current + 1);
            setIsOpen(false);
            setIsBillable(true);
            router.refresh();
        } catch (error) {
            setErrorMessage(getErrorMessage(error));
        } finally {
            setIsSubmitting(false);
        }
    }

    if (!isOpen) {
        return (
            <Button
                type="button"
                variant="outline"
                className="w-full justify-between"
                onClick={() => setIsOpen(true)}
            >
                <span>Add time entry</span>
                <Plus className="h-4 w-4" />
            </Button>
        );
    }

    return (
        <div className="rounded-lg border bg-background p-3">
            <form
                key={formKey}
                action={handleSubmit}
                className="space-y-4"
                onKeyDown={(event) => {
                    if (isAltEnterSubmit(event)) {
                        event.preventDefault();
                        event.currentTarget.requestSubmit();
                    }
                }}
            >
                <div className="flex items-center justify-between gap-3">
                    <div>
                        <div className="font-medium">Add time</div>
                    </div>

                    <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={() => {
                            setIsOpen(false);
                            setErrorMessage(null);
                        }}
                        aria-label="Close add time form"
                    >
                        <X className="h-4 w-4" />
                    </Button>
                </div>

                <input
                    type="hidden"
                    name="billable"
                    value={isBillable ? "true" : "false"}
                />

                <div className="grid grid-cols-[minmax(0,1fr)_120px_40px] gap-2">
                    <DateField
                        name="date"
                        defaultValue={getTodayIsoDate()}
                        displayFormat={dateDisplayFormat}
                        required
                    />

                    <Input
                        name="durationHours"
                        inputMode="decimal"
                        placeholder="1.35"
                        required
                    />

                    <Button
                        type="button"
                        size="icon"
                        variant={isBillable ? "default" : "outline"}
                        title={isBillable ? "Billable" : "Non-billable"}
                        aria-label={isBillable ? "Billable" : "Non-billable"}
                        onClick={() => setIsBillable((current) => !current)}
                        className={isBillable ? "" : "text-muted-foreground"}
                    >
                        <BadgeDollarSign
                            className={[
                                "h-4 w-4",
                                isBillable ? "" : "opacity-50",
                            ].join(" ")}
                        />
                    </Button>
                </div>

                <Textarea
                    name="description"
                    placeholder="What did you work on?"
                    required
                    rows={3}
                />

                {errorMessage ? (
                    <p className="text-sm text-destructive">{errorMessage}</p>
                ) : null}

                <div className="flex justify-end gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                            setIsOpen(false);
                            setErrorMessage(null);
                        }}
                    >
                        Cancel
                    </Button>

                    <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? "Adding..." : "Add"}
                    </Button>
                </div>
            </form>
        </div>
    );
}