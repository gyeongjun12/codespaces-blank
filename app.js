const STORAGE_KEY = "dasi-jeongdap-notes-v1";
const REVIEW_INTERVALS = [1, 3, 7, 14, 30];

const elements = {
  list: document.querySelector("#notes-list"),
  dialog: document.querySelector("#note-dialog"),
  form: document.querySelector("#note-form"),
  reviewDialog: document.querySelector("#review-dialog"),
  toast: document.querySelector("#toast"),
  search: document.querySelector("#search-input"),
  subjectFilter: document.querySelector("#subject-filter"),
};

let notes = loadNotes();
let activeView = "notes";
let activeFilter = "all";
let reviewQueue = [];
let reviewIndex = 0;
let toastTimer;

function loadNotes() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) throw new Error("Saved notes are not a list.");
    return parsed.filter((note) =>
      note &&
      typeof note.id === "string" &&
      typeof note.subject === "string" &&
      typeof note.question === "string" &&
      typeof note.answer === "string",
    );
  } catch (error) {
    console.error("Could not load saved notes.", error);
    window.setTimeout(() => showToast("저장된 오답을 불러오지 못했어요."), 0);
    return [];
  }
}

function saveNotes() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
    return true;
  } catch (error) {
    console.error("Could not save notes.", error);
    showToast("저장에 실패했어요. 브라우저 저장 공간을 확인해 주세요.");
    return false;
  }
}

function todayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(date, days) {
  const result = new Date(`${date}T12:00:00`);
  result.setDate(result.getDate() + days);
  return todayKey(result);
}

function isDue(note) {
  return !note.nextReview || note.nextReview <= todayKey();
}

function formatDate(value) {
  if (!value) return "복습 대기 중";
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "복습 대기 중";
  return new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric" }).format(date);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => elements.toast.classList.remove("visible"), 2600);
}

function updateStats() {
  const due = notes.filter(isDue).length;
  const mastered = notes.filter((note) => (note.correctCount || 0) > 0).length;
  const today = todayKey();
  const reviewedToday = notes.some((note) => note.lastReviewed === today);

  document.querySelector("#stat-total").innerHTML = `${notes.length}<span>개</span>`;
  document.querySelector("#stat-due").innerHTML = `${due}<span>개</span>`;
  document.querySelector("#stat-mastered").innerHTML = `${mastered}<span>개</span>`;
  document.querySelector("#stat-streak").innerHTML = `${reviewedToday ? 1 : 0}<span>일</span>`;
  document.querySelector("#due-caption").textContent = due ? "오늘 복습하고 기억을 다져봐요" : "복습할 오답이 없어요";
  document.querySelector("#nav-count").textContent = notes.length;
  document.querySelector("#due-nav-count").textContent = due;
  document.querySelector("#due-filter-count").textContent = due;
}

function updateSubjectOptions() {
  const selected = elements.subjectFilter.value;
  const subjects = [...new Set(notes.map((note) => note.subject.trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "ko"));
  elements.subjectFilter.innerHTML = '<option value="">전체 과목</option>';
  for (const subject of subjects) {
    const option = document.createElement("option");
    option.value = subject;
    option.textContent = subject;
    elements.subjectFilter.append(option);
  }
  if (subjects.includes(selected)) elements.subjectFilter.value = selected;
}

function getVisibleNotes() {
  const query = elements.search.value.trim().toLocaleLowerCase("ko");
  const subject = elements.subjectFilter.value;
  return notes
    .filter((note) => activeView !== "due" || isDue(note))
    .filter((note) => activeFilter === "all" || (activeFilter === "due" ? isDue(note) : (note.correctCount || 0) > 0))
    .filter((note) => !subject || note.subject === subject)
    .filter((note) => !query || `${note.subject} ${note.question} ${note.answer}`.toLocaleLowerCase("ko").includes(query))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function renderNotes() {
  updateStats();
  updateSubjectOptions();
  const visibleNotes = getVisibleNotes();
  document.querySelector("#list-count").textContent = visibleNotes.length;

  if (!visibleNotes.length) {
    const hasNotes = notes.length > 0;
    const title = hasNotes ? "조건에 맞는 오답이 없어요" : "첫 오답을 기록해 볼까요?";
    const description = hasNotes
      ? "검색어나 필터를 바꿔 다시 확인해 주세요."
      : "틀린 문제를 기록하고, 나만의 합격 노트를 만들어보세요.";
    elements.list.innerHTML = `
      <div class="empty-state">
        <div class="empty-illustration" aria-hidden="true">${hasNotes ? "⌕" : "✎"}</div>
        <h3>${title}</h3>
        <p>${description}</p>
        ${hasNotes ? "" : '<button class="button button-primary" id="empty-add-button" type="button">오답 기록하기 <span>→</span></button>'}
      </div>`;
    document.querySelector("#empty-add-button")?.addEventListener("click", () => openNoteDialog());
    return;
  }

  elements.list.innerHTML = visibleNotes.map((note, index) => {
    const mastered = (note.correctCount || 0) > 0;
    return `
      <article class="note-card" style="animation-delay:${Math.min(index, 6) * 35}ms">
        <div class="note-main">
          <div class="note-meta">
            <span class="subject-chip">${escapeHtml(note.subject)}</span>
            <span class="note-date">${formatDate(note.createdAt)} 기록</span>
          </div>
          <p class="note-question">${escapeHtml(note.question)}</p>
          <p class="note-preview">${escapeHtml(note.answer)}</p>
        </div>
        <div class="note-side">
          <div>
            <span class="status-pill ${mastered ? "mastered" : ""}">${mastered ? "복습 중" : "복습 예정"}</span>
            <span class="review-date">${mastered ? `다음 복습 ${formatDate(note.nextReview)}` : "아직 복습 전"}</span>
          </div>
          <div class="note-actions">
            <button class="icon-button note-action-edit" data-edit="${escapeHtml(note.id)}" type="button" aria-label="오답 수정">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5 5 5M4 20l4.2-.9L19 8.3 15.7 5 4.9 15.8 4 20Z" /></svg>
            </button>
            <button class="icon-button note-action-delete" data-delete="${escapeHtml(note.id)}" type="button" aria-label="오답 삭제">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
            </button>
          </div>
        </div>
      </article>`;
  }).join("");

  elements.list.querySelectorAll("[data-edit]").forEach((button) => {
    button.addEventListener("click", () => openNoteDialog(button.dataset.edit));
  });
  elements.list.querySelectorAll("[data-delete]").forEach((button) => {
    button.addEventListener("click", () => deleteNote(button.dataset.delete));
  });
}

function openNoteDialog(id = "") {
  elements.form.reset();
  document.querySelector("#note-id").value = id;
  const note = notes.find((item) => item.id === id);
  document.querySelector("#dialog-title").innerHTML = note ? "오답 수정하기<span>.</span>" : "오답 기록하기<span>.</span>";
  document.querySelector("#note-subject").value = note?.subject || "";
  document.querySelector("#note-question").value = note?.question || "";
  document.querySelector("#note-answer").value = note?.answer || "";
  elements.dialog.showModal();
  document.querySelector("#note-subject").focus();
}

function deleteNote(id) {
  const note = notes.find((item) => item.id === id);
  if (!note || !window.confirm("이 오답을 삭제할까요?")) return;
  notes = notes.filter((item) => item.id !== id);
  if (saveNotes()) {
    renderNotes();
    showToast("오답을 삭제했어요.");
  }
}

function updateView(view) {
  activeView = view;
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === view));
  document.querySelector("#breadcrumb-current").textContent = view === "due" ? "오늘 복습" : "내 오답노트";
  document.querySelector("#page-title").innerHTML = `${view === "due" ? "오늘 복습" : "내 오답노트"}<span class="title-period">.</span>`;
  document.querySelector("#page-subtitle").textContent = view === "due"
    ? "오늘 복습할 문제를 확인하고, 기억을 더 단단하게 만들어요."
    : "틀린 문제를 모아두고, 내 것으로 만들어봐요.";
  document.querySelector("#list-heading").innerHTML = `${view === "due" ? "복습할 오답" : "모든 오답"} <span class="heading-count" id="list-count">0</span>`;
  document.querySelector("#list-description").textContent = view === "due"
    ? "오늘이 복습 예정일인 문제예요."
    : "기록한 문제를 한눈에 확인해요.";
  renderNotes();
  document.querySelector(".notes-section").scrollIntoView({ behavior: "smooth", block: "start" });
}

function startReview() {
  reviewQueue = notes.filter(isDue).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((note) => note.id);
  if (!reviewQueue.length) {
    showToast(notes.length ? "오늘 복습할 문제가 없어요. 잘하고 있어요!" : "먼저 오답을 기록해 보세요.");
    return;
  }
  reviewIndex = 0;
  showReviewCard();
  elements.reviewDialog.showModal();
}

function showReviewCard() {
  const note = notes.find((item) => item.id === reviewQueue[reviewIndex]);
  if (!note) {
    finishReview();
    return;
  }
  document.querySelector("#review-progress-text").textContent = `${reviewIndex + 1} / ${reviewQueue.length}`;
  document.querySelector("#review-progress-bar").style.width = `${((reviewIndex + 1) / reviewQueue.length) * 100}%`;
  document.querySelector("#review-subject").textContent = note.subject;
  document.querySelector("#review-question").textContent = note.question;
  document.querySelector("#review-answer-text").textContent = note.answer;
  document.querySelector("#review-answer").hidden = true;
  document.querySelector("#review-actions").hidden = false;
  document.querySelector("#review-rating").hidden = true;
}

function finishReview() {
  elements.reviewDialog.close();
  renderNotes();
  showToast("오늘의 복습을 마쳤어요. 정말 잘했어요!");
}

function rateReview(known) {
  const note = notes.find((item) => item.id === reviewQueue[reviewIndex]);
  if (!note) return;
  const today = todayKey();
  note.lastReviewed = today;
  note.reviewCount = (note.reviewCount || 0) + 1;
  if (known) {
    note.correctCount = (note.correctCount || 0) + 1;
    note.streak = (note.streak || 0) + 1;
    const interval = REVIEW_INTERVALS[Math.min(note.streak - 1, REVIEW_INTERVALS.length - 1)];
    note.nextReview = addDays(today, interval);
  } else {
    note.streak = 0;
    note.nextReview = addDays(today, 1);
  }
  if (!saveNotes()) return;
  reviewIndex += 1;
  if (reviewIndex >= reviewQueue.length) finishReview();
  else showReviewCard();
}

document.querySelector("#today-label").textContent = new Intl.DateTimeFormat("ko-KR", {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "short",
}).format(new Date());

document.querySelector("#add-note-button").addEventListener("click", () => openNoteDialog());
document.querySelector("#close-dialog").addEventListener("click", () => elements.dialog.close());
document.querySelector("#cancel-dialog").addEventListener("click", () => elements.dialog.close());
document.querySelector("#start-review-button").addEventListener("click", startReview);
document.querySelector("#close-review").addEventListener("click", () => elements.reviewDialog.close());
document.querySelector("#reveal-answer").addEventListener("click", () => {
  document.querySelector("#review-answer").hidden = false;
  document.querySelector("#review-actions").hidden = true;
  document.querySelector("#review-rating").hidden = false;
});
document.querySelector("#mark-again").addEventListener("click", () => rateReview(false));
document.querySelector("#mark-known").addEventListener("click", () => rateReview(true));
document.querySelectorAll(".nav-item").forEach((button) => button.addEventListener("click", () => updateView(button.dataset.view)));
document.querySelectorAll(".filter-tab").forEach((button) => button.addEventListener("click", () => {
  activeFilter = button.dataset.filter;
  document.querySelectorAll(".filter-tab").forEach((tab) => tab.classList.toggle("active", tab === button));
  renderNotes();
}));
elements.search.addEventListener("input", renderNotes);
elements.subjectFilter.addEventListener("change", renderNotes);
document.querySelector(".search-box kbd").addEventListener("click", () => elements.search.focus());
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    elements.search.focus();
  }
});

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!elements.form.reportValidity()) return;
  const id = document.querySelector("#note-id").value;
  const current = notes.find((note) => note.id === id);
  const updated = {
    id: current?.id || crypto.randomUUID(),
    subject: document.querySelector("#note-subject").value.trim(),
    question: document.querySelector("#note-question").value.trim(),
    answer: document.querySelector("#note-answer").value.trim(),
    createdAt: current?.createdAt || new Date().toISOString(),
    nextReview: current?.nextReview || null,
    lastReviewed: current?.lastReviewed || null,
    reviewCount: current?.reviewCount || 0,
    correctCount: current?.correctCount || 0,
    streak: current?.streak || 0,
  };
  if (current) notes = notes.map((note) => note.id === id ? updated : note);
  else notes.push(updated);

  if (saveNotes()) {
    elements.dialog.close();
    renderNotes();
    showToast(current ? "오답을 수정했어요." : "오답을 기록했어요. 잘하셨어요!");
  }
});

renderNotes();
