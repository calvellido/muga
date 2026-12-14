import { useEffect } from "react";
import { useIntl } from "react-intl";
import { useT } from "../i18n/index.tsx";
import { useMultiroom, useRegistry } from "../radio/hooks.ts";
import type { MultiroomError } from "../radio/multiroom.ts";
import type { RadioSnapshot } from "../radio/types.ts";
import { Icon } from "./Icon.tsx";
import { members } from "./RadioList.tsx";

/** A group change in progress, or the one that failed. */
export function MultiroomStatus() {
  const t = useT();
  const { multiroom: directory } = useRegistry();
  const { busy, lastError } = useMultiroom();
  // Which speakers couldn't be added is worth reading: that stays until dismissed.
  const lasting = lastError?.failed !== undefined;
  useEffect(() => {
    if (!lastError || lasting) return;
    const timer = setTimeout(() => directory.clearError(), 10_000);
    return () => clearTimeout(timer);
  }, [lastError, lasting, directory]);
  if (busy) {
    return (
      <div className="notice" role="status">
        <Icon name="group" />
        <p>{t("groups.applying")}</p>
      </div>
    );
  }
  if (!lastError) return null;
  return (
    <div className="notice notice--danger" role="alert">
      <Icon name="alert" />
      {lastError.failed ? (
        <AddFailure error={lastError} />
      ) : (
        <p>{t("error.action", { message: lastError.message })}</p>
      )}
      <button
        type="button"
        className="button button--ghost notice__action"
        onClick={() => directory.clearError()}
      >
        {t("error.dismiss")}
      </button>
    </div>
  );
}

/** Who couldn't be added to a group, and why, in a sentence or two. */
function AddFailure({ error }: { error: MultiroomError }) {
  const t = useT();
  const intl = useIntl();
  const failed = error.failed ?? [];
  const unseen = failed.filter((f) => f.unseen).map((f) => f.name);
  const refused = failed.filter((f) => !f.unseen).map((f) => f.name);
  const list = (names: string[]) => intl.formatList(names, { type: "conjunction" });
  return (
    <div>
      <p className="notice__title">
        {error.undone ? t("groups.addFailed.undone") : t("groups.addFailed.title")}
      </p>
      {unseen.length > 0 && (
        <p>
          {t("groups.addFailed.unseen", {
            names: list(unseen),
            server: error.server ?? "",
            count: unseen.length,
          })}
        </p>
      )}
      {refused.length > 0 && (
        <p>{t("groups.addFailed.refused", { names: list(refused), server: error.server ?? "" })}</p>
      )}
    </div>
  );
}

/** On a speaker's own page: the group it plays with, with a way there and a way out. */
export function GroupMembership({ snapshot }: { snapshot: RadioSnapshot }) {
  const t = useT();
  const registry = useRegistry();
  const { groups, busy, stale } = useMultiroom();
  const id = snapshot.config.id;
  const group = groups.find((g) => members(g).some((s) => s.radioId === id));
  const left = stale.find((m) => m.radioId === id);
  if (!group && left) {
    return (
      <div className="notice notice--warn">
        <Icon name="group" />
        <p>{t("groups.stale", { name: snapshot.name, group: left.groupName })}</p>
        <div className="notice__actions">
          <button
            type="button"
            className="button button--small"
            disabled={busy !== undefined}
            onClick={() => void registry.multiroom.leaveStale(id)}
          >
            {t("groups.leave")}
          </button>
        </div>
      </div>
    );
  }
  if (!group) return null;
  const leads = group.server.radioId === id;
  const values = { name: snapshot.name, group: group.name };

  function leave() {
    if (!group) return;
    // A leader can't leave a group that goes on (ADR 0008): it ungroups everyone.
    const question = leads
      ? t("groups.dissolve.confirm", { name: group.name })
      : t("groups.leave.confirm", values);
    if (window.confirm(question)) void registry.multiroom.leave(id);
  }

  return (
    <div className="notice">
      <Icon name="group" />
      <p>{leads ? t("groups.member.server", values) : t("groups.member.client", values)}</p>
      <div className="notice__actions">
        <button
          type="button"
          className="button button--small"
          disabled={!group.server.radioId}
          onClick={() => registry.selectGroup(group.id)}
        >
          {t("groups.open")}
        </button>
        <button
          type="button"
          className="button button--ghost button--small"
          disabled={busy !== undefined}
          onClick={leave}
        >
          {leads ? t("groups.dissolve") : t("groups.leave")}
        </button>
      </div>
    </div>
  );
}
