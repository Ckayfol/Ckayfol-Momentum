"use client";

import { useMemo, useState } from "react";
import { CalendarIcon, X } from "lucide-react";
import {
    defaultDateDisplayFormat,
    formatIsoDate,
    getDateFormatPlaceholder,
    parseDateDisplayValue,
    parseIsoDate,
    toIsoDate,
    type DateDisplayFormat,
} from "@/lib/date-format";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";

type DateFieldProps = {
    name: string;
    value?: string;
    defaultValue?: string;
    displayFormat?: DateDisplayFormat;
    disabled?: boolean;
    required?: boolean;
    placeholder?: string;
    className?: string;
    onChange?: (value: string) => void;
};

export function DateField({
    name,
    value,
    defaultValue = "",
    displayFormat = defaultDateDisplayFormat,
    disabled = false,
    required = false,
    placeholder,
    className,
    onChange,
}: DateFieldProps) {
    const isControlled = value !== undefined;

    const [internalValue, setInternalValue] = useState(defaultValue);
    const [displayValue, setDisplayValue] = useState(() =>
        formatIsoDate(value ?? defaultValue, displayFormat)
    );
    const [isOpen, setIsOpen] = useState(false);
    const [isInvalid, setIsInvalid] = useState(false);

    const isoValue = isControlled ? value : internalValue;

    const selectedDate = useMemo(() => {
        if (!isoValue) return undefined;
        return parseIsoDate(isoValue) ?? undefined;
    }, [isoValue]);

    function commitIsoValue(nextIsoValue: string) {
        if (!isControlled) {
            setInternalValue(nextIsoValue);
        }

        setDisplayValue(formatIsoDate(nextIsoValue, displayFormat));
        setIsInvalid(false);
        onChange?.(nextIsoValue);
    }

    function handleDisplayValueChange(nextDisplayValue: string) {
        setDisplayValue(nextDisplayValue);

        const nextIsoValue = parseDateDisplayValue(
            nextDisplayValue,
            displayFormat
        );

        if (nextIsoValue === null) {
            setIsInvalid(true);
            return;
        }

        setIsInvalid(false);

        if (nextIsoValue === "") {
            if (!isControlled) {
                setInternalValue("");
            }

            onChange?.("");
            return;
        }

        if (!isControlled) {
            setInternalValue(nextIsoValue);
        }

        onChange?.(nextIsoValue);
    }

    function handleBlur() {
        if (isInvalid) {
            setDisplayValue(formatIsoDate(isoValue ?? "", displayFormat));
            setIsInvalid(false);
            return;
        }

        setDisplayValue(formatIsoDate(isoValue ?? "", displayFormat));
    }

    function clearValue() {
        if (!isControlled) {
            setInternalValue("");
        }

        setDisplayValue("");
        setIsInvalid(false);
        onChange?.("");
    }

    return (
        <div className="space-y-1">
            <input type="hidden" name={name} value={isoValue ?? ""} />

            <div className="relative">
                <Input
                    type="text"
                    inputMode="numeric"
                    value={displayValue}
                    disabled={disabled}
                    required={required}
                    placeholder={
                        placeholder ?? getDateFormatPlaceholder(displayFormat)
                    }
                    className={[
                        "pr-17",
                        isInvalid ? "border-destructive" : "",
                        className ?? "",
                    ].join(" ")}
                    onChange={(event) =>
                        handleDisplayValueChange(event.target.value)
                    }
                    onBlur={handleBlur}
                />

                <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-1">
                    {isoValue && !disabled ? (
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={clearValue}
                            aria-label="Clear date"
                            title="Clear date"
                        >
                            <X className="h-4 w-4" />
                        </Button>
                    ) : null}

                    <Popover open={isOpen} onOpenChange={setIsOpen}>
                        <PopoverTrigger asChild>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                disabled={disabled}
                                aria-label="Open calendar"
                                title="Open calendar"
                            >
                                <CalendarIcon className="h-4 w-4" />
                            </Button>
                        </PopoverTrigger>

                        <PopoverContent
                            align="end"
                            className="w-auto p-0"
                        >
                            <Calendar
                                mode="single"
                                selected={selectedDate}
                                onSelect={(date) => {
                                    if (!date) return;

                                    commitIsoValue(toIsoDate(date));
                                    setIsOpen(false);
                                }}
                            />
                        </PopoverContent>
                    </Popover>
                </div>
            </div>

            {isInvalid ? (
                <p className="text-xs text-destructive">
                    Use date format {displayFormat}
                </p>
            ) : null}
        </div>
    );
}