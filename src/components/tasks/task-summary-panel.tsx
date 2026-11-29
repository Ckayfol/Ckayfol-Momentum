"use client";

import { useRef, useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { DEFAULT_TASK_ASSIGNEE } from "@/lib/task-assignee";
import { formatHoursX100 } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { formatIsoDate, type DateDisplayFormat } from "@/lib/date-format";
import {
    CreatableCombobox,
    CreatableTagInput,
} from "@/components/tasks/creatable-choice-fields";

type ServerFormAction = (formData: FormData) => void | Promise<void>;

type Choice = {
    id: number;
    name: string;
};

type TaskSummaryPanelProps = {
    task: {
        id: number;
        status: string;
        priority: string;
        clientId: number | null;
        projectId: number | null;
        subprojectId: number | null;
        assignedTo: string;
        deadline: string | null;
        etaHoursX100: number;
    };
    dateDisplayFormat: DateDisplayFormat;
    clientName: string;
    projectName: string;
    subprojectName: string;
    tagNames: string[];
    clients: Choice[];
    projects: Choice[];
    subprojects: Choice[];
    tags: Choice[];
    billableHoursX100: number;
    totalHoursX100: number;
    updateSummaryAction: ServerFormAction;
};

function getEtaInputValue(value: number): string {
    if (!value) return "";

    const hours = Math.floor(value / 100);
    const fraction = value % 100;

    if (fraction === 0) return String(hours);
    if (fraction % 10 === 0) return `${hours}.${fraction / 10}`;

    return `${hours}.${String(fraction).padStart(2, "0")}`;
}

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
    return "Failed to update task summary";
}

export function TaskSummaryPanel({
    task,
    clientName,
    projectName,
    subprojectName,
    tagNames,
    clients,
    projects,
    subprojects,
    tags,
    billableHoursX100,
    totalHoursX100,
    dateDisplayFormat,
    updateSummaryAction,
}: TaskSummaryPanelProps) {
    const router = useRouter();
    const formRef = useRef<HTMLFormElement | null>(null);

    const [isEditing, setIsEditing] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    async function handleSubmit(formData: FormData) {
        setIsSubmitting(true);
        setErrorMessage(null);

        try {
            await updateSummaryAction(formData);
            setIsEditing(false);
            router.refresh();
        } catch (error) {
            setErrorMessage(getErrorMessage(error));
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <Card className="relative">
            {isEditing ? (
                <div className="absolute right-3 top-3 z-20 flex items-center gap-1">
                    <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 rounded-md border bg-card/95 shadow-sm"
                        disabled={isSubmitting}
                        onClick={() => {
                            formRef.current?.requestSubmit();
                        }}
                        aria-label="Save task summary"
                        title="Save task summary"
                    >
                        <Check className="h-4 w-4" />
                    </Button>

                    <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 rounded-md border bg-card/95 shadow-sm"
                        disabled={isSubmitting}
                        onClick={() => {
                            setIsEditing(false);
                            setErrorMessage(null);
                        }}
                        aria-label="Cancel editing"
                        title="Cancel editing"
                    >
                        <X className="h-4 w-4" />
                    </Button>
                </div>
            ) : (
                <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="absolute right-3 top-3 z-20 h-7 w-7 rounded-md border bg-card/95 shadow-sm"
                    onClick={() => {
                        setIsEditing(true);
                        setErrorMessage(null);
                    }}
                    aria-label="Edit task summary"
                    title="Edit task summary"
                >
                    <Pencil className="h-4 w-4" />
                </Button>
            )}

            <CardContent className="space-y-3 px-4 pb-0 pt-3 pr-11">
                {errorMessage ? (
                    <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-sm text-destructive">
                        {errorMessage}
                    </p>
                ) : null}

                {isEditing ? (
                    <form
                        ref={formRef}
                        action={handleSubmit}
                        className="space-y-4"
                    >
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <label className="text-xs text-muted-foreground">
                                    Status
                                </label>

                                <select
                                    name="status"
                                    defaultValue={task.status}
                                    disabled={isSubmitting}
                                    className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                                >
                                    <option value="todo">Todo</option>
                                    <option value="in_progress">In progress</option>
                                    <option value="done">Done</option>
                                    <option value="archived">Archived</option>
                                </select>
                            </div>

                            <div className="space-y-1">
                                <label className="text-xs text-muted-foreground">
                                    Priority
                                </label>

                                <select
                                    name="priority"
                                    defaultValue={task.priority}
                                    disabled={isSubmitting}
                                    className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                                >
                                    <option value="low">Low</option>
                                    <option value="normal">Normal</option>
                                    <option value="high">High</option>
                                    <option value="urgent">Urgent</option>
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <CreatableCombobox
                                name="clientName"
                                label="Client"
                                value={clientName}
                                options={clients}
                                placeholder="Search or create client"
                                disabled={isSubmitting}
                            />

                            <div className="space-y-1">
                                <label className="text-xs text-muted-foreground">
                                    Assigned to
                                </label>

                                <Input
                                    name="assignedTo"
                                    defaultValue={task.assignedTo || DEFAULT_TASK_ASSIGNEE}
                                    disabled
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <CreatableCombobox
                                name="projectName"
                                label="Project"
                                value={projectName}
                                options={projects}
                                placeholder="Search or create project"
                                disabled={isSubmitting}
                            />

                            <CreatableCombobox
                                name="subprojectName"
                                label="Subproject"
                                value={subprojectName}
                                options={subprojects}
                                placeholder="Search or create subproject"
                                disabled={isSubmitting}
                            />
                        </div>

                        <CreatableTagInput
                            name="tagNames"
                            label="Tags"
                            values={tagNames}
                            options={tags}
                            placeholder="Search or create tag"
                            disabled={isSubmitting}
                        />

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <label className="text-xs text-muted-foreground">
                                    Deadline
                                </label>

                                <DateField
                                    name="deadline"
                                    defaultValue={task.deadline || ""}
                                    displayFormat={dateDisplayFormat}
                                    disabled={isSubmitting}
                                />
                            </div>

                            <div className="space-y-1">
                                <label className="text-xs text-muted-foreground">
                                    ETA, hours
                                </label>

                                <Input
                                    name="etaHours"
                                    inputMode="decimal"
                                    defaultValue={getEtaInputValue(task.etaHoursX100)}
                                    placeholder="1.5"
                                    disabled={isSubmitting}
                                />
                            </div>
                        </div>
                    </form>
                ) : (
                    <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                            <div>
                                <div className="text-xs text-muted-foreground">
                                    Status
                                </div>
                                <div className="font-medium">
                                    {getStatusLabel(task.status)}
                                </div>
                            </div>

                            <div>
                                <div className="text-xs text-muted-foreground">
                                    Priority
                                </div>
                                <div className="font-medium">
                                    {getPriorityLabel(task.priority)}
                                </div>
                            </div>

                            <div>
                                <div className="text-xs text-muted-foreground">
                                    Client
                                </div>
                                <div className="font-medium">
                                    {clientName || "No client"}
                                </div>
                            </div>

                            <div>
                                <div className="text-xs text-muted-foreground">
                                    Assigned to
                                </div>
                                <div className="font-medium">
                                    {task.assignedTo || DEFAULT_TASK_ASSIGNEE}
                                </div>
                            </div>

                            <div>
                                <div className="text-xs text-muted-foreground">
                                    Project
                                </div>
                                <div className="font-medium">
                                    {projectName || "No project"}
                                </div>
                            </div>

                            <div>
                                <div className="text-xs text-muted-foreground">
                                    Subproject
                                </div>
                                <div className="font-medium">
                                    {subprojectName || "No subproject"}
                                </div>
                            </div>
                        </div>

                        <div>
                            <div className="text-xs text-muted-foreground">Tags</div>

                            {tagNames.length === 0 ? (
                                <div className="text-sm font-medium">No tags</div>
                            ) : (
                                <div className="mt-1 flex flex-wrap gap-1.5">
                                    {tagNames.map((tagName) => (
                                        <span
                                            key={tagName}
                                            className="rounded-full border bg-muted/30 px-2 py-0.5 text-xs"
                                        >
                                            {tagName}
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-sm">
                            <div>
                                <div className="text-xs text-muted-foreground">
                                    Deadline
                                </div>
                                <div className="font-medium">
                                    {task.deadline
                                        ? formatIsoDate(task.deadline, dateDisplayFormat)
                                        : "No deadline"}
                                </div>
                            </div>

                            <div>
                                <div className="text-xs text-muted-foreground">
                                    ETA
                                </div>
                                <div className="font-medium">
                                    {task.etaHoursX100
                                        ? formatHoursX100(task.etaHoursX100)
                                        : "No ETA"}
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-sm">
                            <div className="rounded-lg border bg-muted/20 p-3">
                                <div className="text-xs text-muted-foreground">
                                    Billable time
                                </div>
                                <div className="mt-1 font-semibold">
                                    {formatHoursX100(billableHoursX100)}
                                </div>
                            </div>

                            <div className="rounded-lg border bg-muted/20 p-3">
                                <div className="text-xs text-muted-foreground">
                                    Total time
                                </div>
                                <div className="mt-1 font-semibold">
                                    {formatHoursX100(totalHoursX100)}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
