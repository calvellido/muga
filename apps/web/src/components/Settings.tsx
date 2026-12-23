import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { useIntl } from "react-intl";
import { type MessageId, useT } from "../i18n/index.tsx";
import { useOptionalPreferences } from "../preferences.tsx";
import type { RadioController } from "../radio/controller.ts";
import { browserName, type ReportTarget, reportText } from "../radio/diagnostics.ts";
import { useMultiroom, useNow, useRegistry } from "../radio/hooks.ts";
import {
  currentZone,
  NAME_MAX_BYTES,
  radioTime,
  SLEEP_MINUTES,
  speakerPageUrl,
  zoneLabel,
} from "../radio/settings.ts";
import { reportTarget } from "../radio/troubleshoot.ts";
import type { ClockSource, RadioSnapshot, UpdateCheck } from "../radio/types.ts";
import { APP_VERSION } from "../version.ts";
import { ChipGroup } from "./ChipGroup.tsx";
import { Icon } from "./Icon.tsx";
import { RESULT_MS, useLookAgain } from "./LookForSpeakers.tsx";
import { NetworkCard, PinCard } from "./NetworkSettings.tsx";
import { ReconnectButton, ReconnectResult } from "./ReconnectWifi.tsx";

interface Props {
  snapshot: RadioSnapshot;
  controller: RadioController;
}

const encoder = new TextEncoder();

/** Speaker settings and device information; each card shows only when the radio supports it. */
export function Settings({ snapshot, controller, onClose }: Props & { onClose(): void }) {
  const t = useT();
  const { settings, connection } = snapshot;
  const online = connection === "online";

  useEffect(() => {
    if (online) void controller.settings.load();
  }, [online, controller]);

  // The radio counts the sleep timer down; read it now and then to stay in step.
  const sleeping = (settings.sleep?.remaining ?? 0) > 0;
  useEffect(() => {
    if (!sleeping) return;
    const timer = setInterval(() => void controller.settings.refreshSleep(), 30_000);
    return () => clearInterval(timer);
  }, [sleeping, controller]);

  const loading = settings.status === "loading" && !settings.device;
  // Keyboard and screen reader users land on the new view's title.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);

  return (
    <section className="settings" aria-labelledby="settings-title">
      <div className="settings__header">
        <button type="button" className="button button--ghost button--small" onClick={onClose}>
          <Icon name="back" size={18} />
          {t("settings.back")}
        </button>
        <h2 id="settings-title" ref={title} tabIndex={-1}>
          {t("settings.title")}
        </h2>
      </div>
      {loading && (
        <p className="muted" role="status">
          {t("settings.loading")}
        </p>
      )}
      {settings.status === "error" && (
        <div className="muted">
          <p>{t("settings.error")}</p>
          <button
            type="button"
            className="button button--ghost"
            onClick={() => void controller.settings.load()}
          >
            {t("settings.retry")}
          </button>
        </div>
      )}
      {settings.device && (
        <div className="settings-grid">
          <NameCard snapshot={snapshot} controller={controller} />
          <SleepCard snapshot={snapshot} controller={controller} />
          <EqCard snapshot={snapshot} controller={controller} />
          <QualityCard snapshot={snapshot} controller={controller} />
          <ClockCard snapshot={snapshot} controller={controller} />
          <LanguageCard snapshot={snapshot} controller={controller} />
          <NetworkCard snapshot={snapshot} controller={controller} />
          <PinCard snapshot={snapshot} controller={controller} />
          <DeviceCard snapshot={snapshot} controller={controller} />
          <TroubleshootCard snapshot={snapshot} controller={controller} />
        </div>
      )}
    </section>
  );
}

function NameCard({ snapshot, controller }: Props) {
  const t = useT();
  const id = useId();
  const registry = useRegistry();
  const [name, setName] = useState(snapshot.name);
  const [saved, setSaved] = useState(false);
  const trimmed = name.trim();
  const tooLong = encoder.encode(trimmed).length > NAME_MAX_BYTES;
  const unchanged = trimmed === snapshot.name;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    if (await controller.settings.rename(trimmed)) {
      registry.rename(snapshot.config.id, trimmed);
      setSaved(true);
    }
  }

  return (
    <form className="card settings-card" onSubmit={submit}>
      <h3>{t("settings.name.title")}</h3>
      <div className="field">
        <label htmlFor={id}>{t("settings.name.label")}</label>
        <input
          id={id}
          value={name}
          autoComplete="off"
          maxLength={NAME_MAX_BYTES}
          aria-invalid={tooLong}
          onChange={(e) => {
            setName(e.currentTarget.value);
            setSaved(false);
          }}
        />
        <p className="hint">{t("settings.name.hint", { max: NAME_MAX_BYTES })}</p>
      </div>
      {tooLong && <p className="form-error">{t("settings.name.tooLong")}</p>}
      <div className="form-actions">
        <button
          type="submit"
          className="button"
          disabled={!trimmed || tooLong || unchanged || snapshot.connection !== "online"}
        >
          {t("settings.name.save")}
        </button>
        {saved && (
          <span className="hint" role="status">
            {t("settings.saved")}
          </span>
        )}
      </div>
    </form>
  );
}

function SleepCard({ snapshot, controller }: Props) {
  const t = useT();
  const sleep = snapshot.settings.sleep;
  const now = useNow(1_000, (sleep?.remaining ?? 0) > 0);
  if (!sleep) return null;
  const left = Math.max(0, sleep.remaining - Math.floor((now - sleep.readAt) / 1000));
  const disabled = snapshot.connection !== "online" || snapshot.power === false;

  return (
    <div className="card settings-card">
      <h3>{t("settings.sleep.title")}</h3>
      <p className="muted" role="status">
        {left > 0
          ? t("settings.sleep.active", { minutes: Math.ceil(left / 60) })
          : t("settings.sleep.off")}
      </p>
      <ChipGroup label={t("settings.sleep.title")}>
        {SLEEP_MINUTES.map((minutes) => (
          <button
            key={minutes}
            type="button"
            className="chip"
            disabled={disabled}
            onClick={() => void controller.settings.setSleep(minutes)}
          >
            {t("settings.sleep.minutes", { minutes })}
          </button>
        ))}
        {left > 0 && (
          <button
            type="button"
            className="chip"
            disabled={disabled}
            onClick={() => void controller.settings.setSleep(0)}
          >
            {t("settings.sleep.cancel")}
          </button>
        )}
      </ChipGroup>
    </div>
  );
}

function EqCard({ snapshot, controller }: Props) {
  const t = useT();
  const id = useId();
  const eq = snapshot.settings.eq;
  if (!eq) return null;
  const disabled = snapshot.connection !== "online";
  const custom = eq.current === 0;

  return (
    <div className="card settings-card">
      <h3>{t("settings.eq.title")}</h3>
      <ChipGroup label={t("settings.eq.presets")}>
        {eq.presets.map((preset) => (
          <button
            key={preset.key}
            type="button"
            className="chip"
            aria-pressed={preset.key === eq.current}
            disabled={disabled}
            onClick={() => void controller.settings.selectEq(preset.key)}
          >
            {preset.label || t("settings.eq.preset", { key: preset.key })}
          </button>
        ))}
      </ChipGroup>
      {custom &&
        eq.bands.map((band) => {
          const value = band.value ?? 0;
          return (
            <div className="eq-band" key={band.key}>
              <label htmlFor={`${id}-${band.key}`}>{band.label}</label>
              <input
                id={`${id}-${band.key}`}
                className="slider"
                type="range"
                min={band.min}
                max={band.max}
                step={1}
                value={value}
                disabled={disabled}
                onChange={(e) =>
                  void controller.settings.setEqBand(band.key, Number(e.currentTarget.value))
                }
              />
              <output htmlFor={`${id}-${band.key}`}>{value > 0 ? `+${value}` : value}</output>
            </div>
          );
        })}
      {!custom && eq.bands.length > 0 && <p className="hint">{t("settings.eq.customHint")}</p>}
      {eq.loudness !== undefined && (
        <label className="toggle">
          <input
            type="checkbox"
            checked={eq.loudness}
            disabled={disabled}
            onChange={(e) => void controller.settings.setLoudness(e.currentTarget.checked)}
          />
          {t("settings.eq.loudness")}
        </label>
      )}
    </div>
  );
}

const QUALITIES = ["LOW", "NORMAL", "HIGH"] as const;

function QualityCard({ snapshot, controller }: Props) {
  const t = useT();
  const quality = snapshot.settings.quality;
  if (!quality) return null;
  return (
    <div className="card settings-card">
      <h3>{t("settings.quality.title")}</h3>
      <p className="hint">{t("settings.quality.hint")}</p>
      <ChipGroup label={t("settings.quality.title")}>
        {QUALITIES.map((value) => (
          <button
            key={value}
            type="button"
            className="chip"
            aria-pressed={quality.value === value}
            disabled={snapshot.connection !== "online"}
            onClick={() => void controller.settings.setQuality(value)}
          >
            {t(`settings.quality.${value}`)}
          </button>
        ))}
      </ChipGroup>
    </div>
  );
}

const SOURCE_LABELS: Record<ClockSource, MessageId> = {
  SNTP: "settings.clock.source.SNTP",
  DAB: "settings.clock.source.DAB",
  FM: "settings.clock.source.FM",
  MANUAL: "settings.clock.source.MANUAL",
};

function ClockCard({ snapshot, controller }: Props) {
  const t = useT();
  const intl = useIntl();
  const id = useId();
  const clock = snapshot.settings.clock;
  const now = useNow(1_000, clock !== undefined);
  if (!clock) return null;
  const disabled = snapshot.connection !== "online";
  const time = radioTime(clock, now);
  const zone = currentZone(clock);

  return (
    <div className="card settings-card">
      <h3>{t("settings.clock.title")}</h3>
      {time && (
        <p className="clock-now">
          <span className="clock-now__time">
            {intl.formatTime(time, {
              hour: "numeric",
              minute: "2-digit",
              ...(clock.format ? { hour12: clock.format === "12" } : {}),
            })}
          </span>
          <span className="muted">{intl.formatDate(time, { dateStyle: "full" })}</span>
        </p>
      )}
      {clock.format && (
        <ChipGroup label={t("settings.clock.format")}>
          {(["24", "12"] as const).map((format) => (
            <button
              key={format}
              type="button"
              className="chip"
              aria-pressed={clock.format === format}
              disabled={disabled}
              onClick={() => void controller.settings.setClockFormat(format)}
            >
              {t(format === "24" ? "settings.clock.24h" : "settings.clock.12h")}
            </button>
          ))}
        </ChipGroup>
      )}
      {clock.sources.length > 0 && (
        <div className="field">
          <label htmlFor={`${id}-source`}>{t("settings.clock.source")}</label>
          <select
            id={`${id}-source`}
            value={clock.source ?? ""}
            disabled={disabled}
            onChange={(e) =>
              void controller.settings.setClockSource(e.currentTarget.value as ClockSource)
            }
          >
            {!clock.source && <option value="" />}
            {clock.sources.map((source) => (
              <option key={source} value={source}>
                {t(SOURCE_LABELS[source])}
              </option>
            ))}
          </select>
        </div>
      )}
      {clock.source === "SNTP" && clock.zones.length > 0 && (
        <div className="field">
          <label htmlFor={`${id}-zone`}>{t("settings.clock.zone")}</label>
          <select
            id={`${id}-zone`}
            value={zone?.key ?? ""}
            disabled={disabled}
            onChange={(e) => void controller.settings.setTimeZone(Number(e.currentTarget.value))}
          >
            {!zone && <option value="" />}
            {clock.zones.map((z) => (
              <option key={z.key} value={z.key}>
                {zoneLabel(z)}
              </option>
            ))}
          </select>
        </div>
      )}
      {clock.source === "SNTP" && clock.dst !== undefined && (
        <label className="toggle">
          <input
            type="checkbox"
            checked={clock.dst}
            disabled={disabled}
            onChange={(e) => void controller.settings.setDst(e.currentTarget.checked)}
          />
          {t("settings.clock.dst")}
        </label>
      )}
      {clock.source === "MANUAL" && (
        <button
          type="button"
          className="button button--ghost"
          disabled={disabled}
          onClick={() => void controller.settings.setDateTime(new Date())}
        >
          {t("settings.clock.useDevice")}
        </button>
      )}
    </div>
  );
}

function LanguageCard({ snapshot, controller }: Props) {
  const t = useT();
  const id = useId();
  const language = snapshot.settings.language;
  if (!language) return null;
  return (
    <div className="card settings-card">
      <h3>{t("settings.language.title")}</h3>
      <div className="field">
        <label htmlFor={id}>{t("settings.language.label")}</label>
        <select
          id={id}
          value={language.current ?? ""}
          disabled={snapshot.connection !== "online"}
          onChange={(e) => void controller.settings.setLanguage(Number(e.currentTarget.value))}
        >
          {language.current === undefined && <option value="" />}
          {language.options.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label}
            </option>
          ))}
        </select>
        <p className="hint">{t("settings.language.hint")}</p>
      </div>
    </div>
  );
}

function DeviceCard({ snapshot, controller }: Props) {
  const t = useT();
  const { device, update } = snapshot.settings;
  if (!device) return null;
  const rows: [MessageId, string][] = [
    ["settings.device.model", device.model],
    ["settings.device.version", device.version],
    ["settings.device.radioId", device.radioId],
    ["settings.device.serial", device.serial],
  ];

  return (
    <div className="card settings-card">
      <h3>{t("settings.device.title")}</h3>
      <dl className="facts">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      <p className="hint">
        <a href={speakerPageUrl(snapshot.config.host)} target="_blank" rel="noreferrer">
          {t("settings.device.page")}
        </a>{" "}
        {t("settings.device.pageHint")}
      </p>
      <div className="update-check">
        <button
          type="button"
          className="button button--ghost button--small"
          disabled={update?.status === "checking" || snapshot.connection !== "online"}
          onClick={() => void controller.settings.checkUpdate()}
        >
          {t(update?.status === "checking" ? "settings.update.checking" : "settings.update.check")}
        </button>
        <UpdateResult update={update} />
      </div>
    </div>
  );
}

/**
 * "Unstick speaker", "Look for speakers again", "Reconnect to Wi-Fi" and "Copy details"
 * (`Troubleshooter`).
 */
function TroubleshootCard({ snapshot, controller }: Props) {
  const t = useT();
  const registry = useRegistry();
  const proxy = useOptionalPreferences()?.proxy;
  const { groups } = useMultiroom();
  const look = useLookAgain();
  const { step, groupName, unstick } = snapshot.troubleshoot;
  const [copy, setCopy] = useState<"idle" | "reading" | "copied" | "failed">("idle");
  const id = snapshot.config.id;
  const busy = ["checking", "reconnecting", "restarting", "verifying"].includes(step);
  const finished = step === "done" || step === "failed";
  const online = snapshot.connection === "online";
  // A speaker in a group can be grouped; one on a cable has no Wi-Fi band to change.
  const canReconnect =
    snapshot.settings.network?.connection !== "ethernet" &&
    !groups.some((g) => [g.server, ...g.clients].some((s) => s.radioId === id));

  useEffect(() => {
    if (!finished) return;
    const timer = setTimeout(() => controller.troubleshoot.dismiss(), RESULT_MS);
    return () => clearTimeout(timer);
  }, [finished, controller]);
  useEffect(() => {
    if (copy !== "copied" && copy !== "failed") return;
    const timer = setTimeout(() => setCopy("idle"), RESULT_MS);
    return () => clearTimeout(timer);
  }, [copy]);

  /** The other saved speakers of its group, read for the report too. */
  function groupTargets(): ReportTarget[] {
    const group = groups.find((g) => [g.server, ...g.clients].some((s) => s.radioId === id));
    if (!group) return [];
    return [group.server, ...group.clients].flatMap((speaker) => {
      const other = speaker.radioId !== id ? registry.controller(speaker.radioId) : undefined;
      if (!other) return [];
      const role = speaker === group.server ? "leader" : "member";
      return [reportTarget(other.getSnapshot(), other.client, role)];
    });
  }

  async function copyDetails() {
    setCopy("reading");
    const header = [
      `Muga ${APP_VERSION} · ${browserName(navigator.userAgent)} · ${proxy ? "through the proxy" : "direct"}`,
    ];
    const text = controller.troubleshoot.report(groupTargets()).then((report) => {
      const now = reportText(report, header);
      return unstick
        ? `${now}\n\n--- Last "Unstick speaker" ---\n${reportText({ ...unstick, history: [] }, [])}`
        : now;
    });
    try {
      // Written as the report arrives: the click still counts, though reading takes seconds.
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
        const blob = text.then((value) => new Blob([value], { type: "text/plain" }));
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      } else {
        await navigator.clipboard.writeText(await text);
      }
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  const unstickLabel: MessageId =
    step === "checking"
      ? "settings.troubleshoot.checking"
      : step === "reconnecting"
        ? "settings.troubleshoot.reconnecting"
        : step === "restarting"
          ? "settings.troubleshoot.restarting"
          : step === "verifying"
            ? "settings.troubleshoot.verifying"
            : "settings.troubleshoot.unstick";

  return (
    <div className="card settings-card">
      <h3>{t("settings.troubleshoot.title")}</h3>
      <div className="fixes">
        <div className="fix">
          <div className="fix__text">
            <p className="fix__title">{t("settings.troubleshoot.unstickTitle")}</p>
            <p className="hint">{t("settings.troubleshoot.unstickHint")}</p>
          </div>
          {step !== "confirmGroup" && (
            <button
              type="button"
              className="button button--ghost button--small fix__action"
              disabled={busy || !online}
              onClick={() => void controller.troubleshoot.start(groupTargets())}
            >
              {busy && <span className="spinner spinner--small" aria-hidden="true" />}
              {t(unstickLabel)}
            </button>
          )}
          {step === "confirmGroup" && (
            <div className="fix__confirm" role="alert">
              <p>{t("settings.troubleshoot.group", { group: groupName || snapshot.name })}</p>
              <div className="fix__buttons">
                <button
                  type="button"
                  className="button button--small"
                  onClick={() => void controller.troubleshoot.confirm()}
                >
                  {t("settings.troubleshoot.unstickAnyway")}
                </button>
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={() => controller.troubleshoot.cancel()}
                >
                  {t("settings.troubleshoot.cancel")}
                </button>
              </div>
            </div>
          )}
          {finished && (
            <p
              className={`fix__result${step === "failed" ? " fix__result--failed" : ""}`}
              role="status"
            >
              <Icon name={step === "done" ? "check" : "alert"} size={16} />
              {t(`settings.troubleshoot.${step}`)}
            </p>
          )}
        </div>

        <div className="fix">
          <div className="fix__text">
            <p className="fix__title">{t("settings.troubleshoot.lookTitle")}</p>
            <p className="hint">{t("settings.troubleshoot.lookHint")}</p>
          </div>
          <button
            type="button"
            className="button button--ghost button--small fix__action"
            disabled={look.status === "looking"}
            onClick={look.look}
          >
            {look.status === "looking" && (
              <span className="spinner spinner--small" aria-hidden="true" />
            )}
            {t(
              look.status === "looking" ? "groups.lookAgain.looking" : "settings.troubleshoot.look",
            )}
          </button>
          {look.status === "done" && (
            <p className="fix__result" role="status">
              <Icon name="check" size={16} />
              {t("settings.troubleshoot.found", { count: look.found })}
            </p>
          )}
        </div>

        {canReconnect && (
          <div className="fix">
            <div className="fix__text">
              <p className="fix__title">{t("reconnect.title")}</p>
              <p className="hint">{t("reconnect.hint")}</p>
            </div>
            <ReconnectButton radioId={id} />
            <ReconnectResult radioId={id} />
          </div>
        )}
      </div>

      <p className="hint fix__footer">
        <button
          type="button"
          className="text-button"
          disabled={copy === "reading" || !online}
          onClick={() => void copyDetails()}
        >
          {t(
            copy === "reading"
              ? "settings.troubleshoot.copying"
              : copy === "copied"
                ? "settings.troubleshoot.copied"
                : copy === "failed"
                  ? "settings.troubleshoot.copyFailed"
                  : "settings.troubleshoot.copy",
          )}
        </button>{" "}
        {t("settings.troubleshoot.copyHint")}
      </p>
    </div>
  );
}

/** What the radio found at its own last check: Muga only reads it (ADR 0007). */
function UpdateResult({ update }: { update: UpdateCheck | undefined }) {
  const t = useT();
  if (!update || update.status === "checking") return null;
  if (update.status === "available") {
    return (
      <div role="status">
        <p>
          {t(update.important ? "settings.update.important" : "settings.update.available", {
            version: update.version,
          })}
        </p>
        {update.summary && <p className="hint">{update.summary}</p>}
      </div>
    );
  }
  return (
    <p role="status">
      {update.status === "updating"
        ? t("settings.update.updating", { progress: update.progress })
        : t(`settings.update.${update.status}`)}
    </p>
  );
}
