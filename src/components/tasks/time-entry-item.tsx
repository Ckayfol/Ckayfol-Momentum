"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeDollarSign, Check, Pencil, Trash2, X } from "lucide-react";
import { formatHoursX100 } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DateField } from "@/components/ui/date-field";
import { formatIsoDate, type DateDisplayFormat } from "@/lib/date-format";

type TimeEntryItemProps = {
    entry: {
        id: number;
        date: string;
        durationHoursX100: number;
        billable: boolean;
        description: string;
    };
    updateAction: (formData: FormData) => void | Promise<void>;
    deleteAction: () => void | Promise<void>;
    dateDisplayFormat: DateDisplayFormat;
};

function BillableIcon({ billable }: { billable: boolean }) {
    return (
        <span
            className={[
                "relative inline-flex h-7 w-7 items-center justify-center rounded-md border bg-muted/20",
                billable
                    ? "border-border text-foreground"
                    : "border-border text-muted-foreground",
            ].join(" ")}
            title={billable ? "Billable" : "Non-billable"}
            aria-label={billable ? "Billable" : "Non-billable"}
        >
            <BadgeDollarSign className="h-4 w-4" />

            {!billable ? (
                <span className="absolute h-0.5 w-5 rotate-[-35deg] rounded-full bg-destructive" />
            ) : null}
        </span>
    );
}

export function TimeEntryItem({
    entry,
    updateAction,
    deleteAction,
    dateDisplayFormat,
}: TimeEntryItemProps) {
    const router = useRouter();
    const formRef = useRef<HTMLFormElement | null>(null);

    const [isEditing, setIsEditing] = useState(false);

    const [date, setDate] = useState(entry.date);
    const [duration, setDuration] = useState(
        String(entry.durationHoursX100 / 100).replace(/\.00$/, "")
    );
    const [billable, setBillable] = useState(entry.billable);
    const [description, setDescription] = useState(entry.description);

    async function handleSave(formData: FormData) {
        formData.set("date", date);
        formData.set("durationHours", duration);
        formData.set("billable", billable ? "true" : "false");
        formData.set("description", description);

        await updateAction(formData);

        setIsEditing(false);
        router.refresh();
    }

    async function handleDelete() {
        await deleteAction();
        router.refresh();
    }

    function handleShiftEnterSubmit(
        event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>
    ) {
        if (event.key === "Enter" && event.shiftKey) {
            event.preventDefault();
            formRef.current?.requestSubmit();
        }
    }

    if (isEditing) {
        return (
            <form
                ref={formRef}
                action={handleSave}
                className="group relative rounded-lg border bg-background p-3"
            >
                <div className="absolute right-2 top-2 z-20 flex items-center gap-1">
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-md"
                        onClick={() => {
                            setDate(entry.date);
                            setDuration(String(entry.durationHoursX100 / 100).replace(/\.00$/, ""));
                            setBillable(entry.billable);
                            setDescription(entry.description);
                            setIsEditing(false);
                        }}
                        aria-label="Cancel"
                        title="Cancel"
                    >
                        <X className="h-4 w-4" />
                    </Button>

                    <Button
                        type="submit"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-md"
                        aria-label="Save"
                        title="Save"
                    >
                        <Check className="h-4 w-4" />
                    </Button>

                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-md text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={handleDelete}
                        aria-label="Delete time entry"
                        title="Delete time entry"
                    >
                        <Trash2 className="h-4 w-4" />
                    </Button>
                </div>

                <div className="mb-3 flex flex-wrap items-center gap-2 pr-28">
                    <DateField
                        name="timeEntryDate"
                        value={date}
                        onChange={setDate}
                        displayFormat={dateDisplayFormat}
                        className="h-9 w-41.25"
                    />

                    <Input
                        type="text"
                        inputMode="decimal"
                        value={duration}
                        onChange={(event) => setDuration(event.target.value)}
                        onKeyDown={handleShiftEnterSubmit}
                        placeholder="1.5"
                        className="h-9 w-25"
                    />

                    <Button
                        type="button"
                        variant="ghost"
                        className="h-9 w-9 p-0"
                        onClick={() => setBillable((prev) => !prev)}
                        aria-label={billable ? "Set non-billable" : "Set billable"}
                        title={billable ? "Set non-billable" : "Set billable"}
                    >
                        <BillableIcon billable={billable} />
                    </Button>
                </div>

                <Textarea
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    onKeyDown={handleShiftEnterSubmit}
                    rows={2}
                    placeholder="What did you work on?"
                    className="min-h-19 resize-none"
                />
            </form>
        );
    }

    return (
        <div
            className="group relative rounded-lg border bg-background p-3"
            onDoubleClick={() => setIsEditing(true)}
        >
            <div className="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-md"
                    onClick={() => setIsEditing(true)}
                    aria-label="Edit time entry"
                    title="Edit time entry"
                >
                    <Pencil className="h-4 w-4" />
                </Button>

                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-md text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={handleDelete}
                    aria-label="Delete time entry"
                    title="Delete time entry"
                >
                    <Trash2 className="h-4 w-4" />
                </Button>
            </div>

            <div className="mb-2 flex items-center pr-24 text-sm">
                <span className="mr-8 font-medium">
                    {formatIsoDate(date, dateDisplayFormat)}
                </span>

                <span className="font-semibold">
                    {formatHoursX100(entry.durationHoursX100)}
                </span>

                <span className="ml-2">
                    <BillableIcon billable={billable} />
                </span>
            </div>

            <div className="text-sm text-muted-foreground whitespace-pre-wrap">
                {description || "No description"}
            </div>
        </div>
    );
}