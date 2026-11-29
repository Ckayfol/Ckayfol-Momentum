export type DateDisplayFormat = "yyyy-MM-dd" | "dd.MM.yyyy" | "MM/dd/yyyy";

export const defaultDateDisplayFormat: DateDisplayFormat = "yyyy-MM-dd";

export function isDateDisplayFormat(value: string): value is DateDisplayFormat {
    return (
        value === "yyyy-MM-dd" ||
        value === "dd.MM.yyyy" ||
        value === "MM/dd/yyyy"
    );
}

export function toIsoDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

export function parseIsoDate(value: string): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

    const [yearRaw, monthRaw, dayRaw] = value.split("-");
    const year = Number(yearRaw);
    const month = Number(monthRaw);
    const day = Number(dayRaw);

    const date = new Date(year, month - 1, day);

    if (
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
    ) {
        return null;
    }

    return date;
}

export function formatIsoDate(
    isoDate: string,
    format: DateDisplayFormat = defaultDateDisplayFormat
): string {
    const date = parseIsoDate(isoDate);

    if (!date) return isoDate;

    const year = String(date.getFullYear());
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    if (format === "dd.MM.yyyy") {
        return `${day}.${month}.${year}`;
    }

    if (format === "MM/dd/yyyy") {
        return `${month}/${day}/${year}`;
    }

    return `${year}-${month}-${day}`;
}

export function parseDateDisplayValue(
    value: string,
    format: DateDisplayFormat = defaultDateDisplayFormat
): string | null {
    const trimmed = value.trim();

    if (!trimmed) return "";

    if (format === "yyyy-MM-dd") {
        return parseIsoDate(trimmed) ? trimmed : null;
    }

    if (format === "dd.MM.yyyy") {
        const match = trimmed.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);

        if (!match) return null;

        const [, day, month, year] = match;
        const iso = `${year}-${month}-${day}`;

        return parseIsoDate(iso) ? iso : null;
    }

    if (format === "MM/dd/yyyy") {
        const match = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);

        if (!match) return null;

        const [, month, day, year] = match;
        const iso = `${year}-${month}-${day}`;

        return parseIsoDate(iso) ? iso : null;
    }

    return null;
}

export function getDateFormatPlaceholder(
    format: DateDisplayFormat = defaultDateDisplayFormat
): string {
    return format;
}

export function formatDateTimeForDisplay(
    value: string,
    format: DateDisplayFormat = defaultDateDisplayFormat
): string {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return value;
    }

    const isoDate = toIsoDate(date);
    const displayDate = formatIsoDate(isoDate, format);

    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    const seconds = String(date.getSeconds()).padStart(2, "0");

    return `${displayDate} ${hours}:${minutes}:${seconds}`;
}