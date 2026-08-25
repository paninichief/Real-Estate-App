"use client";

import { useId, useState } from "react";

const COMING_SOON_MESSAGE = "Saving deals will be available when My Deals is added.";

/**
 * Milestone 4 Part 2 Batch 2 (section H): a visible save control that must
 * NOT persist anything and must NOT imply a property was saved. No Supabase
 * write, no localStorage write, no local "isSaved" toggle at all — the icon
 * never changes appearance on click, only a plain-language message appears.
 */
export function SaveHeartButton({ propertyAddress }: { propertyAddress: string }) {
  const [messageVisible, setMessageVisible] = useState(false);
  const messageId = useId();

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        aria-label={`Save ${propertyAddress} (coming soon)`}
        aria-describedby={messageVisible ? messageId : undefined}
        onClick={() => setMessageVisible(true)}
        className="rounded-full border border-border-subtle p-1.5 text-ink-400 hover:text-navy-900 dark:hover:text-white"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <path d="M12 20.5s-7.5-4.6-9.8-9.1C.6 8.1 2 4.7 5.3 4.1c1.9-.3 3.8.6 4.9 2.2 1.1-1.6 3-2.5 4.9-2.2 3.3.6 4.7 4 3.1 7.3-2.3 4.5-9.8 9.1-9.8 9.1Z" />
        </svg>
      </button>
      {messageVisible && (
        <p id={messageId} role="status" className="max-w-[10rem] text-right text-xs text-ink-600 dark:text-ink-400">
          {COMING_SOON_MESSAGE}
        </p>
      )}
    </div>
  );
}
