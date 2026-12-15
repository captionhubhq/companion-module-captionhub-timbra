## CaptionHub Timbra

Control Timbra live captioning flows from your buttons: start and stop a flow, mute its captions, and see what it is doing.

The CaptionHub knowledgebase explains how to [control Timbra with Bitfocus Companion](https://support.captionhub.com/timbra/anHrwmAnQCHCsf4DjG5uGX/control-timbra-with-bitfocus-companion-beta/9dLAQ2PKcBMCviP7mPVzpM), from installing the module to adding buttons.

### Setting up

1. In CaptionHub, open Team settings, then API keys, and create a key.
2. Add this connection in Companion and paste the key into **API key**.
3. If you use a parent team's key to control a child team, enter the child team's ID as well.

The connection then lists the team's flows. New flows appear within a minute.

### Presets

Each flow has three ready-made buttons:

- **Start or stop**: shows the flow's name and status. Green while it generates captions, blue while it starts, waits for audio or stops, and red on an error. It shows "Offline" in red when the module can't reach CaptionHub.
- **Mute or unmute**: grey while the captions are muted. The flow keeps running.
- **Clear**: clears the transcript an in-room flow is showing.

### Actions

Start, stop, start or stop, restart, mute, unmute, mute or unmute, and clear transcript. Starting a flow charges the team while it runs, as it does in CaptionHub. When an action fails, for example for lack of credit, the connection shows a warning with the reason until an action succeeds.

### Feedbacks

- **Flow is in a phase**: stopped, starting, listening (waiting for audio), generating captions, stopping or error.
- **Captions are muted**
- **Flow status unavailable**: the module can't read the flow's status from CaptionHub.

### Variables

Each flow has `name`, `status`, `phase` and `muted` variables, named after the flow ID, for example `$(timbra:a87scd5abt_status)`. The module checks the status of the flows your buttons use, every two seconds by default.
