export function parseDurationHoursToX100(value: string): number {
    const normalized = value.trim().replace(",", ".");

    if (!normalized) {
        throw new Error("Duration is required");
    }

    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
        throw new Error("Duration must be a number of hours, for example 1, 1.3, 1.35 or 0.5");
    }

    const [hoursRaw, fractionRaw = ""] = normalized.split(".");

    const hours = Number(hoursRaw);
    const fraction = Number((fractionRaw + "00").slice(0, 2));

    const durationHoursX100 = hours * 100 + fraction;

    if (!Number.isInteger(durationHoursX100) || durationHoursX100 <= 0) {
        throw new Error("Duration must be greater than 0");
    }

    return durationHoursX100;
}

export function formatHoursX100(value: number): string {
    const sign = value < 0 ? "-" : "";
    const absolute = Math.abs(value);

    const hours = Math.floor(absolute / 100);
    const fraction = absolute % 100;

    if (fraction === 0) {
        return `${sign}${hours}h`;
    }

    if (fraction % 10 === 0) {
        return `${sign}${hours}.${fraction / 10}h`;
    }

    return `${sign}${hours}.${String(fraction).padStart(2, "0")}h`;
}