(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const FEEDBACK_EMAIL = 'khanhnguyen06112007@gmail.com';
  const AUTH_KEY = 'networkQuizSession';
  const MISTAKES_PREFIX = 'networkQuizMistakes_v1';
  const HISTORY_PREFIX = 'networkQuizExamHistory_v1';
  const EXAM_QUESTION_COUNT = 80;
  const EXAM_DURATION_SECONDS = 90 * 60; // 1 giờ 30 phút

  const els = {
    login: $('#login'),
    loginForm: $('#login-form'),
    loginError: $('#login-error'),
    home: $('#home'),
    theory: $('#theory'),
    quiz: $('#quiz'),
    results: $('#results'),
    error: $('#error'),
    file: $('#json-file'),
    bankCount: $('#bank-count'),
    modeCards: $('#mode-cards'),
    topicsSection: $('#topics-section'),
    topicsGrid: $('#topics-grid'),
    loadArea: $('#load-area'),
    examMode: $('#exam-mode'),
    mistakesMode: $('#mistakes-mode'),
    clearMistakes: $('#clear-mistakes'),
    historyMode: $('#history-mode'),
    allInstantMode: $('#all-instant-mode'),
    dialog: $('#confirm-dialog'),
    dialogTitle: $('#dialog-title'),
    dialogMessage: $('#dialog-message'),
    feedbackDialog: $('#feedback-dialog'),
    examHistoryDialog: $('#exam-history-dialog'),
  };

  let bank = [];
  let bankByKey = new Map();
  let topics = [];
  let pendingTopic = null;
  let theoryCache = window.TOPIC_THEORY || null;
  let session = null;
  let reviewFilter = false;
  let currentUser = null;
  let authToken = null;
  let soundEnabled = localStorage.getItem('networkQuizSound') !== 'off';
  let examTimerId = null;
  let examDeadline = null;

  /* Storage helpers */
  function storageKey(prefix) {
    return `${prefix}:${currentUser || 'Khách'}`;
  }

  function loadMistakesMap() {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey(MISTAKES_PREFIX)) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch {
      return {};
    }
  }

  function saveMistakesMap(map) {
    localStorage.setItem(storageKey(MISTAKES_PREFIX), JSON.stringify(map));
  }

  function recordMistake(questionKey) {
    const map = loadMistakesMap();
    const prev = map[questionKey] || { wrongCount: 0, lastWrongAt: null };
    map[questionKey] = {
      wrongCount: (Number(prev.wrongCount) || 0) + 1,
      lastWrongAt: new Date().toISOString(),
    };
    saveMistakesMap(map);
    refreshHomeMeta();
  }

  function removeMistake(questionKey) {
    const map = loadMistakesMap();
    if (!Object.prototype.hasOwnProperty.call(map, questionKey)) return;
    delete map[questionKey];
    saveMistakesMap(map);
    refreshHomeMeta();
  }

  function clearAllMistakes() {
    localStorage.removeItem(storageKey(MISTAKES_PREFIX));
    refreshHomeMeta();
  }

  function getMistakeEntries() {
    const map = loadMistakesMap();
    return Object.entries(map)
      .map(([key, meta]) => ({
        question: bankByKey.get(key),
        wrongCount: Number(meta?.wrongCount) || 1,
        lastWrongAt: meta?.lastWrongAt || '',
      }))
      .filter(item => Boolean(item.question))
      .sort((a, b) => (b.wrongCount - a.wrongCount) || b.lastWrongAt.localeCompare(a.lastWrongAt));
  }

  function loadExamHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey(HISTORY_PREFIX)) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  function saveExamHistory(list) {
    localStorage.setItem(storageKey(HISTORY_PREFIX), JSON.stringify(list.slice(0, 100)));
  }

  function recordExamHistory(entry) {
    const list = loadExamHistory();
    list.unshift(entry);
    saveExamHistory(list);
    refreshHomeMeta();
  }

  function clearAllExamHistory() {
    localStorage.removeItem(storageKey(HISTORY_PREFIX));
    refreshHomeMeta();
  }

  /* Bank normalization & loading */
  function normalizeBank(data) {
    if (!data || !Array.isArray(data.topics)) {
      throw new Error('Không tìm thấy danh sách “topics” trong JSON. Hãy chọn tệp ngân hàng câu hỏi đúng định dạng.');
    }
    const flattened = [];
    const groupedTopics = [];
    const seen = new Set();

    data.topics.forEach((topic, topicIndex) => {
      if (!topic || !Array.isArray(topic.questions)) {
        throw new Error(`Chủ đề thứ ${topicIndex + 1} không có danh sách “questions” hợp lệ.`);
      }
      const topicId = topic.topic_id ?? topicIndex + 1;
      const topicTitle = topic.topic_title || `Chuyên đề ${String(topicId).padStart(2, '0')}`;
      const topicQuestions = [];

      topic.questions.forEach((q, questionIndex) => {
        const id = `${topicId}-${q?.id ?? questionIndex + 1}`;
        if (!q || typeof q.question !== 'string' || !q.question.trim()) {
          throw new Error(`Câu hỏi ${questionIndex + 1} trong chủ đề ${topicIndex + 1} thiếu nội dung.`);
        }
        if (!q.options || typeof q.options !== 'object') {
          throw new Error(`Câu hỏi “${q.question.slice(0, 50)}…” thiếu danh sách đáp án.`);
        }
        const options = Array.isArray(q.options)
          ? q.options.map((value, i) => {
              if (typeof value !== 'string') return ['', ''];
              const match = value.match(/^\s*([A-Z])\s*[.)\-:]\s*(.*)$/s);
              return match ? [match[1], match[2]] : [String.fromCharCode(65 + i), value];
            }).filter(([key, value]) => key && value)
          : Object.entries(q.options).filter(([key, value]) => key && typeof value === 'string');

        if (options.length < 2) {
          throw new Error(`Câu hỏi “${q.question.slice(0, 50)}…” cần có ít nhất 2 lựa chọn.`);
        }
        if (!options.some(([key]) => key === q.answer)) {
          throw new Error(`Đáp án đúng “${q.answer ?? ''}” không khớp với các lựa chọn ở câu hỏi “${q.question.slice(0, 50)}…”.`);
        }
        if (seen.has(id)) throw new Error(`ID câu hỏi bị trùng: ${id}.`);
        seen.add(id);

        const item = {
          ...q,
          options,
          explanation: typeof q.explanation === 'string' ? q.explanation : '',
          key: id,
          topicId,
          topicTitle,
        };
        flattened.push(item);
        topicQuestions.push(item);
      });

      groupedTopics.push({
        topicId,
        topicTitle,
        questions: topicQuestions,
      });
    });

    if (!flattened.length) throw new Error('Tệp JSON không có câu hỏi nào.');
    return { flattened, groupedTopics };
  }

  function showError(message) {
    els.error.textContent = message;
    els.error.hidden = false;
  }

  function loadData(data) {
    try {
      const normalized = normalizeBank(data);
      bank = normalized.flattened;
      topics = normalized.groupedTopics;
      bankByKey = new Map(bank.map(q => [q.key, q]));

      els.error.hidden = true;
      els.bankCount.textContent = `Đã sẵn sàng · ${topics.length} chủ đề · ${bank.length} câu`;
      $('#instant-count').textContent = bank.length;
      els.modeCards.hidden = false;
      els.topicsSection.hidden = false;
      els.loadArea.hidden = false;

      if (bank.length < EXAM_QUESTION_COUNT) {
        els.examMode.disabled = true;
        els.examMode.title = `Cần ít nhất ${EXAM_QUESTION_COUNT} câu để tạo đề thi cuối kì.`;
        els.examMode.style.opacity = '.55';
      } else {
        els.examMode.disabled = false;
        els.examMode.title = '';
        els.examMode.style.opacity = '';
      }
      refreshHomeMeta();
    } catch (error) {
      bank = [];
      topics = [];
      bankByKey = new Map();
      els.modeCards.hidden = true;
      els.topicsSection.hidden = true;
      els.bankCount.textContent = 'Không thể nạp ngân hàng câu hỏi';
      showError(error.message);
    }
  }

  async function loadDefaultBank() {
    try {
      const response = await fetch('./questions.json');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      loadData(await response.json());
    } catch (_) {
      if (window.QUIZ_DATA) loadData(window.QUIZ_DATA);
      else {
        els.bankCount.textContent = 'Chưa nạp được ngân hàng câu hỏi';
        showError('Không thể tải questions.json. Hãy đặt tệp cạnh index.html hoặc chọn tệp JSON bằng nút bên dưới.');
      }
    }
  }

  /* Home Dynamic UI */
  function renderTopicsGrid() {
    if (!els.topicsGrid) return;
    els.topicsGrid.replaceChildren();
    const mistakesMap = loadMistakesMap();

    topics.forEach((topic, index) => {
      const wrongInTopic = topic.questions.filter(q => Boolean(mistakesMap[q.key])).length;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'topic-card';

      const head = document.createElement('div');
      head.className = 'topic-card-head';

      const numBadge = document.createElement('span');
      numBadge.className = 'topic-num';
      numBadge.textContent = `Chủ đề ${String(index + 1).padStart(2, '0')}`;
      head.append(numBadge);

      if (wrongInTopic > 0) {
        const mistakeBadge = document.createElement('span');
        mistakeBadge.className = 'topic-mistake-pill';
        mistakeBadge.textContent = `${wrongInTopic} câu hay sai`;
        head.append(mistakeBadge);
      }

      const cleanTitle = topic.topicTitle.replace(/^Chuyên đề\s*0?\d+\s*:\s*/i, '');
      const title = document.createElement('div');
      title.className = 'topic-card-title';
      title.textContent = cleanTitle;

      const foot = document.createElement('div');
      foot.className = 'topic-card-foot';
      const count = document.createElement('strong');
      count.textContent = `${topic.questions.length} câu hỏi · Giải thích ngay`;
      const arrow = document.createElement('span');
      arrow.className = 'arrow';
      arrow.textContent = '→';
      foot.append(count, arrow);

      card.append(head, title, foot);
      card.addEventListener('click', () => openTopicTheory(topic));
      els.topicsGrid.append(card);
    });
  }

  function refreshHomeMeta() {
    const mistakes = getMistakeEntries();
    const badge = $('#mistakes-badge');
    if (badge) {
      badge.textContent = `${mistakes.length} câu`;
      badge.className = `status-pill ${mistakes.length ? 'has-items' : 'neutral'}`;
    }
    if (els.mistakesMode) {
      els.mistakesMode.disabled = mistakes.length === 0;
      els.mistakesMode.textContent = mistakes.length ? `Luyện lại ${mistakes.length} câu →` : 'Chưa có câu sai';
    }
    if (els.clearMistakes) {
      els.clearMistakes.hidden = mistakes.length === 0;
    }

    const history = loadExamHistory();
    const historyBadge = $('#history-badge');
    const historySummaryLabel = $('#history-summary-label');
    if (historyBadge) {
      historyBadge.textContent = `${history.length} bài thi`;
      historyBadge.className = `status-pill ${history.length ? '' : 'neutral'}`;
    }
    if (historySummaryLabel) {
      if (history.length) {
        const best = Math.max(...history.map(item => Number(item.score10) || 0));
        historySummaryLabel.textContent = `Cao nhất: ${best.toFixed(2)} / 10 điểm`;
      } else {
        historySummaryLabel.textContent = 'Chưa có bài luyện đề nào';
      }
    }

    if (topics.length) renderTopicsGrid();
  }

  /* Authentication */
  function setSignedIn(username) {
    currentUser = username;
    els.login.hidden = true;
    els.home.hidden = false;
    $('#user-greeting').textContent = `Xin chào, ${username}`;
    $('#user-greeting').hidden = false;
    $('#logout').hidden = false;
    $('#open-feedback-btn').hidden = false;
    const senderInput = $('#feedback-sender');
    if (senderInput && !senderInput.value && username !== 'Khách') {
      senderInput.value = username;
    }
    refreshHomeMeta();
  }

  function signOut() {
    stopExamTimer();
    localStorage.removeItem(AUTH_KEY);
    currentUser = null;
    authToken = null;
    els.login.hidden = false;
    els.home.hidden = true;
    els.theory.hidden = true;
    els.quiz.hidden = true;
    els.results.hidden = true;
    $('#user-greeting').hidden = true;
    $('#logout').hidden = true;
    $('#open-feedback-btn').hidden = true;
    els.loginForm.reset();
    els.loginError.hidden = true;
  }

  $('#toggle-password')?.addEventListener('click', () => {
    const input = $('#password');
    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    $('#toggle-password').setAttribute('aria-label', isPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
  });

  els.loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    const username = $('#username').value;
    const password = $('#password').value;
    const apiUrl = window.QUIZ_API_URL;
    if (!apiUrl || !window.QUIZ_SUPABASE_PUBLISHABLE_KEY) {
      els.loginError.textContent = 'Chưa cấu hình dịch vụ đăng nhập. Bạn vẫn có thể tham gia với tư cách khách.';
      els.loginError.hidden = false;
      return;
    }
    const submit = $('.login-button', els.loginForm);
    submit.disabled = true;
    submit.textContent = 'Đang đăng nhập…';
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', username, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Đăng nhập không thành công.');
      authToken = result.token;
      localStorage.setItem(AUTH_KEY, JSON.stringify({ username: result.username, token: authToken }));
      els.loginError.hidden = true;
      setSignedIn(result.username);
    } catch (error) {
      els.loginError.textContent = error.message || 'Không thể kết nối dịch vụ đăng nhập. Hãy thử lại.';
      els.loginError.hidden = false;
    } finally {
      submit.disabled = false;
      submit.innerHTML = 'Đăng nhập <span>→</span>';
    }
  });

  $('#guest-login').addEventListener('click', () => {
    authToken = null;
    localStorage.setItem(AUTH_KEY, JSON.stringify({ guest: true }));
    els.loginError.hidden = true;
    setSignedIn('Khách');
  });

  $('#logout').addEventListener('click', signOut);

  $('#brand-home').addEventListener('click', event => {
    event.preventDefault();
    if (!currentUser) return;
    stopExamTimer();
    pendingTopic = null;
    els.theory.hidden = true;
    els.quiz.hidden = true;
    els.results.hidden = true;
    els.home.hidden = false;
    refreshHomeMeta();
    window.scrollTo(0, 0);
  });

  try {
    const remembered = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
    if (remembered?.guest) setSignedIn('Khách');
    else if (remembered?.username && remembered?.token) {
      authToken = remembered.token;
      setSignedIn(remembered.username);
    }
  } catch {
    localStorage.removeItem(AUTH_KEY);
  }

  /* Feedback via Email */
  function showStatusMessage(el, message) {
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.append(helper);
    helper.select();
    document.execCommand('copy');
    helper.remove();
  }

  function buildEmailPayload(type, sender, message) {
    const who = (sender || currentUser || 'Người dùng').trim();
    const cleanMessage = message.trim();
    const subject = `[Góp ý Ôn thi MMT] ${type}`;
    const body = [
      `Chủ đề: ${type}`,
      `Người gửi: ${who}`,
      '',
      'Nội dung góp ý:',
      cleanMessage,
    ].join('\n');
    return { subject, body };
  }

  function openGmailCompose(subject, body) {
    const params = new URLSearchParams({
      view: 'cm',
      fs: '1',
      to: FEEDBACK_EMAIL,
      su: subject,
      body,
    });
    window.open(`https://mail.google.com/mail/?${params.toString()}`, '_blank', 'noopener,noreferrer');
  }

  function openMailtoClient(subject, body) {
    const url = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.location.href = url;
  }

  function bindFeedbackForm({ formEl, typeEl, senderEl, messageEl, mailtoBtn, copyBtn, statusEl }) {
    if (!formEl) return;
    const validateAndBuild = () => {
      if (!messageEl.value.trim()) {
        messageEl.reportValidity();
        return null;
      }
      return buildEmailPayload(typeEl.value, senderEl ? senderEl.value : currentUser, messageEl.value);
    };

    formEl.addEventListener('submit', event => {
      event.preventDefault();
      const payload = validateAndBuild();
      if (!payload) return;
      openGmailCompose(payload.subject, payload.body);
      showStatusMessage(statusEl, `Đã mở cửa sổ soạn Gmail gửi đến ${FEEDBACK_EMAIL}.`);
    });

    mailtoBtn?.addEventListener('click', () => {
      const payload = validateAndBuild();
      if (!payload) return;
      openMailtoClient(payload.subject, payload.body);
      showStatusMessage(statusEl, `Đang mở ứng dụng Email mặc định để gửi tới ${FEEDBACK_EMAIL}.`);
    });

    copyBtn?.addEventListener('click', async () => {
      const payload = validateAndBuild();
      if (!payload) return;
      try {
        await copyToClipboard(`Đến: ${FEEDBACK_EMAIL}\nTiêu đề: ${payload.subject}\n\n${payload.body}`);
        showStatusMessage(statusEl, 'Đã sao chép email nhận và nội dung góp ý vào bộ nhớ tạm.');
      } catch {
        showStatusMessage(statusEl, `Không thể tự động sao chép. Hãy gửi trực tiếp đến ${FEEDBACK_EMAIL}.`);
      }
    });
  }

  bindFeedbackForm({
    formEl: $('#feedback-form'),
    typeEl: $('#feedback-type'),
    senderEl: $('#feedback-sender'),
    messageEl: $('#feedback-message'),
    mailtoBtn: $('#send-mailto-btn'),
    copyBtn: $('#copy-feedback-btn'),
    statusEl: $('#feedback-status'),
  });

  bindFeedbackForm({
    formEl: $('#modal-feedback-form'),
    typeEl: $('#modal-feedback-type'),
    senderEl: null,
    messageEl: $('#modal-feedback-message'),
    mailtoBtn: $('#modal-send-mailto'),
    copyBtn: $('#modal-copy-feedback'),
    statusEl: $('#modal-feedback-status'),
  });

  $('#copy-email-btn')?.addEventListener('click', async () => {
    const btn = $('#copy-email-btn');
    try {
      await copyToClipboard(FEEDBACK_EMAIL);
      btn.textContent = 'Đã sao chép ✓';
      window.setTimeout(() => { btn.textContent = 'Sao chép'; }, 2000);
    } catch {
      btn.textContent = FEEDBACK_EMAIL;
    }
  });

  function openFeedbackModal(prefillType = null, prefillMessage = '') {
    $('#modal-feedback-status').hidden = true;
    if (prefillType) $('#modal-feedback-type').value = prefillType;
    if (prefillMessage) $('#modal-feedback-message').value = prefillMessage;
    els.feedbackDialog.showModal();
  }

  $('#open-feedback-btn')?.addEventListener('click', () => {
    if (!els.home.hidden) {
      $('#feedback-panel').scrollIntoView({ behavior: 'smooth', block: 'center' });
      $('#feedback-message').focus({ preventScroll: true });
    } else {
      openFeedbackModal();
    }
  });

  $('#close-feedback-dialog')?.addEventListener('click', () => els.feedbackDialog.close());

  $('#report-question-btn')?.addEventListener('click', () => {
    if (!session) return;
    const q = session.questions[session.index];
    const prefill = [
      `Câu ${session.index + 1} (${q.topicTitle})`,
      `Nội dung: "${q.question}"`,
      '',
      'Lỗi gặp phải / Góp ý: ',
    ].join('\n');
    openFeedbackModal('Báo lỗi câu hỏi / đáp án', prefill);
  });

  /* Sound effects */
  function updateSoundButton() {
    const button = $('#sound-toggle');
    button.textContent = soundEnabled ? '♫ Âm thanh bật' : '♫ Âm thanh tắt';
    button.setAttribute('aria-pressed', String(soundEnabled));
    button.classList.toggle('muted', !soundEnabled);
  }

  function playSoundTone(outcome) {
    // outcome: 'correct' | 'wrong' | 'neutral'
    if (!soundEnabled) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      const context = new AudioContextClass();
      const notes = outcome === 'correct'
        ? [{ freq: 660, dur: 0.09, delay: 0, type: 'sine', vol: 0.13 }, { freq: 880, dur: 0.13, delay: 0.1, type: 'sine', vol: 0.14 }]
        : outcome === 'wrong'
          ? [{ freq: 240, dur: 0.11, delay: 0, type: 'triangle', vol: 0.11 }, { freq: 185, dur: 0.14, delay: 0.11, type: 'triangle', vol: 0.1 }]
          : [{ freq: 540, dur: 0.06, delay: 0, type: 'sine', vol: 0.07 }];

      notes.forEach(({ freq, dur, delay, type, vol }) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = context.currentTime + delay;
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(vol, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + dur + 0.01);
      });
      window.setTimeout(() => context.close(), 500);
    } catch (_) {
      /* Âm thanh không khả dụng trên một số trình duyệt hoặc thiết bị. */
    }
  }

  $('#sound-toggle').addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    localStorage.setItem('networkQuizSound', soundEnabled ? 'on' : 'off');
    updateSoundButton();
  });
  updateSoundButton();

  /* Custom JSON Bank Upload */
  els.file.addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      loadData(JSON.parse(await file.text()));
    } catch (error) {
      showError(error instanceof SyntaxError
        ? 'Tệp này không phải JSON hợp lệ. Hãy kiểm tra tệp rồi thử lại.'
        : `Không thể đọc tệp: ${error.message}`);
    }
    event.target.value = '';
  });

  /* Helpers */
  function shuffle(array) {
    const out = array.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function formatDuration(totalSeconds) {
    const sec = Math.max(0, Math.round(totalSeconds));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${h} giờ ${m} phút ${s} giây`;
    if (m > 0) return `${m} phút ${s} giây`;
    return `${s} giây`;
  }

  function isInstantMode(mode) {
    return mode === 'topic' || mode === 'mistakes' || mode === 'instant';
  }

  function stopExamTimer() {
    if (examTimerId !== null) window.clearInterval(examTimerId);
    examTimerId = null;
    examDeadline = null;
  }

  function startExamTimer() {
    stopExamTimer();
    const timer = $('#exam-timer');
    examDeadline = Date.now() + EXAM_DURATION_SECONDS * 1000;
    timer.hidden = false;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((examDeadline - Date.now()) / 1000));
      const minutes = Math.floor(remaining / 60);
      const seconds = remaining % 60;
      timer.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
      timer.classList.toggle('urgent', remaining <= 5 * 60);
      if (remaining <= 0) submitQuiz({ timedOut: true });
    };
    update();
    examTimerId = window.setInterval(update, 1000);
  }

  /* Quiz Launchers */
  function beginSession({ mode, questions, kindLabel, topicHeading }) {
    stopExamTimer();
    $('#exam-timer').hidden = true;
    $('#exam-timer').classList.remove('urgent');
    session = {
      mode,
      questions,
      answers: Array(questions.length).fill(null),
      index: 0,
      submitted: false,
      startedAt: Date.now(),
      kindLabel,
      topicHeading,
    };
    els.home.hidden = true;
    els.theory.hidden = true;
    els.results.hidden = true;
    els.quiz.hidden = false;
    $('#quiz-kind').textContent = kindLabel;
    $('#quiz-topic').textContent = topicHeading;
    $('#submit-top').innerHTML = mode === 'exam' ? 'Nộp bài <span>→</span>' : 'Kết thúc <span>→</span>';
    renderQuestion();
    if (mode === 'exam') startExamTimer();
    window.scrollTo(0, 0);
  }

  async function getTheoryEntry(topicId) {
    if (!theoryCache) {
      try {
        const res = await fetch('./theory.json');
        if (res.ok) theoryCache = await res.json();
      } catch (_) { /* Dùng fallback nếu không nạp được theory.json */ }
    }
    if (!theoryCache) return null;
    return theoryCache[String(topicId)] || theoryCache[Number(topicId)] || null;
  }

  async function openTopicTheory(topic) {
    if (!topic?.questions?.length) return;
    const entry = await getTheoryEntry(topic.topicId);
    if (!entry || !entry.html) {
      startTopicQuiz(topic);
      return;
    }

    pendingTopic = topic;
    $('#theory-topic-title').textContent = topic.topicTitle;
    $('#theory-file-caption').innerHTML = `Tài liệu trích từ file Word <b>${entry.fileName}</b>. Hãy lướt qua lý thuyết bên dưới, sau đó bấm <b>“Tôi đã đọc xong lý thuyết”</b> để bắt đầu làm bài.`;

    const downloadLink = $('#theory-download-link');
    if (entry.docPath) {
      downloadLink.href = entry.docPath;
      downloadLink.setAttribute('download', entry.fileName || '');
      downloadLink.hidden = false;
    } else {
      downloadLink.hidden = true;
    }

    $('#theory-content').innerHTML = entry.html;
    $('#theory-question-hint').textContent = `${topic.questions.length} câu hỏi trắc nghiệm (${topic.topicTitle}) đã sẵn sàng`;

    els.home.hidden = true;
    els.quiz.hidden = true;
    els.results.hidden = true;
    els.theory.hidden = false;
    window.scrollTo(0, 0);
  }

  $('#theory-back-home').addEventListener('click', () => {
    pendingTopic = null;
    els.theory.hidden = true;
    els.home.hidden = false;
    window.scrollTo(0, 0);
  });

  $('#theory-confirm-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!pendingTopic) return;
    const chosen = pendingTopic;
    pendingTopic = null;
    els.theory.hidden = true;
    startTopicQuiz(chosen);
  });

  function startTopicQuiz(topic) {
    if (!topic?.questions?.length) return;
    beginSession({
      mode: 'topic',
      questions: topic.questions.slice(),
      kindLabel: 'LUYỆN THEO CHỦ ĐỀ',
      topicHeading: topic.topicTitle,
    });
  }

  function startFinalExam() {
    if (bank.length < EXAM_QUESTION_COUNT) {
      showError(`Đề thi cuối kì cần ít nhất ${EXAM_QUESTION_COUNT} câu hỏi.`);
      return;
    }
    beginSession({
      mode: 'exam',
      questions: shuffle(bank).slice(0, EXAM_QUESTION_COUNT),
      kindLabel: 'ĐỀ THI CUỐI KÌ · 1H30P',
      topicHeading: 'Luyện đề thi cuối kì (80 câu)',
    });
  }

  function startMistakesQuiz() {
    const entries = getMistakeEntries();
    if (!entries.length) return;
    beginSession({
      mode: 'mistakes',
      questions: entries.map(item => item.question),
      kindLabel: 'ÔN TẬP TRỌNG TÂM',
      topicHeading: 'Những câu hỏi bạn thường sai',
    });
  }

  function startAllInstantQuiz() {
    if (!bank.length) return;
    beginSession({
      mode: 'instant',
      questions: bank.slice(),
      kindLabel: 'LUYỆN TẬP TOÀN BỘ',
      topicHeading: `Tất cả ${bank.length} câu hỏi`,
    });
  }

  els.examMode.addEventListener('click', startFinalExam);
  els.mistakesMode.addEventListener('click', startMistakesQuiz);
  els.allInstantMode.addEventListener('click', startAllInstantQuiz);

  els.clearMistakes.addEventListener('click', () => {
    clearAllMistakes();
  });

  /* Exam History Modal */
  function openExamHistoryModal() {
    const history = loadExamHistory();
    const summary = $('#exam-history-summary');
    const list = $('#exam-history-list');
    const clearBtn = $('#clear-exam-history');
    summary.replaceChildren();
    list.replaceChildren();

    const totalExams = history.length;
    const scores = history.map(item => Number(item.score10) || 0);
    const best = totalExams ? Math.max(...scores) : 0;
    const avg = totalExams ? scores.reduce((a, b) => a + b, 0) / totalExams : 0;

    [
      ['Số đề đã luyện', `${totalExams}`],
      ['Điểm cao nhất', totalExams ? `${best.toFixed(2)}/10` : '—'],
      ['Điểm trung bình', totalExams ? `${avg.toFixed(2)}/10` : '—'],
    ].forEach(([label, val]) => {
      const box = document.createElement('div');
      box.className = 'history-stat';
      const cap = document.createElement('span');
      cap.textContent = label;
      const num = document.createElement('strong');
      num.textContent = val;
      box.append(cap, num);
      summary.append(box);
    });

    clearBtn.hidden = totalExams === 0;

    if (!totalExams) {
      const empty = document.createElement('div');
      empty.className = 'exam-history-empty';
      empty.innerHTML = '<b>Chưa có bài luyện đề thi nào</b><span>Hãy vào mục “Luyện đề thi cuối kì” (80 câu · 1h30p) và nộp bài để lưu điểm tại đây.</span>';
      list.append(empty);
    } else {
      history.forEach((entry, index) => {
        const row = document.createElement('article');
        row.className = 'exam-history-item';

        const left = document.createElement('div');
        left.className = 'history-item-left';

        const num = document.createElement('span');
        num.className = 'history-index';
        num.textContent = `#${String(totalExams - index).padStart(2, '0')}`;

        const meta = document.createElement('div');
        meta.className = 'history-item-meta';
        const title = document.createElement('b');
        title.textContent = `Luyện đề thi cuối kì${entry.timedOut ? ' (Hết giờ)' : ''}`;
        const dateStr = new Intl.DateTimeFormat('vi-VN', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(entry.submittedAt));
        const sub = document.createElement('small');
        sub.textContent = `${dateStr} · ${formatDuration(entry.durationSeconds || 0)}`;
        meta.append(title, sub);
        left.append(num, meta);

        const right = document.createElement('div');
        right.className = 'history-item-right';
        const scoreVal = Number(entry.score10) || 0;
        const scorePill = document.createElement('span');
        scorePill.className = `history-score-pill${scoreVal < 5 ? ' below' : ''}`;
        scorePill.textContent = `${scoreVal.toFixed(2)} / 10`;
        const countInfo = document.createElement('small');
        countInfo.textContent = `Đúng ${entry.correct}/${entry.total} câu`;
        right.append(scorePill, countInfo);

        row.append(left, right);
        list.append(row);
      });
    }

    els.examHistoryDialog.showModal();
  }

  els.historyMode.addEventListener('click', openExamHistoryModal);
  $('#close-exam-history').addEventListener('click', () => els.examHistoryDialog.close());
  $('#clear-exam-history').addEventListener('click', () => {
    clearAllExamHistory();
    openExamHistoryModal();
  });
  $('#start-exam-from-history').addEventListener('click', () => {
    els.examHistoryDialog.close();
    startFinalExam();
  });

  /* Quiz Question Rendering & Interaction */
  function selectAnswer(key) {
    if (!session || session.submitted) return;
    const instant = isInstantMode(session.mode);
    if (instant && session.answers[session.index] !== null) return;

    session.answers[session.index] = key;
    const q = session.questions[session.index];

    if (instant) {
      const isRight = key === q.answer;
      playSoundTone(isRight ? 'correct' : 'wrong');
      if (!isRight) {
        recordMistake(q.key);
      }
    } else {
      playSoundTone('neutral');
    }
    renderQuestion();
  }

  function renderQuestion() {
    const { questions, answers, index, submitted, mode } = session;
    const q = questions[index];
    const instant = isInstantMode(mode);
    const instantAnswered = instant && answers[index] !== null;
    const reveal = submitted || instantAnswered;

    const answered = answers.filter(value => value !== null).length;
    $('#question-position').textContent = `Câu ${index + 1}`;
    const correctSoFar = answers.reduce(
      (sum, answer, i) => sum + (answer !== null && answer === questions[i].answer ? 1 : 0),
      0,
    );
    $('#answered-count').textContent = instant
      ? `Đúng ${correctSoFar} · Đã làm ${answered}/${questions.length}`
      : `Đã làm ${answered}/${questions.length} câu`;
    $('#progress-fill').style.width = `${(answered / questions.length) * 100}%`;
    $('#question-counter').textContent = `${String(index + 1).padStart(2, '0')} / ${questions.length}`;
    $('#question-jump-label').textContent = `${index + 1} trên ${questions.length}`;
    $('#topic-label').textContent = q.topicTitle;
    $('#question-text').textContent = q.question;

    const options = $('#options');
    options.replaceChildren();
    q.options.forEach(([key, value]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'option';
      if (answers[index] === key) button.classList.add('selected');
      if (reveal && key === q.answer) button.classList.add('correct');
      if (reveal && answers[index] === key && key !== q.answer) button.classList.add('wrong');
      button.disabled = reveal;

      const mark = document.createElement('span');
      mark.className = 'option-letter';
      mark.textContent = key;

      const text = document.createElement('span');
      text.textContent = value;

      button.append(mark, text);
      button.addEventListener('click', () => selectAnswer(key));
      options.append(button);
    });

    const explanation = $('#explanation');
    const actionBar = $('#mistake-action-bar');
    const savedNote = $('#mistake-saved-note');
    const removeMistakeBtn = $('#remove-mistake-btn');

    if (reveal) {
      explanation.hidden = false;
      const correct = document.createElement('b');
      correct.textContent = `Giải thích · Đáp án đúng: ${q.answer}`;
      const detail = document.createElement('span');
      detail.textContent = ` · ${q.explanation || 'Chưa có lời giải thích cho câu này.'}`;
      explanation.replaceChildren(correct, detail);

      const isUserWrong = answers[index] !== null && answers[index] !== q.answer;
      const isUserRight = answers[index] === q.answer;
      const inMistakesMap = Boolean(loadMistakesMap()[q.key]);

      if (instant && isUserWrong) {
        actionBar.hidden = false;
        savedNote.className = 'mistake-saved-note';
        savedNote.textContent = 'Đã lưu câu này vào mục “Những câu hỏi bạn thường sai” để bạn luyện lại.';
        removeMistakeBtn.hidden = true;
      } else if (mode === 'mistakes' && isUserRight && inMistakesMap) {
        actionBar.hidden = false;
        savedNote.className = 'mistake-saved-note is-ok';
        savedNote.textContent = 'Chính xác! Bạn đã trả lời đúng câu hỏi này.';
        removeMistakeBtn.hidden = false;
        removeMistakeBtn.onclick = () => {
          removeMistake(q.key);
          savedNote.textContent = 'Đã gỡ câu hỏi khỏi danh sách những câu hay sai.';
          removeMistakeBtn.hidden = true;
        };
      } else {
        actionBar.hidden = true;
      }
    } else {
      explanation.hidden = true;
      explanation.replaceChildren();
      actionBar.hidden = true;
    }

    $('#prev-question').disabled = index === 0;
    $('#next-question').disabled = index === questions.length - 1;
    renderNavigator();
  }

  function renderNavigator() {
    const grid = $('#navigator-grid');
    grid.replaceChildren();
    const { questions, answers, index, submitted, mode } = session;
    const instant = isInstantMode(mode);

    questions.forEach((q, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = i + 1;
      if (answers[i] !== null) button.classList.add('answered');
      if (i === index) button.classList.add('current');
      if (submitted || (instant && answers[i] !== null)) {
        button.classList.add(answers[i] === q.answer ? 'review-right' : 'review-wrong');
      }
      button.setAttribute('aria-label', `Câu ${i + 1}${answers[i] === null ? ', chưa làm' : ', đã chọn'}`);
      button.addEventListener('click', () => {
        session.index = i;
        renderQuestion();
      });
      grid.append(button);
    });

    const answered = answers.filter(value => value !== null).length;
    const correct = answers.reduce(
      (sum, answer, i) => sum + (answer !== null && answer === questions[i].answer ? 1 : 0),
      0,
    );
    $('#navigator-summary').textContent = instant
      ? `${correct} đúng · ${answered} đã làm · ${questions.length - answered} còn lại`
      : `${answered} đã làm · ${questions.length - answered} còn lại`;
  }

  $('#prev-question').addEventListener('click', () => {
    if (session?.index > 0) {
      session.index--;
      renderQuestion();
    }
  });

  $('#next-question').addEventListener('click', () => {
    if (session && session.index < session.questions.length - 1) {
      session.index++;
      renderQuestion();
    }
  });

  $('#navigator-toggle').addEventListener('click', () => {
    const nav = $('.navigator');
    nav.classList.toggle('collapsed');
    $('#navigator-toggle').textContent = nav.classList.contains('collapsed') ? '+' : '−';
  });

  $('#back-home').addEventListener('click', () => {
    stopExamTimer();
    pendingTopic = null;
    els.theory.hidden = true;
    els.quiz.hidden = true;
    els.results.hidden = true;
    els.home.hidden = false;
    refreshHomeMeta();
    window.scrollTo(0, 0);
  });

  $('#submit-top').addEventListener('click', openSubmitDialog);

  function openSubmitDialog() {
    if (!session || session.submitted) return;
    const remaining = session.answers.filter(value => value === null).length;
    els.dialogTitle.textContent = remaining ? 'Bạn còn câu chưa chọn' : 'Sẵn sàng nộp bài?';
    els.dialogMessage.textContent = remaining
      ? `Còn ${remaining} câu chưa có đáp án. Bạn vẫn có thể nộp bài và các câu chưa làm sẽ tính là sai.`
      : 'Sau khi nộp bài, bạn sẽ thấy điểm tổng kết và xem lại chi tiết từng câu.';
    els.dialog.showModal();
  }

  els.dialog.addEventListener('close', () => {
    if (els.dialog.returnValue === 'submit') submitQuiz();
  });

  function submitQuiz({ timedOut = false } = {}) {
    if (!session || session.submitted) return;
    session.submitted = true;
    session.timedOut = timedOut;
    const elapsedSeconds = Math.max(1, Math.round((Date.now() - session.startedAt) / 1000));
    session.durationSeconds = session.mode === 'exam'
      ? Math.min(EXAM_DURATION_SECONDS, elapsedSeconds)
      : elapsedSeconds;

    stopExamTimer();
    if (timedOut && els.dialog.open) els.dialog.close('timeout');

    let correct = 0;
    session.questions.forEach((q, i) => {
      const userAnswer = session.answers[i];
      if (userAnswer === q.answer) {
        correct++;
      } else if (session.mode === 'exam' && userAnswer !== null) {
        // Lưu các câu chọn sai trong bài thi cuối kì vào danh sách câu hay sai
        recordMistake(q.key);
      }
    });

    const total = session.questions.length;
    const score10 = Number(((correct / total) * 10).toFixed(2));
    session.score10 = score10;

    if (session.mode === 'exam') {
      recordExamHistory({
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        submittedAt: new Date().toISOString(),
        correct,
        total,
        score10,
        durationSeconds: session.durationSeconds,
        timedOut,
      });
    }

    renderQuestion();
    renderResults(correct);
    els.quiz.hidden = true;
    els.results.hidden = false;
    window.scrollTo(0, 0);
  }

  /* Results */
  function renderResults(correct) {
    reviewFilter = false;
    const total = session.questions.length;
    const percent = Math.round((correct / total) * 100);
    const score10 = Number(((correct / total) * 10).toFixed(2));
    const isExam = session.mode === 'exam';

    const radius = 62;
    const circumference = 2 * Math.PI * radius;
    const ratio = isExam ? score10 / 10 : percent / 100;
    const dashOffset = circumference * (1 - ratio);

    els.results.replaceChildren();

    const hero = document.createElement('section');
    hero.className = 'result-hero';
    hero.innerHTML = `
      <span class="eyebrow">${isExam ? 'KẾT QUẢ LUYỆN ĐỀ THI CUỐI KÌ' : 'KẾT QUẢ LUYỆN TẬP'}</span>
      <h1>${isExam ? `Tổng kết: ${score10.toFixed(2)} / 10 điểm` : 'Bạn đã hoàn thành!'}</h1>
      <div class="score-ring-wrap">
        <svg class="score-ring" viewBox="0 0 156 156" aria-hidden="true">
          <circle class="score-ring-track" cx="78" cy="78" r="${radius}"></circle>
          <circle class="score-ring-fill" cx="78" cy="78" r="${radius}"
            stroke-dasharray="${circumference.toFixed(2)}"
            stroke-dashoffset="${dashOffset.toFixed(2)}"></circle>
        </svg>
        <div class="score-ring-center">
          <div class="score">${isExam ? `${score10.toFixed(2)}/10` : `${correct}/${total}`}</div>
          <div class="score-percent">${isExam ? `${correct}/${total} câu` : `${percent}%`}</div>
        </div>
      </div>
      <div class="score-sub">
        ${isExam
          ? `Số câu đúng: ${correct}/${total} (${percent}%) · Quy đổi hệ 10: <b>${score10.toFixed(2)} điểm</b> · Thời gian: ${formatDuration(session.durationSeconds)}`
          : `Số câu trả lời đúng: ${correct} trên ${total} câu (${score10.toFixed(2)}/10 điểm)`}
      </div>
    `;

    const actions = document.createElement('div');
    actions.className = 'result-actions';

    const retry = document.createElement('button');
    retry.className = 'primary-action';
    retry.type = 'button';
    retry.textContent = isExam ? 'Làm đề thi cuối kì mới' : 'Luyện lại phần này';
    retry.addEventListener('click', () => {
      if (isExam) startFinalExam();
      else if (session.mode === 'mistakes') startMistakesQuiz();
      else beginSession({
        mode: session.mode,
        questions: session.questions.slice(),
        kindLabel: session.kindLabel,
        topicHeading: session.topicHeading,
      });
    });

    const home = document.createElement('button');
    home.className = 'secondary-action';
    home.type = 'button';
    home.textContent = 'Về màn hình chính';
    home.addEventListener('click', () => {
      els.results.hidden = true;
      els.home.hidden = false;
      refreshHomeMeta();
      window.scrollTo(0, 0);
    });

    actions.append(retry, home);

    if (isExam) {
      const historyBtn = document.createElement('button');
      historyBtn.className = 'secondary-action';
      historyBtn.type = 'button';
      historyBtn.textContent = 'Xem lịch sử luyện đề';
      historyBtn.addEventListener('click', openExamHistoryModal);
      actions.append(historyBtn);
    }

    const feedbackBtn = document.createElement('button');
    feedbackBtn.className = 'secondary-action';
    feedbackBtn.type = 'button';
    feedbackBtn.textContent = 'Góp ý qua Email';
    feedbackBtn.addEventListener('click', () => {
      openFeedbackModal(
        'Báo lỗi câu hỏi / đáp án',
        `Kết quả (${session.topicHeading}): ${correct}/${total} câu (${score10.toFixed(2)}/10 điểm).\n\nNội dung góp ý: `,
      );
    });
    actions.append(feedbackBtn);

    const head = document.createElement('div');
    head.className = 'review-head';
    head.innerHTML = '<div><h2>Xem lại câu trả lời</h2><p>Đáp án đúng được đánh dấu xanh, câu trả lời sai được đánh dấu đỏ kèm lời giải thích.</p></div>';

    const filter = document.createElement('button');
    filter.className = 'filter-button';
    filter.type = 'button';
    filter.textContent = 'Chỉ xem các câu làm sai';
    filter.setAttribute('aria-pressed', 'false');

    const list = document.createElement('div');
    list.className = 'review-list';

    filter.addEventListener('click', () => {
      reviewFilter = !reviewFilter;
      filter.classList.toggle('active', reviewFilter);
      filter.setAttribute('aria-pressed', String(reviewFilter));
      renderReviewList(list);
    });
    head.append(filter);

    els.results.append(hero, actions);
    if (session.timedOut) {
      const notice = document.createElement('div');
      notice.className = 'result-notice';
      notice.textContent = 'Hết thời gian 1 giờ 30 phút: hệ thống đã tự động nộp bài thi và lưu kết quả vào Lịch sử luyện đề thi.';
      els.results.append(notice);
    } else if (isExam) {
      const notice = document.createElement('div');
      notice.className = 'result-notice';
      notice.textContent = 'Điểm bài thi đã được lưu vào mục “Lịch sử luyện đề thi” trên trang chủ.';
      els.results.append(notice);
    }
    els.results.append(head, list);
    renderReviewList(list);
  }

  function renderReviewList(list) {
    list.replaceChildren();
    const entries = session.questions
      .map((question, index) => ({ question, index }))
      .filter(({ question, index }) => !reviewFilter || session.answers[index] !== question.answer);

    if (!entries.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-review';
      empty.textContent = 'Tuyệt vời! Bạn không có câu nào làm sai.';
      list.append(empty);
      return;
    }

    entries.forEach(({ question: q, index }) => {
      const card = document.createElement('article');
      card.className = 'review-question';

      const meta = document.createElement('div');
      meta.className = 'question-meta';
      const topic = document.createElement('span');
      topic.className = 'topic-pill';
      topic.textContent = q.topicTitle;
      const number = document.createElement('span');
      number.className = 'question-counter';
      number.textContent = `Câu ${index + 1}`;
      meta.append(topic, number);

      const title = document.createElement('h3');
      title.textContent = q.question;

      const options = document.createElement('div');
      options.className = 'options';
      q.options.forEach(([key, value]) => {
        const row = document.createElement('div');
        row.className = 'option';
        if (key === q.answer) row.classList.add('correct');
        if (session.answers[index] === key && key !== q.answer) row.classList.add('wrong');
        const letter = document.createElement('span');
        letter.className = 'option-letter';
        letter.textContent = key;
        const text = document.createElement('span');
        text.textContent = value;
        row.append(letter, text);
        options.append(row);
      });

      card.append(meta, title, options);
      if (session.answers[index] === null) {
        const note = document.createElement('div');
        note.className = 'answer-note';
        note.textContent = `Chưa chọn đáp án · Đáp án đúng: ${q.answer}`;
        card.append(note);
      } else if (session.answers[index] !== q.answer) {
        const note = document.createElement('div');
        note.className = 'answer-note';
        note.textContent = `Bạn đã chọn ${session.answers[index]} · Đáp án đúng: ${q.answer}`;
        card.append(note);
      }
      if (q.explanation) {
        const exp = document.createElement('div');
        exp.className = 'explanation';
        exp.textContent = q.explanation;
        card.append(exp);
      }
      list.append(card);
    });
  }

  /* Keyboard shortcuts while taking a quiz */
  document.addEventListener('keydown', event => {
    if (els.quiz.hidden || !session) return;
    if (els.dialog.open || els.feedbackDialog.open || els.examHistoryDialog.open) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (event.key === 'ArrowLeft' && session.index > 0) {
      session.index--;
      renderQuestion();
    } else if (event.key === 'ArrowRight' && session.index < session.questions.length - 1) {
      session.index++;
      renderQuestion();
    } else if (/^[1-9]$/.test(event.key)) {
      const idx = Number(event.key) - 1;
      const opt = session.questions[session.index]?.options[idx];
      if (opt) selectAnswer(opt[0]);
    }
  });

  loadDefaultBank();
})();
