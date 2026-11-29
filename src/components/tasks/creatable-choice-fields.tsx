"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, Search, X } from "lucide-react";

export type ChoiceOption = {
    id: number;
    name: string;
};

type CreatableComboboxProps = {
    name: string;
    label: string;
    value: string;
    options: ChoiceOption[];
    placeholder?: string;
    disabled?: boolean;
};

function normalizeChoice(value: string): string {
    return value.trim().replace(/\s+/g, " ");
}

function optionMatches(optionName: string, query: string): boolean {
    return optionName.toLowerCase().includes(query.toLowerCase());
}

export function CreatableCombobox({
    name,
    label,
    value,
    options,
    placeholder = "Select or create",
    disabled,
}: CreatableComboboxProps) {
    const rootRef = useRef<HTMLDivElement | null>(null);

    const [isOpen, setIsOpen] = useState(false);
    const [inputValue, setInputValue] = useState(value);

    const normalizedInput = normalizeChoice(inputValue);

    const filteredOptions = useMemo(() => {
        const query = normalizedInput;

        if (!query) return options;

        return options.filter((option) => optionMatches(option.name, query));
    }, [normalizedInput, options]);

    const exactMatch = options.some(
        (option) => option.name.toLowerCase() === normalizedInput.toLowerCase()
    );

    useEffect(() => {
        function handlePointerDown(event: PointerEvent) {
            if (!rootRef.current) return;

            if (!rootRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        }

        document.addEventListener("pointerdown", handlePointerDown);

        return () => {
            document.removeEventListener("pointerdown", handlePointerDown);
        };
    }, []);

    return (
        <div ref={rootRef} className="relative space-y-1">
            <label className="text-xs text-muted-foreground">{label}</label>

            <input type="hidden" name={name} value={normalizedInput} />

            <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

                <input
                    type="text"
                    value={inputValue}
                    placeholder={placeholder}
                    disabled={disabled}
                    className="h-9 w-full rounded-md border bg-background pl-8 pr-8 text-sm outline-none focus:ring-2 focus:ring-ring"
                    onFocus={() => setIsOpen(true)}
                    onChange={(event) => {
                        setInputValue(event.target.value);
                        setIsOpen(true);
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "Escape") {
                            setIsOpen(false);
                        }
                    }}
                />

                {inputValue ? (
                    <button
                        type="button"
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground hover:text-foreground"
                        onClick={() => {
                            setInputValue("");
                            setIsOpen(true);
                        }}
                        aria-label={`Clear ${label}`}
                    >
                        <X className="h-3.5 w-3.5" />
                    </button>
                ) : null}
            </div>

            {isOpen && !disabled ? (
                <div className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-popover p-1 text-sm shadow-lg">
                    {filteredOptions.length === 0 ? (
                        <div className="px-2 py-2 text-muted-foreground">
                            No existing choices
                        </div>
                    ) : (
                        filteredOptions.map((option) => (
                            <button
                                key={option.id}
                                type="button"
                                className="flex w-full items-center justify-between rounded-sm px-2 py-2 text-left hover:bg-muted"
                                onClick={() => {
                                    setInputValue(option.name);
                                    setIsOpen(false);
                                }}
                            >
                                <span>{option.name}</span>

                                {option.name.toLowerCase() ===
                                normalizedInput.toLowerCase() ? (
                                    <Check className="h-4 w-4" />
                                ) : null}
                            </button>
                        ))
                    )}

                    {normalizedInput && !exactMatch ? (
                        <button
                            type="button"
                            className="mt-1 flex w-full items-center gap-2 rounded-sm border-t px-2 py-2 text-left text-primary hover:bg-muted"
                            onClick={() => {
                                setInputValue(normalizedInput);
                                setIsOpen(false);
                            }}
                        >
                            <Plus className="h-4 w-4" />
                            Create “{normalizedInput}”
                        </button>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}

type CreatableTagInputProps = {
    name: string;
    label: string;
    values: string[];
    options: ChoiceOption[];
    placeholder?: string;
    disabled?: boolean;
};

export function CreatableTagInput({
    name,
    label,
    values,
    options,
    placeholder = "Search or create tag",
    disabled,
}: CreatableTagInputProps) {
    const rootRef = useRef<HTMLDivElement | null>(null);

    const [isOpen, setIsOpen] = useState(false);
    const [inputValue, setInputValue] = useState("");
    const [selectedTags, setSelectedTags] = useState<string[]>(values);

    const normalizedInput = normalizeChoice(inputValue);

    const filteredOptions = useMemo(() => {
        const selectedLower = new Set(
            selectedTags.map((tag) => tag.toLowerCase())
        );

        return options.filter((option) => {
            return (
                !selectedLower.has(option.name.toLowerCase()) &&
                optionMatches(option.name, normalizedInput)
            );
        });
    }, [normalizedInput, options, selectedTags]);

    const exactMatch = options.some(
        (option) => option.name.toLowerCase() === normalizedInput.toLowerCase()
    );

    const alreadySelected = selectedTags.some(
        (tag) => tag.toLowerCase() === normalizedInput.toLowerCase()
    );

    function addTag(tagNameRaw: string) {
        const tagName = normalizeChoice(tagNameRaw);

        if (!tagName) return;

        setSelectedTags((current) => {
            if (
                current.some(
                    (tag) => tag.toLowerCase() === tagName.toLowerCase()
                )
            ) {
                return current;
            }

            return [...current, tagName];
        });

        setInputValue("");
        setIsOpen(true);
    }

    function removeTag(tagName: string) {
        setSelectedTags((current) =>
            current.filter(
                (tag) => tag.toLowerCase() !== tagName.toLowerCase()
            )
        );
    }

    useEffect(() => {
        function handlePointerDown(event: PointerEvent) {
            if (!rootRef.current) return;

            if (!rootRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        }

        document.addEventListener("pointerdown", handlePointerDown);

        return () => {
            document.removeEventListener("pointerdown", handlePointerDown);
        };
    }, []);

    return (
        <div ref={rootRef} className="relative space-y-1">
            <label className="text-xs text-muted-foreground">{label}</label>

            <input type="hidden" name={name} value={selectedTags.join(", ")} />

            <div className="min-h-9 rounded-md border bg-background px-2 py-1.5">
                <div className="flex flex-wrap gap-1.5">
                    {selectedTags.map((tagName) => (
                        <span
                            key={tagName}
                            className="inline-flex items-center gap-1 rounded-full border bg-muted/40 px-2 py-0.5 text-xs"
                        >
                            {tagName}

                            <button
                                type="button"
                                className="rounded-full text-muted-foreground hover:text-foreground"
                                onClick={() => removeTag(tagName)}
                                disabled={disabled}
                                aria-label={`Remove ${tagName}`}
                            >
                                <X className="h-3 w-3" />
                            </button>
                        </span>
                    ))}

                    <input
                        type="text"
                        value={inputValue}
                        placeholder={
                            selectedTags.length === 0 ? placeholder : ""
                        }
                        disabled={disabled}
                        className="min-w-28 flex-1 bg-transparent text-sm outline-none"
                        onFocus={() => setIsOpen(true)}
                        onChange={(event) => {
                            setInputValue(event.target.value);
                            setIsOpen(true);
                        }}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === ",") {
                                event.preventDefault();
                                addTag(inputValue);
                            }

                            if (
                                event.key === "Backspace" &&
                                !inputValue &&
                                selectedTags.length > 0
                            ) {
                                removeTag(selectedTags[selectedTags.length - 1]);
                            }

                            if (event.key === "Escape") {
                                setIsOpen(false);
                            }
                        }}
                    />
                </div>
            </div>

            {isOpen && !disabled ? (
                <div className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-popover p-1 text-sm shadow-lg">
                    {filteredOptions.length === 0 ? (
                        <div className="px-2 py-2 text-muted-foreground">
                            No matching tags
                        </div>
                    ) : (
                        filteredOptions.map((option) => (
                            <button
                                key={option.id}
                                type="button"
                                className="flex w-full items-center justify-between rounded-sm px-2 py-2 text-left hover:bg-muted"
                                onClick={() => addTag(option.name)}
                            >
                                <span>{option.name}</span>
                                <Check className="h-4 w-4 opacity-0" />
                            </button>
                        ))
                    )}

                    {normalizedInput && !exactMatch && !alreadySelected ? (
                        <button
                            type="button"
                            className="mt-1 flex w-full items-center gap-2 rounded-sm border-t px-2 py-2 text-left text-primary hover:bg-muted"
                            onClick={() => addTag(normalizedInput)}
                        >
                            <Plus className="h-4 w-4" />
                            Create “{normalizedInput}”
                        </button>
                    ) : null}
                </div>
            ) : null}

            <p className="text-xs text-muted-foreground">
                Search existing tags or create a new one. Press Enter to add.
            </p>
        </div>
    );
}
