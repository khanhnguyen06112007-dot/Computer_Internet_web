(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const FEEDBACK_EMAIL = 'khanhnguyen06112007@gmail.com';
  const AUTH_KEY = 'networkQuizSession';

  const els = {
    login: $('#login'),
    loginForm: $('#login-form'),
    loginError: $('#login-error'),
    home: $('#home'),
    quiz: $('#quiz'),
    results: $('#results'),
    error: $('#error'),
    file: $('#json-file'),
    bankCount: $('#bank-count'),
    modeCards: $('#mode-cards'),
    loadArea: $('#load-area'),
    fullMode: $('#full-mode'),
    examMode: $('#exam-mode'),
    instantMode: $('#instant-mode'),
    dialog: $('#confirm-dialog'),
    dialogTitle: $('#dialog-title'),
    dialogMessage: $('#dialog-message'),
    feedbackDialog: $('#feedback-dialog'),
  };

  let bank = [];
  let session = null;
  let reviewFilter = false;
  let currentUser = null;
  let authToken = null;
  let soundEnabled = localStorage.getItem('networkQuizSound') !== 'off';
  let examTimerId = null;
  let examDeadline = null;

  function normalizeBank(data) {
    if (!data || !Array.isArray(data.topics)) {
      throw new Error('Không tìm thấy danh sách “topics” trong JSON. Hãy chọn tệp ngân hàng câu hỏi đúng định dạng.');
    }
    const flattened = [];
    const seen = new Set();
    data.topics.forEach((topic, topicIndex) => {
      if (!topic || !Array.isArray(topic.questions)) {
        throw new Error(`Chủ đề thứ ${topicIndex + 1} không có danh sách “questions” hợp lệ.`);
      }
      const topicId = topic.topic_id ?? topicIndex + 1;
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
        flattened.push({
          ...q,
          options,
          explanation: typeof q.explanation === 'string' ? q.explanation : '',
          key: id,
          topicId,
          topicTitle: topic.topic_title || `Chủ đề ${topicId}`,
        });
      });
    });
    if (!flattened.length) throw new Error('Tệp JSON không có câu hỏi nào.');
    return flattened;
  }

  function showError(message) {
    els.error.textContent = message;
    els.error.hidden = false;
  }

  function loadData(data) {
    try {
      bank = normalizeBank(data);
      els.error.hidden = true;
      els.bankCount.textContent = `Đã sẵn sàng · ${bank.length} câu hỏi`;
      $('#full-count').textContent = bank.length;
      $('#instant-count').textContent = bank.length;
      $('#instant-title').textContent = `Luyện tập ${bank.length} câu`;
      els.modeCards.hidden = false;
      els.loadArea.hidden = false;
      if (bank.length < 70) {
        els.examMode.disabled = true;
        els.examMode.title = 'Cần ít nhất 70 câu để tạo đề thi thử.';
        els.examMode.style.opacity = '.55';
      } else {
        els.examMode.disabled = false;
        els.examMode.title = '';
        els.examMode.style.opacity = '';
      }
    } catch (error) {
      bank = [];
      els.modeCards.hidden = true;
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
  }

  function signOut() {
    stopExamTimer();
    localStorage.removeItem(AUTH_KEY);
    currentUser = null;
    authToken = null;
    els.login.hidden = false;
    els.home.hidden = true;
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
    els.quiz.hidden = true;
    els.results.hidden = true;
    els.home.hidden = false;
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

  /* Sound */
  function updateSoundButton() {
    const button = $('#sound-toggle');
    button.textContent = soundEnabled ? '♫ Âm thanh bật' : '♫ Âm thanh tắt';
    button.setAttribute('aria-pressed', String(soundEnabled));
    button.classList.toggle('muted', !soundEnabled);
  }

  function playChoiceSound() {
    if (!soundEnabled) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      const context = new AudioContextClass();
      [660, 880].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = context.currentTime + index * 0.13;
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.12, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.085);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.09);
      });
      window.setTimeout(() => context.close(), 450);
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

  /* Quiz Engine */
  function shuffle(array) {
    const out = array.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function stopExamTimer() {
    if (examTimerId !== null) window.clearInterval(examTimerId);
    examTimerId = null;
    examDeadline = null;
  }

  function startExamTimer() {
    stopExamTimer();
    const timer = $('#exam-timer');
    const duration = 60 * 60;
    examDeadline = Date.now() + duration * 1000;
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

  function startQuiz(mode) {
    if (!bank.length) return;
    if (mode === 'exam' && bank.length < 70) {
      showError('Đề thi thử cần ít nhất 70 câu hỏi. Hãy nạp một ngân hàng lớn hơn.');
      return;
    }
    stopExamTimer();
    $('#exam-timer').hidden = true;
    $('#exam-timer').classList.remove('urgent');
    const questions = mode === 'exam' ? shuffle(bank).slice(0, 70) : bank.slice();
    session = {
      mode,
      questions,
      answers: Array(questions.length).fill(null),
      index: 0,
      submitted: false,
    };
    els.home.hidden = true;
    els.results.hidden = true;
    els.quiz.hidden = false;
    $('#quiz-kind').textContent = mode === 'exam'
      ? 'THI THỬ NGẪU NHIÊN'
      : mode === 'instant'
        ? 'LUYỆN TẬP · PHẢN HỒI NGAY'
        : 'ÔN TẬP TOÀN BỘ';
    $('#quiz-topic').textContent = mode === 'exam'
      ? 'Đề thi thử'
      : mode === 'instant'
        ? 'Luyện tập có giải thích'
        : 'Ngân hàng câu hỏi';
    $('#submit-top').innerHTML = mode === 'instant' ? 'Kết thúc <span>→</span>' : 'Nộp bài <span>→</span>';
    renderQuestion();
    if (mode === 'exam') startExamTimer();
    window.scrollTo(0, 0);
  }

  els.fullMode.addEventListener('click', () => startQuiz('full'));
  els.examMode.addEventListener('click', () => startQuiz('exam'));
  els.instantMode.addEventListener('click', () => startQuiz('instant'));

  function selectAnswer(key) {
    if (!session || session.submitted) return;
    if (session.mode === 'instant' && session.answers[session.index] !== null) return;
    session.answers[session.index] = key;
    playChoiceSound();
    renderQuestion();
  }

  function renderQuestion() {
    const { questions, answers, index, submitted } = session;
    const q = questions[index];
    const answered = answers.filter(value => value !== null).length;
    $('#question-position').textContent = `Câu ${index + 1}`;
    const correctSoFar = answers.reduce(
      (sum, answer, i) => sum + (answer !== null && answer === questions[i].answer ? 1 : 0),
      0,
    );
    $('#answered-count').textContent = session.mode === 'instant'
      ? `Đúng ${correctSoFar} · Đã làm ${answered}/${questions.length}`
      : `Đã làm ${answered}/${questions.length} câu`;
    $('#progress-fill').style.width = `${(answered / questions.length) * 100}%`;
    $('#question-counter').textContent = `${String(index + 1).padStart(2, '0')} / ${questions.length}`;
    $('#question-jump-label').textContent = `${index + 1} trên ${questions.length}`;
    $('#topic-label').textContent = q.topicTitle;
    $('#question-text').textContent = q.question;

    const options = $('#options');
    options.replaceChildren();
    const instantAnswered = session.mode === 'instant' && answers[index] !== null;

    q.options.forEach(([key, value]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'option';
      if (answers[index] === key) button.classList.add('selected');
      if ((submitted || instantAnswered) && key === q.answer) button.classList.add('correct');
      if ((submitted || instantAnswered) && answers[index] === key && key !== q.answer) button.classList.add('wrong');
      button.disabled = submitted || instantAnswered;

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
    if (submitted || instantAnswered) {
      explanation.hidden = false;
      const correct = document.createElement('b');
      correct.textContent = `Giải thích · Đáp án đúng: ${q.answer}`;
      const detail = document.createElement('span');
      detail.textContent = ` · ${q.explanation || 'Chưa có lời giải thích cho câu này.'}`;
      explanation.replaceChildren(correct, detail);
    } else {
      explanation.hidden = true;
      explanation.replaceChildren();
    }

    $('#prev-question').disabled = index === 0;
    $('#next-question').disabled = index === questions.length - 1;
    renderNavigator();
  }

  function renderNavigator() {
    const grid = $('#navigator-grid');
    grid.replaceChildren();
    const { questions, answers, index, submitted } = session;
    questions.forEach((q, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = i + 1;
      if (answers[i] !== null) button.classList.add('answered');
      if (i === index) button.classList.add('current');
      if (submitted || (session.mode === 'instant' && answers[i] !== null)) {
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
    $('#navigator-summary').textContent = session.mode === 'instant'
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
    els.quiz.hidden = true;
    els.results.hidden = true;
    els.home.hidden = false;
    window.scrollTo(0, 0);
  });

  $('#submit-top').addEventListener('click', openSubmitDialog);

  function openSubmitDialog() {
    if (!session || session.submitted) return;
    const remaining = session.answers.filter(value => value === null).length;
    els.dialogTitle.textContent = remaining ? 'Bạn còn câu chưa chọn' : 'Sẵn sàng nộp bài?';
    els.dialogMessage.textContent = remaining
      ? `Còn ${remaining} câu chưa có đáp án. Bạn vẫn có thể nộp bài và các câu này sẽ được tính là sai.`
      : 'Sau khi nộp, bạn sẽ thấy điểm số và có thể xem lại từng đáp án.';
    els.dialog.showModal();
  }

  els.dialog.addEventListener('close', () => {
    if (els.dialog.returnValue === 'submit') submitQuiz();
  });

  function submitQuiz({ timedOut = false } = {}) {
    if (!session || session.submitted) return;
    session.submitted = true;
    session.timedOut = timedOut;
    stopExamTimer();
    if (timedOut && els.dialog.open) els.dialog.close('timeout');
    const correct = session.questions.reduce(
      (sum, q, i) => sum + (session.answers[i] === q.answer ? 1 : 0),
      0,
    );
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
    const radius = 58;
    const circumference = 2 * Math.PI * radius;
    const dashOffset = circumference * (1 - percent / 100);

    els.results.replaceChildren();

    const hero = document.createElement('section');
    hero.className = 'result-hero';
    hero.innerHTML = `
      <span class="eyebrow">${session.mode === 'exam' ? 'KẾT QUẢ THI THỬ' : 'KẾT QUẢ ÔN TẬP'}</span>
      <h1>Bạn đã hoàn thành!</h1>
      <div class="score-ring-wrap">
        <svg class="score-ring" viewBox="0 0 146 146" aria-hidden="true">
          <circle class="score-ring-track" cx="73" cy="73" r="${radius}"></circle>
          <circle class="score-ring-fill" cx="73" cy="73" r="${radius}"
            stroke-dasharray="${circumference.toFixed(2)}"
            stroke-dashoffset="${dashOffset.toFixed(2)}"></circle>
        </svg>
        <div class="score-ring-center">
          <div class="score">${correct}/${total}</div>
          <div class="score-percent">${percent}%</div>
        </div>
      </div>
      <div class="score-sub">Số câu trả lời đúng: ${correct} trên ${total} câu</div>
    `;

    const actions = document.createElement('div');
    actions.className = 'result-actions';

    const retry = document.createElement('button');
    retry.className = 'primary-action';
    retry.type = 'button';
    retry.textContent = session.mode === 'exam' ? 'Làm đề mới' : 'Ôn tập lại';
    retry.addEventListener('click', () => startQuiz(session.mode));

    const home = document.createElement('button');
    home.className = 'secondary-action';
    home.type = 'button';
    home.textContent = 'Về màn hình chính';
    home.addEventListener('click', () => {
      els.results.hidden = true;
      els.home.hidden = false;
      window.scrollTo(0, 0);
    });

    const feedbackBtn = document.createElement('button');
    feedbackBtn.className = 'secondary-action';
    feedbackBtn.type = 'button';
    feedbackBtn.textContent = 'Góp ý qua Email';
    feedbackBtn.addEventListener('click', () => {
      openFeedbackModal(
        'Báo lỗi câu hỏi / đáp án',
        `Kết quả bài làm (${session.mode === 'exam' ? 'Thi thử' : 'Ôn tập'}): ${correct}/${total} (${percent}%).\n\nNội dung góp ý: `,
      );
    });

    actions.append(retry, home, feedbackBtn);

    const head = document.createElement('div');
    head.className = 'review-head';
    head.innerHTML = '<div><h2>Xem lại câu trả lời</h2><p>Đáp án đúng được đánh dấu xanh, câu trả lời sai được đánh dấu đỏ.</p></div>';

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
      notice.textContent = 'Hết thời gian làm bài: hệ thống đã tự động nộp bài thi của bạn.';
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
    if (els.dialog.open || els.feedbackDialog.open) return;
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
