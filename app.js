/* Dishcover app logic — no dependencies. */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  /* Expand the slim index rows (see data/index.js header) into dish objects. */
  const CATS = window.CATEGORIES, TK = ["sweet", "spicy", "sour", "salty", "bitter", "mild"], TY = ["meal", "snack", "sweet", "drink"], DI = ["veg", "egg", "both", "eggboth", "nonveg"];
  const PAL = Object.fromEntries(CATS.map(c => [c.id, c.pal]));
  const DISHES = window.DISHES = window.DISH_ROWS.map(r => {
    const [id, name, emoji, cuisine, cat, ty, di, adventure, t, col, side] = r;
    const d = { id, name, emoji, cuisine, cat, type: TY[ty], diet: DI[di], adventure, taste: {}, color: typeof col === "number" ? PAL[cat][col] : col,
      photo: { src: `images/${id}.avif`, thumb: `images/thumb/${id}.avif` } };
    TK.forEach((k, i) => d.taste[k] = +t[i]); if (side) d.side = true; return d;
  });
  const byId = Object.fromEntries(DISHES.map(d => [d.id, d]));
  const popularIds = new Set(DISHES.slice(0, 274).map(d => d.id));
  /* Details (steps, sample reviews, photo credit) live in data/detail/<cat>.js — loaded on demand with a script tag (works from file://). */
  const DET = window.DishcoverDetail = window.DishcoverDetail || { q: [] };
  const loaded = {}, loading = {};
  DET.add = () => { while (DET.q.length) { const [c, m] = DET.q.shift(); for (const id in m) if (byId[id]) Object.assign(byId[id], m[id]); loaded[c] = true; } };
  DET.add();
  function loadDetail(c) {
    if (loaded[c]) return Promise.resolve();
    return loading[c] || (loading[c] = new Promise((res, rej) => {
      const s = document.createElement("script"); s.src = `data/detail/${c}.js`; s.async = true;
      s.onload = () => { DET.add(); loaded[c] ? res() : rej(new Error("detail " + c)); };
      s.onerror = () => { delete loading[c]; s.remove(); rej(new Error("detail " + c)); };
      document.head.appendChild(s);
    }));
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------------- Storage ---------------- */
  const KEY = "dishcover.v1";
  let mem = null;
  function normalizeProfile(p) {
    p = p || {};
    const name = String(p.name || "").slice(0, 40);
    const bio = String(p.bio || "").slice(0, 150);
    const digits = String(p.age == null ? "" : p.age).replace(/\D/g, "");
    let age = "";
    if (digits) {
      const n = parseInt(digits, 10);
      if (n >= 1 && n <= 120) age = String(n);
    }
    return { name, age, bio };
  }
  function blank() { return { liked: [], tried: [], reviews: {}, profile: { name: "", age: "", bio: "" }, collections: [] }; }
  /* Collections: [{ id, name, ids: [dishId…] }]. Old saves and backups have none. */
  function normalizeCollections(v) {
    if (!Array.isArray(v)) return [];
    const out = [], names = new Set(), cids = new Set();
    v.forEach(c => {
      if (!c || typeof c !== "object") return;
      const name = String(c.name || "").trim().slice(0, 30);
      if (!name || names.has(name.toLowerCase())) return;
      let id = typeof c.id === "string" && c.id ? c.id.slice(0, 40) : "c" + Math.random().toString(36).slice(2, 10);
      while (cids.has(id)) id = "c" + Math.random().toString(36).slice(2, 10);
      const ids = [], seen = new Set();
      (Array.isArray(c.ids) ? c.ids : []).forEach(x => { if (typeof x === "string" && !seen.has(x)) { seen.add(x); ids.push(x); } });
      names.add(name.toLowerCase()); cids.add(id);
      out.push({ id, name, ids });
    });
    return out;
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s) return {
        liked: Array.isArray(s.liked) ? s.liked : [],
        tried: Array.isArray(s.tried) ? s.tried : [],
        reviews: s.reviews && typeof s.reviews === "object" && !Array.isArray(s.reviews) ? s.reviews : {},
        profile: normalizeProfile(s.profile),
        collections: normalizeCollections(s.collections)
      };
    } catch (e) {}
    return mem || blank();
  }
  function save() { mem = state; try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  let state = load();

  /* ---------------- Mascot: "Bae" the steamed-bun chef ---------------- */
  /* Bae: kawaii chef onigiri (AI-generated art, mascot/). Expressions are small emoji accents next to her. */
  const BAE_FX = { happy: "", wink: "✨", thinking: "💭", love: "💖", wow: "⭐" };
  function mascot(expr = "happy") {
    return `<img class="bae" src="mascot/bae-256.webp" srcset="mascot/bae-128.webp 128w, mascot/bae-256.webp 256w, mascot/bae-512.webp 512w" sizes="(min-width: 700px) 120px, 96px"
      alt="" draggable="false" onerror="this.onerror=null;this.removeAttribute('srcset');this.src='mascot/bae-512.jpg'">${BAE_FX[expr] ? `<span class="bae-fx bae-${expr}" aria-hidden="true">${BAE_FX[expr]}</span>` : ""}`;
  }
  function setMascot(el, expr, anim) {
    el.innerHTML = mascot(expr);
    if (anim) { el.classList.remove(anim); void el.offsetWidth; el.classList.add(anim); setTimeout(() => el.classList.remove(anim), 1900); }
  }

  /* ---------------- Interaction sounds ----------------
     Soft synthesized sounds, made with Web Audio. No audio files. */
  const SOUND_KEY = "dishcover.sound";
  let soundOn = true;
  try { soundOn = localStorage.getItem(SOUND_KEY) !== "0"; } catch (e) {}
  let audioCtx = null;
  function audio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }
  /* One note: gliding from f0 to f1, quick attack, smooth fade. */
  function note(ctx, t, f0, f1, dur, peak, type = "sine") {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.7);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  /* A bell-like note: the tone plus a quiet, shorter overtone. */
  function bell(ctx, t, f, dur, peak) {
    note(ctx, t, f, f, dur, peak);
    note(ctx, t, f * 2.76, f * 2.76, dur * 0.35, peak * 0.18);
  }
  const SFX = {
    tap: (c, t) => note(c, t, 620, 330, 0.055, 0.2, "triangle"),
    like: (c, t) => { note(c, t, 330, 880, 0.11, 0.24); bell(c, t + 0.075, 1318, 0.22, 0.1); },
    unlike: (c, t) => note(c, t, 520, 240, 0.13, 0.18),
    tried: (c, t) => [659, 831, 988, 1318].forEach((f, i) => bell(c, t + i * 0.065, f, 0.26, 0.14)),
    chime: (c, t) => [523, 659, 784, 1047].forEach((f, i) => bell(c, t + i * 0.09, f, 0.42, 0.14)),
    bae: (c, t) => { note(c, t, 700, 1050, 0.09, 0.16); note(c, t + 0.1, 900, 1400, 0.11, 0.14); }
  };
  let lastSound = 0;
  function playClick(kind) {
    if (!soundOn) return;
    const ctx = audio();
    if (!ctx) return;
    const now = performance.now();
    if (now - lastSound < 45) return;
    lastSound = now;
    const run = () => (SFX[kind] || SFX.tap)(ctx, ctx.currentTime);
    if (ctx.state === "running") run();
    else ctx.resume().then(run).catch(() => {});
  }
  function soundFor(target) {
    if (target.closest("#homeMascot")) return "bae";
    const btn = target.closest("button, .card[data-id], .dotd[data-id]");
    if (!btn || btn.disabled) return null;
    /* Read before the click is handled, so "pressed" is the old state. */
    const pressed = btn.getAttribute("aria-pressed") === "true" || btn.classList.contains("on");
    if (btn.matches("[data-like], #sheetLike")) return pressed ? "unlike" : "like";
    if (btn.matches("#triedBtn")) return pressed ? "unlike" : "tried";
    if (btn.matches([
      ".tab", "[data-cat]", "[data-veg]", "#moreBtn", ".card[data-id]", ".dotd[data-id]",
      "#quizBanner", "#surpriseBtn", ".opt", "[data-seg]", "[data-tab-go]",
      "#openRes", "[data-open]", "[data-ropen]", "#randGo",
      "[data-rtype]", "[data-rdiet]", "[data-rcui]",
      "#prevStep", "#nextStep", "#qBack", "#retake", "#writeRev", "[data-star]",
      "#pfEdit", "#pfExport", "#pfImport", "#pfSound", "#editDone", "#shareCard",
      "[data-col]", "[data-colnew]", "[data-colpick]", "[data-colrm]", "[data-coltoggle]", "#colBack", "#colRename", "#colDelete", "#colSave", "#colClose", "#addToCol"
    ].join(","))) return "tap";
    return null;
  }
  document.addEventListener("pointerdown", () => { if (soundOn) audio(); }, { passive: true });
  document.addEventListener("click", e => {
    const kind = soundFor(e.target);
    if (kind) playClick(kind);
  }, true);

  /* ---------------- Toast ---------------- */
  let toastT;
  function toast(text, expr = "happy") {
    $("#toastMascot").innerHTML = mascot(expr);
    $("#toastText").textContent = text;
    const t = $("#toast"); t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2200);
  }

  /* ---------------- Helpers ---------------- */
  const TASTES = [
    ["sweet", "Sweet", "#F8AE88"], ["spicy", "Spicy", "#FF6B4A"], ["sour", "Sour", "#B8D94A"],
    ["salty", "Salty", "#52A8FE"], ["bitter", "Bitter", "#9B7A5B"], ["mild", "Mild", "#7BD3FE"]
  ];
  const DIET = { veg: "🟢 Vegetarian", egg: "🟡 Veg, has egg", both: "🟢🔴 Veg & non-veg", eggboth: "🟡🔴 Egg & non-veg", nonveg: "🔴 Non-veg" };
  /* Quiz diet rule: strict veg -> only "veg"; eggs ok -> "veg" + "egg"; anything -> all. */
  const DIET_OK = { veg: ["veg"], egg: ["veg", "egg"], any: null };
  const topTastes = d => TASTES.filter(([k]) => d.taste[k] >= 3).sort((a, b) => d.taste[b[0]] - d.taste[a[0]]).slice(0, 2).map(t => t[1]);
  const stars = n => "★★★★★".slice(0, Math.round(n)) + "☆☆☆☆☆".slice(0, 5 - Math.round(n));
  const heartSVG = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" stroke="#141A33" stroke-width="2.2" stroke-linejoin="round"/></svg>`;
  const arrowSVG = (left) => `<svg class="arr${left ? " arr-l" : ""}" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15"/><path d="M13 6l6 6-6 6"/></svg>`;
  const checkSVG = `<svg class="arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>`;
  const isLiked = id => state.liked.includes(id);
  const isTried = id => state.tried.includes(id);
  function hl(text, q) {
    if (!q) return esc(text);
    const i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + "<mark>" + esc(text.slice(i, i + q.length)) + "</mark>" + esc(text.slice(i + q.length));
  }

  /* Photo with gentle fade-in; falls back to the emoji if the file can't load. */
  function photo(d, eager, big) {
    if (!d.photo) return `<span class="emoji-fb" style="opacity:1">${d.emoji}</span>`;
    return `<span class="emoji-fb">${d.emoji}</span><img class="photo" src="${big ? d.photo.src : (d.photo.thumb || d.photo.src)}" alt="Photo of ${esc(d.name)}" ${eager ? "" : 'loading="lazy"'} decoding="async"
      onload="this.classList.add('loaded')" onerror="this.parentNode.classList.add('noimg');this.remove()">`;
  }
  function credit(d) {
    const p = d.photo; if (!p) return "";
    const lic = p.licenseUrl ? `<a href="${esc(p.licenseUrl)}" target="_blank" rel="noopener">${esc(p.license)}</a>` : esc(p.license);
    return `<p class="credit">Photo: <a href="${esc(p.source)}" target="_blank" rel="noopener">${esc(p.author)}</a> / ${lic} · Wikimedia Commons</p>`;
  }

  function cardHTML(d, i, q, extra) {
    const tt = topTastes(d);
    const dietLab = ({ veg: "VEG", egg: "EGG", both: "VEG & NON-VEG", eggboth: "EGG & NON-VEG", nonveg: "NON-VEG" })[d.diet] || "";
    const dietCls = (d.diet === "veg" || d.diet === "egg") ? "veg" : (d.diet === "nonveg" ? "hot" : "");
    const spicy = (d.taste && (d.taste.spicy || 0) >= 3);
    const rate = d.reviews && d.reviews.rating ? d.reviews.rating : null;
    const rcount = d.reviews && (d.reviews.count || (d.reviews.samples && d.reviews.samples.length));
    const foot = rate ? `<div class="card-foot"><span class="rate-pill"><span class="star">★</span> ${rate.toFixed(1)}</span>${rcount ? `<span class="rate-count">${rcount >= 1000 ? (rcount/1000).toFixed(1).replace(/\.0$/,"") + "k" : rcount}</span>` : ""}</div>` : "";
    return `<article class="card" data-id="${d.id}" tabindex="0" role="button" aria-label="Open ${esc(d.name)}" style="animation-delay:${Math.min(i, 12) * 35}ms">
      <div class="thumb ph" style="background:${d.color}">${photo(d)}</div>
      ${isTried(d.id) ? `<span class="tried-badge">✓ Tried</span>` : ""}
      <button class="heart ${isLiked(d.id) ? "on" : ""}" data-like="${d.id}" aria-pressed="${isLiked(d.id)}" aria-label="Save ${esc(d.name)}">${heartSVG}</button>
      <div class="cuisine">${esc(d.cuisine)}</div>
      ${popularIds.has(d.id) && (d.diet === "veg" || d.diet === "egg") ? `<div class="badge-good">VEG PICK</div>` : popularIds.has(d.id) ? `<div class="badge-good">POPULAR</div>` : ""}
      <h4>${hl(d.name, q)}</h4>
      <div class="card-meta">
        ${dietLab ? `<span class="meta-pill ${dietCls}">${dietLab}</span>` : ""}
        ${spicy ? `<span class="meta-pill hot">SPICY</span>` : ""}
      </div>
      <div class="mini-taste">${(tt.length ? tt : ["Mild"]).map(t => `<span class="tchip">${t}</span>`).join("")}</div>
      ${foot}${extra || ""}
    </article>`;
  }

  /* ---------------- Home ---------------- */
  let cat = "all", vegOnly = false, query = "";
  const tips = [
    "Hi, I'm <b>Bae</b>! 👋 Seen a dish name you don't know? Search it and I'll explain.",
    "Tap any dish to see its <b>taste</b>, <b>ingredients</b> and <b>how to eat it</b>.",
    "Search by taste or diet too. Try <b>spicy veg</b> or <b>sweet drinks</b>.",
    "Can't choose? Try the <b>Help me choose</b> quiz, or tap <b>🎲 Random</b>.",
    "Tap ♥ to save dishes you want to try next time.",
    "In Saved, <b>press and hold</b> a dish to put it in a collection.",
    "Tried something new? Tap <b>I tried it</b> on its page to keep count.",
    "Open a dish and tap <b>Food ID card</b> to make a card you can share.",
    "New phone? <b>Export a backup</b> from your Profile."
  ];
  let tipI = 0;
  function sayHome(html, expr = "happy", anim) {
    const b = $("#homeBubble");
    b.classList.add("swap");
    setTimeout(() => { b.innerHTML = html; b.classList.remove("swap"); }, 180);
    setMascot($("#homeMascot"), expr, anim);
  }
  function nextTip() {
    tipI = (tipI + 1) % (tips.length + 1);
    if (tipI === tips.length) { const d = DISHES[Math.floor(Math.random() * DISHES.length)]; loadDetail(d.cat).then(() => sayHome(`${d.emoji} <b>${esc(d.name)}:</b> ${esc(d.tip)}`, "wink", "pop")).catch(() => sayHome(tips[0], "happy", "pop")); }
    else sayHome(tips[tipI], tipI % 2 ? "wink" : "happy", "pop");
  }

  function renderChips() {
    $("#chips").innerHTML = CATS.map(c => `<button class="chip ${c.id === cat ? "on" : ""}" data-cat="${c.id}" role="tab" aria-selected="${c.id === cat}">${c.emoji} ${c.label}</button>`).join("")
      + `<button class="chip veg ${vegOnly ? "on" : ""}" data-veg="1" aria-pressed="${vegOnly}">🟢 Veg-friendly</button>`;
  }
  /* ---------------- Smart search ----------------
     Words are normalised (case, accents, plurals, filler like "food"/"dishes").
     Every remaining word must match something: a diet label, a taste, a cuisine/region,
     a category/type, or a word (prefix) in the dish's name/cuisine/keywords. */
  const norm = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const FILLER = new Set("food foods dish dishes recipe recipes cuisine cuisines item items style the a an of and with in from for me show some any all list best popular famous good type types kind kinds".split(" "));
  /* Diet words match the diet label, not text ("veg" must not hit "non-veg" or "vegetables"). */
  const DIET_WORDS = {
    veg: ["veg", "both"], vegetarian: ["veg", "both"], veggie: ["veg", "both"], vegan: ["veg", "both"],
    eggetarian: ["veg", "egg", "both", "eggboth"],
    nonveg: ["nonveg", "both", "eggboth"], meat: ["nonveg", "both", "eggboth"]
  };
  const TASTE_WORDS = { spicy: "spicy", hot: "spicy", sweet: "sweet", sour: "sour", tangy: "sour", salty: "salty", bitter: "bitter", mild: "mild" };
  const rx = s => new RegExp(s, "i");
  const isCat = (...ids) => d => ids.includes(d.cat);
  const cu = re => d => re.test(d.cuisine);
  const or = (...fs) => d => fs.some(f => f(d));
  const IND = /indian|india|punjab|gujarat|kerala|tamil|bengal|odia|mughlai|hyderabad|rajasthan|maharasht|mumbai|kolkata|parsi|karnataka|andhra|telangana|goan|kashmir|udupi|mangalore|malabar|chettinad|awadhi|delhi|surat|indori|kutchi/i;
  const SOUTH_IND = /south indian|kerala|tamil|karnataka|andhra|telangana|udupi|mangalore|malabar|chettinad|hyderabad|tulu/i;
  /* Concepts: label shown in the count, primary = cuisine field starts with it (ranked first). */
  const CONCEPTS = {
    chinese: { label: "Chinese", primary: /^(chinese|cantonese|sichuan|beijing|hong kong|taiwanese|shanghai)/i,
      f: or(cu(/chinese|cantonese|sichuan|szechuan|taiwan|hong kong|macau|hokkien|teochew|hakka|fujian|shanghai|beijing|hui muslim|uyghur|dim sum|chifa/i), d => d.cat === "chinese" && !/tibet|nepal|bhutan|mongol|himalaya|newar/i.test(d.cuisine)) },
    indian: { label: "Indian", primary: IND, f: or(isCat("indian-street", "south-indian", "indian-mains", "indian-sweets"), cu(IND)) },
    "south indian": { label: "South Indian", primary: SOUTH_IND, f: or(isCat("south-indian"), cu(SOUTH_IND)) },
    "north indian": { label: "North Indian", primary: /north indian|punjab|mughlai/i, f: cu(/north indian|punjab|mughlai|delhi|rajasthan|kashmir|awadhi|lucknow|indori/i) },
    japanese: { label: "Japanese", primary: /^japan/i, f: cu(/japan|okinawa/i) },
    korean: { label: "Korean", primary: /^korean/i, f: cu(/korea/i) },
    thai: { label: "Thai", primary: /^thai/i, f: cu(/thai|isan/i) },
    vietnamese: { label: "Vietnamese", primary: /^vietnam/i, f: cu(/vietnam/i) },
    italian: { label: "Italian", primary: /^italian/i, f: or(isCat("italian"), cu(/italian|sicil|neapolitan|roman \(|venetian|tuscan|sardinian/i)) },
    mexican: { label: "Mexican", primary: /^mexican/i, f: or(isCat("mexican"), cu(/mexic|tex mex|tex-mex|yucat|oaxac/i)) },
    french: { label: "French", primary: /^french/i, f: cu(/french|breton|provenc|alsatian|lyonnais|parisian/i) },
    spanish: { label: "Spanish", primary: /^spanish/i, f: cu(/spanish|spain|catalan|basque|andalus|galician|valencian/i) },
    american: { label: "American", primary: /^american/i, f: cu(/american|cajun|creole|tex-mex|hawaiian|new england|southern/i) },
    british: { label: "British", primary: /^(british|english)/i, f: cu(/british|english|scottish|welsh|cornish|cornwall/i) },
    "middle eastern": { label: "Middle Eastern", primary: /middle eastern|levantine|lebanese/i, f: or(isCat("mideast"), cu(/middle eastern|levant|lebanese|syrian|palestin|jordan|iraqi|persian|iranian|arab|gulf|yemen|israeli/i)) },
    african: { label: "African", primary: /african/i, f: or(isCat("african"), cu(/african/i)) },
    european: { label: "European", primary: /european/i, f: isCat("european", "italian") },
    asian: { label: "Asian", primary: /^(chinese|japanese|korean|thai|vietnamese|indian)/i, f: isCat("chinese", "japan-korea", "seasia", "indian-street", "south-indian", "indian-mains", "indian-sweets") },
    "southeast asian": { label: "Southeast Asian", primary: /^(thai|vietnam|indonesia|malay|filipino|singapor|burmese)/i, f: isCat("seasia") },
    persian: { label: "Persian", primary: /^(persian|iranian)/i, f: cu(/persian|iranian/i) },
    "street food": { label: "street food", primary: /street/i, f: d => d.cat === "indian-street" || /street/i.test(d.cuisine) || hayOf(d).includes(" street") }
  };
  const ALIAS = { china: "chinese", india: "indian", desi: "indian", japan: "japanese", korea: "korean", thailand: "thai", vietnam: "vietnamese",
    italy: "italian", mexico: "mexican", france: "french", spain: "spanish", usa: "american", america: "american", uk: "british", england: "british", english: "british",
    mideast: "middle eastern", arabic: "middle eastern", arab: "middle eastern", africa: "african", europe: "european", asia: "asian", iranian: "persian", iran: "persian" };
  const TYPES = { sweet: ["sweet", "Sweets"], dessert: ["sweet", "Desserts"], mithai: ["sweet", "Sweets"], snack: ["snack", "Snacks"], drink: ["drink", "Drinks"], beverage: ["drink", "Drinks"], meal: ["meal", "Meals"], main: ["meal", "Mains"] };
  /* Plural/stem: "foods"->"food", "noodles"->"noodle", "curries"->"curry", "dishes"->"dish". */
  function stem(w) {
    if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
    if (w.length > 4 && /(ches|shes|xes|sses)$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
    return w;
  }
  const HAY = {};
  function hayOf(d) {
    if (HAY[d.id]) return HAY[d.id];
    const c = CATS.find(x => x.id === d.cat);
    const diet = { veg: "", egg: "egg", both: "", eggboth: "egg", nonveg: "" }[d.diet];
    const base = " " + norm([d.name, d.id.replace(/-/g, " "), d.cuisine, c ? c.label : "", d.type, diet].join(" ")) + " ";
    const kw = window.DishcoverSearch && window.DishcoverSearch[d.id];
    if (!kw) return base; // keywords not loaded yet
    return (HAY[d.id] = base + norm(kw) + " ");
  }
  const nameOf = d => d._n || (d._n = " " + norm(d.name) + " ");
  let VOCAB = null;
  function vocab() {
    if (VOCAB && window.DishcoverSearch) return VOCAB;
    const m = new Map(); DISHES.forEach(d => hayOf(d).split(" ").forEach(w => w.length > 3 && m.set(w, (m.get(w) || 0) + 1)));
    Object.keys(CONCEPTS).concat(Object.keys(ALIAS), Object.keys(TASTE_WORDS), Object.keys(TYPES), Object.keys(DIET_WORDS)).forEach(w => !w.includes(" ") && m.set(w, (m.get(w) || 0) + 1000));
    return (VOCAB = m);
  }
  function edit1or2(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return false;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); best = Math.min(best, cur[j]); }
      if (best > max) return false; prev = cur;
    }
    return prev[b.length] <= max;
  }
  /* Turn a query into a list of terms, each {kind, test(d), weight(d), label}. */
  function parseQuery(q) {
    let s = " " + norm(q.replace(/\bnon[\s-]*veg(etarian)?\b/gi, "nonveg")) + " ";
    const terms = [], fixed = [];
    // multi-word concepts first
    Object.keys(CONCEPTS).filter(k => k.includes(" ")).forEach(k => {
      const re = new RegExp(" " + k.replace(" ", " ") + "(s|es)? ");
      if (re.test(s)) { s = s.replace(re, " "); terms.push(conceptTerm(k)); }
    });
    s.split(" ").filter(Boolean).forEach(raw => {
      if (FILLER.has(raw)) return;
      const w = raw, st = stem(raw);
      if (FILLER.has(st)) return;
      const t = termFor(w, st); if (t) return terms.push(t);
      // typo fallback: nothing in any dish starts with this word
      const fx = fixTypo(st);
      if (fx) { fixed.push([raw, fx]); terms.push(termFor(fx, stem(fx)) || wordTerm(fx)); }
      else terms.push(wordTerm(st));
    });
    return { terms, fixed };
  }
  function conceptTerm(k) { const c = CONCEPTS[k]; return { kind: "cuisine", label: c.label, test: c.f, weight: d => (c.primary.test(d.cuisine) ? 6 : 3) }; }
  function termFor(w, st) {
    if (DIET_WORDS[w] || DIET_WORDS[st]) { const ok = DIET_WORDS[w] || DIET_WORDS[st]; return { kind: "diet", label: w === "meat" || st === "nonveg" ? "non-veg" : "veg", test: d => ok.includes(d.diet), weight: () => 0 }; }
    let ck = CONCEPTS[w] ? w : CONCEPTS[st] ? st : ALIAS[w] || ALIAS[st];
    if (!ck && w.length >= 4) { // partial word: "chin", "japanes", "ital" -> the cuisine it starts
      const hits = Object.keys(CONCEPTS).filter(k => !k.includes(" ") && k.startsWith(w));
      if (hits.length === 1) ck = hits[0];
    }
    if (ck) return conceptTerm(ck);
    if (TYPES[st] && !(st === "sweet" && w === "sweet")) { const [ty, label] = TYPES[st]; return { kind: "type", label, test: d => d.type === ty || (ty === "sweet" && d.cat === "indian-sweets") || (ty === "drink" && d.cat === "drinks"), weight: () => 1 }; }
    if (TASTE_WORDS[w]) { const k = TASTE_WORDS[w]; return { kind: "taste", label: w, test: d => d.taste[k] >= 3 || (k === "sweet" && d.type === "sweet"), weight: d => d.taste[k] }; }
    return null;
  }
  function wordTerm(w) {
    const p = " " + w;
    return { kind: "word", label: w, w,
      test: d => hayOf(d).includes(p) || (w.length >= 4 && nameOf(d).includes(w)),
      weight: d => (nameOf(d).includes(p) ? (nameOf(d).startsWith(p) ? 14 : 10) : nameOf(d).includes(w) ? 7 : (" " + norm(d.cuisine)).includes(p) ? 5 : 0) };
  }
  function fixTypo(w) {
    if (w.length < 4 || DISHES.some(d => hayOf(d).includes(" " + w) || nameOf(d).includes(w))) return null;
    const max = w.length >= 7 ? 2 : 1; let best = null, bestN = 0;
    for (const [v, n] of vocab()) if (n > bestN && v[0] === w[0] && edit1or2(w, v, max)) { best = v; bestN = n; }
    return best;
  }
  const POPULAR = 274; // Batches 0-1 (the best-known dishes) come first within a tier
  const idx = Object.fromEntries(DISHES.map((d, i) => [d.id, i]));
  function search(q, pool) {
    const { terms, fixed } = parseQuery(q);
    if (!terms.length) return { list: pool.slice(), terms, fixed };
    const scored = [];
    for (const d of pool) {
      let ok = true, sc = 0;
      for (const t of terms) { if (!t.test(d)) { ok = false; break; } sc += t.weight(d); }
      if (ok) scored.push([sc, d]);
    }
    scored.sort((a, b) => b[0] - a[0] || rank(a[1], b[1]));
    return { list: scored.map(x => x[1]), terms, fixed };
  }
  function rank(a, b) {
    const pa = idx[a.id] < POPULAR, pb = idx[b.id] < POPULAR;
    if (pa !== pb) return pa ? -1 : 1;
    return pa ? idx[a.id] - idx[b.id] : a.name.localeCompare(b.name);
  }
  function resultLabel(n, terms) {
    const adj = terms.filter(t => t.kind === "taste" || t.kind === "diet").map(t => t.label);
    const cuis = terms.filter(t => t.kind === "cuisine").map(t => t.label);
    const ty = terms.find(t => t.kind === "type");
    const words = terms.filter(t => t.kind === "word");
    if (!cuis.length && !ty && !adj.length) return null;
    const noun = ty ? (n === 1 ? ty.label.replace(/s$/, "").toLowerCase() : ty.label.toLowerCase()) : (n === 1 ? "dish" : "dishes");
    const sf = cuis.includes("street food");
    return `${n} ${[...adj, ...cuis.filter(c => c !== "street food")].join(" ")}${sf ? " street-food" : ""} ${noun}${words.length ? " with “" + words.map(w => w.label).join(" ") + "”" : ""}`.replace(/\s+/g, " ");
  }
  /* Keyword file loads after first paint (or on first search), then re-runs any active search. */
  let searchReq = false;
  function loadSearch() {
    if (searchReq) return; searchReq = true;
    window.DishcoverSearchReady = () => { if (query.trim()) renderGrid(true); };
    const s = document.createElement("script"); s.src = "data/search.js"; s.async = true;
    s.onerror = () => { searchReq = false; s.remove(); };
    document.head.appendChild(s);
  }
  /* Fresh order every day: same mix all day, new mix tomorrow. Well-known dishes stay frequent near the top. */
  function dayKey() { const t = new Date(); return t.getFullYear() * 10000 + (t.getMonth() + 1) * 100 + t.getDate(); }
  function seeded(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function shuffled(arr, rnd) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function dailyMix(pool) {
    const rnd = seeded(dayKey());
    const pop = shuffled(pool.filter(d => idx[d.id] < POPULAR), rnd), rest = shuffled(pool.filter(d => idx[d.id] >= POPULAR), rnd);
    const out = []; let i = 0, j = 0;
    while (i < pop.length || j < rest.length) { if (i < pop.length) out.push(pop[i++]); if (j < rest.length) out.push(rest[j++]); }
    return out;
  }
  /* Dish of the Day: one dish per local day from the same day seed; never the grid's first card. Fact comes from the dish's own detail text. */
  let dotdId = null;
  function dotdPick(avoid) {
    const rnd = seeded(dayKey() * 31 + 7);
    const pool = DISHES.filter(d => !d.side && d.photo);
    const order = shuffled(pool.length ? pool : DISHES, rnd);
    return order.find(d => d.id !== avoid) || order[0];
  }
  function dotdFact(d) {
    const sents = String(d.what || "").split(/(?<=[.!?])\s+(?=[A-Z"“'(])/).map(x => x.trim()).filter(Boolean);
    const extra = sents.slice(1).join(" ");
    if (extra.length >= 40 && extra.length <= 220) return ["Fun fact", extra];
    if (d.tip) return ["Bae's tip", d.tip];
    if (sents[0]) return ["Did you know?", sents[0]];
    return null;
  }
  function dotdFill(d) {
    const b = $("#dotdFact"); if (!b || dotdId !== d.id) return;
    const f = dotdFact(d);
    b.innerHTML = f ? `<b>${f[0]}:</b> ${esc(f[1])}` : `Tap to see what's in it and how to eat it! 🍽️`;
  }
  function renderDotd(hide, avoid) {
    const w = $("#dotd"); if (!w) return;
    if (hide) { w.hidden = true; return; }
    w.hidden = false;
    const d = dotdPick(avoid);
    if (dotdId === d.id && w.firstChild) return;
    dotdId = d.id;
    w.innerHTML = `<article class="dotd" data-id="${d.id}" tabindex="0" role="button" aria-label="Dish of the day: ${esc(d.name)}. Open it">
      <div class="dotd-photo ph" style="background:${d.color}">${photo(d, true, true)}</div>
      <div class="dotd-head"><span class="dotd-tag">⭐ Dish of the Day</span><h3>${esc(d.name)}</h3><span class="cuisine">${esc(d.cuisine)}</span></div>
      <span class="dotd-go" aria-hidden="true">→</span>
      <div class="dotd-bae"><div class="mascot mini">${mascot("wow")}</div><p class="dotd-bubble" id="dotdFact">Bae is looking it up… 🔍</p></div>
    </article>`;
    if (d.what || d.tip) dotdFill(d);
    else loadDetail(d.cat).then(() => dotdFill(d)).catch(() => dotdFill(d));
  }
  const PAGE = 40; let shown = PAGE, lastList = [], lastQ = "";
  function renderGrid(quiet, more) {
    if (more) {
      const from = shown; shown += PAGE;
      $("#grid").insertAdjacentHTML("beforeend", lastList.slice(from, shown).map((d, i) => cardHTML(d, i, lastQ)).join(""));
      return renderMore();
    }
    shown = PAGE;
    const q = query.trim();
    const pool = DISHES.filter(d => (cat === "all" || d.cat === cat) && (!vegOnly || ["veg", "egg", "both"].includes(d.diet)));
    const res = q ? search(q, pool) : { list: dailyMix(pool), terms: [], fixed: [] };
    const list = res.list;
    renderDotd(!!q, list[0] && list[0].id);
    const c = CATS.find(x => x.id === cat);
    const lab = q && resultLabel(list.length, res.terms);
    $("#listTitle").textContent = q ? (lab || `Results for “${q}”`) : (cat === "all" ? "All dishes" : c.label);
    $("#count").textContent = `${list.length} dish${list.length === 1 ? "" : "es"}${res.fixed.length ? " · showing “" + res.fixed.map(f => f[1]).join(" ") + "”" : ""}`;
    const hq = (res.terms.find(t => t.kind === "word") || {}).w || "";
    const g = $("#grid"); g.classList.toggle("quiet", !!quiet);
    lastList = list; lastQ = hq;
    g.innerHTML = list.length ? list.slice(0, shown).map((d, i) => cardHTML(d, i, hq)).join("")
      : `<div class="empty" style="grid-column:1/-1"><div class="mascot" id="emptyMascot">${mascot("thinking")}</div><p><b>Hmm, I don't know “${esc(q)}” yet.</b><br>Try another spelling, or a word like “spicy”, “coffee” or “noodles”.</p></div>`;
    $("#hint").textContent = q ? (list.length ? `Bae found ${list.length} match${list.length === 1 ? "" : "es"} ✨` : "") : "";
    renderMore();
  }
  function renderMore() {
    const left = lastList.length - shown, w = $("#moreWrap");
    w.innerHTML = left > 0 ? `<button class="pill-btn more-btn" id="moreBtn">Show more <span class="muted">(${left} more)</span></button>` : "";
  }
  let searchT;
  function onSearch(e) {
    query = e.target.value; loadSearch();
    $("#clearSearch").classList.toggle("show", !!query);
    clearTimeout(searchT);
    searchT = setTimeout(() => {
      renderGrid(true);
      if (query.trim()) sayHome(`Looking for <b>“${esc(query.trim())}”</b>… 🔍`, "thinking");
      else sayHome(tips[0], "happy");
    }, 120);
  }

  /* ---------------- Detail sheet ---------------- */
  let currentId = null, stepIdx = 0, reviewStars = 0;
  let openReq = 0;
  /* Shareable food ID card. Drawn on a canvas so we don't ship an image per dish. */
  const DIET_TAG = { veg: "Veg", egg: "Egg", both: "Veg & non-veg", eggboth: "Egg & non-veg", nonveg: "Non-veg" };
  const TYPE_TAG = { snack: "Snack", sweet: "Sweet", drink: "Drink" };
  function loadImg(src) {
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error("img")), 4000);
      const show = (url, revoke) => {
        const img = new Image();
        img.onload = () => { clearTimeout(t); if (revoke) URL.revokeObjectURL(url); res(img); };
        img.onerror = () => { clearTimeout(t); if (revoke) URL.revokeObjectURL(url); rej(new Error("img")); };
        img.src = url;
      };
      /* Read the file as a blob so the card canvas can be exported. A direct file image is blocked. */
      try {
        const x = new XMLHttpRequest();
        x.open("GET", src);
        x.responseType = "blob";
        x.onload = () => x.response ? show(URL.createObjectURL(x.response), true) : show(src, false);
        x.onerror = () => show(src, false);
        x.send();
      } catch (e) {
        show(src, false);
      }
    });
  }
  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  function wrapLines(ctx, text, maxW) {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = "";
    words.forEach(w => {
      const next = cur ? cur + " " + w : w;
      if (ctx.measureText(next).width <= maxW) cur = next;
      else {
        if (cur) lines.push(cur);
        cur = w;
      }
    });
    if (cur) lines.push(cur);
    return lines.length ? lines : [""];
  }
  function fitLines(ctx, text, maxW, maxLines, start, min, weight, family) {
    let size = start;
    let lines = [text];
    while (size >= min) {
      ctx.font = `${weight} ${size}px ${family}`;
      lines = wrapLines(ctx, text, maxW);
      if (lines.length <= maxLines && lines.every(l => ctx.measureText(l).width <= maxW + 1)) return { size, lines };
      size -= 2;
    }
    ctx.font = `${weight} ${min}px ${family}`;
    lines = wrapLines(ctx, text, maxW).slice(0, maxLines);
    const last = lines[lines.length - 1] || "";
    let cut = last;
    while (cut.length > 1 && ctx.measureText(cut + "…").width > maxW) cut = cut.slice(0, -1);
    lines[lines.length - 1] = cut.replace(/\s+$/, "") + "…";
    return { size: min, lines };
  }
  function drawCover(ctx, img, x, y, w, h) {
    const ir = img.width / img.height, box = w / h;
    let sx = 0, sy = 0, sw = img.width, sh = img.height;
    if (ir > box) { sw = img.height * box; sx = (img.width - sw) / 2; }
    else { sh = img.width / box; sy = (img.height - sh) / 2; }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }
  async function renderIdCard(d) {
    const W = 1200, H = 720;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#EAF1FF";
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.shadowColor = "rgba(16,24,64,.16)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    roundRect(ctx, 36, 32, 1128, 656, 40);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.restore();

    const photoX = 68, photoY = 64, photoW = 470, photoH = 592;
    ctx.save();
    roundRect(ctx, photoX, photoY, photoW, photoH, 28);
    ctx.clip();
    ctx.fillStyle = d.color || "#EAF1FF";
    ctx.fillRect(photoX, photoY, photoW, photoH);
    let pic = null;
    if (d.photo && d.photo.src) pic = await loadImg(d.photo.src).catch(() => null);
    if (pic) drawCover(ctx, pic, photoX, photoY, photoW, photoH);
    else {
      ctx.font = "180px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(d.emoji || "🍽️", photoX + photoW / 2, photoY + photoH / 2 + 8);
    }
    ctx.restore();
    ctx.save();
    roundRect(ctx, photoX, photoY, photoW, photoH, 28);
    ctx.strokeStyle = "#ECEEF3";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    const right = 1110;
    const textX = photoX + photoW + 40;
    const textW = right - textX;
    let logo = null;
    try { logo = await loadImg("mascot/bae-128.png"); } catch (e) { logo = await loadImg("mascot/icon-192.png").catch(() => null); }
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#141A33";
    ctx.font = '700 32px Comfortaa, sans-serif';
    const brand = "Dishcover";
    const brandW = ctx.measureText(brand).width;
    const logoS = 64;
    const brandX = right - brandW;
    if (logo) {
      const lx = brandX - 14 - logoS;
      ctx.save();
      ctx.beginPath();
      ctx.arc(lx + logoS / 2, 108, logoS / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(logo, lx, 108 - logoS / 2, logoS, logoS);
      ctx.restore();
    }
    ctx.textAlign = "left";
    ctx.fillText(brand, brandX, 110);

    const nameFit = fitLines(ctx, d.name, textW, 3, 64, 34, 700, '"Plus Jakarta Sans", sans-serif');
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#141A33";
    ctx.font = `700 ${nameFit.size}px "Plus Jakarta Sans", sans-serif`;
    let y = 188;
    nameFit.lines.forEach(line => {
      ctx.fillText(line, textX, y);
      y += nameFit.size + 8;
    });
    y += 18;
    const tags = [];
    if (d.cuisine) tags.push(d.cuisine);
    if (DIET_TAG[d.diet]) tags.push(DIET_TAG[d.diet]);
    if (TYPE_TAG[d.type]) tags.push(TYPE_TAG[d.type]);
    topTastes(d).forEach(t => { if (tags.indexOf(t) < 0) tags.push(t); });
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    const gap = 10, padX = 16, pillH = 44;
    let cx = textX;
    tags.forEach(tag => {
      let label = tag;
      while (label.length > 1 && ctx.measureText(label).width + padX * 2 > textW) label = label.slice(0, -1);
      if (label !== tag) label = label.replace(/\s+$/, "") + "…";
      const pillW = Math.min(textW, ctx.measureText(label).width + padX * 2);
      if (cx > textX && cx + pillW > textX + textW) { cx = textX; y += pillH + gap; }
      roundRect(ctx, cx, y, pillW, pillH, 22);
      ctx.fillStyle = "#EAF1FF";
      ctx.fill();
      ctx.fillStyle = "#141A33";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, cx + padX, y + pillH / 2 + 1);
      cx += pillW + gap;
    });
    if (tags.length) y += pillH;
    let sticker = null;
    try { sticker = await loadImg("mascot/buy-me-food.png"); } catch (e) { sticker = null; }
    if (sticker) {
      const top = y + 12;
      const bottom = 656;
      const availH = bottom - top;
      const availW = textW;
      if (availH >= 110 && availW >= 110) {
        const aspect = sticker.width / sticker.height;
        let sw = Math.min(availW, 380);
        let sh = sw / aspect;
        if (sh > availH) { sh = availH; sw = sh * aspect; }
        ctx.drawImage(sticker, right - sw, bottom - sh, sw, sh);
      }
    }
    if (y < 590) {
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#5F6478";
      ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText("Food ID card", textX, 630);
    }
    return await new Promise(res => c.toBlob(res, "image/png"));
  }
  function blobToDataUrl(blob) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.readAsDataURL(blob);
    });
  }
  function cardFileName(d) {
    const slug = String(d.id || "dish").replace(/[^a-z0-9-]+/gi, "").slice(0, 48) || "dish";
    return "food-id-card-" + slug + ".png";
  }
  let sharingCard = false;
  async function shareDishCard(d) {
    if (sharingCard) return;
    sharingCard = true;
    try {
      if (document.fonts && document.fonts.load) {
        await Promise.race([
          Promise.all([
            document.fonts.load('700 64px "Plus Jakarta Sans"'),
            document.fonts.load('600 28px "Plus Jakarta Sans"'),
            document.fonts.load('700 32px Comfortaa')
          ]),
          new Promise(res => setTimeout(res, 250))
        ]);
      }
      const blob = await renderIdCard(d);
      if (!blob) throw new Error("png");
      const name = cardFileName(d);
      const title = "Food ID card";
      if (window.DishcoverAndroid && window.DishcoverAndroid.shareCardBegin) {
        const dataUrl = await blobToDataUrl(blob);
        const bridge = window.DishcoverAndroid;
        bridge.shareCardBegin();
        for (let i = 0; i < dataUrl.length; i += 180000) bridge.shareCardChunk(dataUrl.slice(i, i + 180000));
        bridge.shareCardFinish(name, title, d.name);
        return;
      }
      const file = new File([blob], name, { type: "image/png" });
      if (navigator.share) {
        try {
          await navigator.share({ files: [file], title, text: d.name + " · " + title });
          return;
        } catch (e) {
          if (e && e.name === "AbortError") return;
        }
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast("Food ID card saved", "happy");
    } catch (e) {
      toast("Couldn't make that card", "thinking");
    } finally {
      sharingCard = false;
    }
  }

  function openDish(id) {
    const d = byId[id]; if (!d) return Promise.resolve();
    if (!d.steps) {
      const req = ++openReq;
      return loadDetail(d.cat).then(() => { if (req === openReq) return openDish(id); })
        .catch(() => toast("Couldn't load that dish — please try again.", "thinking"));
    }
    openReq++;
    currentId = id; stepIdx = 0; reviewStars = 0;
    reportAdScreen();
    const mine = state.reviews[id] || [];
    const sc = $("#sheetScroll");
    sc.innerHTML = `
      <div class="sheet-head">
        <button class="icon-btn" id="closeSheet" aria-label="Close">✕</button>
        <button class="icon-btn ${isLiked(id) ? "on" : ""}" id="sheetLike" aria-pressed="${isLiked(id)}" aria-label="Save dish">${heartSVG}</button>
      </div>
      <div class="d-hero ph" style="background:${d.color}">${photo(d, true, true)}
        <div class="tag">${esc(d.cuisine)}</div><div class="tag diet">${DIET[d.diet]}</div></div>
      ${credit(d)}
      <h2 class="d-name">${esc(d.name)}</h2>
      <button class="share-card" id="shareCard" type="button">Food ID card<span class="share-hint"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/></svg>Share</span></button>
      <button class="share-card col-add" id="addToCol" type="button">${colsWith(id).length ? "📁 In " + colsWith(id).length + (colsWith(id).length === 1 ? " collection" : " collections") : "📁 Add to collection"}</button>

      <div class="box"><h3>🍽️ What is it?</h3><p>${esc(d.what)}</p></div>

      <div class="box"><h3>🧺 Main ingredients</h3><div class="tags">${d.ingredients.map(x => `<span class="tag2">${esc(x)}</span>`).join("")}</div></div>

      <div class="box"><h3>👅 Taste profile</h3>
        ${TASTES.map(([k, l, c]) => `<div class="meter"><span>${l}</span><div class="bar"><i data-w="${d.taste[k] * 20}" style="background:${c}"></i></div><em>${d.taste[k]}/5</em></div>`).join("")}
        <h3 style="margin-top:14px">🤌 Texture</h3><div class="tags">${d.texture.map(x => `<span class="tag2 y">${esc(x)}</span>`).join("")}</div>
      </div>

      <div class="box" id="howto"><h3>👣 How to eat it <span class="muted swipe-hint">swipe ${arrowSVG()}</span></h3>
        <div class="steps" id="steps">${d.steps.map((s, i) => `<div class="step ${i === 0 ? "cur" : ""}"><span class="num">STEP ${i + 1} OF ${d.steps.length}</span><span class="ico">${s.icon}</span><p>${esc(s.text)}</p></div>`).join("")}</div>
        <div class="step-nav"><div class="dots" id="dots">${d.steps.map((_, i) => `<b class="${i === 0 ? "on" : ""}"></b>`).join("")}</div>
          <div class="nav-btns"><button class="round" id="prevStep" aria-label="Previous step" disabled>${arrowSVG(true)}</button><button class="round dark" id="nextStep" aria-label="Next step">${arrowSVG()}</button></div></div>
      </div>

      <div class="box"><h3>💡 Bae's tip</h3><p>${esc(d.tip)}</p></div>

      ${d.reviews && d.reviews.rating ? `<div class="box" id="reviewsBox"><h3>💬 Reviews</h3>
        <div class="rating-row"><span class="big-rate">${d.reviews.rating.toFixed(1)}</span><div><span class="rate-pill"><span class="star">★</span> ${d.reviews.rating.toFixed(1)}</span></div></div>
        <p>${esc(d.reviews.summary)}</p>
        <div class="pc"><div><b>👍 People love</b>${d.reviews.loved.map(esc).join("<br>")}</div><div><b>⚠️ Watch out</b>${d.reviews.watch.map(esc).join("<br>")}</div></div>
      </div>` : ""}

      <div class="box"><h3>🎯 Good for people who like</h3><div class="tags">${d.goodFor.map(x => `<span class="tag2 y">${esc(x)}</span>`).join("")}</div></div>
      <div class="box"><h3>🧭 Similar dishes</h3><div class="alt" id="similar">${similar(d).map(s => `<button data-open="${s.id}"><span class="mini-ph ph" style="background:${s.color}">${photo(s)}</span>${esc(s.name)}</button>`).join("")}</div></div>
    `;
    renderActions();
    sc.scrollTop = 0;
    $("#scrim").classList.add("show");
    $("#sheet").classList.add("show");
    $("#phone").classList.add("sheet-open");
    setTimeout(() => $$(".bar i", sc).forEach(b => (b.style.width = b.dataset.w + "%")), 260);
    bindSheet(d);
  }
  function similar(d) {
    const dist = o => TASTES.reduce((s, [k]) => s + Math.abs(o.taste[k] - d.taste[k]), 0) + (o.type === d.type ? 0 : 3) + (o.cat === d.cat ? 0 : 1.5);
    return DISHES.filter(o => o.id !== d.id).sort((a, b) => dist(a) - dist(b)).slice(0, 2);
  }
  function reviewHTML(r, mine, i) {
    return `<div class="review"><span class="avatar" style="background:${mine ? "#E6EEFF" : "var(--bg)"}">${esc((r.name || "Y")[0].toUpperCase())}</span>
      <div style="flex:1"><div class="who">${esc(r.name || "You")} <span class="stars" style="font-size:12px">${stars(r.stars)}</span>
      <small class="${mine ? "mine" : ""}">${mine ? "Your review" : "Sample"}</small>${mine ? `<button class="del" data-del="${i}">Delete</button>` : ""}</div>
      <p>${esc(r.text)}</p></div></div>`;
  }
  function renderActions() {
    const tried = isTried(currentId);
    $("#sheetActions").innerHTML = `<button class="cta ${tried ? "done" : ""}" id="triedBtn" aria-pressed="${tried}">${tried ? "✓ I tried it!" : "😋 I tried it"}</button>`;
    $("#triedBtn").onclick = toggleTried;
  }
  function toggleTried() {
    const id = currentId;
    if (isTried(id)) { state.tried = state.tried.filter(x => x !== id); toast("Removed from tried", "thinking"); }
    else {
      state.tried.push(id);
      toast(`Yay! ${state.tried.length}/${DISHES.length} dishes tried 🎉`, "wow");
    }
    save(); renderActions(); refreshCounts();
  }
  function openForm(open) {
    const w = $("#formWrap"); if (!w) return;
    w.classList.toggle("open", open);
    if (open) setTimeout(() => {
      const sc = $("#sheetScroll"), box = $("#reviewsBox");
      sc.scrollTo({ top: sc.scrollTop + box.getBoundingClientRect().bottom - sc.getBoundingClientRect().bottom + 90, behavior: "smooth" });
      $("#revText").focus({ preventScroll: true });
    }, 480);
  }
  function setStars(n) { reviewStars = n; $$("#starPick button").forEach(b => b.classList.toggle("on", +b.dataset.star <= n)); }
  function goStep(i) {
    const steps = $("#steps"); const n = steps.children.length;
    stepIdx = Math.max(0, Math.min(n - 1, i));
    steps.scrollTo({ left: steps.children[stepIdx].offsetLeft - steps.children[0].offsetLeft, behavior: "smooth" });
    updateDots();
  }
  function updateDots() {
    const steps = $("#steps"); if (!steps) return; const n = steps.children.length;
    $$("#dots b").forEach((b, j) => b.classList.toggle("on", j === stepIdx));
    $$(".step", steps).forEach((s, j) => s.classList.toggle("cur", j === stepIdx));
    $("#prevStep").disabled = stepIdx === 0;
    const nx = $("#nextStep");
    nx.innerHTML = stepIdx === n - 1 ? checkSVG : arrowSVG();
    nx.setAttribute("aria-label", stepIdx === n - 1 ? "Done" : "Next step");
  }
  function bindSheet(d) {
    $("#closeSheet").onclick = closeSheet;
    $("#sheetLike").onclick = e => toggleLike(d.id, e.currentTarget);
    $("#shareCard").onclick = () => shareDishCard(d);
    $("#addToCol").onclick = () => openColPicker(d.id);
    const steps = $("#steps"); let st;
    steps.addEventListener("scroll", () => {
      clearTimeout(st);
      st = setTimeout(() => { stepIdx = Math.round(steps.scrollLeft / steps.clientWidth); updateDots(); }, 60);
    }, { passive: true });
    $("#prevStep").onclick = () => goStep(stepIdx - 1);
    $("#nextStep").onclick = () => {
      if (stepIdx >= d.steps.length - 1) { toast("You're ready to eat like a pro! 🙌", "wink"); goStep(0); }
      else goStep(stepIdx + 1);
    };
    $("#similar").onclick = e => { const b = e.target.closest("[data-open]"); if (b) openDish(b.dataset.open); };
  }
  function closeSheet() {
    $("#sheet").classList.remove("show"); $("#scrim").classList.remove("show"); $("#phone").classList.remove("sheet-open");
    currentId = null;
    reportAdScreen();
    adBridge("dishClosed");
    /* Don't rebuild the home list: that replays every card's fade-in and drops "Show more". */
    if (activeTab === "home") return syncTriedBadges();
    refreshViews();
    $$("#screen-saved .grid").forEach(g => g.classList.add("quiet"));
  }
  /* ---------------- Ads (Android app only; does nothing in a browser) ---------------- */
  function adBridge(method, ...args) {
    const a = window.DishcoverAndroid;
    if (a && a[method]) try { a[method](...args); } catch (e) {}
  }
  /* Banner only on the home list: not on a dish page and not while typing a search. */
  function reportAdScreen() {
    adBridge("showBanner", activeTab === "home" && !currentId && document.activeElement !== $("#search"));
  }
  function syncTriedBadges() {
    $$("#grid .card[data-id]").forEach(card => {
      const badge = $(".tried-badge", card), tried = isTried(card.dataset.id);
      if (tried && !badge) $(".thumb", card).insertAdjacentHTML("afterend", `<span class="tried-badge">✓ Tried</span>`);
      else if (!tried && badge) badge.remove();
    });
  }
  // drag-down to close
  (function () {
    let y0 = null, dy = 0; const sheet = $("#sheet");
    const start = e => { if ($("#sheetScroll").scrollTop > 0 && !e.target.closest("#grab")) return; y0 = (e.touches ? e.touches[0] : e).clientY; dy = 0; sheet.style.transition = "none"; };
    const move = e => { if (y0 == null) return; dy = Math.max(0, (e.touches ? e.touches[0] : e).clientY - y0); sheet.style.transform = `translateY(${dy}px)`; };
    const end = () => { if (y0 == null) return; sheet.style.transition = ""; sheet.style.transform = ""; if (dy > 110) closeSheet(); y0 = null; };
    $("#grab").addEventListener("pointerdown", start);
    sheet.addEventListener("touchstart", e => { if (e.target.closest(".sheet-head,#grab")) start(e); }, { passive: true });
    window.addEventListener("pointermove", move); window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("pointerup", end); window.addEventListener("touchend", end);
  })();

  /* ---------------- Like ---------------- */
  const loveLines = ["Ooh, good pick! Saved 💛", "Added to your list! 😋", "Yum! I saved it for you", "Great taste! ♥ Saved"];
  function toggleLike(id, btn) {
    const d = byId[id];
    if (isLiked(id)) {
      const inCols = colsWith(id).length;
      state.liked = state.liked.filter(x => x !== id);
      state.collections.forEach(c => { c.ids = c.ids.filter(x => x !== id); });
      toast(inCols ? `Removed ${d.name} from saved & collections` : `Removed ${d.name}`, "thinking");
      paintColBtn();
    }
    else { state.liked.push(id); toast(loveLines[Math.floor(Math.random() * loveLines.length)], "love"); setMascot($("#homeMascot"), "love", "pop"); }
    save();
    const on = isLiked(id);
    $$(`[data-like="${id}"]`).forEach(b => { b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    if (btn) { btn.classList.toggle("on", on); btn.setAttribute("aria-pressed", on); btn.classList.remove("burst"); void btn.offsetWidth; btn.classList.add("burst"); }
    refreshCounts();
    if (activeTab === "saved") renderSaved();
  }

  /* ---------------- Quiz ---------------- */
  const QUESTIONS = [
    { k: "type", q: "What are you in the mood for?", o: [["drink", "☕", "A drink", "Coffee, tea & more"], ["snack", "🥨", "A light snack", "Something small"], ["meal", "🍜", "A proper meal", "I'm hungry!"], ["sweet", "🍰", "Something sweet", "Dessert time"]] },
    { k: "spice", q: "How do you feel about spice?", o: [["0", "🧊", "No spice, please", "Keep it gentle"], ["1", "🌶️", "A little is nice", "Medium heat"], ["2", "🔥", "Bring the heat!", "The spicier the better"]] },
    { k: "flavour", q: "Which flavour makes you happiest?", o: [["sweet", "🍯", "Sweet", "Sugary & rich"], ["salty", "🧂", "Savoury & salty", "Umami goodness"], ["sour", "🍋", "Tangy & zesty", "Lime, tamarind…"], ["mild", "🥛", "Mild & comforting", "Soft, gentle flavours"]] },
    { k: "diet", q: "Any food preference?", o: [["veg", "🥦", "Vegetarian (no egg)", "Pure veg"], ["egg", "🥚", "Vegetarian + eggs", "Eggs are fine"], ["any", "🍗", "I eat everything", "Non-veg is fine"]] },
    { k: "adv", q: "How adventurous are you feeling?", o: [["1", "🛟", "Play it safe", "Something close to what I know"], ["2", "🧭", "A little new", "Familiar but different"], ["3", "🚀", "Surprise me!", "A totally new experience"]] }
  ];
  let qi = 0, answers = {};
  function renderQuiz() {
    const el = $("#quiz");
    if (qi >= QUESTIONS.length) return renderResult();
    const Q = QUESTIONS[qi];
    const lines = ["Let's find your dish! 🍽️", "Be honest — I won't judge 😄", "Mmm, tell me more…", "Good to know!", "Last one!"];
    el.innerHTML = `<div class="q-progress"><i style="width:${(qi / QUESTIONS.length) * 100}%"></i></div>
      <div class="q-wrap"><div class="mascot">${mascot(qi % 2 ? "thinking" : "happy")}</div><div class="bubble" style="margin-bottom:24px">${lines[qi]}</div></div>
      <div class="muted" style="font-size:13px;font-weight:600;margin-bottom:6px">QUESTION ${qi + 1} OF ${QUESTIONS.length}</div>
      <h2 class="q-title">${Q.q}</h2>
      <div class="options">${Q.o.map(([v, e, t, s], i) => `<button class="opt ${answers[Q.k] === v ? "sel" : ""}" data-v="${v}" style="animation-delay:${i * 60}ms"><span class="e">${e}</span><span>${t}<small>${s}</small></span></button>`).join("")}</div>
      ${qi > 0 ? `<button class="pill-btn q-back" id="qBack">${arrowSVG(true)} Back</button>` : ""}`;
    requestAnimationFrame(() => { const i = $(".q-progress i", el); if (i) i.style.width = ((qi + 0.5) / QUESTIONS.length) * 100 + "%"; });
    $(".options", el).onclick = e => {
      const b = e.target.closest(".opt"); if (!b) return;
      $$(".opt", el).forEach(x => x.classList.remove("sel")); b.classList.add("sel");
      answers[Q.k] = b.dataset.v;
      setTimeout(() => { qi++; renderQuiz(); $("#screen-quiz").scrollTop = 0; }, 320);
    };
    const back = $("#qBack", el); if (back) back.onclick = () => { qi--; renderQuiz(); };
  }
  function scoreDish(d, a) {
    const ok = DIET_OK[a.diet];
    if (ok && !ok.includes(d.diet)) return -99;
    if (d.side) return -99; // condiments, dips, breads & side-only items are never quiz picks
    let s = 0; const why = [];
    if (d.type === a.type) { s += 6; why.push({ drink: "It's a drink ☕", snack: "Light snack, as you wanted 🥨", meal: "A proper, filling meal 🍜", sweet: "Sweet treat 🍰" }[a.type]); }
    else if (a.type === "sweet" && d.taste.sweet >= 4) { s += 4; why.push("Nice and sweet 🍰"); }
    const sp = d.taste.spicy, want = +a.spice;
    if (want === 0) { s += sp <= 1 ? 4 : -sp * 1.5; if (sp <= 1) why.push("Little to no spice 🧊"); }
    else if (want === 1) { s += 4 - Math.abs(sp - 2) * 1.5; if (sp >= 1 && sp <= 3) why.push("Just a little heat 🌶️"); }
    else { s += sp; if (sp >= 3) why.push("Plenty of spice 🔥"); }
    const f = d.taste[a.flavour]; s += f;
    if (f >= 3) why.push({ sweet: "Sweet flavour you love 🍯", salty: "Savoury & satisfying 🧂", sour: "Tangy & zesty 🍋", mild: "Mild & comforting 🥛" }[a.flavour]);
    const adv = +a.adv;
    s += 4 - Math.abs(d.adventure - adv) * 2;
    if (d.adventure === adv) why.push(adv === 1 ? "Close to food you know 🛟" : adv === 2 ? "Familiar, with a new twist 🧭" : "A brand-new experience 🚀");
    if (a.diet === "veg" && d.diet === "veg") why.push("Fully vegetarian 🥦");
    return { s, why };
  }
  function renderResult() {
    const ranked = DISHES.map(d => ({ d, r: scoreDish(d, answers) })).filter(x => x.r !== -99).sort((a, b) => b.r.s - a.r.s);
    const top = ranked[0], alts = ranked.slice(1, 3);
    if (!top.d.what) { $("#quiz").innerHTML = `<div class="q-wrap"><div class="bubble">Thinking… 🤔</div></div>`; return loadDetail(top.d.cat).then(renderResult).catch(() => toast("Couldn't load that dish — please try again.", "thinking")); }
    const pct = Math.max(62, Math.min(98, Math.round(55 + (top.r.s / 19) * 43)));
    const d = top.d;
    $("#quiz").innerHTML = `<div class="q-progress"><i style="width:100%"></i></div>
      <div class="q-wrap"><div class="mascot pop" id="resMascot">${mascot("wow")}</div><div class="bubble" style="margin-bottom:24px">Ta-da! I think you'll love <b>${esc(d.name)}</b>! 🎉</div></div>
      <div class="result-card"><div class="thumb ph" style="background:${d.color}">${photo(d, true, true)}</div>
        <div class="body"><span class="match">${pct}% match</span><h3>${esc(d.name)}</h3><div class="muted" style="font-size:13px">${esc(d.cuisine)} · ${esc(d.pron)}</div>
        <p style="color:var(--ink2);line-height:1.5;margin:10px 0 0">${esc(d.what)}</p>
        <ul class="why">${top.r.why.slice(0, 4).map(w => `<li>✓ ${w}</li>`).join("")}</ul>
        <button class="cta" id="openRes" style="width:100%">See how to eat it ${arrowSVG()}</button></div></div>
      <h2 class="section">Also worth a try</h2>
      <div class="alt">${alts.map(x => `<button data-open="${x.d.id}"><span class="mini-ph ph" style="background:${x.d.color}">${photo(x.d)}</span>${esc(x.d.name)}</button>`).join("")}</div>
      <button class="pill-btn q-back" id="retake">↺ Retake quiz</button>`;
    $("#openRes").onclick = () => openDish(d.id);
    playClick("chime");
    $(".alt", $("#quiz")).onclick = e => { const b = e.target.closest("[data-open]"); if (b) openDish(b.dataset.open); };
    $("#retake").onclick = () => { qi = 0; answers = {}; renderQuiz(); };
    confetti();
  }
  function confetti() {
    const c = document.createElement("div"); c.className = "confetti";
    const cols = ["#0050FF", "#FF5200", "#52A8FE", "#F8AE88", "#7BD3FE", "#0B1F5C"];
    for (let i = 0; i < 40; i++) {
      const p = document.createElement("i");
      p.style.left = Math.random() * 100 + "%"; p.style.background = cols[i % cols.length];
      p.style.animationDelay = Math.random() * 0.5 + "s"; p.style.animationDuration = 1.2 + Math.random() + "s";
      c.appendChild(p);
    }
    $("#phone").appendChild(c); setTimeout(() => c.remove(), 2800);
  }

  /* ---------------- Saved + collections ---------------- */
  let savedSeg = "liked";
  let openCol = null;          // id of the collection being viewed on the Saved tab
  let colPickFor = null;       // dish id the picker is for
  let colMode = null;          // "pick" | "new" | "rename"
  const colById = id => state.collections.find(c => c.id === id);
  const colsWith = id => state.collections.filter(c => c.ids.includes(id));
  function colCover(ids) {
    const ds = ids.map(id => byId[id]).filter(Boolean).slice(0, 4);
    if (!ds.length) return `<div class="col-cover empty-cover"><span>📁</span></div>`;
    const cells = [0, 1, 2, 3].map(i => {
      const d = ds[i];
      if (!d) return `<i class="cc"></i>`;
      return `<i class="cc ph" style="background:${d.color}">${d.photo ? `<img src="${d.photo.thumb || d.photo.src}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : `<b>${d.emoji}</b>`}</i>`;
    }).join("");
    return `<div class="col-cover">${cells}</div>`;
  }
  function colTiles() {
    const all = state.liked.filter(id => byId[id]);
    return `<div class="col-row" id="colRow">
      <button class="col-tile ${!openCol ? "on" : ""}" data-col="">${colCover(all)}<b>All saved</b><span>${all.length} ${all.length === 1 ? "dish" : "dishes"}</span></button>
      ${state.collections.map(c => { const n = c.ids.filter(id => byId[id]).length; return `<button class="col-tile ${openCol === c.id ? "on" : ""}" data-col="${esc(c.id)}">${colCover(c.ids)}<b>${esc(c.name)}</b><span>${n} ${n === 1 ? "dish" : "dishes"}</span></button>`; }).join("")}
      <button class="col-tile new" data-colnew="1"><div class="col-cover empty-cover plus"><span>＋</span></div><b>New collection</b><span>&nbsp;</span></button>
    </div>`;
  }
  const dotsBtn = id => `<button class="card-more" data-colpick="${id}" aria-label="Add to collection">⋯</button>`;
  const rmBtn = id => `<button class="card-rm" data-colrm="${id}" aria-label="Remove from this collection">✕</button>`;
  function renderSaved() {
    const tried = state.tried.length;
    if (openCol && !colById(openCol)) openCol = null;
    const seg = `<div class="seg" role="tablist"><button data-seg="liked" class="${savedSeg === "liked" ? "on" : ""}">♥ Saved (${state.liked.length})</button><button data-seg="tried" class="${savedSeg === "tried" ? "on" : ""}">✓ Tried (${tried})</button></div>`;
    const emptyHTML = (title, sub, btn) => `<div class="empty" style="grid-column:1/-1"><div class="mascot">${mascot("wink")}</div><p><b>${title}</b><br>${sub}</p>${btn || ""}</div>`;
    const explore = `<button class="pill-btn" data-tab-go="home">Explore dishes ${arrowSVG()}</button>`;
    if (savedSeg === "tried") {
      const list = state.tried.map(id => byId[id]).filter(Boolean);
      $("#saved").innerHTML = seg + `<div class="grid">${list.length ? list.map((d, i) => cardHTML(d, i, "")).join("") : emptyHTML("Nothing tried yet.", "Open a dish and tap “I tried it”.", explore)}</div>`;
      return;
    }
    const scrollX = $("#colRow") ? $("#colRow").scrollLeft : 0;
    let body;
    if (openCol) {
      const c = colById(openCol);
      const list = c.ids.map(id => byId[id]).filter(Boolean);
      body = `<div class="col-head"><button class="icon-btn" id="colBack" aria-label="Back to all saved">${arrowSVG(true)}</button>
          <div class="col-title"><h3>${esc(c.name)}</h3><span>${list.length} ${list.length === 1 ? "dish" : "dishes"}</span></div>
          <button class="pill-btn" id="colRename" type="button">Rename</button><button class="pill-btn danger" id="colDelete" type="button">Delete</button></div>
        <div class="grid">${list.length ? list.map((d, i) => cardHTML(d, i, "", rmBtn(d.id))).join("") :
          emptyHTML("This collection is empty.", "Open any saved dish and tap “Add to collection”, or use ⋯ on a saved dish.")}</div>`;
    } else {
      const list = state.liked.map(id => byId[id]).filter(Boolean);
      body = `<div class="grid">${list.length ? list.map((d, i) => cardHTML(d, i, "", dotsBtn(d.id))).join("") : emptyHTML("No saved dishes yet.", "Tap ♥ on any dish to save it here.", explore)}</div>`;
    }
    $("#saved").innerHTML = seg + `<div class="col-label">Collections</div>` + colTiles() + body;
    if ($("#colRow")) $("#colRow").scrollLeft = scrollX;
  }
  function showCol(id) {
    openCol = id || null;
    renderSaved();
    $("#screen-saved").scrollTop = 0;
  }
  function closeCol() { openCol = null; renderSaved(); }
  function colSheetOpen() { return $("#colSheet").classList.contains("show"); }
  function newColId() { let id; do { id = "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); } while (colById(id)); return id; }
  function paintColBtn() {
    const b = $("#addToCol"); if (!b || !currentId) return;
    const n = colsWith(currentId).length;
    b.textContent = n ? `📁 In ${n} ${n === 1 ? "collection" : "collections"}` : "📁 Add to collection";
  }
  function renderColSheet() {
    const el = $("#colSheet");
    if (colMode === "pick") {
      const d = byId[colPickFor];
      el.innerHTML = `<div class="grab"></div>
        <div class="rs-head"><div class="mascot mini">${mascot("love")}</div><div><h3>Add to collection</h3><p class="muted">${esc(d ? d.name : "")}</p></div><button class="close-x" id="colClose" type="button" aria-label="Close">✕</button></div>
        <div class="col-list">
          ${state.collections.length ? state.collections.map(c => { const on = c.ids.includes(colPickFor); return `<button class="col-item ${on ? "on" : ""}" data-coltoggle="${esc(c.id)}" aria-pressed="${on}">${colCover(c.ids)}<span class="ci-name"><b>${esc(c.name)}</b><small>${c.ids.length} ${c.ids.length === 1 ? "dish" : "dishes"}</small></span><span class="ci-check">${on ? "✓" : ""}</span></button>`; }).join("") :
            `<p class="rs-empty">No collections yet. Make your first one!</p>`}
          <button class="col-item new" data-colnew="1"><div class="col-cover empty-cover plus"><span>＋</span></div><span class="ci-name"><b>New collection</b></span></button>
        </div>
        <div class="rs-actions"><button class="cta" id="colDone" type="button">Done</button></div>`;
    } else {
      const c = colMode === "rename" ? colById(openCol) : null;
      el.innerHTML = `<div class="grab"></div>
        <div class="rs-head"><div class="mascot mini">${mascot("wink")}</div><div><h3>${c ? "Rename collection" : "New collection"}</h3><p class="muted">Give it a fun name, like “Weekend treats”.</p></div><button class="close-x" id="colClose" type="button" aria-label="Close">✕</button></div>
        <label class="field"><span>Name</span><input id="colName" maxlength="30" autocomplete="off" placeholder="Collection name" value="${c ? esc(c.name) : ""}"></label>
        <small class="col-count" id="colCount">${c ? c.name.length : 0}/30</small>
        <div class="rs-actions"><button class="cta" id="colSave" type="button">${c ? "Save" : "Create"}</button></div>`;
      const inp = $("#colName");
      inp.addEventListener("input", () => { $("#colCount").textContent = `${inp.value.length}/30`; });
      inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); saveColName(); } });
      setTimeout(() => { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }, 60);
    }
  }
  function openColSheet(mode) {
    colMode = mode; renderColSheet();
    $("#scrim").classList.add("show"); $("#colSheet").classList.add("show");
  }
  function openColPicker(id) { colPickFor = id; openColSheet("pick"); }
  function closeColSheet() {
    $("#colSheet").classList.remove("show");
    if (document.activeElement && document.activeElement.id === "colName") document.activeElement.blur();
    if (!$("#sheet").classList.contains("show")) $("#scrim").classList.remove("show");
    colMode = null; colPickFor = null;
  }
  function saveColName() {
    const inp = $("#colName"); if (!inp) return;
    const name = inp.value.trim().replace(/\s+/g, " ").slice(0, 30);
    if (!name) { toast("Give your collection a name", "thinking"); return; }
    const editing = colMode === "rename" ? colById(openCol) : null;
    if (state.collections.some(c => c !== editing && c.name.toLowerCase() === name.toLowerCase())) { toast("You already have a collection with that name", "thinking"); return; }
    if (editing) {
      editing.name = name; save(); closeColSheet(); renderSaved(); toast("Collection renamed", "happy");
      return;
    }
    const c = { id: newColId(), name, ids: [] };
    state.collections.push(c);
    if (colPickFor) {
      addToCol(c, colPickFor);
      save(); toast(`Saved to ${name} 📁`, "love");
      colMode = "pick"; renderColSheet(); paintColBtn();
    } else {
      save(); closeColSheet(); toast(`Made “${name}” 🎉`, "wow");
      if (activeTab === "saved") showCol(c.id);
    }
    if (activeTab === "saved" && colPickFor) renderSaved();
  }
  function addToCol(c, id) {
    if (!c.ids.includes(id)) c.ids.unshift(id);
    if (!isLiked(id)) {
      state.liked.push(id);
      $$(`[data-like="${id}"]`).forEach(b => { b.classList.add("on"); b.setAttribute("aria-pressed", true); });
      const sl = $("#sheetLike"); if (sl && currentId === id) { sl.classList.add("on"); sl.setAttribute("aria-pressed", true); }
      refreshCounts();
    }
  }
  function toggleInCol(cid) {
    const c = colById(cid), id = colPickFor; if (!c || !id) return;
    if (c.ids.includes(id)) { c.ids = c.ids.filter(x => x !== id); toast(`Removed from ${c.name}`, "thinking"); }
    else { addToCol(c, id); toast(`Saved to ${c.name} 📁`, "love"); }
    save(); renderColSheet(); paintColBtn();
    if (activeTab === "saved") renderSaved();
  }
  function deleteCol() {
    const c = colById(openCol); if (!c) return;
    if (!confirm(`Delete “${c.name}”? The dishes stay in All saved.`)) return;
    state.collections = state.collections.filter(x => x !== c);
    save(); openCol = null; renderSaved(); toast("Collection deleted", "thinking");
  }
  function removeFromOpenCol(id) {
    const c = colById(openCol); if (!c) return;
    c.ids = c.ids.filter(x => x !== id);
    save(); renderSaved(); toast(`Removed from ${c.name}`, "thinking");
  }
  $("#colSheet").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "colClose" || b.id === "colDone") return closeColSheet();
    if (b.id === "colSave") return saveColName();
    if (b.dataset.coltoggle) return toggleInCol(b.dataset.coltoggle);
    if (b.dataset.colnew) { colMode = "new"; renderColSheet(); }
  });
  $("#saved").addEventListener("click", e => {
    const t = e.target;
    const rm = t.closest("[data-colrm]"); if (rm) { e.stopPropagation(); removeFromOpenCol(rm.dataset.colrm); return; }
    const pk = t.closest("[data-colpick]"); if (pk) { e.stopPropagation(); openColPicker(pk.dataset.colpick); return; }
    const tile = t.closest("[data-col]"); if (tile) { showCol(tile.dataset.col); return; }
    if (t.closest("[data-colnew]")) { colPickFor = null; openColSheet("new"); return; }
    if (t.closest("#colBack")) { closeCol(); return; }
    if (t.closest("#colRename")) { openColSheet("rename"); return; }
    if (t.closest("#colDelete")) { deleteCol(); return; }
  });
  /* Long-press a saved card to add it to a collection */
  (function () {
    let lpT = null, lpFired = 0, x0 = 0, y0 = 0;
    const box = $("#saved");
    box.addEventListener("pointerdown", e => {
      lpFired = false;
      const card = e.target.closest(".card[data-id]");
      if (!card || savedSeg !== "liked" || e.target.closest("button")) return;
      x0 = e.clientX; y0 = e.clientY;
      clearTimeout(lpT);
      lpT = setTimeout(() => { lpFired = Date.now(); playClick("like"); if (navigator.vibrate) try { navigator.vibrate(15); } catch (er) {} openColPicker(card.dataset.id); }, 550);
    });
    const cancel = () => clearTimeout(lpT);
    box.addEventListener("pointerup", cancel); box.addEventListener("pointercancel", cancel); box.addEventListener("pointerleave", cancel);
    box.addEventListener("pointermove", e => { if (Math.abs(e.clientX - x0) > 8 || Math.abs(e.clientY - y0) > 8) cancel(); });
    box.addEventListener("contextmenu", e => { if (e.target.closest(".card[data-id]") && savedSeg === "liked") e.preventDefault(); });
    box.addEventListener("click", e => { if (lpFired && Date.now() - lpFired < 1500) { e.stopPropagation(); e.preventDefault(); } lpFired = false; }, true);
  })();

  /* ---------------- Tabs / global ---------------- */
  let activeTab = "home";
  function showTab(t) {
    activeTab = t;
    $$(".tab").forEach(b => b.classList.toggle("on", b.dataset.tab === t));
    $$(".screen").forEach(s => s.classList.toggle("active", s.id === "screen-" + t));
    if (t === "quiz") { $("#screen-quiz").scrollTop = 0; if (qi < QUESTIONS.length) renderQuiz(); }
    if (t === "saved") renderSaved();
    if (t === "profile") renderProfile();
    if (t === "home") renderGrid();
    reportAdScreen();
  }
  function refreshCounts() {
    const n = state.liked.length, c = $("#savedCount");
    c.hidden = !n; c.textContent = n;
  }
  function refreshViews() {
    if (activeTab === "home") renderGrid();
    if (activeTab === "saved") renderSaved();
    if (activeTab === "profile") paintProfileHead();
  }

  /* ---------------- Profile + backup ---------------- */
  function idList(v) {
    if (!Array.isArray(v)) return [];
    const out = [], seen = new Set();
    v.forEach(id => { if (typeof id === "string" && byId[id] && !seen.has(id)) { seen.add(id); out.push(id); } });
    return out;
  }
  function reviewMap(v) {
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out = {};
    Object.keys(v).forEach(id => {
      if (!byId[id] || !Array.isArray(v[id])) return;
      const rows = v[id].filter(r => r && typeof r === "object" && typeof r.text === "string" && r.stars >= 1 && r.stars <= 5).slice(0, 30);
      if (rows.length) out[id] = rows.map(r => ({
        name: String(r.name || "You").slice(0, 40),
        stars: Math.round(+r.stars),
        text: String(r.text).slice(0, 500),
        at: +r.at || Date.now()
      }));
    });
    return out;
  }
  function paintProfileHead() {
    const p = state.profile, name = p.name.trim();
    const av = $("#pfAvatar");
    if (!av) return;
    av.textContent = (name[0] || "D").toUpperCase();
    $("#pfDisplayName").textContent = name || "Your name";
    $("#pfDisplayAge").textContent = p.age ? `${p.age} years` : "Age not set";
    const bio = p.bio.trim();
    const bioEl = $("#pfDisplayBio");
    bioEl.textContent = bio || "Add a short bio.";
    bioEl.classList.toggle("placeholder", !bio);
    const count = $("#pfBioCount");
    if (count) count.textContent = `${p.bio.length}/150`;
    $("#pfSavedN").textContent = state.liked.length;
    $("#pfTriedN").textContent = state.tried.length;
  }
  function backupPayload() {
    return {
      app: "dishcover",
      version: 1,
      exportedAt: new Date().toISOString(),
      profile: state.profile,
      liked: state.liked,
      tried: state.tried,
      reviews: state.reviews,
      collections: state.collections
    };
  }
  function exportData() {
    const json = JSON.stringify(backupPayload(), null, 2);
    if (window.DishcoverAndroid && window.DishcoverAndroid.exportBackup) {
      window.DishcoverAndroid.exportBackup(json);
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = "dishcover-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    toast("Backup saved to Downloads", "happy");
  }
  function applyBackup(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("bad");
    if (data.app && data.app !== "dishcover") throw new Error("bad");
    if (!Array.isArray(data.liked) && !Array.isArray(data.tried) && !data.profile) throw new Error("bad");
    const has = state.liked.length || state.tried.length || Object.keys(state.reviews).length || state.collections.length || state.profile.name || state.profile.age || state.profile.bio;
    if (has && !confirm("Replace the name, bio, saved dishes, and reviews on this phone with this backup?")) return;
    state.liked = idList(data.liked);
    state.tried = idList(data.tried);
    state.reviews = reviewMap(data.reviews);
    state.profile = normalizeProfile(data.profile);
    state.collections = normalizeCollections(data.collections);
    state.collections.forEach(c => { c.ids = c.ids.filter(id => state.liked.includes(id)); });
    openCol = null;
    save();
    refreshCounts();
    renderProfile();
    toast("Backup imported", "happy");
  }
  function importFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try { applyBackup(JSON.parse(String(reader.result))); }
      catch (e) { toast("That file isn't a Dishcover backup", "thinking"); }
    };
    reader.onerror = () => toast("Couldn't read that file", "thinking");
    reader.readAsText(file);
  }
  function renderProfile() {
    const p = state.profile;
    $("#profile").innerHTML = `
      <div class="profile-card">
        <button class="icon-btn pf-edit" id="pfEdit" type="button" aria-label="Edit profile"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#141A33" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/></svg></button>
        <div class="profile-top">
          <div class="avatar" id="pfAvatar" aria-hidden="true"></div>
          <div><h2 id="pfDisplayName"></h2><p class="profile-age" id="pfDisplayAge"></p></div>
        </div>
        <p class="profile-bio" id="pfDisplayBio"></p>
        <div class="profile-stats"><div><b id="pfSavedN"></b><span>Saved</span></div><div><b id="pfTriedN"></b><span>Tried</span></div></div>
      </div>
      <div class="box sound-row">
        <div>
          <h3>Button sounds</h3>
          <p class="data-note">Quiet taps on tabs, dishes, and a few main buttons.</p>
        </div>
        <button class="switch${soundOn ? " on" : ""}" id="pfSound" type="button" role="switch" aria-checked="${soundOn}" aria-label="Button sounds"></button>
      </div>
      <div class="box">
        <h3>Keep a copy</h3>
        <p class="data-note">Your name, likes, and reviews stay on this phone. There is no account. Export a file to keep a backup, then import it here or on another phone.</p>
        <div class="data-actions"><button class="pill-btn" id="pfExport" type="button">Export</button><button class="pill-btn" id="pfImport" type="button">Import</button></div>
        <input id="pfFile" type="file" accept="application/json,.json,text/plain,application/octet-stream" hidden>
      </div>
      <a class="privacy-link" href="https://abinashspace.github.io/privacy-policies/dishcover/" target="_blank" rel="noopener">Privacy policy</a>`;
    $("#pfName").value = p.name;
    $("#pfAge").value = p.age;
    $("#pfBio").value = p.bio;
    paintProfileHead();
    $("#pfEdit").onclick = openEdit;
    $("#pfSound").onclick = () => {
      soundOn = !soundOn;
      try { localStorage.setItem(SOUND_KEY, soundOn ? "1" : "0"); } catch (e) {}
      const b = $("#pfSound");
      b.classList.toggle("on", soundOn);
      b.setAttribute("aria-checked", String(soundOn));
      if (soundOn) playClick("tap");
    };
    $("#pfExport").onclick = exportData;
    $("#pfImport").onclick = () => $("#pfFile").click();
    $("#pfFile").onchange = () => {
      const file = $("#pfFile").files && $("#pfFile").files[0];
      $("#pfFile").value = "";
      if (file) importFile(file);
    };
  }

  document.addEventListener("click", e => {
    const like = e.target.closest("[data-like]");
    if (like) { e.stopPropagation(); toggleLike(like.dataset.like, like); return; }
    const card = e.target.closest(".card[data-id]");
    if (card) { openDish(card.dataset.id); return; }
    const dd = e.target.closest(".dotd[data-id]");
    if (dd) { openDish(dd.dataset.id); return; }
    const chip = e.target.closest("[data-cat]");
    if (chip) {
      cat = chip.dataset.cat; renderChips(); renderGrid();
      const c = CATS.find(x => x.id === cat);
      if (cat !== "all") sayHome(`${c.emoji} <b>${c.label}</b> — great choice! Tap a dish to learn more.`, "wink");
      const row = $("#chips"); row.scrollTo({ left: chip.offsetLeft - row.clientWidth / 2 + chip.offsetWidth / 2, behavior: "smooth" });
      return;
    }
    if (e.target.closest("[data-veg]")) { vegOnly = !vegOnly; renderChips(); renderGrid(); if (vegOnly) sayHome("🟢 Showing veg-friendly dishes (some have veg versions — ask for them!)", "happy"); return; }
    if (e.target.closest("#moreBtn")) { renderGrid(false, true); return; }
    const tab = e.target.closest("[data-tab]"); if (tab) { showTab(tab.dataset.tab); return; }
    const go = e.target.closest("[data-tab-go]"); if (go) { showTab(go.dataset.tabGo); return; }
    const seg = e.target.closest("[data-seg]"); if (seg) { savedSeg = seg.dataset.seg; renderSaved(); }
  });
  window.dishcoverBack = function () {
    if ($("#editSheet").classList.contains("show")) { closeEdit(); return true; }
    if ($("#randSheet") && $("#randSheet").classList.contains("show")) { closeRand(); return true; }
    if (colSheetOpen()) { closeColSheet(); return true; }
    if (currentId) { closeSheet(); return true; }
    if (activeTab === "saved" && openCol) { closeCol(); return true; }
    return false;
  };
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      if ($("#editSheet").classList.contains("show")) closeEdit();
      else if (colSheetOpen()) closeColSheet();
      else if (currentId) closeSheet();
      else if (activeTab === "saved" && openCol) closeCol();
    }
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".card[data-id], .dotd[data-id]")) { e.preventDefault(); playClick("tap"); openDish(e.target.dataset.id); }
    if ((e.key === "Enter" || e.key === " ") && e.target.id === "homeMascot") { e.preventDefault(); nextTip(); }
    if (currentId && document.activeElement && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
      if (e.key === "ArrowRight") goStep(stepIdx + 1);
      if (e.key === "ArrowLeft") goStep(stepIdx - 1);
    }
  });
  $("#scrim").onclick = () => {
    if ($("#editSheet").classList.contains("show")) closeEdit();
    else if ($("#randSheet").classList.contains("show")) closeRand();
    else if (colSheetOpen()) closeColSheet();
    else closeSheet();
  };
  function openEdit() {
    const p = state.profile;
    $("#pfName").value = p.name;
    $("#pfAge").value = p.age;
    $("#pfBio").value = p.bio;
    paintProfileHead();
    $("#scrim").classList.add("show");
    $("#editSheet").classList.add("show");
    $("#pfName").focus();
  }
  function closeEdit() {
    state.profile.age = normalizeProfile({ age: $("#pfAge").value }).age;
    $("#pfAge").value = state.profile.age;
    save();
    paintProfileHead();
    $("#editSheet").classList.remove("show");
    if (!$("#sheet").classList.contains("show") && !$("#randSheet").classList.contains("show")) $("#scrim").classList.remove("show");
  }
  $("#editClose").onclick = closeEdit;
  $("#editDone").onclick = closeEdit;
  $("#pfName").addEventListener("input", () => { state.profile.name = $("#pfName").value.slice(0, 40); save(); paintProfileHead(); });
  $("#pfAge").addEventListener("input", () => {
    let raw = $("#pfAge").value.replace(/\D/g, "").slice(0, 3);
    if (raw.length === 3 && +raw > 120) raw = "120";
    if ($("#pfAge").value !== raw) $("#pfAge").value = raw;
    state.profile.age = normalizeProfile({ age: raw }).age;
    save(); paintProfileHead();
  });
  $("#pfBio").addEventListener("input", () => { state.profile.bio = $("#pfBio").value.slice(0, 150); save(); paintProfileHead(); });
  $("#search").addEventListener("input", onSearch);
  $("#clearSearch").onclick = e => { e.preventDefault(); const s = $("#search"); s.value = ""; onSearch({ target: s }); s.focus(); };
  $("#homeMascot").onclick = nextTip;
  $("#search").addEventListener("focus", reportAdScreen);
  $("#search").addEventListener("blur", () => setTimeout(reportAdScreen, 250));
  setTimeout(reportAdScreen, 0);
  /* Mark the search bar while it is stuck to the top (see .search.stuck). */
  document.addEventListener("scroll", () => {
    const s = $(".search"), box = s.closest(".screen") || document.documentElement;
    const gap = s.getBoundingClientRect().top - Math.max(box.getBoundingClientRect().top, 0);
    const stickAt = (parseFloat(getComputedStyle(s).top) || 0) + (parseFloat(getComputedStyle(box).paddingTop) || 0);
    s.classList.toggle("stuck", gap <= stickAt + 1);
  }, { capture: true, passive: true });
  $("#quizBanner").onclick = () => { qi = 0; answers = {}; showTab("quiz"); };

  /* ---------------- Random picker with constraints ----------------
     The user picks what they feel like (kind, diet, cuisine); Bae only picks inside that group.
     Side items (condiments, dips, breads) are never picked, like the quiz. Sweets never include spicy dishes. */
  const R_TYPES = [["any", "🍽️", "Anything"], ["sweet", "🍰", "Sweets"], ["snack", "🥟", "Snacks"], ["meal", "🍛", "Meals"], ["drink", "🥤", "Drinks"]];
  const R_DIETS = [["any", "Any"], ["veg", "🟢 Veg only"], ["egg", "🟡 Veg + egg"], ["nonveg", "🔴 Non-veg"]];
  const R_CUIS = ["any", "indian", "south indian", "chinese", "japanese", "korean", "thai", "italian", "mexican", "french", "middle eastern", "american"];
  const R_DIET_OK = { veg: ["veg"], egg: ["veg", "egg"], nonveg: ["nonveg", "both", "eggboth"] };
  const rand = { type: "any", diet: "any", cuisine: "any", recent: [], last: null };
  function randPool(c = rand) {
    return DISHES.filter(d => !d.side
      && (c.type === "any" || (d.type === c.type && (c.type !== "sweet" || d.taste.spicy < 2)))
      && (c.diet === "any" || R_DIET_OK[c.diet].includes(d.diet))
      && (c.cuisine === "any" || CONCEPTS[c.cuisine].f(d)));
  }
  function randLabel(c = rand) {
    const t = { any: "dish", sweet: "sweet", snack: "snack", meal: "meal", drink: "drink" }[c.type];
    const di = { any: "", veg: "veg", egg: "veg/egg", nonveg: "non-veg" }[c.diet];
    const cu = c.cuisine === "any" ? "" : CONCEPTS[c.cuisine].label;
    return ["Random", di, cu, t].filter(Boolean).join(" ");
  }
  function randPick(c = rand) {
    const pool = randPool(c); if (!pool.length) return null;
    const key = c.type + c.diet + c.cuisine; if (rand.key !== key) { rand.key = key; rand.recent = []; }
    const avoid = new Set(rand.recent.slice(-Math.min(10, pool.length - 1)));
    const free = pool.filter(d => !avoid.has(d.id));
    const d = (free.length ? free : pool)[Math.floor(Math.random() * (free.length || pool.length))];
    rand.recent.push(d.id); if (rand.recent.length > 20) rand.recent.shift();
    return d;
  }
  window.DishcoverRandom = { pool: randPool, pick: randPick, label: randLabel };
  function renderRandChips() {
    $("#randType").innerHTML = R_TYPES.map(([k, e, l]) => `<button class="chip ${rand.type === k ? "on" : ""}" data-rtype="${k}" aria-pressed="${rand.type === k}">${e} ${l}</button>`).join("");
    $("#randDiet").innerHTML = R_DIETS.map(([k, l]) => `<button class="chip ${rand.diet === k ? "on" : ""}" data-rdiet="${k}" aria-pressed="${rand.diet === k}">${l}</button>`).join("");
    $("#randCuisine").innerHTML = R_CUIS.map(k => `<button class="chip ${rand.cuisine === k ? "on" : ""}" data-rcui="${k}" aria-pressed="${rand.cuisine === k}">${k === "any" ? "🌍 Any" : CONCEPTS[k].label}</button>`).join("");
    const n = randPool().length;
    $("#randSub").textContent = n ? `Bae will only pick from these ${n} dish${n === 1 ? "" : "es"}.` : "Nothing matches that combo. Try loosening a filter.";
    $("#randGo").disabled = !n;
    $("#randGo").textContent = rand.last ? "🎲 Another one" : "🎲 Pick for me";
  }
  function randShow(d) {
    rand.last = d;
    $("#randResult").innerHTML = d ? `<div class="rs-card" data-rid="${d.id}">
      <div class="thumb" style="background:${d.color}">${d.emoji}<img src="${d.photo.thumb}" alt="Photo of ${esc(d.name)}" onerror="this.remove()"></div>
      <div><span class="tag" id="randTag">🎲 ${esc(randLabel())}</span><h4>${esc(d.name)}</h4><div class="cuisine">${esc(d.cuisine)} · ${DIET[d.diet]}</div><button class="open" data-ropen="${d.id}">See how to eat it ${arrowSVG()}</button></div></div>` : "";
    setMascot($("#randMascot"), d ? "wow" : "thinking", "pop");
    renderRandChips();
  }
  function openRand() {
    rand.last = null; $("#randResult").innerHTML = ""; setMascot($("#randMascot"), "happy");
    renderRandChips();
    $("#scrim").classList.add("show"); $("#randSheet").classList.add("show");
  }
  function closeRand() { $("#randSheet").classList.remove("show"); if (!$("#sheet").classList.contains("show")) $("#scrim").classList.remove("show"); }
  $("#randSheet").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.rtype) rand.type = b.dataset.rtype; else if (b.dataset.rdiet) rand.diet = b.dataset.rdiet; else if (b.dataset.rcui) rand.cuisine = b.dataset.rcui;
    else if (b.id === "randGo") return randShow(randPick());
    else if (b.dataset.ropen) { closeRand(); return openDish(b.dataset.ropen); }
    else if (b.id === "randClose") return closeRand();
    else return;
    rand.last = null; $("#randResult").innerHTML = ""; renderRandChips();
  });
  $("#surpriseBtn").onclick = openRand;


  /* ---------------- Init ---------------- */
  $$("[data-total]").forEach(el => (el.textContent = DISHES.length));
  renderChips(); renderGrid(); refreshCounts();
  $("#homeBubble").innerHTML = tips[0];
  setMascot($("#homeMascot"), "happy", "wave");
  setInterval(() => { if (activeTab === "home" && !currentId && !query && document.activeElement !== $("#search")) nextTip(); }, 15000);
  if (document.readyState === "complete") setTimeout(loadSearch, 300); else window.addEventListener("load", () => setTimeout(loadSearch, 300));
  window.Dishcover = { openDish, showTab };
})();
