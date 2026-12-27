import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder } from 'discord.js';
import type { Reply } from './reply.ts';

const COLOR = 0x8087f6;
/** Turns an answer into a Discord message. */
export function toMessage(r: Reply, baseUrl: string, card: Buffer | null = null) {
  const embed = new EmbedBuilder().setColor(COLOR);
  if (r.title) embed.setTitle(r.title);
  if (r.body) embed.setDescription(r.body);
  if (r.footer) embed.setFooter({ text: r.footer });
  if (r.picture) embed.setThumbnail(`${baseUrl}/professor.gif`);
  if (card) embed.setImage('attachment://page.gif');
  const row = new ActionRowBuilder<ButtonBuilder>(), menu = new ActionRowBuilder<StringSelectMenuBuilder>();
  for (const b of r.buttons ?? []) row.addComponents(new ButtonBuilder().setLabel(b.label).setCustomId(b.id).setStyle(b.quiet ? ButtonStyle.Secondary : ButtonStyle.Primary));
  for (const l of r.links ?? []) row.addComponents(new ButtonBuilder().setLabel(l.label).setURL(l.url).setStyle(ButtonStyle.Link));
  if (r.choices) menu.addComponents(new StringSelectMenuBuilder().setCustomId('pick').setPlaceholder('Choose a page').addOptions(r.choices.map((c) => ({ label: c.name, value: c.value }))));
  return {
    content: r.text ?? '', embeds: r.title || r.body || card ? [embed] : [], components: [...(row.components.length ? [row] : []), ...(r.choices ? [menu] : [])],
    files: card ? [new AttachmentBuilder(card, { name: 'page.gif', description: r.card && `The page ${r.card.name}` })] : [],
  };
}
