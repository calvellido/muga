import { useEffect, useState } from "react";
import { useT } from "../i18n/index.tsx";
import { useRegistry } from "../radio/hooks.ts";

/** How long a result stays on screen. */
export const RESULT_MS = 10_000;

const key = (udn: string) => udn.trim().toUpperCase();

export interface LookAgain {
  status: "idle" | "looking" | "done";
  /** Multiroom speakers known after looking. */
  found: number;
  /** Speakers (by UDN, upper case) that weren't known before looking. */
  added: ReadonlySet<string>;
  look(): void;
}

/**
 * Reads every saved speaker's multiroom state and list now, rather than at the next poll, for a
 * speaker missing from groups. The radios search for each other by themselves; this only reads
 * what they found.
 */
export function useLookAgain(): LookAgain {
  const { multiroom } = useRegistry();
  const [result, setResult] = useState<Omit<LookAgain, "look">>({
    status: "idle",
    found: 0,
    added: new Set(),
  });

  useEffect(() => {
    if (result.status !== "done") return;
    const timer = setTimeout(
      () => setResult({ status: "idle", found: 0, added: new Set() }),
      RESULT_MS,
    );
    return () => clearTimeout(timer);
  }, [result.status]);

  async function look() {
    const before = new Set(multiroom.getSnapshot().speakers.map((s) => key(s.udn)));
    setResult({ status: "looking", found: 0, added: new Set() });
    await multiroom.refresh(true).catch(() => undefined);
    const after = multiroom.getSnapshot().speakers.map((s) => key(s.udn));
    setResult({
      status: "done",
      found: after.length,
      added: new Set(after.filter((udn) => !before.has(udn))),
    });
  }

  return { ...result, look: () => void look() };
}

/** The group editor's quiet line under its speakers. */
export function LookAgainLine({ look }: { look: LookAgain }) {
  const t = useT();
  const message =
    look.status !== "done"
      ? t("groups.lookAgain.missing")
      : look.added.size > 0
        ? t("groups.lookAgain.added", { count: look.added.size })
        : t("groups.lookAgain.none");
  return (
    <p className="hint look-again" role="status">
      {message}{" "}
      {look.status !== "done" && (
        <button
          type="button"
          className="text-button"
          disabled={look.status === "looking"}
          onClick={look.look}
        >
          {t(look.status === "looking" ? "groups.lookAgain.looking" : "groups.lookAgain")}
        </button>
      )}
    </p>
  );
}
