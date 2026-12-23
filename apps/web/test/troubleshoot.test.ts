import { type SimReconnect, type SimulatedHome, startSimulatedHome } from "@muga/fsapi-sim";
import { afterEach, describe, expect, it } from "vitest";
import {
  browserName,
  type Reading,
  reportText,
  type StatusReport,
} from "../src/radio/diagnostics.ts";
import { RadioRegistry } from "../src/radio/registry.ts";
import { simulatedRadio } from "./support.ts";

const setup = simulatedRadio();
const fast = { controller: { standbyMs: 5, reportGapMs: 5 } };

describe("unstick speaker", () => {
  it("frees the session, then turns the radio off and on again in the same source", async () => {
    const { sim, controller } = await setup(fast);
    await controller.setMode(3);
    await controller.refreshNow();
    const before = sim.requests.length;

    await controller.troubleshoot.start();

    const steps = sim.requests
      .slice(before)
      .filter((r) => !["GET", "GET_MULTIPLE", "LIST_GET_NEXT"].includes(r.verb))
      .map((r) => `${r.verb} ${r.node ?? ""}`.trim());
    expect(steps).toEqual([
      "CREATE_SESSION",
      "DELETE_SESSION",
      "SET netRemote.sys.power",
      "SET netRemote.sys.power",
    ]);
    expect(sim.sessionId).toBeUndefined();
    expect(sim.get("netRemote.sys.power")).toBe(1);
    expect(sim.get("netRemote.sys.mode")).toBe(3);
    expect(controller.getSnapshot().troubleshoot.step).toBe("done");
  });

  it("keeps the speaker as it was before, and after", async () => {
    const { controller } = await setup(fast);
    await controller.troubleshoot.start();
    const { unstick } = controller.getSnapshot().troubleshoot;
    const [speaker] = unstick?.speakers ?? [];
    expect(speaker?.first.values["netRemote.sys.power"]).toBe("ON");
    expect(speaker?.first.values["netRemote.multiroom.group.state"]).toBe("NO_GROUP");
    expect(speaker?.second).toBeDefined();
    expect(unstick?.after?.values["netRemote.sys.power"]).toBe("ON");
    const later = await controller.troubleshoot.report();
    expect(later.history.map((e) => e.text)).toEqual(
      expect.arrayContaining(["unstick started", "unstick done"]),
    );
  });

  it("asks first when the radio is in a multiroom group", async () => {
    const { sim, controller } = await setup(fast);
    sim.set("netRemote.multiroom.group.state", "CLIENT");
    sim.set("netRemote.multiroom.group.name", "Kitchen");

    await controller.troubleshoot.start();
    expect(controller.getSnapshot().troubleshoot).toMatchObject({
      step: "confirmGroup",
      groupName: "Kitchen",
    });
    expect(sim.requests.some((r) => r.verb === "CREATE_SESSION")).toBe(false);

    controller.troubleshoot.cancel();
    expect(controller.getSnapshot().troubleshoot.step).toBe("idle");

    await controller.troubleshoot.start();
    await controller.troubleshoot.confirm();
    expect(controller.getSnapshot().troubleshoot.step).toBe("done");
    expect(sim.get("netRemote.sys.power")).toBe(1);
  });

  it("reads a report at any time, with what Muga saw happen", async () => {
    const { controller } = await setup(fast);
    await controller.setPower(false);
    const report = await controller.troubleshoot.report();
    expect(report.speakers[0]?.first.values["netRemote.sys.power"]).toBe("OFF");
    expect(report.history.map((e) => e.text)).toContain("standby");
  });
});

describe("report text", () => {
  const at = new Date(2026, 11, 14, 21, 43, 0).getTime();
  const reading = (offset: number, received: number): Reading => ({
    at: at + offset,
    values: {
      "netRemote.sys.power": "ON",
      "netRemote.sys.mode": 4_294_967_295,
      "netRemote.play.status": "PLAYING",
      "netRemote.sys.audio.volume": 12,
      "netRemote.sys.audio.mute": "NOT_MUTE",
      "netRemote.sys.net.wlan.rssi": 22,
      "netRemote.multiroom.group.state": "CLIENT",
      "netRemote.multiroom.group.name": "Group 1",
      "netRemote.multiroom.device.clientIndex": 0,
    },
    debug: { uptime: 11_520, received, lost: 355, inSync: 1, offset: -0.00031, freeSockets: 22 },
  });
  const report: StatusReport = {
    at,
    speakers: [
      {
        role: "speaker",
        name: "Kitchen",
        host: "192.0.2.10",
        model: "ICD2018",
        firmware: "V2.13.21c",
        modes: { 4: "Spotify" },
        volumeSteps: 32,
        sees: ["Living room", "Bedroom"],
        first: reading(0, 1_000),
        second: reading(3_000, 1_000),
      },
    ],
    after: { at: at + 60_000, values: { "netRemote.sys.power": "ON" }, debug: {} },
    history: [{ at: at - 60_000, text: "offline" }],
  };

  it("says what the speaker reported, with counters as rates", () => {
    const text = reportText(report, ["Muga 2.4.0 · Chrome 158 · direct"]);
    expect(text).toContain("Speaker: Kitchen · ICD2018 · V2.13.21c · 192.0.2.10");
    expect(text).toContain("Up 3 h 12 min · Wi-Fi signal 22 · 22 free connections");
    expect(text).toContain("Power on · no source of its own · PLAYING · volume 12/31 · not muted");
    expect(text).toContain('Multiroom: member of "Group 1" (member 0)');
    expect(text).toContain("receiving 0/s · 1000 received · 355 lost · clock in sync");
    expect(text).toContain("Sees: Living room, Bedroom");
    expect(text).toContain('After "Unstick speaker" (21:44:00):');
    expect(text).toContain("21:42:00 offline");
  });

  it("names the browser", () => {
    const chrome =
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
    const safari =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1";
    expect(browserName(chrome)).toBe("Chrome 158");
    expect(browserName(safari)).toBe("Safari 19");
    expect(browserName("")).toBe("unknown browser");
  });
});

describe("reconnect to Wi-Fi", () => {
  const homes: SimulatedHome[] = [];
  const registries: RadioRegistry[] = [];
  afterEach(async () => {
    for (const r of registries.splice(0)) r.stop();
    await Promise.all(homes.splice(0).map((h) => h.close()));
  });

  /**
   * Three speakers; the first on the 5 GHz band, where the others, on 2.4 GHz, can't find it.
   * `effect`: what the first does when its settings are committed.
   */
  async function setup(effect: SimReconnect) {
    let firstBand = 5;
    const band = (udn: string) => (udn.endsWith("000001") ? firstBand : 2.4);
    const home = await startSimulatedHome({
      speakers: 3,
      network: { sees: (viewer, speaker) => band(viewer) === band(speaker) },
    });
    homes.push(home);
    const [first, ...rest] = home.speakers;
    if (!first) throw new Error("no speakers");
    first.reconnectOnCommit(effect);
    const registry = new RadioRegistry({
      controller: {
        activeIntervalMs: 60_000,
        backgroundIntervalMs: 60_000,
        reconnect: { probeMs: 10, leaveMs: 300, returnMs: 600, listenMs: 300 },
      },
      multiroom: { intervalMs: 60_000, settleMs: 0 },
    });
    registries.push(registry);
    const ids: string[] = [];
    for (const sim of home.speakers) ids.push((await registry.connect(sim.host)).id);
    await Promise.all(ids.map((id) => registry.controller(id)?.refreshNow()));
    const controller = registry.controller(ids[0]);
    if (!controller) throw new Error("not connected");
    const expected = rest.map((sim) => ({
      udn: sim.udn,
      name: String(sim.get("netRemote.sys.info.friendlyName")),
    }));
    /** The router puts it on the other band as it reconnects. */
    const moveTo = (to: number) => {
      firstBand = to;
    };
    return { first, controller, expected, moveTo };
  }

  it("reapplies the settings as they are, and says when it then finds every speaker", async () => {
    const { first, controller, expected, moveTo } = await setup({ offlineMs: 50 });
    const reconnecting = controller.troubleshoot.reconnectWifi(expected);
    moveTo(2.4);
    await reconnecting;

    expect(controller.getSnapshot().troubleshoot.wifi).toEqual({
      step: "done",
      outcome: "finds",
      missing: [],
    });
    expect(first.networkCommits).toEqual([expect.objectContaining({ dhcp: true, wifi: true })]);
    expect(first.networkCommits[0]?.ssid).toBeUndefined();
    const { history } = await controller.troubleshoot.report();
    expect(history.map((e) => e.text)).toEqual(
      expect.arrayContaining(["Wi-Fi reconnect started", "Wi-Fi reconnect: finds"]),
    );
  });

  it("names the speakers it still can't find, back on the same band", async () => {
    const { controller, expected } = await setup({ offlineMs: 50 });
    await controller.troubleshoot.reconnectWifi(expected);
    expect(controller.getSnapshot().troubleshoot.wifi).toEqual({
      step: "done",
      outcome: "missing",
      missing: expected.map((s) => s.name),
    });
  });

  it("tells a restart from a reconnect", async () => {
    const { controller, expected } = await setup({ offlineMs: 50, restart: true });
    await controller.troubleshoot.reconnectWifi(expected);
    expect(controller.getSnapshot().troubleshoot.wifi.outcome).toBe("restarted");
  });

  it("says when the speaker ignored it, or didn't come back", async () => {
    const ignored = await setup({ offlineMs: 0 });
    await ignored.controller.troubleshoot.reconnectWifi(ignored.expected);
    expect(ignored.first.networkCommits).toHaveLength(1);
    expect(ignored.controller.getSnapshot().troubleshoot.wifi.outcome).toBe("ignored");

    const lost = await setup({ offlineMs: 2_000 });
    await lost.controller.troubleshoot.reconnectWifi(lost.expected);
    expect(lost.controller.getSnapshot().troubleshoot.wifi.outcome).toBe("lost");
  });

  it("leaves a speaker on a cable alone", async () => {
    const { first, controller, expected } = await setup({ offlineMs: 50 });
    first.set("netRemote.sys.net.wired.interfaceEnable", "INTERFACE_ENABLE");
    await controller.troubleshoot.reconnectWifi(expected);
    expect(controller.getSnapshot().troubleshoot.wifi.outcome).toBe("wired");
    expect(first.networkCommits).toEqual([]);
  });
});
