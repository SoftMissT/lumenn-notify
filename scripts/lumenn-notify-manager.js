const MODULE_ID = "lumenn-notify";
const NS = "lumenn-notify";
const { ApplicationV2, DialogV2 } = foundry.applications.api;

const esc = (value) => foundry.utils.escapeHTML(String(value ?? ""));
const themeLabels = {
  system: "System",
  fantasy: "Fantasia épica",
  cyberpunk: "Cyberpunk",
  horror: "Terror",
};
const configuredTheme = () => {
  try {
    const value = game.settings.get("lumenn-notify", "theme") ?? "system";
    return { orv: "system", manhwa: "system", "manhwa-dark": "system" }[value] ?? (themeLabels[value] ? value : "system");
  } catch { return "system"; }
};
const lightMode = () => {
  try { return game.settings.get(NS, "lightMode") === true; } catch { return false; }
};
const settingValue = (key, fallback) => {
  try { return game.settings.get(NS, key) ?? fallback; } catch { return fallback; }
};

function selectOptions(values, selected, labelFn) {
  return values
    .map(
      (v) =>
        `<option value="${esc(v)}"${v === selected ? " selected" : ""}>${esc(labelFn ? labelFn(v) : v)}</option>`,
    )
    .join("");
}

// Rótulos de apresentação. O valor técnico continua no <option value>.
const TYPE_LABELS = {
  system: "Sistema",
  quest: "Missão",
  alert: "Aviso",
  danger: "Perigo",
  skill: "Habilidade",
  levelup: "Subida de nível",
  constellation: "Constelação",
  custom: "Personalizado",
};
const NARRATIVE_LABELS = {
  "": "Nenhum",
  observa: "Observa",
  mensagem_indireta: "Mensagem indireta",
  bencao: "Bênção",
  interesse: "Interesse",
  rejeita: "Rejeita",
};
const MODE_LABELS = { both: "Chat + overlay", overlay: "Somente overlay", chat: "Somente chat" };
const RECIPIENT_LABELS = { all: "Todos", gm: "Somente GMs", user: "Um jogador", group: "Grupo salvo" };
const STATUS_LABELS = {
  saved: "Salvo",
  dirty: "Alterações não salvas",
  native: "Preset nativo",
  oneoff: "Editado só para este envio",
  "group-new": "Grupo ainda não salvo",
};
const WARNING_ICONS = {
  error: "fa-solid fa-circle-xmark",
  warn: "fa-solid fa-triangle-exclamation",
  info: "fa-solid fa-circle-info",
};
// Campos comparados para o indicador "Salvo / Alterações não salvas".
const PROFILE_FIELDS = ["name", "type", "narrative", "icon", "title", "emitter", "body", "tag", "footer", "stats", "mode", "duration", "sound"];
const GROUP_FIELDS = ["groupName", "groupUsers"];

const labelFrom = (map) => (value) => map[value] ?? value;
// Busca sem acento e sem caixa: "missao" encontra "Missão".
const fold = (value) => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const userLabel = (u) => `${u.name}${u.isGM ? " (GM)" : ""}${u.active === false ? " (offline)" : ""}`;

function userOptions(users, selectedIds = []) {
  const selected = new Set(selectedIds);
  return users
    .map((u) => `<option value="${esc(u.id)}"${selected.has(u.id) ? " selected" : ""}>${esc(userLabel(u))}</option>`)
    .join("");
}

/**
 * Resume a entrega com a mesma regra de lumenn-notify.js (send + createChatMessage),
 * sem tocar em nada: quem recebe, canal, duração, som, o que o autor vê e avisos.
 * `active` só conta quando é boolean (User#active no Foundry).
 */
export function deliverySummary({
  recipient = "all",
  userId = "",
  groupId = "",
  mode = "both",
  durationS = 0,
  sound = false,
  users = [],
  groups = {},
  selfId = null,
  theme = "system",
} = {}) {
  const known = users.some((u) => typeof u?.active === "boolean");
  const isOffline = (u) => known && u?.active === false;
  const names = (list) => list.map((u) => u.name).join(", ");
  const overlayOn = mode !== "chat";
  const warnings = [];
  let who = "";
  let whoDetail = "";
  let target = "";
  let whisper = null;
  let blocked = false;

  const warnOffline = (list) => {
    const away = list.filter(isOffline);
    if (!away.length || !overlayOn) return;
    const many = away.length > 1;
    const subject = `${names(away)} ${many ? "estão" : "está"} offline`;
    if (mode === "overlay") {
      warnings.push({ level: "warn", text: `${subject} e não ${many ? "vão" : "vai"} receber nada: Somente overlay não deixa cópia no chat.` });
    } else {
      warnings.push({ level: "info", text: `${subject}: ${many ? "verão" : "verá"} só a cópia no chat ao entrar.` });
    }
  };

  if (recipient === "gm") {
    const gms = users.filter((u) => u.isGM);
    who = "Somente GMs";
    whoDetail = names(gms);
    target = "os GMs";
    whisper = gms.map((u) => u.id);
  } else if (recipient === "user") {
    const user = users.find((u) => u.id === userId);
    if (!user) {
      who = "Nenhum jogador escolhido";
      blocked = true;
      warnings.push({ level: "error", text: "Escolha um jogador para enviar." });
    } else {
      who = user.name;
      whoDetail = known ? (user.active ? "online" : "offline") : "";
      target = user.name;
      whisper = [user.id];
      warnOffline([user]);
    }
  } else if (recipient === "group") {
    const group = groups?.[groupId];
    if (!group) {
      const none = !Object.keys(groups ?? {}).length;
      who = none ? "Nenhum grupo salvo" : "Nenhum grupo escolhido";
      blocked = true;
      warnings.push({
        level: "error",
        text: none ? "Ainda não há grupos. Crie um na aba Grupos." : "Escolha um grupo para enviar.",
      });
    } else {
      const members = (group.userIds ?? []).map((id) => users.find((u) => u.id === id)).filter(Boolean);
      who = group.name;
      if (!members.length) {
        whoDetail = "sem membros";
        blocked = true;
        warnings.push({ level: "error", text: `O grupo ${group.name} está vazio. Adicione jogadores na aba Grupos.` });
      } else {
        whoDetail = names(members);
        target = `o grupo ${group.name}`;
        whisper = members.map((u) => u.id);
        warnOffline(members);
      }
    }
  } else {
    const others = users.filter((u) => u.id !== selfId);
    who = "Todos";
    whoDetail = known
      ? `${others.filter((u) => u.active === true).length} de ${others.length} online`
      : plural(others.length, "usuário", "usuários");
    target = "todos";
    whisper = [];
    const away = others.filter(isOffline);
    if (away.length && mode === "overlay") {
      warnings.push({
        level: "warn",
        text: `${plural(away.length, "usuário offline não vai", "usuários offline não vão")} receber nada: Somente overlay não deixa cópia no chat.`,
      });
    }
  }

  // Mesma condição do hook createChatMessage: o autor só vê o overlay quando o
  // sussurro vai exatamente para os GMs.
  const gmCount = users.filter((u) => u.isGM).length;
  const authorSeesOverlay = Array.isArray(whisper)
    && whisper.some((id) => users.find((u) => u.id === id)?.isGM)
    && whisper.length === gmCount;
  let you;
  if (blocked) you = "Nada ainda";
  else if (mode === "chat") you = "O cartão no chat";
  else if (authorSeesOverlay) you = mode === "both" ? "Overlay e chat" : "O overlay";
  else if (mode === "both") you = "Só a cópia no chat";
  else you = "Nada: confira na prévia";

  const seconds = Math.min(60, Math.max(0, Math.round(Number(durationS) || 0)));
  return {
    who,
    whoDetail,
    target,
    blocked,
    warnings,
    authorSeesOverlay,
    you,
    channel: MODE_LABELS[mode] ?? mode,
    duration: !overlayOn ? "Não se aplica" : seconds > 0 ? `${seconds} s` : "Até o clique",
    sound: !overlayOn ? "Não se aplica" : sound ? "Ligado" : "Desligado",
    theme: themeLabels[theme] ?? theme,
  };
}

function summaryHTML(info) {
  const row = (label, value, detail = "") =>
    `<div class="lm-summary-row"><dt>${esc(label)}</dt><dd>${esc(value)}${detail ? `<small>${esc(detail)}</small>` : ""}</dd></div>`;
  return [
    row("Quem recebe", info.who, info.whoDetail),
    row("Canal", info.channel),
    row("Duração", info.duration),
    row("Som", info.sound),
    row("Você vê", info.you),
    row("Tema global", info.theme),
  ].join("");
}

function warningsHTML(list) {
  return list
    .map(
      (w) =>
        `<li class="lm-warning" data-level="${esc(w.level)}"><i class="${WARNING_ICONS[w.level] ?? WARNING_ICONS.info}" aria-hidden="true"></i><span>${esc(w.text)}</span></li>`,
    )
    .join("");
}

function membersHTML(members) {
  if (!members.length) return '<li class="lm-member lm-member-empty">Nenhum jogador marcado.</li>';
  return members
    .map((u) => {
      const status = u.active === true ? "online" : u.active === false ? "offline" : "";
      return `<li class="lm-member"><i class="fa-solid ${u.isGM ? "fa-crown" : "fa-user"}" aria-hidden="true"></i><span class="lm-member-name">${esc(u.name)}${u.isGM ? " (GM)" : ""}</span>${status ? `<span class="lm-member-status" data-status="${status}">${status}</span>` : ""}</li>`;
    })
    .join("");
}

/** Campo com label associado por for/id; `control` recebe os atributos de id/ajuda. */
function fieldHTML({ key, label, control, help = "", className = "", attrs = "" }) {
  const helpId = help ? `lm-help-${key}` : "";
  const controlAttrs = `id="lm-f-${key}"${helpId ? ` aria-describedby="${helpId}"` : ""}`;
  return `<div class="lm-field${className ? ` ${className}` : ""}"${attrs}>
    <label for="lm-f-${key}">${esc(label)}</label>
    ${control(controlAttrs)}
    ${help ? `<small class="lm-field-help" id="${helpId}">${esc(help)}</small>` : ""}
  </div>`;
}

/** Faixa viva no topo da prévia: estado de salvamento à esquerda, rota de entrega à direita. */
function statusStripHTML(state, route = "", attrs = "") {
  return `<div class="lm-status-strip" data-state="${esc(state)}" role="status" aria-live="polite"${attrs}>
    <span class="lm-status-dot" aria-hidden="true"></span>
    <span class="lm-status-label" data-lm-status-label>${esc(STATUS_LABELS[state] ?? state)}</span>
    <span class="lm-status-route" data-lm-status-route>${esc(route)}</span>
  </div>`;
}

function groupMembers(userIds, users) {
  return (userIds ?? []).map((id) => users.find((u) => u.id === id)).filter(Boolean);
}

function groupMeta(members) {
  const online = members.filter((u) => u.active === true).length;
  const known = members.some((u) => typeof u.active === "boolean");
  return `${plural(members.length, "membro", "membros")}${known ? `, ${online} online` : ""}`;
}

function groupWarnings(members) {
  if (!members.length) {
    return [{ level: "warn", text: "Nenhum jogador marcado: o envio para este grupo fica bloqueado." }];
  }
  const away = members.filter((u) => u.active === false);
  if (!away.length) return [];
  const many = away.length > 1;
  return [{ level: "info", text: `${away.map((u) => u.name).join(", ")} ${many ? "estão" : "está"} offline agora.` }];
}

function statsToText(stats) {
  return (stats ?? []).map((s) => `${s.label ?? s.rotulo ?? ""}: ${s.value ?? s.valor ?? ""}`).join("\n");
}

function parseStats(text) {
  const out = String(text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const idx = line.indexOf(":");
      return idx === -1
        ? { label: line, value: "" }
        : { label: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() };
    })
    .filter((s) => s.label);
  return out.length ? out : [];
}

export function openManager(api) {
  if (!game.user?.isGM) {
    ui.notifications.warn("Lumenn Notify: somente o GM pode abrir o gerenciador.");
    return;
  }
  new LumennNotifyManager(api).render(true);
}

class LumennNotifyManager extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-manager`,
    classes: ["lumenn-notify-manager"],
    position: { width: 1280, height: 820 },
    window: { title: "Lumenn Notify · Console de Mensagens", icon: "fa-solid fa-satellite-dish", resizable: true },
    actions: {
      selectProfile: LumennNotifyManager.#selectProfile,
      selectGroup: LumennNotifyManager.#selectGroup,
      newProfile: LumennNotifyManager.#newProfile,
      newGroup: LumennNotifyManager.#newGroup,
      duplicateProfile: LumennNotifyManager.#duplicateProfile,
      saveProfile: LumennNotifyManager.#saveProfile,
      deleteProfile: LumennNotifyManager.#deleteProfile,
      useProfile: LumennNotifyManager.#useProfile,
      importProfiles: LumennNotifyManager.#importProfiles,
      exportProfiles: LumennNotifyManager.#exportProfiles,
      saveGroup: LumennNotifyManager.#saveGroup,
      deleteGroup: LumennNotifyManager.#deleteGroup,
    },
    form: { handler: null, submitOnChange: false, closeOnSubmit: false },
  };

  constructor(api, options) {
    super(options);
    this.api = api;
    this._lumennState = { selectedId: null, selectedGroupId: null, query: "", tab: "profiles", error: "", recipient: "all" };
    this._onThemeChange = () => this.render(true);
    Hooks.on("lumennNotifyThemeChanged", this._onThemeChange);
    Hooks.on("lumennNotifyLightModeChanged", this._onThemeChange);
  }

  async close(options) {
    Hooks.off("lumennNotifyThemeChanged", this._onThemeChange);
    Hooks.off("lumennNotifyLightModeChanged", this._onThemeChange);
    return super.close(options);
  }

  get state() {
    return this._lumennState;
  }

  get title() {
    return "Lumenn Notify · Console de Mensagens";
  }

  async _renderHTML(contents) {
    return this.state.tab === "groups" ? this.#buildGroupsHTML() : this.#buildProfilesHTML();
  }

  _replaceHTML(result, content) {
    content.innerHTML = String(result ?? "");
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    this.#syncManagerTheme();
    const root = this.element;
    // A busca filtra a lista já renderizada: re-renderizar a cada tecla tirava o
    // foco do campo e apagava o que estava sendo editado.
    root.querySelector("#lm-search")?.addEventListener("input", (event) => {
      this.state.query = event.target.value;
      this.#applySearch();
    });
    root.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        this.state.tab = event.currentTarget.dataset.tab;
        this.state.error = "";
        this.render(true);
      });
    });
    root.querySelectorAll("[data-lm-field]").forEach((el) => {
      el.addEventListener("input", () => this.#onFieldEdit(el));
      el.addEventListener("change", () => {
        const key = el.dataset.lmField;
        if (key === "recipient") {
          this.state.recipient = el.value;
          this.#syncRecipientVisibility();
        } else if (key === "recipientUser") {
          this.state.recipientUser = el.value;
        } else if (key === "recipientGroup") {
          this.state.recipientGroup = el.value;
        } else if (key === "type") {
          this.#syncNarrative();
        }
        this.#onFieldEdit(el);
      });
    });
    this.#applySearch();
    this.#syncRecipientVisibility();
    this.#syncNarrative();
    this._lumennSnapshot = this.#fieldSnapshot();
    this.#refreshPreview();
    this.#refreshStatus();
  }

  #onFieldEdit(el) {
    if (el.dataset.lmField === "icon") this.#syncIconPreview(el.value);
    this.#refreshPreview();
    this.#refreshStatus();
  }

  #applySearch() {
    const root = this.element;
    if (!root) return;
    const items = Array.from(root.querySelectorAll(".lm-list [data-lm-search]"));
    const query = fold(this.state.query).trim();
    let shown = 0;
    for (const li of items) {
      const match = !query || li.dataset.lmSearch.includes(query);
      li.hidden = !match;
      if (match) shown += 1;
    }
    const count = root.querySelector("[data-lm-search-count]");
    if (count) count.textContent = query ? `Mostrando ${shown} de ${items.length}` : "";
    const empty = root.querySelector("[data-lm-search-empty]");
    if (empty) empty.hidden = !(query && items.length && !shown);
  }

  #syncNarrative() {
    const type = this.element.querySelector('[data-lm-field="type"]')?.value;
    const wrap = this.element.querySelector("[data-lm-narrative-field]");
    if (wrap) wrap.hidden = type !== "constellation";
  }

  #syncIconPreview(value) {
    const icon = this.element.querySelector("[data-lm-icon-preview]");
    if (icon) icon.className = String(value ?? "").trim() || "fa-solid fa-question";
  }

  /** Valores atuais dos campos editáveis, para comparar com o que veio do render. */
  #fieldSnapshot() {
    const keys = this.state.tab === "groups" ? GROUP_FIELDS : PROFILE_FIELDS;
    return JSON.stringify(
      keys.map((key) => {
        const el = this.element.querySelector(`[data-lm-field="${key}"]`);
        if (!el) return null;
        if (el.type === "checkbox") return el.checked;
        if (el.multiple) return Array.from(el.selectedOptions, (o) => o.value);
        return el.value;
      }),
    );
  }

  #deliveryInfo() {
    const field = (key) => this.element.querySelector(`[data-lm-field="${key}"]`);
    return deliverySummary({
      recipient: field("recipient")?.value || "all",
      userId: field("recipientUser")?.value ?? "",
      groupId: field("recipientGroup")?.value ?? "",
      mode: field("mode")?.value || "both",
      durationS: field("duration")?.value ?? 0,
      sound: Boolean(field("sound")?.checked),
      users: Array.from(game.users ?? []),
      groups: this.api.getGroups(),
      selfId: game.user?.id ?? null,
      theme: configuredTheme(),
    });
  }

  #setStrip(strip, state, route) {
    if (strip.dataset.state !== state) {
      strip.dataset.state = state;
      const label = strip.querySelector("[data-lm-status-label]");
      if (label) label.textContent = STATUS_LABELS[state] ?? state;
    }
    const routeEl = strip.querySelector("[data-lm-status-route]");
    if (routeEl && routeEl.textContent !== route) routeEl.textContent = route;
  }

  /** Atualiza faixa, resumo, avisos e botão Enviar sem re-renderizar a janela. */
  #refreshStatus() {
    const root = this.element;
    const strip = root?.querySelector(".lm-status-strip");
    if (!strip) return;
    const dirty = this.#fieldSnapshot() !== this._lumennSnapshot;
    const save = root.querySelector('[data-action="saveProfile"], [data-action="saveGroup"]');
    if (save) save.dataset.dirty = String(dirty);

    if (this.state.tab === "groups") {
      const users = Array.from(game.users ?? []);
      const select = root.querySelector('[data-lm-field="groupUsers"]');
      const members = groupMembers(select ? Array.from(select.selectedOptions, (o) => o.value) : [], users);
      const state = strip.dataset.new === "true" ? "group-new" : dirty ? "dirty" : "saved";
      this.#setStrip(strip, state, plural(members.length, "membro", "membros"));
      const list = root.querySelector("[data-lm-members]");
      if (list) list.innerHTML = membersHTML(members);
      const warnings = root.querySelector("[data-lm-warnings]");
      if (warnings) warnings.innerHTML = warningsHTML(groupWarnings(members));
      return;
    }

    const info = this.#deliveryInfo();
    const builtin = strip.dataset.builtin === "true";
    const state = builtin ? (dirty ? "oneoff" : "native") : dirty ? "dirty" : "saved";
    this.#setStrip(strip, state, info.blocked ? "Destino incompleto" : `${info.channel} para ${info.target}`);
    const summary = root.querySelector("[data-lm-summary]");
    if (summary) summary.innerHTML = summaryHTML(info);
    const warnings = root.querySelector("[data-lm-warnings]");
    if (warnings) warnings.innerHTML = warningsHTML(info.warnings);
    const send = root.querySelector('[data-action="useProfile"]');
    if (send) {
      send.disabled = info.blocked;
      send.title = info.blocked ? info.warnings[0]?.text ?? "" : "";
      const target = send.querySelector("[data-lm-send-target]");
      if (target) target.textContent = info.blocked ? "" : `para ${info.target}`;
    }
  }

  #syncManagerTheme() {
    if (!this.element) return;
    this.element.dataset.theme = configuredTheme();
    this.element.dataset.light = lightMode() ? "true" : "false";
  }

  #draft() {
    const all = this.api.getProfiles();
    const p = Object.values(all).find((x) => x.id === this.state.selectedId);
    if (!p) return this.api.normalizeProfile({});
    const root = this.element;
    const value = (f) => root.querySelector(`[data-lm-field="${f}"]`)?.value ?? "";
    const stats = parseStats(value("stats"));
    return {
      ...p,
      name: value("name") || p.name,
      type: value("type") || p.type,
      severity: undefined,
      theme: configuredTheme(),
      icon: value("icon") || p.icon,
      title: value("title") || p.title,
      body: value("body") || p.body,
      emitter: value("emitter") || p.emitter,
      tag: value("tag") || p.tag,
      footer: value("footer") || p.footer,
      narrative: value("narrative") || p.narrative || "",
      duration: Math.max(0, Number(value("duration")) * 1000 || 0),
      mode: value("mode") || p.mode,
      sound: Boolean(root.querySelector('[data-lm-field="sound"]')?.checked),
      stats,
    };
  }

  #syncRecipientVisibility() {
    const select = this.element.querySelector('[data-lm-field="recipient"]');
    if (!select) return;
    const recipient = select.value || "all";
    this.state.recipient = recipient;
    this.element.querySelectorAll("[data-lm-recipient-select]").forEach((label) => {
      label.style.display = label.dataset.lmRecipientSelect === recipient ? "" : "none";
    });
  }

  #refreshPreview() {
    const target = this.element.querySelector("[data-el='preview']");
    if (!target) return;
    const p = this.#draft();
    this.#syncManagerTheme();
    this.element.querySelector(".lm-manager")?.setAttribute("data-theme", p.theme);
    target.dataset.theme = p.theme;
    target.dataset.light = lightMode() ? "true" : "false";
    target.innerHTML = this.api.renderMessage({ ...p, builtin: false });
  }

  #profileContext() {
    const profiles = Object.values(this.api.getProfiles()).sort((a, b) =>
      a.builtin === b.builtin ? String(a.name).localeCompare(String(b.name)) : a.builtin ? -1 : 1,
    );
    // A lista vem inteira: o filtro da busca roda no cliente (#applySearch).
    const selected = profiles.find((p) => p.id === this.state.selectedId) ?? profiles[0] ?? null;
    if (selected && selected.id !== this.state.selectedId) this.state.selectedId = selected.id;
    return {
      profiles,
      selected,
      groups: Object.values(this.api.getGroups()).sort((a, b) => String(a.name).localeCompare(String(b.name))),
      users: Array.from(game.users ?? []),
      types: ["system", "quest", "alert", "danger", "skill", "levelup", "constellation", "custom"],
      narratives: ["", "observa", "mensagem_indireta", "bencao", "interesse", "rejeita"],
      modes: ["both", "overlay", "chat"],
      recipients: ["all", "gm", "user", "group"],
    };
  }

  #sidebarHTML({ items, kind, emptyText }) {
    const tab = this.state.tab === "groups" ? "groups" : "profiles";
    const counts = {
      profiles: Object.keys(this.api.getProfiles()).length,
      groups: Object.keys(this.api.getGroups()).length,
    };
    const tabButton = (id, label, icon) => `
          <button type="button" class="lm-tab${tab === id ? " active" : ""}" data-tab="${id}" aria-pressed="${tab === id}">
            <i class="${icon}" aria-hidden="true"></i><span>${label}</span><span class="lm-count">${counts[id]}</span>
          </button>`;
    const placeholder = kind === "groups" ? "Buscar grupo" : "Buscar perfil ou tipo";
    return `
      <aside class="lm-sidebar" aria-label="${kind === "groups" ? "Lista de grupos" : "Lista de perfis"}">
        <div class="lm-tabs" role="group" aria-label="Seção do console">
          ${tabButton("profiles", "Perfis", "fa-solid fa-layer-group")}
          ${tabButton("groups", "Grupos", "fa-solid fa-users")}
        </div>
        <div class="lm-search-wrap">
          <label class="lm-sr-only" for="lm-search">${placeholder}</label>
          <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
          <input id="lm-search" type="search" placeholder="${placeholder}" value="${esc(this.state.query)}" autocomplete="off">
        </div>
        <p class="lm-search-count" data-lm-search-count aria-live="polite"></p>
        <ul class="lm-list">${items || `<li class="lm-empty">${esc(emptyText)}</li>`}</ul>
        <p class="lm-empty" data-lm-search-empty hidden>Nada encontrado para essa busca.</p>
      </aside>`;
  }

  #headerHTML({ title, meta, metaIcon }) {
    const theme = configuredTheme();
    return `
        <header class="lm-command-header">
          <div class="lm-heading">
            <h1>${esc(title)}</h1>
            <p class="lm-header-meta"><i class="${metaIcon}" aria-hidden="true"></i><span>${esc(meta)}</span></p>
          </div>
          <span class="lm-theme-chip" title="Definido nas configurações do módulo"><i class="fa-solid fa-palette" aria-hidden="true"></i><span>Tema global: ${esc(themeLabels[theme] ?? theme)}</span></span>
        </header>`;
  }

  #buildProfilesHTML() {
    const { profiles, selected, groups, users, types, narratives, modes, recipients } = this.#profileContext();
    const s = selected ?? {};
    const isBuiltin = Boolean(s.builtin || this.api.BUILTINS[s.id]);
    const theme = configuredTheme();
    const light = lightMode() ? "true" : "false";
    const recipient = recipients.includes(this.state.recipient) ? this.state.recipient : "all";
    const recipientUser = this.state.recipientUser ?? "";
    const recipientGroup = this.state.recipientGroup ?? "";
    const durationS = Math.round((Number(s.duration) || 0) / 1000);
    const mode = modes.includes(s.mode) ? s.mode : "both";
    const info = deliverySummary({
      recipient,
      userId: recipientUser,
      groupId: recipientGroup,
      mode,
      durationS,
      sound: Boolean(s.sound),
      users,
      groups: this.api.getGroups(),
      selfId: game.user?.id ?? null,
      theme,
    });
    const route = info.blocked ? "Destino incompleto" : `${info.channel} para ${info.target}`;

    const items = profiles
      .map((p) => {
        const typeLabel = TYPE_LABELS[p.type] ?? p.type ?? "";
        const active = p.id === s.id;
        return `
          <li data-lm-search="${esc(fold(`${p.name} ${typeLabel} ${p.type}`))}">
            <button type="button" data-action="selectProfile" data-profile-id="${esc(p.id)}"
              class="lm-profile${active ? " active" : ""}"${active ? ' aria-current="true"' : ""}>
              <i class="${esc(p.icon || "fa-solid fa-message")}" aria-hidden="true"></i>
              <span class="lm-profile-text">
                <span class="lm-profile-name">${esc(p.name)}</span>
                <span class="lm-profile-type">${esc(typeLabel)}</span>
              </span>
              ${p.builtin ? '<span class="lm-badge lm-badge-native" title="Preset nativo"><i class="fa-solid fa-lock" aria-hidden="true"></i><span class="lm-sr-only">Nativo</span></span>' : ""}
            </button>
          </li>`;
      })
      .join("");

    const input = (key, value, extra = "") => (attrs) =>
      `<input type="text" ${attrs} data-lm-field="${key}" value="${esc(value ?? "")}"${extra}>`;
    const select = (key, html) => (attrs) => `<select ${attrs} data-lm-field="${key}">${html}</select>`;
    const hide = (show) => (show ? "" : ' style="display:none"');

    return `
    <div class="lm-manager" data-theme="${esc(theme)}">
      ${this.#sidebarHTML({ items, kind: "profiles", emptyText: "Nenhum perfil ainda." })}
      <div class="lm-main">
        ${this.#headerHTML({
          title: s.name ?? "Nenhum perfil",
          meta: isBuiltin
            ? "Preset nativo. Edições aqui valem só para o próximo envio; use Duplicar para editar e salvar sua versão."
            : "Perfil da campanha, salvo neste mundo.",
          metaIcon: isBuiltin ? "fa-solid fa-lock" : "fa-solid fa-pen-to-square",
        })}
        <div class="lm-toolbar">
          <div class="lm-toolbar-group">
            <button type="button" data-action="saveProfile" class="lm-save"${isBuiltin ? ' disabled title="Preset nativo: duplique para editar"' : ""}><i class="fa-solid fa-floppy-disk" aria-hidden="true"></i><span>Salvar</span></button>
            <button type="button" data-action="duplicateProfile"${isBuiltin ? ' class="lm-strong"' : ""}><i class="fa-solid fa-copy" aria-hidden="true"></i><span>${isBuiltin ? "Duplicar para editar" : "Duplicar"}</span></button>
            <button type="button" data-action="newProfile"><i class="fa-solid fa-plus" aria-hidden="true"></i><span>Novo</span></button>
            <button type="button" data-action="deleteProfile" class="lm-danger"${isBuiltin ? ' disabled title="Presets nativos não podem ser excluídos"' : ""}><i class="fa-solid fa-trash" aria-hidden="true"></i><span>Excluir</span></button>
          </div>
          <div class="lm-toolbar-group">
            <button type="button" data-action="importProfiles"><i class="fa-solid fa-file-import" aria-hidden="true"></i><span>Importar</span></button>
            <button type="button" data-action="exportProfiles"><i class="fa-solid fa-file-export" aria-hidden="true"></i><span>Exportar</span></button>
          </div>
        </div>
        <div class="lm-body">
          <div class="lm-editor">
            <fieldset class="lm-fieldset">
              <legend>Conteúdo</legend>
              <div class="lm-fields">
                ${fieldHTML({ key: "name", label: "Nome do perfil", control: input("name", s.name) })}
                ${fieldHTML({ key: "title", label: "Título", control: input("title", s.title) })}
                ${fieldHTML({ key: "emitter", label: "Emissor", control: input("emitter", s.emitter) })}
                ${fieldHTML({ key: "footer", label: "Rodapé", control: input("footer", s.footer) })}
                ${fieldHTML({
                  key: "body",
                  label: "Mensagem",
                  className: "lm-span",
                  control: (attrs) => `<textarea ${attrs} data-lm-field="body" rows="4">${esc(s.body ?? "")}</textarea>`,
                })}
                ${fieldHTML({
                  key: "stats",
                  label: "Stats",
                  className: "lm-span",
                  help: "Uma linha por item, no formato Rótulo: valor.",
                  control: (attrs) => `<textarea ${attrs} data-lm-field="stats" rows="2">${esc(statsToText(s.stats))}</textarea>`,
                })}
              </div>
            </fieldset>
            <fieldset class="lm-fieldset">
              <legend>Aparência</legend>
              <div class="lm-fields">
                ${fieldHTML({ key: "type", label: "Tipo", control: select("type", selectOptions(types, s.type, labelFrom(TYPE_LABELS))) })}
                ${fieldHTML({
                  key: "narrative",
                  label: "Tipo narrativo",
                  help: "Só para o tipo Constelação.",
                  attrs: ` data-lm-narrative-field${s.type === "constellation" ? "" : " hidden"}`,
                  control: select("narrative", selectOptions(narratives, s.narrative ?? "", labelFrom(NARRATIVE_LABELS))),
                })}
                ${fieldHTML({
                  key: "icon",
                  label: "Ícone",
                  help: "Classe do Font Awesome, por exemplo fa-solid fa-star.",
                  control: (attrs) => `<div class="lm-input-icon">
                    <span class="lm-icon-preview" aria-hidden="true"><i class="${esc(s.icon || "fa-solid fa-question")}" data-lm-icon-preview></i></span>
                    ${input("icon", s.icon, ' spellcheck="false"')(attrs)}
                  </div>`,
                })}
                ${fieldHTML({ key: "tag", label: "Tag", control: input("tag", s.tag) })}
              </div>
            </fieldset>
            <fieldset class="lm-fieldset">
              <legend>Canal e duração</legend>
              <div class="lm-fields">
                ${fieldHTML({ key: "mode", label: "Canal", control: select("mode", selectOptions(modes, mode, labelFrom(MODE_LABELS))) })}
                ${fieldHTML({
                  key: "duration",
                  label: "Duração do overlay (s)",
                  help: "0 mantém o overlay até o clique.",
                  control: (attrs) => `<input type="number" ${attrs} min="0" max="60" step="1" data-lm-field="duration" value="${esc(durationS)}">`,
                })}
                <div class="lm-field lm-span">
                  <label class="lm-check" for="lm-f-sound"><input type="checkbox" id="lm-f-sound" data-lm-field="sound"${s.sound ? " checked" : ""}><span>Tocar som quando o overlay aparecer</span></label>
                </div>
              </div>
            </fieldset>
          </div>
          <section class="lm-dispatch" aria-label="Prévia e entrega">
            ${statusStripHTML(isBuiltin ? "native" : "saved", route, ` data-builtin="${isBuiltin}"`)}
            <div class="lm-preview">
              <div class="lm-preview-box" data-el="preview" data-theme="${esc(theme)}" data-light="${light}">${this.api.renderMessage({ ...s, theme, builtin: false })}</div>
            </div>
            <dl class="lm-summary" data-lm-summary>${summaryHTML(info)}</dl>
            <ul class="lm-warnings" data-lm-warnings>${warningsHTML(info.warnings)}</ul>
            ${this.state.error ? `<div class="lm-error" role="alert"><i class="fa-solid fa-circle-xmark" aria-hidden="true"></i><span>${esc(this.state.error)}</span></div>` : ""}
          </section>
          <div class="lm-send-bar">
            <div class="lm-send-fields">
              ${fieldHTML({ key: "recipient", label: "Destino", control: select("recipient", selectOptions(recipients, recipient, labelFrom(RECIPIENT_LABELS))) })}
              ${fieldHTML({
                key: "recipientUser",
                label: "Jogador",
                attrs: ` data-lm-recipient-select="user"${hide(recipient === "user")}`,
                control: select("recipientUser", `<option value="">Escolha um jogador</option>${userOptions(users, [recipientUser])}`),
              })}
              ${fieldHTML({
                key: "recipientGroup",
                label: "Grupo",
                attrs: ` data-lm-recipient-select="group"${hide(recipient === "group")}`,
                control: select(
                  "recipientGroup",
                  `<option value="">${groups.length ? "Escolha um grupo" : "Nenhum grupo salvo"}</option>${groups
                    .map((g) => `<option value="${esc(g.id)}"${g.id === recipientGroup ? " selected" : ""}>${esc(g.name)}</option>`)
                    .join("")}`,
                ),
              })}
            </div>
            <button type="button" data-action="useProfile" class="lm-primary"${info.blocked ? ` disabled title="${esc(info.warnings[0]?.text ?? "")}"` : ""}>
              <i class="fa-solid fa-paper-plane" aria-hidden="true"></i>
              <span>Enviar</span>
              <span class="lm-send-target" data-lm-send-target>${info.blocked ? "" : `para ${esc(info.target)}`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>`;
  }

  #groupContext() {
    // A lista vem inteira: o filtro da busca roda no cliente (#applySearch).
    const groups = Object.values(this.api.getGroups()).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const selected = groups.find((g) => g.id === this.state.selectedGroupId) ?? groups[0] ?? null;
    if (selected && selected.id !== this.state.selectedGroupId) this.state.selectedGroupId = selected.id;
    return { groups, selectedGroup: selected, users: Array.from(game.users ?? []) };
  }

  #buildGroupsHTML() {
    const { groups, selectedGroup, users } = this.#groupContext();
    const theme = configuredTheme();
    const items = groups
      .map((group) => {
        const active = group.id === selectedGroup?.id;
        const count = (group.userIds ?? []).length;
        return `
          <li data-lm-search="${esc(fold(group.name))}">
            <button type="button" data-action="selectGroup" data-group-id="${esc(group.id)}"
              class="lm-profile${active ? " active" : ""}"${active ? ' aria-current="true"' : ""}>
              <i class="fa-solid fa-users" aria-hidden="true"></i>
              <span class="lm-profile-text">
                <span class="lm-profile-name">${esc(group.name)}</span>
                <span class="lm-profile-type">${count ? plural(count, "membro", "membros") : "Vazio"}</span>
              </span>
            </button>
          </li>`;
      })
      .join("");
    const g = selectedGroup ?? {};
    const members = groupMembers(g.userIds, users);
    const isNew = !g.id;

    return `
    <div class="lm-manager" data-theme="${esc(theme)}">
      ${this.#sidebarHTML({ items, kind: "groups", emptyText: "Nenhum grupo ainda." })}
      <div class="lm-main">
        ${this.#headerHTML({
          title: g.name ?? "Grupos de jogadores",
          meta: isNew
            ? "Nenhum grupo salvo. Dê um nome, marque os jogadores e clique em Salvar grupo."
            : `Grupo de destinatários, ${groupMeta(members)}.`,
          metaIcon: "fa-solid fa-users",
        })}
        <div class="lm-toolbar">
          <div class="lm-toolbar-group">
            <button type="button" data-action="saveGroup" class="lm-save"><i class="fa-solid fa-floppy-disk" aria-hidden="true"></i><span>Salvar grupo</span></button>
            <button type="button" data-action="newGroup"><i class="fa-solid fa-plus" aria-hidden="true"></i><span>Novo grupo</span></button>
            <button type="button" data-action="deleteGroup" class="lm-danger"${g.id ? "" : " disabled"}><i class="fa-solid fa-trash" aria-hidden="true"></i><span>Excluir</span></button>
          </div>
        </div>
        <div class="lm-body lm-body-groups">
          <div class="lm-editor">
            <fieldset class="lm-fieldset">
              <legend>Grupo</legend>
              <div class="lm-fields">
                ${fieldHTML({
                  key: "groupName",
                  label: "Nome do grupo",
                  className: "lm-span",
                  control: (attrs) => `<input type="text" ${attrs} data-lm-field="groupName" value="${esc(g.name ?? "")}" placeholder="Ex.: Mesa 1">`,
                })}
                ${fieldHTML({
                  key: "groupUsers",
                  label: "Jogadores",
                  className: "lm-span",
                  help: "Ctrl ou Cmd + clique marca mais de um jogador.",
                  control: (attrs) => `<select ${attrs} data-lm-field="groupUsers" multiple size="8">${userOptions(users, g.userIds ?? [])}</select>`,
                })}
              </div>
            </fieldset>
          </div>
          <section class="lm-dispatch" aria-label="Membros do grupo">
            ${statusStripHTML(isNew ? "group-new" : "saved", plural(members.length, "membro", "membros"), ` data-new="${isNew}"`)}
            <h2 class="lm-section-title">Membros marcados</h2>
            <ul class="lm-members" data-lm-members>${membersHTML(members)}</ul>
            <ul class="lm-warnings" data-lm-warnings>${warningsHTML(groupWarnings(members))}</ul>
            <p class="lm-note"><i class="fa-solid fa-circle-info" aria-hidden="true"></i><span>Para enviar a este grupo, escolha Grupo salvo no destino da aba Perfis.</span></p>
            ${this.state.error ? `<div class="lm-error" role="alert"><i class="fa-solid fa-circle-xmark" aria-hidden="true"></i><span>${esc(this.state.error)}</span></div>` : ""}
          </section>
        </div>
      </div>
    </div>`;
  }

  #selectedProfile() {
    const id = this.state.selectedId;
    const all = this.api.getProfiles();
    if (id && all[id]) return all[id];
    return Object.values(all)[0] ?? null;
  }

  static async #selectProfile(event, target) {
    const id = target.dataset.profileId;
    if (!id) return;
    this.state.selectedId = id;
    this.state.error = "";
    await this.render(true);
  }

  static async #selectGroup(event, target) {
    const id = target.dataset.groupId;
    if (!id) return;
    this.state.selectedGroupId = id;
    this.state.error = "";
    await this.render(true);
  }

  static async #newGroup(event, target) {
    const id = `group-${foundry.utils.randomID(8)}`;
    const groups = { ...this.api.getGroups(), [id]: { id, name: "Novo grupo", userIds: [] } };
    await this.api.saveGroups(groups);
    this.state.selectedGroupId = id;
    this.state.error = "";
    this.render(true);
  }

  static async #newProfile(event, target) {
    const id = `profile-${foundry.utils.randomID(8)}`;
    await this.api.saveProfile({
      id,
      name: "Novo perfil",
      type: "custom",
      theme: configuredTheme(),
      body: "",
      duration: Number(settingValue("defaultDuration", 7)) * 1000,
      mode: settingValue("defaultMode", "both"),
      sound: settingValue("defaultSound", true) !== false,
      builtin: false,
    });
    this.state.selectedId = id;
    this.state.error = "";
    this.render(true);
  }

  static async #duplicateProfile(event, target) {
    const base = this.#selectedProfile();
    if (!base) return;
    const id = `profile-${foundry.utils.randomID(8)}`;
    await this.api.saveProfile({ ...base, id, name: `${base.name} (cópia)`, builtin: false });
    this.state.selectedId = id;
    this.state.error = "";
    this.render(true);
  }

  static async #saveProfile(event, target) {
    const p = this.#draft();
    if (!p.id) {
      this.state.error = "Selecione um perfil antes de salvar.";
      this.render(true);
      return;
    }
    if (p.builtin || this.api.BUILTINS[p.id]) {
      this.state.error = "Presets nativos são protegidos. Duplique para editar.";
      this.render(true);
      return;
    }
    if (!String(p.name || "").trim()) {
      this.state.error = "Dê um nome ao perfil.";
      this.render(true);
      return;
    }
    const clean = { ...p, builtin: false, name: String(p.name).trim() };
    delete clean.recipient;
    delete clean.recipientId;
    await this.api.saveProfile(clean);
    this.state.error = "";
    ui.notifications.info(`Perfil "${clean.name}" salvo.`);
    this.render(true);
  }

  static async #deleteProfile(event, target) {
    const p = this.#selectedProfile();
    if (!p) return;
    if (p.builtin || this.api.BUILTINS[p.id]) {
      this.state.error = "Presets nativos são protegidos.";
      this.render(true);
      return;
    }
    const confirmed = await DialogV2.confirm({
      window: { title: "Excluir perfil" },
      content: `<p>Excluir o perfil <b>${esc(p.name)}</b>?</p>`,
    });
    if (!confirmed) return;
    await this.api.deleteProfile(p.id);
    this.state.selectedId = null;
    this.state.error = "";
    this.render(true);
  }

  static async #useProfile(event, target) {
    const p = this.#draft();
    if (!p) return;
    const root = this.element;
    const recipient = root.querySelector('[data-lm-field="recipient"]')?.value ?? "all";
    const userId = root.querySelector('[data-lm-field="recipientUser"]')?.value;
    const groupId = root.querySelector('[data-lm-field="recipientGroup"]')?.value;
    if (recipient === "user" && !userId) {
      this.state.error = "Selecione um jogador válido.";
      this.render(true);
      return;
    }
    if (recipient === "group" && !groupId) {
      this.state.error = "Selecione um grupo válido.";
      this.render(true);
      return;
    }
    this.state.error = "";
    const msg = await this.api.send({
      ...p,
      profile: p.id,
      destination: recipient,
      userId,
      groupId,
    });
    if (msg) ui.notifications.info("Mensagem enviada.");
  }

  static async #importProfiles(event, target) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        const items = Array.isArray(data) ? data : data.profiles ?? data.items ?? [];
        if (!Array.isArray(items)) throw new Error("formato inválido");
        let count = 0;
        for (const raw of items) {
          const id = `profile-${foundry.utils.randomID(8)}`;
          const normalized = this.api.normalizeProfile({ ...raw, id, builtin: false });
          if (!String(normalized.name || "").trim()) normalized.name = `Importado ${count + 1}`;
          await this.api.saveProfile(normalized);
          count += 1;
        }
        ui.notifications.info(`${count} perfil(is) importado(s).`);
        this.render(true);
      } catch (error) {
        ui.notifications.error("Lumenn Notify: JSON inválido. Importação rejeitada.");
      }
    });
    input.click();
  }

  static async #exportProfiles(event, target) {
    const all = this.api.getProfiles();
    const custom = Object.values(all).filter((p) => !p.builtin && !this.api.BUILTINS[p.id]);
    const payload = { format: "lumenn-notify-profiles", schemaVersion: 1, profiles: custom };
    const json = JSON.stringify(payload, null, 2);
    foundry.utils.saveDataToFile(json, "text/json", "lumenn-notify-profiles.json");
  }

  #selectedGroup() {
    return Object.values(this.api.getGroups()).find((g) => g.id === this.state.selectedGroupId) ?? null;
  }

  static async #saveGroup(event, target) {
    const root = this.element;
    const name = (root.querySelector('[data-lm-field="groupName"]')?.value ?? "").trim();
    const userIds = Array.from(root.querySelectorAll('[data-lm-field="groupUsers"] option:checked')).map((o) => o.value);
    if (!name) {
      this.state.error = "Dê um nome ao grupo.";
      this.render(true);
      return;
    }
    const existing = this.#selectedGroup();
    const id = existing?.id ?? `group-${foundry.utils.randomID(8)}`;
    const groups = { ...this.api.getGroups(), [id]: { id, name, userIds } };
    await this.api.saveGroups(groups);
    this.state.selectedGroupId = id;
    this.state.error = "";
    ui.notifications.info(`Grupo "${name}" salvo.`);
    this.render(true);
  }

  static async #deleteGroup(event, target) {
    const g = this.#selectedGroup();
    if (!g) return;
    const confirmed = await DialogV2.confirm({
      window: { title: "Excluir grupo" },
      content: `<p>Excluir o grupo <b>${esc(g.name)}</b>?</p>`,
    });
    if (!confirmed) return;
    const groups = { ...this.api.getGroups() };
    delete groups[g.id];
    await this.api.saveGroups(groups);
    this.state.selectedGroupId = null;
    this.state.error = "";
    this.render(true);
  }
}
