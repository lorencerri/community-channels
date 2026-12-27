import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, InteractionContextType, LabelBuilder, ModalBuilder, PermissionFlagsBits, SlashCommandBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { FOR_MANAGERS } from './commands.ts';
import type { EditForm } from './making.ts';

/** The buttons under the search results, the forms they open, and the slash commands. */
export const searchButtons = () => new ActionRowBuilder<ButtonBuilder>().addComponents(
  new ButtonBuilder().setCustomId('find').setLabel('Find a page').setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId('random').setLabel('Random page').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId('make').setLabel('Make a page').setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId('game').setLabel('Get the game').setStyle(ButtonStyle.Success),
);

const nameField = () => new TextInputBuilder().setCustomId('name').setStyle(TextInputStyle.Short).setMaxLength(100);
export const findForm = () => new ModalBuilder().setCustomId('find').setTitle('Find a page').addLabelComponents(
  new LabelBuilder().setLabel('Page name').setDescription('Part of the name is enough. Leave it empty for the biggest pages.').setTextInputComponent(nameField().setRequired(false)));
export const makeForm = () => new ModalBuilder().setCustomId('make').setTitle('Make a page').addLabelComponents(
  new LabelBuilder().setLabel('Page name').setDescription('Everyone will see this name. You can change it later.').setTextInputComponent(nameField().setRequired(true)));
export const editForm = (page: EditForm) => new ModalBuilder().setCustomId(`edit_${page.pageId}`).setTitle('Edit page').addLabelComponents(
  new LabelBuilder().setLabel('Page name').setTextInputComponent(nameField().setRequired(true).setValue(page.name)),
  new LabelBuilder().setLabel('Description').setDescription('Shown at the top of your page.')
    .setTextInputComponent(new TextInputBuilder().setCustomId('topic').setStyle(TextInputStyle.Paragraph).setMaxLength(1024).setRequired(false).setValue(page.topic)));

export function definitions() {
  const base = (name: string, description: string) => {
    const c = new SlashCommandBuilder().setName(name).setDescription(description).setContexts(InteractionContextType.Guild);
    return FOR_MANAGERS.has(name) ? c.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild) : c;
  };
  const page = (c: SlashCommandBuilder, option: string, description: string, required = true) =>
    c.addStringOption((o) => o.setName(option).setDescription(description).setRequired(required).setAutocomplete(true));
  const categories = base('categories', 'Choose which categories are listed and joinable');
  for (const [sub, text] of [['add', 'Add a category'], ['remove', 'Stop listing a category'], ['set', 'Choose the category new pages go in']] as const) {
    categories.addSubcommand((s) => s.setName(sub).setDescription(text).addStringOption((o) => o.setName('name').setDescription('The category').setRequired(true).setAutocomplete(true)));
  }
  categories.addSubcommand((s) => s.setName('list').setDescription('Show the listed categories'));
  return [
    page(base('join', 'Join a page'), 'name', 'The page to join'),
    page(base('leave', 'Leave a page'), 'name', 'The page to leave'),
    page(base('portal', 'Post a portal to a page, so others can join it'), 'name', 'The page'),
    base('create', 'Make your own page').addStringOption((o) => o.setName('name').setDescription('The name of your page').setRequired(true).setMaxLength(100)),
    page(base('edit', 'Change your page\'s name or description'), 'page', 'Which page, if you have more than one', false),
    page(base('assign', 'Let someone manage a page'), 'page', 'The page').addUserOption((o) => o.setName('user').setDescription('Who should manage it').setRequired(true)),
    categories,
    base('gui', 'Post the search results here').addStringOption((o) => o.setName('message_url').setDescription('A link to one of my messages to use instead')),
    base('info', 'About this bot'),
  ].map((c) => c.toJSON());
}
