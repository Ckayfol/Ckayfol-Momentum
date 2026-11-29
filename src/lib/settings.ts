import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { settings } from "@/db/schema";
import {
    defaultDateDisplayFormat,
    isDateDisplayFormat,
    type DateDisplayFormat,
} from "@/lib/date-format";

export async function getDateDisplayFormat(): Promise<DateDisplayFormat> {
    const rows = await db
        .select({
            valueJson: settings.valueJson,
        })
        .from(settings)
        .where(eq(settings.key, "dateDisplayFormat"))
        .limit(1);

    const rawValue = rows[0]?.valueJson;

    if (!rawValue) {
        return defaultDateDisplayFormat;
    }

    try {
        const parsed = JSON.parse(rawValue);

        if (typeof parsed === "string" && isDateDisplayFormat(parsed)) {
            return parsed;
        }

        return defaultDateDisplayFormat;
    } catch {
        return defaultDateDisplayFormat;
    }
}   