import { mkdirSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { clients, comments, projects, subprojects, tags, tasks, taskTags, timeEntries } from "../src/db/schema";
import { todayIsoDate } from "../src/lib/dates";
import { initializeDatabase } from "./init-db";

type DemoDb = Parameters<NonNullable<Parameters<typeof initializeDatabase>[2]>>[0];
type DemoTask = {
    id: number;
    parentTaskId?: number;
    clientId: number;
    projectId: number;
    subprojectId: number;
    title: string;
    status: "todo" | "in_progress" | "done" | "archived";
    priority: "low" | "normal" | "high" | "urgent";
    assignedTo: string;
    due: number;
    estimate: number;
    recent: number;
    tagIds: number[];
    description: string[];
};

const demoTasks: DemoTask[] = [
    {
        id: 1, clientId: 1, projectId: 1, subprojectId: 1,
        title: "Finish the Emberfen visitor guide", status: "in_progress", priority: "high",
        assignedTo: "Mira Vale", due: 3, estimate: 850, recent: 0, tagIds: [1, 2, 3],
        description: [
            "Prepare the foldout that visitors receive at the welcome desk. The guide should orient a first-time visitor in under a minute.",
            "Keep the quiet route, lifts and rest points visible at a glance. The final files include a print proof and a readable PDF for the desk team.",
        ],
    },
    {
        id: 2, parentTaskId: 1, clientId: 1, projectId: 1, subprojectId: 1,
        title: "Review map labels and step-free routes", status: "done", priority: "high",
        assignedTo: "Rowan Pike", due: 0, estimate: 175, recent: 1, tagIds: [2, 3],
        description: ["Walk the route from the street entrance to Gallery B and compare each sign with the guide."],
    },
    {
        id: 3, parentTaskId: 1, clientId: 1, projectId: 1, subprojectId: 1,
        title: "Prepare the print proof", status: "in_progress", priority: "normal",
        assignedTo: "Mira Vale", due: 2, estimate: 225, recent: 0, tagIds: [1, 4],
        description: ["Export the folded layout and check the caption contrast on an uncoated test sheet."],
    },
    {
        id: 4, parentTaskId: 1, clientId: 1, projectId: 1, subprojectId: 1,
        title: "Collect welcome-desk sign-off", status: "todo", priority: "normal",
        assignedTo: "Ellis Moor", due: 3, estimate: 75, recent: 2, tagIds: [3],
        description: ["Share the proof with the desk team and record any last access or opening-hours corrections."],
    },
    {
        id: 5, clientId: 2, projectId: 2, subprojectId: 3,
        title: "Draft market-day onboarding emails", status: "in_progress", priority: "normal",
        assignedTo: "Ellis Moor", due: 5, estimate: 425, recent: 0, tagIds: [4, 5],
        description: ["Write the welcome, reminder and first-shift emails for new market volunteers."],
    },
    {
        id: 6, parentTaskId: 5, clientId: 2, projectId: 2, subprojectId: 3,
        title: "Check collection instructions with stall leads", status: "todo", priority: "high",
        assignedTo: "Rowan Pike", due: 2, estimate: 125, recent: 2, tagIds: [3, 5],
        description: ["Confirm the collection window and where to send volunteers when the main loading bay is closed."],
    },
    {
        id: 7, clientId: 3, projectId: 3, subprojectId: 4,
        title: "Proof the spring catalog product grid", status: "done", priority: "normal",
        assignedTo: "Mira Vale", due: -1, estimate: 350, recent: 1, tagIds: [1, 6],
        description: ["Check image crops, product codes and paper weights against the approved printing list."],
    },
    {
        id: 8, clientId: 1, projectId: 1, subprojectId: 2,
        title: "Record pronunciation notes for gallery labels", status: "todo", priority: "low",
        assignedTo: "Rowan Pike", due: 7, estimate: 250, recent: 3, tagIds: [2, 4],
        description: ["Collect a short pronunciation note for each label that has a recorded audio introduction."],
    },
    {
        id: 9, clientId: 3, projectId: 3, subprojectId: 4,
        title: "Archive the first packaging concepts", status: "archived", priority: "low",
        assignedTo: "Ellis Moor", due: -5, estimate: 150, recent: 5, tagIds: [6],
        description: ["Retain the approved comparison notes so the next catalog cycle can reuse the paper stock decisions."],
    },
];

function document(...paragraphs: string[]) {
    return JSON.stringify({
        type: "doc",
        content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
    });
}

function seedDemo(db: DemoDb, date: string) {
    const day = new Date(`${date}T00:00:00.000Z`).getTime();
    const at = (offset: number, hour = 10, minute = 0) =>
        new Date(day + ((offset * 24 + hour) * 60 + minute) * 60_000).toISOString();
    const timestamps = (value: string) => ({ createdAt: value, updatedAt: value });
    const catalogDates = timestamps(at(-14));

    db.transaction((tx) => {
        tx.insert(clients).values(["Emberfen Field Museum", "Saffron Waymark Cooperative", "Bluehour Letterworks"]
            .map((name, index) => ({ id: index + 1, name, ...catalogDates }))).run();
        tx.insert(projects).values(["Emberfen gallery reopening", "Volunteer welcome series", "Bluehour spring print catalog"]
            .map((name, index) => ({ id: index + 1, name, ...catalogDates }))).run();
        tx.insert(subprojects).values([
            { id: 1, projectId: 1, name: "Visitor guide" },
            { id: 2, projectId: 1, name: "Gallery labels" },
            { id: 3, projectId: 2, name: "First-shift communications" },
            { id: 4, projectId: 3, name: "Print production" },
        ].map((row) => ({ ...row, ...catalogDates }))).run();
        tx.insert(tags).values(["Design", "Accessibility", "Review", "Copywriting", "Operations", "Print"]
            .map((name, index) => ({ id: index + 1, name, ...catalogDates }))).run();

        tx.insert(tasks).values(demoTasks.map((task) => ({
            id: task.id,
            clientId: task.clientId,
            projectId: task.projectId,
            subprojectId: task.subprojectId,
            title: task.title,
            status: task.status,
            priority: task.priority,
            assignedTo: task.assignedTo,
            parentTaskId: task.parentTaskId ?? null,
            sortOrder: task.parentTaskId ? task.id * 100 : 0,
            descriptionContentJson: document(...task.description),
            deadline: at(task.due).slice(0, 10),
            etaHoursX100: task.estimate,
            createdAt: at(-8, 10, task.id),
            updatedAt: at(-task.recent, 16, 60 - task.id),
        }))).run();
        tx.insert(taskTags).values(demoTasks.flatMap(({ id, tagIds }) => tagIds.map((tagId) => ({ taskId: id, tagId })))).run();

        const discussion = [
            { taskId: 1, offset: -2, text: "The welcome desk asked for the quiet route to start at the courtyard. The first draft now shows that entrance on the foldout." },
            { taskId: 1, offset: -1, text: "The step-free route is confirmed. Show the lift after the coat check and use the same landmark in the written directions." },
            { taskId: 1, offset: 0, text: "The proof is ready for review. Please compare the small map key against the print test before we send the final files." },
            { taskId: 3, offset: 0, text: "The test sheet is legible at the intended fold size. The tinted room key needs one more contrast pass." },
            { taskId: 5, offset: -1, text: "The reminder should include the check-in desk and the backup contact procedure in the first two sentences." },
            { taskId: 7, offset: -2, text: "All product codes and paper weights matched the proof. The corrected grid is approved for the print handoff." },
        ];
        tx.insert(comments).values(discussion.map(({ taskId, offset, text }, index) => ({
            id: index + 1, taskId, bodyMarkdown: "", bodyContentJson: document(text),
            ...timestamps(at(offset, 11, index * 5)),
        }))).run();

        const work = [
            { taskId: 1, offset: 0, hours: 175, billable: true, description: "Reworked the entrance panel and guide map legend." },
            { taskId: 1, offset: 0, hours: 125, billable: true, description: "Checked copy and routing notes against the print proof." },
            { taskId: 3, offset: 0, hours: 150, billable: true, description: "Set up the imposition and exported the fold test." },
            { taskId: 5, offset: 0, hours: 100, billable: true, description: "Drafted the welcome and reminder sequence." },
            { taskId: 1, offset: 0, hours: 75, billable: false, description: "Coordinated proof pickup with the welcome desk." },
            { taskId: 2, offset: -1, hours: 150, billable: true, description: "Walked the route and corrected the gallery labels." },
            { taskId: 1, offset: -1, hours: 200, billable: true, description: "Resized the foldout and updated the access notes." },
            { taskId: 7, offset: -2, hours: 225, billable: true, description: "Proofed the product grid and checked stock references." },
            { taskId: 7, offset: -3, hours: 50, billable: false, description: "Reviewed handoff notes with the print coordinator." },
            { taskId: 5, offset: -2, hours: 125, billable: true, description: "Outlined the first-shift sequence and review points." },
        ];
        tx.insert(timeEntries).values(work.map(({ offset, hours, ...row }, index) => ({
            ...row,
            id: index + 1, date: at(offset).slice(0, 10), durationHoursX100: hours,
            ...timestamps(at(offset, 13, index * 5)),
        }))).run();
    });
}

try {
    const { values } = parseArgs({ options: { dir: { type: "string" }, date: { type: "string" }, help: { type: "boolean" } } });
    if (values.help) {
        console.log("Usage: pnpm demo:seed --dir <new-directory> [--date YYYY-MM-DD]");
    } else {
        if (!values.dir?.trim()) throw new Error("Supply --dir with a directory that does not exist yet.");
        const date = values.date ?? todayIsoDate();
        const parsed = new Date(`${date}T00:00:00.000Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
            throw new Error("--date must be a valid UTC date in YYYY-MM-DD format.");
        }
        const directory = path.resolve(values.dir);
        mkdirSync(path.dirname(directory), { recursive: true });
        // Exclusively claim a new directory before opening or creating any database.
        mkdirSync(directory);
        const uploads = path.join(directory, "uploads");
        const database = initializeDatabase(path.join(directory, "demo.sqlite"), uploads, (db) => seedDemo(db, date));
        console.log(`Created fictional demo records for ${date} (UTC).\nDATABASE_URL=${database}\nUPLOAD_DIR=${uploads}`);
    }
} catch (error) {
    console.error(error instanceof Error && "code" in error && error.code === "EEXIST"
        ? "The demo target already exists. Choose a new directory."
        : error instanceof Error ? error.message : error);
    process.exitCode = 1;
}
