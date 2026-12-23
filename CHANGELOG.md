# Changelog

## 2.6.1 (2026-12-23)

- **Docs:** "Reconnect to Wi-Fi" tried on a real speaker through Muga: a Ruark MRx on the other Wi-Fi band reconnected without restarting, and then found all the other speakers (ADR 0008).

## 2.6.0 (2026-12-23)

- **Reconnect to Wi-Fi,** for a speaker that can't be grouped because it's on the other Wi-Fi band. Muga makes the speaker reconnect, with its settings unchanged, and the router may then put it on the band the others use. It's in the group editor, under the speakers the leader can't find, and in the speaker's Troubleshooting.
  - **It says what happened:** the speaker now finds all your speakers; it reconnected but still can't find some; it restarted instead; or it didn't reconnect. The speaker goes silent for about half a minute.
  - **It may take a few tries.** The router picks the band, and a speaker that restarted in the last 20 minutes or so may ignore this.
- **Fix:** the group editor now moves a speaker out of "can't find these speakers" as soon as the leader finds it, instead of at the next change to the speakers or groups.

## 2.5.1 (2026-12-14)

- **Docs:** troubleshooting in the README, with what to do when speakers can't be grouped (usually Wi-Fi bands; restarting the router helps). ADR 0020 records troubleshooting and status reports, ADR 0008 what was learned about groups across Wi-Fi bands, and "Radio firmware wishes" adds a safe restart and finding speakers across bands.

## 2.5.0 (2026-12-14)

- **Groups say who can join.** A speaker only adds speakers it can find on the network, so the group editor now sets apart the ones the leader can't find, and explains why: speakers on different Wi-Fi bands (2.4 and 5 GHz) sometimes can't find each other, and restarting the router usually helps.
  - **Lead from another speaker:** when another speaker can find them all, one button makes it the leader of the new group, keeping your choices.
- **Clearer failures:** if a speaker can't be added, Muga still adds the rest and says which one failed and why. If nobody could be added, the empty group is removed instead of being left behind.
- **A speaker stuck in a group that no longer exists** shows it on its page, with "Leave group" to set it free.
- **Copy details** now lists the speakers each one can find ("Sees:"), and "What Muga saw" includes group changes and the speakers that couldn't join.

## 2.4.0 (2026-12-14)

- **Troubleshooting, clearer:** one row per problem ("No sound, or the wrong state", "Missing from groups"), each with its button. Progress shows in the button, and results show briefly under it.
- **Copy details, much more detailed,** at any time: for the speaker and the rest of its group, how long since it last restarted, Wi-Fi link speed, free network connections, audio output gaps, what's playing with source names, Spotify status, and in a group whether audio is actually arriving (packets per second, lost packets, clock sync). It also lists what Muga saw happen lately (offline, standby, source and playback changes, failed actions), and the speaker before and after the last "Unstick".
- **Group editor:** reads every speaker's groups as it opens, so a speaker that just appeared is there. "Missing a speaker? Look again" is now a quiet line under the speakers, and highlights any speaker it finds.
- **Fix:** Muga asks a radio for at most 10 settings at a time. Radios refuse 11 or more, which the new details hit.

## 2.3.0 (2026-12-14)

- **A speaker no longer disappears from groups** when it can't list the other speakers, as can happen after a power cut while the rest are off. It keeps its "Group" button, and the others can still add it.
- **Look for speakers again,** in the group editor and in each speaker's settings ("Troubleshooting"): reads every speaker's groups and the speakers each one knows of right away, instead of waiting for the next check.

## 2.2.0 (2026-11-09)

- **Unstick speaker,** in each speaker's settings ("Troubleshooting"), for a speaker that says it's playing but stays silent. Muga ends the speaker's connection with any app, then puts it in standby and turns it back on in the same source. If the speaker is in a group, Muga asks first, since the group's other speakers may go quiet too.
  - **Copy details:** what the speaker reported just before, such as its source, playback and Spotify status, ready to paste when reporting the problem.

## 2.1.0 (2026-10-19)

- **Network settings** for each speaker: how it's connected, with its address, gateway, DNS servers and Wi-Fi signal.
  - **Move it to another Wi-Fi network,** found with "Look for networks" or typed by hand. The password goes to the speaker encrypted with its own key.
  - **Set a fixed address,** or go back to an automatic one. Muga then looks for the speaker at its new address.
  - **Stay connected in standby,** so Muga and other apps can wake it.
- **Speaker PIN:** change the PIN a speaker asks for. Muga keeps using the new one; UNDOK, and Muga in other browsers, will ask for it.
- **The speaker's own web page,** built into these radios, is linked from "About this speaker".

## 2.0.0 (2026-10-19)

- **Muga 2 begins.** New features land here first, at muga.calvellido.es. Muga 1, frozen at 1.2.1 with UNDOK parity, stays at muga.calvellido.es/1/, with its own speakers and settings.

## 1.2.1 (2026-10-19)

- **Muga 1 stays at muga.calvellido.es/1/,** frozen: the version with UNDOK parity. New features keep landing at muga.calvellido.es first, and if anything goes wrong there, Muga 1 is still available. It keeps its own saved speakers and settings, and installs as its own app, "Muga 1".

## 1.2.0 (2026-10-18)

- **iPhone, iPad, Safari and Firefox,** through a proxy at home. A small HTTPS proxy on your network, such as Caddy on a Home Assistant box, reaches the radios for browsers that can't. Set it up with the guide in `docs/proxy`, then enter its address in Muga settings, under "Proxy for the radios". Everything else works as usual: connecting by IP address, finding speakers, groups.

## 1.1.1 (2026-10-17)

- **Docs:** why a CD shows no track details, and changes to the radios' firmware that would help Muga (HTTPS for every browser, and CD details).

## 1.1.0 (2026-10-17)

- **Check for updates**, in each speaker's settings ("About this speaker"): shows what the radio found the last time it checked for software updates by itself, such as no update, an update available or a failed check. Muga doesn't ask the radio to check or to update.

## 1.0.2 (2026-10-17)

- **Settings:** the clock card's time source and time zone lists no longer stick out of the card on wide screens. Some radios, such as the ICD2018, have long time zone names.

## 1.0.1 (2026-10-17)

- Every change to Muga now comes with its own version and release, so the version shown in Muga settings tells exactly what you have.

## 1.0.0 (2026-10-16)

The first release. Muga controls the Frontier Silicon internet radios that the UNDOK app controls (Roberts, Ruark, Silvercrest, Eliteline, Hama, Medion and many more) from a browser, with no account, no cloud and no server of its own.

### Listening

- **Now playing**, with artwork. Play, pause, stop, next, previous, shuffle and repeat, as each radio supports them.
- **Volume, mute and standby.**
- **Sources:** internet radio, Spotify, DAB, FM, Bluetooth, AUX and whatever else your radio has. When a source sends no track details, such as a CD, its name is shown instead.
- **Menus:** browse each source's menu, search it, and play from it.
- **Presets:** recall them, save what's playing, delete and reorder.
- **FM tuner** with a dial, one-step buttons and seek. **DAB scan**, with progress.

### Speakers and groups

- **Find speakers** on your network, without typing an address. When the router gives a speaker a new address, Muga finds it again.
- **Multiroom groups:**
  - group speakers so they play the same thing in sync;
  - adjust a group volume, and each speaker's volume;
  - add and remove speakers, rename, put the whole group in standby, or ungroup.

### Settings

- **Each speaker's settings:**
  - name and sleep timer;
  - equalizer and loudness;
  - the radio's own menu language, its clock and time zone;
  - streaming quality;
  - device information.
- **Muga settings:** Muga's language (English or Spanish) and theme (light or dark), or both following your browser and device. The settings show Muga's version.

### The app

- **Install it** from [muga.calvellido.es](https://muga.calvellido.es/) in Chrome or Edge, on a computer or an Android phone. After that it works without the website, which it only checks for updates.
- **The window title shows what's playing**, such as "▶ So What - Miles Davis | Muga".
- **Phone and desktop**, light and dark, in English and Spanish.

### Known limits

- **Safari, every browser on iPhone and iPad, and Firefox** can't reach the radios from the website yet. In those, serve Muga at home over plain HTTP. Firefox can also be made to work by changing a setting; the README explains how, and the trade-off.
- **Not supported yet:** stereo pairs and Bluetooth settings (none of the tested radios has them), firmware updates and factory reset.
- **Tested on** an Eliteline ICD2018, a Ruark MRx and two Silvercrest radios (README, "Tested radios").
