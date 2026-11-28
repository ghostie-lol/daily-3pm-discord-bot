# Daily 3 PM Time Converter Bot

A Discord bot with timezone conversion slash commands and a daily 3 PM Eastern timestamp post.

## Setup

1. Install Node.js 20 or newer.
2. Install dependencies with `npm install`.
3. Add your bot token to `.env`:

```env
DISCORD_TOKEN=your_discord_bot_token
```

4. Invite the bot with the `bot` and `applications.commands` scopes.
5. Give it permission to view channels, create channels, send messages, read message history, and use application commands.
6. Start it with `npm start`.

No guild ID is needed. The bot registers global slash commands and works in every server it is invited to. Global commands can take a little while to appear after first registration.

## Commands

- `/convert time from to date` — convert a time between timezones. Example: `/convert time:3:00 PM from:America/New_York to:Europe/London`.
- `/now timezone` — show the current time in a timezone.
- `/compare timezones` — compare the current time in 2 to 8 timezones. Separate them with commas.
- `/timezones` — show common IANA timezone names.
- `/mytimezone` — save or view your preferred timezone.

Use IANA timezone names such as `America/New_York`, `Europe/London`, and `Asia/Tokyo`. Short names like EST and PST are also accepted and map to their usual regional timezone.

The optional date for `/convert` uses `YYYY-MM-DD`. If omitted, today's date in the source timezone is used.

## Daily 3 PM post

The bot maintains a `#time-converter` channel in each server and updates its timestamp for 3 PM America/New_York every day. Keep the bot running continuously for scheduled updates and slash commands to remain available.

Saved `/mytimezone` preferences are stored in `timezone-preferences.json` on the host running the bot.
