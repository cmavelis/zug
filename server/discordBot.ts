import 'dotenv/config';
import { Client, Events, GatewayIntentBits, Options } from 'discord.js';

let botClientPromise: Promise<Client> | null = null;

export const getBotClient = async () => {
  if (!botClientPromise) {
    const botClient = new Client({
      intents: [GatewayIntentBits.Guilds],
      // don't include old messages in cache
      makeCache: Options.cacheWithLimits({
        ...Options.DefaultMakeCacheSettings,
        MessageManager: 0,
      }),
    });

    botClient.once(Events.ClientReady, (c: { user: { tag: any } }) => {
      console.log(`Discord bot ready! Logged in as ${c.user.tag}`);
    });

    botClientPromise = botClient.login(process.env.DISCORD_BOT_TOKEN).then(
      () => botClient,
      (error) => {
        // login() cleans up after itself; clear the cache so a later send retries
        botClientPromise = null;
        throw error;
      },
    );
  }

  return botClientPromise;
};

export const discordAvailable = Boolean(process.env.DISCORD_BOT_TOKEN);

// optional; shown on the Settings page to people who need to join
export const discordInviteUrl = process.env.DISCORD_INVITE_URL || null;

/** Throws if the message can't be delivered, e.g. no shared server. */
export const sendDiscordDM = async (id: string, message: string) => {
  const botClient = await getBotClient();
  await botClient.users.send(id, message);
};

/**
 * The bot can only DM people who share a server with it. Looks the user up
 * in each server over REST, which doesn't need the privileged members intent.
 */
export const isInBotServer = async (id: string) => {
  if (!discordAvailable) return false;
  try {
    const botClient = await getBotClient();
    const guilds = await botClient.guilds.fetch();
    for (const partial of guilds.values()) {
      const guild = await partial.fetch();
      const member = await guild.members.fetch(id).catch(() => null);
      if (member) return true;
    }
    return false;
  } catch (error) {
    console.error(`Could not check Discord servers for ${id}:`, error);
    return false;
  }
};

interface DiscordUserMessage {
  id: string;
  message: string;
}
export const messageDiscordUser = async ({
  id,
  message,
}: DiscordUserMessage) => {
  if (!id) {
    console.debug('Discord message not sent: no user ID provided');
    return;
  }

  try {
    await sendDiscordDM(id, message);
  } catch (error) {
    console.error(`Failed to send Discord message to user ${id}:`, error);
  }
};
