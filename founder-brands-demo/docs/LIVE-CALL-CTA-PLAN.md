# Live call CTA: "Talk to Collin now"

**Demo page:** `/hot-takes-live/` (the "limp handshake" page, with the live call as its one CTA). The original `/hot-takes/` with the profile roast is untouched, so the two can be A/B tested.
**Inspired by:** doubleup.ai/software/sales: one button puts a buyer on a live call when a rep is free, and falls back to booking a time when nobody is.

## The idea

Interest peaks in the moment someone reads the page. A booked call three days out loses a share of those people to no-shows and cooled interest. If Collin is free right now, the page should say so and put the buyer on a call with him in one click. If he isn't, the same button becomes "Book a call with Collin" and opens his Calendly.

## How it behaves

| State | Button | What happens on click |
|---|---|---|
| Checking (first half-second) | Book a call with Collin | Safe default: never promise a live call before it's been checked |
| Collin switched live and free | Talk to Collin now (green, pulsing dot) | Scrolls to a 3-field panel: name, work email, optional note. "Talk to Collin now" opens his Google Meet room in a new tab and pings him on Slack. A 2-minute "holding your spot" timer runs; if it hits zero, the page offers a booking slot |
| Collin away, already on a call, or booked on Calendly | Book a call with Collin (blue) | Opens his Calendly in a new tab. The page re-checks every minute and flips back if he frees up |

Name and email are asked for before the call link appears. That way every live-call click is a lead, even if the call never happens.

## How "available" is decided (server side, `api/_live.js`)

Collin is shown as live only when all four are true:

1. **He switched himself live.** He does this from his private switch page (`/live/`) or the `/live` Slack command, for 30 minutes, 1 hour or 2 hours. It switches itself off when the time runs out, so a forgotten switch can't strand a buyer in an empty room.
2. **He isn't already on a live call.** When a visitor starts a call, Collin is marked on a call for 30 minutes (`LIVE_CALL_LOCK_MIN`), so the next visitor gets the booking button. "I'm off the call, open the line" on the switch page, or `/live free` in Slack, clears it early.
3. **His calendar is clear.** If Calendly is connected, anything booked in the next 20 minutes (`LIVE_BUFFER_MIN`) wins and the page shows the booking button.
4. **The kill switch isn't on.** `LIVE_SWITCH=off` forces the booking button everywhere.

It fails closed: if anything can't be checked, the page shows the booking button. The Calendly token, the switch key and the room link stay on the server. The room link is handed out only after a name and email are submitted.

## Collin's switch

- **Page:** `/live/?key=...` with his private key. Opening the link saves the key in that browser and removes it from the address bar. He can add it to his phone's home screen.
- **What it shows:** Off, Live (until a time) or On a call (with whom, until when), plus buttons for 30 min, 1 hour, 2 hours, Go offline now, and I'm off the call.
- **Slack:** point a slash command called `/live` at `https://<site>/api/presence`, then use `/live on 60`, `/live off`, `/live free`, or `/live` on its own for status. Requests are verified with Slack's signing secret.
- **The ping:** when a visitor starts a call, Slack tells Collin who it is and what they want to talk about, gives him the room link, and reminds him he's marked on a call.

## Files

| File | Job |
|---|---|
| `hot-takes-live/index.html` | The page. Hero and header CTAs carry `data-live-cta`; the `#offer` section holds the three panel states |
| `assets/live-cta.js` | Checks `/api/availability`, swaps button text and links, runs the panel, opens the room. Demo mode when no backend answers |
| `assets/pillar.css` | Live styles appended at the end (green live button, pulse dot, panel states, demo switch) |
| `live/index.html` | Collin's private switch page |
| `api/availability.js` | `GET`: `{ live, reason, book }` |
| `api/presence.js` | Collin's switch: on for N minutes, off, clear the call lock. Also takes the `/live` Slack command |
| `api/connect.js` | `POST {name, email, note}`: re-checks, sends the lead to `LEAD_WEBHOOK_URL`, marks Collin on a call, pings `SLACK_WEBHOOK_URL`, returns the room link |
| `api/_live.js` | Shared logic and the list of environment variables |

## Demo mode (what Collin sees today)

With no storage connected, both pages run a demo that shares its state through the browser. Open `/live/` in one tab and `/hot-takes-live/` in another: flipping the switch changes the landing page's button within a second. The landing page also has a small switch in the bottom-right corner, and `?live=0` or `?live=1` forces a state. In demo mode the call step shows a note instead of opening a real room.

## To go live

1. **Storage.** In Vercel, go to Storage, then Marketplace, then Upstash for Redis, and connect it to the project. It adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` (free tier is plenty).
2. **Switch key.** Set `LIVE_ADMIN_KEY` to a long random string. Collin's link is `https://<site>/live/?key=<that string>`.
3. **Collin's room.** Make a permanent Google Meet link or a Zoom personal meeting room and set it as `LIVE_ROOM_URL`. Turn on "ask to join" or a waiting room as a second line of defence.
4. **Calendly (recommended).** Create a personal access token (Integrations, then API and webhooks) as `CALENDLY_TOKEN`. Get his user URI from `GET https://api.calendly.com/users/me` as `CALENDLY_USER_URI`. Set `CALENDLY_BOOK_URL` to his booking page.
5. **Pings.** Make a Slack incoming webhook to Collin's DMs or a #live-calls channel (`SLACK_WEBHOOK_URL`). For the `/live` command, create a Slack app slash command pointing at `/api/presence` and set `SLACK_SIGNING_SECRET`. For a text message instead, point `LEAD_WEBHOOK_URL` at a Zapier hook that sends an SMS and writes the lead to the CRM.
6. **Redeploy, then test:** switch live, and the button turns green on the next page load. Start a call, and Slack pings, the room opens, and a second browser sees "on a call with another founder". Clear the call and it turns green again. Book a Calendly event for now, and it turns blue.

## Risks and decisions for Collin

- **Collin has to actually use the switch.** It's off unless he turns it on, and it turns itself off, so the failure mode is a missed live call (the buyer books instead), not an empty room. If he never switches on, the page just becomes a booking page.
- **No-shows on his side.** If he's live but gets pulled away, the buyer waits on the 2-minute timer, then gets the booking link. He should go offline the moment he steps away.
- **Who answers.** If a closer or the Outbound Specialist covers live calls, the button copy and the Slack routing change, but the mechanics don't.
- **Measure it.** Track live clicks, calls that actually connected (Collin logs them), bookings and closes for `/hot-takes-live/` against `/hot-takes/`. Keep it only if it closes more deals per visitor, not just more calls.
- **Verify before launch.** Test the Slack command once on Vercel (it reads the raw request to check Slack's signature). The Calendly `user_busy_times` call should be tested against Collin's real account. Confirm the token can read his events, and that it sees events from calendars connected to Calendly, not only Calendly bookings.
