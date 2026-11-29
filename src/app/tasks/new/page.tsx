import Link from "next/link";
import { createTask } from "../actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function NewTaskPage() {
    return (
        <div className="mx-auto max-w-2xl space-y-6">
            <div>
                <Button variant="ghost" size="sm" asChild>
                    <Link href="/tasks">← Back to tasks</Link>
                </Button>

                <h1 className="mt-4 text-3xl font-semibold tracking-tight">
                    New task
                </h1>

                <p className="mt-2 text-sm text-muted-foreground">
                    Create the task first. You will add the rich description,
                    screenshots, videos and files on the task page.
                </p>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle>Task basics</CardTitle>
                </CardHeader>

                <CardContent>
                    <form action={createTask} className="space-y-5">
                        <div className="space-y-2">
                            <Label htmlFor="title">Title</Label>
                            <Input
                                id="title"
                                name="title"
                                placeholder="Short task title"
                                required
                            />
                        </div>

                        <div className="grid gap-4 md:grid-cols-2">
                            <div className="space-y-2">
                                <Label htmlFor="status">Status</Label>
                                <select
                                    id="status"
                                    name="status"
                                    defaultValue="todo"
                                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                                >
                                    <option value="todo">Todo</option>
                                    <option value="in_progress">In progress</option>
                                    <option value="done">Done</option>
                                </select>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="priority">Priority</Label>
                                <select
                                    id="priority"
                                    name="priority"
                                    defaultValue="normal"
                                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                                >
                                    <option value="low">Low</option>
                                    <option value="normal">Normal</option>
                                    <option value="high">High</option>
                                    <option value="urgent">Urgent</option>
                                </select>
                            </div>
                        </div>

                        <div className="flex justify-end gap-2">
                            <Button variant="outline" asChild>
                                <Link href="/tasks">Cancel</Link>
                            </Button>

                            <Button type="submit">Create task</Button>
                        </div>
                    </form>
                </CardContent>
            </Card>
        </div>
    );
}