"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type CopyInlineTokenButtonProps = {
  token: string;
  label?: string;
};

export function CopyInlineTokenButton({
  token,
  label = "Copy token",
}: CopyInlineTokenButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(token);
    setCopied(true);

    window.setTimeout(() => {
      setCopied(false);
    }, 1500);
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
      {copied ? "Copied" : label}
    </Button>
  );
}