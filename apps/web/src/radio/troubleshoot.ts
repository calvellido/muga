import { type FsapiClient, isFsapiError, readMultiroomDevices } from "@muga/fsapi-core";
import type { BrowseSession } from "./browse.ts";
import {
  type ReportTarget,
  readReport,
  readSpeaker,
  readUptime,
  type StatusReport,
} from "./diagnostics.ts";
import type { RadioContext, RadioSnapshot, TroubleshootState, WifiReconnect } from "./types.ts";

/** "Reconnect to Wi-Fi": how long each wait lasts. */
export interface ReconnectTimings {
  /** Between checks on the speaker. Default 2000 ms. */
  probeMs: number;
  /** For it to drop off after its settings are reapplied; it took up to 10 s. Default 20 s. */
  leaveMs: number;
  /** For it to come back; a restart took 2.5 minutes. Default 4 minutes. */
  returnMs: number;
  /** For it to find the other speakers, which search every 30 s. Default 90 s. */
  listenMs: number;
}

export interface TroubleshootOptions {
  /** How long the radio stays in standby before it's turned on again. */
  standbyMs?: number;
  /** Between the two readings of a status report. */
  reportGapMs?: number;
  reconnect?: Partial<ReconnectTimings>;
}

/** A speaker the reconnected one should find. */
export interface ExpectedSpeaker {
  udn: string;
  name: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const key = (udn: string) => udn.trim().toUpperCase();
/** A check on a speaker that's there answers well within this. */
const PROBE_TIMEOUT_MS = 3_000;
/** The radio may drop off the network before it answers the commit. */
const COMMIT_TIMEOUT_MS = 5_000;

/** A speaker as a status report reads it. */
export function reportTarget(
  snapshot: RadioSnapshot,
  client: FsapiClient,
  role: ReportTarget["role"],
): ReportTarget {
  return {
    role,
    name: snapshot.name,
    host: snapshot.config.host,
    model: snapshot.settings.device?.model || snapshot.model,
    firmware: snapshot.settings.device?.version || snapshot.version,
    modes: Object.fromEntries(snapshot.modes.map((m) => [m.key, m.label.trim()])),
    volumeSteps: snapshot.volumeSteps,
    client,
  };
}

/**
 * "Unstick speaker", for a radio that says it plays but stays silent. Reads a status report,
 * then takes the radio's single FSAPI session and gives it up, so a session another app left
 * behind is gone, and puts the radio in standby and back on, which restarts its audio and its
 * Spotify Connect player. A true reboot isn't offered: the only node that reboots the radio,
 * `sys.net.commitChanges`, also applies network settings.
 */
export class Troubleshooter {
  private readonly standbyMs: number;
  private readonly reportGapMs: number;
  private readonly timings: ReconnectTimings;

  constructor(
    private readonly ctx: RadioContext,
    private readonly browse: BrowseSession,
    options: TroubleshootOptions = {},
  ) {
    this.standbyMs = options.standbyMs ?? 3_000;
    this.reportGapMs = options.reportGapMs ?? 3_000;
    this.timings = {
      probeMs: 2_000,
      leaveMs: 20_000,
      returnMs: 240_000,
      listenMs: 90_000,
      ...options.reconnect,
    };
  }

  private get state(): TroubleshootState {
    return this.ctx.snapshot().troubleshoot;
  }

  private set(patch: Partial<TroubleshootState>): void {
    this.ctx.update({ troubleshoot: { ...this.state, ...patch } });
  }

  private get busy(): boolean {
    return !["idle", "done", "failed", "confirmGroup"].includes(this.state.step);
  }

  /**
   * A status report of this radio and `group`, the other speakers of its multiroom group, each
   * read twice so that counters become rates.
   */
  report(group: readonly ReportTarget[] = []): Promise<StatusReport> {
    const self = reportTarget(this.ctx.snapshot(), this.ctx.client, "speaker");
    return readReport([self, ...group], this.ctx.history(), {
      gapMs: this.reportGapMs,
      now: () => this.ctx.now(),
    });
  }

  /**
   * Reads the report, then unsticks the radio. A radio in a multiroom group waits for `confirm`,
   * since the other speakers of the group may go quiet too.
   */
  async start(group: readonly ReportTarget[] = []): Promise<void> {
    if (this.busy) return;
    this.set({ step: "checking", groupName: undefined });
    const unstick = await this.report(group);
    const values = unstick.speakers[0]?.first.values ?? {};
    const role = values["netRemote.multiroom.group.state"];
    if (role === "CLIENT" || role === "SERVER") {
      const name = String(values["netRemote.multiroom.group.name"] ?? "");
      this.set({ step: "confirmGroup", unstick, groupName: name });
      return;
    }
    this.set({ unstick });
    await this.unstick();
  }

  confirm(): Promise<void> {
    return this.state.step === "confirmGroup" ? this.unstick() : Promise.resolve();
  }

  cancel(): void {
    if (this.state.step === "confirmGroup") this.set({ step: "idle", groupName: undefined });
  }

  /** Clears a result once it has been shown. */
  dismiss(): void {
    if (this.state.step === "done" || this.state.step === "failed") this.set({ step: "idle" });
  }

  private async unstick(): Promise<void> {
    const { client } = this.ctx;
    const modeKey = this.ctx.snapshot().modeKey;
    this.ctx.note("unstick started");
    try {
      this.set({ step: "reconnecting" });
      // The radio keeps one session: taking it ends the one another app holds.
      await client.deleteSession(await client.createSession());

      this.set({ step: "restarting" });
      await client.set("netRemote.sys.power", "OFF");
      this.browse.invalidate();
      this.ctx.update({ power: false });
      await sleep(this.standbyMs);
      await client.set("netRemote.sys.power", "ON");
      this.ctx.update({ power: true });
      if (modeKey !== undefined && (await client.get("netRemote.sys.mode")) !== modeKey) {
        await client.set("netRemote.sys.mode", modeKey);
      }

      this.set({ step: "verifying" });
      await sleep(this.reportGapMs);
      const after = await readSpeaker(client, () => this.ctx.now());
      const { unstick } = this.state;
      this.set({ step: "done", unstick: unstick && { ...unstick, after } });
      this.ctx.note("unstick done");
    } catch (error) {
      this.set({ step: "failed" });
      this.ctx.fail("unstick", error);
    } finally {
      this.ctx.refreshInfo();
      this.ctx.playbackChanged();
    }
  }

  /**
   * "Reconnect to Wi-Fi": reapplies the speaker's network settings as they are, with
   * `sys.net.commitChanges`, so it leaves the network and joins again, and the router picks its
   * Wi-Fi band anew. Then waits for it to find `expected`, the other speakers. Real radios
   * reconnected while they'd been up a while, ignored it for about 20 minutes after a restart,
   * and sometimes restarted instead (ADR 0008).
   */
  async reconnectWifi(expected: readonly ExpectedSpeaker[]): Promise<void> {
    const { step } = this.state.wifi;
    if (step !== "idle" && step !== "done") return;
    const { client } = this.ctx;
    const { probeMs, leaveMs, returnMs, listenMs } = this.timings;
    const wifi = (patch: Partial<WifiReconnect>) =>
      this.set({ wifi: { ...this.state.wifi, ...patch } });
    const finish = (outcome: NonNullable<WifiReconnect["outcome"]>, missing: string[] = []) => {
      wifi({ step: "done", outcome, missing });
      this.ctx.note(
        `Wi-Fi reconnect: ${outcome}${missing.length ? ` (${missing.join(", ")})` : ""}`,
      );
    };
    wifi({ step: "leaving", outcome: undefined, missing: [] });
    this.ctx.note("Wi-Fi reconnect started");
    try {
      const { values } = await client.getMultiple([
        "netRemote.sys.net.wired.interfaceEnable",
        "netRemote.sys.net.ipConfig.dhcp",
      ]);
      if (values["netRemote.sys.net.wired.interfaceEnable"] === "INTERFACE_ENABLE") {
        return finish("wired");
      }
      const dhcp = values["netRemote.sys.net.ipConfig.dhcp"];
      if (dhcp === undefined) throw new Error("This speaker doesn't let apps apply its network.");
      const before = await readUptime(client);
      // Unchanged settings: committing them is enough to make the radio reconnect.
      await client.set("netRemote.sys.net.ipConfig.dhcp", dhcp);
      try {
        await client.set("netRemote.sys.net.commitChanges", "YES", {
          timeoutMs: COMMIT_TIMEOUT_MS,
        });
      } catch (error) {
        if (!isFsapiError(error, "timeout") && !isFsapiError(error, "network")) throw error;
      }

      if (!(await this.waitFor(false, leaveMs, probeMs))) {
        // It stayed: it may still have reconnected between two checks.
        const missing = this.missing(expected, await this.sees());
        return missing?.length === 0 ? finish("finds") : finish("ignored");
      }
      wifi({ step: "returning" });
      if (!(await this.waitFor(true, returnMs, probeMs))) return finish("lost");
      const after = await readUptime(client);
      const restarted = before !== undefined && after !== undefined && after < before;

      wifi({ step: "listening" });
      let missing = expected.map((s) => s.name);
      for (const until = Date.now() + listenMs; ; await sleep(probeMs)) {
        missing = this.missing(expected, await this.sees()) ?? missing;
        if (missing.length === 0 || Date.now() >= until) break;
      }
      if (missing.length === 0) finish("finds");
      else finish(restarted ? "restarted" : "missing", missing);
    } catch (error) {
      wifi({ step: "done", outcome: "failed", missing: [] });
      this.ctx.fail("reconnect", error);
    } finally {
      this.browse.invalidate();
      this.ctx.refreshInfo();
    }
  }

  /** Clears a "Reconnect to Wi-Fi" result once it has been shown. */
  dismissWifi(): void {
    if (this.state.wifi.step === "done") this.set({ wifi: { step: "idle", missing: [] } });
  }

  /** Checks the speaker every `probeMs` until it answers (`present`) or not; false after `ms`. */
  private async waitFor(present: boolean, ms: number, probeMs: number): Promise<boolean> {
    for (const until = Date.now() + ms; Date.now() < until; await sleep(probeMs)) {
      const answers = await this.ctx.client
        .getRaw("netRemote.sys.info.friendlyName", { timeoutMs: PROBE_TIMEOUT_MS })
        .then(
          () => true,
          () => false,
        );
      if (answers === present) return true;
    }
    return false;
  }

  /** The speakers it lists: none when the list fails, undefined when it can't be read. */
  private sees(): Promise<ReadonlySet<string> | undefined> {
    return readMultiroomDevices(this.ctx.client).then(
      (devices) => new Set(devices.map((d) => key(d.udn))),
      (error) =>
        isFsapiError(error, "status") && error.fsStatus === "FS_FAIL" ? new Set() : undefined,
    );
  }

  private missing(
    expected: readonly ExpectedSpeaker[],
    sees: ReadonlySet<string> | undefined,
  ): string[] | undefined {
    return sees && expected.filter((s) => !sees.has(key(s.udn))).map((s) => s.name);
  }
}
