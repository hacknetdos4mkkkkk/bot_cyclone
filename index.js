const {
    Client,
    GatewayIntentBits,
    SlashCommandBuilder,
    REST,
    Routes,
    PermissionFlagsBits,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    EmbedBuilder,
    ButtonBuilder,
    ButtonStyle,
    Events,
    ChannelType
} = require('discord.js');

const fs = require('fs');
const path = require('path');

const TOKEN = 'MTUxNzczMDA5MDkzMzQyNDE1OA.G4bv0C.603ihK4k9X1NQuMRwYNggsJpXRZXzPdxOeWEVc';
const CLIENT_ID = '1517730090933424158';

const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.DirectMessages]
});

// Função para obter saudação de acordo com hora
const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return '🌅 Bom dia';
    if (hour >= 12 && hour < 18) return '☀️ Boa tarde';
    if (hour >= 18 && hour < 21) return '🌆 Boa noite';
    return '🌙 Boa madrugada';
};

// Helper functions para gerenciar arquivos INI
const loadINI = (filePath) => {
    if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, '');
        return {};
    }
    const content = fs.readFileSync(filePath, 'utf-8');
    const data = {};
    content.split('\n').forEach(line => {
        if (line.trim()) {
            const [key, ...valueParts] = line.split('=');
            if (key && key.trim()) {
                data[key.trim()] = valueParts.join('=').trim();
            }
        }
    });
    return data;
};

const saveINI = (filePath, data) => {
    const content = Object.entries(data)
        .map(([key, value]) => `${key}=${value}`)
        .join('\n');
    fs.writeFileSync(filePath, content, 'utf-8');
};

const dadosPath = path.join(__dirname, 'dados.ini');
const channelPath = path.join(__dirname, 'Channel.ini');
const roleTagPath = path.join(__dirname, 'roletag.ini');
const roleStorePath = path.join(__dirname, 'roledup_cache.ini');
const recruitRolePath = path.join(__dirname, 'recruit_roles.ini');

const roleCache = new Map();

client.once(Events.ClientReady, async () => {
    console.log(`${client.user.tag} online`);

    const commands = [
        new SlashCommandBuilder()
            .setName('roledup')
            .setDescription('Duplica um cargo completo')
            .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
        new SlashCommandBuilder()
            .setName('verify')
            .setDescription('Enviar embed de verificação administrativo')
            .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
        new SlashCommandBuilder()
            .setName('sendverify')
            .setDescription('Selecionar canal para enviar verificações')
            .addChannelOption(option =>
                option.setName('canal')
                    .setDescription('Canal para enviar verificações')
                    .addChannelTypes(ChannelType.GuildText)
                    .setRequired(true)
            )
            .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
        new SlashCommandBuilder()
            .setName('roletag')
            .setDescription('Atribuir tag automática a um cargo')
            .addRoleOption(option =>
                option.setName('cargo')
                    .setDescription('Cargo para receber a tag')
                    .setRequired(true)
            )
            .addStringOption(option =>
                option.setName('tag')
                    .setDescription('Tag com % no lugar do nome (ex: ᴬᴰᴹ % ᴮᶜᴺ🃏)')
                    .setRequired(true)
            )
            .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
        new SlashCommandBuilder()
            .setName('recruitrole')
            .setDescription('Definir cargo que pode recrutar (usar botões de verificação)')
            .addRoleOption(option =>
                option.setName('cargo')
                    .setDescription('Cargo que terá permissão para recrutar')
                    .setRequired(true)
            )
            .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    ];

    const rest = new REST({ version: '10' }).setToken(TOKEN);

    try {
        await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
        console.log('Comandos registrados');
    } catch (err) {
        console.error('Falha ao registrar comandos:', err);
    }

    // Carregar roletags ao iniciar
    const roleTagData = loadINI(roleTagPath);
    if (Object.keys(roleTagData).length > 0) {
        console.log(`Carregadas ${Object.keys(roleTagData).length} roletags`);
    }

    // Iniciar verificação de tags a cada 15 minutos
    setInterval(() => checkAndUpdateRoleTags(client), 15 * 60 * 1000);
    console.log('Verificação de tags iniciada (a cada 15 minutos)');
});

client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.guild) return;

    // COMANDO /roledup
    if (interaction.isChatInputCommand() && interaction.commandName === 'roledup') {
        if (!interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
            return interaction.reply({
                content: 'Você precisa ser administrador para usar este comando.',
                ephemeral: true
            });
        }

        const roles = interaction.guild.roles.cache
            .filter(role => !role.managed && role.id !== interaction.guild.id)
            .sort((a, b) => b.position - a.position)
            .first(25);

        if (!roles.length) {
            return interaction.reply({
                content: 'Não há cargos disponíveis para duplicar.',
                ephemeral: true
            });
        }

        const menu = new StringSelectMenuBuilder()
            .setCustomId('select_role_duplicate')
            .setPlaceholder('Selecione o cargo que deseja duplicar');

        roles.forEach(role => {
            menu.addOptions({
                label: role.name.slice(0, 100),
                value: role.id
            });
        });

        const row = new ActionRowBuilder().addComponents(menu);

        await interaction.reply({
            content: 'Escolha o cargo que deseja copiar:',
            components: [row],
            ephemeral: true
        });
        return;
    }

    // COMANDO /sendverify
    if (interaction.isChatInputCommand() && interaction.commandName === 'sendverify') {
        const channel = interaction.options.getChannel('canal');
        const channelData = loadINI(channelPath);
        channelData[interaction.guildId] = channel.id;
        saveINI(channelPath, channelData);

        await interaction.reply({
            content: `✅ Canal de verificação definido para ${channel}`,
            ephemeral: true
        });
        return;
    }

    // COMANDO /roletag
    if (interaction.isChatInputCommand() && interaction.commandName === 'roletag') {
        const role = interaction.options.getRole('cargo');
        const tag = interaction.options.getString('tag');

        const roleTagData = loadINI(roleTagPath);
        roleTagData[`${interaction.guildId}:${role.id}`] = tag;
        saveINI(roleTagPath, roleTagData);

        await interaction.reply({
            content: `✅ Tag "${tag}" atribuída ao cargo ${role}. Verificação iniciada a cada 15 minutos.`,
            ephemeral: true
        });
        return;
    }

    // COMANDO /recruitrole
    if (interaction.isChatInputCommand() && interaction.commandName === 'recruitrole') {
        const role = interaction.options.getRole('cargo');
        const recruitRoleData = loadINI(recruitRolePath);
        recruitRoleData[interaction.guildId] = role.id;
        saveINI(recruitRolePath, recruitRoleData);

        await interaction.reply({
            content: `✅ Cargo **${role.name}** agora pode recrutar e usar os botões de verificação!`,
            ephemeral: true
        });
        return;
    }

    // COMANDO /verify
    if (interaction.isChatInputCommand() && interaction.commandName === 'verify') {
        const verifyEmbed = new EmbedBuilder()
            .setColor('#5865F2')
            .setTitle('🔐 Verificação Administrativa - Cyclone')
            .setDescription('Clique no botão abaixo para se verificar e obter seu cargo administrativo.')
            .setFooter({ text: 'Sistema de Verificação Cyclone' });

        const verifyButton = new ButtonBuilder()
            .setCustomId('verify_button')
            .setLabel('✓ Verificar-se')
            .setStyle(ButtonStyle.Primary);

        const row = new ActionRowBuilder().addComponents(verifyButton);

        await interaction.reply({
            embeds: [verifyEmbed],
            components: [row]
        });
        return;
    }

    // SELECT MENU para duplicar cargo
    if (interaction.isStringSelectMenu() && interaction.customId === 'select_role_duplicate') {
        roleCache.set(interaction.user.id, interaction.values[0]);

        const modal = new ModalBuilder()
            .setCustomId('duplicar_role_modal')
            .setTitle('Duplicar Cargo');

        const input = new TextInputBuilder()
            .setCustomId('novo_nome')
            .setLabel('Nome do novo cargo')
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const row = new ActionRowBuilder().addComponents(input);
        modal.addComponents(row);

        await interaction.showModal(modal);
        return;
    }

    // BUTTON para verificação
    if (interaction.isButton() && interaction.customId === 'verify_button') {
        const apellidoModal = new ModalBuilder()
            .setCustomId('apelido_modal')
            .setTitle('Verificação - Informe seu Apelido');

        const apelidoInput = new TextInputBuilder()
            .setCustomId('apelido')
            .setLabel('Seu apelido')
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const row = new ActionRowBuilder().addComponents(apelidoInput);
        apellidoModal.addComponents(row);

        await interaction.showModal(apellidoModal);
        return;
    }

    // MODAL para apelido
    if (interaction.isModalSubmit() && interaction.customId === 'apelido_modal') {
        const apelido = interaction.fields.getTextInputValue('apelido');
        const dadosData = loadINI(dadosPath);
        const userData = {
            userId: interaction.user.id,
            username: interaction.user.username,
            apelido: apelido,
            cargoId: null,
            verificado: false,
            messageId: null,
            timestamp: Date.now()
        };
        dadosData[interaction.user.id] = JSON.stringify(userData);
        saveINI(dadosPath, dadosData);

        // Mensagem privada decorada
        const greeting = getGreeting();
        const dmEmbed = new EmbedBuilder()
            .setColor('#5865F2')
            .setTitle(`${greeting}! 👋`)
            .setDescription(`Olá **${apelido}**,\n\nSua verificação foi submetida com sucesso! ✨`)
            .addFields(
                { name: '📋 Seu Apelido', value: `\`${apelido}\``, inline: true },
                { name: '⏳ Status', value: 'Aguardando aprovação', inline: true },
                { name: '\u200b', value: '---', inline: false },
                { name: '📌 O que fazer agora?', value: '🔹 Um administrador superior analisará sua solicitação\n🔹 Você receberá uma notificação quando for aprovado\n🔹 Bem-vindo ao baile da Cyclone! 🎭' }
            )
            .setThumbnail(interaction.user.displayAvatarURL())
            .setFooter({ text: 'Sistema de Verificação Cyclone', iconURL: client.user.displayAvatarURL() })
            .setTimestamp();

        interaction.user.send({ embeds: [dmEmbed] }).catch(() => {});

        // Enviar ficha para o canal
        const channelData = loadINI(channelPath);
        const verifyChannelId = channelData[interaction.guildId];

        if (verifyChannelId) {
            const channel = interaction.guild.channels.cache.get(verifyChannelId);
            if (channel) {
                const perfilEmbed = new EmbedBuilder()
                    .setColor('#2F3136')
                    .setTitle('🔍 Ficha de Verificação')
                    .addFields(
                        { name: 'Usuário', value: `<@${interaction.user.id}>`, inline: true },
                        { name: 'Apelido', value: `**${apelido}**`, inline: true },
                        { name: 'Cargo Selecionado', value: '❌ Nenhum', inline: false },
                        { name: 'Status', value: '⏳ Aguardando seleção', inline: false }
                    )
                    .setThumbnail(interaction.user.displayAvatarURL())
                    .setFooter({ text: `ID: ${interaction.user.id}` })
                    .setTimestamp();

                const selectCargoBtn = new ButtonBuilder()
                    .setCustomId(`select_cargo:${interaction.user.id}`)
                    .setLabel('Selecionar Cargo')
                    .setStyle(ButtonStyle.Primary);

                const renomearBtn = new ButtonBuilder()
                    .setCustomId(`renomear:${interaction.user.id}`)
                    .setLabel('Renomear')
                    .setStyle(ButtonStyle.Secondary);

                const aceitarBtn = new ButtonBuilder()
                    .setCustomId(`aceitar_verify:${interaction.user.id}`)
                    .setLabel('✓ Aceitar Verificação')
                    .setStyle(ButtonStyle.Success)
                    .setDisabled(true);

                const row = new ActionRowBuilder().addComponents(selectCargoBtn, renomearBtn, aceitarBtn);

                const sentMessage = await channel.send({
                    embeds: [perfilEmbed],
                    components: [row]
                }).catch(err => {
                    console.error('Erro ao enviar para canal:', err);
                    return null;
                });

                if (sentMessage) {
                    const selectCargoBtnUpdated = new ButtonBuilder()
                        .setCustomId(`select_cargo:${interaction.user.id}:${sentMessage.id}`)
                        .setLabel('Selecionar Cargo')
                        .setStyle(ButtonStyle.Primary);

                    const renomearBtnUpdated = new ButtonBuilder()
                        .setCustomId(`renomear:${interaction.user.id}:${sentMessage.id}`)
                        .setLabel('Renomear')
                        .setStyle(ButtonStyle.Secondary);

                    const aceitarBtnUpdated = new ButtonBuilder()
                        .setCustomId(`aceitar_verify:${interaction.user.id}:${sentMessage.id}`)
                        .setLabel('✓ Aceitar Verificação')
                        .setStyle(ButtonStyle.Success)
                        .setDisabled(true);

                    const rowUpdated = new ActionRowBuilder().addComponents(selectCargoBtnUpdated, renomearBtnUpdated, aceitarBtnUpdated);
                    await sentMessage.edit({ components: [rowUpdated] }).catch(err => console.error('Erro ao atualizar IDs da ficha:', err));
                    const updatedUserData = JSON.parse(dadosData[interaction.user.id]);
                    updatedUserData.messageId = sentMessage.id;
                    dadosData[interaction.user.id] = JSON.stringify(updatedUserData);
                    saveINI(dadosPath, dadosData);
                }
            }
        }

        await interaction.reply({
            content: `✅ Apelido registrado! Verifique sua **DM** para instruções.`,
            ephemeral: true
        });
        return;
    }

    // BUTTON para selecionar cargo
    if (interaction.isButton() && interaction.customId.startsWith('select_cargo:')) {
        const parts = interaction.customId.split(':');
        const userId = parts[1];
        const messageId = parts[2] || interaction.message.id;
        
        // Verificar se é administrador ou recrutador
        const recruitRoleData = loadINI(recruitRolePath);
        const recruitRoleId = recruitRoleData[interaction.guildId];
        const isAdmin = interaction.member.permissions.has(PermissionFlagsBits.Administrator);
        const isRecruiter = recruitRoleId && interaction.member.roles.cache.has(recruitRoleId);
        
        if (!isAdmin && !isRecruiter) {
            return interaction.reply({ content: 'Apenas administradores e recrutadores podem selecionar cargos!', ephemeral: true });
        }

        const roles = interaction.guild.roles.cache
            .filter(role => 
                !role.managed && 
                role.id !== interaction.guild.id
            )
            .sort((a, b) => b.position - a.position)
            .first(25);

        if (!roles.length) {
            return interaction.reply({
                content: 'Não há cargos disponíveis para selecionar.',
                ephemeral: true
            });
        }

        const selectMenu = new StringSelectMenuBuilder()
            .setCustomId(`cargo_select:${userId}:${messageId}`)
            .setPlaceholder('Selecione um cargo');

        roles.forEach(role => {
            selectMenu.addOptions({
                label: role.name.slice(0, 100),
                value: role.id
            });
        });

        const row = new ActionRowBuilder().addComponents(selectMenu);

        await interaction.reply({
            content: 'Selecione o cargo que deseja atribuir:',
            components: [row],
            ephemeral: true
        });
        return;
    }

    // SELECT para cargo
    if (interaction.isStringSelectMenu() && interaction.customId.startsWith('cargo_select:')) {
        const parts = interaction.customId.split(':');
        const userId = parts[1];
        const messageId = parts[2];
        
        // Verificar se é administrador ou recrutador
        const recruitRoleData = loadINI(recruitRolePath);
        const recruitRoleId = recruitRoleData[interaction.guildId];
        const isAdmin = interaction.member.permissions.has(PermissionFlagsBits.Administrator);
        const isRecruiter = recruitRoleId && interaction.member.roles.cache.has(recruitRoleId);
        
        if (!isAdmin && !isRecruiter) {
            return interaction.reply({ content: 'Apenas administradores e recrutadores podem atribuir cargos!', ephemeral: true });
        }

        try {
            const dadosData = loadINI(dadosPath);
            let userData = dadosData[userId] ? JSON.parse(dadosData[userId]) : null;

            if (!userData && messageId) {
                const channelData = loadINI(channelPath);
                const verifyChannelId = channelData[interaction.guildId];
                const verifyChannel = verifyChannelId ? interaction.guild.channels.cache.get(verifyChannelId) : null;
                const originalMessage = verifyChannel ? await verifyChannel.messages.fetch(messageId).catch(() => null) : null;

                if (originalMessage && originalMessage.embeds.length > 0) {
                    const embed = originalMessage.embeds[0];
                    const userField = embed.fields.find(field => field.name === 'Usuário');
                    const apelidoField = embed.fields.find(field => field.name === 'Apelido');
                    const username = userField ? userField.value.replace(/[<@!>]/g, '') : userId;
                    const apelido = apelidoField ? apelidoField.value.replace(/\*\*/g, '') : '';
                    userData = {
                        userId,
                        username,
                        apelido,
                        cargoId: null,
                        verificado: false,
                        messageId,
                        timestamp: Date.now()
                    };
                    dadosData[userId] = JSON.stringify(userData);
                    saveINI(dadosPath, dadosData);
                }
            }

            if (!userData) {
                return interaction.reply({ content: 'Dados do usuário não encontrados. Refaça a verificação.', ephemeral: true });
            }

            const cargoId = interaction.values[0];
            const cargo = interaction.guild.roles.cache.get(cargoId);

            if (!cargo) {
                return interaction.reply({ content: 'Cargo selecionado não encontrado. Tente novamente.', ephemeral: true });
            }

            userData.cargoId = cargoId;
            dadosData[userId] = JSON.stringify(userData);
            saveINI(dadosPath, dadosData);

            if (messageId) {
                const channelData = loadINI(channelPath);
                const verifyChannelId = channelData[interaction.guildId];
                const verifyChannel = verifyChannelId ? interaction.guild.channels.cache.get(verifyChannelId) : null;
                const originalMessage = verifyChannel ? await verifyChannel.messages.fetch(messageId).catch(() => null) : null;
                if (originalMessage && originalMessage.embeds.length > 0) {
                    const embedData = originalMessage.embeds[0];
                    const fields = Array.isArray(embedData.fields) ? embedData.fields : [];
                    const updatedFields = fields.map(field => {
                        if (field.name === 'Cargo Selecionado') {
                            return { name: field.name, value: `**${cargo.name}**`, inline: false };
                        }
                        if (field.name === 'Status') {
                            return { name: field.name, value: '✅ Cargo selecionado e pronto para aceitação', inline: false };
                        }
                        return field;
                    });

                    const selectCargoBtn = new ButtonBuilder()
                        .setCustomId(`select_cargo:${userId}:${messageId}`)
                        .setLabel('Selecionar Cargo')
                        .setStyle(ButtonStyle.Primary);

                    const renomearBtn = new ButtonBuilder()
                        .setCustomId(`renomear:${userId}:${messageId}`)
                        .setLabel('Renomear')
                        .setStyle(ButtonStyle.Secondary);

                    const aceitarBtn = new ButtonBuilder()
                        .setCustomId(`aceitar_verify:${userId}:${messageId}`)
                        .setLabel('✓ Aceitar Verificação')
                        .setStyle(ButtonStyle.Success)
                        .setDisabled(false);

                    const rowUpdated = new ActionRowBuilder().addComponents(selectCargoBtn, renomearBtn, aceitarBtn);
                    const updatedEmbed = EmbedBuilder.from(embedData).setFields(updatedFields);
                    await originalMessage.edit({ embeds: [updatedEmbed], components: [rowUpdated] })
                        .catch(err => console.error('Erro ao atualizar ficha após seleção de cargo:', err));
                }
            }

            await interaction.reply({
                content: `✅ Cargo **${cargo.name}** selecionado para <@${userId}>!`,
                ephemeral: true
            });
        } catch (err) {
            console.error('Erro no select de cargo:', err);
            await interaction.reply({ content: 'Ocorreu um erro ao selecionar o cargo. Tente novamente.', ephemeral: true });
        }
        return;
    }

    // BUTTON renomear
    if (interaction.isButton() && interaction.customId.startsWith('renomear:')) {
        const userId = interaction.customId.split(':')[1];
        
        // Verificar se é administrador ou recrutador
        const recruitRoleData = loadINI(recruitRolePath);
        const recruitRoleId = recruitRoleData[interaction.guildId];
        const isAdmin = interaction.member.permissions.has(PermissionFlagsBits.Administrator);
        const isRecruiter = recruitRoleId && interaction.member.roles.cache.has(recruitRoleId);
        
        if (!isAdmin && !isRecruiter) {
            return interaction.reply({ content: 'Apenas administradores e recrutadores podem renomear!', ephemeral: true });
        }

        const dadosData = loadINI(dadosPath);
        const userData = JSON.parse(dadosData[userId]);
        const member = await interaction.guild.members.fetch(userId).catch(() => null);

        if (!member) {
            return interaction.reply({
                content: 'Membro não encontrado no servidor!',
                ephemeral: true
            });
        }

        const novoNome = `${userData.apelido}`;

        try {
            await member.setNickname(novoNome);
            await interaction.reply({
                content: `✅ ${member.user.username} foi renomeado para "${novoNome}"`,
                ephemeral: true
            });
        } catch (err) {
            await interaction.reply({
                content: 'Erro ao renomear. Verifique permissões.',
                ephemeral: true
            });
        }
        return;
    }

    // BUTTON aceitar verificação
    if (interaction.isButton() && interaction.customId.startsWith('aceitar_verify:')) {
        const userId = interaction.customId.split(':')[1];
        
        // Verificar se é administrador ou recrutador
        const recruitRoleData = loadINI(recruitRolePath);
        const recruitRoleId = recruitRoleData[interaction.guildId];
        const isAdmin = interaction.member.permissions.has(PermissionFlagsBits.Administrator);
        const isRecruiter = recruitRoleId && interaction.member.roles.cache.has(recruitRoleId);
        
        if (!isAdmin && !isRecruiter) {
            return interaction.reply({ content: 'Apenas administradores e recrutadores podem aceitar verificações!', ephemeral: true });
        }
        
        const dadosData = loadINI(dadosPath);
        const userData = JSON.parse(dadosData[userId]);

        if (!userData.cargoId) {
            return interaction.reply({
                content: 'Cargo não foi selecionado! Clique em "Selecionar Cargo" primeiro.',
                ephemeral: true
            });
        }

        const cargo = interaction.guild.roles.cache.get(userData.cargoId);
        const member = await interaction.guild.members.fetch(userId).catch(() => null);

        if (!member) {
            return interaction.reply({
                content: 'Membro não encontrado no servidor!',
                ephemeral: true
            });
        }

        try {
            await member.roles.add(cargo);
            userData.verificado = true;
            dadosData[userId] = JSON.stringify(userData);
            saveINI(dadosPath, dadosData);

            // Mensagem de aceito no privado
            const acceptEmbed = new EmbedBuilder()
                .setColor('#43B581')
                .setTitle('✅ Verificação Aceita!')
                .setDescription(`Sua verificação foi **ACEITA** com sucesso! 🎉`)
                .addFields(
                    { name: '👤 Aceito por', value: `${interaction.user}`, inline: true },
                    { name: '🎖️ Cargo Atribuído', value: `**${cargo.name}**`, inline: true },
                    { name: '📝 Seu Apelido', value: `\`${userData.apelido}\``, inline: false },
                    { name: '\u200b', value: '═══════════════════════════════════', inline: false },
                    { name: '🎭 Bem-vindo ao Baile da Cyclone!', value: `Você agora faz parte de nossa comunidade premium! Aproveite todos os benefícios exclusivos que vêm com seu novo cargo e continue desfrutando de uma experiência incrível em nosso servidor.\n\n✨ **Divirta-se e bem-vindo!** ✨` }
                )
                .setThumbnail(interaction.guild.iconURL())
                .setFooter({ text: 'Sistema de Verificação Cyclone', iconURL: client.user.displayAvatarURL() })
                .setTimestamp();

            await member.user.send({ embeds: [acceptEmbed] }).catch(() => {});

            // Atualizar o embed da ficha no canal
            if (interaction.message) {
                const embedData = interaction.message.embeds[0];
                if (embedData) {
                    const fields = Array.isArray(embedData.fields) ? embedData.fields : [];
                    const updatedFields = fields.map(field => {
                        if (field.name === 'Status') {
                            return { name: 'Status', value: `✅ Aceito por ${interaction.user}`, inline: false };
                        }
                        return field;
                    });

                    const updatedEmbed = EmbedBuilder.from(embedData)
                        .setFields(updatedFields)
                        .setColor('#43B581');

                    await interaction.message.edit({ embeds: [updatedEmbed], components: [] })
                        .catch(err => console.error('Erro ao atualizar ficha final:', err));
                }
            }

            const greeting = getGreeting();
            await interaction.reply({
                content: `${greeting}! Você aceitou a solicitação de **${member.user.username}** com o cargo **${cargo.name}**.`,
                ephemeral: true
            });
        } catch (err) {
            console.error('Erro ao aceitar verificação:', err);
            await interaction.reply({
                content: '❌ Erro ao atribuir cargo. Verifique permissões.',
                ephemeral: true
            });
        }
        return;
    }

    // MODAL para duplicar cargo
    if (interaction.isModalSubmit() && interaction.customId === 'duplicar_role_modal') {
        await interaction.deferReply({ ephemeral: true });

        const roleId = roleCache.get(interaction.user.id);
        roleCache.delete(interaction.user.id);

        if (!roleId) {
            return interaction.editReply({
                content: 'Cargo não encontrado.'
            });
        }

        const oldRole = interaction.guild.roles.cache.get(roleId);
        if (!oldRole) {
            return interaction.editReply({
                content: 'Cargo original não encontrado.'
            });
        }

        try {
            const roleOptions = {
                name: interaction.fields.getTextInputValue('novo_nome'),
                hoist: oldRole.hoist,
                permissions: oldRole.permissions,
                mentionable: oldRole.mentionable,
                reason: `Duplicado por ${interaction.user.tag}`
            };

            if (typeof oldRole.color === 'number' && oldRole.color !== 0) {
                roleOptions.color = oldRole.color;
            }

            const newRole = await interaction.guild.roles.create(roleOptions);

            try {
                await newRole.setPosition(oldRole.position);
            } catch (error) {
                console.warn('Posição não definida:', error);
            }

            for (const channel of interaction.guild.channels.cache.values()) {
                const overwrites = channel.permissionOverwrites;
                if (!overwrites) continue;

                const overwrite = overwrites.cache?.get(oldRole.id);
                if (!overwrite) continue;

                await channel.permissionOverwrites.create(newRole, {
                    allow: overwrite.allow,
                    deny: overwrite.deny
                }).catch(() => {});
            }

            await interaction.editReply({
                content: `✅ Cargo duplicado com sucesso!\n\n**Original:** ${oldRole.name}\n**Novo:** ${newRole.name}\n\nPermissões copiadas em todos os canais.`
            });
        } catch (err) {
            console.error('Erro ao duplicar:', err);
            await interaction.editReply({
                content: 'Erro ao duplicar o cargo. Verifique permissões.'
            });
        }
    }
});

// Função para verificar e atualizar tags de cargo
async function checkAndUpdateRoleTags(client) {
    const roleTagData = loadINI(roleTagPath);
    if (Object.keys(roleTagData).length === 0) return;

    const guilds = client.guilds.cache;

    for (const [guildId, guild] of guilds) {
        for (const [key, tagFormat] of Object.entries(roleTagData)) {
            const [keyGuildId, roleId] = key.split(':');
            if (keyGuildId !== guildId) continue;

            const role = guild.roles.cache.get(roleId);
            if (!role) continue;

            try {
                const members = await guild.members.fetch({ force: false });
                const roleMembers = members.filter(m => m.roles.cache.has(roleId));

                for (const [, member] of roleMembers) {
                    const expectedNick = tagFormat.replace(/%/g, member.user.username);

                    if (member.displayName !== expectedNick) {
                        try {
                            await member.setNickname(expectedNick);
                            console.log(`✓ Atualizado: ${member.user.username} → ${expectedNick}`);
                        } catch (err) {
                            console.error(`✗ Erro ao renomear ${member.user.username}:`, err.message);
                        }
                    }
                }
            } catch (err) {
                console.error(`Erro ao buscar membros de ${guild.name}:`, err.message);
            }
        }
    }
}

client.login(TOKEN);
