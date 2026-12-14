import { useState } from "react";
import { useT } from "../i18n/index.tsx";
import { useRegistry } from "../radio/hooks.ts";
import { Icon } from "./Icon.tsx";

/**
 * Reads every saved speaker's multiroom state and list now, rather than at the next poll, for a
 * speaker missing from groups. The radios search for each other by themselves; this only reads
 * what they found.
 */
export function LookForSpeakers() {
  const t = useT();
  const { multiroom } = useRegistry();
  const [state, setState] = useState<"idle" | "looking" | "done">("idle");

  async function look() {
    setState("looking");
    await multiroom.refresh(true).catch(() => undefined);
    setState("done");
  }

  return (
    <div className="update-check">
      <button
        type="button"
        className="button button--ghost button--small"
        disabled={state === "looking"}
        onClick={() => void look()}
      >
        <Icon name="search" size={18} />
        {t(state === "looking" ? "groups.lookAgain.looking" : "groups.lookAgain")}
      </button>
      {state === "done" && (
        <p role="status" className="hint">
          {t("groups.lookAgain.done")}
        </p>
      )}
    </div>
  );
}
