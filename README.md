<p align="center">
  <img src="apps/web/public/icon.svg" width="96" height="96" alt="">
</p>

<h1 align="center">Muga</h1>

<p align="center">
  <strong>📻 Your internet radios, from any browser.</strong><br>
  A web app for the Frontier Silicon radios that the UNDOK app controls:<br>
  Roberts, Ruark, Silvercrest, Eliteline, Hama, Medion and many more.
</p>

<p align="center">
  <a href="https://muga.calvellido.es/"><img alt="Open the app: muga.calvellido.es" src="https://img.shields.io/badge/app-muga.calvellido.es-157552"></a>
  <a href="https://github.com/calvellido/muga/actions/workflows/ci.yml"><img alt="CI status" src="https://github.com/calvellido/muga/actions/workflows/ci.yml/badge.svg"></a>
  <a href="CHANGELOG.md"><img alt="Version" src="https://img.shields.io/github/v/tag/calvellido/muga?label=version&color=157552"></a>
  <a href="LICENSE"><img alt="Licence: MIT" src="https://img.shields.io/badge/licence-MIT-157552"></a>
  <img alt="Installable web app" src="https://img.shields.io/badge/PWA-installable-157552">
  <img alt="TypeScript, strict" src="https://img.shields.io/badge/TypeScript-strict-3178c6">
  <img alt="No cloud, no account" src="https://img.shields.io/badge/cloud-none-56665f">
</p>

<p align="center">
  <img src="docs/images/desktop.png" width="880" alt="Muga in a desktop browser: two speakers in the sidebar, Jazz Lounge 7 playing in the living room with its artwork and controls, and the Jazz folder of the internet radio menu next to it.">
</p>

*Muga* is Basque for "frontier".

Muga isn't affiliated with or endorsed by Frontier Smart or any radio vendor.

## ✨ What it does

- 🎵 **Now playing**, with artwork. Play, pause, stop, next, previous, shuffle and repeat, following what each radio supports.
- 🔊 **Volume, mute, standby.**
- 📡 **Sources**: internet radio, Spotify, DAB, FM, Bluetooth, AUX and whatever else your radio has.
- 🗂️ **Browse** each source's menu: folders, search and long lists, then tap to play.
- ⭐ **Presets**: recall them, save what's playing, delete and reorder (where the radio allows it).
- 📻 **FM tuner**: a dial, one-step buttons, and seek to the next station.
- 📶 **DAB scan**, with progress. Stations that can no longer be received are removed afterwards.
- 🏠 **Multiroom groups**: group speakers so they play the same thing in sync, with a group volume and a volume for each speaker. Add and remove speakers, rename, put the whole group in standby, or ungroup. Muga shows which speakers the leader can reach, and offers another leader when one reaches them all.
- 🔎 **Finds your speakers**: "Find speakers" looks for radios on your network, so there's no IP address to type. And when your router gives a speaker a new address, Muga finds it again.
- ⚙️ **Settings**: name, sleep timer, equalizer, the radio's own menu language, clock and time zone, streaming quality, and the speaker's PIN.
- 🌐 **Network**: how each speaker is connected, with its address and Wi-Fi signal. Move it to another Wi-Fi network or to a fixed address, and keep it reachable in standby.
- 🩺 **Troubleshooting**: "Unstick" a speaker that says it's playing but stays silent, look for speakers again, reconnect a speaker to Wi-Fi when it can't be grouped, and copy a detailed status report to share when something goes wrong.
- ℹ️ **Device info**: model, firmware, whether the radio has found a software update, and a link to the speaker's own web page.
- 📱 **Phone and desktop**, light or dark, and it installs as an app.
- 🌍 **English and Spanish**: your browser's language, or the one you pick in Muga settings.
- 🔒 **No account, no cloud, no tracking.** Your browser talks straight to your radios on your own network.

<p align="center">
  <img src="docs/images/phone-now-playing.png" width="260" alt="Muga on a phone in dark mode: Jazz Lounge 7 playing in the living room, with large artwork, playback controls and volume.">
  <img src="docs/images/phone-browse.png" width="260" alt="Muga on a phone in light mode: the Jazz folder of the internet radio menu, a list of stations with their logos.">
  <img src="docs/images/phone-settings.png" width="260" alt="Muga on a phone in dark mode: the settings for the living room speaker, with its name, sleep timer and equalizer presets.">
</p>

## 📲 Use it

1. Open **[muga.calvellido.es](https://muga.calvellido.es/)** in Chrome or Edge, on a computer or an Android phone.
2. Install it from the address bar or the browser menu.
3. Connect your first radio by its IP address and PIN, and allow local network access when the browser asks.

From then on the app works without the website. It talks straight to your radios on your network, and only checks the website for updates.

In Safari or Firefox, and on an iPhone or iPad, see [Where it works](#-where-it-works).

If a speaker can't join a group, the group editor says why. Usually the speakers are on different Wi-Fi bands (2.4 and 5 GHz), and the router doesn't let them find each other across bands. Restarting the router usually brings them back together. Without touching the router, "Reconnect to Wi-Fi", in the group editor or in the speaker's Troubleshooting, makes the speaker reconnect, and the router may then put it on the other band. That's up to the router, so it may take a few tries, and a speaker that restarted in the last 20 minutes or so may ignore it ([ADR 0008](docs/adr/0008-multiroom-groups.md)).

New features land at muga.calvellido.es first. **Muga 1**, the version with UNDOK parity, stays frozen at **[muga.calvellido.es/1/](https://muga.calvellido.es/1/)** in case anything goes wrong in the main one. It keeps its own speakers and settings, and installs as its own app.

## 🧭 Where it works

| Browser | From muga.calvellido.es | Served at home over plain HTTP |
| --- | --- | --- |
| Chrome and Edge, on a computer or Android | ✅ Installs as an app | ✅ |
| Firefox | ✅ With a [proxy at home](docs/proxy/README.md), or ⚠️ with a setting changed (below) | ✅ |
| Safari, and every browser on iPhone and iPad | ✅ With a [proxy at home](docs/proxy/README.md) | ✅ Add it to the home screen |

Radios answer over plain HTTP, and browsers block plain HTTP from secure (https) websites. Chrome and Edge make an exception for devices on your own network, once you allow it. Safari and Firefox are working towards the same. Until then, a small HTTPS proxy at home, such as Caddy on a Home Assistant box, reaches the radios for them: set it up with [this guide](docs/proxy/README.md) and enter its address in Muga settings. Or serve Muga at home instead: see "On a phone at home" below. Details are in [ADR 0012](docs/adr/0012-browsers-without-local-network-access.md).

> [!CAUTION]
> **Firefox, if you accept the trade-off:** open `about:config`, set `security.mixed_content.block_active_content` to `false`, and allow local network access when Firefox asks. This turns off a protection for every website, not only Muga, so it's best kept to a separate Firefox profile used only for Muga (`about:profiles`). Muga may still say the browser can't reach your radios; you can ignore that.

## 🚀 Try it

You need Node 22 or later and pnpm 10. No radio is needed to try it: Muga ships with a simulated one.

```sh
pnpm install
pnpm sim     # terminal 1: a simulated radio on 127.0.0.1:8099
pnpm web     # terminal 2: open http://localhost:5173 and connect 127.0.0.1:8099
```

To try multiroom, run `pnpm sim --speakers 4` instead: four simulated speakers on ports 8099 to 8102 that can be grouped. Connect one of them and the others show up under "On your network".

**With your own radios:** connect each one by its IP address and PIN (usually `1234`). You'll find the IP address in the radio's network settings menu. The browser and the radios must be on the same network.

**As an installed app:** `pnpm web:build && pnpm web:preview`, then open http://localhost:4173 and install it from the browser.

**On a phone at home, iPhone included:** `pnpm web:build && pnpm web:preview --host` serves it on your network over plain HTTP. Open the address it prints on the phone, and add it to the home screen (on an iPhone: Share, then Add to Home Screen). It needs that computer to be on.

## 🧰 What's inside

| Package | What it is |
| --- | --- |
| [`apps/web`](apps/web) | The web app: an installable PWA (React) that talks to radios directly from the browser |
| [`packages/fsapi-core`](packages/fsapi-core) | Typed FSAPI ("netRemote") client for browsers and Node: requests, XML parsing, catalog-based validation, lists, menus, sessions and notifications |
| [`packages/fsapi-sim`](packages/fsapi-sim) | A simulated radio over HTTP, with menus, presets, FM, DAB and settings, and simulated homes of speakers that group, for tests and hardware-free development |
| [`apps/cli`](apps/cli) | `muga`, a command-line tool for poking at radios |
| [`data/node-catalog.json`](data/node-catalog.json) | 284 FSAPI nodes (paths, types, flags, enums, list fields), the source of the generated types |

## 🛠️ Development

```sh
pnpm check                           # codegen check, typecheck, lint and tests
pnpm muga info 127.0.0.1:8099        # …or a real radio: pnpm muga info <radio-ip>
pnpm muga get 127.0.0.1:8099 play.status
pnpm muga set 127.0.0.1:8099 sys.audio.volume 12
pnpm muga list 127.0.0.1:8099 sys.caps.validModes
pnpm muga browse 127.0.0.1:8099 2 0  # the current source's menu, after entering folders 2 then 0
pnpm muga groups 127.0.0.1:8099      # multiroom: every speaker on the network and its group
pnpm muga nodes multiroom            # search the catalog offline
pnpm muga --help
pnpm bump patch                      # in every pull request: patch for a fix, minor for a feature
```

Using the library:

```ts
import { FsapiClient } from "@muga/fsapi-core";

const radio = new FsapiClient({ host: "192.0.2.10", pin: "1234" });
await radio.get("netRemote.play.status");          // "PLAYING" (typed enum name)
await radio.set("netRemote.play.control", "PAUSE"); // validated before sending
const modes = await radio.listAllItems("netRemote.sys.caps.validModes");
```

<details>
<summary><strong>How the node catalog works</strong></summary>

`data/node-catalog.json` holds protocol facts only. It was produced by `pnpm catalog:curate` from a private static analysis of the UNDOK app; the analysis itself isn't part of this repository. `pnpm gen` turns it into `packages/fsapi-core/src/generated/nodes.ts`, from which all value and list types are derived. Never edit the generated file: `pnpm check` fails when it's stale.

</details>

<details>
<summary><strong>Working with real radios</strong></summary>

- FSAPI is plain HTTP, with the PIN in the URL; the default PIN is `1234`. The radios answer with `Access-Control-Allow-Origin: *`, which is what makes a web app without a server possible ([ADR 0001](docs/adr/0001-hubless-direct-transport-first.md)).
- Browsing and presets move the radio's menu (`nav.state`, `nav.action.*`). That's harmless, but someone using the radio's own menu at the same time will see it jump, as with UNDOK.
- Plain GET/SET needs no session. `muga watch` and `NotificationSession` create the radio's **single** session, so other controllers (such as UNDOK) lose live updates while they run. "Unstick" takes the session and gives it up at once, to end one another app left behind ([ADR 0020](docs/adr/0020-troubleshooting-and-status-reports.md)).
- Group changes are SETs on the group's lead speaker, and every speaker in the group follows them. `muga groups` only reads.
- "Reconnect to Wi-Fi" writes the speaker's addressing back unchanged and commits it (`sys.net.commitChanges`), which makes it leave the network and join again. It sends no password and changes no setting ([ADR 0008](docs/adr/0008-multiroom-groups.md)).
- Writes are checked against the catalog and refused locally if they're invalid. Don't point automated tests at real radios for factory reset, firmware updates or network settings.

</details>

Every pull request raises the version with `pnpm bump` and describes the change in [`CHANGELOG.md`](CHANGELOG.md); CI checks both, and merging publishes the release ([ADR 0015](docs/adr/0015-versions-and-releases.md)). The site serves `main` at its root, and each stable major version listed in [`stable.json`](stable.json) at `/1/`, `/2/`, …, built from its release tag ([ADR 0018](docs/adr/0018-stable-versions.md)). Decisions are recorded in [`docs/adr`](docs/adr), and changes to the radios' firmware that would help are in [Radio firmware wishes](docs/radio-firmware-wishes.md). Never commit the UNDOK APK, decompiled sources, firmware images or analysis evidence; `.gitignore` blocks `*.apk` and `*.isu.bin` as a safety net.

## 📻 Tested radios

Muga has been checked on these radios. Others with the same Frontier Silicon platform should work, with features shown only where a radio reports them.

| Radio | Firmware | Notes |
| --- | --- | --- |
| Eliteline ICD2018 | V2.13.21c | FM and DAB (FM can be shared with a group), CD (the radio reports no track details), Bluetooth as a source, clock and menu-language settings |
| Ruark MRx | V2.14.35 | TIDAL, Deezer and Amazon Music sources, Bluetooth as a source, equalizer with loudness, streaming quality |
| Silvercrest SMRS35A1 | V2.11.11 | Internet radio, Spotify, AUX in |
| Silvercrest SMRS30A1 | V2.11.11 | Internet radio, Spotify, AUX in |

## 🗺️ Roadmap

**Muga 1** (October 2026, up to 1.2.1) reached parity with UNDOK, and stays at [muga.calvellido.es/1/](https://muga.calvellido.es/1/). **Muga 2** is in development at muga.calvellido.es. What changed is in the [changelog](CHANGELOG.md).

- ✅ Protocol core, simulator and command-line tool
- ✅ Web app: now playing, controls, volume, sources and presets
- ✅ Menu browsing, preset editing, FM tuner, DAB scan and settings
- ✅ Multiroom groups
- ✅ Published at [muga.calvellido.es](https://muga.calvellido.es/), installable in Chrome and Edge
- ✅ Finds speakers on the network, and follows them when their address changes
- ✅ English and Spanish, and Muga settings for the language and theme
- ✅ Network settings and the speaker's PIN
- ✅ Troubleshooting: unstick a speaker, reconnect it to Wi-Fi, and detailed status reports
- 🔜 Firmware updates and a carefully guarded factory reset
- ⏸️ Stereo pairs and Bluetooth settings, for radios that support them (none of the tested ones does)
- ✅ Safari, Firefox and the iPhone from the website, through a proxy at home
- ⏳ The same without a proxy, once their browsers allow it
- 💭 A small hub on your network, for live updates

## 🙏 Acknowledgements

These community projects documented FSAPI long before Muga:
[flammy/fsapi](https://github.com/flammy/fsapi),
[flammy/fsapi-remote](https://github.com/flammy/fsapi-remote),
[zhelev/python-fsapi](https://github.com/zhelev/python-fsapi),
[tiwilliam/fsapi](https://github.com/tiwilliam/fsapi),
[p2baron/fsapi](https://github.com/p2baron/fsapi) and
[dkuku/node-frontier-silicon](https://github.com/dkuku/node-frontier-silicon).

## 📜 Licence

[MIT](LICENSE)
