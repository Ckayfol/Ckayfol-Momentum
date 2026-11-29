import Link from "next/link";
import { desc } from "drizzle-orm";
import { db } from "@/db/client";
import { tasks } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function TasksPage() {
  const allTasks = await db.select().from(tasks).orderBy(desc(tasks.updatedAt));

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Tasks</h1>
          <p className="text-muted-foreground">
            Track work items, status, priority, time, comments, and evidence.
          </p>
        </div>

        <Button asChild>
          <Link href="/tasks/new">New task</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All tasks</CardTitle>
        </CardHeader>
        <CardContent>
          {allTasks.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="mb-4 text-muted-foreground">No tasks yet.</p>
              <Button asChild>
                <Link href="/tasks/new">Create task</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              {allTasks.map((task) => (
                <Link
                  key={task.id}
                  href={`/tasks/${task.id}`}
                  className="block rounded-lg border p-4 hover:bg-muted/50"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="font-medium">{task.title}</div>
                      <div className="line-clamp-1 text-sm text-muted-foreground">
                        {task.descriptionMarkdown || "No description"}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">{task.status}</Badge>
                      <Badge variant="outline">{task.priority}</Badge>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
