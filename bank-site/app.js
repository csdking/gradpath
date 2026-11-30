/**
 * 研路 GradPath 开放题库站前端脚本（零第三方依赖 ES Module）
 */

const VALID_SUBJECTS = new Set(["政治", "英语", "数学", "专业课", "通用"]);
const VALID_TYPES = new Set(["single", "multiple", "short"]);

const SUBJECT_BADGE_MAP = {
  政治: "badge-politics",
  英语: "badge-english",
  数学: "badge-math",
  专业课: "badge-major",
  通用: "badge-general",
};

const TYPE_LABEL_MAP = {
  single: "单选题",
  multiple: "多选题",
  short: "简答 / 回忆",
};

const DIFFICULTY_LABEL_MAP = {
  easy: "基础",
  medium: "中等",
  hard: "拔高",
};

const SAMPLE_BANK_TEMPLATE = {
  schema: "gradpath-bank-v1",
  exportedAt: "2026-11-30T12:00:00.000Z",
  pack: {
    id: "bank-custom-template",
    title: "自定义考研专题示例题库",
    subjectCategory: "专业课",
    description: "按此标准格式填写 JSON 即可在研路客户端导入，或提交到开放题库站。",
    origin: "remote",
    author: "个人整理",
    version: "1.0.0",
    tags: ["自定义", "模板"],
    createdAt: "2026-11-30",
    updatedAt: "2026-11-30",
    questions: [
      {
        id: "q-sample-1",
        type: "single",
        subjectCategory: "专业课",
        chapter: "第一章 绪论",
        stem: "示例单选题：算法时间复杂度 O(n log n) 描述的是以下哪个量级？",
        options: [
          "A. 常数级",
          "B. 线性对数级",
          "C. 平方级",
          "D. 指数级",
        ],
        answer: "B",
        analysis: "O(n log n) 属于线性对数级复杂度，常见于快速排序平均情况和归并排序。",
        difficulty: "easy",
        tags: ["复杂度"],
      },
      {
        id: "q-sample-2",
        type: "short",
        subjectCategory: "专业课",
        chapter: "进程管理",
        stem: "简述产生死锁的四个必要条件。",
        answer: "互斥条件、请求与保持条件、不剥夺条件、环路等待条件。",
        analysis: "破坏上述任意一个必要条件即可防止死锁发生。",
        difficulty: "medium",
        tags: ["操作系统", "死锁"],
      },
    ],
  },
};

const state = {
  manifest: null,
  selectedSubject: "全部",
  searchQuery: "",
  packCache: new Map(),
  rawTextCache: new Map(),
  activePreviewEntry: null,
  activePreviewSchema: null,
  modalTypeFilter: "all",
  modalExpandAll: false,
  lastValidatedSchema: null,
};

const els = {
  themeToggle: document.getElementById("theme-toggle"),
  themeIcon: document.getElementById("theme-icon"),
  themeLabel: document.getElementById("theme-label"),
  manifestUrlInput: document.getElementById("manifest-url-input"),
  copyManifestBtn: document.getElementById("copy-manifest-btn"),
  statPackCount: document.getElementById("stat-pack-count"),
  statQuestionCount: document.getElementById("stat-question-count"),
  statSubjectCount: document.getElementById("stat-subject-count"),
  statUpdatedAt: document.getElementById("stat-updated-at"),
  resultCounter: document.getElementById("result-counter"),
  subjectPills: document.getElementById("subject-pills"),
  searchInput: document.getElementById("search-input"),
  resetFilterBtn: document.getElementById("reset-filter-btn"),
  bankGrid: document.getElementById("bank-grid"),
  validatorFileInput: document.getElementById("validator-file-input"),
  validatorSampleBtn: document.getElementById("validator-sample-btn"),
  validatorClearBtn: document.getElementById("validator-clear-btn"),
  validatorRunBtn: document.getElementById("validator-run-btn"),
  validatorTextarea: document.getElementById("validator-textarea"),
  validatorResult: document.getElementById("validator-result"),
  previewModal: document.getElementById("preview-modal"),
  modalBadges: document.getElementById("modal-badges"),
  modalTitle: document.getElementById("modal-title"),
  modalDesc: document.getElementById("modal-desc"),
  modalTypeTabs: document.getElementById("modal-type-tabs"),
  modalToggleAnswersBtn: document.getElementById("modal-toggle-answers-btn"),
  modalBody: document.getElementById("modal-body"),
  modalMetaFoot: document.getElementById("modal-meta-foot"),
  modalCopyBtn: document.getElementById("modal-copy-btn"),
  modalDownloadBtn: document.getElementById("modal-download-btn"),
  modalCloseBtn: document.getElementById("modal-close-btn"),
  toast: document.getElementById("toast"),
};

let toastTimer = null;

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove("hidden");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add("hidden");
  }, 2600);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function initTheme() {
  const saved = localStorage.getItem("gradpath_bank_site_theme");
  const initial =
    saved === "dark" || saved === "light"
      ? saved
      : window.matchMedia?.("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
  applyTheme(initial);
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("gradpath_bank_site_theme", theme);
  if (theme === "dark") {
    els.themeIcon.textContent = "☀";
    els.themeLabel.textContent = "浅色模式";
  } else {
    els.themeIcon.textContent = "☾";
    els.themeLabel.textContent = "深色模式";
  }
}

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    const tmp = document.createElement("textarea");
    tmp.value = text;
    document.body.appendChild(tmp);
    tmp.select();
    document.execCommand("copy");
    tmp.remove();
    showToast(successMsg);
  }
}

function resolveDownloadUrl(entry) {
  return new URL(entry.downloadUrl, window.location.href).href;
}

function getDownloadFileName(entry) {
  const rawName = String(entry.downloadUrl || "").split("/").pop();
  if (rawName && rawName.endsWith(".json")) return rawName;
  return `${entry.id || "gradpath-bank"}.json`;
}

async function loadBankPack(entry) {
  if (state.packCache.has(entry.id)) {
    return {
      schemaObj: state.packCache.get(entry.id),
      rawText: state.rawTextCache.get(entry.id),
    };
  }
  const url = resolveDownloadUrl(entry);
  const resp = await fetch(url, { cache: "no-store" });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}：无法读取题库文件`);
  }
  const rawText = await resp.text();
  const schemaObj = JSON.parse(rawText);
  state.packCache.set(entry.id, schemaObj);
  state.rawTextCache.set(entry.id, rawText);
  return { schemaObj, rawText };
}

async function handleDownloadEntry(entry) {
  try {
    const { rawText } = await loadBankPack(entry);
    const blob = new Blob([rawText], { type: "application/json;charset=utf-8" });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = getDownloadFileName(entry);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    showToast(`已开始下载：${getDownloadFileName(entry)}`);
  } catch (err) {
    showToast(`下载失败：${err.message}`);
  }
}

async function handleCopyEntryJson(entry) {
  try {
    const { rawText } = await loadBankPack(entry);
    await copyText(rawText, `已复制「${entry.title}」完整 JSON`);
  } catch (err) {
    showToast(`复制失败：${err.message}`);
  }
}

function getFilteredBanks() {
  if (!state.manifest) return [];
  const q = state.searchQuery.trim().toLowerCase();
  return state.manifest.banks.filter((b) => {
    if (state.selectedSubject !== "全部" && b.subjectCategory !== state.selectedSubject) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      b.title,
      b.description,
      b.subjectCategory,
      ...(Array.isArray(b.tags) ? b.tags : []),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

function renderBanks() {
  const list = getFilteredBanks();
  const total = state.manifest ? state.manifest.banks.length : 0;
  els.resultCounter.textContent = `显示 ${list.length} / ${total} 套题库`;

  if (list.length === 0) {
    els.bankGrid.innerHTML =
      '<div class="empty-box">未找到匹配的题库包，试试切换科目或清空搜索词。</div>';
    return;
  }

  els.bankGrid.innerHTML = list
    .map((entry) => {
      const badgeCls = SUBJECT_BADGE_MAP[entry.subjectCategory] || "badge-general";
      const tagsHtml = (entry.tags || [])
        .slice(0, 5)
        .map(
          (t) =>
            `<button type="button" class="tag-chip" data-tag="${escapeHtml(t)}"># ${escapeHtml(t)}</button>`,
        )
        .join("");
      return `
        <article class="bank-card" data-bank-id="${escapeHtml(entry.id)}">
          <div>
            <div class="card-top">
              <span class="badge ${badgeCls}">${escapeHtml(entry.subjectCategory)}</span>
              <span class="card-count">${entry.questionCount} 题 · v${escapeHtml(entry.version)}</span>
            </div>
            <h3 class="card-title">${escapeHtml(entry.title)}</h3>
            <p class="card-desc">${escapeHtml(entry.description)}</p>
            ${tagsHtml ? `<div class="tag-list">${tagsHtml}</div>` : ""}
            <div class="card-meta">更新时间：${escapeHtml(entry.updatedAt)} · 文件：${escapeHtml(getDownloadFileName(entry))}</div>
          </div>
          <div class="card-actions">
            <button type="button" class="btn btn-outline" data-action="preview" data-id="${escapeHtml(entry.id)}">
              在线预览样题
            </button>
            <button type="button" class="btn btn-primary" data-action="download" data-id="${escapeHtml(entry.id)}">
              下载 .json
            </button>
            <button type="button" class="btn btn-ghost" data-action="copy" data-id="${escapeHtml(entry.id)}">
              复制 JSON
            </button>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderModalQuestions() {
  const schema = state.activePreviewSchema;
  if (!schema || !schema.pack) return;
  const allQuestions = schema.pack.questions || [];
  const filtered =
    state.modalTypeFilter === "all"
      ? allQuestions
      : allQuestions.filter((q) => q.type === state.modalTypeFilter);

  els.modalToggleAnswersBtn.textContent = state.modalExpandAll
    ? "全部收起答案与解析"
    : "全部展开参考答案与解析";

  if (filtered.length === 0) {
    els.modalBody.innerHTML =
      '<div class="empty-box">该题型下暂无题目，可切换「全部题型」查看。</div>';
    return;
  }

  els.modalBody.innerHTML = filtered
    .map((q, idx) => {
      const optionsHtml =
        Array.isArray(q.options) && q.options.length > 0
          ? `<ul class="q-options">${q.options.map((opt) => `<li>${escapeHtml(opt)}</li>`).join("")}</ul>`
          : "";
      const typeLabel = TYPE_LABEL_MAP[q.type] || q.type;
      const diffLabel = DIFFICULTY_LABEL_MAP[q.difficulty] || "中等";
      const expandCls = state.modalExpandAll ? "" : "hidden";
      const toggleText = state.modalExpandAll ? "收起答案解析" : "查看答案与解析";

      return `
        <div class="q-item">
          <div class="q-head">
            <div class="q-meta">
              <span class="badge badge-general">第 ${idx + 1} 题</span>
              <span>${escapeHtml(typeLabel)}</span>
              <span>· ${escapeHtml(q.chapter || "综合")}</span>
              <span>· 难度：${escapeHtml(diffLabel)}</span>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-toggle-q="${idx}">
              ${toggleText}
            </button>
          </div>
          <p class="q-stem">${escapeHtml(q.stem)}</p>
          ${optionsHtml}
          <div class="q-answer-panel ${expandCls}" data-answer-panel="${idx}">
            <div class="q-answer-line">参考答案：${escapeHtml(q.answer)}</div>
            <div class="q-analysis-line">解析：${escapeHtml(q.analysis || "暂无解析")}</div>
          </div>
        </div>
      `;
    })
    .join("");
}

function openPreviewModalWithSchema(schemaObj, entryMeta) {
  const pack = schemaObj.pack;
  state.activePreviewEntry = entryMeta;
  state.activePreviewSchema = schemaObj;
  state.modalTypeFilter = "all";
  state.modalExpandAll = false;

  const badgeCls = SUBJECT_BADGE_MAP[pack.subjectCategory] || "badge-general";
  els.modalBadges.innerHTML = `
    <span class="badge ${badgeCls}">${escapeHtml(pack.subjectCategory)}</span>
    <span class="badge badge-general">${pack.questions.length} 题 · v${escapeHtml(pack.version || "1.0.0")}</span>
  `;
  els.modalTitle.textContent = pack.title;
  els.modalDesc.textContent = pack.description || "";
  els.modalMetaFoot.textContent = `作者：${pack.author || "GradPath"} · 协议：gradpath-bank-v1`;

  for (const btn of els.modalTypeTabs.querySelectorAll(".type-tab")) {
    btn.classList.toggle("active", btn.dataset.qtype === "all");
  }

  renderModalQuestions();
  els.previewModal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

async function openPreviewModal(entry) {
  els.modalTitle.textContent = entry.title;
  els.modalDesc.textContent = "正在加载题包详情...";
  els.modalBody.innerHTML = '<div class="loading-box">正在读取 JSON 题目数据...</div>';
  els.previewModal.classList.remove("hidden");
  document.body.style.overflow = "hidden";

  try {
    const { schemaObj } = await loadBankPack(entry);
    openPreviewModalWithSchema(schemaObj, entry);
  } catch (err) {
    els.modalBody.innerHTML = `<div class="empty-box">加载失败：${escapeHtml(err.message)}</div>`;
  }
}

function closePreviewModal() {
  els.previewModal.classList.add("hidden");
  document.body.style.overflow = "";
}

function validateSchemaInput(rawText) {
  if (!rawText.trim()) {
    return { ok: false, errors: ["请输入或选择要校验的 JSON 内容"] };
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return { ok: false, errors: [`JSON 语法错误：${err.message}`] };
  }

  const errors = [];
  if (!parsed || typeof parsed !== "object") {
    return { ok: false, errors: ["根节点必须是 JSON 对象"] };
  }
  if (parsed.schema !== "gradpath-bank-v1") {
    errors.push('缺少或错误的 schema 字段，应为 "gradpath-bank-v1"');
  }
  const pack = parsed.pack;
  if (!pack || typeof pack !== "object") {
    errors.push("缺少 pack 对象");
    return { ok: false, errors };
  }
  if (!pack.title || typeof pack.title !== "string") {
    errors.push("pack.title 不能为空");
  }
  if (!VALID_SUBJECTS.has(pack.subjectCategory)) {
    errors.push("pack.subjectCategory 必须为：政治 / 英语 / 数学 / 专业课 / 通用");
  }
  if (!Array.isArray(pack.questions) || pack.questions.length === 0) {
    errors.push("pack.questions 必须为至少包含 1 道题目的数组");
    return { ok: false, errors };
  }

  const stats = { single: 0, multiple: 0, short: 0 };
  pack.questions.forEach((q, idx) => {
    const label = `第 ${idx + 1} 题`;
    if (!q || typeof q !== "object") {
      errors.push(`${label} 不是合法对象`);
      return;
    }
    if (!VALID_TYPES.has(q.type)) {
      errors.push(`${label} 的 type 必须是 single / multiple / short`);
    } else {
      stats[q.type] += 1;
    }
    if (typeof q.stem !== "string" || !q.stem.trim()) {
      errors.push(`${label} 缺少题干 stem`);
    }
    if (typeof q.answer !== "string" || !q.answer.trim()) {
      errors.push(`${label} 缺少参考答案 answer`);
    }
    if (
      (q.type === "single" || q.type === "multiple") &&
      (!Array.isArray(q.options) || q.options.length < 2)
    ) {
      errors.push(`${label} 为选择题，但 options 少于 2 项`);
    }
  });

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, parsed, stats };
}

function runValidator() {
  const res = validateSchemaInput(els.validatorTextarea.value);
  els.validatorResult.classList.remove("hidden", "ok", "err");

  if (!res.ok) {
    state.lastValidatedSchema = null;
    els.validatorResult.classList.add("err");
    els.validatorResult.innerHTML = `
      <strong>校验未通过（发现 ${res.errors.length} 个问题）：</strong>
      <ul>${res.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ul>
    `;
    return;
  }

  const { pack } = res.parsed;
  state.lastValidatedSchema = res.parsed;
  els.validatorResult.classList.add("ok");
  els.validatorResult.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
      <div>
        <strong>校验通过！符合 gradpath-bank-v1 标准规范</strong>
        <div>题库名：${escapeHtml(pack.title)} · 科目：${escapeHtml(pack.subjectCategory)} · 共 ${pack.questions.length} 题（单选 ${res.stats.single} / 多选 ${res.stats.multiple} / 简答 ${res.stats.short}）</div>
      </div>
      <button type="button" id="validator-preview-btn" class="btn btn-primary btn-sm">在线预览此题包</button>
    </div>
  `;

  const previewBtn = document.getElementById("validator-preview-btn");
  previewBtn?.addEventListener("click", () => {
    openPreviewModalWithSchema(res.parsed, {
      id: pack.id || "validated-pack",
      title: pack.title,
      downloadUrl: `./${pack.id || "validated-pack"}.json`,
    });
  });
}

async function initManifest() {
  const manifestUrl = new URL("./manifest.json", window.location.href).href;
  els.manifestUrlInput.value = manifestUrl;

  try {
    const resp = await fetch("./manifest.json", { cache: "no-store" });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const manifest = await resp.json();
    state.manifest = manifest;

    const banks = Array.isArray(manifest.banks) ? manifest.banks : [];
    const totalQuestions = banks.reduce((sum, b) => sum + (Number(b.questionCount) || 0), 0);
    const subjectSet = new Set(banks.map((b) => b.subjectCategory).filter(Boolean));

    els.statPackCount.textContent = String(banks.length);
    els.statQuestionCount.textContent = String(totalQuestions);
    els.statSubjectCount.textContent = String(subjectSet.size);
    els.statUpdatedAt.textContent = manifest.updatedAt || "--";

    renderBanks();
  } catch (err) {
    els.resultCounter.textContent = "清单加载失败";
    els.bankGrid.innerHTML = `
      <div class="empty-box">
        无法读取 <code>./manifest.json</code>（${escapeHtml(err.message)}）。<br/>
        若你是直接双击本地 HTML 文件打开，请改用 HTTP 服务访问（在项目目录运行 <code>pnpm bank-site:preview</code> 后打开 <code>http://localhost:4173</code>）。
      </div>
    `;
  }
}

function bindEvents() {
  els.themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyTheme(current === "dark" ? "light" : "dark");
  });

  els.copyManifestBtn.addEventListener("click", () => {
    void copyText(els.manifestUrlInput.value, "已复制 manifest.json 订阅地址，可粘贴到研路客户端使用");
  });

  els.subjectPills.addEventListener("click", (e) => {
    const btn = e.target.closest(".subject-pill");
    if (!btn) return;
    state.selectedSubject = btn.dataset.subject || "全部";
    for (const pill of els.subjectPills.querySelectorAll(".subject-pill")) {
      pill.classList.toggle("active", pill === btn);
    }
    renderBanks();
  });

  els.searchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderBanks();
  });

  els.resetFilterBtn.addEventListener("click", () => {
    state.selectedSubject = "全部";
    state.searchQuery = "";
    els.searchInput.value = "";
    for (const pill of els.subjectPills.querySelectorAll(".subject-pill")) {
      pill.classList.toggle("active", pill.dataset.subject === "全部");
    }
    renderBanks();
  });

  els.bankGrid.addEventListener("click", (e) => {
    const tagBtn = e.target.closest(".tag-chip");
    if (tagBtn) {
      const tag = tagBtn.dataset.tag || "";
      state.searchQuery = tag;
      els.searchInput.value = tag;
      renderBanks();
      return;
    }

    const actionBtn = e.target.closest("button[data-action]");
    if (!actionBtn || !state.manifest) return;
    const entry = state.manifest.banks.find((b) => b.id === actionBtn.dataset.id);
    if (!entry) return;

    const action = actionBtn.dataset.action;
    if (action === "preview") {
      void openPreviewModal(entry);
    } else if (action === "download") {
      void handleDownloadEntry(entry);
    } else if (action === "copy") {
      void handleCopyEntryJson(entry);
    }
  });

  els.modalCloseBtn.addEventListener("click", closePreviewModal);
  els.previewModal.addEventListener("click", (e) => {
    if (e.target === els.previewModal) closePreviewModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !els.previewModal.classList.contains("hidden")) {
      closePreviewModal();
    }
  });

  els.modalTypeTabs.addEventListener("click", (e) => {
    const tab = e.target.closest(".type-tab");
    if (!tab) return;
    state.modalTypeFilter = tab.dataset.qtype || "all";
    for (const btn of els.modalTypeTabs.querySelectorAll(".type-tab")) {
      btn.classList.toggle("active", btn === tab);
    }
    renderModalQuestions();
  });

  els.modalToggleAnswersBtn.addEventListener("click", () => {
    state.modalExpandAll = !state.modalExpandAll;
    renderModalQuestions();
  });

  els.modalBody.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-toggle-q]");
    if (!btn) return;
    const idx = btn.dataset.toggleQ;
    const panel = els.modalBody.querySelector(`[data-answer-panel="${idx}"]`);
    if (!panel) return;
    const willShow = panel.classList.contains("hidden");
    panel.classList.toggle("hidden", !willShow);
    btn.textContent = willShow ? "收起答案解析" : "查看答案与解析";
  });

  els.modalCopyBtn.addEventListener("click", () => {
    if (state.activePreviewSchema) {
      const jsonText = JSON.stringify(state.activePreviewSchema, null, 2);
      void copyText(jsonText, `已复制「${state.activePreviewSchema.pack.title}」完整 JSON`);
    }
  });

  els.modalDownloadBtn.addEventListener("click", () => {
    if (state.activePreviewEntry && state.manifest?.banks.some((b) => b.id === state.activePreviewEntry.id)) {
      void handleDownloadEntry(state.activePreviewEntry);
    } else if (state.activePreviewSchema) {
      const jsonText = JSON.stringify(state.activePreviewSchema, null, 2);
      const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${state.activePreviewSchema.pack.id || "validated-bank"}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast("已导出通过校验的题库 JSON");
    }
  });

  els.validatorFileInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void file.text().then((txt) => {
      els.validatorTextarea.value = txt;
      runValidator();
    });
    e.currentTarget.value = "";
  });

  els.validatorSampleBtn.addEventListener("click", () => {
    els.validatorTextarea.value = JSON.stringify(SAMPLE_BANK_TEMPLATE, null, 2);
    runValidator();
  });

  els.validatorClearBtn.addEventListener("click", () => {
    els.validatorTextarea.value = "";
    els.validatorResult.classList.add("hidden");
    state.lastValidatedSchema = null;
  });

  els.validatorRunBtn.addEventListener("click", runValidator);
}

initTheme();
bindEvents();
void initManifest();
