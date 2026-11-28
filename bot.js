import "dotenv/config";
import {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder
} from "discord.js";
import { DateTime, IANAZone } from "luxon";
import fs from "node:fs";
import path from "node:path";

const TOKEN = process.env.DISCORD_TOKEN;
const API_VERSION = "10";
const PREFERENCES_FILE = path.join(process.cwd(), "timezone-preferences.json");

if (!TOKEN) {
  throw new Error("Missing DISCORD_TOKEN in your environment.");
}

const ZONE_ALIASES = {
  EST: "America/New_York",
  EDT: "America/New_York",
  CST: "America/Chicago",
  CDT: "America/Chicago",
  MST: "America/Denver",
  MDT: "America/Denver",
  PST: "America/Los_Angeles",
  PDT: "America/Los_Angeles",
  GMT: "Etc/GMT",
  UTC: "Etc/UTC"
};

const COMMON_ZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Phoenix",
  "America/Anchorage",
  "Pacific/Honolulu",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Asia/Shanghai",
  "Australia/Sydney",
  "Pacific/Auckland"
];

function loadPreferences() {
  try {
    return JSON.parse(fs.readFileSync(PREFERENCES_FILE, "utf8"));
  } catch {
    return {};
  }
}

const preferences = loadPreferences();

function savePreferences() {
  fs.writeFileSync(PREFERENCES_FILE, JSON.stringify(preferences, null, 2));
}

function normalizeZone(input) {
  const value = input.trim();
  return ZONE_ALIASES[value.toUpperCase()] || value;
}

function getZone(input) {
  const zone = normalizeZone(input);
  if (!IANAZone.isValidZone(zone)) {
    throw new Error(
      `I don't recognize "${input}". Use an IANA timezone like America/New_York or Europe/London.`
    );
  }
  return zone;
}

function formatDateTime(value) {
  return value.toFormat("cccc, LLLL d, yyyy 'at' h:mm a") +
    ` (${value.offsetNameShort})`;
}

function parseTime(input, zone, dateInput) {
  const date = dateInput
    ? DateTime.fromISO(dateInput, { zone })
    : DateTime.now().setZone(zone);

  if (!date.isValid) {
    throw new Error("That date is invalid. Use YYYY-MM-DD.");
  }

  const formats = ["h:mm a", "h:mma", "H:mm", "HH:mm", "h a", "ha"];
  let parsed = null;

  for (const format of formats) {
    const candidate = DateTime.fromFormat(input.trim(), format, {
      zone,
      locale: "en-US",
      setZone: true
    });
    if (candidate.isValid) {
      parsed = candidate;
      break;
    }
  }

  if (!parsed) {
    const iso = DateTime.fromISO(input.trim(), { zone, setZone: true });
    if (iso.isValid && (input.includes("T") || input.includes("-"))) {
      parsed = iso;
    }
  }

  if (!parsed) {
    throw new Error("I couldn't read that time. Try 3:00 PM or 15:00.");
  }

  return date.set({
    hour: parsed.hour,
    minute: parsed.minute,
    second: 0,
    millisecond: 0
  });
}

const commands = [
  new SlashCommandBuilder()
    .setName("convert")
    .setDescription("Convert a time between any two timezones")
    .addStringOption(option =>
      option.setName("time").setDescription("Example: 3:00 PM").setRequired(true)
    )
    .addStringOption(option =>
      option.setName("from").setDescription("Source timezone, e.g. America/New_York").setRequired(true)
    )
    .addStringOption(option =>
      option.setName("to").setDescription("Target timezone, e.g. Europe/London").setRequired(true)
    )
    .addStringOption(option =>
      option.setName("date").setDescription("Optional date in YYYY-MM-DD format").setRequired(false)
    ),
  new SlashCommandBuilder()
    .setName("now")
    .setDescription("Show the current time in any timezone")
    .addStringOption(option =>
      option.setName("timezone").setDescription("Example: Europe/London").setRequired(true)
    ),
  new SlashCommandBuilder()
    .setName("compare")
    .setDescription("Compare the current time across multiple timezones")
    .addStringOption(option =>
      option.setName("timezones")
        .setDescription("Comma-separated zones, e.g. America/New_York, Europe/London")
        .setRequired(true)
    ),
  new SlashCommandBuilder()
    .setName("timezones")
    .setDescription("Show common timezone names and how to use them"),
  new SlashCommandBuilder()
    .setName("mytimezone")
    .setDescription("Save or view your preferred timezone")
    .addStringOption(option =>
      option.setName("timezone")
        .setDescription("Timezone to save, e.g. America/New_York")
        .setRequired(false)
    )
].map(command => command.toJSON());

const rest = new REST({ version: API_VERSION }).setToken(TOKEN);
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

async function registerCommands() {
  const application = await rest.get(Routes.oauth2CurrentApplication());
  await rest.put(Routes.applicationCommands(application.id), { body: commands });
  console.log(`Registered ${commands.length} global slash commands.`);
}

async function updateDaily3pmMessages() {
  const zone = "America/New_York";
  const target = DateTime.now().setZone(zone).set({
    hour: 15, minute: 0, second: 0, millisecond: 0
  });
  const timestamp = Math.floor(target.toSeconds());
  const messageText = `my 3 pm is your <t:${timestamp}:t>`;

  for (const guild of client.guilds.cache.values()) {
    try {
      let channel = guild.channels.cache.find(
        item => item.name === "time-converter" && item.isTextBased() && item.guild
      );
      if (!channel) {
        channel = await guild.channels.create({
          name: "time-converter",
          type: 0,
          topic: "Daily 3 PM Eastern time converted to your local time."
        });
      }

      const messages = await channel.messages.fetch({ limit: 100 });
      const previous = messages.find(
        message => message.author.id === client.user.id &&
          message.content.startsWith("my 3 pm is your ")
      );

      if (previous) {
        await previous.edit(messageText);
      } else {
        await channel.send({ content: messageText, allowedMentions: { parse: [] } });
      }
    } catch (error) {
      console.error(`Could not update #time-converter in ${guild.name}:`, error);
    }
  }
}

function scheduleDaily3pmUpdate() {
  const zone = "America/New_York";
  const now = DateTime.now().setZone(zone);
  let next = now.set({ hour: 15, minute: 0, second: 0, millisecond: 0 });
  if (next <= now) next = next.plus({ days: 1 });

  const delay = Math.max(1000, next.toMillis() - DateTime.now().toMillis());
  setTimeout(async () => {
    await updateDaily3pmMessages();
    scheduleDaily3pmUpdate();
  }, delay);
}

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);
  await updateDaily3pmMessages();
  scheduleDaily3pmUpdate();
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  try {
    if (interaction.commandName === "convert") {
      const inputTime = interaction.options.getString("time", true);
      const fromZone = getZone(interaction.options.getString("from", true));
      const toZone = getZone(interaction.options.getString("to", true));
      const date = interaction.options.getString("date");
      const sourceTime = parseTime(inputTime, fromZone, date);
      const converted = sourceTime.setZone(toZone);

      await interaction.reply({
        content:
          `**Time conversion**\n` +
          `**From:** ${formatDateTime(sourceTime)} — \`${fromZone}\`\n` +
          `**To:** ${formatDateTime(converted)} — \`${toZone}\`\n` +
          (date ? "" : "_Date defaults to today in the source timezone._"),
        ephemeral: true
      });
      return;
    }

    if (interaction.commandName === "now") {
      const zone = getZone(interaction.options.getString("timezone", true));
      const current = DateTime.now().setZone(zone);
      await interaction.reply({
        content: `It's **${formatDateTime(current)}** in \`${zone}\`.`,
        ephemeral: true
      });
      return;
    }

    if (interaction.commandName === "compare") {
      const raw = interaction.options.getString("timezones", true);
      const zones = [...new Set(raw.split(",").map(item => getZone(item)))];

      if (zones.length < 2 || zones.length > 8) {
        throw new Error("Enter between 2 and 8 comma-separated timezones.");
      }

      const lines = zones.map(zone => {
        const current = DateTime.now().setZone(zone);
        return `• **${zone}**: ${current.toFormat("cccc, LLL d • h:mm a")} (${current.offsetNameShort})`;
      });

      await interaction.reply({
        content: `**Timezone comparison**\n${lines.join("\n")}`,
        ephemeral: true
      });
      return;
    }

    if (interaction.commandName === "timezones") {
      await interaction.reply({
        content:
          "**Common timezones**\n" +
          COMMON_ZONES.map(zone => `• \`${zone}\``).join("\n") +
          "\n\nUse these names in /convert, /now, and /mytimezone. You can also use other valid IANA timezone names.",
        ephemeral: true
      });
      return;
    }

    if (interaction.commandName === "mytimezone") {
      const zoneInput = interaction.options.getString("timezone");
      const userId = interaction.user.id;

      if (!zoneInput) {
        const saved = preferences[userId];
        await interaction.reply({
          content: saved
            ? `Your saved timezone is \`${saved}\`.`
            : "You haven't saved a timezone yet. Use /mytimezone timezone:America/New_York.",
          ephemeral: true
        });
        return;
      }

      const zone = getZone(zoneInput);
      preferences[userId] = zone;
      savePreferences();
      await interaction.reply({
        content: `Saved your timezone as \`${zone}\`.`,
        ephemeral: true
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Something went wrong.";
    const payload = { content: message, ephemeral: true };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(payload);
    } else {
      await interaction.reply(payload);
    }
  }
});

async function start() {
  await registerCommands();
  await client.login(TOKEN);
}

start().catch(error => {
  console.error("Bot startup failed:", error);
  process.exitCode = 1;
});
