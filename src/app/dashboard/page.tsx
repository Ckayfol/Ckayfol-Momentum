import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { tasks, timeEntries } from "@/db/schema";
import { todayIsoDate } from "@/lib/dates";
import { formatHoursX100 } from "@/lib/time";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const today = todayIsoDate();

  const activeTasks = await db
    .select()
    .from(tasks)
    .where(eq(tasks.status, "in_progress"))
    .orderBy(desc(tasks.updatedAt))
    .limit(5);

  const recentTasks = await db
    .select()
    .from(tasks)
    .orderBy(desc(tasks.updatedAt))
    .limit(5);

  const todayTotals = await db
    .select({
      total: sql<number>`coalesce(sum(${timeEntries.durationHoursX100}), 0)`,
    })
    .from(timeEntries)
    .where(eq(timeEntries.date, today));

  const todayMinutes = Number(todayTotals[0]?.total || 0);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground">
            Your current work, time, and recent activity.
          </p>
        </div>

        <Button asChild>
          <Link href="/tasks/new">New task</Link>
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Active tasks</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">
            {activeTasks.length}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Today logged</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">
            {formatHoursX100(todayMinutes)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Recent tasks</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">
            {recentTasks.length}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent tasks</CardTitle>
        </CardHeader>
        <CardContent>
          {recentTasks.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="mb-4 text-muted-foreground">
                No tasks yet. Create your first task to start tracking work.
              </p>
              <Button asChild>
                <Link href="/tasks/new">Create task</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              {recentTasks.map((task) => (
                <Link
                  key={task.id}
                  href={`/tasks/${task.id}`}
                  className="block rounded-lg border p-4 hover:bg-muted/50"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium">{task.title}</div>
                      <div className="text-sm text-muted-foreground">
                        {task.status} · {task.priority}
                      </div>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      #{task.id}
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
