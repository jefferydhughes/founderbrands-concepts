# Live call CTA: "Talk to Collin now"

**Demo page:** `/hot-takes-live/` (the "limp handshake" page, with the live call as its one CTA). The original `/hot-takes/` with the profile roast is untouched, so the two can be A/B tested.
**Inspired by:** doubleup.ai/software/sales: one button puts a buyer on a live call when a rep is free, and falls back to booking a time when nobody is.

## The idea

Interest peaks in the moment someone reads the page. A booked call three days out loses a share of those people to no-shows and cooled interest. If Collin is free right now, the page should say so and put the buyer on a call with him in one click. If he isn't, the same button becomes "Book a call with Collin" and opens his Calendly.

## How it behaves

| State | Button | What happens on click |
|---|---|---|
| Checking (first half-second) | Book a call with Collin | Safe default: never promise a live call before it's been checked |
| Collin free | Talk to Collin now (green, pulsing dot) | Scrolls to a 3-field panel: name, work email, optional note. "Talk to Collin now" opens his Google Meet room in a new tab and pings him on Slack. A 2-minute "holding your spot" timer runs; if it hits zero, the page offers a booking slot |
| Collin busy, off-hours or switched off | Book a call with Collin (blue) | Opens his Calendly in a new tab. The page re-checks every minute and flips back if he frees up |

Name and email are asked for before the call link appears. That way every live-call click is a lead, even if the call never happens.

## How "available" is decided (server side, `api/_live.js`)

Collin counts as live only when all three are true:

1. **Live hours:** inside his window (default Mon to Fri, 9:00 to 17:00 Eastern; set with `LIVE_DAYS`, `LIVE_START`, `LIVE_END`, `LIVE_TZ`).
2. **Calendar clear:** Calendly's `user_busy_times` shows nothing booked in the next 20 minutes (`LIVE_BUFFER_MIN`).
3. **Switch not off:** `LIVE_SWITCH` isn't set to `off`.

It fails closed: if Calendly can't be reached, the page shows the booking button. The Calendly token and the room link stay on the server. The room link is handed out only after a name and email are submitted.

## Files

| File | Job |
|---|---|
| `hot-takes-live/index.html` | The page. Hero and header CTAs carry `data-live-cta`; the `#offer` section holds the three panel states |
| `assets/live-cta.js` | Checks `/api/availability`, swaps button text and links, runs the panel, opens the room. Demo mode when no backend answers |
| `assets/pillar.css` | Live styles appended at the end (green live button, pulse dot, panel states, demo switch) |
| `api/availability.js` | `GET`: `{ live, reason, book }` |
| `api/connect.js` | `POST {name, email, note}`: re-checks, sends the lead to `LEAD_WEBHOOK_URL`, pings `SLACK_WEBHOOK_URL`, returns the room link |
| `api/_live.js` | Shared logic and the list of environment variables |

## Demo mode (what Collin sees today)

With no `CALENDLY_TOKEN` set, the page runs a demo. It starts "online" (add `?live=0` to start "busy"). A small switch in the bottom-right corner flips between the two states, and the call step shows a note instead of opening a real room.

## To go live

1. **Collin's room.** Make a permanent Google Meet link or a Zoom personal meeting room, and set it as `LIVE_ROOM_URL`. Turn on "ask to join" or a waiting room so a second visitor can't walk into a live call.
2. **Calendly token.** In Calendly: Integrations, then API and webhooks, then create a personal access token, saved as `CALENDLY_TOKEN`. Get his user URI from `GET https://api.calendly.com/users/me` and save it as `CALENDLY_USER_URI`. Set `CALENDLY_BOOK_URL` to his booking page.
3. **Pings.** Make a Slack incoming webhook to Collin's DMs or a #live-calls channel (`SLACK_WEBHOOK_URL`). For a text message, point `LEAD_WEBHOOK_URL` at a Zapier hook that sends an SMS and writes the lead to the CRM.
4. **Set the hours** he'll actually answer, and add the variables in Vercel (Project, Settings, Environment Variables), then redeploy.
5. **Test it:** book a fake Calendly event for now and confirm the button turns blue within a minute; delete it and confirm it turns green; submit the panel and confirm the Slack ping and the room open.

## Risks and decisions for Collin

- **A free calendar isn't the same as being at his desk.** This is the biggest risk. A buyer who clicks "Talk to Collin now" and waits to an empty room is worse than one who books. Phase 2 should add a one-tap presence switch Collin controls, such as a Slack `/live on` command or a bookmarked toggle page backed by Vercel Edge Config, and require it to be on as well. Until then, set `LIVE_SWITCH=off` whenever he's away.
- **Two visitors at once.** Version 1 sends both to the same room. Phase 2: after a connect, mark him busy for 30 minutes (Vercel KV) so the next visitor sees the booking button.
- **Who answers.** If a closer or the Outbound Specialist covers live calls, the button copy and the Slack routing change, but the mechanics don't.
- **Measure it.** Track live clicks, calls that actually connected (Collin logs them), bookings and closes for `/hot-takes-live/` against `/hot-takes/`. Keep it only if it closes more deals per visitor, not just more calls.
- **Verify before launch.** The Calendly `user_busy_times` call should be tested against Collin's real account. Confirm the token can read his events, and that it sees events from calendars connected to Calendly, not only Calendly bookings.
