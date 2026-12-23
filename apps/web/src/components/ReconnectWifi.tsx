import { useEffect } from "react";
import { useIntl } from "react-intl";
import { useT } from "../i18n/index.tsx";
import { useMultiroom, useRadio, useRegistry } from "../radio/hooks.ts";
import type { ExpectedSpeaker } from "../radio/troubleshoot.ts";
import { Icon } from "./Icon.tsx";

/** How long a result stays on screen: reconnecting takes minutes, so it outlasts the others. */
const RESULT_MS = 60_000;

interface Props {
  radioId: string;
}

/**
 * "Reconnect to Wi-Fi" for a saved speaker, with its progress in the button. `named`: the button
 * says which speaker, as in the group editor.
 */
export function ReconnectButton({ radioId, named = false }: Props & { named?: boolean }) {
  const t = useT();
  const registry = useRegistry();
  const { speakers } = useMultiroom();
  const radio = useRadio(radioId);
  if (!radio) return null;
  const { snapshot, controller } = radio;
  const { step } = snapshot.troubleshoot.wifi;
  const busy = step !== "idle" && step !== "done";

  /** The other saved speakers that are online: the ones it should find. */
  function expected(): ExpectedSpeaker[] {
    return speakers.flatMap((s) =>
      s.radioId !== undefined &&
      s.radioId !== radioId &&
      registry.controller(s.radioId)?.getSnapshot().connection === "online"
        ? [{ udn: s.udn, name: s.name }]
        : [],
    );
  }

  async function reconnect() {
    await controller.troubleshoot.reconnectWifi(expected());
    // Every speaker's list, so groups see what changed.
    await registry.multiroom.refresh(true).catch(() => undefined);
  }

  return (
    <button
      type="button"
      className="button button--ghost button--small fix__action"
      disabled={busy || snapshot.connection !== "online"}
      onClick={() => void reconnect()}
    >
      {busy && <span className="spinner spinner--small" aria-hidden="true" />}
      {busy
        ? t(`reconnect.${step}`)
        : named
          ? t("reconnect.buttonFor", { name: snapshot.name })
          : t("reconnect.button")}
    </button>
  );
}

/** What came of the last "Reconnect to Wi-Fi", for a minute. */
export function ReconnectResult({ radioId }: Props) {
  const t = useT();
  const intl = useIntl();
  const radio = useRadio(radioId);
  const controller = radio?.controller;
  const wifi = radio?.snapshot.troubleshoot.wifi;
  const done = wifi?.step === "done";

  useEffect(() => {
    if (!done || !controller) return;
    const timer = setTimeout(() => controller.troubleshoot.dismissWifi(), RESULT_MS);
    return () => clearTimeout(timer);
  }, [done, controller]);

  if (!radio || !wifi?.outcome || !done) return null;
  const { outcome } = wifi;
  const tone =
    outcome === "finds"
      ? ""
      : outcome === "failed" || outcome === "lost"
        ? " fix__result--failed"
        : " fix__result--note";
  return (
    <p className={`fix__result${tone}`} role="status">
      <Icon name={outcome === "finds" ? "check" : "alert"} size={16} />
      {t(`reconnect.${outcome}`, {
        name: radio.snapshot.name,
        names: intl.formatList(wifi.missing, { type: "conjunction" }),
      })}
    </p>
  );
}
