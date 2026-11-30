/* Arquivo de mensagens do Lumenn Notify.
   Cada envio vira uma entrada de texto num JournalEntry, uma página por dia:
   - público (sem whisper)      → "Registro geral", todos observam;
   - whisper para jogadores     → um Journal exclusivo por jogador, só ele (e o GM) vê;
   - whisper só para GM         → "Registro do GM", ninguém mais vê.
   Só o GM envia, então só o cliente do GM escreve: não há duplicata entre clientes. */

const FLAG = "journal";
const PUBLIC_NAME = "Lumenn Notify · Registro geral";
const GM_NAME = "Lumenn Notify · Registro do GM";

// Envios em sequência atualizam a mesma página: sem fila, dois `update` paralelos
// leriam o mesmo conteúdo e o segundo apagaria o primeiro.
let queue = Promise.resolve();

const esc = (value) => foundry.utils.escapeHTML(value ?? "");
const pad = (n) => String(n).padStart(2, "0");
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeOf = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Destinos do registro para um envio: lista de { kind, userId? }. */
function targetsFor(whisper) {
  if (!whisper?.length) return [{ kind: "public" }];
  const players = whisper.filter((id) => game.users.get(id) && !game.users.get(id).isGM);
  if (!players.length) return [{ kind: "gm" }];
  return players.map((userId) => ({ kind: "user", userId }));
}

function audienceLabel(whisper) {
  if (!whisper?.length) return "Todos";
  const names = whisper.map((id) => game.users.get(id)?.name).filter(Boolean);
  return names.length ? names.join(", ") : "Privado";
}

function entryHtml(profile, whisper, sentAt) {
  const stats = (profile.stats ?? []).map((s) => `<li>${esc(s.label ?? s.rotulo)}: <strong>${esc(s.value ?? s.valor)}</strong></li>`).join("");
  const tag = profile.tag ? ` · ${esc(profile.tag)}` : "";
  return `<section><h3>${timeOf(sentAt)} · ${esc(profile.title)}</h3>`
    + `<p><em>${esc(profile.emitter)}</em>${tag} → ${esc(audienceLabel(whisper))}</p>`
    + `<p>${esc(profile.body).replace(/\n/g, "<br>")}</p>`
    + (stats ? `<ul>${stats}</ul>` : "")
    + `<hr></section>`;
}

async function findOrCreateEntry(ns, target) {
  const sameTarget = (j) => {
    const f = j.getFlag(ns, FLAG);
    return f?.kind === target.kind && (f.userId ?? null) === (target.userId ?? null);
  };
  const found = game.journal.find(sameTarget);
  if (found) return found;
  const L = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  const user = target.userId ? game.users.get(target.userId) : null;
  const config = {
    public: { name: PUBLIC_NAME, ownership: { default: L.OBSERVER } },
    gm: { name: GM_NAME, ownership: { default: L.NONE } },
    user: { name: `Lumenn Notify · Mensagens privadas · ${user?.name ?? target.userId}`, ownership: { default: L.NONE, [target.userId]: L.OBSERVER } },
  }[target.kind];
  return JournalEntry.create({ ...config, flags: { [ns]: { [FLAG]: { kind: target.kind, userId: target.userId ?? null } } } });
}

async function appendToDay(entry, day, html) {
  const page = entry.pages.find((p) => p.name === day);
  if (!page) {
    return entry.createEmbeddedDocuments("JournalEntryPage", [{ name: day, type: "text", text: { content: html, format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML } }]);
  }
  return page.update({ "text.content": `${page.text.content ?? ""}${html}` });
}

/**
 * Registra um envio nos Journals. Nunca lança: falha de arquivo não pode impedir a mensagem.
 * @param {string} ns        id do módulo (usado nas flags)
 * @param {{profile: object, whisper: string[], sentAt: string}} data
 */
export function archiveMessage(ns, { profile, whisper = [], sentAt }) {
  const run = async () => {
    try {
      if (!game.user?.isGM || !game.journal) return;
      const when = sentAt ? new Date(sentAt) : new Date();
      const html = entryHtml(profile, whisper, when);
      for (const target of targetsFor(whisper)) {
        const entry = await findOrCreateEntry(ns, target);
        if (entry) await appendToDay(entry, dayOf(when), html);
      }
    } catch (error) {
      console.warn(`[${ns}] export para Journal falhou`, error);
    }
  };
  queue = queue.then(run); // `run` captura os próprios erros: a fila nunca fica rejeitada.
  return queue;
}
