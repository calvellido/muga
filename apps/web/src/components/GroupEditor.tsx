import { MAX_GROUP_CLIENTS } from "@muga/fsapi-core";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { type MessageValues, useT } from "../i18n/index.tsx";
import type { RadioController } from "../radio/controller.ts";
import { useMultiroom, useRadio, useRegistry } from "../radio/hooks.ts";
import type { MultiroomGroup, MultiroomSpeaker } from "../radio/multiroom.ts";
import type { RadioSnapshot } from "../radio/types.ts";
import { Icon } from "./Icon.tsx";
import { LookAgainLine, useLookAgain } from "./LookForSpeakers.tsx";
import { ReconnectButton, ReconnectResult } from "./ReconnectWifi.tsx";

type T = ReturnType<typeof useT>;

interface Props {
  /** The speaker that leads the group, or will unless another is chosen to lead a new one. */
  snapshot: RadioSnapshot;
  controller: RadioController;
  /** Absent: a new group led by `snapshot`'s speaker. */
  group?: MultiroomGroup | undefined;
  onClose(): void;
  /** The change was applied. */
  onDone(): void;
}

const key = (udn: string) => udn.trim().toUpperCase();

/** "Group 1", "Group 2", …: the first name no group has, as UNDOK names new groups. */
export function nextGroupName(t: T, taken: (name: string) => boolean): string {
  for (let number = 1; ; number++) {
    const name = t("groups.name.default", { number });
    if (!taken(name)) return name;
  }
}

/**
 * Picks the speakers of a group and its name. Speakers that can't join say why: another
 * multiroom version, a stereo pair, leading another group, or a full group. Speakers the leader
 * doesn't list are set apart, since radios only add speakers they list; a new group can be led
 * from a speaker that lists them all instead, or a speaker reconnected to Wi-Fi.
 */
export function GroupEditor({
  snapshot: page,
  controller: pageController,
  group,
  onClose,
  onDone,
}: Props) {
  const t = useT();
  const id = useId();
  const registry = useRegistry();
  const { multiroom: directory } = registry;
  const { speakers, busy } = useMultiroom();
  // A new group may be led from another speaker (`leadFrom`); an existing one keeps its server.
  const [leaderId, setLeaderId] = useState(page.config.id);
  const chosen = useRadio(group ? undefined : leaderId);
  const { snapshot, controller } = chosen ?? { snapshot: page, controller: pageController };
  const leader = group?.server ?? speakers.find((s) => s.radioId === snapshot.config.id);
  const [name, setName] = useState(
    () => group?.name ?? nextGroupName(t, (n) => directory.nameTaken(n)),
  );
  // The clients: the leader is fixed (ADR 0008).
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(group ? group.clients.map((s) => key(s.udn)) : []),
  );
  const title = useRef<HTMLHeadingElement>(null);
  const look = useLookAgain();
  useEffect(() => title.current?.focus(), []);
  // The speakers' lists may be a minute old: read them as the editor opens.
  useEffect(() => void directory.refresh(true).catch(() => undefined), [directory]);

  if (!leader) return null;
  const leaderKey = key(leader.udn);
  const creating = !group;
  const others = speakers.filter((s) => key(s.udn) !== leaderKey);
  const trimmed = name.trim();
  const mode = snapshot.modes.find((m) => m.key === snapshot.modeKey);
  // Only a new group needs the leader's source to be shareable; a group already plays one.
  const unshareable = creating && mode?.streamable === 0;
  const shareable = snapshot.modes.filter((m) => m.streamable === 1);
  const renamed = !creating && trimmed !== "" && trimmed !== group.name;
  const working = busy !== undefined;
  const current = group ? group.clients.map((s) => key(s.udn)) : [];
  // Radios only add speakers they list (ADR 0008); a group's own clients are there already.
  const reach = directory.reach(leader.radioId);
  const reachable = (s: MultiroomSpeaker) =>
    reach === undefined || reach.has(key(s.udn)) || current.includes(key(s.udn));
  const listed = others.filter(reachable);
  const unreachable = others.filter((s) => !reachable(s));
  const better = creating && unreachable.length > 0 ? betterLeader() : undefined;
  // Reconnecting a speaker to Wi-Fi may move it to the others' band (ADR 0008): the leader when
  // it finds nobody, else the ones it can't find. Not one in a group, which would drop out of it.
  const strays = reach?.size === 0 ? [leader] : unreachable;
  const reconnectable = strays.flatMap((s) =>
    s?.radioId && s.role === "NO_GROUP" ? [s.radioId] : [],
  );
  // A picked speaker the leader stopped listing would only fail: it isn't sent.
  const picked = [...selected].filter((udn) => listed.some((s) => key(s.udn) === udn));
  const full = picked.length >= MAX_GROUP_CLIENTS;
  const membersChanged =
    picked.length !== current.length || current.some((udn) => !picked.includes(udn));
  const canSubmit =
    !working &&
    trimmed !== "" &&
    !unshareable &&
    (creating ? picked.length > 0 : membersChanged || renamed);

  /**
   * A saved speaker, free to lead, that lists the leader and every speaker it can't reach;
   * one whose source can be shared first, so the group can start at once.
   */
  function betterLeader(): MultiroomSpeaker | undefined {
    const wanted = [leader, ...unreachable, ...listed.filter((s) => selected.has(key(s.udn)))];
    const fits = speakers.filter((s) => {
      if (!s.radioId || s === leader || s.role !== "NO_GROUP" || s.stereo.role === "SECONDARY") {
        return false;
      }
      if (registry.controller(s.radioId)?.getSnapshot().connection !== "online") return false;
      const sees = directory.reach(s.radioId);
      return sees !== undefined && wanted.every((w) => w === s || sees.has(key(w?.udn ?? "")));
    });
    const shareable = (s: MultiroomSpeaker) => {
      const other = registry.controller(s.radioId)?.getSnapshot();
      return other?.modes.find((m) => m.key === other.modeKey)?.streamable !== 0;
    };
    return fits.find(shareable) ?? fits[0];
  }

  /** Leads the new group from `speaker`; the old leader joins it, as do the speakers it lists. */
  function leadFrom(speaker: MultiroomSpeaker) {
    if (!speaker.radioId || !leader) return;
    const sees = directory.reach(speaker.radioId);
    const own = key(speaker.udn);
    setSelected((picked) => {
      const kept = [...picked].filter((udn) => udn !== own && (!sees || sees.has(udn)));
      return new Set([...kept, key(leader.udn)]);
    });
    setLeaderId(speaker.radioId);
  }

  function blocked(speaker: MultiroomSpeaker): [Parameters<T>[0], MessageValues] | undefined {
    if (speaker.stereo.role === "SECONDARY") return ["groups.speaker.stereo", {}];
    if (leader?.syncVersion && speaker.syncVersion && speaker.syncVersion !== leader.syncVersion) {
      return ["groups.speaker.version", {}];
    }
    if (speaker.role === "SERVER" && speaker.groupId !== group?.id) {
      return ["groups.speaker.leadsOther", { group: speaker.groupName }];
    }
    return undefined;
  }

  function note(speaker: MultiroomSpeaker): string | undefined {
    if (speaker.groupId && speaker.groupId !== group?.id) {
      return t("groups.speaker.inGroup", { group: speaker.groupName });
    }
    return speaker.radioId ? undefined : t("groups.speaker.notSaved");
  }

  function toggle(udn: string) {
    setSelected((current) => {
      const updated = new Set(current);
      if (updated.has(udn)) updated.delete(udn);
      else updated.add(udn);
      return updated;
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    if (creating) {
      if (snapshot.power === false && !(await controller.setPower(true))) return;
      if (await directory.create(snapshot.config.id, picked, trimmed)) onDone();
    } else if (await directory.edit(group.id, { name: trimmed, clients: picked })) {
      onDone();
    }
  }

  return (
    <form className="group-editor" onSubmit={submit} aria-labelledby={`${id}-title`}>
      <div className="settings__header">
        <button
          type="button"
          className="button button--ghost button--small"
          onClick={onClose}
          disabled={working}
        >
          <Icon name="back" size={18} />
          {t("groups.back")}
        </button>
        <h2 id={`${id}-title`} ref={title} tabIndex={-1}>
          {creating ? t("groups.create.title") : t("groups.edit.title", { name: group.name })}
        </h2>
      </div>

      <div className="card group-editor__card">
        {creating && <p aria-live="polite">{t("groups.create.hint", { name: snapshot.name })}</p>}

        {unshareable && (
          <div className="notice notice--warn">
            <Icon name="alert" />
            <div>
              <p className="notice__title">
                {t("groups.source.title", { source: mode?.label || mode?.id })}
              </p>
              <p>{t("groups.source.pick")}</p>
              <div className="chips">
                {shareable.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    className="chip"
                    disabled={snapshot.connection !== "online"}
                    onClick={() => void controller.setMode(m.key)}
                  >
                    {m.label || m.id}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="field">
          <label htmlFor={`${id}-name`}>{t("groups.name.label")}</label>
          <input
            id={`${id}-name`}
            value={name}
            maxLength={64}
            autoComplete="off"
            disabled={working}
            onChange={(e) => setName(e.currentTarget.value)}
          />
          {trimmed && directory.nameTaken(trimmed, group?.id) && (
            <p className="hint">{t("groups.name.taken")}</p>
          )}
          {renamed && <p className="hint">{t("groups.name.renameHint")}</p>}
        </div>

        <fieldset className="speaker-picks" disabled={working}>
          <legend>{t("groups.speakers.label")}</legend>
          <p className="hint">{t("groups.speakers.hint", { max: MAX_GROUP_CLIENTS + 1 })}</p>
          <label className="pick pick--fixed">
            <input type="checkbox" checked disabled />
            <span className="pick__text">
              <span className="pick__name">{snapshot.name}</span>
              <span className="pick__note">
                {creating ? t("groups.speaker.leads") : t("groups.speaker.leadsFixed")}
              </span>
            </span>
          </label>
          {others.length === 0 && <p className="muted">{t("groups.speakers.none")}</p>}
          {listed.map((speaker) => {
            const udn = key(speaker.udn);
            const checked = selected.has(udn);
            const reason = blocked(speaker);
            const disabled = (reason !== undefined && !checked) || (!checked && full);
            const hint = reason ? t(reason[0], reason[1]) : note(speaker);
            return (
              <label
                key={udn}
                className={`pick${disabled ? " pick--disabled" : ""}${look.added.has(udn) ? " pick--new" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => toggle(udn)}
                />
                <span className="pick__text">
                  <span className="pick__name">{speaker.name || speaker.ip}</span>
                  {hint && <span className="pick__note">{hint}</span>}
                </span>
              </label>
            );
          })}
          {unreachable.length > 0 && (
            <div className="unreachable">
              <p className="unreachable__title">
                {t("groups.unreachable.title", { leader: snapshot.name })}
              </p>
              {unreachable.map((speaker) => (
                <label key={key(speaker.udn)} className="pick pick--disabled">
                  <input type="checkbox" checked={false} disabled />
                  <span className="pick__text">
                    <span className="pick__name">{speaker.name || speaker.ip}</span>
                  </span>
                </label>
              ))}
              {better ? (
                <div className="unreachable__fix">
                  <p className="hint">{t("groups.unreachable.better", { name: better.name })}</p>
                  <button
                    type="button"
                    className="button button--small"
                    onClick={() => leadFrom(better)}
                  >
                    {t("groups.unreachable.lead", { name: better.name })}
                  </button>
                </div>
              ) : (
                <>
                  <p className="hint">{t("groups.unreachable.why")}</p>
                  {reconnectable.length > 0 && (
                    <div className="unreachable__fix">
                      <p className="hint">{t("reconnect.editorHint")}</p>
                      {reconnectable.map((radioId) => (
                        <ReconnectButton key={radioId} radioId={radioId} named />
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          {/* Outside the box above, which goes once the speakers find each other. */}
          {speakers.map((speaker) =>
            speaker.radioId ? (
              <ReconnectResult key={key(speaker.udn)} radioId={speaker.radioId} />
            ) : null,
          )}
          <LookAgainLine look={look} />
        </fieldset>

        {!creating && picked.length === 0 && <p className="hint">{t("groups.tooFew")}</p>}

        <div className="form-actions">
          <button type="submit" className="button" disabled={!canSubmit}>
            {working
              ? t("groups.applying")
              : creating
                ? t("groups.create.submit")
                : picked.length === 0
                  ? t("groups.dissolve")
                  : t("groups.edit.submit")}
          </button>
          <button
            type="button"
            className="button button--ghost"
            onClick={onClose}
            disabled={working}
          >
            {t("groups.cancel")}
          </button>
        </div>
      </div>
    </form>
  );
}
