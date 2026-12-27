import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

export function navigateTabs(event: KeyboardEvent<HTMLElement>) {
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const i = tabs.findIndex((button) => button === event.target);
  if (i < 0) return;
  const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  const target = tabs[(next + tabs.length) % tabs.length];
  target.focus();
  target.click();
}

// Clipboard access can be denied in embedded and privacy-restricted browsers.
export function useCopyFeedback() {
  const [feedback, setFeedback] = useState<{ key: string; copied: boolean } | null>(null);
  const request = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => {
    request.current += 1;
    window.clearTimeout(timer.current);
  }, []);

  async function copyValue(key: string, text: string) {
    const id = ++request.current;
    window.clearTimeout(timer.current);
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      // Keep the command/checksum visible for a manual copy.
    }
    if (id !== request.current) return;
    setFeedback({ key, copied });
    timer.current = window.setTimeout(() => setFeedback(null), copied ? 1800 : 4500);
  }

  function copyLabel(key: string) {
    if (feedback?.key !== key) return 'Copy';
    return feedback.copied ? 'Copied' : 'Copy manually';
  }
  return { copyValue, copyLabel, copiedKey: feedback?.copied ? feedback.key : null };
}
