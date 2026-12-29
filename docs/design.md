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
| `/create name` | everyone | Makes a page you own. See "Making pages". |
| `/edit [page]` | page owners | Opens a form to change a page's name and description. |
| `/assign page user` | Manage Server | Gives a page to someone. |
| `/categories` | Manage Server | list, add, remove, set (where new pages go). |
| `/gui [message_url]` | Manage Server | Posts the search results, or takes over an old message of the bot's. |
| `/info` | everyone | About the bot. |

Join buttons on old messages use the same ids, so they work again.

The search results message has four buttons, because most members can't type in #search-engine. Everything they open is private to the person who tapped.

- **Find a page** asks for part of a name, then lists up to 25 matches to join.
- **Random page** shows a named page they aren't on, with Join Page and Another one. Each member is one ticket in the draw, plus one per page, so popular pages come up more often and empty ones still can.
- **Make a page** asks for a name and makes the page.
- **Get the game** links to Steam, the App Store and Google Play.

The message starts with an animated banner: page count, newest page and member count. Random page, joining and portals show a page's animated card.

## Pop-ups

Both come from the 2018 bot. They show up in community pages and #hypnospace-chat, at most one per channel every 10 minutes.

- **Fake ads** follow words like "money", "claim" or "warranty", as whole words. An ad goes away after 30 seconds or with ✕. Claim now privately "enters your personal information into our database", then says it's a joke.
- **Professor Helper** answers "help", and drops by unasked about once in 200 messages. He leaves after 2 minutes or with 🤐.

Reading words needs Message Content Intent, a switch in Discord's developer settings. Without it the bot runs as usual and only the unasked visits happen. It checks every minute and restarts itself once the switch is on.

## Making pages

- One page each, or two for admins and people with the Editor or Creator role. Pages someone already manages count. People need 7 days in the server. Admins don't have to wait, and can use the last 20 channels.
- A new page first reuses a channel still called "webpage" that has no owner, no description, nobody who can post, and no messages from people. Everyone already on it stays.
- Discord allows 500 channels. The button stops when 20 are left, so the people who run the server can still add some.
- Owners can post, remove messages, and change the name and description through the bot. They don't get Manage Channel, because that would let them delete the channel. Owners from before keep what they have.
- Each new or renamed page is posted in the private #moderator-only channel with a "Take off the list" button. That page can't be found or joined until it's put back. The channel and the people on it stay.

## How it works things out

- **Pages** are text channels in the categories named Hypnospace Community, the-cafe, goodtime-valley and hypnospace-central, plus or minus changes made with `/categories`. No other category is ever listed or joinable, because the server has hidden ones.
- **Left out of the search results**: pages still called "webpage". They come back once renamed. Their channels are untouched and `/join` still finds them.
- **Viewers** are members allowed to see the channel. **Managers** are members allowed to manage its messages (made before 2022) or the channel (made since).
- **Order**: under each heading, pages with the most members come first.
- **Newest page**: when it was made through the bot, or else when its channel was.
- **Search message**: the bot's newest message in #search-engine that links to `/gui/<server>/`.
- **New pages** go in the newest Hypnospace Community category with room (Discord allows 50 channels). When all are full, the bot makes another.
- A small settings file remembers `/categories` and `/gui` changes, pages taken off the list, and when pages were made. Without it, the rules above still apply, but pages taken off the list come back.
- Drawing happens in its own thread, so it never holds up an answer. If a card can't be ready in time, the answer goes out without it.

## Rules

- No code path deletes a channel or category, or anyone else's message. The bot can delete only its own pop-ups, in one function that checks who wrote the message and that it has a pop-up's close button.
- Replies only one person can see go away after 3 minutes. Tapping "Another one" starts the time over. Messages everyone can see stay.
- Message text is looked at once to see whether it sets off a pop-up. It's never saved or logged, and messages in other servers are ignored.
- It works in the Hypnospace server only. Elsewhere it says so.
- Until it is switched on, it only reads from Discord and doesn't connect as online.
- Pictures are served from https://community.plexi.dev/gui/<server>/<n>.png, and the banner from banner.gif next to them. Discord shows 5 linked pictures in a message, so the list uses at most 4.
- The search results keep their 2022 look. Characters the font lacks are left out instead of shown as `??`.

## Approaches considered

1. **Rebuild on discord.js 14 (chosen).** Same commands and look, few parts, own service.
2. Patch the 2022 code. Its framework was a pre-release and its image library is outdated.
3. Add it to Storebot. That would tie two unrelated servers together.

## Plan

1. `src/pages.ts`, `src/listing.ts`: pages, viewers, managers, category choice, name lookup, text lines. Pure, tested.
2. `src/render.ts`, `src/web.ts`: bitmap font drawing and the picture server.
3. `src/commands.ts`: every command against an `Actions` interface, tested with a fake.
4. `src/live.ts`, `src/main.ts`, `src/cli.ts`: Discord connection and switched-off mode.
5. `deploy/`: own user, own Node, systemd, nginx, HTTPS.

Easy to get wrong, so each has a test: hidden categories, several pages with one name, a full category with two people creating at once, leaving a page you manage, a settings file that is missing or broken.

## Where things are (since 2026-12-27)

| File | What |
|---|---|
| `pages.ts`, `listing.ts` | Rules about pages, and the lines on the pictures |
| `commands.ts`, `making.ts`, `reply.ts` | What each command does, without Discord |
| `live.ts`, `actions.ts`, `definitions.ts`, `message.ts` | Connection, what the bot does on Discord, commands and forms, and messages |
| `draw.ts`, `render.ts`, `animate.ts` | Font and artwork, the list, the banner and cards |
| `studio.ts`, `draw-thread.ts` | Handing drawing to its own thread |
| `popups.ts` | When fake ads and Professor Helper pop up, and what they say |
| `search.ts`, `web.ts` | Keeping the message up to date, and serving the pictures |
