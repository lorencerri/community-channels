# community-channels

> The Discord bot behind the community pages on [discord.gg/hypnospace](https://discord.gg/hypnospace). People `/join` pages, open a `/portal` to them and `/create` their own.

![](https://community.plexi.dev/gui/435093693402316800/0.png)

It keeps no database. Pages, viewers and managers are read from the server's channels and permissions. [docs/design.md](docs/design.md) explains how, and lists the commands.

## Run it

It runs on the VPS as the `hypnospace` service. Use these in PowerShell on your PC:

| To do this | Run |
|---|---|
| Check on it | `ssh plexi hypnospace status` |
| Read its log | `ssh plexi hypnospace log 200` |
| Switch it on or off | `ssh plexi hypnospace switch-on` or `switch-off` |
| Replace the Discord token | `ssh -t plexi hypnospace set-token` |
| Update it | `bash deploy/deploy.sh` in Git Bash, from this folder |

While it's switched off it only reads the server to draw the pictures. It isn't online and changes nothing on Discord.

Managers from before 2022 can't rename their page. `hypnospace upgrade-owners` lists them, and adding `--do` gives them the same control as newer ones.
