import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

let failed = 0;
const ok = (name) => console.log(`  ✓ ${name}`);
const bad = (name, why) => {
  failed += 1;
  console.error(`  ✗ ${name}\n    ${why}`);
};

const hooks = { list: {} };
const settings = new Map();
const settingConfigs = new Map();
const createdMessages = [];

const userList = [
  { id: "gm-1", name: "GM", isGM: true },
  { id: "p1", name: "Jogador 1", isGM: false },
  { id: "p2", name: "Jogador 2", isGM: false },
];

globalThis.game = {
  user: { id: "gm-1", isGM: true },
  users: new Proxy(userList, {
    get(target, prop) {
      if (prop === "get") return (id) => target.find((u) => u.id === id);
      return Reflect.get(target, prop);
    },
  }),
  settings: {
    settings: { has: (key) => settings.has(key) },
    register: (ns, key, config) => { settings.set(`${ns}.${key}`, config.default); settingConfigs.set(`${ns}.${key}`, config); },
    get: (ns, key) => settings.get(`${ns}.${key}`),
    set: async (ns, key, value) => {
      settings.set(`${ns}.${key}`, value);
      const config = settingConfigs.get(`${ns}.${key}`);
      config?.onChange?.(value);
      return value;
    },
  },
  keybindings: { register: () => undefined },
};

globalThis.foundry = {
  utils: {
    deepClone: (v) => JSON.parse(JSON.stringify(v)),
    randomID: (n = 8) => "r" + Math.random().toString(36).slice(2, 2 + n),
    escapeHTML: (s) =>
      String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
    saveDataToFile: () => {},
  },
  applications: {
    api: {
      ApplicationV2: class {},
      DialogV2: {
        confirm: async () => true,
      },
    },
  },
};

globalThis.Hooks = {
  once: (name, fn) => {
    hooks.list[name] = fn;
  },
  on: (name, fn) => {
    hooks.list[name] = hooks.list[name] ?? [];
    if (typeof hooks.list[name] === "function") hooks.list[name] = [hooks.list[name]];
    hooks.list[name].push(fn);
  },
  off: (name, fn) => {
    const list = Array.isArray(hooks.list[name]) ? hooks.list[name] : [hooks.list[name]].filter(Boolean);
    hooks.list[name] = list.filter((entry) => entry !== fn);
  },
  callAll: (name, ...args) => {
    for (const fn of Array.isArray(hooks.list[name]) ? hooks.list[name] : [hooks.list[name]].filter(Boolean)) fn(...args);
  },
};

globalThis.window = globalThis;

const overlayBodies = [];
globalThis.document = {
  createElement: () => {
    const el = {
      className: "",
      classList: { add: (...classes) => classes.forEach((c) => { el.className += `${el.className ? " " : ""}${c}`; }) },
      dataset: {},
      innerHTML: "",
      listeners: {},
      addEventListener: (name, fn) => {
        el.listeners[name] = fn;
      },
      remove: () => {
        el.removed = true;
      },
    };
    return el;
  },
  body: {
    appendChild: (el) => {
      overlayBodies.push(el);
    },
    querySelectorAll: () => [],
  },
};
globalThis.matchMedia = () => ({ matches: false });
globalThis.CONFIG = { sounds: { notification: "sounds/notify.ogg" } };
globalThis.foundry.audio = { AudioHelper: { play: () => {} } };

globalThis.ui = {
  notifications: {
    warn: (m) => undefined,
    info: (m) => undefined,
    error: (m) => undefined,
  },
};

globalThis.ChatMessage = {
  getWhisperRecipients: (who) => (who === "GM" ? [globalThis.game.users[0]] : []),
  create: async (data) => {
    const msg = { ...data, id: "msg-" + createdMessages.length, getFlag: () => undefined };
    createdMessages.push(msg);
    return msg;
  },
};

// Journals: mínimo para o export (find por flag, páginas por dia, ownership).
globalThis.CONST = {
  DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 },
  JOURNAL_ENTRY_PAGE_FORMATS: { HTML: 1, MARKDOWN: 2 },
};
const journals = [];
const makeEntry = (data) => {
  const entry = {
    ...data,
    pages: [],
    getFlag: (ns, key) => data.flags?.[ns]?.[key],
    createEmbeddedDocuments: async (_type, docs) => {
      for (const doc of docs) {
        const page = { ...doc, update: async (patch) => { page.text.content = patch["text.content"]; } };
        entry.pages.push(page);
      }
    },
  };
  journals.push(entry);
  return entry;
};
globalThis.JournalEntry = { create: async (data) => makeEntry(data) };
globalThis.game.journal = { find: (fn) => journals.find(fn) };

console.log("Lumenn Notify · runtime harness");

console.log("\n[boot do módulo]");
await import(pathToFileURL(join(ROOT, "scripts", "lumenn-notify.js")).href);

if (hooks.list.init) {
  hooks.list.init();
  ok("hook init disparado");
} else bad("hook init registrado", "não registrado");

await globalThis.game.settings.set("lumenn-notify", "theme", "manhwa");

if (hooks.list.ready) {
  await hooks.list.ready();
  ok("hook ready disparado");
} else bad("hook ready registrado", "não registrado");

if (globalThis.game.lumennNotify?.openManager) ok("game.lumennNotify exposto");
else bad("game.lumennNotify exposto", "api ausente após ready");
if (globalThis.game.settings.get("lumenn-notify", "theme") === "system") ok("setting legada migra para SYSTEM");
else bad("setting legada migra para SYSTEM", globalThis.game.settings.get("lumenn-notify", "theme"));

console.log("\n[configurações GM]");
for (const key of ["theme", "defaultDuration", "defaultMode", "defaultSound", "maxOverlays", "lightMode"]) {
  const config = settingConfigs.get(`lumenn-notify.${key}`);
  if (config?.config === true) ok(`setting GM ${key}`);
  else bad(`setting GM ${key}`, "configuração não registrada");
}
const clickToClose = globalThis.game.lumennNotify.normalizeProfile({ duration: 0 });
if (clickToClose.duration === 0) ok("duração zero preservada");
else bad("duração zero preservada", `${clickToClose.duration}ms`);

console.log("\n[presets nativos]");
const profiles = globalThis.game.lumennNotify.getProfiles();
const builtinIds = ["system", "quest", "alert", "danger", "skill", "levelup", "constellation"];
for (const id of builtinIds) {
  if (profiles[id]?.builtin) ok(`preset nativo ${id}`);
  else bad(`preset nativo ${id}`, "ausente ou não marcado builtin");
}

console.log("\n[CRUD custom]");
const saved = await globalThis.game.lumennNotify.saveProfile({
  id: "custom-1",
  name: "Mesa Secreta",
  type: "custom",
  theme: "manhwa",
  body: "A constelação observa.",
});
if (saved && saved.id === "custom-1") ok("saveProfile persiste");
else bad("saveProfile persiste", JSON.stringify(saved));

const found = globalThis.game.lumennNotify.getProfile("custom-1");
if (found?.name === "Mesa Secreta") ok("getProfile lê custom");
else bad("getProfile lê custom", JSON.stringify(found));

const nativeDelete = await globalThis.game.lumennNotify.deleteProfile("system");
if (nativeDelete === undefined) ok("deleteProfile bloqueia nativo");
else bad("deleteProfile bloqueia nativo", "não bloqueou");

const customDelete = await globalThis.game.lumennNotify.deleteProfile("custom-1");
if (customDelete !== undefined && !globalThis.game.lumennNotify.getProfile("custom-1")) ok("deleteProfile remove custom");
else bad("deleteProfile remove custom", "não removeu");

console.log("\n[envio]");
const msg = await globalThis.game.lumennNotify.send({ profile: "quest", destination: "all" });
if (msg && msg.content.includes("NOVA MISSÃO")) ok("send cria mensagem pública com cartão");
else bad("send cria mensagem pública com cartão", JSON.stringify(msg));

await globalThis.game.settings.set("lumenn-notify", "theme", "manhwa");
const edited = await globalThis.game.lumennNotify.send({
  profile: "quest",
  title: "PRÉVIA CONFIRMADA",
  body: "Texto editado no gerenciador.",
  theme: "manhwa",
  destination: "all",
});
if (edited?.content.includes("Texto editado no gerenciador.") && edited?.content.includes('data-theme="system"') && edited?.content.includes('data-lm-type="quest"'))
  ok("send preserva rascunho editado e tema");
else bad("send preserva rascunho editado e tema", JSON.stringify(edited));

await globalThis.game.lumennNotify.send({ profile: "quest", destination: "user", userId: "p1" });
const whisper = createdMessages.find((m) => Array.isArray(m.whisper) && m.whisper.includes("p1"));
if (whisper) ok("send para user gera whisper");
else bad("send para user gera whisper", "whisper ausente");

const invalidBefore = createdMessages.length;
await globalThis.game.lumennNotify.send({ profile: "quest", destination: "user", userId: "ghost" });
if (createdMessages.length === invalidBefore) ok("send inválido bloqueado");
else bad("send inválido bloqueado", "criou mensagem");

console.log("\n[export para Journal]");
const publicLog = journals.find((j) => j.flags["lumenn-notify"].journal.kind === "public");
const publicHtml = publicLog?.pages.map((p) => p.text.content).join("") ?? "";
if (publicLog && publicLog.ownership.default === 2 && publicHtml.includes("NOVA MISSÃO") && publicHtml.includes("Texto editado no gerenciador."))
  ok("mensagens públicas vão para o registro geral (todos observam)");
else bad("mensagens públicas vão para o registro geral", JSON.stringify(publicLog));
if (publicLog?.pages.length === 1) ok("uma página por dia, entradas acumuladas na mesma página");
else bad("uma página por dia", `${publicLog?.pages.length} páginas`);
const p1Log = journals.find((j) => j.flags["lumenn-notify"].journal.userId === "p1");
if (p1Log && p1Log.ownership.default === 0 && p1Log.ownership[ "p1" ] === 2 && p1Log.pages[0].text.content.includes("NOVA MISSÃO"))
  ok("whisper cria Journal exclusivo do jogador (default NONE, jogador OBSERVER)");
else bad("whisper cria Journal exclusivo do jogador", JSON.stringify(p1Log));
if (!publicHtml.includes("Jogador 1")) ok("whisper não vaza para o registro geral");
else bad("whisper não vaza para o registro geral", publicHtml);
const gmCount = journals.length;
await globalThis.game.lumennNotify.send({ profile: "alert", title: "SÓ GM", destination: "gm" });
const gmLog = journals.find((j) => j.flags["lumenn-notify"].journal.kind === "gm");
if (gmLog && gmLog.ownership.default === 0 && gmLog.pages[0].text.content.includes("SÓ GM") && !publicHtml.includes("SÓ GM"))
  ok("whisper só para GM vai para o registro do GM");
else bad("whisper só para GM vai para o registro do GM", JSON.stringify(gmLog));
await globalThis.game.lumennNotify.send({ profile: "alert", title: "<b>XSS</b>", destination: "all" });
if (publicLog.pages[0].text.content.includes("&lt;b&gt;XSS&lt;/b&gt;")) ok("conteúdo do Journal escapa HTML");
else bad("conteúdo do Journal escapa HTML", publicLog.pages[0].text.content);
await globalThis.game.settings.set("lumenn-notify", "exportJournal", false);
const pagesBefore = publicLog.pages[0].text.content.length;
await globalThis.game.lumennNotify.send({ profile: "alert", title: "NÃO EXPORTAR", destination: "all" });
if (publicLog.pages[0].text.content.length === pagesBefore && journals.length >= gmCount) ok("setting exportJournal desligada não grava");
else bad("setting exportJournal desligada não grava", "gravou mesmo desligada");
await globalThis.game.settings.set("lumenn-notify", "exportJournal", true);
const realCreate = globalThis.JournalEntry.create;
globalThis.JournalEntry.create = async () => { throw new Error("falha simulada"); };
globalThis.game.journal = { find: () => undefined };
const survived = await globalThis.game.lumennNotify.send({ profile: "alert", title: "FALHA", destination: "all" });
if (survived?.content.includes("FALHA")) ok("falha no Journal não impede a mensagem");
else bad("falha no Journal não impede a mensagem", "send quebrou");
globalThis.JournalEntry.create = realCreate;
globalThis.game.journal = { find: (fn) => journals.find(fn) };

console.log("\n[tipo narrativo]");
await globalThis.game.lumennNotify.saveProfile({ id: "narr-1", name: "Reação", type: "constellation", narrative: "mensagem_indireta", title: "X" });
if (globalThis.game.lumennNotify.getProfile("narr-1")?.narrative === "mensagem_indireta") ok("saveProfile preserva o tipo narrativo da Constelação");
else bad("saveProfile preserva o tipo narrativo", JSON.stringify(globalThis.game.lumennNotify.getProfile("narr-1")));
const importedNarr = globalThis.game.lumennNotify.normalizeProfile({ type: "constellation", narrative: "bencao" });
if (importedNarr.narrative === "bencao") ok("normalizeProfile (importação) mantém narrative válido");
else bad("normalizeProfile (importação) mantém narrative válido", importedNarr.narrative);
if (globalThis.game.lumennNotify.normalizeProfile({ type: "constellation", narrative: "inventado" }).narrative === "") ok("narrative desconhecido vira vazio");
else bad("narrative desconhecido vira vazio", "aceitou valor fora da lista");
if (globalThis.game.lumennNotify.normalizeProfile({ type: "alert", narrative: "observa" }).narrative === "") ok("narrative fora de Constelação é descartado");
else bad("narrative fora de Constelação é descartado", "manteve em tipo não-constelação");
await globalThis.game.lumennNotify.deleteProfile("narr-1");

console.log("\n[grupos]");
await globalThis.game.lumennNotify.saveGroups({ "g-1": { id: "g-1", name: "Mesa 1", userIds: ["p1", "p2"] } });
if (globalThis.game.lumennNotify.getGroups()["g-1"]?.userIds.length === 2) ok("saveGroups + getGroups");
else bad("saveGroups + getGroups", "grupo não persistiu");

await globalThis.game.lumennNotify.saveGroups({ "g-1": { id: "g-1", name: "Mesa 1", userIds: ["p1", "ghost"] } });
const pruned = globalThis.game.lumennNotify.getGroups()["g-1"].userIds;
if (pruned.length === 1 && !pruned.includes("ghost")) ok("grupo poda IDs inexistentes");
else bad("grupo poda IDs inexistentes", JSON.stringify(pruned));

console.log("\n[render]");
const html = globalThis.game.lumennNotify.renderMessage(globalThis.game.lumennNotify.getProfile("constellation"));
if (html.includes('data-theme="system"') && html.includes('data-severity="info"')) ok("renderMessage separa tema e severidade");
else bad("renderMessage separa tema e severidade", "data-theme/data-severity ausentes");
await globalThis.game.settings.set("lumenn-notify", "theme", "horror");
const historic = globalThis.game.lumennNotify.renderMessage({ theme: "manhwa", title: "Histórico" });
if (historic.includes('data-theme="system"')) ok("snapshot legado migra para SYSTEM");
else bad("snapshot legado migra para SYSTEM", historic);
const current = await globalThis.game.lumennNotify.send({ profile: "quest", title: "Atual" });
if (current?.content.includes('data-theme="horror"')) ok("nova mensagem usa tema global atual");
else bad("nova mensagem usa tema global atual", current?.content ?? "ausente");

console.log("\n[overlay hook]");
const createHooks = hooks.list.createChatMessage ?? [];
if (createHooks.length) ok("hook createChatMessage registrado");
else bad("hook createChatMessage registrado", "ausente");
const snapMsg = {
  visible: true,
  author: { id: "p1" },
  whisper: [],
  getFlag: () => ({ v: 1, profile: { mode: "both", theme: "manhwa", sound: true, duration: 0, title: "Teste" } }),
};
for (const fn of createHooks) fn(snapMsg);
if (overlayBodies.length && overlayBodies[0].className === "ln-overlay" && overlayBodies[0].innerHTML.includes("ln-message"))
  ok("overlay exibido no receptor");
else bad("overlay exibido no receptor", JSON.stringify(overlayBodies.map((e) => ({ className: e.className, html: e.innerHTML }))));

console.log("\n[chat render hook]");
const renderHooks = hooks.list.renderChatMessageHTML ?? [];
const renderedChat = { classList: { values: [], add(...items) { this.values.push(...items); } }, dataset: {}, getFlag: snapMsg.getFlag };
for (const fn of renderHooks) fn(snapMsg, renderedChat);
if (renderedChat.classList.values.includes("lumenn-chat-message") && renderedChat.dataset.theme === "system") ok("chat wrapper recebe tema e classe");
else bad("chat wrapper recebe tema e classe", JSON.stringify(renderedChat));

console.log("\n[overlay-only]");
const overlayOnly = { visible: true, author: { id: "p1" }, whisper: [], getFlag: () => ({ v: 1, profile: { mode: "overlay", theme: "cyberpunk", sound: false, duration: 0, title: "Overlay" } }) };
const beforeOverlayOnly = createdMessages.length;
for (const fn of renderHooks) fn(overlayOnly, renderedChat);
if (renderedChat.classList.values.includes("lumenn-chat-message--overlay-only")) ok("overlay-only oculta cartão no ChatLog");
else bad("overlay-only oculta cartão no ChatLog", JSON.stringify(renderedChat));
if (createdMessages.length === beforeOverlayOnly) ok("overlay-only não cria exclusão destrutiva");
else bad("overlay-only não cria exclusão destrutiva", "harness não deveria criar mensagens");
for (let i = 0; i < 12; i++) for (const fn of createHooks) fn({ visible: true, author: { id: `p${i}` }, whisper: [], getFlag: () => ({ v: 1, profile: { mode: "both", theme: "horror", sound: false, duration: 0, title: `Burst ${i}` } }) });
const liveOverlays = overlayBodies.filter((entry) => !entry.removed);
if (liveOverlays.length <= 10) ok("overlay respeita orçamento de dez cartões ativos");
else bad("overlay respeita orçamento de dez cartões ativos", `${liveOverlays.length} ativos`);
await globalThis.game.settings.set("lumenn-notify", "lightMode", true);
if (liveOverlays.every((entry) => entry.dataset.lmLight === "true")) ok("lightMode atualiza overlays ativos");
else bad("lightMode atualiza overlays ativos", JSON.stringify(liveOverlays.map((entry) => entry.dataset.lmLight)));

console.log("\n[matriz tema x severidade]");
for (const theme of ["system", "fantasy", "cyberpunk", "horror"]) {
  for (const [type, severity] of [["system", "info"], ["levelup", "success"], ["alert", "warning"], ["danger", "error"]]) {
    const matrix = globalThis.game.lumennNotify.renderMessage({ theme, type, severity, title: `${theme}-${severity}` });
    if (matrix.includes(`data-theme="${theme}"`) && matrix.includes(`data-severity="${severity}"`) && matrix.includes(`data-lm-type="${type}"`)) ok(`matriz ${theme}/${severity}`);
    else bad(`matriz ${theme}/${severity}`, matrix);
  }
}

console.log("\n[entrada GM: scene control]");
const sceneHooks = hooks.list.getSceneControlButtons ?? [];
if (sceneHooks.length) ok("hook getSceneControlButtons registrado");
else bad("hook getSceneControlButtons registrado", "ausente");
const controls = {};
for (const fn of sceneHooks) fn(controls);
const control = controls["lumenn-notify"];
if (control?.tools?.["open-manager"]) ok("scene control com tool open-manager");
else bad("scene control com tool open-manager", JSON.stringify(controls));
const tool = control?.tools?.["open-manager"];
if (tool?.button === true && typeof tool.onChange === "function") ok("tool é botão clicável (button+onChange)");
else bad("tool é botão clicável (button+onChange)", JSON.stringify(tool));

console.log("\n[keybinding]");
const initHook = hooks.list.init;
if (initHook) {
  const kb = [];
  globalThis.game.keybindings.register = (ns, key) => kb.push(`${ns}.${key}`);
  initHook();
  if (kb.includes("lumenn-notify.open-manager")) ok("keybinding open-manager registrado");
  else bad("keybinding open-manager registrado", JSON.stringify(kb));
} else bad("hook init disponível", "ausente");

console.log("\n[HUD: markup do console]");
const { deliverySummary } = await import(pathToFileURL(join(ROOT, "scripts", "lumenn-notify-manager.js")).href);
let console_ = null;
globalThis.foundry.applications.api.ApplicationV2.prototype.render = function () {
  console_ = this;
  return this;
};
globalThis.game.lumennNotify.openManager();
if (console_) ok("openManager instancia o console");
else bad("openManager instancia o console", "render não foi chamado");
if (console_) {
  const profilesHtml = await console_._renderHTML();
  console_.state.tab = "groups";
  const groupsHtml = await console_._renderHTML();
  console_.state.tab = "profiles";
  const both = profilesHtml + groupsHtml;
  const actions = ["selectProfile", "selectGroup", "newProfile", "newGroup", "duplicateProfile", "saveProfile", "deleteProfile", "useProfile", "importProfiles", "exportProfiles", "saveGroup", "deleteGroup"];
  const missingActions = actions.filter((a) => !both.includes(`data-action="${a}"`));
  if (!missingActions.length) ok(`as ${actions.length} ações continuam no markup`);
  else bad("ações no markup", missingActions.join(", "));
  const fields = ["name", "type", "narrative", "icon", "title", "emitter", "body", "tag", "footer", "stats", "mode", "duration", "sound", "recipient", "recipientUser", "recipientGroup", "groupName", "groupUsers"];
  const missingFields = fields.filter((f) => !both.includes(`data-lm-field="${f}"`));
  if (!missingFields.length) ok(`os ${fields.length} campos data-lm-field continuam no markup`);
  else bad("campos data-lm-field", missingFields.join(", "));
  const controlIds = [...both.matchAll(/<(?:input|select|textarea)\b[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);
  const unlabeled = controlIds.filter((id) => !both.includes(`for="${id}"`));
  if (controlIds.length && !unlabeled.length) ok(`${controlIds.length} controles com label associado`);
  else bad("controles com label associado", unlabeled.join(", ") || "nenhum controle com id");
  const bareControls = [...both.matchAll(/<(?:input|select|textarea)\b(?![^>]*\bid=)[^>]*>/g)].map((m) => m[0]);
  if (!bareControls.length) ok("nenhum controle sem id");
  else bad("nenhum controle sem id", bareControls.join(" | "));
  for (const [label, needle] of [
    ["faixa de status viva", 'class="lm-status-strip"'],
    ["faixa anuncia mudanças", 'aria-live="polite"'],
    ["resumo de entrega", 'class="lm-summary"'],
    ["canal em PT-BR", "Chat + overlay"],
    ["botão Enviar com destino", "data-lm-send-target"],
    ["destino junto ao envio", 'class="lm-send-bar"'],
    ["tema global mostrado no cabeçalho", 'class="lm-theme-chip"'],
  ]) {
    if (profilesHtml.includes(needle)) ok(label);
    else bad(label, `ausente: ${needle}`);
  }
  if ((profilesHtml.match(/lm-theme-chip/g) ?? []).length === 1) ok("tema aparece uma vez no cabeçalho, não por item");
  else bad("tema aparece uma vez no cabeçalho", "chip repetido");
  if (!/text-transform|[·]\s*Tema|→/.test(profilesHtml)) ok("sem separadores '·' de meta nem setas em botões");
  else bad("sem separadores '·' de meta nem setas em botões", "marcador encontrado");
  if (groupsHtml.includes('class="lm-members"') && !groupsHtml.includes('class="lm-send-bar"')) ok("aba Grupos lista membros e não oferece envio");
  else bad("aba Grupos lista membros e não oferece envio", "markup inesperado");
}

console.log("\n[HUD: resumo de entrega]");
const hudUsers = [
  { id: "gm-1", name: "GM", isGM: true, active: true },
  { id: "p1", name: "Jogador 1", isGM: false, active: true },
  { id: "p2", name: "Jogador 2", isGM: false, active: false },
];
const hudGroups = { "g-1": { id: "g-1", name: "Mesa 1", userIds: ["p1", "p2"] }, "g-0": { id: "g-0", name: "Vazio", userIds: [] } };
const base = { users: hudUsers, groups: hudGroups, selfId: "gm-1", theme: "horror", mode: "both", durationS: 6, sound: true };
const summaryAll = deliverySummary({ ...base, recipient: "all" });
if (!summaryAll.blocked && summaryAll.channel === "Chat + overlay" && summaryAll.duration === "6 s") ok("todos: canal e duração legíveis");
else bad("todos: canal e duração legíveis", JSON.stringify(summaryAll));
const emptyGroup = deliverySummary({ ...base, recipient: "group", groupId: "g-0" });
if (emptyGroup.blocked && emptyGroup.warnings.some((w) => w.level === "error")) ok("grupo vazio bloqueia o envio com erro visível");
else bad("grupo vazio bloqueia o envio", JSON.stringify(emptyGroup));
const noUser = deliverySummary({ ...base, recipient: "user", userId: "" });
if (noUser.blocked) ok("jogador não escolhido bloqueia o envio");
else bad("jogador não escolhido bloqueia o envio", JSON.stringify(noUser));
const offline = deliverySummary({ ...base, recipient: "user", userId: "p2", mode: "overlay" });
if (!offline.blocked && offline.warnings.some((w) => w.level === "warn")) ok("jogador offline com overlay gera aviso, sem bloquear");
else bad("jogador offline com overlay gera aviso", JSON.stringify(offline));
const untilClick = deliverySummary({ ...base, recipient: "all", durationS: 0 });
if (untilClick.duration === "Até o clique") ok("duração 0 vira 'Até o clique'");
else bad("duração 0 vira 'Até o clique'", untilClick.duration);
const chatOnly = deliverySummary({ ...base, recipient: "all", mode: "chat" });
if (chatOnly.duration === "Não se aplica") ok("somente chat: duração não se aplica");
else bad("somente chat: duração não se aplica", chatOnly.duration);
const noGroups = deliverySummary({ ...base, groups: {}, recipient: "group", groupId: "" });
if (noGroups.blocked && noGroups.who === "Nenhum grupo salvo") ok("sem grupos salvos: destino bloqueado e explicado");
else bad("sem grupos salvos", JSON.stringify(noGroups));

if (failed) {
  console.error(`\nFAIL · ${failed} check(s) falharam`);
  process.exit(1);
}
console.log("\nPASS · todos os checks do harness passaram");
