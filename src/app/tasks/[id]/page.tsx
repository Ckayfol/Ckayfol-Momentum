import {
    createChildTask,
    addComment,
    addTimeEntry,
    deleteAttachment,
    deleteComment,
    deleteTimeEntry,
    replaceAttachment,
    updateAttachmentDescription,
    updateComment,
    updateTaskDescription,
    updateTimeEntry,
    updateTaskSummary,
    updateTaskTitle,
} from "../actions";
import { notFound } from "next/navigation";
import { desc, eq, sql, asc } from "drizzle-orm";
import { ChildTasksPanel } from "@/components/tasks/child-tasks-panel";
import { ChevronDown, Trash2 } from "lucide-react";
import { db } from "@/db/client";
import { getDateDisplayFormat } from "@/lib/settings";
import { formatDateTimeForDisplay } from "@/lib/date-format";
import {
    attachments,
    clients,
    comments,
    projects,
    subprojects,
    tags,
    taskTags,
    tasks,
    timeEntries,
} from "@/db/schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AddTimeEntryTool } from "@/components/tasks/add-time-entry-tool";
import { AttachmentManagementItem } from "@/components/attachments/attachment-management-item";
import { GlobalAttachmentDropzone } from "@/components/attachments/global-attachment-dropzone";
import { InlineRichTextField } from "@/components/attachments/inline-rich-text-field";
import { TimeEntryItem } from "@/components/tasks/time-entry-item";
import { ExpandableContentFrame } from "@/components/tasks/expandable-content-frame";
import { AddCommentForm } from "@/components/tasks/add-comment-form";
import { TaskHeader } from "@/components/tasks/task-header";
import { TaskSummaryPanel } from "@/components/tasks/task-summary-panel";

type TaskDetailPageProps = {
    params: Promise<{
        id: string;
    }>;
    searchParams: Promise<{
        edit?: string;
    }>;
};

export default async function TaskDetailPage({
    params,
    searchParams,
}: TaskDetailPageProps) {
    const { id } = await params;
    const { edit } = await searchParams;
    const taskId = Number(id);

    if (!Number.isInteger(taskId)) {
        notFound();
    }

    const rows = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
    const task = rows[0];

    if (!task) {
        notFound();
    }

    const dateDisplayFormat = await getDateDisplayFormat();

    const totals = await db
        .select({
            billableTotal: sql<number>`coalesce(sum(case when ${timeEntries.billable} = 1 then ${timeEntries.durationHoursX100} else 0 end), 0)`,
            total: sql<number>`coalesce(sum(${timeEntries.durationHoursX100}), 0)`,
        })
        .from(timeEntries)
        .where(eq(timeEntries.taskId, task.id));

    const billableHoursX100 = Number(totals[0]?.billableTotal || 0);
    const totalHoursX100 = Number(totals[0]?.total || 0);

    const entries = await db
        .select()
        .from(timeEntries)
        .where(eq(timeEntries.taskId, task.id))
        .orderBy(desc(timeEntries.date), desc(timeEntries.createdAt));

    const taskComments = await db
        .select()
        .from(comments)
        .where(eq(comments.taskId, task.id))
        .orderBy(desc(comments.createdAt));

    const taskAttachments = await db
        .select()
        .from(attachments)
        .where(eq(attachments.taskId, task.id))
        .orderBy(desc(attachments.createdAt));

    const childTasks = await db
        .select({
            id: tasks.id,
            title: tasks.title,
            status: tasks.status,
            priority: tasks.priority,
            etaHoursX100: tasks.etaHoursX100,
            sortOrder: tasks.sortOrder,
            childCount: sql<number>`(
            select count(*)
            from tasks as child_tasks
            where child_tasks.parent_task_id = ${tasks.id}
        )`,
        })
        .from(tasks)
        .where(eq(tasks.parentTaskId, task.id))
        .orderBy(asc(tasks.sortOrder), desc(tasks.createdAt));

    const parentTaskRows = task.parentTaskId
        ? await db
            .select({
                id: tasks.id,
                title: tasks.title,
            })
            .from(tasks)
            .where(eq(tasks.id, task.parentTaskId))
            .limit(1)
        : [];

    const parentTask = parentTaskRows[0] || null;

    const allClients = await db
        .select({
            id: clients.id,
            name: clients.name,
        })
        .from(clients)
        .orderBy(clients.name);

    const allProjects = await db
        .select({
            id: projects.id,
            name: projects.name,
        })
        .from(projects)
        .orderBy(projects.name);

    const allSubprojects = await db
        .select({
            id: subprojects.id,
            name: subprojects.name,
        })
        .from(subprojects)
        .orderBy(subprojects.name);

    const allTags = await db
        .select({
            id: tags.id,
            name: tags.name,
        })
        .from(tags)
        .orderBy(tags.name);

    const selectedClient = task.clientId
        ? await db
            .select({
                id: clients.id,
                name: clients.name,
            })
            .from(clients)
            .where(eq(clients.id, task.clientId))
            .limit(1)
        : [];

    const selectedProject = task.projectId
        ? await db
            .select({
                id: projects.id,
                name: projects.name,
            })
            .from(projects)
            .where(eq(projects.id, task.projectId))
            .limit(1)
        : [];

    const selectedSubproject = task.subprojectId
        ? await db
            .select({
                id: subprojects.id,
                name: subprojects.name,
            })
            .from(subprojects)
            .where(eq(subprojects.id, task.subprojectId))
            .limit(1)
        : [];

    const selectedTags = await db
        .select({
            id: tags.id,
            name: tags.name,
        })
        .from(taskTags)
        .innerJoin(tags, eq(taskTags.tagId, tags.id))
        .where(eq(taskTags.taskId, task.id))
        .orderBy(tags.name);

    return (
        <div className="space-y-3">
            <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_390px]">
                <TaskHeader
                    taskId={task.id}
                    title={task.title}
                    parentTask={parentTask}
                    updateTitleAction={updateTaskTitle.bind(null, task.id)}
                />

                <ChildTasksPanel
                    childTasks={childTasks.map((childTask) => ({
                        ...childTask,
                        childCount: Number(childTask.childCount || 0),
                    }))}
                    createChildTaskAction={createChildTask.bind(null, task.id)}
                />
            </div>

            <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_390px]">
                <main className="min-w-0 space-y-3">
                    <Card className="py-0">
                        <CardContent className="space-y-0 px-0 pb-0 pt-0">
                            <ExpandableContentFrame
                                collapsedMaxHeight={488}
                                expandLabel="Expand description"
                                collapseLabel="Collapse description"
                                contentClassName="ckayfol-description-frame ckayfol-description-stable-frame"
                                headerClassName="border-b px-3"
                                headerWithActionClassName="min-h-10 py-0"
                                headerWithoutActionClassName="min-h-9 py-1"
                                headerContent={
                                    <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                        Description
                                    </div>
                                }
                            >
                                <InlineRichTextField
                                    taskId={task.id}
                                    name="descriptionContentJson"
                                    value={
                                        task.descriptionContentJson ||
                                        task.descriptionMarkdown
                                    }
                                    placeholder="Describe the task, context, requirements, investigation notes..."
                                    emptyText="No description yet."
                                    startEditing={edit === "description"}
                                    action={updateTaskDescription.bind(null, task.id)}
                                    readOnlyActionsTopClassName="top-3"
                                />
                            </ExpandableContentFrame>
                        </CardContent>
                    </Card>

                    <section>
                        <Card className="py-0">
                            <CardContent className="space-y-2 px-0 pb-2 pt-0">
                                <div className="flex items-center justify-between gap-3 px-3 leading-none">
                                    <div className="pt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                        Work Notes
                                    </div>

                                    {taskComments.length > 0 ? (
                                        <div className="pt-3 text-xs text-muted-foreground">
                                            {`${taskComments.length} comment${taskComments.length === 1 ? "" : "s"
                                                }`}
                                        </div>
                                    ) : null}
                                </div>

                                <AddCommentForm
                                    taskId={task.id}
                                    action={addComment.bind(null, task.id)}
                                />

                                {taskComments.length > 0 ? (
                                    <div className="border-t" />
                                ) : null}

                                {taskComments.length > 0 ? (
                                    <div className="space-y-3">
                                        {taskComments.map((comment) => {
                                            const deleteCommentFormId = `delete-comment-${comment.id}`;

                                            const deleteCommentButton = (
                                                <Button
                                                    key={`delete-comment-button-${comment.id}`}
                                                    type="submit"
                                                    form={deleteCommentFormId}
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-8 w-8 rounded-md border bg-card/95 text-destructive shadow-sm backdrop-blur hover:bg-destructive/10 hover:text-destructive"
                                                    aria-label="Delete comment"
                                                    title="Delete comment"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            );

                                            return (
                                                <div key={comment.id} className="group/comment px-2">
                                                    <form
                                                        id={deleteCommentFormId}
                                                        action={deleteComment.bind(null, task.id, comment.id)}
                                                        className="hidden"
                                                    />

                                                    <div className="overflow-hidden rounded-lg border bg-background">
                                                        <ExpandableContentFrame
                                                            collapsedMaxHeight={350}
                                                            expandLabel="Expand comment"
                                                            collapseLabel="Collapse comment"
                                                            contentClassName="ckayfol-comment-edit-frame"
                                                            headerClassName="border-b px-3"
                                                            headerWithActionClassName="min-h-9 py-1"
                                                            headerWithoutActionClassName="min-h-8 py-1"
                                                            headerContent={
                                                                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                                                    <span>
                                                                        Created:{" "}
                                                                        {formatDateTimeForDisplay(
                                                                            comment.createdAt,
                                                                            dateDisplayFormat
                                                                        )}
                                                                    </span>

                                                                    {comment.updatedAt !== comment.createdAt ? (
                                                                        <span>
                                                                            Updated:{" "}
                                                                            {formatDateTimeForDisplay(
                                                                                comment.updatedAt,
                                                                                dateDisplayFormat
                                                                            )}
                                                                        </span>
                                                                    ) : null}
                                                                </div>
                                                            }
                                                        >
                                                            <InlineRichTextField
                                                                taskId={task.id}
                                                                name="bodyContentJson"
                                                                value={comment.bodyContentJson || comment.bodyMarkdown}
                                                                placeholder="Edit comment..."
                                                                emptyText="Empty comment"
                                                                action={updateComment.bind(null, task.id, comment.id)}
                                                                readOnlyToolbarActions={deleteCommentButton}
                                                                readOnlyClassName="min-h-9"
                                                            />
                                                        </ExpandableContentFrame>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : null}
                            </CardContent>
                        </Card>
                    </section>
                </main>

                <aside className="min-w-0 space-y-3 xl:sticky xl:top-3 xl:self-start">
                    <TaskSummaryPanel
                        task={{
                            id: task.id,
                            status: task.status,
                            priority: task.priority,
                            clientId: task.clientId,
                            projectId: task.projectId,
                            subprojectId: task.subprojectId,
                            assignedTo: task.assignedTo,
                            deadline: task.deadline,
                            etaHoursX100: task.etaHoursX100,
                        }}
                        clientName={selectedClient[0]?.name || ""}
                        projectName={selectedProject[0]?.name || ""}
                        subprojectName={selectedSubproject[0]?.name || ""}
                        tagNames={selectedTags.map((tag) => tag.name)}
                        clients={allClients}
                        projects={allProjects}
                        subprojects={allSubprojects}
                        tags={allTags}
                        dateDisplayFormat={dateDisplayFormat}
                        billableHoursX100={billableHoursX100}
                        totalHoursX100={totalHoursX100}
                        updateSummaryAction={updateTaskSummary.bind(null, task.id)}
                    />

                    <Card>
                        <CardContent className="p-0">
                            <details className="group" open={entries.length > 0}>
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 pb-0 pt-0 group-open:pb-3">
                                    <div>
                                        <div className="font-medium">Time entries</div>

                                        <div className="text-xs text-muted-foreground">
                                            {entries.length === 0
                                                ? "No entries"
                                                : `${entries.length} entr${entries.length === 1 ? "y" : "ies"
                                                }`}
                                        </div>
                                    </div>

                                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                                </summary>

                                <div className="space-y-3 border-t px-4 pb-0 pt-3">
                                    <AddTimeEntryTool
                                        action={addTimeEntry.bind(null, task.id)}
                                        dateDisplayFormat={dateDisplayFormat}
                                    />

                                    {entries.length > 0 ? (
                                        <div className="space-y-2">
                                            {entries.map((entry) => (
                                                <TimeEntryItem
                                                    key={entry.id}
                                                    entry={entry}
                                                    updateAction={updateTimeEntry.bind(
                                                        null,
                                                        task.id,
                                                        entry.id
                                                    )}
                                                    deleteAction={deleteTimeEntry.bind(
                                                        null,
                                                        task.id,
                                                        entry.id
                                                    )}
                                                    dateDisplayFormat={dateDisplayFormat}
                                                />
                                            ))}
                                        </div>
                                    ) : null}
                                </div>
                            </details>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent className="p-0">
                            <details className="group">
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 pb-0 pt-0 group-open:pb-3">
                                    <div>
                                        <div className="font-medium">Attachments</div>

                                        <div className="text-xs text-muted-foreground">
                                            {taskAttachments.length === 0
                                                ? "No attachments"
                                                : `${taskAttachments.length} attachment${taskAttachments.length === 1 ? "" : "s"
                                                }`}
                                        </div>
                                    </div>

                                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                                </summary>

                                <div className="space-y-3 border-t px-4 pb-0 pt-3">
                                    <GlobalAttachmentDropzone taskId={task.id} />

                                    {taskAttachments.length === 0 ? (
                                        <p className="text-sm text-muted-foreground">
                                            No attachments yet.
                                        </p>
                                    ) : (
                                        <div className="space-y-4">
                                            {taskAttachments.map((attachment) => (
                                                <AttachmentManagementItem
                                                    key={attachment.id}
                                                    attachment={attachment}
                                                    replaceAction={replaceAttachment.bind(
                                                        null,
                                                        task.id,
                                                        attachment.id
                                                    )}
                                                    updateDescriptionAction={updateAttachmentDescription.bind(
                                                        null,
                                                        task.id,
                                                        attachment.id
                                                    )}
                                                    deleteAction={deleteAttachment.bind(
                                                        null,
                                                        task.id,
                                                        attachment.id
                                                    )}
                                                />
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </details>
                        </CardContent>
                    </Card>
                </aside>
            </div>
        </div>
    );
}