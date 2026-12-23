/* 스피드 설명 게임 — Google AI Studio(Gemini API) 파티 게임
 * 내가 단어를 설명하면 AI 추리봇 '알쏭'이 맞히고, 역모드에서는 알쏭이 설명하고 내가 맞힙니다.
 * 서버 없이 브라우저에서 Gemini REST API를 직접 호출합니다(키가 없으면 기본 추리봇, ?demo는 Gemini 예시). */
const $ = (s) => document.querySelector(s);
const API = "https://generativelanguage.googleapis.com/v1beta/models/";
const Q = new URLSearchParams(location.search);
const DEMO = Q.has("demo");
const state = {
  lang: Q.get("lang") || localStorage.getItem("guessing.lang") || "ko",
  key: localStorage.getItem("guessing.key") || "",
  model: localStorage.getItem("guessing.model") || "gemini-4-neon",
  sound: localStorage.getItem("guessing.sound") !== "off",
  mode: "describe", teams: 1, roundTime: 60,
  deck: null, deckSrc: "basic",
};
const t = (k, v = {}) => String(I18N[state.lang][k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? "");
const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const norm = (s = "") => String(s).toLowerCase().replace(/[\s.,!?~'"“”‘’()\-]/g, "");
function toast(msg) { const el = $("#toast"); el.textContent = msg; el.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("on"), 2600); }
function pop(msg, bad = false) { const el = $("#pop"); el.textContent = msg; el.className = "pop" + (bad ? " bad" : ""); void el.offsetWidth; el.classList.add("on"); }

/* ---------- Gemini ---------- */
async function gemini(text, schema, temperature = 0.8) {
  if (!state.key) throw new Error(t("needKey"));
  const body = { contents: [{ role: "user", parts: [{ text }] }], generationConfig: { temperature } };
  if (schema) Object.assign(body.generationConfig, { responseMimeType: "application/json", responseSchema: schema });
  const r = await fetch(API + encodeURIComponent(state.model) + ":generateContent", {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": state.key }, body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || r.statusText);
  const out = j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  return schema ? JSON.parse(out) : out;
}
const GUESS_SCHEMA = {
  type: "OBJECT",
  properties: {
    guess: { type: "STRING", description: "정답 추측(한 단어 또는 짧은 명사), 모르면 빈 문자열" },
    confidence: { type: "INTEGER", description: "확신도 0~100" },
    thought: { type: "STRING", description: "어떤 단서에서 그렇게 생각했는지 한 문장(쇼 중계 말투)" },
  },
  required: ["guess", "confidence", "thought"],
};
const DECK_SCHEMA = {
  type: "OBJECT",
  properties: {
    cards: {
      type: "ARRAY", minItems: 16, maxItems: 24,
      items: {
        type: "OBJECT",
        properties: {
          word: { type: "STRING", description: "설명할 단어(누구나 아는 명사)" },
          aliases: { type: "ARRAY", items: { type: "STRING" }, description: "같은 정답으로 인정할 다른 표현" },
          taboo: { type: "ARRAY", minItems: 4, maxItems: 4, items: { type: "STRING" }, description: "설명할 때 쓰면 안 되는 가장 쉬운 단서 단어 4개" },
          clues: { type: "ARRAY", minItems: 3, maxItems: 3, items: { type: "STRING" }, description: "어려운 것→쉬운 것 순서의 힌트 문장 3개(정답·금지어 미포함)" },
        },
        required: ["word", "aliases", "taboo", "clues"],
      },
    },
  },
  required: ["cards"],
};
const MC_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING", description: "쇼 총평 제목(재치 있게)" },
    comment: { type: "STRING", description: "3~4문장 총평: 숫자 인용, 잘한 점, 아쉬운 점" },
    best: { type: "STRING", description: "가장 인상적인 설명 문장 하나를 인용하고 이유" },
    tips: { type: "ARRAY", minItems: 2, maxItems: 3, items: { type: "STRING" } },
  },
  required: ["title", "comment", "best", "tips"],
};
const langName = () => (state.lang === "ko" ? "한국어" : "English");

/* ---------- 효과음 ---------- */
let AC = null;
function beep(notes, type = "triangle", vol = 0.16) {
  if (!state.sound) return;
  try {
    AC ||= new (window.AudioContext || window.webkitAudioContext)();
    let tt = AC.currentTime;
    for (const [f, d] of notes) {
      const o = AC.createOscillator(), g = AC.createGain();
      o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, tt); g.gain.exponentialRampToValueAtTime(0.001, tt + d);
      o.connect(g).connect(AC.destination); o.start(tt); o.stop(tt + d); tt += d * 0.8;
    }
  } catch {}
}
const sfx = {
  ok: () => beep([[659, 0.1], [784, 0.1], [1046, 0.22]]), bad: () => beep([[180, 0.35]], "sawtooth", 0.12),
  wrong: () => beep([[330, 0.12], [262, 0.18]], "square", 0.08), tick: () => beep([[1200, 0.04]], "sine", 0.06),
  pass: () => beep([[440, 0.08], [392, 0.12]]), end: () => beep([[523, 0.15], [659, 0.15], [784, 0.15], [1046, 0.4]]),
  think: () => beep([[600, 0.05], [800, 0.05]], "sine", 0.05),
};

/* ---------- 덱 ---------- */
const baseDeck = () => DECK[state.lang].map((c) => ({ ...c }));
const deck = () => state.deck || baseDeck();
// AI가 만든 카드에는 오프라인 키워드가 없으므로 금지어·힌트에서 뽑아 씀
const keysOf = (c) => c.k || [...c.t, ...c.c.join(" ").split(/\s+/)].map((x) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")).filter((x) => x.length >= 2).map((x) => (state.lang === "ko" ? x.slice(0, Math.max(2, x.length - 1)) : x));
function deckTag() {
  const n = deck().length;
  $("#deckTag").textContent = state.deck ? t(state.deckSrc === "demo" ? "srcDemo" : "srcAI", { n }) : t("srcBasic", { n });
}
async function genDeck() {
  const theme = $("#themeIn").value.trim() || (state.lang === "ko" ? "일상" : "everyday life");
  const btn = $("#genBtn");
  if (DEMO) { // 데모: 기본 카드를 'Gemini 예시 카드'로 보여 줌
    state.deck = shuffle(baseDeck()).slice(0, 20); state.deckSrc = "demo"; deckTag(); toast(t("genDone", { n: 20 })); return;
  }
  if (!state.key) { toast(t("needKey")); return; }
  btn.disabled = true; toast(t("generating"));
  try {
    const r = await gemini(`스피드 설명 게임(금지어 게임)용 카드를 ${langName()}로 20장 만드세요. 주제: "${theme}".
- 누구나 아는 구체적인 명사, 너무 쉬운 것과 조금 어려운 것을 섞기
- taboo는 그 단어를 설명할 때 가장 먼저 떠오르는 쉬운 단어 4개
- clues는 정답과 금지어를 쓰지 않은 힌트 문장 3개(어려운 것→쉬운 것)
- 실존 브랜드·인물 이름 금지`, DECK_SCHEMA, 0.9);
    const cards = r.cards.filter((c) => c.word && c.taboo?.length).map((c) => ({ w: c.word, a: c.aliases || [], t: c.taboo.slice(0, 4), c: c.clues.slice(0, 3) }));
    if (cards.length < 6) throw new Error("too few cards");
    state.deck = cards; state.deckSrc = "ai"; deckTag(); toast(t("genDone", { n: cards.length }));
  } catch (e) { toast(t("fail") + ": " + e.message); }
  btn.disabled = false;
}

/* ---------- 게임 상태 ---------- */
const G = { scores: [0, 0], round: 0, rounds: 1, team: 0, time: 0, card: null, queue: [], hist: [], wrong: [], busy: false, running: false, clueIdx: 0, clueAt: 0, rounds_log: [], log: [], timer: null };
const teamName = (i) => (state.teams === 1 ? t("solo") : i === 0 ? t("teamA") : t("teamB"));
const brain = () => (state.key && !DEMO ? "AI" : DEMO ? "Demo" : "Basic");
function startGame() {
  G.scores = [0, 0]; G.round = 0; G.rounds = state.teams === 2 ? 4 : 1; G.rounds_log = []; G.log = [];
  G.queue = shuffle(deck());
  $("#startScr").hidden = true; $("#endScr").hidden = true;
  $("#inp").placeholder = t(state.mode === "describe" ? "descPh" : "guessPh");
  beginRound();
}
function beginRound() {
  G.team = G.round % state.teams; G.time = state.roundTime; G.running = true;
  G.stat = { team: G.team, got: 0, passed: 0, fouls: 0, words: [] };
  $("#roundScr").hidden = true; $("#feed").innerHTML = "";
  feed(t("yourTurn", { team: teamName(G.team) }), "sys");
  nextCard(); hud();
  clearInterval(G.timer);
  G.timer = setInterval(tick, 250);
  $("#inp").focus();
}
function tick() {
  if (!G.running) return;
  const prev = Math.ceil(G.time);
  G.time = Math.max(0, G.time - 0.25);
  if (Math.ceil(G.time) !== prev && G.time <= 5 && G.time > 0) sfx.tick();
  if (state.mode === "guess" && G.card && !G.busy) {
    G.clueAt += 0.25;
    if (G.clueAt >= 7) { G.clueAt = 0; revealClue(); }
  }
  hud();
  if (G.time <= 0) endRound();
}
function nextCard() {
  clearTimeout(G.adv);
  if (!G.queue.length) G.queue = shuffle(deck());
  G.card = G.queue.pop(); G.hist = []; G.wrong = []; G.clueIdx = 0; G.clueAt = 0; G.busy = false;
  const c = G.card, card = $("#card");
  card.classList.remove("flip"); void card.offsetWidth; card.classList.add("flip");
  if (state.mode === "describe") {
    $("#cardLbl").textContent = t("word"); $("#cardWord").textContent = c.w;
    $("#tabooBox").hidden = false; $("#taboos").innerHTML = c.t.map((x) => `<i>${esc(x)}</i>`).join("");
    $("#clues").hidden = true;
    host(pick(state.lang === "ko" ? ["자, 설명해 주세요!", "준비됐어요. 첫 힌트 주세요!", "이번 단어는 뭘까요? 두근두근"] : ["Go ahead, describe it!", "Ready. Give me the first clue!", "What's this one? So excited"]), "idle");
  } else {
    $("#cardLbl").textContent = t("clueN", { n: "" }).trim() + " · ?";
    $("#cardWord").textContent = "❓".repeat(Math.min(6, [...c.w].length));
    $("#tabooBox").hidden = true; $("#clues").hidden = false; $("#clues").innerHTML = "";
    revealClue();
  }
  $("#thought").textContent = "";
}
function revealClue() {
  const c = G.card;
  if (G.clueIdx < c.c.length) {
    const li = document.createElement("li"); li.textContent = c.c[G.clueIdx]; $("#clues").append(li);
    host(`${t("clueN", { n: G.clueIdx + 1 })}: ${esc(c.c[G.clueIdx])}`, "idle"); sfx.think();
    G.clueIdx++;
  } else { // 힌트를 다 줬는데 못 맞히면 정답 공개 후 다음 카드
    doPass(true);
  }
}
function hud() {
  $("#hTeam").textContent = teamName(G.team);
  $("#hRound").textContent = t("round", { r: G.round + 1, n: G.rounds });
  const s = Math.ceil(G.time); $("#hTime").textContent = s;
  $("#tRing").style.strokeDashoffset = 119.4 * (1 - G.time / state.roundTime);
  document.querySelector(".timer").classList.toggle("low", G.time <= 10);
  $("#hScores").innerHTML = (state.teams === 1 ? [0] : [0, 1]).map((i) => `<div class="sc ${i === G.team ? "on" : ""}"><span>${esc(teamName(i))}</span><b>${G.scores[i]}</b></div>`).join("");
  $("#brainTag").textContent = t(brain() === "AI" ? "brainAI" : brain() === "Demo" ? "brainDemo" : "brainBasic");
}
function host(html, mood = "idle") {
  const s = $("#hostSay"); s.innerHTML = html; s.classList.remove("hit"); void s.offsetWidth; s.classList.add("hit");
  $("#bot").className = "bot " + mood;
}
function feed(text, cls) {
  const d = document.createElement("div"); d.className = "fd " + cls; d.innerHTML = text;
  const f = $("#feed"); f.append(d); f.scrollTop = f.scrollHeight;
  while (f.children.length > 40) f.firstChild.remove();
}
function confetti() {
  const colors = ["#ffd23f", "#ff3d7f", "#2de2e6", "#fff", "#8f6bff"];
  for (let i = 0; i < 26; i++) {
    const c = document.createElement("i"); c.className = "confetti";
    c.style.left = Math.random() * 100 + "vw"; c.style.background = pick(colors); c.style.animationDelay = Math.random() * 0.4 + "s";
    document.body.append(c); setTimeout(() => c.remove(), 2200);
  }
}

/* ---------- 판정 ---------- */
const isAnswer = (g, c) => { const n = norm(g); if (!n) return false; return [c.w, ...(c.a || [])].some((x) => { const m = norm(x); return n === m || (m.length >= 2 && n.includes(m) && n.length <= m.length + 3); }); };
function findFoul(text, c) {
  const n = norm(text);
  if ([c.w, ...(c.a || [])].some((x) => norm(x).length && n.includes(norm(x)))) return c.w;
  const toks = text.toLowerCase().split(/[\s.,!?~'"]+/).filter(Boolean);
  for (const tb of c.t) { const k = tb.toLowerCase(); if (toks.some((w) => w === k || (state.lang === "ko" ? w.startsWith(k) : w === k + "s"))) return tb; }
  return null;
}

/* ---------- 추리(내가 설명 모드) ---------- */
function offlineGuess() {
  const all = G.hist.join(" ").toLowerCase(), lastS = (G.hist.at(-1) || "").toLowerCase();
  const pool = deck().filter((c) => !G.wrong.some((w) => isAnswer(w, c)));
  let best = [], bs = 0, hits = [];
  for (const c of pool) {
    const ks = keysOf(c), hit = ks.filter((k) => k && all.includes(k));
    const s = hit.length + hit.filter((k) => lastS.includes(k)).length * 0.3;
    if (s > bs) { bs = s; best = [c]; hits = hit; } else if (s === bs && s > 0) best.push(c);
  }
  if (!bs) return { guess: "", confidence: 0, thought: "" };
  const c = pick(best), p = Math.min(95, Math.round(35 + bs * 18 - (best.length - 1) * 10));
  const D = DECK.DEMO[state.lang];
  const thought = DEMO ? pick(D.think).replace("{a}", hits[0] || "").replace("{b}", hits[1] || hits[0] || "").replace("{p}", p)
    : (state.lang === "ko" ? `단서 '${hits.slice(0, 2).join("', '")}' → ${c.w}? (${p}%)` : `Clues '${hits.slice(0, 2).join("', '")}' → ${c.w}? (${p}%)`);
  return { guess: c.w, confidence: p, thought };
}
async function aiGuess() {
  if (state.key && !DEMO) {
    try {
      return await gemini(`당신은 스피드 설명 게임의 AI 추리봇 '${state.lang === "ko" ? "알쏭" : "Quizzo"}'입니다. 플레이어가 어떤 단어를 설명하고 있습니다. ${langName()}로 답하세요.
지금까지의 설명(순서대로):
${G.hist.map((h, i) => `${i + 1}. ${h}`).join("\n")}
이미 틀린 답(다시 말하지 말 것): ${G.wrong.join(", ") || "없음"}
가장 가능성 높은 정답 하나를 guess에 넣으세요. 단서가 너무 부족하면 guess를 빈 문자열로.`, GUESS_SCHEMA, 0.4);
    } catch (e) { toast(t("fail") + ": " + e.message); }
  }
  return offlineGuess();
}
async function submit(text) {
  text = (text || "").trim(); if (!text || !G.running || !G.card) return;
  if (state.mode === "guess") return guessSubmit(text);
  if (G.busy) return;
  feed(esc(text), "me");
  const foul = findFoul(text, G.card);
  if (foul) {
    G.scores[G.team] -= 1; G.stat.fouls++; G.stat.words.push({ w: G.card.w, r: "foul" });
    pop(t("foul", { w: foul }), true); sfx.bad(); feed(t("foul", { w: esc(foul) }), "bad"); host("🙉 " + t("foul", { w: esc(foul) }), "sad");
    G.log.push({ w: G.card.w, clues: G.hist.concat(text), r: "foul" });
    hud(); G.busy = true; G.adv = setTimeout(() => { if (G.running) nextCard(); }, 1300); return;
  }
  G.hist.push(text); G.busy = true;
  host(t("thinking"), "think"); sfx.think();
  const card = G.card;
  const [r] = await Promise.all([aiGuess(), new Promise((ok) => setTimeout(ok, 900))]);
  if (!G.running || G.card !== card) return;
  G.busy = false;
  $("#thought").textContent = r.thought ? "💭 " + r.thought : "";
  if (!r.guess) { host(t("aiUnsure"), "sad"); feed("🤖 " + t("aiUnsure"), "ai"); return; }
  feed("🤖 " + t("aiGuess", { g: esc(r.guess) }), "ai");
  if (isAnswer(r.guess, card)) {
    host(t("aiGuess", { g: esc(r.guess) }) + " 🎉", "happy");
    win(card);
  } else {
    G.wrong.push(r.guess); host(t("aiGuess", { g: esc(r.guess) }) + " ❌", "sad"); sfx.wrong();
  }
}
function win(card) {
  G.scores[G.team] += 1; G.stat.got++; G.stat.words.push({ w: card.w, r: "got", n: G.hist.length || G.clueIdx });
  G.log.push({ w: card.w, clues: G.hist.slice(), r: "got" });
  if (state.mode === "guess") $("#cardWord").textContent = card.w;
  pop(t("correct")); sfx.ok(); confetti(); feed("✅ " + esc(card.w) + " · " + t("correct"), "ok"); hud();
  G.busy = true; G.adv = setTimeout(() => { if (G.running) nextCard(); }, 1300);
}
/* ---------- 역모드: AI가 설명, 내가 맞힘 ---------- */
function guessSubmit(text) {
  if (G.busy) return;
  feed(esc(text), "me");
  if (isAnswer(text, G.card)) { host("🎉 " + esc(G.card.w) + "!", "happy"); win(G.card); }
  else { host(t("wrong"), "sad"); sfx.wrong(); }
}
function doPass(auto = false) {
  if (!G.running || !G.card || G.busy) return;
  G.stat.passed++; G.stat.words.push({ w: G.card.w, r: "pass" }); G.log.push({ w: G.card.w, clues: G.hist.slice(), r: "pass" });
  feed(t("passed", { w: esc(G.card.w) }), "sys"); host(t("passed", { w: esc(G.card.w) }), auto ? "sad" : "idle"); sfx.pass();
  G.busy = true; G.adv = setTimeout(() => { if (G.running) nextCard(); }, auto ? 1500 : 700);
}

/* ---------- 라운드/게임 종료 ---------- */
function endRound() {
  G.running = false; clearInterval(G.timer); stopMic();
  G.rounds_log.push(G.stat);
  G.round++;
  if (G.round >= G.rounds) return endGame();
  $("#rsKick").textContent = t("round", { r: G.round, n: G.rounds });
  $("#rsTitle").textContent = `${teamName(G.stat.team)} ${G.stat.got - G.stat.fouls >= 0 ? "+" : ""}${G.stat.got - G.stat.fouls}`;
  $("#rsKpis").innerHTML = kpis(G.stat) + `<div class="kpi"><span>${esc(t("readyNext", { team: teamName(G.round % state.teams) }))}</span><b>▶</b></div>`;
  $("#roundScr").hidden = false; sfx.pass();
}
const kpis = (s) => [[t("got"), s.got], [t("skipped"), s.passed], [t("fouls"), s.fouls]].map(([a, b]) => `<div class="kpi"><span>${a}</span><b>${b}</b></div>`).join("");
function endGame() {
  const [a, b] = G.scores;
  $("#endTitle").textContent = state.teams === 1 ? t("soloScore", { n: a }) : a === b ? t("tie") : t("winner", { team: teamName(a > b ? 0 : 1) });
  const sum = G.rounds_log.reduce((x, s) => ({ got: x.got + s.got, passed: x.passed + s.passed, fouls: x.fouls + s.fouls }), { got: 0, passed: 0, fouls: 0 });
  $("#endKpis").innerHTML = (state.teams === 2 ? `<div class="kpi"><span>${esc(t("teamA"))}</span><b>${a}</b></div><div class="kpi"><span>${esc(t("teamB"))}</span><b>${b}</b></div>` : "") + kpis(sum);
  const mc = $("#mc"); mc.className = "muted"; mc.innerHTML = t("mcEmpty");
  $("#endScr").hidden = false; sfx.end(); confetti();
}
async function mcReview() {
  const box = $("#mc"), btn = $("#mcBtn");
  const got = G.log.filter((x) => x.r === "got");
  const bestLog = got.slice().sort((x, y) => x.clues.length - y.clues.length)[0];
  const show = (r) => {
    box.className = "";
    box.innerHTML = `<p><b>🎙️ ${esc(r.title)}</b></p><p>${esc(r.comment)}</p>${r.best ? `<p>⭐ <b>${t("bestClue")}:</b> ${esc(r.best)}</p>` : ""}<p>${(r.tips || []).map((x) => "💡 " + esc(x)).join("<br>")}</p>`;
  };
  if (DEMO || !state.key) {
    if (!DEMO) toast(t("needKey"));
    const D = DECK.DEMO[state.lang];
    const best = bestLog ? `“${bestLog.clues.at(-1) || bestLog.w}” → ${bestLog.w}` : "";
    show({ title: D.mcTitle, comment: D.mc, best, tips: state.lang === "ko" ? ["첫 문장은 '어디에 있는지/무엇에 쓰는지'로 시작하기", "금지어가 떠오르면 반대말·비유로 돌려 말하기"] : ["Start with where it is or what it's for", "When a taboo pops up, use opposites or comparisons"] });
    return;
  }
  btn.disabled = true; box.className = "muted"; box.textContent = t("thinking");
  try {
    const r = await gemini(`당신은 TV 파티 게임쇼의 유쾌한 MC입니다. 스피드 설명 게임 결과를 ${langName()}로 총평하세요.
모드: ${state.mode === "describe" ? "플레이어가 설명, AI가 맞힘" : "AI가 설명, 플레이어가 맞힘"} / 팀 수: ${state.teams} / 점수: ${JSON.stringify(G.scores.slice(0, state.teams))}
카드 기록(JSON): ${JSON.stringify(G.log.slice(0, 30))}`, MC_SCHEMA, 0.9);
    show(r);
  } catch (e) { box.textContent = t("fail") + ": " + e.message; }
  btn.disabled = false;
}

/* ---------- 음성 입력(선택) ---------- */
let rec = null;
function stopMic() { try { rec?.stop(); } catch {} rec = null; $("#micBtn").classList.remove("on"); }
function toggleMic() {
  if (rec) return stopMic();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast(t("noMic")); return; }
  rec = new SR(); rec.lang = state.lang === "ko" ? "ko-KR" : "en-US"; rec.interimResults = true; rec.continuous = true;
  rec.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) { $("#inp").value = ""; submit(r[0].transcript); } else $("#inp").value = r[0].transcript;
    }
  };
  rec.onerror = (e) => { toast(t("noMic") + " (" + e.error + ")"); stopMic(); };
  rec.onend = () => { if (rec) try { rec.start(); } catch { stopMic(); } };
  try { rec.start(); $("#micBtn").classList.add("on"); toast(t("micOn")); } catch { stopMic(); toast(t("noMic")); }
}

/* ---------- 언어·설정 ---------- */
function applyLang() {
  document.documentElement.lang = state.lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  $("#inp").placeholder = t(state.mode === "describe" ? "descPh" : "guessPh");
  $("#langBtn").textContent = state.lang === "ko" ? "EN" : "한국어";
  $("#soundBtn").textContent = state.sound ? "🔊" : "🔇";
  deckTag(); hud();
}
function openKey() {
  $("#keyIn").value = state.key;
  const known = ["gemini-4-neon", "gemini-4-carbon", "gemini-helium"].includes(state.model);
  $("#modelSel").value = known ? state.model : "custom"; $("#modelIn").hidden = known; $("#modelIn").value = known ? "" : state.model;
  $("#keyDlg").showModal();
}
$("#modelSel").onchange = () => { $("#modelIn").hidden = $("#modelSel").value !== "custom"; };
$("#keyBtn").onclick = openKey;
$("#keySave").onclick = () => {
  state.key = $("#keyIn").value.trim();
  const v = $("#modelSel").value; state.model = v === "custom" ? $("#modelIn").value.trim() || "gemini-4-neon" : v;
  localStorage.setItem("guessing.key", state.key); localStorage.setItem("guessing.model", state.model); toast(t("saved")); hud();
};
$("#langBtn").onclick = () => {
  if (G.running) return;
  state.lang = state.lang === "ko" ? "en" : "ko"; localStorage.setItem("guessing.lang", state.lang);
  if (state.deckSrc !== "ai") state.deck = null; applyLang(); showIdle();
};
$("#soundBtn").onclick = () => { state.sound = !state.sound; localStorage.setItem("guessing.sound", state.sound ? "on" : "off"); applyLang(); };
const seg = (id, fn) => ($(id).onclick = (e) => { const b = e.target.closest("button"); if (!b) return; $(id).querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); fn(b); });
seg("#modeSeg", (b) => (state.mode = b.dataset.mode));
seg("#teamSeg", (b) => (state.teams = +b.dataset.t));
$("#timeSel").onchange = (e) => (state.roundTime = +e.target.value);
$("#genBtn").onclick = genDeck;
$("#startBtn").onclick = startGame;
$("#nextBtn").onclick = beginRound;
$("#againBtn").onclick = () => { $("#endScr").hidden = true; $("#startScr").hidden = false; };
$("#mcBtn").onclick = mcReview;
$("#passBtn").onclick = () => doPass(false);
$("#micBtn").onclick = toggleMic;
$("#bar").onsubmit = (e) => { e.preventDefault(); const v = $("#inp").value; $("#inp").value = ""; submit(v); };
function showIdle() {
  const c = deck()[0];
  $("#cardLbl").textContent = t("word"); $("#cardWord").textContent = c.w; $("#taboos").innerHTML = c.t.map((x) => `<i>${esc(x)}</i>`).join("");
  host(state.lang === "ko" ? "안녕! 나는 추리봇 <b>알쏭</b>" : "Hi! I'm <b>Quizzo</b>", "idle");
}

// 스크린샷·녹화용 훅
window.__guess = { G, state, submit, doPass, startGame, beginRound, endRound, endGame, mcReview, genDeck, nextCard, hud, setCard: (w) => { const c = deck().find((x) => x.w === w); if (c) { G.queue.push(c); nextCard(); } } };

G.time = state.roundTime; applyLang(); showIdle();
if (DEMO) { $("#demoBadge").hidden = false; toast(t("demoLoaded")); }
