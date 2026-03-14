(() => {
  'use strict';

  const TOTAL_DAYS = 30;
  const HUBS = {
    economics: { file: 'data/economics.json', label: 'Economics' },
    history: { file: 'data/history.json', label: 'European & UK History' },
    inequality: { file: 'data/inequality.json', label: 'Inequality Research' }
  };

  let state = {
    hub: 'economics',
    day: 1,
    data: {},
    quizAnswers: {} // key: "hub-day-qIndex" -> selectedOption
  };

  // Persistence
  function loadState() {
    try {
      const saved = localStorage.getItem('knowledge-hub-state');
      if (saved) {
        const parsed = JSON.parse(saved);
        state.hub = parsed.hub || 'economics';
        state.day = parsed.day || getDayFromDate();
        state.quizAnswers = parsed.quizAnswers || {};
      } else {
        state.day = getDayFromDate();
      }
    } catch {
      state.day = getDayFromDate();
    }
  }

  function saveState() {
    localStorage.setItem('knowledge-hub-state', JSON.stringify({
      hub: state.hub,
      day: state.day,
      quizAnswers: state.quizAnswers
    }));
  }

  // Calculate which day to show based on the current date
  function getDayFromDate() {
    const start = new Date(2025, 0, 1); // Jan 1 2025
    const now = new Date();
    const diffDays = Math.floor((now - start) / (1000 * 60 * 60 * 24));
    return (diffDays % TOTAL_DAYS) + 1;
  }

  // Format today's date
  function formatDate() {
    return new Date().toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  }

  // Fetch hub data
  async function fetchData(hub) {
    if (state.data[hub]) return state.data[hub];
    const res = await fetch(HUBS[hub].file);
    const data = await res.json();
    state.data[hub] = data;
    return data;
  }

  // Simple markdown bold
  function renderMarkdown(text) {
    return text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  }

  // Render the lesson
  async function renderLesson() {
    const content = document.getElementById('content');
    content.innerHTML = '<div class="loading">Loading today\'s lesson...</div>';

    try {
      const data = await fetchData(state.hub);
      const lesson = data.find(d => d.day === state.day);

      if (!lesson) {
        content.innerHTML = '<div class="loading">No lesson for this day yet.</div>';
        return;
      }

      // Build streak info
      const streakDays = getStreakDays();

      let html = '';

      // Streak bar
      if (streakDays > 0) {
        html += `<div class="streak-bar">&#x1f525; ${streakDays} day streak</div>`;
      }

      // Topic & concept section
      html += `
        <div class="section">
          <div class="section-label">Day ${lesson.day} &middot; ${HUBS[state.hub].label}</div>
          <h2 class="topic-title">${lesson.topic}</h2>
          <div class="concept-text">${renderMarkdown(lesson.concept)}</div>
        </div>
      `;

      // Examples section
      html += `
        <div class="section">
          <div class="section-label">Applied Examples</div>
          <ul class="example-list">
            ${lesson.examples.map(ex => `<li class="example-item">${renderMarkdown(ex)}</li>`).join('')}
          </ul>
        </div>
      `;

      // Quiz section
      html += `
        <div class="section">
          <div class="section-label">Quiz</div>
          ${lesson.quiz.map((q, qi) => renderQuizQuestion(q, qi)).join('')}
        </div>
      `;

      // Score card (if all questions answered)
      const allAnswered = lesson.quiz.every((_, qi) => getAnswerKey(qi) in state.quizAnswers);
      if (allAnswered) {
        const correct = lesson.quiz.filter((q, qi) => state.quizAnswers[getAnswerKey(qi)] === q.answer).length;
        html += renderScoreCard(correct, lesson.quiz.length);
      }

      content.innerHTML = html;

      // Attach quiz event listeners
      content.querySelectorAll('.option-btn').forEach(btn => {
        btn.addEventListener('click', handleQuizAnswer);
      });

    } catch (err) {
      content.innerHTML = `<div class="loading">Error loading lesson: ${err.message}</div>`;
    }

    // Update nav
    updateNav();
  }

  function getAnswerKey(qIndex) {
    return `${state.hub}-${state.day}-${qIndex}`;
  }

  function renderQuizQuestion(q, qi) {
    const key = getAnswerKey(qi);
    const answered = key in state.quizAnswers;
    const selected = state.quizAnswers[key];

    return `
      <div class="quiz-question" data-qi="${qi}">
        <div class="question-number">Question ${qi + 1}</div>
        <div class="question-text">${q.question}</div>
        <div class="options">
          ${q.options.map((opt, oi) => {
            let cls = 'option-btn';
            if (answered) {
              cls += ' disabled';
              if (oi === selected && oi === q.answer) cls += ' correct';
              else if (oi === selected && oi !== q.answer) cls += ' incorrect';
              else if (oi === q.answer) cls += ' reveal-correct';
            }
            return `<button class="${cls}" data-qi="${qi}" data-oi="${oi}">${opt}</button>`;
          }).join('')}
        </div>
        <div class="explanation ${answered ? 'visible' : ''}">${answered ? q.explanation : ''}</div>
      </div>
    `;
  }

  function handleQuizAnswer(e) {
    const btn = e.currentTarget;
    const qi = parseInt(btn.dataset.qi);
    const oi = parseInt(btn.dataset.oi);
    const key = getAnswerKey(qi);

    if (key in state.quizAnswers) return;

    state.quizAnswers[key] = oi;
    saveState();
    trackStreak();
    renderLesson();

    // Scroll to the question
    setTimeout(() => {
      const questionEl = document.querySelector(`.quiz-question[data-qi="${qi}"]`);
      if (questionEl) questionEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
  }

  function renderScoreCard(correct, total) {
    const pct = Math.round((correct / total) * 100);
    return `
      <div class="score-card">
        <div class="score-value">${pct}%</div>
        <div class="score-label">${correct} of ${total} correct</div>
        <div class="progress-dots">
          ${Array.from({ length: total }, (_, i) => {
            const key = getAnswerKey(i);
            const data = state.data[state.hub];
            const lesson = data.find(d => d.day === state.day);
            const isCorrect = state.quizAnswers[key] === lesson.quiz[i].answer;
            return `<div class="dot ${isCorrect ? 'correct' : 'incorrect'}"></div>`;
          }).join('')}
        </div>
      </div>
    `;
  }

  // Streak tracking
  function trackStreak() {
    const today = new Date().toISOString().split('T')[0];
    let streakData = JSON.parse(localStorage.getItem('knowledge-hub-streak') || '{}');
    streakData[today] = true;
    localStorage.setItem('knowledge-hub-streak', JSON.stringify(streakData));
  }

  function getStreakDays() {
    const streakData = JSON.parse(localStorage.getItem('knowledge-hub-streak') || '{}');
    let streak = 0;
    const d = new Date();
    while (true) {
      const key = d.toISOString().split('T')[0];
      if (streakData[key]) {
        streak++;
        d.setDate(d.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  }

  // Navigation
  function updateNav() {
    document.getElementById('day-indicator').textContent = `Day ${state.day} / ${TOTAL_DAYS}`;
    document.getElementById('prev-day').disabled = state.day <= 1;
    document.getElementById('next-day').disabled = state.day >= TOTAL_DAYS;
  }

  // Tab switching
  function initTabs() {
    document.querySelectorAll('.tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const hub = tab.dataset.hub;
        if (hub === state.hub) return;

        document.querySelectorAll('.tab').forEach(t => {
          t.classList.remove('active');
          t.setAttribute('aria-selected', 'false');
        });
        tab.classList.add('active');
        tab.setAttribute('aria-selected', 'true');

        state.hub = hub;
        saveState();
        renderLesson();
      });
    });
  }

  // Day navigation
  function initNav() {
    document.getElementById('prev-day').addEventListener('click', () => {
      if (state.day > 1) {
        state.day--;
        saveState();
        renderLesson();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    document.getElementById('next-day').addEventListener('click', () => {
      if (state.day < TOTAL_DAYS) {
        state.day++;
        saveState();
        renderLesson();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  // Init
  function init() {
    document.getElementById('today-date').textContent = formatDate();
    loadState();

    // Restore active tab
    document.querySelectorAll('.tab').forEach(t => {
      t.classList.toggle('active', t.dataset.hub === state.hub);
      t.setAttribute('aria-selected', t.dataset.hub === state.hub ? 'true' : 'false');
    });

    initTabs();
    initNav();
    renderLesson();
    trackStreak();

    // Register service worker
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
