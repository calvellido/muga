import type { MultiroomDevice } from "@muga/fsapi-core";
import {
  type MultiroomNetworkOptions,
  type SimulatedHome,
  startSimulatedHome,
  startSimulator,
} from "@muga/fsapi-sim";
import { afterEach, describe, expect, it, vi } from "vitest";
import { matchSpeaker } from "../src/radio/multiroom.ts";
import { RadioRegistry } from "../src/radio/registry.ts";

const homes: SimulatedHome[] = [];
const registries: RadioRegistry[] = [];
const NO_WAITS = { create: 0, add: 0, destroy: 0, streamable: 0 };

afterEach(async () => {
  for (const r of registries.splice(0)) r.stop();
  await Promise.all(homes.splice(0).map((h) => h.close()));
});

/** A home of `speakers`, of which the first `saved` are connected to a registry. */
async function setup(speakers = 3, saved = speakers, network: MultiroomNetworkOptions = {}) {
  const home = await startSimulatedHome({ speakers, network });
  homes.push(home);
  const registry = new RadioRegistry({
    controller: { activeIntervalMs: 60_000, backgroundIntervalMs: 60_000, reportGapMs: 5 },
    multiroom: { intervalMs: 60_000, settleMs: 0, waits: NO_WAITS },
  });
  registries.push(registry);
  const ids: string[] = [];
  for (const sim of home.speakers.slice(0, saved)) ids.push((await registry.connect(sim.host)).id);
  // Every speaker online, then the network read once.
  await Promise.all(ids.map((id) => registry.controller(id)?.refreshNow()));
  await registry.multiroom.refresh(true);
  return { home, registry, directory: registry.multiroom, ids };
}

const device = (udn: string, ip = ""): MultiroomDevice => ({
  udn,
  ip,
  name: "",
  syncVersion: "",
  groupId: "",
  groupName: "",
  role: "NO_GROUP",
  clientNumber: undefined,
  stereo: { id: "", role: "INDEPENDENT", name: "" },
});

describe("matchSpeaker", () => {
  const radios = [
    { config: { id: "002261AABBCC", host: "192.0.2.10", pin: "1234", name: "" }, udn: "" },
    {
      config: { id: "192.0.2.11", host: "192.0.2.11", pin: "1234", name: "" },
      udn: "uuid:3dcc7100-f76c-11dd-87af-002261ddeeff",
    },
    { config: { id: "x", host: "http://192.0.2.12:80/fsapi", pin: "1234", name: "" }, udn: "" },
  ];

  it("finds a saved speaker by the end of its UDN, its UPnP UDN or its address", () => {
    expect(matchSpeaker(device("46C19E4A-472B-11E1-9F67-002261aabbcc"), radios)).toBe(
      "002261AABBCC",
    );
    expect(matchSpeaker(device("46C19E4A-472B-11E1-9F67-002261DDEEFF"), radios)).toBe("192.0.2.11");
    expect(matchSpeaker(device("46C19E4A-472B-11E1-9F67-000000000000", "192.0.2.12"), radios)).toBe(
      "x",
    );
    expect(matchSpeaker(device("46C19E4A-472B-11E1-9F67-000000000000", "192.0.2.99"), radios)).toBe(
      undefined,
    );
  });
});

describe("MultiroomDirectory", () => {
  it("tells the app when a speaker starts finding another", async () => {
    let apart = true;
    const { home, directory, ids } = await setup(2, 2, { sees: () => !apart });
    expect(directory.reach(ids[0])?.size).toBe(0);
    const changed = vi.fn();
    directory.subscribe(changed);

    apart = false;
    // Any listed change makes the simulated speakers list each other again.
    const [sim] = home.speakers;
    sim?.set("netRemote.sys.info.friendlyName", String(sim.get("netRemote.sys.info.friendlyName")));
    await directory.refresh(true);
    expect(directory.reach(ids[0])?.size).toBe(1);
    expect(changed).toHaveBeenCalled();
  });

  it("lists the network's speakers, saved or not", async () => {
    const { directory, ids } = await setup(3, 2);
    const { status, speakers, groups } = directory.getSnapshot();
    expect(status).toBe("ready");
    expect(groups).toEqual([]);
    expect(speakers.map((s) => [s.name, s.radioId])).toEqual([
      ["Living room", ids[0]],
      ["Kitchen", ids[1]],
      ["Bedroom", undefined],
    ]);
  });

  it("creates a group and shows it through its server", async () => {
    const { home, registry, directory, ids } = await setup();
    const [living, kitchen, bedroom] = home.speakers;
    const [livingId = "", kitchenId = "", bedroomId = ""] = ids;
    expect(
      await directory.create(livingId, [kitchen?.udn ?? "", bedroom?.udn ?? ""], "Downstairs"),
    ).toBe(true);
    const [group] = directory.getSnapshot().groups;
    expect(group?.name).toBe("Downstairs");
    expect(group?.server.radioId).toBe(livingId);
    expect(group?.clients.map((c) => [c.radioId, c.clientNumber])).toEqual([
      [kitchenId, 0],
      [bedroomId, 1],
    ]);
    expect(directory.groupOf(bedroomId)?.id).toBe(group?.id);

    registry.select(kitchenId);
    registry.selectGroupOf(kitchenId);
    expect(registry.getSnapshot()).toMatchObject({ activeId: livingId, activeGroupId: group?.id });

    // The server's controller now reads the group's volumes too.
    const server = registry.controller(livingId);
    await server?.refreshNow();
    // The master volume reads as the members' average.
    expect(server?.getSnapshot().mixer).toEqual({
      master: 10,
      clients: [
        { volume: 10, muted: false },
        { volume: 6, muted: false },
        { volume: 0, muted: false },
        { volume: 0, muted: false },
      ],
    });
    await server?.mixer.setClientVolume(1, 9);
    expect(bedroom?.get("netRemote.sys.audio.volume")).toBe(9);
    // 14, 10 and 9 average 11: a master of 7 takes 4 steps off each, as real radios do.
    await server?.mixer.setMaster(7);
    expect(living?.get("netRemote.sys.audio.volume")).toBe(10);
    expect(kitchen?.get("netRemote.sys.audio.volume")).toBe(6);
    expect(home.speakers[2]?.get("netRemote.sys.audio.volume")).toBe(5);
    await server?.mixer.setGroupMute(true, [0, 1]);
    expect(kitchen?.get("netRemote.sys.audio.mute")).toBe(1);
    expect(living?.get("netRemote.sys.audio.mute")).toBe(1);

    registry.select(livingId);
    expect(registry.getSnapshot().activeGroupId).toBeUndefined();
    expect(server?.getSnapshot().mixer).toBeUndefined();
  });

  it("finds speakers that only another saved speaker knows of", async () => {
    // As on real radios: Living room doesn't know Bedroom, and nobody lists itself.
    const { home, registry, directory, ids } = await setup(3, 2, {
      sees: (viewer, speaker) => !(viewer.endsWith("000001") && speaker.endsWith("000003")),
    });
    const [livingId = "", kitchenId = ""] = ids;
    registry.select(livingId);
    await directory.refresh(true);
    expect(directory.getSnapshot().speakers.map((s) => [s.name, s.radioId])).toEqual([
      ["Living room", livingId],
      ["Kitchen", kitchenId],
      ["Bedroom", undefined],
    ]);
    expect(directory.getSnapshot().speakers[2]?.udn).toBe(home.speakers[2]?.udn);
  });

  it("keeps a speaker whose own list fails and that no other speaker lists", async () => {
    // As after a power cut: Living room knows of nobody and fails its list; nobody lists it.
    const alone = (udn: string) => udn.endsWith("000001");
    const { home, directory, ids } = await setup(3, 3, {
      sees: (viewer, speaker) => !alone(viewer) && !alone(speaker),
    });
    home.speakers[0]?.setBlocked(["netRemote.multiroom.device.listAll"], true);
    await directory.refresh(true);
    const [livingId = ""] = ids;
    expect(directory.speaker(livingId)?.role).toBe("NO_GROUP");
    expect(directory.reach(livingId)?.size).toBe(0);

    // It can't add anyone it doesn't list, and the empty group it made is removed again.
    const kitchen = home.speakers[1]?.udn ?? "";
    expect(await directory.create(livingId, [kitchen], "Downstairs")).toBe(false);
    expect(directory.getSnapshot().lastError).toMatchObject({
      failed: [{ name: "Kitchen", unseen: true }],
      undone: true,
    });
    expect(directory.groupOf(livingId)).toBeUndefined();
    expect(home.speakers[0]?.get("netRemote.multiroom.group.state")).toBe(0);
  });

  it("adds the speakers it can, and says which it couldn't and why", async () => {
    // Living room doesn't list Bedroom (as on two Wi-Fi bands that don't pass discovery).
    const { home, registry, directory, ids } = await setup(3, 3, {
      sees: (viewer, speaker) => !(viewer.endsWith("000001") && speaker.endsWith("000003")),
    });
    const [livingId = "", kitchenId = "", bedroomId = ""] = ids;
    const [, kitchen = "", bedroom = ""] = home.speakers.map((s) => s.udn);
    expect(directory.reach(livingId)?.has(bedroom.toUpperCase())).toBe(false);

    expect(await directory.create(livingId, [kitchen, bedroom], "Downstairs")).toBe(false);
    expect(directory.getSnapshot().lastError).toMatchObject({
      failed: [{ name: "Bedroom", unseen: true }],
      undone: false,
    });
    expect(directory.groupOf(kitchenId)?.server.radioId).toBe(livingId);
    expect(directory.groupOf(bedroomId)).toBeUndefined();

    // Both sides keep it for status reports.
    const history = (await registry.controller(livingId)?.troubleshoot.report())?.history;
    expect(history?.map((e) => e.text)).toEqual(
      expect.arrayContaining([
        'group "Downstairs": added Kitchen',
        'group "Downstairs": couldn\'t add Bedroom (not in its list)',
      ]),
    );
  });

  it("finds a speaker left in a group that's gone, and takes it out", async () => {
    const { home, directory, ids } = await setup(3, 3);
    const [livingId = "", kitchenId = ""] = ids;
    const kitchen = home.speakers[1]?.udn ?? "";
    expect(await directory.create(livingId, [kitchen], "Downstairs")).toBe(true);

    home.network.strand(kitchen);
    await directory.refresh(true);
    // One read could be a change in progress.
    expect(directory.getSnapshot().stale).toEqual([]);
    await directory.refresh(true);
    expect(directory.getSnapshot().stale).toEqual([
      { radioId: kitchenId, groupName: "Downstairs" },
    ]);

    expect(await directory.leaveStale(kitchenId)).toBe(true);
    expect(home.speakers[1]?.get("netRemote.multiroom.group.state")).toBe(0);
    expect(directory.getSnapshot().stale).toEqual([]);
  });

  it("shows groups at once from the speakers' own state, while their lists lag", async () => {
    const { home, directory, ids } = await setup(3, 3, { listDelayMs: 60_000 });
    const [livingId = "", kitchenId = "", bedroomId = ""] = ids;
    const udns = home.speakers.map((s) => s.udn);
    expect(await directory.create(livingId, udns.slice(1), "Downstairs")).toBe(true);
    const [group] = directory.getSnapshot().groups;
    expect(group?.server.radioId).toBe(livingId);
    expect(group?.clients.map((c) => [c.radioId, c.clientNumber])).toEqual([
      [kitchenId, 0],
      [bedroomId, 1],
    ]);
  });

  it("refuses to group from a source that can't be shared", async () => {
    const { home, directory, ids } = await setup(2);
    // Kitchen plays DAB.
    expect(await directory.create(ids[1] ?? "", [home.speakers[0]?.udn ?? ""], "Group 1")).toBe(
      false,
    );
    expect(directory.getSnapshot().lastError?.message).toMatch(/can't be shared/);
    expect(directory.getSnapshot().groups).toEqual([]);
  });

  it("adds and removes clients, and renames with the view following", async () => {
    const { home, registry, directory, ids } = await setup(4);
    const [living, kitchen, bedroom, study] = home.speakers.map((s) => s.udn);
    const [livingId = ""] = ids;
    await directory.create(livingId, [kitchen ?? ""], "Downstairs");
    const first = directory.getSnapshot().groups[0];
    registry.selectGroup(first?.id ?? "");

    // The server is always kept, even when it's passed among the clients.
    await directory.edit(first?.id ?? "", {
      name: "Downstairs",
      clients: [living ?? "", bedroom ?? "", study ?? ""],
    });
    let group = directory.getSnapshot().groups[0];
    expect(group?.id).toBe(first?.id);
    expect(group?.server.radioId).toBe(livingId);
    expect(group?.clients.map((c) => c.name)).toEqual(["Bedroom", "Study"]);

    // A new name builds the group again, with a new id; the view follows it.
    await directory.edit(group?.id ?? "", {
      name: "Ground floor",
      clients: [bedroom ?? "", study ?? ""],
    });
    group = directory.getSnapshot().groups[0];
    expect(group?.name).toBe("Ground floor");
    expect(group?.id).not.toBe(first?.id);
    expect(group?.clients.map((c) => c.name)).toEqual(["Bedroom", "Study"]);
    expect(registry.getSnapshot()).toMatchObject({ activeId: livingId, activeGroupId: group?.id });

    // No clients left: ungrouped.
    await directory.edit(group?.id ?? "", { name: "Ground floor", clients: [] });
    expect(directory.getSnapshot().groups).toEqual([]);
    expect(registry.getSnapshot().activeGroupId).toBeUndefined();
  });

  it("leaves and ungroups, and the view goes back to the speaker", async () => {
    const { home, registry, directory, ids } = await setup(3);
    const [livingId = "", kitchenId = "", bedroomId = ""] = ids;
    const udns = home.speakers.map((s) => s.udn);
    await directory.create(livingId, udns.slice(1), "Downstairs");
    registry.selectGroupOf(livingId);

    // A client leaves.
    expect(await directory.leave(kitchenId)).toBe(true);
    expect(directory.getSnapshot().groups[0]?.clients.map((c) => c.radioId)).toEqual([bedroomId]);

    // The server can't leave a group that goes on: leaving ungroups everyone.
    await directory.edit(directory.getSnapshot().groups[0]?.id ?? "", {
      name: "Downstairs",
      clients: udns.slice(1),
    });
    expect(directory.getSnapshot().groups[0]?.clients).toHaveLength(2);
    expect(await directory.leave(livingId)).toBe(true);
    expect(directory.getSnapshot().groups).toEqual([]);
    expect(registry.getSnapshot()).toMatchObject({ activeId: livingId, activeGroupId: undefined });

    await directory.create(livingId, udns.slice(1), "Downstairs");
    const group = directory.getSnapshot().groups[0];
    expect(await directory.dissolve(group?.id ?? "")).toBe(true);
    expect(directory.getSnapshot().groups).toEqual([]);
    expect(home.speakers[1]?.get("netRemote.multiroom.group.state")).toBe(0);
  });

  it("reads the list again when a speaker it doesn't list yet comes online", async () => {
    // Two networks, so each speaker lists only itself, and no timer reads it again.
    const sims = await Promise.all(
      ["Kitchen", "Living room"].map((name, i) =>
        startSimulator({
          profile: {
            values: {
              "netRemote.sys.info.friendlyName": name,
              "netRemote.sys.info.radioId": `00226100000${i + 1}`,
            },
          },
        }),
      ),
    );
    const registry = new RadioRegistry({
      controller: { activeIntervalMs: 60_000, backgroundIntervalMs: 60_000 },
      multiroom: { intervalMs: 60_000, settleMs: 0 },
    });
    registries.push(registry);
    try {
      const kitchen = await registry.connect(sims[0]?.host ?? "");
      await vi.waitFor(() => expect(registry.multiroom.speaker(kitchen.id)).toBeDefined());
      const living = await registry.connect(sims[1]?.host ?? "");
      await vi.waitFor(() =>
        expect(registry.multiroom.speaker(living.id)?.name).toBe("Living room"),
      );
    } finally {
      await Promise.all(sims.map((s) => s.close()));
    }
  });

  it("reports when no saved speaker has multiroom", async () => {
    const sim = await startSimulator({
      profile: {
        missingNodes: [
          "netRemote.multiroom.device.listAll",
          "netRemote.multiroom.device.listAllVersion",
        ],
      },
    });
    const registry = new RadioRegistry({
      controller: { activeIntervalMs: 60_000, backgroundIntervalMs: 60_000 },
      multiroom: { intervalMs: 60_000, settleMs: 0 },
    });
    registries.push(registry);
    try {
      const { id } = await registry.connect(sim.host);
      await registry.controller(id)?.refreshNow();
      await registry.multiroom.refresh(true);
      expect(registry.multiroom.getSnapshot().status).toBe("unsupported");
    } finally {
      await sim.close();
    }
  });
});
