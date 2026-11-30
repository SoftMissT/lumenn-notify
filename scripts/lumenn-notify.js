import { openManager } from "./lumenn-notify-manager.js";
import { archiveMessage } from "./lumenn-journal.js";

const NS = "lumenn-notify";
const KEY = "library";
const GROUPS_KEY = "groups";
const THEME_KEY = "theme";
const DEFAULT_DURATION_KEY = "defaultDuration";
const DEFAULT_MODE_KEY = "defaultMode";
const DEFAULT_SOUND_KEY = "defaultSound";
const MAX_OVERLAYS_KEY = "maxOverlays";
const LIGHT_MODE_KEY = "lightMode";
const EXPORT_JOURNAL_KEY = "exportJournal";
const SCHEMA = 1;
const THEME_CHOICES = {
  system: "System · Azul técnico",
  fantasy: "Fantasia épica · Grimório",
  cyberpunk: "Cyberpunk · Neon",
  horror: "Terror · Ruína",
};

const NARRATIVES = ["observa", "mensagem_indireta", "bencao", "interesse", "rejeita"];

const BUILTINS = {
  system: { name: "Sistema", type: "system", theme: "system", icon: "fa-solid fa-bell", title: "SISTEMA", body: "Requisitos ocultos cumpridos. Recompensa liberada.", emitter: "Sistema", tag: "", footer: "SISTEMA", stats: [], duration: 7000, mode: "both", sound: true },
  quest: { name: "Quest", type: "quest", theme: "system", icon: "fa-solid fa-scroll", title: "NOVA MISSÃO", body: "Sobreviva à Masmorra Dupla.", emitter: "Janela de Quest", tag: "QUEST REGISTRADA", footer: "JANELA DE QUEST", stats: [], duration: 9000, mode: "both", sound: true },
  alert: { name: "Aviso", type: "alert", theme: "system", icon: "fa-solid fa-triangle-exclamation", title: "ATENÇÃO", body: "Tome uma atitude antes do próximo ciclo.", emitter: "Sistema", tag: "ALERTA", footer: "SISTEMA", stats: [], duration: 7000, mode: "both", sound: true },
  danger: { name: "Perigo", type: "danger", theme: "system", icon: "fa-solid fa-skull", title: "AMEAÇA DETECTADA", body: "Presença hostil fixou os olhos em você.", emitter: "Protocolo de Defesa", tag: "PERIGO", footer: "PROTOCOLO DE DEFESA", stats: [], duration: 8000, mode: "both", sound: true },
  skill: { name: "Habilidade", type: "skill", theme: "system", icon: "fa-solid fa-bolt", title: "HABILIDADE ADQUIRIDA", body: "Uma nova habilidade foi registrada.", emitter: "Sistema", tag: "HABILIDADE", footer: "STATUS", stats: [], duration: 8000, mode: "both", sound: true },
  levelup: { name: "Level Up", type: "levelup", theme: "system", icon: "fa-solid fa-angles-up", title: "NÍVEL AUMENTADO", body: "Você ficou mais forte.", emitter: "Sistema", tag: "LEVEL UP", footer: "STATUS", stats: [{ label: "Nível", value: "2" }], duration: 10000, mode: "both", sound: true },
  constellation: { name: "Constelação", type: "constellation", theme: "system", icon: "fa-solid fa-star", title: "UMA CONSTELAÇÃO OBSERVA", body: "A constelação aguarda o próximo movimento da encarnação.", emitter: "Constelação sem nome", tag: "MENSAGEM INDIRETA", footer: "CANAL CELESTIAL", stats: [], duration: 9000, mode: "both", sound: true }
};

const uid = (prefix = "profile") => `${prefix}-${foundry.utils.randomID(8)}`;
const isGM = () => Boolean(game.user?.isGM);
const configuredTheme = () => {
  try { return normalizeTheme(game.settings.get(NS, THEME_KEY)); } catch { return "system"; }
};
// `type` describes notification content; `theme` describes visual identity.
// Legacy Manhwa/ORV values intentionally migrate to the canonical SYSTEM theme.
const normalizeTheme = (theme) => ({ orv: "system", manhwa: "system", "manhwa-dark": "system" }[String(theme ?? "")] ?? (THEME_CHOICES[theme] ? theme : "system"));
const normalizeSeverity = (type, explicit) => {
  if (["info", "success", "warning", "error"].includes(explicit)) return explicit;
  return ({ levelup: "success", alert: "warning", danger: "error" }[String(type ?? "")] ?? "info");
};
const settingValue = (key, fallback) => {
  try { return globalThis.game?.settings?.get(NS, key) ?? fallback; } catch { return fallback; }
};
const clampDurationMs = (value, fallback = 7000) => {
  const number = Number(value);
  return Math.min(60000, Math.max(0, Number.isFinite(number) ? number : fallback));
};
const defaultDurationMs = () => clampDurationMs(Number(settingValue(DEFAULT_DURATION_KEY, 7)) * 1000);
const defaultMode = () => ["overlay", "chat", "both"].includes(settingValue(DEFAULT_MODE_KEY, "both")) ? settingValue(DEFAULT_MODE_KEY, "both") : "both";
const defaultSound = () => settingValue(DEFAULT_SOUND_KEY, true) !== false;
const overlayMax = () => Math.min(10, Math.max(1, Number(settingValue(MAX_OVERLAYS_KEY, 10)) || 10));

const CONTROL_NAME = "lumenn-notify";
const CONTROL_TOOL = "open-manager";

function registerSceneControl(controls) {
  if (game.user?.isGM !== true) return;
  controls[CONTROL_NAME] = {
    name: CONTROL_NAME,
    order: 90,
    title: "Lumenn Notify",
    icon: "fa-solid fa-satellite-dish",
    visible: true,
    tools: {
      [CONTROL_TOOL]: {
        name: CONTROL_TOOL,
        order: 0,
        title: "Abrir gerenciador de mensagens",
        icon: "fa-solid fa-comment-dots",
        button: true,
        onChange: () => game.lumennNotify?.openManager(),
      },
    },
  };
}

function normalizeIcon(icon) {
  const value = String(icon ?? "");
  if (!value) return "fa-solid fa-satellite-dish";
  const match = value.match(/class="([^"]+)"/);
  return match ? match[1] : value;
}

function normalizeProfile(raw, id = uid()) {
  const p = raw ?? {};
  const rawDuration = p.duration ?? p.duracao;
  const rawMode = p.mode ?? (p.modo === "ambos" ? "both" : p.modo);
  const rawSound = p.sound ?? (p.som === undefined ? undefined : p.som !== false);
  const type = p.type ?? p.tipo ?? "custom";
  return {
    id: p.id ?? id,
    name: String(p.name ?? p.rotulo ?? id),
    builtin: Boolean(p.builtin),
    type,
    // Tipo narrativo só existe para Constelação; sem isto o seletor voltava a "Nenhum" ao salvar ou importar.
    narrative: type === "constellation" && NARRATIVES.includes(p.narrative) ? p.narrative : "",
    severity: normalizeSeverity(type, p.severity),
    theme: normalizeTheme(p.theme ?? "system"),
    icon: normalizeIcon(p.icon ?? p.icone ?? "fa-solid fa-satellite-dish"),
    title: p.title ?? p.titulo ?? "NOVA MENSAGEM",
    body: p.body ?? p.corpo ?? "",
    emitter: p.emitter ?? p.emissor ?? "Sistema",
    tag: p.tag ?? "",
    footer: p.footer ?? p.rodape ?? "SISTEMA",
    stats: Array.isArray(p.stats) ? p.stats : [],
    duration: rawDuration === undefined ? defaultDurationMs() : clampDurationMs(rawDuration),
    mode: ["overlay", "chat", "both"].includes(rawMode) ? rawMode : defaultMode(),
    sound: rawSound === undefined ? defaultSound() : Boolean(rawSound)
  };
}

function migrateLegacy() {
  try {
    if (!game.settings.settings.has("gondolin-sls.biblioteca")) return {};
    const legacy = game.settings.get("gondolin-sls", "biblioteca") ?? {};
    return Object.fromEntries(Object.entries(legacy).map(([id, p]) => [id, normalizeProfile({ ...p, name: p.name ?? p.rotulo, type: "custom" }, id)]));
  } catch (error) {
    console.warn(`[${NS}] legacy migration skipped`, error);
    return {};
  }
}

function registerSettings() {
  const register = (key, config) => {
    if (!game.settings.settings.has(`${NS}.${key}`)) game.settings.register(NS, key, config);
  };
  register(KEY, { scope: "world", config: false, type: Object, default: {} });
  register(GROUPS_KEY, { scope: "world", config: false, type: Object, default: {} });
  const themeConfig = {
    name: "Tema global das mensagens",
    hint: "Define a identidade visual usada pelo Lumenn Notify no chat, overlay e prévia.",
    scope: "world",
    config: true,
    requiresReload: false,
    type: String,
    choices: THEME_CHOICES,
    default: "system",
    onChange: (theme) => Hooks.callAll("lumennNotifyThemeChanged", normalizeTheme(theme)),
  };
  const themeSettingKey = `${NS}.${THEME_KEY}`;
  if (!game.settings.settings.has(themeSettingKey)) register(THEME_KEY, themeConfig);
  else {
    const existing = game.settings.settings.get?.(themeSettingKey);
    if (existing && typeof existing === "object") Object.assign(existing, themeConfig);
  }
  register(DEFAULT_DURATION_KEY, {
    name: "Duração padrão do overlay",
    hint: "Duração dos perfis novos em segundos. Zero mantém a mensagem até o clique.",
    scope: "world", config: true, type: Number, default: 7,
    range: { min: 0, max: 60, step: 1 },
  });
  register(DEFAULT_MODE_KEY, {
    name: "Modo padrão dos perfis",
    hint: "Canal inicial usado por perfis novos.",
    scope: "world", config: true, type: String, default: "both",
    choices: { both: "Chat + overlay", overlay: "Somente overlay", chat: "Somente chat" },
  });
  register(DEFAULT_SOUND_KEY, {
    name: "Som padrão dos perfis",
    hint: "Ativa som automaticamente em perfis novos.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  register(MAX_OVERLAYS_KEY, {
    name: "Limite de overlays simultâneos",
    hint: "Quantidade máxima de cartões sobrepostos na tela de cada jogador (máximo recomendado: 10).",
    scope: "world", config: true, type: Number, default: 10,
    range: { min: 1, max: 10, step: 1 },
  });
  register(LIGHT_MODE_KEY, {
    name: "Modo leve do Lumenn Notify",
    hint: "Reduz texturas, ruído e filtros para preservar desempenho em muitos overlays.",
    scope: "world", config: true, type: Boolean, default: false,
    onChange: (enabled) => Hooks.callAll("lumennNotifyLightModeChanged", Boolean(enabled)),
  });
  register(EXPORT_JOURNAL_KEY, {
    name: "Exportar mensagens para Journal",
    hint: "Cada mensagem enviada vira uma entrada num Journal: um registro geral para as públicas e um Journal exclusivo por jogador para as privadas.",
    scope: "world", config: true, type: Boolean, default: true,
  });
}

function getProfiles() {
  const saved = game.settings.get(NS, KEY) ?? {};
  return { ...Object.fromEntries(Object.entries(BUILTINS).map(([id, p]) => [id, normalizeProfile({ ...p, id, builtin: true }, id)])), ...saved };
}

function getGroups() {
  const groups = game.settings.get(NS, GROUPS_KEY) ?? {};
  const active = new Set(Array.from(game.users ?? []).map((u) => u.id));
  return Object.fromEntries(Object.entries(groups).map(([id, group]) => [id, { id, name: group.name, userIds: (group.userIds ?? []).filter((userId) => active.has(userId)) }]));
}

async function saveProfiles(profiles) { return game.settings.set(NS, KEY, profiles); }
async function saveGroups(groups) { return game.settings.set(NS, GROUPS_KEY, groups); }

function findProfile(id) { return getProfiles()[id] ?? null; }

async function saveProfile(profile) {
  if (!isGM()) return ui.notifications.warn("Lumenn Notify: somente o GM pode salvar perfis.");
  const p = normalizeProfile(profile, profile.id ?? uid());
  if (p.builtin || BUILTINS[p.id]) return ui.notifications.warn("Lumenn Notify: presets nativos são protegidos.");
  const profiles = game.settings.get(NS, KEY) ?? {};
  profiles[p.id] = p;
  await saveProfiles(profiles);
  return p;
}

async function deleteProfile(id) {
  if (!isGM()) return ui.notifications.warn("Lumenn Notify: somente o GM pode excluir perfis.");
  if (BUILTINS[id]) return ui.notifications.warn("Lumenn Notify: presets nativos são protegidos.");
  const profiles = game.settings.get(NS, KEY) ?? {};
  delete profiles[id];
  return saveProfiles(profiles);
}

function renderMessage(profile, data = {}) {
  const p = normalizeProfile({ ...profile, ...data });
  p.theme = normalizeTheme(p.theme);
  p.severity = normalizeSeverity(p.type, p.severity);
  const stats = (p.stats ?? []).map((s) => `<div class="ln-stat"><span>${foundry.utils.escapeHTML(s.label ?? s.rotulo ?? "")}</span><b>${foundry.utils.escapeHTML(s.value ?? s.valor ?? "")}</b></div>`).join("");
  return `<div class="ln-message" data-theme="${foundry.utils.escapeHTML(p.theme)}" data-lm-type="${foundry.utils.escapeHTML(p.type)}" data-severity="${foundry.utils.escapeHTML(p.severity)}"><div class="ln-frame"><div class="ln-tag">${foundry.utils.escapeHTML(p.tag)}</div><header><i class="${foundry.utils.escapeHTML(p.icon)}"></i><h2>${foundry.utils.escapeHTML(p.title)}</h2></header><div class="ln-origin"><i class="fa-solid fa-satellite-dish"></i>${foundry.utils.escapeHTML(p.emitter)}</div><p>${foundry.utils.escapeHTML(p.body).replace(/\n/g, "<br>")}</p>${stats ? `<div class="ln-stats">${stats}</div>` : ""}<footer><span>◆</span>${foundry.utils.escapeHTML(p.footer)}</footer></div></div>`;
}

async function send(data = {}) {
  if (!isGM()) return ui.notifications.warn("Lumenn Notify: somente o GM pode enviar mensagens.");
  const p = findProfile(data.profile ?? data.perfil ?? "system") ?? normalizeProfile(data);
  const destination = data.destination ?? data.destino ?? "all";
  const groups = getGroups();
  let whisper = [];
  if (destination === "gm") whisper = ChatMessage.getWhisperRecipients("GM").map((u) => u.id);
  if (destination === "user") whisper = [data.userId ?? data.jogador].filter((id) => game.users.get(id));
  if (destination === "group") whisper = (groups[data.groupId]?.userIds ?? []).filter((id) => game.users.get(id));
  if (["user", "group"].includes(destination) && !whisper.length) return ui.notifications.warn("Lumenn Notify: destinatário inválido ou grupo vazio.");
  const effective = normalizeProfile({ ...p, ...data, theme: configuredTheme() });
  const mode = effective.mode;
  const snapshot = { v: SCHEMA, profile: effective, sentAt: new Date().toISOString() };
  const message = await ChatMessage.create({
    content: renderMessage(effective),
    speaker: { alias: data.speaker ?? effective.emitter },
    whisper,
    sound: null,
    flags: { [NS]: { snapshot } }
  });
  if (settingValue(EXPORT_JOURNAL_KEY, true) !== false) await archiveMessage(NS, { profile: effective, whisper, sentAt: snapshot.sentAt });
  return message;
}

function playOverlaySound() {
  try {
    const path = CONFIG.sounds?.notification ?? CONFIG.sounds?.ding;
    if (!path) return;
    foundry.audio.AudioHelper.play({ src: path, volume: 0.6 });
  } catch (error) {
    /* som é opcional */
  }
}

const activeOverlays = new Set();
function showOverlay(snapshot) {
  const p = snapshot?.profile;
  if (!p) return;
  const startedAt = globalThis.performance?.now?.() ?? 0;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const el = document.createElement("div");
  el.className = "ln-overlay";
  el.dataset.theme = normalizeTheme(p.theme);
  el.dataset.lmLight = settingValue(LIGHT_MODE_KEY, false) ? "true" : "false";
  el.innerHTML = renderMessage(p);
  const remove = () => {
    if (!activeOverlays.delete(el)) return;
    el.remove();
  };
  el.addEventListener("click", remove);
  document.body.appendChild(el);
  activeOverlays.add(el);
  const renderCost = (globalThis.performance?.now?.() ?? startedAt) - startedAt;
  if (renderCost > 16) console.warn(`[${NS}] overlay render exceeded 16ms`, { renderCost, active: activeOverlays.size });
  while (activeOverlays.size > overlayMax()) remove([...activeOverlays][0]);
  if (p.sound) playOverlaySound();
  const duration = Number(p.duration ?? 0);
  if (duration > 0 && !reduced) setTimeout(remove, duration);
}

Hooks.on("lumennNotifyLightModeChanged", (enabled) => {
  for (const overlay of activeOverlays) overlay.dataset.lmLight = enabled ? "true" : "false";
});

Hooks.on("renderChatMessageHTML", (message, html) => {
  const snapshot = message.getFlag?.(NS, "snapshot");
  if (!snapshot || !html?.classList) return;
  const mode = snapshot.profile?.mode ?? "both";
  html.classList.add("lumenn-chat-message");
  html.dataset.theme = normalizeTheme(snapshot.profile?.theme);
  html.dataset.lmMode = mode;
  if (mode === "overlay") html.classList.add("lumenn-chat-message--overlay-only");
});

Hooks.on("createChatMessage", (message) => {
  const snapshot = message.getFlag?.(NS, "snapshot");
  if (!snapshot) return;
  if (!message.visible) return;
  const mode = snapshot.profile?.mode ?? "both";
  if (mode === "chat") return;
  const isAuthor = message.author?.id === game.user.id;
  const isGmRecipient = Array.isArray(message.whisper) && message.whisper.some((id) => game.users.get(id)?.isGM) && message.whisper.length === game.users.filter((u) => u.isGM).length;
  if (isAuthor && !isGmRecipient) return;
  showOverlay(snapshot);
});

Hooks.once("init", () => {
  registerSettings();
  game.keybindings?.register(NS, "open-manager", {
    name: "Abrir gerenciador Lumenn Notify",
    hint: "Abre o console de mensagens (somente GM).",
    editable: [{ key: "KeyN", modifiers: ["Alt"] }],
    restricted: true,
    onDown: () => {
      game.lumennNotify?.openManager();
      return true;
    },
  });
});

Hooks.on("getSceneControlButtons", registerSceneControl);

Hooks.once("ready", async () => {
  try {
    const storedTheme = game.settings.get(NS, THEME_KEY);
    const normalizedTheme = normalizeTheme(storedTheme);
    if (storedTheme !== normalizedTheme) await game.settings.set(NS, THEME_KEY, normalizedTheme);
  } catch (error) {
    console.warn(`[${NS}] theme migration skipped`, error);
  }
  const current = game.settings.get(NS, KEY) ?? {};
  if (!Object.keys(current).length) {
    const migrated = migrateLegacy();
    if (Object.keys(migrated).length) await saveProfiles(migrated);
  }
  const api = { openManager: () => openManager(api), send, getProfile: findProfile, getProfiles, saveProfile, deleteProfile, getGroups, saveGroups, renderMessage, normalizeProfile, BUILTINS, getTheme: configuredTheme };
  game.lumennNotify = api;
  window.SLS = { __v: "module-0.4.1", abrir: api.openManager, send: (data, body) => typeof data === "string" ? send({ profile: data, body }) : send(data), perfis: BUILTINS };
});

export { BUILTINS, getProfiles, getGroups, normalizeProfile, renderMessage, send, saveProfile, deleteProfile };
