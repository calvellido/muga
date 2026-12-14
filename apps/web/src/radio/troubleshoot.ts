import type { FsapiClient } from "@muga/fsapi-core";
import type { BrowseSession } from "./browse.ts";
import { type ReportTarget, readReport, readSpeaker, type StatusReport } from "./diagnostics.ts";
import type { RadioContext, RadioSnapshot, TroubleshootState } from "./types.ts";

export interface TroubleshootOptions {
  /** How long the radio stays in standby before it's turned on again. */
  standbyMs?: number;
  /** Between the two readings of a status report. */
  reportGapMs?: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

  constructor(
    private readonly ctx: RadioContext,
    private readonly browse: BrowseSession,
    options: TroubleshootOptions = {},
  ) {
    this.standbyMs = options.standbyMs ?? 3_000;
    this.reportGapMs = options.reportGapMs ?? 3_000;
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
}
