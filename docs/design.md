# Community Channels 3: design and plan

Approved in chat on 2026-12-27.

## Why

The Hypnospace server still has its 282 community pages, but the bot that let people find, join and make them is gone, and so is its database. This version brings it back and can't be broken by losing a database again.

## What it does

| Command | Who | What |
|---|---|---|
| `/join name` | everyone | Lets you see a page. Public reply with a Follow button. |
| `/leave name` | everyone | Takes you off a page. Private reply. |
| `/portal name` | everyone | Posts a page's card with a Join Page button. |
| `/create name` | Editor or Creator role | Makes a page you manage. Two pages each, no limit for server managers. |
| `/assign page user` | Manage Server | Gives a page to someone. |
| `/categories` | Manage Server | list, add, remove, set (where new pages go). |
| `/gui [message_url]` | Manage Server | Posts the search results, or takes over an old message of the bot's. |
| `/info` | everyone | About the bot. |

Join buttons on old messages use the same ids, so they work again.

The search results message has three buttons, because most members can't type in #search-engine. Everything they open is private to the person who tapped.

- **Find a page** asks for part of a name, then lists up to 25 matches to join.
- **Random page** shows a named page they aren't on, with Join Page and Another one.
- **Get the game** links to Steam, the App Store and Google Play.

## How it works things out

- **Pages** are text channels in the categories named Hypnospace Community, the-cafe, goodtime-valley and hypnospace-central, plus or minus changes made with `/categories`. No other category is ever listed or joinable, because the server has hidden ones.
- **Left out of the search results**: pages still called "webpage" that no person has posted in. They come back once renamed, or within about an hour of someone posting. Their channels are untouched and `/join` still finds them.
- **Viewers** are members allowed to see the channel. **Managers** are members allowed to manage its messages (made before 2022) or the channel (made since).
- **Search message**: the bot's newest message in #search-engine that links to `/gui/<server>/`.
- **New pages** go in the newest Hypnospace Community category with room (Discord allows 50 channels). When all are full, the bot makes another.
- A small settings file remembers `/categories` and `/gui` changes. Without it, the rules above still apply.

## Rules

- No code path deletes a channel, category or message.
- It works in the Hypnospace server only. Elsewhere it says so.
- Until it is switched on, it only reads from Discord and doesn't connect as online.
- Pictures are served from https://community.plexi.dev/gui/<server>/<n>.png.
- The search results keep their 2022 look. Characters the font lacks are left out instead of shown as `??`.

## Approaches considered

1. **Rebuild on discord.js 14 (chosen).** Same commands and look, few parts, own service.
2. Patch the 2022 code. Its framework was a pre-release and its image library is outdated.
3. Add it to Storebot. That would tie two unrelated servers together.

## Plan

1. `src/pages.ts`, `src/listing.ts`: pages, viewers, managers, category choice, name lookup, text lines. Pure, tested.
2. `src/render.ts`, `src/web.ts`: bitmap font drawing and the picture server.
3. `src/commands.ts`: every command against an `Actions` interface, tested with a fake.
4. `src/live.ts`, `src/main.ts`, `src/cli.ts`: Discord connection, switched-off mode, one-time owner upgrade (dry run by default).
5. `deploy/`: own user, own Node, systemd, nginx, HTTPS.

Easy to get wrong, so each has a test: hidden categories, several pages with one name, a full category with two people creating at once, leaving a page you manage, a settings file that is missing or broken.
