export function isAltEnterSubmit(event: {
    key: string;
    altKey: boolean;
    isComposing?: boolean;
}): boolean {
    return event.key === "Enter" && event.altKey && !event.isComposing;
}