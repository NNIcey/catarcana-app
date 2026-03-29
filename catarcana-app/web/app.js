import { CATARCANA } from "./config.js";

function usesDeepseekProxy() {
  return Boolean(CATARCANA.deepseekProxy && String(CATARCANA.deepseekProxy).trim());
}

/** 直连 DeepSeek 或走同源代理（见 web/config.js） */
async function deepSeekChatFetch(chatBody) {
  const deep = safeJsonParse(localStorage.getItem(LS.deepseek)) || {};
  const headers = { "Content-Type": "application/json" };
  if (usesDeepseekProxy()) {
    const token = (CATARCANA.deepseekProxyToken || "").trim();
    if (token) headers["X-Catarcana-Token"] = token;
    return fetch(String(CATARCANA.deepseekProxy).trim(), {
      method: "POST",
      headers,
      body: JSON.stringify(chatBody)
    });
  }
  const apiKey = (deep.apiKey || "").trim();
  if (!apiKey) throw new Error("未配置 DeepSeek：请在「我的」填写 API Key，或在 web/config.js 启用服务端代理");
  const endpoint = (deep.endpoint || "https://api.deepseek.com/chat/completions").trim();
  return fetch(endpoint, {
    method: "POST",
    headers: { ...headers, Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(chatBody)
  });
}

const LS = {
  deepseek: "catarcana_deepseek_v1",
  lastTab: "catarcana_tab_v1",
  profileDraft: "catarcana_profile_draft_v2",
  tarotHistory: "catarcana_tarot_history_v1",
  catAvatar: "catarcana_cat_avatar_v1",
  catChat: "catarcana_cat_chat_v1",
  catSetup: "catarcana_cat_setup_v1",
  deviceId: "catarcana_device_id_v1"
};

const $app = document.getElementById("app");

const state = {
  profile: null,
  view: "welcome", // config | welcome | profile | home | tarot | archive | community | mine
  tab: "home",
  modal: null,
  afterProfileModule: null,

  // tarot
  tarot: {
    drawCount: 3,
    question: "",
    phase: "idle", // idle | shuffling | draw | reading | done
    sessionId: null,
    seed: null,
    deckAll: [],
    remaining: [],
    drawn: [],
    positions: [],
    deckDisplay: [],
    reading: null,
    readingRevealed: false,
    shuffleTimerId: null,
    shuffleIntervalId: null
  },

  // community
  feedPosts: [],
  feedUnsub: null,

  // natal / bazi / compat
  natal: {
    selectedPlanetKey: "sun",
    chart: null,
    interpretTab: "basic",
    planetModalKey: null,
    aiInterpretation: null,
    aiError: null
  },
  bazi: {
    chart: null,
    liuqiaoQuestion: "",
    liuqiaoResult: null,
    luckTab: "dayun"
  },
  compat: {
    partner: {
      birthDateTime: "",
      residenceCity: "",
      nickname: ""
    },
    result: null
  },

  /** 每次打开页面刷新；与档案哈希混合，避免星盘/八字等永远同一套演示数据 */
  sessionRoll: 0,

  cat: {
    petBubble: "",
    chatLines: [],
    chatDraft: ""
  }
};

function el(html) {
  const div = document.createElement("div");
  div.innerHTML = html.trim();
  return div.firstElementChild;
}

function nowTs() {
  return Date.now();
}

function safeJsonParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function withTimeout(promise, ms, timeoutMessage) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(timeoutMessage)), ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}

function setModal(html) {
  state.modal = html;
  render();
}
function clearModal() {
  state.modal = null;
  render();
}

function formatDateTimeLocal(d) {
  // d is Date
  const pad = (n) => String(n).padStart(2, "0");
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const mi = pad(d.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

function parseDateTimeLocal(str) {
  // "YYYY-MM-DDTHH:mm"
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 界面展示：日历日期 yyyy/mm/dd */
function formatDateDisplaySlash(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}`;
}

/** 界面展示：yyyy/mm/dd HH:mm（24 小时制） */
function formatDateTimeDisplaySlash(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${formatDateDisplaySlash(d)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 存贮用 ISO 串（YYYY-MM-DD 或 YYYY-MM-DDTHH:mm）→ 展示为 yyyy/mm/dd [HH:mm] */
function formatBirthStoredForDisplay(stored) {
  if (stored == null || stored === "") return "";
  const str = String(stored).trim();
  if (!str) return "";
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (m) {
    const [, y, mo, da, hh, mi] = m;
    if (hh != null && mi != null) return `${y}/${mo}/${da} ${hh}:${mi}`;
    return `${y}/${mo}/${da}`;
  }
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? str : formatDateTimeDisplaySlash(d);
}

/** YYYY-MM-DD → yyyy/mm/dd（合盘等文本框内展示） */
function isoYmdToSlashInputValue(ymd) {
  if (!ymd || typeof ymd !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return "";
  return `${ymd.slice(0, 4)}/${ymd.slice(5, 7)}/${ymd.slice(8, 10)}`;
}

/** 用户输入 yyyy/mm/dd 或 yyyy-mm-dd → YYYY-MM-DD，非法则 null */
function parseSlashOrDashDateToIso(input) {
  const s = String(input || "")
    .trim()
    .replace(/\s/g, "");
  if (!s) return null;
  const m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (!m) return null;
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const da = parseInt(m[3], 10);
  if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
  const iso = `${m[1]}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
  const dt = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return null;
  if (dt.getFullYear() !== y || dt.getMonth() + 1 !== mo || dt.getDate() !== da) return null;
  return iso;
}

function isProfileDraftComplete(d) {
  if (!d || typeof d !== "object") return false;
  const birthStr = d.birthDateTime;
  const birthCity = String(d.birthCity || "").trim();
  const residenceCity = String(d.residenceCity || "").trim();
  if (!birthStr || !birthCity || !residenceCity) return false;
  return !!parseDateTimeLocal(String(birthStr));
}

function hydrateProfileFromLocalStorage() {
  const d = safeJsonParse(localStorage.getItem(LS.profileDraft));
  if (!isProfileDraftComplete(d)) return;
  state.profile = {
    nickname: d.nickname || "",
    gender: d.gender || "女",
    birthDateTime: d.birthDateTime,
    birthCity: d.birthCity,
    residenceCity: d.residenceCity
  };
}

/** 用于判断档案「内容」是否变化（与旧版区分） */
function profileContentSignature(p) {
  if (!p || typeof p !== "object") return "";
  return `${p.gender || ""}|${String(p.birthDateTime || "").trim()}|${String(p.birthCity || "").trim()}|${String(p.residenceCity || "").trim()}|${String(p.nickname || "").trim()}`;
}

/** 档案变更后：清空小猫对话、塔罗记录，并重置与本档案绑定的演示缓存 */
function clearProfileDependentUserContent() {
  try {
    localStorage.removeItem(LS.catChat);
  } catch {}
  try {
    localStorage.setItem(LS.tarotHistory, JSON.stringify([]));
  } catch {}
  state.cat.chatLines = [];
  state.cat.chatDraft = "";
  state.cat.petBubble = "";
  state.natal.chart = null;
  state.natal.aiInterpretation = null;
  state.natal.aiError = null;
  state.bazi.chart = null;
  state.bazi.liuqiaoResult = null;
  state.bazi.liuqiaoQuestion = "";
  state.compat.result = null;
  try {
    const uid = uidOrGuest();
    localStorage.removeItem(`natal_chart_v1_${uid}`);
    localStorage.removeItem(`natal_chart_v1_${uid}_sig`);
    localStorage.removeItem(`bazi_chart_v3_${uid}`);
    localStorage.removeItem(`bazi_chart_v3_${uid}_sig`);
  } catch {}
}

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace(arr, rnd) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function createTarotDeck78() {
  const majors = [
    { n: 0, name: "愚者 The Fool", keywords: ["起点", "信任", "新开始"] },
    { n: 1, name: "魔术师 The Magician", keywords: ["行动", "表达", "资源"] },
    { n: 2, name: "女祭司 The High Priestess", keywords: ["直觉", "秘密", "倾听"] },
    { n: 3, name: "女皇 The Empress", keywords: ["丰饶", "爱与美", "成长"] },
    { n: 4, name: "皇帝 The Emperor", keywords: ["秩序", "权威", "结构"] },
    { n: 5, name: "教皇 The Hierophant", keywords: ["传统", "信念", "学习"] },
    { n: 6, name: "恋人 The Lovers", keywords: ["选择", "关系", "共鸣"] },
    { n: 7, name: "战车 The Chariot", keywords: ["胜利", "掌控", "前进"] },
    { n: 8, name: "力量 Strength", keywords: ["勇气", "温柔", "自控"] },
    { n: 9, name: "隐者 The Hermit", keywords: ["独处", "洞见", "自省"] },
    { n: 10, name: "命运之轮 Wheel of Fortune", keywords: ["循环", "机遇", "变化"] },
    { n: 11, name: "正义 Justice", keywords: ["平衡", "真相", "责任"] },
    { n: 12, name: "倒吊人 The Hanged Man", keywords: ["暂停", "换角度", "牺牲"] },
    { n: 13, name: "死神 Death", keywords: ["结束", "转化", "重生"] },
    { n: 14, name: "节制 Temperance", keywords: ["调和", "耐心", "节律"] },
    { n: 15, name: "恶魔 The Devil", keywords: ["执念", "诱惑", "束缚"] },
    { n: 16, name: "高塔 The Tower", keywords: ["震动", "真相", "重建"] },
    { n: 17, name: "星星 The Star", keywords: ["希望", "疗愈", "指引"] },
    { n: 18, name: "月亮 The Moon", keywords: ["迷雾", "直觉", "不确定"] },
    { n: 19, name: "太阳 The Sun", keywords: ["快乐", "成功", "清明"] },
    { n: 20, name: "审判 Judgement", keywords: ["觉醒", "回应", "新阶段"] },
    { n: 21, name: "世界 The World", keywords: ["完成", "圆满", "抵达"] }
  ].map((c) => ({
    id: `M-${c.n}`,
    kind: "major",
    suit: "大阿尔克那",
    rank: String(c.n),
    name: c.name,
    keywords: c.keywords
  }));

  const suits = [
    { key: "wands", cn: "权杖", element: "火", sym: "杖", base: ["热情", "行动", "创造"] },
    { key: "cups", cn: "杯", element: "水", sym: "杯", base: ["情感", "滋养", "直觉"] },
    { key: "swords", cn: "宝剑", element: "风", sym: "剑", base: ["思考", "选择", "突破"] },
    { key: "pentacles", cn: "星币", element: "土", sym: "星", base: ["现实", "资源", "稳定"] }
  ];

  const minorRanks = [
    { key: "A", cn: "王牌", keywords: ["起点", "机会", "信号"] },
    { key: "2", cn: "二", keywords: ["建立", "平衡", "进一步"] },
    { key: "3", cn: "三", keywords: ["扩展", "协作", "成长"] },
    { key: "4", cn: "四", keywords: ["稳固", "安定", "界限"] },
    { key: "5", cn: "五", keywords: ["变化", "挑战", "转向"] },
    { key: "6", cn: "六", keywords: ["恢复", "和解", "回归"] },
    { key: "7", cn: "七", keywords: ["坚持", "竞争", "策略"] },
    { key: "8", cn: "八", keywords: ["加速", "进展", "行动"] },
    { key: "9", cn: "九", keywords: ["理想", "满足", "阶段性"] },
    { key: "10", cn: "十", keywords: ["收尾", "转折", "结果"] },
    { key: "P", cn: "侍从", keywords: ["学习", "消息", "探索"] },
    { key: "K", cn: "骑士", keywords: ["推进", "邀约", "行动"] },
    { key: "Q", cn: "王后", keywords: ["理解", "魅力", "掌控"] },
    { key: "G", cn: "国王", keywords: ["成熟", "权威", "稳定"] }
  ];

  const minors = [];
  for (const s of suits) {
    for (const r of minorRanks) {
      minors.push({
        id: `m-${s.key}-${r.key}`,
        kind: "minor",
        suit: s.cn,
        rank: r.cn,
        name: `${s.cn}${r.cn}`,
        keywords: [...s.base.slice(0, 2), ...r.keywords]
      });
    }
  }

  return [...majors, ...minors];
}

function positionsForDrawCount(n) {
  if (n === 1) return ["核心讯息"];
  if (n === 3) return ["过去", "现在", "未来"];
  if (n === 5) return ["过去", "现在", "未来", "建议", "结果"];
  // fallback
  return Array.from({ length: n }, (_, i) => `位${i + 1}`);
}

function orientKeywords(keywords, reversed) {
  if (!reversed) return keywords;
  // simple inversion vocabulary
  return ["阻滞", "反转", ...keywords].slice(0, 6);
}

function pickQuestionTone(q) {
  const s = String(q || "").trim();
  if (!s) return "general";
  if (/感情|恋爱|分手|复合|暧昧|喜欢|暗恋|他|她|对象|男友|女友|婚姻|结婚|出轨|第三者/.test(s)) return "love";
  if (/工作|职场|老板|同事|面试|辞职|项目|上司|offer|薪资|跳槽|升职/.test(s)) return "work";
  if (/钱|财|投资|买卖|借|收入|贷款|亏损|理财/.test(s)) return "money";
  if (/健康|身体|病|睡眠|压力|作息|医院/.test(s)) return "health";
  if (/学习|考试|学业|考研|学校|成绩|面试题/.test(s)) return "study";
  return "general";
}

function localTarotReading(question, drawn, readingNonce) {
  const summaryCard = drawn[0] || null;
  const q = (question || "").trim();
  const qPart = q ? `关于“${q.slice(0, 22)}${q.length > 22 ? "…" : ""}”` : "关于你此刻的心事";
  const qSnippet = q ? (q.length > 40 ? `${q.slice(0, 40)}…` : q) : "";
  const tone = pickQuestionTone(q);
  const nonce = readingNonce != null ? readingNonce : nowTs();
  const seed = hashToInt(`${q}|${drawn.map((d) => `${d.id}:${d.reversed ? "r" : "u"}`).join("|")}|${nonce}|${state.sessionRoll}`);

  const firstKeywords = summaryCard ? orientKeywords(summaryCard.keywords, summaryCard.reversed) : ["转机", "指引", "自省"];
  const vibe = firstKeywords[0] || "转机";
  const reversedTail = summaryCard && summaryCard.reversed ? "这一次也提醒你：先把方向想清楚。" : "你会在行动与选择之间找到更稳的节奏。";

  const revHint = summaryCard?.reversed
    ? "当下不宜硬冲，先稳住节奏、把可做的一步写清楚再动。"
    : "能量在慢慢打开，你可以先小步试水，用结果来校准方向。";

  const directAnswer = (() => {
    if (!q) {
      return `这一抽的核心是「${vibe}」：先把你能掌控的部分照顾好，再谈扩张与承诺。`;
    }
    const i = seed % 3;
    if (tone === "love") {
      const lines = [
        `你心里在意的那段关系/那份心情，牌面短期更像「${vibe}」。${revHint}`,
        `围绕「${qSnippet}」，感情线当前关键词是「${vibe}」。${revHint}`,
        `你在关系里真正想问的，短期回应是「${vibe}」：先别急着下结论，让事实多走半步。${revHint}`
      ];
      return lines[i];
    }
    if (tone === "work") {
      const lines = [
        `就「${qSnippet}」这条职场/事业线，短期走势偏「${vibe}」。${revHint}`,
        `工作相关的问题，牌面给出的方向是「${vibe}」：先把可控的一步写清楚。${revHint}`,
        `你关心的这件事（${qSnippet.slice(0, 24)}${qSnippet.length > 24 ? "…" : ""}），近期更像「${vibe}」的能量。${revHint}`
      ];
      return lines[i];
    }
    if (tone === "money") {
      const lines = [
        `与金钱/资源相关的「${qSnippet}」，短期偏「${vibe}」：先控风险，再谈扩张。${revHint}`,
        `财务与取舍上，牌面提醒「${vibe}」：别一次押注全部。${revHint}`,
        `你问的收益与风险，短期关键词是「${vibe}」。${revHint}`
      ];
      return lines[i];
    }
    if (tone === "health") {
      const lines = [
        `与身心状态相关的「${qSnippet}」，短期更像「${vibe}」：先恢复节奏，再追强度。${revHint}`,
        `牌面在提醒：先把休息与边界照顾好，关键词「${vibe}」。${revHint}`,
        `你关心的健康议题，短期回应是「${vibe}」。${revHint}`
      ];
      return lines[i];
    }
    if (tone === "study") {
      const lines = [
        `与学业/考试相关的「${qSnippet}」，短期走势偏「${vibe}」。${revHint}`,
        `准备与发挥上，牌面关键词「${vibe}」：把计划拆小、反复校准。${revHint}`,
        `你问的学习路径，短期更像「${vibe}」的能量。${revHint}`
      ];
      return lines[i];
    }
    const general = [
      `针对你问的「${qSnippet}」，短期走势偏「${vibe}」。${revHint}`,
      `就「${qSnippet}」这件事，牌面给出的近期方向是「${vibe}」。${revHint}`,
      `你说的「${qSnippet}」，当前能量更像「${vibe}」：先把下一步写具体。${revHint}`
    ];
    return general[i];
  })();

  const interpretation = (() => {
    const tail = "把注意力放在「下一步可执行」上，而不是一次押注全部。";
    const byTone = {
      love: [
        `${qPart}对应的情绪与期待正在改写；${reversedTail} 关系里先分清「感受」与「事实」，再谈承诺。${tail}`,
        `${qPart}的能量在拉扯与澄清之间；${reversedTail} 先表达边界，再要答案。${tail}`,
        `${qPart}正在被你重新理解；${reversedTail} 慢一点不是退缩，是给彼此空间。${tail}`
      ],
      work: [
        `${qPart}对应的职场叙事在调整；${reversedTail} 先把交付与沟通做稳，再谈胜负。${tail}`,
        `${qPart}正在逼你把选择变具体；${reversedTail} 用结果校准方向，而不是用情绪硬撑。${tail}`,
        `${qPart}对应的节奏偏「试探—校准」；${reversedTail} 小步推进比一次押注更安全。${tail}`
      ],
      money: [
        `${qPart}对应的取舍在收紧与扩张之间；${reversedTail} 先守住底线现金流，再谈机会。${tail}`,
        `${qPart}正在提醒你看清风险；${reversedTail} 别让短期诱惑替代长期结构。${tail}`,
        `${qPart}对应的资源流动在改写；${reversedTail} 先问「最坏能否承受」，再问「最好能否复制」。${tail}`
      ],
      health: [
        `${qPart}对应的身心节律需要被看见；${reversedTail} 先把睡眠与压力源拆开处理。${tail}`,
        `${qPart}在提醒你别把「累」当成常态；${reversedTail} 恢复比硬扛更接近解决。${tail}`,
        `${qPart}对应的修复是渐进的；${reversedTail} 给身体可预期的小目标。${tail}`
      ],
      study: [
        `${qPart}对应的学习路径在微调；${reversedTail} 复习与模拟比空焦虑更接近分数。${tail}`,
        `${qPart}在逼你把计划落到小时级；${reversedTail} 稳定节奏比突击更可靠。${tail}`,
        `${qPart}对应的准备度在波动；${reversedTail} 用错题与复盘校准下一步。${tail}`
      ],
      general: [
        `${qPart}对应的能量正在流动与改写；${reversedTail} ${tail}`,
        `${qPart}正在被你重新叙述；${reversedTail} 先把问题拆成可验证的两三步。${tail}`,
        `${qPart}对应的走向更像「试探—反馈—修正」；${reversedTail} 允许自己小步试错。${tail}`
      ]
    };
    const arr = byTone[tone] || byTone.general;
    return arr[seed % arr.length];
  })();

  const details = drawn.map((d) => {
    const pos = d.position;
    const orient = d.reversed ? "（逆位）" : "（正位）";
    const keys = orientKeywords(d.keywords, d.reversed);
    const keyStr = keys.slice(0, 3).join("、");
    const line = `${pos}：${d.name}${orient}。关键词：${keyStr}。`;

    const adviceBase = d.reversed
      ? `建议先暂停“硬撑”，把注意力回到你能掌控的部分。`
      : `建议把决定落实到小步行动上，让能量不至于停滞。`;

    const text = (() => {
      if (pos === "过去") return `${line}旧的模式正在褪色；你其实已经埋下新的种子，只是还未被看见。${adviceBase}`;
      if (pos === "现在") return `${line}现实正在给你反馈：别急着证明自己，先听从直觉与边界。${adviceBase}`;
      if (pos === "未来") return `${line}接下来更像一段“试运行”：趋势会往好处走，但需要你保持清醒与耐心。${adviceBase}`;
      if (pos === "建议") return `${line}${adviceBase}同时允许自己慢一点，也允许他人慢一点。`;
      if (pos === "结果") return `${line}结果不是终点，而是下一阶段的起点。你会更清楚自己真正想要什么。${adviceBase}`;
      return `${line}${adviceBase}`;
    })();

    return { position: pos, oneSentence: line, text };
  });

  return { directAnswer, interpretation, summary: interpretation, details };
}

async function callDeepSeekTarot(question, drawn) {
  const deep = safeJsonParse(localStorage.getItem(LS.deepseek)) || {};
  const model = usesDeepseekProxy() ? "deepseek-chat" : deep.model || "deepseek-chat";

  const positions = drawn.map((d) => ({
    position: d.position,
    card: d.name,
    reversed: !!d.reversed,
    keywords: d.keywords
  }));

  const prompt = {
    question,
    drawn: positions,
    requirement: [
      "输出必须为 JSON，且只能包含以下字段：direct_answer, summary, cards。",
      "direct_answer：先用两三句话直接回答用户的问题（中文，明确、可感知）。必须点到用户问题里的关键信息（可复述问题中的关键词），禁止只输出与问题无关的泛泛套话。",
      "summary：在 direct_answer 之后，再给出整体牌阵的综合解读与提醒（中文，可与牌意呼应）。",
      "cards：数组，每个元素包含 position, one_sentence, text, advice。",
      "text：解释该牌位如何回应用户问题（中文，富有玄学但不胡编事实）。",
      "advice：给可执行建议（中文，简短）。"
    ]
  };

  const body = {
    model,
    messages: [
      {
        role: "system",
        content:
          "你是一个擅长塔罗占卜的玄学解读助手。你要根据用户提出的具体问题与抽取的牌位输出结构化中文解读；每一段都要能回答「用户到底在问什么」，避免万能模板句。"
      },
      {
        role: "user",
        content:
          "用户问题：" +
          (question || "") +
          "\n抽到的牌位（含逆/正位与关键词）：\n" +
          JSON.stringify(positions, null, 2) +
          "\n输出要求：\n" +
          prompt.requirement.map((x) => "- " + x).join("\n") +
          "\n请只输出 JSON。"
      }
    ],
    temperature: 0.8
  };

  const res = await deepSeekChatFetch(body);

  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`DeepSeek HTTP ${res.status} ${t.slice(0, 120)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || "";
  const first = content.indexOf("{");
  const last = content.lastIndexOf("}");
  if (first === -1 || last === -1) throw new Error("DeepSeek did not return JSON");
  const jsonText = content.slice(first, last + 1);
  const parsed = safeJsonParse(jsonText);
  if (!parsed || !Array.isArray(parsed.cards)) {
    throw new Error("DeepSeek JSON shape mismatch");
  }
  const directAnswer = String(parsed.direct_answer || parsed.directAnswer || "").trim();
  const summary = String(parsed.summary || "").trim();
  if (!directAnswer && !summary) throw new Error("DeepSeek JSON missing direct_answer/summary");
  const da = directAnswer || summary;
  const hasBoth = !!(directAnswer && summary);
  return {
    directAnswer: da,
    summary: summary || da,
    interpretation: hasBoth ? summary : "",
    cards: parsed.cards
  };
}

async function callDeepSeekNatal(chart, profile) {
  const deep = safeJsonParse(localStorage.getItem(LS.deepseek)) || {};
  const model = usesDeepseekProxy() ? "deepseek-chat" : deep.model || "deepseek-chat";
  const lines = (chart.planets || [])
    .map((p) => `${p.name}：${p.sign} ${p.degreeLabel} 第${p.house}宫 [${p.motion}]`)
    .join("\n");
  const asc = chart.ascendant;
  const ascLine = asc ? `上升：${asc.sign} ${asc.degreeLabel}` : "";
  const el = chart.elements?.pct || { fire: 0, earth: 0, air: 0, water: 0 };
  const body = {
    model,
    messages: [
      {
        role: "system",
        content:
          "你是专业占星顾问。用中文解读本命盘，语气温暖、具体，避免恐吓式断言；区分「可能性」与「必然」。"
      },
      {
        role: "user",
        content: `昵称：${profile?.nickname || "用户"}\n${ascLine}\n行星落点（当前为演示排盘数据）：\n${lines}\n四元素占比：火${el.fire}% 土${el.earth}% 风${el.air}% 水${el.water}%\n\n请输出：\n1) 性格与关系模式（2～3段）\n2) 事业与成长（1～2段）\n3) 需要注意的盲点（1段）\n总字数约 600 字内，分段落。`
      }
    ],
    temperature: 0.65
  };
  const res = await deepSeekChatFetch(body);
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`DeepSeek HTTP ${res.status} ${t.slice(0, 120)}`);
  }
  const data = await res.json();
  return String(data?.choices?.[0]?.message?.content || "").trim();
}

function isSelfBuildHost() {
  try {
    const h = typeof location !== "undefined" ? String(location.hostname || "") : "";
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
  } catch {
    return false;
  }
}

function renderTopbar() {
  const buildPill = isSelfBuildHost()
    ? `<span class="brand-build-pill" title="当前为本地自构建运行，数据仅保存在本浏览器">自构建</span>`
    : "";
  return `
    <div class="topbar">
      <div class="brand">
        <div class="logo" aria-hidden="true">
          <span style="font-size:20px;">🐾</span>
        </div>
        <div>
          <div class="title">观星喵</div>
          <div class="subtitle">抬头观星，低头看猫${buildPill}</div>
        </div>
      </div>
    </div>
  `;
}

function renderWelcome() {
  return `
    <div class="shell">
      ${renderTopbar()}
      <div class="card hero">
        <div class="h1">观星喵</div>
        <p class="p"><b>抬头观星，低头看猫。</b>今日运势、塔罗、星盘（含双人合盘）、八字与猫咪陪伴都在这里。点「进入魔法世界」：若本机已保存过档案会直接进入首页；否则先<strong>填写星尘档案</strong>，保存后即可使用全部功能（数据保存在本浏览器）。</p>
        <div style="height:14px"></div>
        <div class="row">
          <button class="btn" id="btnEnter">进入魔法世界</button>
          <button class="btn secondary" id="btnConfig">设置</button>
        </div>
        <div style="height:10px"></div>
        <div class="hint">${
          isSelfBuildHost()
            ? `<span class="welcome-build-banner">当前为 <b>自构建版</b>（本机运行）</span>：数据与 DeepSeek Key 仅存在本浏览器，不上传服务器。<br/><br/>`
            : ""
        }流程：<strong>档案 → 首页</strong>。首次保存后会邀请你选一只<strong>专属猫猫形象</strong>（从首页「猫咪陪伴」进入可更换）。社区帖文等云端功能已关闭，当前为纯本地体验。<br/><br/><span style="opacity:.9;font-size:11px;">请始终用同一网址打开（<b>localhost</b> 与 <b>127.0.0.1</b> 的本地存储互不共享）。</span></div>
      </div>
    </div>
  `;
}

function renderConfig() {
  return `
    <div class="shell">
      ${renderTopbar()}
      <div class="grid2">
        <div class="card">
          <div class="h1" style="font-size:22px;margin-bottom:6px;">设置</div>
          <p class="p">塔罗解读可选用 DeepSeek（API Key 仅保存在本机浏览器）。下方说明与「我的」页一致。</p>
          <div style="height:12px"></div>
          <div class="hint">
            若你不配置 DeepSeek：应用会使用本地玄学模板生成解读，无需网络。
          </div>
          <div style="height:12px"></div>
          <button class="btn ghost" id="btnBackWelcome">返回欢迎页</button>
        </div>
        <div class="card">
          <div class="h1" style="font-size:22px;margin-bottom:6px;">自构建版说明</div>
          <p class="p">本机跑通观星喵的常用步骤（与线上部署无关）。</p>
          <div class="hint selfbuild-steps">
            <p><b>1. 启动站点</b><br/>在 PowerShell 中进入 <code>web</code> 目录，执行 <code>.\serve.ps1</code>，默认打开 <code>http://localhost:18080/</code>；端口被占用时可加 <code>-Port 18081</code> 等。</p>
            <p><b>2. 猫猫立绘</b><br/>将 20 张 PNG 放入同一文件夹后运行 <code>web\tools\import-cat-assets.ps1 -SourceDir "文件夹路径"</code>，生成 <code>assets/cats/0.png</code>…<code>19.png</code>。详见 <code>assets/cats/README.txt</code>。未导入前会使用内置 SVG 兜底图。</p>
            <p><b>3. 大模型</b><br/>进入应用后，底栏「我的」填写 DeepSeek；不填则塔罗等使用本地模板。</p>
          </div>
        </div>
      </div>
    </div>
  `;
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function defaultProfileDraft() {
  return {
    gender: "女",
    birthDateTime: "",
    birthCity: "",
    residenceCity: "",
    nickname: ""
  };
}

function renderProfile() {
  const draft = safeJsonParse(localStorage.getItem(LS.profileDraft)) || defaultProfileDraft();
  const birthVal = draft.birthDateTime || "";
  const genderVal = draft.gender || "女";
  return `
    <div class="shell">
      ${renderTopbar()}
      <div class="grid2">
        <div class="card hero">
          <div class="h1" style="font-size:22px;">填写你的星尘档案</div>
          <p class="p">小猫会拿到你的出生信息，才能更贴近你“此刻”的运势频率；保存后即可进入首页。</p>
          <div style="height:14px"></div>
          <div class="hint">
            出生时间越精确，星盘与八字越接近真实能量流动。
          </div>
        </div>
        <div class="card">
          <div class="field">
            <div class="label">昵称（可选）</div>
            <input id="nicknameInput" value="${escapeHtml(draft.nickname || "")}" placeholder="例如：小狸猫/小猫咪" />
          </div>
          <div class="field">
            <div class="label">性别</div>
            <select id="genderSelect">
              <option value="男" ${genderVal === "男" ? "selected" : ""}>男</option>
              <option value="女" ${genderVal === "女" ? "selected" : ""}>女</option>
              <option value="其他" ${genderVal === "其他" ? "selected" : ""}>其他</option>
            </select>
          </div>
          <div class="field">
            <div class="label">生日时间（24 小时制；保存后档案与首页等处显示为 yyyy/mm/dd）</div>
            <input type="datetime-local" id="birthInput" value="${escapeHtml(birthVal)}" />
          </div>
          <div class="field">
            <div class="label">出生地（城市）</div>
            <input id="birthCityInput" value="${escapeHtml(draft.birthCity || "")}" />
          </div>
          <div class="field">
            <div class="label">居住地（城市）</div>
            <input id="resCityInput" value="${escapeHtml(draft.residenceCity || "")}" />
          </div>
          <div class="row">
            <button class="btn" id="btnSaveProfile">保存并进入首页</button>
            <button class="btn ghost" id="btnBackWelcomeFromProfile">返回欢迎页</button>
          </div>
          <div style="height:10px"></div>
          <div class="hint" id="profileError" style="display:none;color:rgba(255,107,107,.95);font-weight:900;"></div>
        </div>
      </div>
    </div>
  `;
}

function fortuneForToday(uid) {
  const d = new Date();
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const seed = hashToInt(`${uid || "guest"}|${ymd}|${state.sessionRoll}`);
  const rnd = mulberry32(seed);
  const pickScore = () => 52 + Math.floor(rnd() * 44); // 52–95
  const love = pickScore();
  const career = pickScore();
  const study = pickScore();
  const health = pickScore();
  const wealth = pickScore();
  const overall = Math.round((love + career + study + health + wealth) / 5);
  // 每日一句约 30 字（中文），供「猫咪的悄悄话」展示
  const whispers = [
    "今天星象温柔，先把最重要的一件事写下来，再一步步完成就好。",
    "心里若有小疙瘩，喝杯温水缓一缓，晚上再想想其实也不迟呀。",
    "适合整理桌面和心情，丢掉一件用不上的东西，就当给自己减负啦。",
    "遇到选择别硬扛，问自己「三个月后还重要吗」，答案会清楚很多。",
    "今天容易被小事打动，记得留十分钟给自己发呆放空，也很好。",
    "先把今天必须做的标星，其余放进「明天再看」，节奏会轻松不少。",
    "若有人话里带刺，先深呼吸三次，再决定要不要接招，会更稳。",
    "适合给在乎的人发一句问候，简短就好，暖意会回到你身上。",
    "身体若喊累就早点休息，运势再好也要靠睡眠把电充回来喵。",
    "今天适合学一样小技能，十分钟起步就好，积少成多会有惊喜。"
  ];
  const whisper = whispers[Math.floor(rnd() * whispers.length)];
  const luckyColors = [
    { name: "蜜杏黄", hex: "#f5e6b8" },
    { name: "薄荷绿", hex: "#9fd9c8" },
    { name: "雾霾蓝", hex: "#a8c4e0" },
    { name: "樱花粉", hex: "#f5c4d8" },
    { name: "薰衣草紫", hex: "#c9b8e8" },
    { name: "蜂蜜琥珀", hex: "#e8b86d" },
    { name: "青瓷色", hex: "#7eb8a8" },
    { name: "珊瑚橘", hex: "#f0a080" },
    { name: "云母白", hex: "#f7f3ea" },
    { name: "星尘银灰", hex: "#c4c8d0" },
    { name: "玫瑰豆沙", hex: "#d4a89a" },
    { name: "深海青", hex: "#5a9aa8" }
  ];
  const lc = luckyColors[Math.floor(rnd() * luckyColors.length)];
  const luckyNumber = 1 + Math.floor(rnd() * 99); // 1–99
  return {
    whisper,
    overall,
    love,
    career,
    study,
    health,
    wealth,
    luckyColorName: lc.name,
    luckyColorHex: lc.hex,
    luckyNumber
  };
}

function renderFortuneScoreBars(f) {
  const items = [
    { label: "爱情", val: f.love, hue: "#f472b6" },
    { label: "事业", val: f.career, hue: "#60a5fa" },
    { label: "学业", val: f.study, hue: "#34d399" },
    { label: "健康", val: f.health, hue: "#4ade80" },
    { label: "财运", val: f.wealth, hue: "#fbbf24" }
  ];
  return `
    <div class="fortune-bars-wrap">
      <div class="fortune-bars-title">今日维度运势</div>
      <div class="fortune-bars" role="img" aria-label="今日运势柱状图">
        ${items
          .map(
            (it) => `
          <div class="fortune-bar-col">
            <div class="fortune-bar-value">${it.val}</div>
            <div class="fortune-bar-trunk">
              <div class="fortune-bar-fill" style="--bar-pct:${it.val}%;--bar-hue:${it.hue};"></div>
            </div>
            <div class="fortune-bar-name">${escapeHtml(it.label)}</div>
          </div>`
          )
          .join("")}
      </div>
    </div>`;
}

function hashToInt(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 洗牌动效：横向搓动 + 轻微旋转（tickSeed 每帧变化 → 类似搓麻将） */
function mahjongShuffleTransform(tickSeed, index, cardId) {
  const id = String(cardId ?? "");
  const u = (tag) => (hashToInt(`${tickSeed}|${index}|${id}|${tag}`) % 20001) / 20001 - 0.5;
  const tx = u("x") * 26;
  const ty = u("y") * 14;
  const rz = u("r") * 15;
  return `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) rotate(${rz.toFixed(1)}deg)`;
}

function mahjongShuffleZIndex(tickSeed, index, cardId) {
  const id = String(cardId ?? "");
  return 1 + (hashToInt(`${tickSeed}|${index}|${id}|z`) % 12);
}

function clearTarotShuffleTimer() {
  if (state.tarot.shuffleTimerId != null) {
    clearTimeout(state.tarot.shuffleTimerId);
    state.tarot.shuffleTimerId = null;
  }
  if (state.tarot.shuffleIntervalId != null) {
    clearInterval(state.tarot.shuffleIntervalId);
    state.tarot.shuffleIntervalId = null;
  }
}

/** 与 assets/cats/0.png … 19.png 对齐；每图为独立「招财猫/占卜」立绘，由 import-cat-assets.ps1 导入 */
const CAT_VARIANT_COUNT = 20;

function getCatAvatarId() {
  const v = parseInt(localStorage.getItem(LS.catAvatar) || "0", 10);
  if (Number.isNaN(v) || v < 0) return 0;
  return ((v % CAT_VARIANT_COUNT) + CAT_VARIANT_COUNT) % CAT_VARIANT_COUNT;
}

function saveCatAvatarId(id) {
  localStorage.setItem(
    LS.catAvatar,
    String((((id % CAT_VARIANT_COUNT) + CAT_VARIANT_COUNT) % CAT_VARIANT_COUNT))
  );
}

function loadCatChat() {
  try {
    const raw = localStorage.getItem(LS.catChat);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function pushCatChatLine(role, text) {
  const lines = loadCatChat();
  lines.push({ role, text, t: new Date().toISOString() });
  localStorage.setItem(LS.catChat, JSON.stringify(lines.slice(-50)));
  state.cat.chatLines = lines.slice(-50);
}

/** 默认兜底：先尝试 png，再尝试 svg（自构建仓库可不提交大体积立绘） */
const CAT_MASCOT_SRC = new URL("./assets/cat-mascot.png", import.meta.url).href;
const CAT_MASCOT_SVG_SRC = new URL("./assets/cat-mascot.svg", import.meta.url).href;

function catVariantImageUrl(index) {
  const v = getCatAvatarIdFromVariant(index);
  return new URL(`./assets/cats/${v}.png`, import.meta.url).href;
}

function getCatAvatarIdFromVariant(variant) {
  const n = Number(variant) || 0;
  return ((n % CAT_VARIANT_COUNT) + CAT_VARIANT_COUNT) % CAT_VARIANT_COUNT;
}

function catMascotSvg(variant, extraClass = "") {
  const v = getCatAvatarIdFromVariant(variant);
  const src = catVariantImageUrl(v);
  const cls = `cat-svg cat-mascot-img ${extraClass}`.trim();
  const pngFb = CAT_MASCOT_SRC.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const svgFb = CAT_MASCOT_SVG_SRC.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const onerr = `(function(el){if(el.dataset.cf==='1'){el.onerror=null;el.src='${svgFb}';}else{el.dataset.cf='1';el.src='${pngFb}';}})(this)`;
  const onerrAttr = onerr.replace(/"/g, "&quot;");
  return `<img src="${src}" alt="观星喵" class="${cls}" data-cat-variant="${v}" width="400" height="480" decoding="async" loading="lazy" onerror="${onerrAttr}" />`;
}

function tarotCatSupportMessage() {
  const ph = state.tarot.phase;
  const tr = state.tarot;
  if (ph === "idle") return "小猫说：把问题写清楚，我们再一起洗牌喵～";
  if (ph === "shuffling") return "小猫正在把牌阵呼噜呼噜揉开…深呼吸，答案在路上。";
  if (ph === "draw") return "轻轻点一张牌背，小猫会帮你接住这一份能量。";
  if (ph === "reading") return "等一等，小猫正在把星尘翻译成你能听懂的话…";
  if (ph === "done" && tr.reading && !tr.readingRevealed) return "揭开迷雾，看看这次牌面带给你的答案。";
  if (ph === "done") return "抽牌结束啦～无论结果如何，你都不是一个人。";
  return "小猫永远站你这边。";
}

function renderTarotCatStrip() {
  const vid = getCatAvatarId();
  return `
    <div class="card" style="margin-bottom:14px;padding:14px;">
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;">
        <div class="tarot-strip-svg" style="width:76px;flex-shrink:0;position:relative;">
          ${catMascotSvg(vid)}
        </div>
        <div style="flex:1;min-width:200px;">
          <div class="tarot-cat-hint" style="margin:0;border:none;background:transparent;padding:0;">${escapeHtml(tarotCatSupportMessage())}</div>
        </div>
        <button type="button" class="btn ghost" id="btnGoCatFromTarot" style="padding:8px 14px;font-size:12px;">去找小猫</button>
      </div>
    </div>`;
}

function renderCatPickerModal() {
  const current = getCatAvatarId();
  const tiles = Array.from({ length: CAT_VARIANT_COUNT }, (_, i) => {
    const sel = current === i ? "selected" : "";
    return `
      <div class="cat-picker-tile ${sel}" data-cat-pick="${i}" title="形象 ${i + 1}">
        <div class="cat-picker-svg-inner">${catMascotSvg(i, "")}</div>
      </div>`;
  }).join("");
  return `
    <div class="modalOverlay" id="catPickerOverlay">
      <div class="modal modal--cat-picker">
        <div class="cat-picker-header">
          <h2>选一只专属猫猫</h2>
          <p class="hint">以下为你提供的多张猫猫插画（共 ${CAT_VARIANT_COUNT} 款）。点选后务必点底部「就这只」确认。</p>
        </div>
        <div class="cat-picker-scroll">
          <div class="cat-picker-grid">${tiles}</div>
        </div>
        <div class="cat-picker-footer">
          <div class="row" style="margin:0;">
            <button type="button" class="btn" id="catPickConfirm">就这只</button>
            <button type="button" class="btn ghost" id="catPickSkip">稍后再选</button>
          </div>
        </div>
      </div>
    </div>`;
}

function openCatAvatarPicker(onDone) {
  state.modal = renderCatPickerModal();
  render();
  setTimeout(() => {
    document.querySelectorAll("[data-cat-pick]").forEach((el) => {
      el.addEventListener("click", () => {
        document.querySelectorAll(".cat-picker-tile").forEach((t) => t.classList.remove("selected"));
        el.classList.add("selected");
      });
    });
    document.getElementById("catPickConfirm")?.addEventListener("click", () => {
      const sel = document.querySelector(".cat-picker-tile.selected");
      const id = sel ? parseInt(sel.getAttribute("data-cat-pick") || "0", 10) : getCatAvatarId();
      saveCatAvatarId(id);
      clearModal();
      if (typeof onDone === "function") onDone();
    });
    document.getElementById("catPickSkip")?.addEventListener("click", () => {
      clearModal();
      if (typeof onDone === "function") onDone();
    });
  }, 0);
}

function renderCatCompanionPage() {
  state.cat.chatLines = loadCatChat();
  const vid = getCatAvatarId();
  const lines = [...state.cat.chatLines].slice(-12).reverse();
  const logHtml = lines.length
    ? lines
        .map((l) => {
          const who = l.role === "cat" ? "小猫" : "你";
          return `<div class="cat-chat-line"><b>${escapeHtml(who)}：</b>${escapeHtml(l.text)}</div>`;
        })
        .join("")
    : `<div class="hint">还没有聊天记录，跟小猫打个招呼吧～</div>`;

  return `
    <div class="shell">
      ${renderTopbar()}
      <div class="grid2">
        <div class="card hero">
          <div class="h1">猫咪陪伴</div>
          <p class="p">摸摸爪爪、说说心里话；塔罗结果里小猫也会给你情绪支持。</p>
          <div class="cat-showcase" style="margin-top:18px;">
            <div class="cat-stage cat-stage--companion" style="max-width:320px;margin:0 auto;">
              <div class="cat-glow"></div>
              <div class="cat-sparkles"><span></span><span></span><span></span></div>
              <div class="cat-mascot-wrap cat-mascot-wrap--blend">${catMascotSvg(vid)}</div>
            </div>
            <div class="crystal-orb" style="align-self:center;margin-bottom:20px;" title="水晶球"></div>
          </div>
          <div class="row" style="margin-top:16px;">
            <button class="btn" id="btnPetCat">摸摸猫猫</button>
            <button class="btn secondary" id="btnCatPickLook">换形象</button>
            <button class="btn ghost" id="btnBackHome">返回首页</button>
          </div>
          <div id="catPetBubble" class="tarot-cat-hint" style="margin-top:12px;${state.cat.petBubble ? "" : "display:none;"}">${escapeHtml(state.cat.petBubble || "")}</div>
        </div>
        <div class="card">
          <div class="h1" style="font-size:1.2rem;">和小猫聊天</div>
          <p class="hint">随便说说，小猫会用温暖的话回应你。</p>
          <div class="field">
            <textarea id="catChatInput" spellcheck="false" placeholder="例如：今天有点累，不知道该怎么办…">${escapeHtml(state.cat.chatDraft || "")}</textarea>
          </div>
          <button class="btn" id="btnCatChatSend">发送</button>
          <div class="cat-chat-log" id="catChatLog">${logHtml}</div>
        </div>
      </div>
    </div>`;
}

function renderHome() {
  const uid = uidOrGuest();
  const f = fortuneForToday(uid);
  const vid = getCatAvatarId();
  const modules = [
    { id: "tarot", name: "塔罗占卜" },
    { id: "natal", name: "我的星盘" },
    { id: "bazi", name: "八字排盘" },
    { id: "cat", name: "猫咪陪伴" }
  ];

  return `
    <div class="shell">
      ${renderTopbar()}
      <div class="grid2 grid2--home-stack">
        <div class="card hero">
          <div class="h1">今日运势</div>
          <div class="fortune-overall-row">
            <div class="fortune-overall-score">
              <span class="fortune-overall-num">${f.overall}<span class="fortune-overall-unit">分</span></span>
              <span class="fortune-overall-label">今日综合</span>
            </div>
            <span class="pill">${escapeHtml(formatDateDisplaySlash(new Date()))}</span>
          </div>
          <div class="cat-showcase cat-showcase--home">
            <div class="cat-stage cat-stage--home">
              <div class="cat-glow"></div>
              <div class="cat-sparkles"><span></span><span></span><span></span></div>
              <div class="cat-mascot-wrap">${catMascotSvg(vid)}</div>
            </div>
            <div class="fortune-scroll fortune-scroll--tall">
              <div class="ft-title">猫咪的悄悄话</div>
              <p class="p fortune-whisper">${escapeHtml(f.whisper)}</p>
              <div class="fortune-lucky-meta">
                <div class="fortune-lucky-row">
                  <span class="fortune-lucky-label">今日幸运颜色</span>
                  <span class="fortune-lucky-swatch" style="background:${escapeHtml(f.luckyColorHex)}" title="${escapeHtml(f.luckyColorName)}"></span>
                  <span class="fortune-lucky-value">${escapeHtml(f.luckyColorName)}</span>
                </div>
                <div class="fortune-lucky-row">
                  <span class="fortune-lucky-label">今日幸运数字</span>
                  <span class="fortune-lucky-value fortune-lucky-num">${f.luckyNumber}</span>
                </div>
              </div>
            </div>
            <div class="crystal-orb crystal-orb--home" title="水晶球"></div>
          </div>
          ${renderFortuneScoreBars(f)}
          <div style="height:14px"></div>
          <div class="row">
            <button type="button" class="btn ghost" id="btnHomeToCat" style="padding:8px 14px;font-size:12px;">去找小猫</button>
          </div>
        </div>
        <div class="card">
          <div class="h1" style="font-size:1.15rem;">魔法入口</div>
          <div class="moduleGrid">
            ${modules
              .map(
                (m) => `
                <div class="module module-name-only" data-module="${m.id}">
                  <div class="name">${escapeHtml(m.name)}</div>
                </div>`
              )
              .join("")}
          </div>
        </div>
      </div>
    </div>
  `;
}

function buildTarotDeckCardsHtml(deckDisplay, opts) {
  const tickSeed = opts && opts.shufflingTickSeed != null ? opts.shufflingTickSeed >>> 0 : null;
  const reduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const useJam = tickSeed != null && !reduceMotion;
  const arr = Array.isArray(deckDisplay) ? deckDisplay : [];
  return arr
    .map((c, i) => {
      let jamClass = "";
      let jamStyle = "";
      if (useJam) {
        jamClass = " tcard--jam";
        const tf = mahjongShuffleTransform(tickSeed, i, c.id);
        const zi = mahjongShuffleZIndex(tickSeed, i, c.id);
        jamStyle = ` style="transform:${tf};z-index:${zi};"`;
      }
      return `<div class="tcard back${jamClass}"${jamStyle} data-cardid="${escapeHtml(c.id)}" title="${escapeHtml(c.name)}">
        <div class="sym">猫卜</div>
      </div>`;
    })
    .join("");
}

function renderTarot() {
  const t = state.tarot;
  const n = t.drawCount;
  const phase = t.phase;
  const slotsN = positionsForDrawCount(n).length;
  const readingInner = t.reading ? renderReadingArea(t.reading) : "";
  const readingHtml = (() => {
    if (!t.reading) return "";
    if (!t.readingRevealed) {
      return `
        <div class="reading-area-shell" id="readingArea">
          <div class="tarot-reading-blurhost" aria-hidden="true">${readingInner}</div>
          <div class="tarot-reading-smoke" id="tarotReadingVeil" role="button" tabindex="0">
            <div class="tarot-smoke-particles" aria-hidden="true"></div>
            <p class="tarot-reading-smoke-tip">星尘萦绕，轻触迷雾揭晓解读</p>
          </div>
        </div>`;
    }
    return `<div id="readingArea">${readingInner}</div>`;
  })();
  const deckDisplayCount = Array.isArray(t.deckDisplay) ? t.deckDisplay.length : 0;
  const remainingCount = Array.isArray(t.remaining) ? t.remaining.length : 0;
  const slotsHtml = Array.from({ length: slotsN }, (_, i) => {
    const d = t.drawn[i];
    const pos = t.positions[i] || `位${i + 1}`;
    if (!d) {
      return `<div class="slot"><div class="pos">${escapeHtml(pos)}</div><div class="content">等待被抽到的能量...</div></div>`;
    }
    const orientText = d.reversed ? "逆位" : "正位";
    const keys = orientKeywords(d.keywords, d.reversed).slice(0, 3).join("、");
    return `
      <div class="slot">
        <div class="pos">${escapeHtml(pos)}</div>
        <div class="content">
          <b>${escapeHtml(d.name)}</b>（${escapeHtml(orientText)}）<br/>
          <span style="color:var(--sun-deep);font-weight:800;">关键词：${escapeHtml(keys)}</span>
        </div>
      </div>`;
  }).join("");

  const deckDisplay = Array.isArray(t.deckDisplay) ? t.deckDisplay : [];
  const deckCards = buildTarotDeckCardsHtml(
    deckDisplay,
    phase === "shuffling" && typeof t.seed === "number"
      ? { shufflingTickSeed: (t.seed ^ 0xa5a5a5a5) >>> 0 }
      : undefined
  );

  const canDraw = phase === "draw";

  return `
    <div class="shell">
      ${renderTopbar()}
      ${renderTarotCatStrip()}
      <div class="grid2">
        <div class="card">
          <div class="h1" style="font-size:20px;margin-bottom:10px;">塔罗占卜</div>
          <div class="field">
            <div class="label">你的问题（越具体越好）</div>
            <textarea id="questionInput" spellcheck="false" placeholder="例如：我和他接下来几周的发展会怎样？/我该如何选择工作方向？">${escapeHtml(t.question || "")}</textarea>
          </div>
          <div class="row" style="margin-bottom:10px;">
            <span class="pill">选择抽牌张数</span>
            <button class="btn ghost" id="setDraw1">1张</button>
            <button class="btn ghost" id="setDraw3">3张</button>
            <button class="btn ghost" id="setDraw5">5张</button>
          </div>
          <div class="row" style="margin-bottom:8px;">
            <button class="btn" id="btnShuffle">${phase === "idle" ? "开始洗牌" : (phase === "shuffling" ? "正在洗..." : "重来一次")}</button>
            <button class="btn secondary" id="btnBackHome">返回首页</button>
          </div>
          <div class="hint">
            交互说明：点击“开始洗牌”后小猫会自动洗牌；接着会提示你抽取指定张数。每点击一次牌阵，抽到一张。
          </div>
          <div style="height:12px"></div>

          <div class="slots">
            ${slotsHtml}
          </div>
          ${readingHtml || `<div id="readingArea"></div>`}
        </div>
        <div class="card">
          <div class="hint" style="margin-bottom:10px;">
            当前状态：
            <b>${phase === "idle" ? "待洗牌" : phase === "shuffling" ? "洗牌中" : phase === "draw" ? `抽牌进行中（${t.drawn.length}/${n}）` : phase === "reading" ? "解读中" : phase === "done" && t.reading && !t.readingRevealed ? "待揭晓" : "已完成"}</b>
          </div>
          <div class="hint" style="margin-top:-2px;margin-bottom:10px;">
            牌阵显示：<b>${deckDisplayCount}</b> 张
            ${deckDisplayCount === 0 ? '<span style="color:rgba(255,107,107,.95);font-weight:900;">（空牌阵：请重来一次）</span>' : ''}
          </div>
          <div class="hint" style="margin-top:-6px;margin-bottom:10px;">
            可抽牌堆：<b>${remainingCount}</b> 张
          </div>
          <div class="tarotDeck${phase === "shuffling" ? " tarotDeck--shuffling" : ""}" id="deckGrid" data-can-draw="${canDraw ? "1" : "0"}">
            ${deckCards || ""}
          </div>
          ${phase === "shuffling" ? `<div class="row" style="margin-top:12px;"><button type="button" class="btn secondary" id="btnSkipShuffle">跳过洗牌，直接抽牌</button></div>` : ""}
          <div style="height:10px"></div>
          <div class="hint" id="tarotHint">
            ${phase === "idle" ? "准备好后，点击左侧“开始洗牌”。" : phase === "shuffling" ? "牌阵正在打乱，请看右侧动效；结束后面向牌墙点选抽牌，也可点「跳过洗牌」。" : phase === "draw" ? "从右侧牌墙里点任意牌背开始抽牌（每次一张，直到抽满）。" : phase === "reading" ? "让玄学慢一点，但解读更清楚。" : phase === "done" && t.reading && !t.readingRevealed ? "解读已生成，到左侧轻触迷雾揭晓。" : "如果想换问题，点击“重来一次”。"}
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderArchive() {
  const p = state.profile || {};
  return `
    <div class="shell">
      ${renderTopbar()}
      <div class="grid2">
        <div class="card hero">
          <div class="h1" style="font-size:22px;">档案</div>
          <p class="p">你的出生信息与昵称会用于：星盘/八字/合盘，以及社区发布。</p>
          <div style="height:12px"></div>
          <div class="row">
            <span class="pill">出生：${escapeHtml(formatBirthStoredForDisplay(p.birthDateTime) || "未填写")}</span>
            <span class="pill">性别：${escapeHtml(p.gender || "-")}</span>
          </div>
          <div style="height:10px"></div>
          <div class="hint">出生地：${escapeHtml(p.birthCity || "-")}；居住地：${escapeHtml(p.residenceCity || "-")}</div>
        </div>
        <div class="card">
          <div class="h1" style="font-size:18px;margin-bottom:10px;">你的小猫标记</div>
          <div class="hint">昵称：<b>${escapeHtml(p.nickname || "（未设置）")}</b></div>
          <div style="height:12px"></div>
          <button class="btn secondary" id="btnEditProfile">编辑档案</button>
        </div>
      </div>
    </div>
  `;
}

function renderMine() {
  const deep = safeJsonParse(localStorage.getItem(LS.deepseek)) || { apiKey: "", endpoint: "", model: "" };
  const forceLocal = CATARCANA.forceLocalReadings !== false;
  const deepseekCard = forceLocal
    ? `<div class="card">
          <div class="h1" style="font-size:18px;margin-bottom:10px;">解读模式</div>
          <p class="p">当前为<strong>本地随机模板</strong>：星盘、八字、首页运势等会在<strong>每次刷新页面</strong>后换一版；塔罗、合盘、六爻每次操作也会换文案。</p>
          <div class="hint">如需接入 DeepSeek，请在 <code>web/config.js</code> 里设置 <code>forceLocalReadings: false</code> 并保存后刷新。</div>
        </div>`
    : `<div class="card">
          <div class="h1" style="font-size:18px;margin-bottom:10px;">DeepSeek（测试模式）</div>
          <div class="field">
            <div class="label">API Key（不安全：会存到浏览器本地）</div>
            <input id="deepseekKey" value="${escapeHtml(deep.apiKey || "")}" placeholder="sk-..." />
          </div>
          <div class="field">
            <div class="label">Endpoint</div>
            <input id="deepseekEndpoint" value="${escapeHtml(deep.endpoint || "https://api.deepseek.com/chat/completions")}" />
          </div>
          <div class="field">
            <div class="label">Model</div>
            <input id="deepseekModel" value="${escapeHtml(deep.model || "deepseek-chat")}" />
          </div>
          <div class="row">
            <button class="btn" id="btnSaveDeepseek">保存 DeepSeek 配置</button>
            <button class="btn ghost" id="btnUseLocalInstead">只用本地模板</button>
          </div>
          <div style="height:10px"></div>
          <div class="hint">若不填 Key：塔罗等使用本地玄学模板；每次解读会带时间盐，措辞也会变化。</div>
        </div>`;
  return `
    <div class="shell">
      ${renderTopbar()}
      <div class="grid2">
        <div class="card hero">
          <div class="h1" style="font-size:22px;">我的</div>
          <p class="p">这里可以管理档案${forceLocal ? "与查看本地塔罗记录" : "、DeepSeek（可选）以及查看本地塔罗记录"}。</p>
          <div style="height:12px"></div>
          <div class="hint">当前档案：<b>${escapeHtml(state.profile?.nickname || "本地用户")}</b>（仅保存在本机浏览器）</div>
        </div>
        ${deepseekCard}
      </div>
      <div style="height:16px"></div>
      <div class="card">
        <div class="h1" style="font-size:18px;margin-bottom:10px;">本地塔罗记录</div>
        <div class="hint">（MVP：只保存在浏览器本地）</div>
        <div style="height:10px"></div>
        <div id="tarotHistory"></div>
      </div>
    </div>
  `;
}

function renderCommunity() {
  return `
    <div class="shell">
      ${renderTopbar()}
      <div class="grid2">
        <div class="card hero">
          <div class="h1" style="font-size:22px;">社区</div>
          <p class="p">发布你的心事，让同频的人在魔法世界里相互照亮。</p>
          <div style="height:12px"></div>
          <div class="hint">
            当前版本为<strong>本地档案模式</strong>，未连接账号系统；社区发帖与云端动态已关闭。欢迎先在首页体验塔罗、星盘与猫咪陪伴。
          </div>
        </div>
        <div class="card">
          <div class="h1" style="font-size:18px;margin-bottom:10px;">发帖</div>
          <div class="field">
            <div class="label">内容</div>
            <textarea id="postContent" spellcheck="false" placeholder="（社区暂未开放）" disabled></textarea>
          </div>
          <div class="row">
            <button class="btn" id="btnCreatePost" disabled>发布</button>
          </div>
          <div style="height:10px"></div>
          <div class="hint" id="communityError" style="display:none;color:rgba(255,107,107,.95);font-weight:900;"></div>
        </div>
      </div>
      <div style="height:16px"></div>
      <div class="card">
        <div class="h1" style="font-size:18px;margin-bottom:10px;">最新动态</div>
        <div id="communityFeed" class="hint">暂无云端动态。</div>
      </div>
    </div>
  `;
}

function renderBottomTabs() {
  const items = [
    { id: "home", label: "首页" },
    { id: "archive", label: "档案" },
    { id: "community", label: "社区" },
    { id: "mine", label: "我的" }
  ];
  const active = state.tab;
  return `
    <div class="tabs">
      <div class="tabbar">
        ${items
          .map((t) => {
            const cls = t.id === active ? "tab active" : "tab";
            return `<div class="${cls}" data-tab="${t.id}">${t.label}</div>`;
          })
          .join("")}
      </div>
    </div>
  `;
}

function readingParagraphsDuplicate(a, b) {
  const x = String(a || "")
    .trim()
    .replace(/\s+/g, " ");
  const y = String(b || "")
    .trim()
    .replace(/\s+/g, " ");
  if (!x || !y) return true;
  if (x === y) return true;
  if (x.includes(y) || y.includes(x)) return true;
  const n = Math.min(48, x.length, y.length);
  if (n >= 24 && x.slice(0, n) === y.slice(0, n)) return true;
  return false;
}

/** 牌位块里 bold 行与正文若重复同一句（模型/本地模板常把 one_sentence 再写进 text），只保留一句 */
function stripDuplicateOpeningLine(headline, body) {
  const head = String(headline || "").trim();
  let rest = String(body || "").trim();
  if (!rest) return "";
  if (!head) return rest;
  if (rest === head) return "";
  if (rest.startsWith(head)) {
    rest = rest.slice(head.length).trim();
    return rest.replace(/^[。，；、\s]+/, "");
  }
  return rest;
}

function renderReadingArea(parsed) {
  if (!parsed) return "";
  const summaryFallback = String(parsed.summary || "").trim();
  const direct =
    String(parsed.directAnswer || parsed.direct_answer || "").trim() || summaryFallback;
  let secondText = String(parsed.interpretation || "").trim();
  if (!secondText) {
    const alt = summaryFallback;
    if (alt && !readingParagraphsDuplicate(alt, direct)) secondText = alt;
  }
  const cards = parsed.cards || parsed.details || [];

  const isDeep = Array.isArray(parsed.cards);

  const blocks = (() => {
    if (isDeep) {
      return cards
        .map((c) => {
          const one = c.one_sentence || c.oneSentence || "";
          const bodyOnly = stripDuplicateOpeningLine(one, c.text || "");
          return `
            <div class="readingBlock">
              <div class="title">${escapeHtml(c.position || "")}</div>
              <div class="text">
                <b>${escapeHtml(one)}</b><br/>
                ${bodyOnly ? `${escapeHtml(bodyOnly)}<br/>` : ""}
                <div style="margin-top:8px;color:rgba(140,247,211,.95);font-weight:900;">建议：${escapeHtml(c.advice || "")}</div>
              </div>
            </div>`;
        })
        .join("");
    }
    const localDetails = parsed.details || [];
    return localDetails
      .map((d) => {
        const one = d.oneSentence || "";
        const bodyOnly = stripDuplicateOpeningLine(one, d.text || "");
        return `
          <div class="readingBlock">
            <div class="title">${escapeHtml(d.position || "")}</div>
            <div class="text">
              <b>${escapeHtml(one)}</b><br/>
              ${bodyOnly ? escapeHtml(bodyOnly) : ""}
            </div>
          </div>`;
      })
      .join("");
  })();

  const showSecond = !!secondText && !readingParagraphsDuplicate(direct, secondText);

  return `
    <div class="reading-area-inner">
      <div class="reading-direct">${escapeHtml(direct)}</div>
      ${showSecond ? `<div class="reading-interpretation">${escapeHtml(secondText)}</div>` : ""}
      ${blocks}
    </div>
  `;
}

const ZODIAC_SIGNS = [
  "白羊座 Aries",
  "金牛座 Taurus",
  "双子座 Gemini",
  "巨蟹座 Cancer",
  "狮子座 Leo",
  "处女座 Virgo",
  "天秤座 Libra",
  "天蝎座 Scorpio",
  "射手座 Sagittarius",
  "摩羯座 Capricorn",
  "水瓶座 Aquarius",
  "双鱼座 Pisces"
];

const PLANET_REP = {
  sun: { cn: "太阳", rep: "自我/生命力/目标" },
  moon: { cn: "月亮", rep: "情绪/内在安全感/直觉" },
  mercury: { cn: "水星", rep: "沟通/思维方式/学习" },
  venus: { cn: "金星", rep: "审美/关系/付出与接受" },
  mars: { cn: "火星", rep: "行动力/欲望/冲劲" },
  jupiter: { cn: "木星", rep: "成长/机遇/信念" },
  saturn: { cn: "土星", rep: "边界/责任/长期结果" },
  uranus: { cn: "天王星", rep: "变化/突破/自由" },
  neptune: { cn: "海王星", rep: "理想/共情/潜意识" },
  pluto: { cn: "冥王星", rep: "深层转化/权力感/重生" }
};

const ZODIAC_EMOJI = ["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"];

const PLANET_WHEEL_META = {
  sun: { short: "日", color: "#f4b23e" },
  moon: { short: "月", color: "#8ec5ff" },
  mercury: { short: "水", color: "#9fdcbf" },
  venus: { short: "金", color: "#f8a8c8" },
  mars: { short: "火", color: "#ff7b7b" },
  jupiter: { short: "木", color: "#c9a86c" },
  saturn: { short: "土", color: "#b8c4d4" },
  uranus: { short: "天", color: "#7ee8e8" },
  neptune: { short: "海", color: "#9b8cff" },
  pluto: { short: "冥", color: "#d4a0c8" }
};

function formatDms(deg) {
  const d = Math.floor(deg);
  const m = Math.min(59, Math.round((deg - d) * 60));
  return { label: `${d}°${m}'` };
}

function signElementKey(signIdx) {
  const m = ["fire", "earth", "air", "water", "fire", "earth", "air", "water", "fire", "earth", "air", "water"];
  return m[signIdx % 12];
}

function elementPercentagesFromPlanets(planets) {
  const raw = { fire: 0, earth: 0, air: 0, water: 0 };
  for (const p of planets) {
    raw[signElementKey(p.signIndex)]++;
  }
  const n = planets.length || 1;
  const keys = ["fire", "earth", "air", "water"];
  let pts = keys.map((k) => Math.round((raw[k] / n) * 100));
  const s = pts.reduce((a, b) => a + b, 0);
  if (s !== 100 && pts.length) pts[0] += 100 - s;
  const labels = { fire: "火象", earth: "土象", air: "风象", water: "水象" };
  const colors = { fire: "#ff8a80", earth: "#d4a574", air: "#7ecf9a", water: "#7eb8ff" };
  let dom = "fire";
  let max = -1;
  keys.forEach((k, i) => {
    if (pts[i] > max) {
      max = pts[i];
      dom = k;
    }
  });
  return { raw, pct: { fire: pts[0], earth: pts[1], air: pts[2], water: pts[3] }, labels, colors, dominant: dom };
}

function majorAspectBetween(lon1, lon2) {
  let diff = Math.abs(lon1 - lon2) % 360;
  if (diff > 180) diff = 360 - diff;
  const orb = 7;
  const defs = [
    { a: 0, name: "合相" },
    { a: 60, name: "六分相" },
    { a: 90, name: "刑相" },
    { a: 120, name: "三分相" },
    { a: 180, name: "对冲" }
  ];
  for (const def of defs) {
    const o = Math.abs(diff - def.a);
    if (o <= orb) return { type: def.name, angle: def.a, orb: o.toFixed(1) };
  }
  return null;
}

function buildPlanetAspects(planets) {
  const list = [];
  for (let i = 0; i < planets.length; i++) {
    for (let j = i + 1; j < planets.length; j++) {
      const a = majorAspectBetween(planets[i].longitude, planets[j].longitude);
      if (a)
        list.push({
          fromKey: planets[i].key,
          toKey: planets[j].key,
          ...a
        });
    }
  }
  return list;
}

function uidOrGuest() {
  try {
    let id = localStorage.getItem(LS.deviceId);
    if (!id) {
      id = `local_${nowTs().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(LS.deviceId, id);
    }
    return id;
  } catch {
    return "guest";
  }
}

function resolveCityCoords(city) {
  const map = {
    "韩城市": { lat: 35.5, lon: 109.9 },
    "西安市": { lat: 34.26, lon: 108.94 }
  };
  return map[city] || { lat: 34.26, lon: 108.94 };
}

function profileHash(profile) {
  if (!profile) return "noprof";
  const t = profile.birthDateTime || "";
  const b = profile.birthCity || "";
  const r = profile.residenceCity || "";
  return hashToInt(`${t}|${b}|${r}|${uidOrGuest()}`);
}

function chartEntropySeed(profile) {
  return hashToInt(`${profileHash(profile)}|${state.sessionRoll}`);
}

function computeNatalChart(profile) {
  const seed = chartEntropySeed(profile);
  const rnd = mulberry32(seed);

  const ascSignIdx = Math.floor(rnd() * 12);
  const ascDegInSign = rnd() * 30;
  const ascLongitude = ascSignIdx * 30 + ascDegInSign;
  const ascDms = formatDms(ascDegInSign);

  const planetKeys = Object.keys(PLANET_REP);
  const planets = planetKeys.map((key) => {
    const signIdx = Math.floor(rnd() * 12);
    const degInSign = rnd() * 30;
    const longitude = signIdx * 30 + degInSign;
    const sector = Math.floor(((longitude - ascLongitude + 360) % 360) / 30);
    const house = sector + 1;
    const dms = formatDms(degInSign);

    return {
      key,
      name: PLANET_REP[key].cn,
      sign: ZODIAC_SIGNS[signIdx].split(" ")[0],
      signIndex: signIdx,
      longitude,
      degreeInSign: degInSign,
      degreeLabel: dms.label,
      house,
      motion: rnd() > 0.15 ? "顺行" : "逆行",
      representation: PLANET_REP[key].rep,
      aspects: []
    };
  });

  for (const p of planets) {
    const asp = [];
    for (const other of planets) {
      if (other.key === p.key) continue;
      const aspData = majorAspectBetween(p.longitude, other.longitude);
      if (aspData) {
        asp.push({
          to: other.key,
          toName: other.name,
          type: aspData.type,
          angle: aspData.angle,
          orb: aspData.orb,
          separating: mulberry32(hashToInt(`${p.key}|${other.key}|sep|${state.sessionRoll}`))() > 0.5
        });
      }
    }
    asp.sort((a, b) => Math.abs(parseFloat(a.orb) - parseFloat(b.orb)));
    p.aspects = asp.slice(0, 8);
  }

  const moodBank = [
    "你正在走向“更清晰的自我与边界”，越诚实越顺。",
    "能量在“慢慢变稳”，别急着证明，先把日常做好。",
    "你会在选择与行动之间找到节奏：先定方向，再加速度。"
  ];
  const summary = moodBank[Math.floor(rnd() * moodBank.length)];

  const themes = {
    career: ["事业适合走“长期主义”，别被短期噪音牵走。", "越把目标写下来，越能看到机会。", "合作会比单打独斗更容易打开局面。"],
    study: ["学习会更吃“方法”，而不是只靠用力。", "适合整理知识框架，把碎片变成系统。", "把练习拆小，你会进步得更快。"],
    love: ["关系里最需要的是“温柔的界限”，越清楚越安心。", "慢一点也没关系，真诚会让你更靠近对的人。", "沟通能救很多误会：说清楚比猜更好。"],
    friendship: ["朋友会在“关键时刻”出现，保持联系就会得到支持。", "别把情绪憋着，找一个可靠的人聊聊。", "你会吸引到同频的人：做真实的你就够了。"]
  };

  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

  const transits = [
    "未来一段时间，你会更关注价值感与安全感，做取舍会更果断。",
    "你的运势偏向“先铺路后见光”，只要持续，就会越来越亮。",
    "小心情绪带来的误判：先确认事实，再做决定。"
  ][Math.floor(rnd() * 3)];

  const bigLuck = [
    { period: "当前阶段", title: "理清方向", text: "把目标具体化，你会更快进入状态。" },
    { period: "接下来1-3年", title: "稳步生长", text: "训练能力与圈子，长期收益明显。" },
    { period: "3-6年", title: "转向与升级", text: "可能遇到身份/环境的变化，抓住机会。" },
    { period: "6年以上", title: "深层成就", text: "更适合沉淀与建立自己的方法体系。" }
  ];

  const elem = elementPercentagesFromPlanets(planets);
  const domLabel = elem.labels[elem.dominant];
  const elementSummary = `${domLabel}星座占比偏高，整体气质更偏「${
    elem.dominant === "fire" ? "动力与行动" : elem.dominant === "earth" ? "务实与结构" : elem.dominant === "air" ? "连接与想法" : "感受与直觉"
  }」。`;

  return {
    system: "西洋占星（演示盘：本地随机占位，非真实天文历）",
    seed,
    ascendant: {
      sign: ZODIAC_SIGNS[ascSignIdx].split(" ")[0],
      signIndex: ascSignIdx,
      longitude: ascLongitude,
      degreeLabel: ascDms.label,
      emoji: ZODIAC_EMOJI[ascSignIdx]
    },
    aspectLines: buildPlanetAspects(planets),
    planets,
    elements: elem,
    elementSummary,
    summary,
    interpretations: {
      career: pick(themes.career),
      study: pick(themes.study),
      love: pick(themes.love),
      friendship: pick(themes.friendship)
    },
    transits,
    bigLuck
  };
}

function computeBaziChart(profile) {
  const seed = chartEntropySeed(profile);
  const rnd = mulberry32(seed);

  const stems = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];
  const branches = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];

  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const stemBranch = () => `${pick(stems)}${pick(branches)}`;

  const year = stemBranch();
  const month = stemBranch();
  const day = stemBranch();
  const time = stemBranch();

  const dayStem = day.slice(0, 1);
  const dayBranch = day.slice(1, 2);
  const element =
    ["甲", "乙"].includes(dayStem) ? "木" : ["丙", "丁"].includes(dayStem) ? "火" : ["戊", "己"].includes(dayStem) ? "土" : ["庚", "辛"].includes(dayStem) ? "金" : "水";
  const yangStems = ["甲", "丙", "戊", "庚", "壬"];
  const polarity = yangStems.includes(dayStem) ? "阳" : "阴";
  const dayMasterLine = `${polarity}${element}`;

  const elementTips = {
    木: ["你的核心能量偏向成长与选择，贵在坚持与自我更新。", "适合做长期规划，并允许自己阶段性调整。"],
    火: ["你的能量更像点燃与表达，勇敢行动会把机会带来。", "注意别因急而跳过细节，越稳越旺。"],
    土: ["你更擅长把事做扎实，边界感会保护你的运势。", "越把节奏放对，长期结果越可观。"],
    金: ["你擅长筛选与定规则，靠清晰就能赢得信任。", "别把压力都扛在自己身上，适度求助更顺。"],
    水: ["你更依赖直觉与连接，合适的环境会让你更灵动。", "注意情绪流动：及时复盘比硬撑更好。"]
  };

  const tips = elementTips[element] || elementTips.水;

  const patternBank = [
    {
      bracket: "气机流通 · 先稳后进",
      pattern: "食神生财 · 财喜食伤",
      detail:
        "资源与表达之间较容易形成正向循环：把擅长的事产品化、流程化，比单纯冲刺更容易见到回报。注意别因贪多而分散火力。"
    },
    {
      bracket: "贵人暗助 · 宜借势",
      pattern: "官印相生 · 印护日主",
      detail:
        "学习与规则感会托住你的底气，适合在体系内成长或找靠谱前辈带路。压力来临时，先把「可交付的一步」写清楚。"
    },
    {
      bracket: "先破后立 · 敢变才顺",
      pattern: "伤官配印 · 以学制伤",
      detail:
        "想法多、节奏快时，用学习与复盘来收束锋芒，会更受欢迎。适合创意、内容、产品类工作，忌口舌硬顶。"
    }
  ];
  const pat = patternBank[Math.floor(rnd() * patternBank.length)];

  const bodyTypes = ["身弱型", "身强型", "中和型"];
  const bodyType = bodyTypes[Math.floor(rnd() * bodyTypes.length)];
  const favorPairs = [
    { favor: "火、土", colors: ["#e8a090", "#c4a574"], dirs: ["南方", "出生地"], nums: ["2", "8"] },
    { favor: "金、水", colors: ["#c8b8a0", "#7eb8d4"], dirs: ["西方", "近水之地"], nums: ["6", "9"] },
    { favor: "木、火", colors: ["#9fd9a8", "#f0a080"], dirs: ["东方", "东南"], nums: ["3", "7"] }
  ];
  const fx = favorPairs[Math.floor(rnd() * favorPairs.length)];

  const industries = [
    "公职 / 监管 / 教育等「规则+表达」并重的领域",
    "专业服务（咨询、设计、法务）与项目制交付",
    "自主创业 / 自由职业：先小闭环再扩张"
  ];
  const industryPick = industries[Math.floor(rnd() * industries.length)];
  const spouseElem = pick(["木", "火", "土", "金", "水"]);
  const partnerLine = `配偶星偏属「${spouseElem}」：相处宜讲清楚期待，慢热反而更稳。`;

  const tenGodNames = ["比肩", "劫财", "食神", "伤官", "偏财", "正财", "七杀", "正官", "偏印", "正印"];
  const tenColors = ["#a67c52", "#d4a574", "#7ecf9a", "#f0a080", "#e8c547", "#c9a86c", "#c45c5c", "#6b8cae", "#9b8cff", "#7eb8d4"];
  const tenIcons = ["☁", "⚡", "🍚", "✎", "💰", "◆", "⚔", "⚖", "📘", "📜"];
  const weights = Array.from({ length: 10 }, () => rnd());
  const wSum = weights.reduce((a, b) => a + b, 0);
  let tenPct = weights.map((w) => Math.round((w / wSum) * 100));
  let drift = 100 - tenPct.reduce((a, b) => a + b, 0);
  tenPct[0] += drift;
  const tenGods = tenGodNames.map((name, i) => ({
    name,
    pct: tenPct[i],
    color: tenColors[i],
    icon: tenIcons[i]
  }));

  const shenPools = [
    { cat: "贵人助力", emoji: "✋", pool: ["天乙贵人", "文昌", "天德"] },
    { cat: "事业声望", emoji: "💼", pool: ["将星", "金舆", "驿马"] },
    { cat: "性情才智", emoji: "💡", pool: ["华盖", "学堂", "词馆"] }
  ];
  const shensha = shenPools.map((s) => {
    const n = 1 + Math.floor(rnd() * 2);
    const tags = [];
    const copy = [...s.pool];
    for (let i = 0; i < n && copy.length; i++) {
      tags.push(copy.splice(Math.floor(rnd() * copy.length), 1)[0]);
    }
    return { category: s.cat, emoji: s.emoji, tags };
  });

  const pillarLabels = [
    { key: "year", pos: "年柱", shishen: pick(["偏财", "正官", "七杀", "正印"]) },
    { key: "month", pos: "月柱", shishen: pick(["食神", "伤官", "劫财", "正财"]) },
    { key: "day", pos: "日柱", shishen: "日主" },
    { key: "time", pos: "时柱", shishen: pick(["比肩", "偏印", "正官", "伤官"]) }
  ];
  const pillarMap = { year, month, day, time };
  const defSnippets = {
    食神: "代表才华输出与福气感，宜温和表达、细水长流。",
    伤官: "代表突破与表达欲，宜导向创作与解决问题，忌尖刻。",
    正官: "代表秩序与责任，宜守约、重承诺。",
    七杀: "代表压力与魄力，宜运动与目标拆解。",
    正财: "代表稳定进账与务实，宜记账与规划。",
    偏财: "代表机会流与社交财，宜把握节奏。",
    正印: "代表学习与庇护，宜进修与休息。",
    偏印: "代表洞察与偏门学，宜独处思考。",
    比肩: "代表同辈与自主，宜合作边界。",
    劫财: "代表竞争与冲劲，宜化冲为动。",
    日主: "代表自我与立场，是所有十神的参照点。"
  };
  const pillarReads = pillarLabels.map((pl) => {
    const gz = pillarMap[pl.key];
    const sh = pl.shishen;
    const def = defSnippets[sh] || defSnippets.日主;
    const reading =
      pl.key === "day"
        ? `日柱为「${gz}」，${dayMasterLine}：${tips[0]}`
        : `「${gz}」落${pl.pos.replace("柱", "")}，${sh}气显现：适合在人际与事务中找到${pick(["缓冲", "支点", "节奏"])}，不必一次到位。`;
    return { ...pl, ganzhi: gz, definition: def, reading };
  });

  const luck = [];
  const taglines = [
    "福慧渐开",
    "稳扎稳打",
    "破局立新",
    "蓄势待发",
    "贵人暗助",
    "财官可期",
    "修身进德",
    "晚运见光",
    "气机渐畅",
    "宜学宜进",
    "守正待时",
    "人缘转暖",
    "事业爬坡",
    "心定事成",
    "小步快跑",
    "厚积薄发",
    "稳中求胜",
    "顺势而为",
    "静水流深",
    "光而不耀"
  ];
  for (let i = 0; i < 20; i++) {
    const a1 = 1 + i * 5;
    const a2 = a1 + 4;
    luck.push({
      period: `${a1}-${a2}岁`,
      label: `${pick(stems)}${pick(branches)}`,
      score: 52 + Math.floor(rnd() * 46),
      title: taglines[i % taglines.length],
      text: "把当下做扎实，你会在下一段得到更大的回报。"
    });
  }

  const liunian = [];
  const y0 = new Date().getFullYear();
  for (let i = 0; i < 6; i++) {
    const y = y0 + i;
    liunian.push({
      year: y,
      label: `${pick(stems)}${pick(branches)}`,
      score: 48 + Math.floor(rnd() * 45),
      hint: pick(["宜守不宜攻", "利学习拓展", "注意作息", "人缘转暖", "财务宜规划"])
    });
  }

  return {
    seed,
    pillars: { year, month, day, time },
    dayElement: element,
    dayStem,
    dayBranch,
    dayPillar: day,
    dayMasterLine,
    headerSubtitle: `日元为「${dayStem}」，属${dayMasterLine}，如${element === "土" ? "大地之土，宜承载与沉淀" : element === "水" ? "流水之势，宜顺势而变" : element === "木" ? "春木之气，宜生发与修剪" : element === "火" ? "明火之象，宜表达与节制" : "金石之性，宜分明与收敛"}。`,
    patternBracket: pat.bracket,
    patternName: pat.pattern,
    patternDetail: pat.detail,
    bodyType,
    favorElements: fx.favor,
    luckyColorHex: fx.colors,
    luckyDirs: fx.dirs,
    luckyNums: fx.nums,
    industryHint: industryPick,
    partnerHint: partnerLine,
    tenGods,
    shensha,
    pillarReads,
    summary: `你此刻的能量像是“${element}”在推动：${tips[0]}`,
    tips,
    luck,
    liunian
  };
}

function generateLiuqiaoAsk(profile, question) {
  const seed = hashToInt(`${uidOrGuest()}|${profileHash(profile)}|${question || ""}|${nowTs()}`);
  const rnd = mulberry32(seed);

  const trigrams = [
    { key: "乾", name: "乾" },
    { key: "兑", name: "兑" },
    { key: "离", name: "离" },
    { key: "震", name: "震" },
    { key: "巽", name: "巽" },
    { key: "坎", name: "坎" },
    { key: "艮", name: "艮" },
    { key: "坤", name: "坤" }
  ];
  const upper = trigrams[Math.floor(rnd() * 8)].name;
  const lower = trigrams[Math.floor(rnd() * 8)].name;

  const hexNames = [
    "天地之间的信号正在变清晰",
    "你需要把选择收拢到可掌控的范围",
    "变化会发生，但路径由你决定"
  ];
  const summary = hexNames[Math.floor(rnd() * hexNames.length)];

  const movingIndex = Math.floor(rnd() * 6);
  const lineTexts = [
    "基础与起点：先把自己站稳，再谈变化。",
    "当下选择：别急着证明，先把关键点说清楚。",
    "隐性阻力：你以为的困难可能是信息不完整。",
    "推进时机：该做的行动要落到细节。",
    "结果走向：好消息在“持续”里，而不是一次性爆发。",
    "后续提醒：保持弹性与边界，你会更轻松。"
  ];

  const lines = [];
  for (let i = 0; i < 6; i++) {
    const yinYang = rnd() < 0.5 ? "阴" : "阳";
    lines.push({
      i: i + 1,
      yinYang,
      moving: i === movingIndex,
      text: lineTexts[i] || lineTexts[0],
      advice:
        yinYang === "阴"
          ? "把行动变小、把节奏变稳，你会更顺。"
          : "把想法说出口，并给出下一步动作。"
    });
  }

  return {
    seed,
    hex: { upper, lower, name: `（${upper}上${lower}下）六爻问卜` },
    summary,
    movingIndex: movingIndex + 1,
    lines
  };
}

function computeCompatibility(profile1, profile2, runNonce) {
  const nonce = runNonce != null ? runNonce : nowTs();
  const seed = hashToInt(
    `${uidOrGuest()}|${profileHash(profile1)}|${profile2.birthDateTime}|${profile2.residenceCity}|${profile2.nickname}|${nonce}`
  );
  const rnd = mulberry32(seed);
  const oneLine = [
    "你们的关系像在“互相校准”：越真诚越靠近。",
    "这段缘分会带来成长：先学会沟通，再谈结果。",
    "你们之间有能量牵引，但需要边界与节奏。"
  ][Math.floor(rnd() * 3)];

  const categories = [
    "吸引点：审美与价值观在悄悄对齐",
    "磨合点：表达方式不同，容易误读",
    "成长方向：把情绪说清楚，把计划落实",
    "相处节奏：慢热推进更稳"
  ];

  const pickN = (arr, n) => {
    const copy = [...arr];
    const out = [];
    while (copy.length && out.length < n) {
      out.push(copy.splice(Math.floor(rnd() * copy.length), 1)[0]);
    }
    return out;
  };

  const suggestions = [
    "每天用一句话确认感受：你在乎的点是什么。",
    "遇到冲突先停30分钟再聊，别让情绪抢走决定。",
    "把关系的“共同目标”写下来，你们会更同步。",
    "当一方需要安静时，给空间不是冷处理，而是尊重。"
  ];

  const warnings = [
    "少用猜测替代沟通：把问题讲出来会更快解决。",
    "别把过去的伤口当成现在的证据。",
    "注意权力感：别用控制换安全。"
  ];

  const relationTips = {
    summary: oneLine,
    keyPoints: pickN(categories, 3),
    advice: pickN(suggestions, 2).join("；"),
    attention: pickN(warnings, 2).join("；")
  };

  return relationTips;
}

function ensureNatalChart() {
  if (!state.profile) return null;
  const p = state.profile;
  const uid = uidOrGuest();
  const key = `natal_chart_v1_${uid}`;
  const sameKey = localStorage.getItem(`${key}_sig`) || "";
  const sig = String(chartEntropySeed(p));
  if (sameKey === sig && state.natal.chart) return state.natal.chart;

  const chart = computeNatalChart(p);
  state.natal.chart = chart;
  state.natal.selectedPlanetKey = state.natal.selectedPlanetKey || "sun";
  localStorage.setItem(`${key}_sig`, sig);
  localStorage.setItem(key, JSON.stringify(chart));
  return chart;
}

function ensureBaziChart() {
  if (!state.profile) return null;
  const p = state.profile;
  const uid = uidOrGuest();
  const key = `bazi_chart_v3_${uid}`;
  const sameKey = localStorage.getItem(`${key}_sig`) || "";
  const sig = String(chartEntropySeed(p));
  const chartOk =
    state.bazi.chart &&
    Array.isArray(state.bazi.chart.liunian) &&
    state.bazi.chart.patternBracket &&
    Array.isArray(state.bazi.chart.luck) &&
    state.bazi.chart.luck.length >= 20;
  if (sameKey === sig && chartOk) return state.bazi.chart;

  const chart = computeBaziChart(p);
  state.bazi.chart = chart;
  localStorage.setItem(`${key}_sig`, sig);
  localStorage.setItem(key, JSON.stringify(chart));
  return chart;
}

function ensureCompatStart() {
  // compat view uses state.compat.partner inputs, computed on demand
  if (!state.profile) return null;
  state.compat.result = null;
  if (!state.compat.partner.nickname) state.compat.partner.nickname = "对方";
}

function lonToWheelXY(lon, ascLon, r, cx, cy) {
  const delta = ((lon - ascLon + 360) % 360);
  const svgAngleDeg = 180 - delta;
  const rad = (svgAngleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function buildNatalWheelSvg(chart) {
  if (!chart?.planets?.length) return "";
  const cx = 210;
  const cy = 210;
  const ascLon = chart.ascendant?.longitude ?? 0;
  const R = 175;
  const rZodiac = 156;
  const rHouse = 132;
  const rPlanet = 112;
  const rAspect = 88;

  let lines = "";
  const planets = chart.planets;
  for (const a of chart.aspectLines || []) {
    const p1 = planets.find((p) => p.key === a.fromKey);
    const p2 = planets.find((p) => p.key === a.toKey);
    if (!p1 || !p2) continue;
    const xy1 = lonToWheelXY(p1.longitude, ascLon, rAspect, cx, cy);
    const xy2 = lonToWheelXY(p2.longitude, ascLon, rAspect, cx, cy);
    const warm =
      a.angle === 120 || a.angle === 60
        ? "rgba(96,220,180,.5)"
        : a.angle === 90 || a.angle === 180
          ? "rgba(255,130,120,.42)"
          : "rgba(200,205,235,.35)";
    lines += `<line x1="${xy1.x.toFixed(1)}" y1="${xy1.y.toFixed(1)}" x2="${xy2.x.toFixed(1)}" y2="${xy2.y.toFixed(1)}" stroke="${warm}" stroke-width="1.1"/>`;
  }

  let zodiacLabels = "";
  for (let i = 0; i < 12; i++) {
    const midLon = ascLon + i * 30 + 15;
    const signIdx = Math.floor(((midLon % 360) + 360) % 360 / 30) % 12;
    const label = ZODIAC_SIGNS[signIdx].split(" ")[0];
    const xy = lonToWheelXY(midLon, ascLon, rZodiac, cx, cy);
    zodiacLabels += `<text x="${xy.x.toFixed(1)}" y="${xy.y.toFixed(1)}" fill="rgba(255,255,255,.9)" font-size="10" text-anchor="middle" dominant-baseline="middle" style="font-family:system-ui,sans-serif;">${escapeHtml(label)}</text>`;
  }

  let radials = "";
  for (let i = 0; i < 12; i++) {
    const b = ascLon + i * 30;
    const outer = lonToWheelXY(b, ascLon, R - 4, cx, cy);
    const inner = lonToWheelXY(b, ascLon, R - 52, cx, cy);
    radials += `<line x1="${inner.x.toFixed(1)}" y1="${inner.y.toFixed(1)}" x2="${outer.x.toFixed(1)}" y2="${outer.y.toFixed(1)}" stroke="rgba(255,255,255,.1)" stroke-width="1"/>`;
  }

  let houseNums = "";
  for (let h = 1; h <= 12; h++) {
    const midLon = ascLon + (h - 0.5) * 30;
    const xy = lonToWheelXY(midLon, ascLon, rHouse, cx, cy);
    houseNums += `<text x="${xy.x.toFixed(1)}" y="${xy.y.toFixed(1)}" fill="rgba(130,190,255,.88)" font-size="10" text-anchor="middle" dominant-baseline="middle">${h}</text>`;
  }

  let planetGroups = "";
  for (const p of planets) {
    const meta = PLANET_WHEEL_META[p.key] || { short: "?", color: "#fff" };
    const xy = lonToWheelXY(p.longitude, ascLon, rPlanet, cx, cy);
    planetGroups += `<g class="natal-planet-hit" data-planetkey="${escapeHtml(p.key)}" style="cursor:pointer" role="button" tabindex="0">
      <circle cx="${xy.x.toFixed(1)}" cy="${xy.y.toFixed(1)}" r="14" fill="${meta.color}" opacity="0.95" stroke="rgba(255,255,255,.35)" stroke-width="1"/>
      <text x="${xy.x.toFixed(1)}" y="${xy.y.toFixed(1)}" fill="#0a1628" font-size="11" font-weight="900" text-anchor="middle" dominant-baseline="middle" style="font-family:system-ui,sans-serif;">${escapeHtml(meta.short)}</text>
    </g>`;
  }

  return `<svg class="natal-wheel-svg" viewBox="0 0 420 420" xmlns="http://www.w3.org/2000/svg" aria-label="本命盘">
    <defs>
      <radialGradient id="natalBg" cx="50%" cy="50%" r="55%">
        <stop offset="0%" stop-color="#152a47"/>
        <stop offset="100%" stop-color="#060a14"/>
      </radialGradient>
    </defs>
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#natalBg)" stroke="rgba(255,255,255,.14)" stroke-width="1.5"/>
    ${radials}
    ${lines}
    ${houseNums}
    ${zodiacLabels}
    ${planetGroups}
  </svg>`;
}

function renderNatalPlanetModal(p) {
  if (!p) return "";
  const emoji = ZODIAC_EMOJI[p.signIndex] || "";
  const aspLines = (p.aspects || []).slice(0, 6);
  return `
    <div class="natal-planet-modal-overlay" id="natalPlanetModalOverlay" role="dialog" aria-modal="true">
      <div class="natal-planet-modal-card" id="natalPlanetModalCard">
        <button type="button" class="natal-planet-modal-close" id="natalPlanetModalClose" aria-label="关闭">×</button>
        <div class="natal-planet-modal-head">
          <span class="natal-planet-modal-name">${escapeHtml(p.name)}</span>
          <span class="natal-planet-modal-motion">[${escapeHtml(p.motion)}]</span>
        </div>
        <p class="natal-planet-modal-rep">${escapeHtml(p.representation)}</p>
        <div class="natal-planet-modal-row"><span class="k">星座</span><span class="v">落在 ${escapeHtml(p.sign)} ${emoji} ${escapeHtml(p.degreeLabel)}</span></div>
        <div class="natal-planet-modal-row"><span class="k">宫位</span><span class="v">第 ${escapeHtml(String(p.house))} 宫</span></div>
        <div class="natal-planet-modal-aspects-title">相位</div>
        <ul class="natal-planet-modal-aspects">
          ${aspLines
            .map((a) => {
              const sep = a.separating ? "出相" : "入相";
              return `<li>与 <b>${escapeHtml(a.toName)}</b> 成 ${escapeHtml(a.type)} · 容许度 ${escapeHtml(a.orb)}° [${sep}]</li>`;
            })
            .join("")}
          ${aspLines.length === 0 ? `<li class="hint">暂无主要相位（演示数据）</li>` : ""}
        </ul>
      </div>
    </div>`;
}

function renderNatal() {
  const chart = state.natal.chart || ensureNatalChart();
  const forceLocal = CATARCANA.forceLocalReadings !== false;
  const tabRaw = state.natal.interpretTab || "basic";
  const tab = forceLocal && tabRaw === "ai" ? "basic" : tabRaw;
  const modalKey = state.natal.planetModalKey;
  const planets = chart?.planets || [];
  const modalPlanet = modalKey ? planets.find((p) => p.key === modalKey) : null;
  const el = chart?.elements;
  const pct = el?.pct || { fire: 25, earth: 25, air: 25, water: 25 };
  const donutStyle = `conic-gradient(
    ${el?.colors?.fire || "#ff8a80"} 0% ${pct.fire}%,
    ${el?.colors?.earth || "#d4a574"} ${pct.fire}% ${pct.fire + pct.earth}%,
    ${el?.colors?.air || "#7ecf9a"} ${pct.fire + pct.earth}% ${pct.fire + pct.earth + pct.air}%,
    ${el?.colors?.water || "#7eb8ff"} ${pct.fire + pct.earth + pct.air}% 100%
  )`;

  return `
    <div class="shell natal-shell">
      ${renderTopbar()}
      <div class="natal-chart-hero">
        <div class="natal-chart-hero__bar">
          <span class="natal-chart-title">本命盘</span>
          <span class="natal-pill">现代</span>
        </div>
        <div class="natal-chart-stage">${buildNatalWheelSvg(chart)}</div>
        <p class="natal-chart-footnote">${escapeHtml(chart?.system || "")}</p>
      </div>

      <div class="natal-tabs">
        <button type="button" class="natal-tab ${tab === "basic" ? "natal-tab--active" : ""}" data-natal-tab="basic">基础解读</button>
        ${
          forceLocal
            ? ""
            : `<button type="button" class="natal-tab ${tab === "ai" ? "natal-tab--active" : ""}" data-natal-tab="ai">DeepSeek 解读</button>`
        }
      </div>

      ${
        tab === "basic"
          ? `
      <div class="card natal-card">
        <p class="natal-disclaimer">以下为娱乐向性格参考，不能替代专业心理或医疗建议。</p>
        <div class="readingBlock natal-compat-block">
          <div class="title">双人合盘</div>
          <p class="hint" style="margin:0 0 10px;">输入对方生日、现居地与昵称，生成关系总结与建议。</p>
          <button type="button" class="btn secondary" id="btnNatalToCompat">进入双人合盘</button>
        </div>
        <div class="natal-element-block">
          <div class="natal-element-donut-wrap">
            <div class="natal-element-donut" style="background:${donutStyle};"></div>
            <div class="natal-element-donut-center">元素</div>
          </div>
          <div class="natal-element-copy">
            <div class="natal-element-title">[自己] ${escapeHtml((el && el.labels && el.dominant && el.labels[el.dominant]) || "混合")} 气质明显</div>
            <p class="p">${escapeHtml(chart?.elementSummary || "")}</p>
            <div class="natal-element-legend">
              <span>火 ${pct.fire}%</span><span>土 ${pct.earth}%</span><span>风 ${pct.air}%</span><span>水 ${pct.water}%</span>
            </div>
          </div>
        </div>
        <p class="p">${escapeHtml(chart?.summary || "")}</p>
        <div class="kv">
          <div class="cell"><div class="k">事业</div><div class="v">${escapeHtml(chart?.interpretations?.career || "")}</div></div>
          <div class="cell"><div class="k">学业</div><div class="v">${escapeHtml(chart?.interpretations?.study || "")}</div></div>
          <div class="cell"><div class="k">爱情</div><div class="v">${escapeHtml(chart?.interpretations?.love || "")}</div></div>
          <div class="cell"><div class="k">友情</div><div class="v">${escapeHtml(chart?.interpretations?.friendship || "")}</div></div>
        </div>
        <div class="readingBlock">
          <div class="title">流年运势</div>
          <div class="text">${escapeHtml(chart?.transits || "")}</div>
        </div>
        <div class="readingBlock">
          <div class="title">人生大运</div>
          <div class="text">
            ${(chart?.bigLuck || [])
              .map((x) => `<div style="margin-top:8px;"><b>${escapeHtml(x.period)}</b> - ${escapeHtml(x.title)}：${escapeHtml(x.text)}</div>`)
              .join("")}
          </div>
        </div>
        <div class="row" style="margin-top:14px;">
          <button class="btn secondary" id="btnBackHome">返回首页</button>
        </div>
      </div>`
          : `
      <div class="card natal-card">
        <p class="p">使用你在「我的」里保存的 DeepSeek API Key，生成长文本本命解读（需网络）。未配置 Key 时只能使用上方「基础解读」。</p>
        <div class="row" style="flex-wrap:wrap;gap:10px;">
          <button type="button" class="btn" id="btnNatalDeepseek">${state.natal.aiInterpretation ? "重新生成" : "生成本命解读"}</button>
        </div>
        ${state.natal.aiError ? `<div class="natal-ai-error">${escapeHtml(state.natal.aiError)}</div>` : ""}
        <div class="natal-ai-out ${state.natal.aiInterpretation ? "" : "natal-ai-out--empty"}">
          ${state.natal.aiInterpretation ? escapeHtml(state.natal.aiInterpretation).replace(/\n/g, "<br/>") : '<span class="hint">点击按钮生成 DeepSeek 解读，内容将显示在这里。</span>'}
        </div>
        <div class="row" style="margin-top:14px;">
          <button class="btn secondary" id="btnBackHome">返回首页</button>
        </div>
      </div>`
      }
      ${modalPlanet ? renderNatalPlanetModal(modalPlanet) : ""}
    </div>
  `;
}

function renderBazi() {
  const chart = state.bazi.chart || ensureBaziChart();
  const liu = state.bazi.liuqiaoResult;
  const luckTab = state.bazi.luckTab || "dayun";
  const pillars = chart?.pillars || {};

  const luck = chart?.luck || [];
  const maxLuck = Math.max(1, ...luck.map((l) => l.score || 50));
  const liunian = chart?.liunian || [];
  const maxLn = Math.max(1, ...liunian.map((l) => l.score || 50));

  const tenGods = chart?.tenGods || [];
  const maxTen = Math.max(1, ...tenGods.map((t) => t.pct || 0));
  const shensha = chart?.shensha || [];
  const pillarReads = chart?.pillarReads || [];
  const luckyHex = chart?.luckyColorHex || ["#e8a090", "#c4a574"];

  return `
    <div class="shell bazi-shell">
      ${renderTopbar()}
      <div class="bazi-hero">
        <div class="bazi-hero__text">
          <div class="bazi-hero__title">生于 <b>${escapeHtml(chart?.dayPillar || pillars.day || "")}</b> 日</div>
          <p class="bazi-hero__sub">${escapeHtml(chart?.headerSubtitle || "")}</p>
        </div>
        <span class="bazi-pill-ghost">四柱：${escapeHtml(pillars.year || "")} · ${escapeHtml(pillars.month || "")} · ${escapeHtml(pillars.day || "")} · ${escapeHtml(pillars.time || "")}</span>
      </div>

      <div class="grid2 bazi-grid">
        <div class="bazi-col-main">
          <div class="bazi-card">
            <div class="bazi-card__head">
              <span class="bazi-bracket">【${escapeHtml(chart?.patternBracket || "命局提要")}】</span>
              <span class="bazi-ai-tag">本地解读</span>
            </div>
            <div class="bazi-pattern-line"><b>格局：</b>${escapeHtml(chart?.patternName || "")}</div>
            <p class="bazi-body-text">${escapeHtml(chart?.patternDetail || "")}</p>
            <p class="bazi-body-text bazi-muted">${escapeHtml(chart?.summary || "")}</p>
          </div>

          <div class="bazi-card">
            <div class="bazi-row-icon">💼 <b>适合方向</b></div>
            <p class="bazi-body-text">${escapeHtml(chart?.industryHint || "")}</p>
            <div class="bazi-row-icon" style="margin-top:14px;">💗 <b>契合伴侣</b></div>
            <p class="bazi-body-text">${escapeHtml(chart?.partnerHint || "")}</p>
          </div>

          <div class="bazi-card">
            <div class="bazi-tabs">
              <button type="button" class="bazi-tab ${luckTab === "dayun" ? "bazi-tab--on" : ""}" data-bazi-luck-tab="dayun">大运</button>
              <button type="button" class="bazi-tab ${luckTab === "liunian" ? "bazi-tab--on" : ""}" data-bazi-luck-tab="liunian">流年</button>
            </div>
            ${
              luckTab === "dayun"
                ? `<div class="bazi-bar-chart bazi-bar-chart--scroll">
              ${luck
                .map((l) => {
                  const pct = Math.round(((l.score || 50) / maxLuck) * 100);
                  return `<div class="bazi-bar-col">
                    <div class="bazi-bar-tag">${escapeHtml(l.title || "")}</div>
                    <div class="bazi-bar-track">
                      <div class="bazi-bar-fill" style="height:${pct}%;"><span>${escapeHtml(String(l.score))}</span></div>
                    </div>
                    <div class="bazi-bar-x">${escapeHtml(l.period || "")}<br/><span class="bazi-ganzhi">${escapeHtml(l.label || "")}</span></div>
                  </div>`;
                })
                .join("")}
            </div>`
                : `<div class="bazi-bar-chart bazi-bar-chart--narrow">
              ${liunian
                .map((ln) => {
                  const pct = Math.round(((ln.score || 50) / maxLn) * 100);
                  return `<div class="bazi-bar-col">
                    <div class="bazi-bar-tag">${escapeHtml(String(ln.year))}年</div>
                    <div class="bazi-bar-track">
                      <div class="bazi-bar-fill bazi-bar-fill--soft" style="height:${pct}%;"><span>${escapeHtml(String(ln.score))}</span></div>
                    </div>
                    <div class="bazi-bar-x"><span class="bazi-ganzhi">${escapeHtml(ln.label || "")}</span><br/><span class="bazi-liunian-hint">${escapeHtml(ln.hint || "")}</span></div>
                  </div>`;
                })
                .join("")}
            </div>`
            }
          </div>

          <div class="bazi-card">
            <div class="bazi-card__head">
              <span class="bazi-bracket">【${escapeHtml(chart?.bodyType || "命局")}】</span>
            </div>
            <p class="bazi-favor-line">【喜用${escapeHtml(chart?.favorElements || "")}】</p>
            <div class="bazi-lucky-row">
              <span class="bazi-lucky-label">有利颜色</span>
              <div class="bazi-swatches">
                ${luckyHex
                  .map((h) => `<span class="bazi-swatch" style="background:${escapeHtml(h)}" title="色块"></span>`)
                  .join("")}
              </div>
            </div>
            <div class="bazi-lucky-row">
              <span class="bazi-lucky-label">方位</span>
              <div class="bazi-chips">
                ${(chart?.luckyDirs || [])
                  .map((d) => `<span class="bazi-chip">${escapeHtml(d)}</span>`)
                  .join("")}
              </div>
            </div>
            <div class="bazi-lucky-row">
              <span class="bazi-lucky-label">数字</span>
              <div class="bazi-chips">
                ${(chart?.luckyNums || [])
                  .map((n) => `<span class="bazi-chip">${escapeHtml(n)}</span>`)
                  .join("")}
              </div>
            </div>
          </div>

          <div class="bazi-card">
            <div class="bazi-card__head"><span class="bazi-bracket">【十神占比】</span></div>
            <div class="bazi-ten-chart">
              ${tenGods
                .map((t) => {
                  const ph = Math.max(12, Math.round(((t.pct || 0) / maxTen) * 100));
                  return `<div class="bazi-ten-col">
                    <div class="bazi-ten-track">
                      <div class="bazi-ten-fill" style="height:${ph}%;background:${escapeHtml(t.color)}"><span>${escapeHtml(String(t.pct))}%</span></div>
                    </div>
                    <div class="bazi-ten-ico">${escapeHtml(t.icon)}</div>
                    <div class="bazi-ten-name">${escapeHtml(t.name)}</div>
                  </div>`;
                })
                .join("")}
            </div>
          </div>

          <div class="bazi-card">
            <div class="bazi-card__head"><span class="bazi-bracket">【神煞】</span></div>
            ${shensha
              .map(
                (s) => `
              <div class="bazi-shen-block">
                <div class="bazi-shen-head"><span class="bazi-shen-emoji">${escapeHtml(s.emoji)}</span> ${escapeHtml(s.category)}</div>
                <div class="bazi-chips bazi-chips--wrap">
                  ${s.tags.map((tag) => `<span class="bazi-chip bazi-chip--soft">${escapeHtml(tag)}</span>`).join("")}
                </div>
              </div>`
              )
              .join("")}
          </div>

          <div class="bazi-pillar-deck">
            ${pillarReads
              .map(
                (pl) => `
              <div class="bazi-pillar-card">
                <div class="bazi-pillar-head">
                  <span class="bazi-pillar-icon">${escapeHtml(pl.key === "day" ? "☀" : pl.key === "year" ? "◎" : pl.key === "month" ? "☽" : "✦")}</span>
                  <span class="bazi-pillar-title">${escapeHtml(pl.pos)} · ${escapeHtml(pl.shishen)}</span>
                  <span class="bazi-pillar-gz">${escapeHtml(pl.ganzhi)}</span>
                </div>
                <div class="bazi-pillar-def">${escapeHtml(pl.definition)}</div>
                <p class="bazi-pillar-read">${escapeHtml(pl.reading)}</p>
              </div>`
              )
              .join("")}
          </div>

          <p class="bazi-footnote">以上为娱乐向演示排盘，非专业命理软件；四柱与神煞均为本地随机模板。</p>
          <div class="row" style="margin:16px 0 8px;">
            <button class="btn secondary" id="btnBackHome">返回首页</button>
          </div>
        </div>

        <div class="bazi-card bazi-card--side">
          <div class="h1" style="font-size:1.15rem;margin-bottom:8px;color:var(--bazi-ink);">六爻问卦</div>
          <p class="hint" style="margin:0 0 10px;">像塔罗一样输入问题，本地起卦解读。</p>
          <div class="field">
            <div class="label">你的问题</div>
            <textarea id="liuQuestion" spellcheck="false" placeholder="例如：我和ta未来三个月是否会有明显进展？">${escapeHtml(state.bazi.liuqiaoQuestion || "")}</textarea>
          </div>
          <div class="row" style="margin-bottom:10px;">
            <button class="btn" id="btnStartLiuqiao">起卦并解读</button>
            <button class="btn ghost" id="btnClearLiuqiao">清空</button>
          </div>
          ${liu ? `<div class="bazi-liu-result">
            <div class="bazi-bracket" style="display:block;margin-bottom:8px;">【卦象解读】</div>
            <div class="readingSummary" style="font-size:15px;margin-bottom:10px;color:var(--bazi-ink);">${escapeHtml(liu.summary)}</div>
            <div class="bazi-body-text"><b>卦名：</b>${escapeHtml(liu.hex?.name || "")}</div>
            <div class="bazi-body-text" style="margin-top:6px;"><b>动爻：</b>第${escapeHtml(String(liu.movingIndex || ""))}爻</div>
            <div class="hexLines bazi-hex-lines">
              ${liu.lines
                .slice()
                .reverse()
                .map((line) => {
                  const active = line.moving ? "active" : "";
                  const glyph = line.yinYang === "阴" ? "⚋" : "━";
                  return `<div class="hexLine ${active}">
                    <div class="left">
                      <div class="hexGlyph">${escapeHtml(glyph)}</div>
                      <div>
                        <div style="font-weight:1000;">${escapeHtml("第" + line.i + "爻")}</div>
                        <div class="hint" style="margin:0;">${escapeHtml(line.yinYang)}爻</div>
                      </div>
                    </div>
                    <div class="bazi-hex-advice">${escapeHtml(line.advice)}</div>
                  </div>`;
                })
                .join("")}
            </div>
            <div style="margin-top:12px;font-weight:900;color:#b85c4a;">建议：${escapeHtml(liu.lines.find((x) => x.moving)?.advice || "")}</div>
          </div>` : `<div class="hint">还没有起卦。</div>`}
        </div>
      </div>
    </div>
  `;
}

function splitPartnerBirthForInputs(stored) {
  if (!stored || typeof stored !== "string") return { date: "", time: "12:00" };
  const tIdx = stored.indexOf("T");
  if (tIdx === -1) {
    const d = stored.slice(0, 10);
    return { date: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "", time: "12:00" };
  }
  const date = stored.slice(0, tIdx);
  const rest = stored.slice(tIdx + 1);
  const hm = rest.slice(0, 5);
  const time = /^\d{2}:\d{2}$/.test(hm) ? hm : "12:00";
  return { date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "", time };
}

function renderCompat() {
  const p1 = state.profile;
  const p2 = state.compat.partner || {};
  const result = state.compat.result;
  const p2dt = splitPartnerBirthForInputs(p2.birthDateTime || "");

  return `
    <div class="shell">
      ${renderTopbar()}
      <div class="grid2">
        <div class="card hero">
          <div class="h1" style="font-size:22px;">双人合盘</div>
          <p class="p">请先给出另一位的生日、现居地和昵称。我们会生成两人关系总结、建议与注意事项（MVP）。</p>
          <div style="height:14px"></div>
          <div class="readingBlock">
            <div class="title">你的信息</div>
            <div class="text">
              <div><b>生日：</b>${escapeHtml(formatBirthStoredForDisplay(p1?.birthDateTime || "") || "—")}</div>
              <div style="margin-top:6px;"><b>出生地：</b>${escapeHtml(p1?.birthCity || "")}</div>
              <div style="margin-top:6px;"><b>居住地：</b>${escapeHtml(p1?.residenceCity || "")}</div>
              <div style="margin-top:6px;"><b>昵称：</b>${escapeHtml(p1?.nickname || "你")}</div>
            </div>
          </div>
          <div style="height:10px"></div>
          <div class="row">
            <button class="btn secondary" id="btnBackHome">返回首页</button>
          </div>
        </div>
        <div class="card">
          <div class="h1" style="font-size:18px;margin-bottom:10px;">另一位的信息</div>
          <div class="field">
            <div class="label">出生日期（yyyy/mm/dd）</div>
            <input type="text" id="partnerBirthDate" class="compat-date-text" inputmode="numeric" autocomplete="bday" placeholder="yyyy/mm/dd" maxlength="10" value="${escapeHtml(isoYmdToSlashInputValue(p2dt.date))}" />
            <div class="hint" style="margin-top:8px;line-height:1.5;">请按 <b>年/月/日</b> 填写，例如 <b>2000/05/20</b>（与系统区域无关，均为此格式）。</div>
          </div>
          <div class="field">
            <div class="label">出生时刻（24 小时制）</div>
            <input type="time" id="partnerBirthTime" value="${escapeHtml(p2dt.time)}" step="60" />
            <div class="hint" style="margin-top:8px;line-height:1.5;">若不清楚具体出生时刻，可先选择当天 <b>12:00</b> 作为占位。</div>
          </div>
          <div class="field">
            <div class="label">现居地（城市）</div>
            <input id="partnerCityInput" value="${escapeHtml(p2.residenceCity || "")}" placeholder="例如：西安市" />
          </div>
          <div class="field">
            <div class="label">昵称</div>
            <input id="partnerNickInput" value="${escapeHtml(p2.nickname || "")}" placeholder="例如：小太阳/某某" />
          </div>
          <div class="row" style="margin-top:10px;">
            <button class="btn" id="btnStartCompat">开始合盘</button>
            <button class="btn ghost" id="btnClearCompat">清空结果</button>
          </div>
          <div style="height:14px"></div>
          ${
            result
              ? `<div class="readingBlock">
                  <div class="title">两人关系总结</div>
                  <div class="text">
                    <div class="readingSummary" style="font-size:16px;margin-bottom:10px;">${escapeHtml(result.summary)}</div>
                    <div><b>关键点：</b></div>
                    ${result.keyPoints.map((x) => `<div style="margin-top:6px;">${escapeHtml(x)}</div>`).join("")}
                    <div style="margin-top:10px;"><b>建议：</b>${escapeHtml(result.advice)}</div>
                    <div style="margin-top:10px;"><b>注意事项：</b>${escapeHtml(result.attention)}</div>
                  </div>
                </div>`
              : `<div class="hint">合盘结果会在你点击“开始合盘”后出现。</div>`
          }
        </div>
      </div>
    </div>
  `;
}

function render() {
  const mode = state.view;

  if (
    mode !== "tarot" &&
    (state.tarot.shuffleTimerId != null || state.tarot.shuffleIntervalId != null)
  ) {
    clearTarotShuffleTimer();
  }
  if (mode !== "tarot" && state.tarot.phase === "shuffling") {
    state.tarot.phase = "idle";
  }

  if (mode !== "community" && state.feedUnsub) {
    try {
      state.feedUnsub();
    } catch {
      /* ignore */
    }
    state.feedUnsub = null;
  }

  $app.innerHTML = "";

  let html = "";
  if (mode === "welcome") html = renderWelcome();
  else if (mode === "config") html = renderConfig();
  else if (mode === "profile") html = renderProfile();
  else if (mode === "home") html = renderHome();
  else if (mode === "cat") html = renderCatCompanionPage();
  else if (mode === "tarot") html = renderTarot();
  else if (mode === "natal") html = renderNatal();
  else if (mode === "bazi") html = renderBazi();
  else if (mode === "compat") html = renderCompat();
  else if (mode === "archive") html = renderArchive();
  else if (mode === "community") html = renderCommunity();
  else if (mode === "mine") html = renderMine();

  $app.innerHTML = html;

  // bottom tab only for main views
  /* 子功能页也显示底栏：切换模块时保留塔罗等操作状态 */
  if (["home", "cat", "archive", "community", "mine", "tarot", "natal", "bazi", "compat"].includes(mode)) {
    const tabsHtml = renderBottomTabs();
    const wrap = document.createElement("div");
    wrap.innerHTML = tabsHtml;
    document.querySelector("#app").appendChild(wrap.firstElementChild);
  }

  if (state.modal) {
    const wrap = document.createElement("div");
    wrap.innerHTML = state.modal;
    document.querySelector("#app").appendChild(wrap.firstElementChild);
  }

  bindEvents();
  bindCommunityFeedIfNeeded();
  renderTarotHistoryIfNeeded();
}

function bindEvents() {
  const btnEnter = document.getElementById("btnEnter");
  if (btnEnter) btnEnter.onclick = () => {
    hydrateProfileFromLocalStorage();
    if (state.profile) {
      state.view = "home";
      state.tab = "home";
    } else {
      state.view = "profile";
    }
    render();
  };

  const btnConfig = document.getElementById("btnConfig");
  if (btnConfig) btnConfig.onclick = () => {
    state.view = "config";
    state.tab = "home";
    render();
  };

  const btnBackWelcome = document.getElementById("btnBackWelcome");
  if (btnBackWelcome) btnBackWelcome.onclick = () => {
    state.view = "welcome";
    render();
  };

  const btnBackHome = document.getElementById("btnBackHome");
  if (btnBackHome) btnBackHome.onclick = () => {
    state.view = "home";
    state.tab = "home";
    render();
  };

  const btnBackWelcomeFromProfile = document.getElementById("btnBackWelcomeFromProfile");
  if (btnBackWelcomeFromProfile) {
    btnBackWelcomeFromProfile.onclick = () => {
      state.view = "welcome";
      render();
    };
  }

  const tabEls = document.querySelectorAll("[data-tab]");
  tabEls.forEach((el) => {
    el.onclick = () => {
      const id = el.getAttribute("data-tab");
      state.tab = id;
      state.view = id;
      render();
    };
  });

  // home modules
  const moduleEls = document.querySelectorAll("[data-module]");
  moduleEls.forEach((m) => {
    m.onclick = () => {
      const id = m.getAttribute("data-module");
      if (id === "tarot") {
        state.view = "tarot";
        state.tab = "home";
        // 切换模块时保留塔罗进度：不强制清空牌阵
        initTarotSessionIfNeeded(false);
        render();
      } else {
        // other modules: natal / bazi / compat / cat
        if (!state.profile) {
          state.afterProfileModule = id;
          state.view = "profile";
          render();
          return;
        }

        if (id === "cat") {
          state.view = "cat";
          state.tab = "cat";
          render();
          return;
        }

        if (id === "natal") {
          ensureNatalChart();
          state.view = "natal";
          state.tab = "home";
          render();
          return;
        }

        if (id === "bazi") {
          ensureBaziChart();
          state.view = "bazi";
          state.tab = "home";
          render();
          return;
        }

        setModal(
          `<div class="modalOverlay"><div class="modal"><h2>暂未实现</h2><div class="hint">“${escapeHtml(m.dataset.module || id)}”模块暂未实现。</div><div style="height:12px"></div><button class="btn" id="mClose">我知道了</button></div></div>`
        );
        setTimeout(() => document.getElementById("mClose")?.addEventListener("click", clearModal), 0);
      }
    };
  });

  // edit profile
  const btnEditProfile = document.getElementById("btnEditProfile");
  if (btnEditProfile) btnEditProfile.onclick = () => {
    state.view = "profile";
    render();
  };

  // tarot interactions
  const questionInputEl = document.getElementById("questionInput");
  if (questionInputEl) {
    questionInputEl.oninput = () => {
      state.tarot.question = questionInputEl.value;
    };
  }
  const setDraw1 = document.getElementById("setDraw1");
  if (setDraw1) setDraw1.onclick = () => {
    state.tarot.question = document.getElementById("questionInput")?.value ?? state.tarot.question;
    state.tarot.drawCount = 1;
    render();
  };
  const setDraw3 = document.getElementById("setDraw3");
  if (setDraw3) setDraw3.onclick = () => {
    state.tarot.question = document.getElementById("questionInput")?.value ?? state.tarot.question;
    state.tarot.drawCount = 3;
    render();
  };
  const setDraw5 = document.getElementById("setDraw5");
  if (setDraw5) setDraw5.onclick = () => {
    state.tarot.question = document.getElementById("questionInput")?.value ?? state.tarot.question;
    state.tarot.drawCount = 5;
    render();
  };

  const btnSkipShuffle = document.getElementById("btnSkipShuffle");
  if (btnSkipShuffle) {
    btnSkipShuffle.onclick = () => {
      if (state.tarot.phase !== "shuffling") return;
      clearTarotShuffleTimer();
      startDrawPhase();
    };
  }

  const btnShuffle = document.getElementById("btnShuffle");
  if (btnShuffle) btnShuffle.onclick = async () => {
    const q = document.getElementById("questionInput")?.value || "";
    const qTrim = q.trim();

    if (state.tarot.phase === "shuffling" || state.tarot.phase === "draw") {
      clearTarotShuffleTimer();
      initTarotSessionIfNeeded(true);
      render();
      return;
    }

    // initTarotSessionIfNeeded 会替换 state.tarot 引用，之后必须只用 state.tarot，不能用旧的 t
    clearTarotShuffleTimer();
    initTarotSessionIfNeeded(true);
    const t = state.tarot;
    t.question = qTrim;
    t.sessionId = String(nowTs());
    t.seed = hashToInt(`${uidOrGuest()}|${t.sessionId}|${t.drawCount}|${t.question}`);
    t.positions = positionsForDrawCount(t.drawCount);
    t.deckAll = createTarotDeck78();
    const rnd = mulberry32(t.seed);
    t.remaining = shuffleInPlace([...t.deckAll], rnd);
    t.deckDisplay = [...t.remaining].slice(0, 70); // show most for performance
    t.drawn = [];
    t.phase = "shuffling";
    render();

    // 仅更新牌墙 DOM：牌序周期性重排，肉眼可见洗牌；不整页 render，避免打断 CSS
    const tickShuffleDeck = () => {
      if (state.tarot.phase !== "shuffling") return;
      const tt = state.tarot;
      const rnd2 = mulberry32((tt.seed ^ Date.now()) >>> 0);
      const base = tt.remaining?.length ? tt.remaining : tt.deckAll;
      const want = 70;
      tt.deckDisplay = shuffleInPlace([...base], rnd2).slice(0, want);
      const el = document.getElementById("deckGrid");
      if (el) {
        const tickSeed = (Date.now() ^ tt.seed ^ 0x9e3779b9) >>> 0;
        el.innerHTML = buildTarotDeckCardsHtml(tt.deckDisplay, { shufflingTickSeed: tickSeed });
        el.className = "tarotDeck tarotDeck--shuffling";
        el.setAttribute("data-can-draw", "0");
      }
    };
    tickShuffleDeck();
    t.shuffleIntervalId = setInterval(tickShuffleDeck, 260);

    const SHUFFLE_MS = 2800;
    t.shuffleTimerId = setTimeout(() => {
      t.shuffleTimerId = null;
      startDrawPhase();
    }, SHUFFLE_MS);
  };

  function startDrawPhase() {
    clearTarotShuffleTimer();
    if (state.view !== "tarot") return;
    const t = state.tarot;
    t.phase = "draw";
    // Ensure we have a real drawable deck.
    if (!Array.isArray(t.deckAll) || t.deckAll.length !== 78) {
      t.deckAll = createTarotDeck78();
    }
    if (!Array.isArray(t.remaining) || t.remaining.length === 0) {
      // If shuffle step didn't populate, create a deterministic shuffled remaining deck.
      const seed = typeof t.seed === "number" ? t.seed : hashToInt(`${uidOrGuest()}|${t.sessionId || nowTs()}|${t.drawCount}|${t.question}`);
      t.seed = seed;
      const rnd = mulberry32(seed);
      t.remaining = shuffleInPlace([...t.deckAll], rnd);
    }
    t.deckDisplay = [...t.remaining].slice(0, 70);
    setModal(`
      <div class="modalOverlay">
        <div class="modal">
          <h2>抽取 ${t.drawCount} 张牌</h2>
          <div class="hint">每点击一次牌阵，会抽到一张，直到抽满。准备好了吗？</div>
          <div style="height:14px"></div>
          <button class="btn" id="mStartDraw">开始抽牌</button>
        </div>
      </div>
    `);
    setTimeout(() => {
      document.getElementById("mStartDraw")?.addEventListener("click", () => {
        clearModal();
        render();
      });
    }, 0);
  }

  // tarot grid click to draw（用 onclick 避免多次 render 叠加 addEventListener）
  const deckGrid = document.getElementById("deckGrid");
  if (deckGrid) {
    deckGrid.onclick = async (e) => {
      const t = state.tarot;
      if (t.phase !== "draw") return;

      const target = e?.target;
      const cardEl =
        target && typeof target.closest === "function"
          ? target.closest("[data-cardid]")
          : null;
      if (!cardEl) return;

      if (!t.remaining || t.remaining.length === 0) return;
      if (t.drawn.length >= t.drawCount) return;

      const seedLocal = hashToInt(`${t.seed}|${t.drawn.length}|${e.timeStamp}`);
      const rnd = mulberry32(seedLocal);
      const idx = Math.floor(rnd() * t.remaining.length);
      const chosen = t.remaining.splice(idx, 1)[0];
      const reversed = rnd() < 0.45;
      const position = t.positions[t.drawn.length] || `位${t.drawn.length + 1}`;
      t.drawn.push({
        id: chosen.id,
        name: chosen.name,
        kind: chosen.kind,
        suit: chosen.suit,
        keywords: chosen.keywords,
        reversed,
        position
      });

      t.deckDisplay = Array.isArray(t.remaining) ? [...t.remaining].slice(0, 70) : [];
      render();

      if (t.drawn.length >= t.drawCount) {
        t.phase = "reading";
        render();
        setModal(
          `<div class="modalOverlay"><div class="modal"><h2>正在解读...</h2><div class="hint">小猫把牌意翻译成你的建议与提醒。</div><div style="height:12px"></div><div class="loadingDot" aria-hidden="true"></div><span class="hint" style="margin-left:8px;">请稍候</span></div></div>`
        );

        await readTarotAndRender();
        clearModal();
        render();
      }
    };
  }

  const tarotReadingVeil = document.getElementById("tarotReadingVeil");
  if (tarotReadingVeil) {
    tarotReadingVeil.onclick = () => {
      state.tarot.readingRevealed = true;
      render();
    };
  }

  // profile save
  const btnSaveProfile = document.getElementById("btnSaveProfile");
  if (btnSaveProfile) {
    btnSaveProfile.onclick = async () => {
      const errEl = document.getElementById("profileError");
      errEl.style.display = "none";
      try {
        const nickname = document.getElementById("nicknameInput")?.value?.trim() || "";
        const gender = document.getElementById("genderSelect")?.value || "女";
        const birthStr = document.getElementById("birthInput")?.value || "";
        const birth = parseDateTimeLocal(birthStr);
        if (!birth) throw new Error("生日时间格式不正确");
        const birthCity = document.getElementById("birthCityInput")?.value?.trim() || "";
        const residenceCity = document.getElementById("resCityInput")?.value?.trim() || "";
        if (!birthCity || !residenceCity) throw new Error("请填写出生地与居住地");

        const draft = { gender, birthDateTime: birthStr, birthCity, residenceCity, nickname };
        const prev = state.profile;
        if (prev && profileContentSignature(prev) !== profileContentSignature(draft)) {
          clearProfileDependentUserContent();
          initTarotSessionIfNeeded(true);
        }

        localStorage.setItem(LS.profileDraft, JSON.stringify(draft));
        state.profile = { ...draft };

        const finishProfileNav = () => {
          if (state.afterProfileModule) {
            const next = state.afterProfileModule;
            state.afterProfileModule = null;
            if (next === "natal") ensureNatalChart();
            if (next === "bazi") ensureBaziChart();
            if (next === "compat") ensureCompatStart();
            state.view = next;
            state.tab = next === "cat" ? "cat" : "home";
          } else {
            state.view = "home";
            state.tab = "home";
          }
          render();
        };

        if (!localStorage.getItem(LS.catSetup)) {
          openCatAvatarPicker(() => {
            localStorage.setItem(LS.catSetup, "1");
            finishProfileNav();
          });
          return;
        }

        finishProfileNav();
      } catch (e) {
        errEl.innerText = String(e?.message || e);
        errEl.style.display = "block";
      }
    };
  }

  // tarot reading
  async function readTarotAndRender() {
    const t = state.tarot;
    const rawQ = document.getElementById("questionInput")?.value ?? t.question ?? "";
    const question = String(rawQ).trim();
    t.question = question;
    const drawn = t.drawn;

    let parsed = null;
    const forceLocal = CATARCANA.forceLocalReadings !== false;
    if (!forceLocal) {
      try {
        const deep = safeJsonParse(localStorage.getItem(LS.deepseek)) || {};
        const canDeepseek = usesDeepseekProxy() || (deep && deep.apiKey && deep.apiKey.trim());
        if (canDeepseek) {
          parsed = await callDeepSeekTarot(question, drawn);
        }
      } catch {
        parsed = null;
      }
    }

    if (!parsed) {
      parsed = localTarotReading(question, drawn, nowTs());
    }

    t.phase = "done";
    t.reading = parsed;
    t.readingRevealed = false;

    // save history locally
    try {
      const hist = safeJsonParse(localStorage.getItem(LS.tarotHistory)) || [];
      const readText = [parsed.directAnswer, parsed.interpretation || parsed.summary]
        .filter(Boolean)
        .join("\n\n");
      hist.unshift({
        id: `${t.sessionId}`,
        createdAt: new Date().toISOString(),
        question: t.question,
        drawCount: t.drawCount,
        drawn: t.drawn,
        reading: readText || parsed.summary || ""
      });
      localStorage.setItem(LS.tarotHistory, JSON.stringify(hist.slice(0, 20)));
    } catch {}
    return parsed;
  }

  // mine deepseek config
  const btnSaveDeepseek = document.getElementById("btnSaveDeepseek");
  if (btnSaveDeepseek) {
    btnSaveDeepseek.onclick = () => {
      const apiKey = document.getElementById("deepseekKey")?.value?.trim() || "";
      const endpoint = document.getElementById("deepseekEndpoint")?.value?.trim() || "";
      const model = document.getElementById("deepseekModel")?.value?.trim() || "";
      const deep = { apiKey, endpoint, model };
      localStorage.setItem(LS.deepseek, JSON.stringify(deep));
      setModal(`<div class="modalOverlay"><div class="modal"><h2>已保存</h2><div class="hint">已保存 DeepSeek 配置。下次塔罗解读若有 Key，将尝试调用 DeepSeek；失败则自动回退本地模板。</div><div style="height:12px"></div><button class="btn" id="mClose">知道了</button></div></div>`);
      setTimeout(() => document.getElementById("mClose")?.addEventListener("click", clearModal), 0);
    };
  }

  const btnUseLocalInstead = document.getElementById("btnUseLocalInstead");
  if (btnUseLocalInstead) {
    btnUseLocalInstead.onclick = () => {
      localStorage.removeItem(LS.deepseek);
      setModal(`<div class="modalOverlay"><div class="modal"><h2>已切换为本地模板</h2><div class="hint">现在塔罗解读将不调用 DeepSeek。</div><div style="height:12px"></div><button class="btn" id="mClose">好</button></div></div>`);
      setTimeout(() => document.getElementById("mClose")?.addEventListener("click", clearModal), 0);
    };
  }

  // natal: 行星点击 / 双人合盘 / DeepSeek / 标签（排盘随档案签名自动更新，无需手动重算）
  const btnNatalToCompat = document.getElementById("btnNatalToCompat");
  if (btnNatalToCompat) {
    btnNatalToCompat.onclick = () => {
      ensureCompatStart();
      state.view = "compat";
      state.tab = "home";
      render();
    };
  }
  document.querySelectorAll("[data-natal-tab]").forEach((btn) => {
    btn.onclick = () => {
      state.natal.interpretTab = btn.getAttribute("data-natal-tab") || "basic";
      render();
    };
  });
  const btnNatalDeepseek = document.getElementById("btnNatalDeepseek");
  if (btnNatalDeepseek) {
    btnNatalDeepseek.onclick = async () => {
      state.natal.aiError = null;
      try {
        const chart = state.natal.chart || ensureNatalChart();
        const text = await callDeepSeekNatal(chart, state.profile);
        state.natal.aiInterpretation = text;
      } catch (e) {
        state.natal.aiError = String(e?.message || e);
      }
      render();
    };
  }
  document.querySelectorAll(".natal-planet-hit").forEach((pbtn) => {
    pbtn.onclick = (e) => {
      e.stopPropagation();
      const k = pbtn.getAttribute("data-planetkey") || "sun";
      state.natal.selectedPlanetKey = k;
      state.natal.planetModalKey = k;
      render();
    };
  });
  const natalPlanetModalOverlay = document.getElementById("natalPlanetModalOverlay");
  const closeNatalPlanetModal = () => {
    state.natal.planetModalKey = null;
    render();
  };
  if (natalPlanetModalOverlay) {
    natalPlanetModalOverlay.onclick = (e) => {
      if (e.target === natalPlanetModalOverlay) closeNatalPlanetModal();
    };
  }
  const natalPlanetModalCard = document.getElementById("natalPlanetModalCard");
  if (natalPlanetModalCard) {
    natalPlanetModalCard.onclick = (e) => e.stopPropagation();
  }
  const natalPlanetModalClose = document.getElementById("natalPlanetModalClose");
  if (natalPlanetModalClose) natalPlanetModalClose.onclick = () => closeNatalPlanetModal();

  // bazi: liuqiao ask
  const btnStartLiuqiao = document.getElementById("btnStartLiuqiao");
  if (btnStartLiuqiao) {
    btnStartLiuqiao.onclick = () => {
      const q = document.getElementById("liuQuestion")?.value?.trim() || "";
      if (!q) {
        setModal(
          `<div class="modalOverlay"><div class="modal"><h2>需要一句问题</h2><div class="hint">小猫才知道从哪里把能量问出来。</div><div style="height:12px"></div><button class="btn" id="mClose">好的</button></div></div>`
        );
        setTimeout(() => document.getElementById("mClose")?.addEventListener("click", clearModal), 0);
        return;
      }
      setModal(`
        <div class="modalOverlay modalOverlay--liu" id="liuCastOverlay" aria-live="polite">
          <div class="modal modal--liu-cast">
            <div class="liu-cast-title">六爻起卦</div>
            <p class="liu-cast-hint">诚意所至，卦象自显</p>
            <div class="liu-cast-coins" aria-hidden="true">
              <span class="liu-coin"></span>
              <span class="liu-coin"></span>
              <span class="liu-coin"></span>
            </div>
            <div class="liu-cast-ring" aria-hidden="true"><span class="liu-cast-taiji">☯</span></div>
            <p class="liu-cast-status">摇卦中…</p>
          </div>
        </div>
      `);
      window.setTimeout(() => {
        clearModal();
        state.bazi.liuqiaoQuestion = q;
        state.bazi.liuqiaoResult = generateLiuqiaoAsk(state.profile, q);
        render();
      }, 1600);
    };
  }

  const btnClearLiuqiao = document.getElementById("btnClearLiuqiao");
  if (btnClearLiuqiao) {
    btnClearLiuqiao.onclick = () => {
      state.bazi.liuqiaoQuestion = "";
      state.bazi.liuqiaoResult = null;
      render();
    };
  }

  document.querySelectorAll("[data-bazi-luck-tab]").forEach((btn) => {
    btn.onclick = () => {
      const tab = btn.getAttribute("data-bazi-luck-tab");
      if (tab === "dayun" || tab === "liunian") {
        state.bazi.luckTab = tab;
        render();
      }
    };
  });

  // compat: start / clear
  const btnStartCompat = document.getElementById("btnStartCompat");
  if (btnStartCompat) {
    btnStartCompat.onclick = () => {
      const dateRaw = document.getElementById("partnerBirthDate")?.value || "";
      const dateIso = parseSlashOrDashDateToIso(dateRaw);
      const timeRaw = document.getElementById("partnerBirthTime")?.value || "12:00";
      const time = /^\d{2}:\d{2}$/.test(timeRaw) ? timeRaw : "12:00";
      const birthStr = dateIso ? `${dateIso}T${time}` : "";
      const city = document.getElementById("partnerCityInput")?.value?.trim() || "";
      const nickname = document.getElementById("partnerNickInput")?.value?.trim() || "";
      if (!birthStr) {
        setModal(
          `<div class="modalOverlay"><div class="modal"><h2>出生日期格式不对</h2><div class="hint">请填写 <b>yyyy/mm/dd</b>，例如 2000/05/20；时刻为 24 小时制，不确定时可填 12:00。</div><div style="height:12px"></div><button class="btn" id="mClose">知道了</button></div></div>`
        );
        setTimeout(() => document.getElementById("mClose")?.addEventListener("click", clearModal), 0);
        return;
      }
      if (!city || !nickname) {
        setModal(
          `<div class="modalOverlay"><div class="modal"><h2>还差信息</h2><div class="hint">现居地和昵称都需要填写。</div><div style="height:12px"></div><button class="btn" id="mClose">好</button></div></div>`
        );
        setTimeout(() => document.getElementById("mClose")?.addEventListener("click", clearModal), 0);
        return;
      }
      state.compat.partner = { birthDateTime: birthStr, residenceCity: city, nickname };
      state.compat.result = computeCompatibility(state.profile, state.compat.partner, nowTs());
      render();
    };
  }
  const btnClearCompat = document.getElementById("btnClearCompat");
  if (btnClearCompat) {
    btnClearCompat.onclick = () => {
      state.compat.partner = { birthDateTime: "", residenceCity: "", nickname: "对方" };
      state.compat.result = null;
      render();
    };
  }

  const btnHomeToCat = document.getElementById("btnHomeToCat");
  if (btnHomeToCat) {
    btnHomeToCat.onclick = () => {
      state.view = "cat";
      state.tab = "cat";
      render();
    };
  }

  const btnGoCatFromTarot = document.getElementById("btnGoCatFromTarot");
  if (btnGoCatFromTarot) {
    btnGoCatFromTarot.onclick = () => {
      state.view = "cat";
      state.tab = "cat";
      render();
    };
  }

  const btnPetCat = document.getElementById("btnPetCat");
  if (btnPetCat) {
    btnPetCat.onclick = () => {
      const lines = [
        "呼噜呼噜…你的努力，小猫都看在眼里啦。",
        "爪爪拍拍！今天也要给自己一点糖吃哦。",
        "喵～你不需要一直坚强，靠着我歇一会儿也好。",
        "小猫施法中：把坏运气扒拉走，把好运气扒拉到你怀里。",
        "蹭蹭。你值得被温柔对待，包括来自你自己的那一份。"
      ];
      state.cat.petBubble = lines[Math.floor(Math.random() * lines.length)];
      render();
    };
  }

  const btnCatPickLook = document.getElementById("btnCatPickLook");
  if (btnCatPickLook) {
    btnCatPickLook.onclick = () => {
      openCatAvatarPicker(() => render());
    };
  }

  const btnCatChatSend = document.getElementById("btnCatChatSend");
  if (btnCatChatSend) {
    btnCatChatSend.onclick = () => {
      const input = document.getElementById("catChatInput");
      const text = input?.value?.trim() || "";
      if (!text) return;
      state.cat.chatDraft = "";
      pushCatChatLine("user", text);
      const reply = catChatAutoReply(text);
      pushCatChatLine("cat", reply);
      render();
    };
  }
}

function catChatAutoReply(text) {
  const t = text.toLowerCase();
  if (/累|疲惫|难过|哭|烦|焦虑|压力/.test(text)) {
    return "小猫抱抱你。可以先喝口水、深呼吸三次，把心事拆成「现在能做的最小一步」就好。";
  }
  if (/爱|喜欢|他|她|分手|在一起|暧昧/.test(text)) {
    return "感情里最珍贵的是诚实与节奏。你可以相信自己的感受，也可以给自己一点时间看清对方的心意。";
  }
  if (/工作|学业|考试|老板|同事/.test(text)) {
    return "把目标写成三条清单：必须做 / 可以做 / 先不做。小猫陪你先把「必须做」里最小的一件做完。";
  }
  if (/塔罗|牌|占卜/.test(text)) {
    return "去首页点「塔罗占卜」吧～洗牌的时候越放松，牌面越容易说出你心里已有的答案。";
  }
  const fallbacks = [
    "喵听懂了。你并不孤单，这一步可以慢一点走。",
    "小猫在旁边呢。你想说的都可以说，我会认真听。",
    "有时候答案不在远处，而在你对自己再温柔一点的那一瞬间。"
  ];
  return fallbacks[hashToInt(`${text}|${state.sessionRoll}|${nowTs()}`) % fallbacks.length];
}

function initTarotSessionIfNeeded(reset) {
  if (reset || !state.tarot.deckAll || state.tarot.deckAll.length === 0) {
    state.tarot = {
      drawCount: state.tarot.drawCount || 3,
      question: "",
      phase: "idle",
      sessionId: null,
      seed: null,
      deckAll: [],
      remaining: [],
      drawn: [],
      positions: positionsForDrawCount(state.tarot.drawCount || 3),
      deckDisplay: [],
      reading: null,
      readingRevealed: false,
      shuffleTimerId: null,
      shuffleIntervalId: null
    };
  } else {
    // keep current
    state.tarot.positions = positionsForDrawCount(state.tarot.drawCount);
  }
}

function bindCommunityFeedIfNeeded() {
  if (state.view !== "community") return;
  state.feedPosts = [];
}

function renderCommunityFeed() {
  const wrap = document.getElementById("communityFeed");
  if (!wrap) return;
  if (!state.feedPosts || state.feedPosts.length === 0) {
    wrap.innerHTML = `<div class="hint">暂无帖子。先发一条吧，让猫猫们看到你的能量。</div>`;
    return;
  }

  wrap.innerHTML = state.feedPosts
    .slice(0, 12)
    .map((p) => {
      return `
        <div class="readingBlock" style="margin-top:10px;">
          <div class="title">${escapeHtml(p.nickname)}</div>
          <div class="text">${escapeHtml(p.content)}</div>
        </div>
      `;
    })
    .join("");
}

function renderTarotHistoryIfNeeded() {
  if (state.view !== "mine") return;
  const elHist = document.getElementById("tarotHistory");
  if (!elHist) return;
  const hist = safeJsonParse(localStorage.getItem(LS.tarotHistory)) || [];
  if (!hist.length) {
    elHist.innerHTML = `<div class="hint">暂无记录。去首页抽一卦吧。</div>`;
    return;
  }
  elHist.innerHTML = hist
    .slice(0, 10)
    .map((h) => {
      return `
        <div class="readingBlock">
          <div class="title">${escapeHtml(formatDateTimeDisplaySlash(new Date(h.createdAt)) || "—")}</div>
          <div class="text">
            题目：${escapeHtml(h.question || "")}<br/>
            抽牌：${escapeHtml(String(h.drawCount))}张<br/>
            <div style="margin-top:8px;color:rgba(140,247,211,.95);font-weight:900;">${escapeHtml(h.reading || "")}</div>
          </div>
        </div>
      `;
    })
    .join("");
}

async function init() {
  state.sessionRoll = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;

  const last = localStorage.getItem(LS.lastTab);
  if (last && ["home", "cat", "archive", "community", "mine"].includes(last)) state.tab = last;

  hydrateProfileFromLocalStorage();
  state.view = "welcome";
  render();
}

// Ensure tarot session is ready when entering tarot
initTarotSessionIfNeeded(false);

window.addEventListener("beforeunload", () => {
  try {
    localStorage.setItem(LS.lastTab, state.tab || "home");
  } catch {}
});

document.addEventListener("DOMContentLoaded", () => {
  init().catch((e) => {
    setModal(`<div class="modalOverlay"><div class="modal"><h2>初始化失败</h2><div class="hint">${escapeHtml(String(e?.message || e))}</div><div style="height:12px"></div><button class="btn" id="mClose">关闭</button></div></div>`);
    setTimeout(() => document.getElementById("mClose")?.addEventListener("click", clearModal), 0);
  });
});

