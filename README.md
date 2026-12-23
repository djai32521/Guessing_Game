# 🎤 스피드 설명 게임 (Guessing Game)

> **Google AI Studio · Gemini API**로 만든 무료 단어 설명 파티 게임
> 화면에 뜬 단어를 금지어 없이 설명하면 AI 추리봇 '알쏭'이 문장마다 추리해서 정답을 외칩니다. 60초 타임어택, 2팀 대결, 음성 입력(선택), 그리고 AI가 설명하고 내가 맞히는 역모드까지. 카드와 쇼 총평은 Gemini가 만듭니다.

**🔗 바로 플레이:** https://djai32521.github.io/Guessing_Game/
**🧪 데모 모드(API 키 없이 모든 기능):** https://djai32521.github.io/Guessing_Game/?demo

![스피드 설명 게임 화면](docs/game_ko.png)

## 주요 기능

| 기능 | 설명 |
|---|---|
| 🗣️ 내가 설명 → AI가 맞힘 | 설명 문장을 보낼 때마다 Gemini가 **구조화 출력(guess·confidence·thought)**으로 추리, 틀린 답은 기억해서 다시 말하지 않음 |
| 🤔 AI가 설명 → 내가 맞힘 | 7초마다 힌트가 하나씩 공개, 세 개를 다 보고도 못 맞히면 정답 공개 |
| 🚫 금지어 반칙 | 정답 단어나 금지어 4개를 쓰면 -1점 (한국어는 조사 붙은 형태까지 판정) |
| ⏱️ 60초 타임어택 | 45/60/90초 선택, 마지막 5초 째깍 소리, 패스 가능 |
| 👥 2팀 대결 | 레드 팀·블루 팀이 라운드마다 교대, 총 4라운드 |
| ✨ AI 카드 생성 | 주제(예: 크리스마스, 우주)를 적으면 Gemini가 단어·금지어·힌트 20장을 JSON으로 생성 |
| 🎙️ AI MC 총평 | 게임이 끝나면 Gemini MC가 기록을 읽고 총평·명장면·팁 작성 |
| 🎤 음성 입력(선택) | Web Speech API로 말하면 문장이 끝날 때 자동 제출, 지원 안 되면 텍스트로 |
| 🤖 기본 추리봇 | 키가 없어도 키워드 추리봇이 맞히므로 바로 플레이 가능 |
| 🔊 효과음 | WebAudio 합성 (정답 팡파르·반칙 버저·카운트다운) |
| 📱 모바일 · 🌐 한/영 | 반응형, `?lang=en`으로 영어 카드·추리 |
| 🔒 개인정보 | 서버 없음. API 키는 브라우저 localStorage에만 저장 |

## 사용 방법

1. 키 없이도 **🎤 게임 시작**을 누르면 기본 카드 30장과 기본 추리봇으로 플레이할 수 있습니다.
2. Gemini 추리를 쓰려면 [Google AI Studio](https://aistudio.google.com/apikey)에서 **Get API key**로 무료 키를 발급합니다.
3. 오른쪽 위 **API 키** 버튼에 붙여넣고 저장합니다. 기본 모델은 `gemini-4-neon`(빠름)이며 `gemini-4-carbon`(최고 성능), `gemini-helium`(가벼움), 직접 입력 중에서 고를 수 있습니다.
4. 시작 화면에서 모드(내가 설명 / AI가 설명), 팀 수, 라운드 시간을 고르고, 원하면 주제를 적어 **✨ AI로 카드 만들기**.
5. 카드의 단어를 금지어 없이 설명하고 Enter. 알쏭이 맞히면 +1점, 너무 어려우면 **⏭️ 패스**.

## 핵심 코드 — 문장마다 Gemini에게 추리 맡기기

```js
const GUESS_SCHEMA = {
  type: "OBJECT",
  properties: {
    guess:      { type: "STRING" },   // 정답 추측, 모르면 ""
    confidence: { type: "INTEGER" },  // 0~100
    thought:    { type: "STRING" }    // 어떤 단서에서 그렇게 생각했는지
  },
  required: ["guess", "confidence", "thought"]
};
const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-4-neon:generateContent", {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-goog-api-key": API_KEY },
  body: JSON.stringify({
    contents: [{ role: "user", parts: [{ text: "지금까지의 설명: 1. 날개가 있는데 날지 못해 2. 추운 곳에 살아\n이미 틀린 답: 타조" }] }],
    generationConfig: { temperature: 0.4, responseMimeType: "application/json", responseSchema: GUESS_SCHEMA }
  })
});
// 정답 판정은 코드가 한다: 공백·문장부호를 지운 뒤 정답/동의어와 비교
```

## 로컬 실행

빌드 과정이 없는 순수 HTML/CSS/JS 앱입니다.

```bash
git clone https://github.com/djai32521/Guessing_Game.git
cd Guessing_Game
npx serve .        # 또는 python -m http.server 8080
```

## 파일 구조

```
index.html   화면 구조 + SEO 메타태그 + JSON-LD
app.js       라운드·타이머·판정, 추리봇(Gemini/기본), 역모드, 카드 생성, MC 총평, 음성 입력, 효과음
deck.js      기본 카드(한국어 30 · 영어 30: 정답·동의어·금지어·키워드·힌트) + 데모용 Gemini 예시
i18n.js      한국어/영어 UI 문구
styles.css   게임쇼 스타일 (반응형, CSS/SVG 로봇 '알쏭')
```

## 시리즈: AI Studio 게임 31선

26번째 게임입니다. 전체 목록과 다른 게임은 블로그와 [GitHub 프로필](https://github.com/djai32521)에서 확인하세요.

## 라이선스

MIT

---

### English

**Guessing Game** — a free word-description party game built with Google AI Studio (Gemini API). Describe the word on the card without the taboo words, and Quizzo the AI detective reasons after every sentence (structured JSON: guess, confidence, thought) and shouts its answer. 60-second rounds, two-team battles, optional voice input, and a reverse mode where the AI gives clues and you guess. Gemini can generate a themed deck and an MC-style show review. Playable without an API key (basic keyword guess-bot; `?demo` shows every feature). Default model `gemini-4-neon`. Korean by default, English via the top-right toggle.
