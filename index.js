require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
  AttachmentBuilder
} = require('discord.js');

const DB_PATH = path.join(__dirname, 'database.json');
const THEME_COLOR = 0x8B5CF6; // Roxo neon

function loadDB() {
  if (!fs.existsSync(DB_PATH)) fs.writeFileSync(DB_PATH, '{}');
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function saveDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

function getGuildConfig(guildId) {
  const db = loadDB();
  if (!db[guildId]) {
    db[guildId] = {
      autoRoleId: null,
      staffRoleId: null,
      ticketCategoryId: null,
      logChannelId: null,
      ticketCount: 0
    };
    saveDB(db);
  }
  return db[guildId];
}

function updateGuildConfig(guildId, partial) {
  const db = loadDB();
  const current = getGuildConfig(guildId);
  db[guildId] = { ...current, ...partial };
  saveDB(db);
  return db[guildId];
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Channel, Partials.Message]
});

// ==========================================
// DEFINIÇÃO DOS SLASH COMMANDS
// ==========================================
const commands = [
  new SlashCommandBuilder()
    .setName('config')
    .setDescription('Configura cargos, categorias e logs do servidor')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addRoleOption(opt => opt.setName('autorole').setDescription('Cargo automático ao entrar no servidor'))
    .addRoleOption(opt => opt.setName('staff').setDescription('Cargo da equipe que atende tickets'))
    .addChannelOption(opt => opt.setName('categoria_tickets').setDescription('Categoria onde os tickets serão abertos').addChannelTypes(ChannelType.GuildCategory))
    .addChannelOption(opt => opt.setName('canal_logs').setDescription('Canal para logs de tickets e moderação').addChannelTypes(ChannelType.GuildText)),

  new SlashCommandBuilder()
    .setName('embed')
    .setDescription('Abre um painel visual para criar e enviar uma Embed personalizada')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  new SlashCommandBuilder()
    .setName('painel-ticket')
    .setDescription('Envia o painel de abertura de tickets no canal atual')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('painel-cargos')
    .setDescription('Cria um painel interativo para membros pegarem cargos')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addStringOption(opt => opt.setName('titulo').setDescription('Título da embed de cargos').setRequired(true))
    .addStringOption(opt => opt.setName('descricao').setDescription('Descrição do painel').setRequired(true)),

  new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('Gerencia o ticket atual')
    .addSubcommand(sub =>
      sub.setName('adicionar')
        .setDescription('Adiciona um membro ao ticket atual')
        .addUserOption(opt => opt.setName('usuario').setDescription('Membro a adicionar').setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName('remover')
        .setDescription('Remove um membro do ticket atual')
        .addUserOption(opt => opt.setName('usuario').setDescription('Membro a remover').setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName('renomear')
        .setDescription('Renomeia o canal do ticket atual')
        .addStringOption(opt => opt.setName('nome').setDescription('Novo nome do canal').setRequired(true))
    ),

  new SlashCommandBuilder()
    .setName('gestao')
    .setDescription('Ferramentas rápidas de gestão e moderação')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(sub =>
      sub.setName('limpar')
        .setDescription('Apaga mensagens do chat (1 a 100)')
        .addIntegerOption(opt => opt.setName('quantidade').setDescription('Número de mensagens').setMinValue(1).setMaxValue(100).setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName('cargo')
        .setDescription('Adiciona ou remove um cargo de um membro')
        .addStringOption(opt =>
          opt.setName('acao')
            .setDescription('Ação desejada')
            .setRequired(true)
            .addChoices({ name: 'Adicionar', value: 'add' }, { name: 'Remover', value: 'remove' })
        )
        .addUserOption(opt => opt.setName('membro').setDescription('Membro alvo').setRequired(true))
        .addRoleOption(opt => opt.setName('cargo').setDescription('Cargo alvo').setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName('lock')
        .setDescription('Tranca ou destranca o canal atual para membros')
        .addBooleanOption(opt => opt.setName('trancar').setDescription('True para trancar, False para destrancar').setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName('info')
        .setDescription('Mostra estatísticas e configurações atuais do servidor')
    )
].map(cmd => cmd.toJSON());

// ==========================================
// REGISTRO DOS COMANDOS AO INICIAR
// ==========================================
client.once('ready', async () => {
  console.log(`✅ Bot online como ${client.user.tag}`);
  const rest = new REST({ version: '10' }).setToken(process.env.TOKEN);
  try {
    await rest.put(
      Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
      { body: commands }
    );
    console.log('✅ Slash Commands registrados com sucesso.');
  } catch (err) {
    console.error('Erro ao registrar comandos:', err);
  }
});

// ==========================================
// FUNÇÃO AUXILIAR DE LOGS
// ==========================================
async function sendLog(guild, title, description, fields = []) {
  const cfg = getGuildConfig(guild.id);
  if (!cfg.logChannelId) return;
  const channel = guild.channels.cache.get(cfg.logChannelId);
  if (!channel) return;

  const embed = new EmbedBuilder()
    .setColor(THEME_COLOR)
    .setTitle(title)
    .setDescription(description)
    .addFields(fields)
    .setTimestamp();

  await channel.send({ embeds: [embed] }).catch(() => {});
}

// ==========================================
// AUTOROLE (CARGO AUTOMÁTICO AO ENTRAR)
// ==========================================
client.on('guildMemberAdd', async (member) => {
  const cfg = getGuildConfig(member.guild.id);
  if (!cfg.autoRoleId) return;

  const role = member.guild.roles.cache.get(cfg.autoRoleId);
  if (!role) return;

  try {
    await member.roles.add(role);
    await sendLog(
      member.guild,
      '📥 Autorole Aplicado',
      `O cargo **${role.name}** foi atribuído automaticamente para ${member.user.tag}.`
    );
  } catch (err) {
    console.error(`Falha ao dar autorole para ${member.user.tag}:`, err.message);
  }
});

// ==========================================
// INTERAÇÕES (COMANDOS, BOTÕES, MENUS, MODAIS)
// ==========================================
client.on('interactionCreate', async (interaction) => {
  try {
    // 1. SLASH COMMANDS
    if (interaction.isChatInputCommand()) {
      const { commandName } = interaction;

      // /config
      if (commandName === 'config') {
        const autoRole = interaction.options.getRole('autorole');
        const staffRole = interaction.options.getRole('staff');
        const category = interaction.options.getChannel('categoria_tickets');
        const logChannel = interaction.options.getChannel('canal_logs');

        const updates = {};
        if (autoRole) updates.autoRoleId = autoRole.id;
        if (staffRole) updates.staffRoleId = staffRole.id;
        if (category) updates.ticketCategoryId = category.id;
        if (logChannel) updates.logChannelId = logChannel.id;

        const cfg = updateGuildConfig(interaction.guild.id, updates);

        const embed = new EmbedBuilder()
          .setColor(THEME_COLOR)
          .setTitle('⚙️ Configurações Atualizadas')
          .addFields(
            { name: 'Autorole', value: cfg.autoRoleId ? `<@&${cfg.autoRoleId}>` : 'Não definido', inline: true },
            { name: 'Cargo Staff', value: cfg.staffRoleId ? `<@&${cfg.staffRoleId}>` : 'Não definido', inline: true },
            { name: 'Categoria Tickets', value: cfg.ticketCategoryId ? `<#${cfg.ticketCategoryId}>` : 'Não definida', inline: true },
            { name: 'Canal de Logs', value: cfg.logChannelId ? `<#${cfg.logChannelId}>` : 'Não definido', inline: true }
          );

        return interaction.reply({ embeds: [embed], ephemeral: true });
      }

      // /embed
      if (commandName === 'embed') {
        const modal = new ModalBuilder()
          .setCustomId('modal_create_embed')
          .setTitle('Criar Embed Personalizada');

        const titleInput = new TextInputBuilder()
          .setCustomId('embed_title')
          .setLabel('Título da Embed')
          .setStyle(TextInputStyle.Short)
          .setRequired(true);

        const descInput = new TextInputBuilder()
          .setCustomId('embed_desc')
          .setLabel('Descrição (suporta Markdown do Discord)')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true);

        const colorInput = new TextInputBuilder()
          .setCustomId('embed_color')
          .setLabel('Cor Hexadecimal (Ex: #8B5CF6) - Opcional')
          .setStyle(TextInputStyle.Short)
          .setRequired(false);

        const imageInput = new TextInputBuilder()
          .setCustomId('embed_image')
          .setLabel('URL da Imagem / Banner - Opcional')
          .setStyle(TextInputStyle.Short)
          .setRequired(false);

        const footerInput = new TextInputBuilder()
          .setCustomId('embed_footer')
          .setLabel('Texto do Rodapé - Opcional')
          .setStyle(TextInputStyle.Short)
          .setRequired(false);

        modal.addComponents(
          new ActionRowBuilder().addComponents(titleInput),
          new ActionRowBuilder().addComponents(descInput),
          new ActionRowBuilder().addComponents(colorInput),
          new ActionRowBuilder().addComponents(imageInput),
          new ActionRowBuilder().addComponents(footerInput)
        );

        return interaction.showModal(modal);
      }

      // /painel-ticket
      if (commandName === 'painel-ticket') {
        const embed = new EmbedBuilder()
          .setColor(THEME_COLOR)
          .setTitle('🎫 Central de Atendimento & Suporte')
          .setDescription(
            'Precisa de suporte, quer tirar dúvidas, denunciar algo ou tratar de parcerias?\n\n' +
            'Selecione a **categoria do atendimento** no menu abaixo para abrir um canal privado com a nossa equipe.'
          )
          .setFooter({ text: `${interaction.guild.name} • Sistema de Tickets` });

        const select = new StringSelectMenuBuilder()
          .setCustomId('ticket_open_select')
          .setPlaceholder('Escolha o motivo do seu ticket...')
          .addOptions([
            { label: 'Suporte Geral', description: 'Dúvidas ou problemas no servidor', value: 'suporte', emoji: '🛠️' },
            { label: 'Parcerias & Comercial', description: 'Propostas de parceria ou divulgação', value: 'parceria', emoji: '🤝' },
            { label: 'Denúncias', description: 'Reportar quebra de regras', value: 'denuncia', emoji: '🚨' }
          ]);

        const row = new ActionRowBuilder().addComponents(select);
        await interaction.channel.send({ embeds: [embed], components: [row] });
        return interaction.reply({ content: '✅ Painel de tickets enviado!', ephemeral: true });
      }

      // /painel-cargos
      if (commandName === 'painel-cargos') {
        const titulo = interaction.options.getString('titulo');
        const descricao = interaction.options.getString('descricao');

        const roleSelect = new RoleSelectMenuBuilder()
          .setCustomId('self_role_select')
          .setPlaceholder('Selecione os cargos que deseja adicionar/remover...')
          .setMinValues(1)
          .setMaxValues(5);

        const embed = new EmbedBuilder()
          .setColor(THEME_COLOR)
          .setTitle(titulo)
          .setDescription(descricao)
          .setFooter({ text: 'Selecione no menu abaixo para alternar seus cargos.' });

        await interaction.channel.send({
          embeds: [embed],
          components: [new ActionRowBuilder().addComponents(roleSelect)]
        });

        return interaction.reply({ content: '✅ Painel de auto-cargos publicado!', ephemeral: true });
      }

      // /ticket (subcomandos)
      if (commandName === 'ticket') {
        if (!interaction.channel.name.startsWith('ticket-')) {
          return interaction.reply({ content: '❌ Este comando só pode ser usado dentro de um canal de ticket.', ephemeral: true });
        }

        const sub = interaction.options.getSubcommand();
        if (sub === 'adicionar') {
          const user = interaction.options.getUser('usuario');
          await interaction.channel.permissionOverwrites.edit(user.id, {
            ViewChannel: true,
            SendMessages: true,
            ReadMessageHistory: true
          });
          return interaction.reply(`✅ ${user} foi adicionado ao ticket.`);
        }

        if (sub === 'remover') {
          const user = interaction.options.getUser('usuario');
          await interaction.channel.permissionOverwrites.delete(user.id);
          return interaction.reply(`🚫 ${user} foi removido do ticket.`);
        }

        if (sub === 'renomear') {
          const novoNome = interaction.options.getString('nome').toLowerCase().replace(/[^a-z0-9-]/g, '-');
          await interaction.channel.setName(`ticket-${novoNome}`);
          return interaction.reply(`✏️ Ticket renomeado para **ticket-${novoNome}**.`);
        }
      }

      // /gestao
      if (commandName === 'gestao') {
        const sub = interaction.options.getSubcommand();

        if (sub === 'limpar') {
          const qtd = interaction.options.getInteger('quantidade');
          const deleted = await interaction.channel.bulkDelete(qtd, true);
          await sendLog(interaction.guild, '🧹 Limpeza de Chat', `${interaction.user.tag} apagou **${deleted.size}** mensagens em ${interaction.channel}.`);
          return interaction.reply({ content: `🧹 **${deleted.size}** mensagens apagadas.`, ephemeral: true });
        }

        if (sub === 'cargo') {
          const acao = interaction.options.getString('acao');
          const membro = interaction.options.getMember('membro');
          const cargo = interaction.options.getRole('cargo');

          if (acao === 'add') {
            await membro.roles.add(cargo);
            await sendLog(interaction.guild, '➕ Cargo Adicionado', `${interaction.user.tag} deu o cargo **${cargo.name}** para ${membro.user.tag}.`);
            return interaction.reply({ content: `✅ Cargo ${cargo} adicionado a ${membro}.`, ephemeral: true });
          } else {
            await membro.roles.remove(cargo);
            await sendLog(interaction.guild, '➖ Cargo Removido', `${interaction.user.tag} removeu o cargo **${cargo.name}** de ${membro.user.tag}.`);
            return interaction.reply({ content: `✅ Cargo ${cargo} removido de ${membro}.`, ephemeral: true });
          }
        }

        if (sub === 'lock') {
          const trancar = interaction.options.getBoolean('trancar');
          await interaction.channel.permissionOverwrites.edit(interaction.guild.roles.everyone, {
            SendMessages: !trancar
          });
          return interaction.reply(trancar ? '🔒 Canal trancado pela administração.' : '🔓 Canal destrancado.');
        }

        if (sub === 'info') {
          const cfg = getGuildConfig(interaction.guild.id);
          const embed = new EmbedBuilder()
            .setColor(THEME_COLOR)
            .setTitle(`📊 Gestão — ${interaction.guild.name}`)
            .setThumbnail(interaction.guild.iconURL())
            .addFields(
              { name: 'Membros', value: `${interaction.guild.memberCount}`, inline: true },
              { name: 'Canais', value: `${interaction.guild.channels.cache.size}`, inline: true },
              { name: 'Cargos', value: `${interaction.guild.roles.cache.size}`, inline: true },
              { name: 'Tickets Abertos (Total)', value: `${cfg.ticketCount}`, inline: true },
              { name: 'Autorole', value: cfg.autoRoleId ? `<@&${cfg.autoRoleId}>` : 'Desativado', inline: true },
              { name: 'Staff Role', value: cfg.staffRoleId ? `<@&${cfg.staffRoleId}>` : 'Não definido', inline: true }
            );
          return interaction.reply({ embeds: [embed], ephemeral: true });
        }
      }
    }

    // 2. MODAL DE CRIAÇÃO DE EMBED
    if (interaction.isModalSubmit() && interaction.customId === 'modal_create_embed') {
      const title = interaction.fields.getTextInputValue('embed_title');
      const desc = interaction.fields.getTextInputValue('embed_desc');
      const colorRaw = interaction.fields.getTextInputValue('embed_color');
      const imageRaw = interaction.fields.getTextInputValue('embed_image');
      const footerRaw = interaction.fields.getTextInputValue('embed_footer');

      const embed = new EmbedBuilder()
        .setTitle(title)
        .setDescription(desc)
        .setColor(colorRaw && /^#?[0-9A-Fa-f]{6}$/.test(colorRaw) ? parseInt(colorRaw.replace('#', ''), 16) : THEME_COLOR);

      if (imageRaw && imageRaw.startsWith('http')) embed.setImage(imageRaw);
      if (footerRaw) embed.setFooter({ text: footerRaw });

      await interaction.channel.send({ embeds: [embed] });
      return interaction.reply({ content: '✅ Embed enviada no canal!', ephemeral: true });
    }

    // 3. MENU DE SELEÇÃO: ABRIR TICKET
    if (interaction.isStringSelectMenu() && interaction.customId === 'ticket_open_select') {
      const motivo = interaction.values[0];
      const cfg = getGuildConfig(interaction.guild.id);

      // Evita ticket duplicado do mesmo usuário
      const existing = interaction.guild.channels.cache.find(
        c => c.name.startsWith('ticket-') && c.topic === interaction.user.id
      );
      if (existing) {
        return interaction.reply({ content: `⚠️ Você já possui um ticket aberto: ${existing}`, ephemeral: true });
      }

      const nextNum = cfg.ticketCount + 1;
      updateGuildConfig(interaction.guild.id, { ticketCount: nextNum });

      const permissions = [
        { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        {
          id: interaction.user.id,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles]
        }
      ];

      if (cfg.staffRoleId) {
        permissions.push({
          id: cfg.staffRoleId,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels]
        });
      }

      const ticketChannel = await interaction.guild.channels.create({
        name: `ticket-${motivo}-${String(nextNum).padStart(3, '0')}`,
        type: ChannelType.GuildText,
        parent: cfg.ticketCategoryId || null,
        topic: interaction.user.id,
        permissionOverwrites: permissions
      });

      const welcomeEmbed = new EmbedBuilder()
        .setColor(THEME_COLOR)
        .setTitle(`🎫 Ticket #${String(nextNum).padStart(3, '0')} — ${motivo.toUpperCase()}`)
        .setDescription(
          `Olá ${interaction.user}, bem-vindo ao seu atendimento!\n` +
          `Descreva detalhadamente o que você precisa para agilizar o suporte.\n\n` +
          `**Controles do Ticket:**\n` +
          `• **Assumir:** Um membro da staff assume o atendimento.\n` +
          `• **Salvar Log:** Gera um arquivo \`.txt\` com todas as mensagens.\n` +
          `• **Fechar:** Encerra e deleta o canal do ticket.`
        )
        .setTimestamp();

      const controlRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ticket_claim').setLabel('Assumir Ticket').setStyle(ButtonStyle.Primary).setEmoji('🙋‍♂️'),
        new ButtonBuilder().setCustomId('ticket_transcript').setLabel('Salvar Log').setStyle(ButtonStyle.Secondary).setEmoji('📄'),
        new ButtonBuilder().setCustomId('ticket_close').setLabel('Fechar Ticket').setStyle(ButtonStyle.Danger).setEmoji('🔒')
      );

      await ticketChannel.send({
        content: `${interaction.user} ${cfg.staffRoleId ? `<@&${cfg.staffRoleId}>` : ''}`,
        embeds: [welcomeEmbed],
        components: [controlRow]
      });

      await sendLog(
        interaction.guild,
        '🎫 Ticket Aberto',
        `Canal: ${ticketChannel}\nAutor: ${interaction.user.tag}\nCategoria: **${motivo}**`
      );

      return interaction.reply({ content: `✅ Seu ticket foi aberto em ${ticketChannel}!`, ephemeral: true });
    }

    // 4. BOTÕES DE CONTROLE DENTRO DO TICKET
    if (interaction.isButton()) {
      if (interaction.customId === 'ticket_claim') {
        const embed = new EmbedBuilder()
          .setColor(0x10B981)
          .setDescription(`✅ O atendimento deste ticket foi assumido por ${interaction.user}.`);
        return interaction.reply({ embeds: [embed] });
      }

      if (interaction.customId === 'ticket_transcript') {
        await interaction.deferReply({ ephemeral: true });
        const messages = await interaction.channel.messages.fetch({ limit: 100 });
        const ordered = Array.from(messages.values()).reverse();

        const lines = ordered.map(m => `[${m.createdAt.toLocaleString('pt-BR')}] ${m.author.tag}: ${m.content || '[Embed/Anexo]'}`);
        const buffer = Buffer.from(lines.join('\n'), 'utf8');
        const attachment = new AttachmentBuilder(buffer, { name: `${interaction.channel.name}-log.txt` });

        await sendLog(interaction.guild, '📄 Transcript Salvo', `Log gerado por ${interaction.user.tag} no canal **${interaction.channel.name}**.`);
        const cfg = getGuildConfig(interaction.guild.id);
        if (cfg.logChannelId) {
          const logCh = interaction.guild.channels.cache.get(cfg.logChannelId);
          if (logCh) await logCh.send({ files: [attachment] }).catch(() => {});
        }

        return interaction.editReply({ content: '📄 Transcript gerado e enviado para o canal de logs:', files: [attachment] });
      }

      if (interaction.customId === 'ticket_close') {
        await interaction.reply('🔒 Fechando ticket e salvando histórico em 5 segundos...');
        await sendLog(interaction.guild, '🔒 Ticket Fechado', `O canal **${interaction.channel.name}** foi encerrado por ${interaction.user.tag}.`);
        setTimeout(() => {
          interaction.channel.delete().catch(() => {});
        }, 5000);
      }
    }

    // 5. PAINEL DE AUTO-CARGOS (SELECT MENU)
    if (interaction.isRoleSelectMenu() && interaction.customId === 'self_role_select') {
      const selectedRoles = interaction.roles;
      const added = [];
      const removed = [];

      for (const [roleId, role] of selectedRoles) {
        if (role.managed || role.position >= interaction.guild.members.me.roles.highest.position) continue;
        if (interaction.member.roles.cache.has(roleId)) {
          await interaction.member.roles.remove(roleId);
          removed.push(role.name);
        } else {
          await interaction.member.roles.add(roleId);
          added.push(role.name);
        }
      }

      return interaction.reply({
        content: `🎭 Cargos atualizados!\n${added.length ? `**Adicionados:** ${added.join(', ')}\n` : ''}${removed.length ? `**Removidos:** ${removed.join(', ')}` : ''}`,
        ephemeral: true
      });
    }
  } catch (err) {
    console.error('Erro na interação:', err);
    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: '❌ Ocorreu um erro ao executar esta ação. Verifique as permissões do bot.', ephemeral: true }).catch(() => {});
    }
  }
});

client.login(process.env.TOKEN);