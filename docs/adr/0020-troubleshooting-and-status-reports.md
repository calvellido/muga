# 0020: Troubleshooting and status reports

Date: 2026-12-14. Status: accepted.

## Context

- **Speakers sometimes get stuck:** a speaker says it's playing, often Spotify, and Spotify agrees, but it stays silent. The cause isn't known. Candidates are the speaker's audio or its Spotify Connect player, a session another app left behind, or a multiroom group.
- **Muga holds no session:** it polls with the PIN only (ADR 0003), so it can neither see nor cause another app taking the radio's single session. The session also doesn't carry audio: Spotify streams from its servers to the radio's own player.
- **No safe reboot:** the only node that reboots a radio is `sys.net.commitChanges`, and it applies whatever network settings are pending. Used with a half-written network change, it once took a radio off the network until its front panel fixed it. With unchanged settings it usually only reconnects the radio, sometimes restarts it, and for a while after a restart does nothing (ADR 0008).
- **Hidden diagnostics:** every tested radio has about 50 `netRemote.debug.*` nodes, read-only, that UNDOK doesn't know. They give uptime, free sockets, the Wi-Fi link rate, audio output gaps, multiroom packet counters and clock sync. They're missing from the catalog, which comes from UNDOK.

## Decisions

1. **A Troubleshooting card in each speaker's settings,** last, after "About this speaker". It has one row per symptom, each with its button. Progress shows in the button, and a result shows under it for 10 s.
   - **No sound, or the wrong state → "Unstick".**
   - **Missing from groups → "Look again":** reads every speaker's group state and list at once (`MultiroomDirectory.refresh(true)`). It only reads; the radios search for each other by themselves (ADR 0008).
   - **Still can't be grouped → "Reconnect to Wi-Fi":** makes the speaker reconnect, so the router may put it on the other speakers' Wi-Fi band (ADR 0008, decision 11). Shown while the speaker is in no group and not on a cable. Its progress shows in the button too, and its result stays for a minute, since it can take minutes.
   - **"Copy details",** a link at the foot of the card, for reporting a problem.
2. **Unstick, in order** (`Troubleshooter`):
   1. Read a status report (decision 3).
   2. If the speaker is in a multiroom group, ask first, since the group's other speakers may go quiet too.
   3. `CREATE_SESSION` then `DELETE_SESSION`: the radio keeps one session, so taking it ends one another app left behind.
   4. `sys.power` OFF, wait 3 s, ON; then the speaker's previous source again (`sys.mode`), if it came back on another one. Standby restarts the audio and the Spotify Connect player.
   5. Read the speaker again 3 s later, for the report's "after".

   What was playing stops, and the card says so. A reboot isn't offered (see Context).
3. **Status reports** (`radio/diagnostics.ts`), as plain text for pasting:
   - **Header:** Muga's version, the browser, direct or through the proxy (ADR 0017), and the time.
   - **For the speaker, and each other saved speaker of its group:**
     - name, model, firmware and address;
     - uptime, Wi-Fi signal and link rate, free sockets, audio output gaps;
     - power, the source by name, play status, track, position, volume out of the speaker's steps, mute and play error;
     - Spotify status, login state, last error and bit rate;
     - its group role, and in a group: packets received or sent per second, lost packets, repeats asked, clock sync, offset and jitter;
     - "Sees:" the speakers in its multiroom list, the only ones it can add to a group (ADR 0008).
   - **Each speaker is read twice, 3 s apart,** so counters become rates: a group member receiving 0 packets a second while "playing" is what silence looks like.
   - **What Muga saw:** the last 40 events per speaker, kept in memory only: connection, standby, source and playback changes, failed actions, group changes and Unstick's steps.
   - **The last Unstick:** the speaker before it and after.
   - **Left out:** the Spotify username. Names, addresses and what's playing stay in, so a report is fine to share privately but worth reading before posting it.
4. **The hidden diagnostics are read untyped,** with `getMultipleRaw`: numbers, or decimal text. Adding them to the catalog would need their addresses, which the firmware tables don't give.
5. **Copying works while the report is still being read.** Reading takes a few seconds, longer than a click counts as user activation. So Muga writes a `ClipboardItem` whose text is a promise, and falls back to `writeText`. This was checked in Chrome on Linux and in Safari on an iPhone.

## Checked on real radios

On 2026-12-14, read only unless stated:
- **Hidden diagnostics:** all four radios answer them through Muga's client. The first read failed with HTTP 400 on every radio. That's how the 10-node limit was found (ADR 0003).
- **Unstick, by the user, on an ICD2018 playing Spotify:**
  - the report recorded standby and power on, and the speaker came back in Spotify, paused;
  - its uptime didn't change, so it was standby and back on, not a reboot;
  - it didn't change which speakers it listed (ADR 0008).
- **Copy details:** worked in Chrome and on an iPhone.
- **Uptime:** in one report, three speakers had restarted within minutes of each other, about an hour earlier; the fourth had been up for days.
