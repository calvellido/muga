import {
  type FsapiClient,
  isFsapiError,
  readMultiroomDevices,
  type ScalarPath,
} from "@muga/fsapi-core";

/** A speaker to read for a status report: the one in trouble, or a member of its group. */
export interface ReportTarget {
  role: "speaker" | "leader" | "member";
  name: string;
  host: string;
  model: string;
  firmware: string;
  /** Source labels by `sys.mode` key. */
  modes: Readonly<Record<number, string>>;
  volumeSteps: number;
  client: FsapiClient;
}

/** Something Muga saw happen to a speaker, kept in memory for status reports. */
export interface HistoryEvent {
  at: number;
  text: string;
}

export interface Reading {
  at: number;
  /** Decoded values by node path; nodes the radio didn't answer are left out. */
  values: Partial<Record<StateNode, string | number>>;
  /** The radio's hidden diagnostics (`netRemote.debug.*`), by short name. */
  debug: Partial<Record<DebugName, number>>;
  /** Why nothing could be read. */
  error?: string;
}

export interface SpeakerReport extends Omit<ReportTarget, "client"> {
  /** The speakers it lists, the only ones it can add to a group, or why its list failed. */
  sees: string[] | { error: string } | undefined;
  first: Reading;
  /** Read a few seconds after `first`, so counters become rates. */
  second: Reading | undefined;
}

export interface StatusReport {
  at: number;
  /** The speaker in trouble first, then the rest of its group. */
  speakers: SpeakerReport[];
  /** The speaker once "Unstick speaker" was done. */
  after?: Reading;
  history: HistoryEvent[];
}

const STATE_NODES = [
  "netRemote.sys.power",
  "netRemote.sys.mode",
  "netRemote.sys.state",
  "netRemote.sys.audio.volume",
  "netRemote.sys.audio.mute",
  "netRemote.sys.net.wlan.rssi",
  "netRemote.play.status",
  "netRemote.play.errorStr",
  "netRemote.play.info.name",
  "netRemote.play.info.text",
  "netRemote.play.info.artist",
  "netRemote.play.info.duration",
  "netRemote.play.position",
  "netRemote.spotify.status",
  "netRemote.spotify.loggedInState",
  "netRemote.spotify.lastError",
  "netRemote.spotify.bitRate",
  "netRemote.multiroom.group.state",
  "netRemote.multiroom.group.name",
  "netRemote.multiroom.group.attachedClients",
  "netRemote.multiroom.device.clientIndex",
  "netRemote.multiroom.device.clientStatus",
  "netRemote.multiroom.device.serverStatus",
  "netRemote.multiroom.client.status0",
  "netRemote.multiroom.client.status1",
  "netRemote.multiroom.client.status2",
  "netRemote.multiroom.client.status3",
] as const satisfies readonly ScalarPath[];

type StateNode = (typeof STATE_NODES)[number];

/**
 * Hidden diagnostics, in every radio's node table but not in UNDOK's catalog, so read untyped:
 * numbers, or decimal text (frontier-firmware doc 03 §4).
 */
const DEBUG_NODES = {
  uptime: "netRemote.debug.sys.uptime",
  audioGaps: "netRemote.debug.sys.numi2sptsdisconts",
  freeSockets: "netRemote.debug.freesocketnumber",
  linkRx: "netRemote.debug.datarate.rxkbps",
  linkTx: "netRemote.debug.datarate.txkbps",
  received: "netRemote.debug.astclient.debugstats.numrxok",
  lost: "netRemote.debug.astclient.debugstats.numlostpkts",
  repeats: "netRemote.debug.astclient.debugstats.numrepeatrequests",
  sent: "netRemote.debug.astserver.txdebugstats.numbufssent",
  inSync: "netRemote.debug.sntpclient.synchronisedwithmaster",
  offset: "netRemote.debug.sntpclient.lastbestmeasurement.theta",
  jitter: "netRemote.debug.sntpclient.offsetjitter",
} as const;

type DebugName = keyof typeof DEBUG_NODES;

/** Seconds since the radio started; undefined when it doesn't say. */
export async function readUptime(client: FsapiClient): Promise<number | undefined> {
  const raw = await client.getMultipleRaw([DEBUG_NODES.uptime]).catch(() => new Map());
  const entry = raw.get(DEBUG_NODES.uptime);
  const value = entry && !isFsapiError(entry) ? Number(entry.text.trim()) : Number.NaN;
  return Number.isFinite(value) ? value : undefined;
}

/** `sys.mode` when a group member plays its leader's stream. */
const NO_MODE = 4_294_967_295;

export async function readSpeaker(client: FsapiClient, now: () => number): Promise<Reading> {
  const at = now();
  try {
    const { values } = await client.getMultiple(STATE_NODES);
    const debug: Reading["debug"] = {};
    const names = Object.keys(DEBUG_NODES) as DebugName[];
    // An old radio without them answers each one FS_NODE_DOES_NOT_EXIST; a report goes on without.
    const raw = await client
      .getMultipleRaw(names.map((name) => DEBUG_NODES[name]))
      .catch(() => new Map());
    for (const name of names) {
      const entry = raw.get(DEBUG_NODES[name]);
      const value = entry && !isFsapiError(entry) ? Number(entry.text.trim()) : Number.NaN;
      if (Number.isFinite(value)) debug[name] = value;
    }
    return { at, values: values as Reading["values"], debug };
  } catch (error) {
    return { at, values: {}, debug: {}, error: isFsapiError(error) ? error.kind : String(error) };
  }
}

/** Reads each speaker twice, `gapMs` apart, all at once. */
export async function readReport(
  targets: readonly ReportTarget[],
  history: HistoryEvent[],
  options: { gapMs: number; now: () => number },
): Promise<StatusReport> {
  const at = options.now();
  const firsts = await Promise.all(targets.map((t) => readSpeaker(t.client, options.now)));
  const lists = await Promise.all(targets.map((t) => readSees(t.client)));
  await sleep(options.gapMs);
  const seconds = await Promise.all(
    targets.map((t, i) =>
      firsts[i]?.error ? Promise.resolve(undefined) : readSpeaker(t.client, options.now),
    ),
  );
  return {
    at,
    speakers: targets.map(({ client: _, ...target }, i) => ({
      ...target,
      sees: lists[i],
      first: firsts[i] ?? { at, values: {}, debug: {}, error: "unread" },
      second: seconds[i],
    })),
    history,
  };
}

/** Names in its multiroom list; undefined for a radio without multiroom. */
async function readSees(client: FsapiClient): Promise<SpeakerReport["sees"]> {
  try {
    return (await readMultiroomDevices(client)).map((d) => d.name || d.ip);
  } catch (error) {
    if (isFsapiError(error, "status") && error.fsStatus === "FS_NODE_DOES_NOT_EXIST")
      return undefined;
    return { error: isFsapiError(error) ? (error.fsStatus ?? error.kind) : String(error) };
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Text

const pad = (n: number) => String(n).padStart(2, "0");

function clock(at: number): string {
  const d = new Date(at);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function dateTime(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${clock(at)}`;
}

function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} days ${h % 24} h`;
}

const mmss = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
};

/** Per second between two readings, or undefined without both. */
function rate(name: DebugName, a: Reading, b: Reading | undefined): number | undefined {
  const x = a.debug[name];
  const y = b?.debug[name];
  if (x === undefined || y === undefined || !b || b.at <= a.at) return undefined;
  return Math.max(0, (y - x) / ((b.at - a.at) / 1000));
}

const perSecond = (value: number) => `${Math.round(value * 10) / 10}/s`;

function source(values: Reading["values"], modes: SpeakerReport["modes"]): string | undefined {
  const mode = values["netRemote.sys.mode"];
  if (mode === undefined) return undefined;
  if (mode === NO_MODE) return "no source of its own";
  return typeof mode === "number" && modes[mode] ? `${modes[mode]} (mode ${mode})` : `mode ${mode}`;
}

const join = (parts: (string | undefined | false)[]) => parts.filter(Boolean).join(" · ");

/** What a reading says about playback and the speaker, one fact group per line. */
function readingLines(
  speaker: Omit<SpeakerReport, "first" | "second">,
  first: Reading,
  second?: Reading,
): string[] {
  if (first.error) return [`Couldn't be read: ${first.error}`];
  const v = first.values;
  const d = second?.debug ?? first.debug;
  const lines: string[] = [];

  lines.push(
    join([
      d.uptime !== undefined && `Up ${duration(d.uptime)}`,
      v["netRemote.sys.net.wlan.rssi"] !== undefined &&
        `Wi-Fi signal ${v["netRemote.sys.net.wlan.rssi"]}`,
      d.linkRx !== undefined &&
        `link ${Math.round(d.linkRx / 1000)}/${Math.round((d.linkTx ?? 0) / 1000)} Mbit/s`,
      d.freeSockets !== undefined && `${d.freeSockets} free connections`,
      d.audioGaps !== undefined && `${d.audioGaps} audio output gaps`,
      v["netRemote.sys.state"] === "SAPU_MODE" && "IN UPDATE MODE",
    ]),
  );

  const name = String(v["netRemote.play.info.name"] ?? "").trim();
  const artist = String(v["netRemote.play.info.artist"] ?? "").trim();
  const text = String(v["netRemote.play.info.text"] ?? "").trim();
  const position = v["netRemote.play.position"];
  const length = v["netRemote.play.info.duration"];
  lines.push(
    join([
      v["netRemote.sys.power"] !== undefined &&
        (v["netRemote.sys.power"] === "ON" ? "Power on" : "Standby"),
      source(v, speaker.modes),
      v["netRemote.play.status"] !== undefined && String(v["netRemote.play.status"]),
      name && `"${name}"${artist ? ` - ${artist}` : ""}`,
      !artist && text && text !== name && `"${text}"`,
      typeof position === "number" &&
        (position > 0 || (typeof length === "number" && length > 0)) &&
        `${mmss(position)}${typeof length === "number" && length > 0 ? ` / ${mmss(length)}` : ""}`,
      v["netRemote.sys.audio.volume"] !== undefined &&
        `volume ${v["netRemote.sys.audio.volume"]}/${speaker.volumeSteps - 1}`,
      v["netRemote.sys.audio.mute"] !== undefined &&
        (v["netRemote.sys.audio.mute"] === "MUTE" ? "MUTED" : "not muted"),
    ]),
  );
  const playError = String(v["netRemote.play.errorStr"] ?? "").trim();
  if (playError) lines.push(`Play error: "${playError}"`);

  if (v["netRemote.spotify.status"] !== undefined) {
    lines.push(
      `Spotify: ${join([
        `status ${v["netRemote.spotify.status"]}`,
        v["netRemote.spotify.loggedInState"] !== undefined &&
          `logged in ${v["netRemote.spotify.loggedInState"]}`,
        v["netRemote.spotify.lastError"] !== undefined &&
          `last error ${v["netRemote.spotify.lastError"]}`,
        v["netRemote.spotify.bitRate"] !== undefined &&
          `bit rate ${v["netRemote.spotify.bitRate"]}`,
      ])}`,
    );
  }

  const role = v["netRemote.multiroom.group.state"];
  const group = String(v["netRemote.multiroom.group.name"] ?? "").trim();
  if (role === "CLIENT") {
    lines.push(
      `Multiroom: member of "${group}" (${join([
        v["netRemote.multiroom.device.clientIndex"] !== undefined &&
          `member ${v["netRemote.multiroom.device.clientIndex"]}`,
        v["netRemote.multiroom.device.clientStatus"] !== undefined &&
          `status ${v["netRemote.multiroom.device.clientStatus"]}`,
      ])})`,
    );
    const received = second ? rate("received", first, second) : undefined;
    lines.push(
      `  Audio from the leader: ${join([
        received !== undefined && `receiving ${perSecond(received)}`,
        d.received !== undefined && `${d.received} received`,
        d.lost !== undefined && `${d.lost} lost`,
        d.repeats !== undefined && `${d.repeats} repeats asked`,
        d.inSync !== undefined && (d.inSync ? "clock in sync" : "CLOCK NOT IN SYNC"),
        d.offset !== undefined && `offset ${(d.offset * 1000).toFixed(1)} ms`,
        d.jitter !== undefined && `jitter ${(d.jitter * 1000).toFixed(1)} ms`,
      ])}`,
    );
  } else if (role === "SERVER") {
    const members = [0, 1, 2, 3]
      .map((n) => [n, v[`netRemote.multiroom.client.status${n}` as StateNode]] as const)
      .filter(([, status]) => status !== undefined)
      .map(([n, status]) => `member ${n} ${status}`);
    lines.push(
      `Multiroom: leads "${group}" (${join([
        v["netRemote.multiroom.group.attachedClients"] !== undefined &&
          `${v["netRemote.multiroom.group.attachedClients"]} attached`,
        v["netRemote.multiroom.device.serverStatus"] !== undefined &&
          `${v["netRemote.multiroom.device.serverStatus"]}`,
        ...members,
      ])})`,
    );
    const sent = second ? rate("sent", first, second) : undefined;
    if (sent !== undefined || d.sent !== undefined) {
      lines.push(
        `  Audio to the members: ${join([
          sent !== undefined && `sending ${perSecond(sent)}`,
          d.sent !== undefined && `${d.sent} sent`,
        ])}`,
      );
    }
  } else if (role !== undefined) {
    lines.push("Multiroom: not in a group");
  }
  return lines.filter(Boolean);
}

const ROLE_TITLE: Record<SpeakerReport["role"], string> = {
  speaker: "Speaker",
  leader: "Its group's leader",
  member: "In its group",
};

/** The report as plain text, to paste into an issue or a message. */
export function reportText(report: StatusReport, header: readonly string[]): string {
  const lines = [...header, `Read at ${dateTime(report.at)}`];
  for (const speaker of report.speakers) {
    lines.push(
      "",
      `${ROLE_TITLE[speaker.role]}: ${join([
        speaker.name,
        speaker.model,
        speaker.firmware,
        speaker.host,
      ])}`,
    );
    for (const line of readingLines(speaker, speaker.first, speaker.second)) {
      lines.push(`  ${line}`);
    }
    const { sees } = speaker;
    if (Array.isArray(sees)) lines.push(`  Sees: ${sees.length > 0 ? sees.join(", ") : "nobody"}`);
    else if (sees) lines.push(`  Sees: nobody (its list failed: ${sees.error})`);
  }
  const [speaker] = report.speakers;
  if (report.after && speaker) {
    lines.push("", `After "Unstick speaker" (${clock(report.after.at)}):`);
    for (const line of readingLines(speaker, report.after)) lines.push(`  ${line}`);
  }
  if (report.history.length > 0) {
    lines.push("", "What Muga saw (oldest first):");
    for (const event of report.history) lines.push(`  ${clock(event.at)} ${event.text}`);
  }
  return lines.join("\n");
}

/** `Chrome 158`, `Firefox 157`, `Safari 19`: enough to tell browsers apart in a report. */
export function browserName(userAgent: string): string {
  const names: Record<string, string> = {
    Edg: "Edge",
    OPR: "Opera",
    CriOS: "Chrome",
    FxiOS: "Firefox",
  };
  const named = /(Edg|OPR|CriOS|FxiOS|Firefox|Chrome)\/(\d+)/.exec(userAgent);
  if (named) return `${names[named[1] ?? ""] ?? named[1]} ${named[2]}`;
  const safari = /Version\/(\d+).*Safari\//.exec(userAgent);
  return safari ? `Safari ${safari[1]}` : "unknown browser";
}
