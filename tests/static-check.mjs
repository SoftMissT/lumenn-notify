import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

let failed = 0;
const ok = (name) => console.log(`  ✓ ${name}`);
const bad = (name, why) => {
  failed += 1;
  console.error(`  ✗ ${name}\n    ${why}`);
};

function read(p) {
  const abs = join(ROOT, p);
  if (!existsSync(abs)) return null;
  return readFileSync(abs, "utf8");
}

console.log("Lumenn Notify · static-check");

console.log("\n[manifesto]");
const manifestRaw = read("module.json");
if (!manifestRaw) bad("module.json existe", "arquivo ausente");
else {
  let manifest;
  try {
    manifest = JSON.parse(manifestRaw);
    ok("module.json é JSON válido");
  } catch (e) {
    bad("module.json é JSON válido", e.message);
  }
  if (manifest) {
    if (manifest.id === "lumenn-notify") ok("id = lumenn-notify");
    else bad("id = lumenn-notify", `recebido ${manifest.id}`);
    if (manifest.version) ok(`version = ${manifest.version}`);
    else bad("version presente", "vazio");
    for (const f of manifest.esmodules ?? []) {
      if (read(f)) ok(`esmodule ${f}`);
      else bad(`esmodule ${f} existe`, "arquivo ausente");
    }
    for (const f of manifest.styles ?? []) {
      if (read(f)) ok(`style ${f}`);
      else bad(`style ${f} existe`, "arquivo ausente");
    }
    const themeStyles = (manifest.styles ?? []).filter((f) => f.startsWith("styles/themes/"));
    if (themeStyles.length === 4 && !themeStyles.some((f) => /manhwa|orv/.test(f))) ok("manifesto contém exatamente quatro temas");
    else bad("manifesto contém exatamente quatro temas", JSON.stringify(themeStyles));
  }
}

console.log("\n[sintaxe .js]");
for (const f of [
  "scripts/lumenn-notify.js",
  "scripts/lumenn-notify-manager.js",
  "scripts/lumenn-journal.js",
  "macros/sls-open-manager.js",
]) {
  try {
    execFileSync(process.execPath, ["--check", join(ROOT, f)], { stdio: "pipe" });
    ok(`node --check ${f}`);
  } catch (e) {
    bad(`node --check ${f}`, e.stderr?.toString() ?? e.message);
  }
}

console.log("\n[imports]");
const main = read("scripts/lumenn-notify.js") ?? "";
const managerImport = main.match(/from\s+["']([^"']+)["']/g) ?? [];
for (const imp of managerImport) {
  const target = imp.match(/["']([^"']+)["']/)?.[1];
  if (target && target.startsWith("./")) {
    const file = join(ROOT, "scripts", target.replace("./", ""));
    if (existsSync(file)) ok(`import ${target}`);
    else bad(`import ${target} existe`, "arquivo ausente");
  }
}

console.log("\n[temas isolados]");
const themes = ["system", "fantasy", "cyberpunk", "horror"];
for (const theme of themes) {
  const css = read(`styles/themes/${theme}.css`) ?? "";
  if (!css) {
    bad(`styles/themes/${theme}.css existe`, "arquivo ausente");
    continue;
  }
  if (css.includes(`[data-theme="${theme}"]`)) ok(`tema ${theme} escopado`);
  else bad(`tema ${theme} escopado`, "sem seletor [data-theme]");
  const firstScoped = css.indexOf(`[data-theme="${theme}"]`);
  const unscopedTokens = firstScoped < 0 ? css : css.slice(0, firstScoped);
  if (!unscopedTokens.match(/--lm-[\w-]+\s*:/)) ok(`tokens ${theme} vivem no escopo`);
  else bad(`tokens ${theme} vivem no escopo`, "token declarado antes do seletor data-theme");
  if (css.includes("--lm-font-display:") && css.includes("--lm-font-ui:")) ok(`tipografia ${theme} definida`);
  else bad(`tipografia ${theme} definida`, "tokens --lm-font-display/--lm-font-ui ausentes");
  const others = themes.filter((t) => t !== theme);
  const leaked = others.filter((t) => css.includes(`[data-theme="${t}"]`));
  if (!leaked.length) ok(`tema ${theme} não vaza para outros`);
  else bad(`tema ${theme} não vaza`, `seletores de ${leaked.join(", ")}`);
}

console.log("\n[estrutura do cartão]");
const coreCss = read("styles/lumenn-notify.css") ?? "";
for (const cls of [".ln-message", ".ln-frame", ".lm-manager"]) {
  if (coreCss.includes(cls)) ok(`core define ${cls}`);
  else bad(`core define ${cls}`, "seletor ausente");
}
if (coreCss.includes('.lumenn-notify-manager[data-theme="cyberpunk"]')) ok("temas alcançam a janela inteira");
else bad("temas alcançam a janela inteira", "root da ApplicationV2 sem tokens temáticos");
if (coreCss.includes('.lumenn-notify-manager[data-light="true"] .ln-frame')) ok("lightMode cobre a prévia");
else bad("lightMode cobre a prévia", "o frame interno do manager mantém textura/filtro");
if (!coreCss.includes(":root")) ok("tokens não vazam para :root");
else bad("tokens não vazam para :root", "há tokens globais fora do data-theme");
if (main.includes('data-theme=') && main.includes('data-severity=')) ok("eixos theme/type-severity independentes");
else bad("eixos theme/type-severity independentes", "atributos data-theme/data-severity ausentes");
const choicesBlock = main.slice(main.indexOf("const THEME_CHOICES"), main.indexOf("const BUILTINS"));
if (!choicesBlock.match(/manhwa|orv/)) ok("choices não expõem temas legados");
else bad("choices não expõem temas legados", "manhwa/orv ainda aparece como escolha canônica");

console.log("\n[api mínima]");
for (const m of ["openManager", "send", "getProfiles", "saveProfile", "deleteProfile", "getGroups", "saveGroups"]) {
  if (main.includes(m)) ok(`lumenn-notify.js expõe ${m}`);
  else bad(`lumenn-notify.js expõe ${m}`, "símbolo ausente");
}
for (const key of ["defaultDuration", "defaultMode", "defaultSound", "maxOverlays", "lightMode"]) {
  if (main.includes(`"${key}"`)) ok(`setting GM ${key} declarado`);
  else bad(`setting GM ${key} declarado`, "chave ausente");
}

if (main.includes("renderChatMessageHTML")) ok("hook renderChatMessageHTML registrado");
else bad("hook renderChatMessageHTML registrado", "ausente");
if (!coreCss.includes(":has(.ln-message)")) ok("CSS do ChatLog não usa :has");
else bad("CSS do ChatLog não usa :has", "seletor estrutural frágil");

console.log("\n[cartão compacto]");
const tier = coreCss.slice(coreCss.indexOf("@container (max-width: 520px)"));
const tierBlock = tier.slice(0, tier.indexOf("\n}") + 1);
if (tierBlock.includes("animation: none") && tierBlock.includes("grid-template-columns") && tierBlock.includes("min-height: 0"))
  ok("tier 520px: sem animação por cartão, topo em grid e sem vazio estrutural");
else bad("tier 520px", "faltou animation/backdrop, grid do topo ou min-height zerado");
if (coreCss.includes("container-type: inline-size") && coreCss.includes("@container (max-width: 340px)"))
  ok("cartão responde à própria largura (520px e 340px)");
else bad("cartão responde à própria largura", "container queries ausentes");
if (coreCss.includes(".chat-message.lumenn-chat-message .ln-message"))
  ok("ChatLog limita a largura do cartão");
else bad("ChatLog limita a largura do cartão", "sem teto de largura no log");

console.log("\n[HUD]");
const managerJs = read("scripts/lumenn-notify-manager.js") ?? "";
const rootStart = coreCss.indexOf(".lumenn-notify-manager {");
const rootBlock = rootStart < 0 ? "" : coreCss.slice(rootStart, coreCss.indexOf("}", rootStart));
if (rootBlock && !/(^|[\s;{])(width|height)\s*:[^;]*!important/.test(rootBlock)) ok("janela do gerenciador redimensionável (sem !important no tamanho)");
else bad("janela do gerenciador redimensionável", "width/height com !important travam a alça de redimensionar");
for (const name of ["lm-window", "lm-console", "lm-editor"]) {
  if (coreCss.includes(`container: ${name} / inline-size`) && coreCss.includes(`@container ${name} (`)) ok(`layout responde ao contêiner ${name}`);
  else bad(`layout responde ao contêiner ${name}`, "contêiner nomeado ou query ausente");
}
const managerCss = coreCss.slice(coreCss.indexOf("/* ---------- Gerenciador"), coreCss.indexOf("/* Chat: cartões"));
if (!/@container\s*\(/.test(managerCss)) ok("gerenciador só usa container queries nomeadas");
else bad("gerenciador só usa container queries nomeadas", "query sem nome pegaria o contêiner do cartão .ln-message");
if (!/@media\s*\((max|min)-width/.test(managerCss)) ok("gerenciador não depende da largura da tela");
else bad("gerenciador não depende da largura da tela", "@media por viewport no bloco do gerenciador");
for (const sel of [".lm-status-strip", ".lm-summary", ".lm-warning", ".lm-send-bar", ".lm-sr-only", ":focus-visible", ".lm-manager [hidden]"]) {
  if (managerCss.includes(sel)) ok(`CSS define ${sel}`);
  else bad(`CSS define ${sel}`, "seletor ausente no bloco do gerenciador");
}
// A HUD usa caixa alta como linguagem de exibição (referência SAO / King's Avatar),
// mas só em botões, títulos e rótulos curtos. Texto que se lê ou se edita não pode.
const uppercaseRules = [...managerCss.matchAll(/([^{}]+)\{[^{}]*text-transform:\s*uppercase[^{}]*\}/g)].map((m) => m[1].trim());
const readable = uppercaseRules.filter((sel) => /(^|[\s,])(input|textarea|select)\b|lm-field-help|lm-summary dd|lm-warning|lm-error|lm-empty|lm-header-meta|lm-profile-name|lm-note/.test(sel));
if (readable.length) bad("caixa alta só em rótulos de exibição", readable.join(" | "));
else ok(`caixa alta só em rótulos de exibição (${uppercaseRules.length} regras)`);
if (uppercaseRules.length > 14) bad("caixa alta sem exagero", `${uppercaseRules.length} regras com uppercase (máx. 14)`);
if (/animation\s*:/.test(managerCss)) bad("HUD sem animação de entrada", "animation declarada no gerenciador");
else ok("HUD sem animação de entrada");
const weights = new Set([...managerCss.matchAll(/font-weight:\s*(\d+)/g)].map((m) => m[1]));
if (weights.size <= 3) ok(`HUD usa ${weights.size} pesos de fonte (${[...weights].sort().join("/")})`);
else bad("HUD usa no máximo 3 pesos", [...weights].join(", "));
for (const theme of themes) {
  const block = coreCss.match(new RegExp(`\\.lumenn-notify-manager\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`))?.[1] ?? "";
  const missing = ["success", "warning", "error", "on-accent"].filter((t) => !block.includes(`--lm-manager-${t}:`));
  if (!missing.length) ok(`tema ${theme} controla os estados da HUD`);
  else bad(`tema ${theme} controla os estados da HUD`, `faltam ${missing.join(", ")}`);
}
for (const action of ["selectProfile", "selectGroup", "newProfile", "newGroup", "duplicateProfile", "saveProfile", "deleteProfile", "useProfile", "importProfiles", "exportProfiles", "saveGroup", "deleteGroup"]) {
  if (managerJs.includes(`data-action="${action}"`) && new RegExp(`\\b${action}\\s*:`).test(managerJs)) ok(`ação ${action} no markup e no mapa`);
  else bad(`ação ${action} no markup e no mapa`, "data-action ou handler ausente");
}

if (failed) {
  console.error(`\nFAIL · ${failed} check(s) falharam`);
  process.exit(1);
}
console.log("\nPASS · todos os checks passaram");
