(() => {
  "use strict";

  const config = window.FOCUS_CONFIG || {};
  const SESSION_MINUTES = Number(config.sessionMinutes) > 0 ? Number(config.sessionMinutes) : 30;
  const SESSION_MS = SESSION_MINUTES * 60 * 1000;
  const STORAGE_KEY = "focus-frequency-state-v2";

  const els = {
    currentDate: document.getElementById("currentDate"),
    currentTime: document.getElementById("currentTime"),
    fullscreenButton: document.getElementById("fullscreenButton"),
    fullscreenIcon: document.getElementById("fullscreenIcon"),
    fullscreenText: document.getElementById("fullscreenText"),
    dayPercent: document.getElementById("dayPercent"),
    weekPercent: document.getElementById("weekPercent"),
    monthPercent: document.getElementById("monthPercent"),
    yearPercent: document.getElementById("yearPercent"),
    timer: document.getElementById("timer"),
    timerDisc: document.getElementById("timerDisc"),
    mainControl: document.getElementById("mainControl"),
    controlIcon: document.getElementById("controlIcon"),
    controlText: document.getElementById("controlText"),
    resetTimerButton: document.getElementById("resetTimerButton"),
    sessionCount: document.getElementById("sessionCount"),
    plusSession: document.getElementById("plusSession"),
    minusSession: document.getElementById("minusSession"),
    resetAllButton: document.getElementById("resetAllButton"),
    completionFlash: document.getElementById("completionFlash"),
  };

  const state = {
    isRunning: false,
    endAt: null,
    remainingMs: SESSION_MS,
    sessions: 0,
    tickHandle: null,
    lastPersistAt: 0,
  };

  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved || typeof saved !== "object") return;
      if (Number.isFinite(saved.sessions)) state.sessions = Math.max(0, Math.floor(saved.sessions));
      if (Number.isFinite(saved.remainingMs)) {
        state.remainingMs = clamp(saved.remainingMs, 0, SESSION_MS);
        if (state.remainingMs <= 0) state.remainingMs = SESSION_MS;
      }
    } catch (error) {
      console.warn("Could not restore focus state:", error);
    }
  }

  function persistState(force = false) {
    const now = Date.now();
    if (!force && now - state.lastPersistAt < 1500) return;
    const remainingMs = state.isRunning && state.endAt
      ? clamp(state.endAt - now, 0, SESSION_MS)
      : state.remainingMs;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ sessions: state.sessions, remainingMs }));
      state.lastPersistAt = now;
    } catch (error) {
      console.warn("Could not save focus state:", error);
    }
  }

  function formatTime(ms) {
    const totalSeconds = Math.ceil(Math.max(0, ms) / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  function renderTimer() {
    const shown = formatTime(state.remainingMs);
    els.timer.textContent = shown;
    const progress = clamp((SESSION_MS - state.remainingMs) / SESSION_MS, 0, 1);
    document.documentElement.style.setProperty("--session-progress", `${progress * 360}deg`);
    document.title = `${shown} — Focus Timer`;
  }

  function renderRunningState() {
    els.timerDisc.classList.toggle("running", state.isRunning);
    els.controlIcon.textContent = state.isRunning ? "Ⅱ" : "▶";
    els.controlText.textContent = state.isRunning ? "PAUSE" : "START";
    els.mainControl.setAttribute("aria-label", state.isRunning ? "Pause focus timer" : "Start focus timer");
  }

  function renderSessions() {
    els.sessionCount.textContent = String(state.sessions);
  }

  function setSessions(next, { celebrate = false } = {}) {
    state.sessions = Math.max(0, Math.floor(next));
    renderSessions();
    persistState(true);
    if (celebrate) celebrateSession();
  }

  function playCompletionChime() {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = 740;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
      setTimeout(() => ctx.close(), 450);
    } catch (_) {}
  }

  function celebrateSession() {
    els.completionFlash.classList.remove("show");
    void els.completionFlash.offsetWidth;
    els.completionFlash.classList.add("show");
    playCompletionChime();
  }

  function completeElapsedSessions(now) {
    if (!state.isRunning || !state.endAt || now < state.endAt) return;
    const overdue = now - state.endAt;
    const completed = 1 + Math.floor(overdue / SESSION_MS);
    state.sessions += completed;
    state.endAt += completed * SESSION_MS;
    state.remainingMs = clamp(state.endAt - now, 0, SESSION_MS);
    renderSessions();
    persistState(true);
    celebrateSession();
  }

  function tick() {
    if (!state.isRunning || !state.endAt) return;
    const now = Date.now();
    completeElapsedSessions(now);
    state.remainingMs = clamp(state.endAt - now, 0, SESSION_MS);
    renderTimer();
    persistState(false);
  }

  function startTimer() {
    if (state.isRunning) return;
    if (state.remainingMs <= 0 || state.remainingMs > SESSION_MS) state.remainingMs = SESSION_MS;
    state.endAt = Date.now() + state.remainingMs;
    state.isRunning = true;
    state.tickHandle = window.setInterval(tick, 250);
    renderRunningState();
    tick();
  }

  function pauseTimer() {
    if (!state.isRunning) return;
    state.remainingMs = state.endAt ? clamp(state.endAt - Date.now(), 0, SESSION_MS) : state.remainingMs;
    state.endAt = null;
    state.isRunning = false;
    window.clearInterval(state.tickHandle);
    state.tickHandle = null;
    renderTimer();
    renderRunningState();
    persistState(true);
  }

  function toggleTimer() {
    if (state.isRunning) pauseTimer();
    else startTimer();
  }

  function resetTimer() {
    pauseTimer();
    state.remainingMs = SESSION_MS;
    renderTimer();
    renderRunningState();
    persistState(true);
  }

  function resetEverything() {
    pauseTimer();
    state.remainingMs = SESSION_MS;
    state.sessions = 0;
    renderTimer();
    renderSessions();
    renderRunningState();
    persistState(true);
  }


  function updateCurrentDateTime() {
    const now = new Date();
    const dateText = new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(now).toUpperCase();
    const timeText = new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
    }).format(now);
    els.currentDate.textContent = dateText;
    els.currentTime.textContent = timeText;
  }

  function isFullscreenActive() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function renderFullscreenState() {
    const active = isFullscreenActive();
    els.fullscreenIcon.textContent = active ? "×" : "⛶";
    els.fullscreenText.textContent = active ? "EXIT FULLSCREEN" : "FULLSCREEN";
    els.fullscreenButton.setAttribute("aria-label", active ? "Exit fullscreen" : "Enter fullscreen");
  }

  async function toggleFullscreen() {
    const root = document.documentElement;
    try {
      if (isFullscreenActive()) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } else {
        if (root.requestFullscreen) await root.requestFullscreen();
        else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
        else {
          els.fullscreenText.textContent = "NOT SUPPORTED";
          window.setTimeout(renderFullscreenState, 1400);
        }
      }
    } catch (error) {
      console.warn("Fullscreen request failed:", error);
      renderFullscreenState();
    }
  }

  function percentLeft(now, start, end) {
    const span = end - start;
    if (span <= 0) return 0;
    return clamp(((end - now) / span) * 100, 0, 100);
  }

  function displayPercent(element, value) {
    element.textContent = `${value.toFixed(1)}%`;
  }

  function updateTimePercentages() {
    const now = new Date();

    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

    const jsDay = now.getDay();
    const daysSinceMonday = (jsDay + 6) % 7;
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysSinceMonday);
    const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 7);

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    const yearStart = new Date(now.getFullYear(), 0, 1);
    const yearEnd = new Date(now.getFullYear() + 1, 0, 1);

    displayPercent(els.dayPercent, percentLeft(now, dayStart, dayEnd));
    displayPercent(els.weekPercent, percentLeft(now, weekStart, weekEnd));
    displayPercent(els.monthPercent, percentLeft(now, monthStart, monthEnd));
    displayPercent(els.yearPercent, percentLeft(now, yearStart, yearEnd));
  }

  function installEvents() {
    els.mainControl.addEventListener("click", toggleTimer);
    els.resetTimerButton.addEventListener("click", resetTimer);
    els.plusSession.addEventListener("click", () => setSessions(state.sessions + 1));
    els.minusSession.addEventListener("click", () => setSessions(state.sessions - 1));
    els.resetAllButton.addEventListener("click", resetEverything);
    els.fullscreenButton.addEventListener("click", toggleFullscreen);
    document.addEventListener("fullscreenchange", renderFullscreenState);
    document.addEventListener("webkitfullscreenchange", renderFullscreenState);

    window.addEventListener("beforeunload", () => {
      if (state.isRunning && state.endAt) state.remainingMs = clamp(state.endAt - Date.now(), 0, SESSION_MS);
      persistState(true);
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && state.isRunning) tick();
      if (!document.hidden) {
        updateTimePercentages();
        updateCurrentDateTime();
      }
    });
  }

  function init() {
    loadState();
    renderTimer();
    renderSessions();
    renderRunningState();
    installEvents();
    updateCurrentDateTime();
    renderFullscreenState();
    updateTimePercentages();
    window.setInterval(updateCurrentDateTime, 1_000);
    window.setInterval(updateTimePercentages, 30_000);
  }

  init();
})();
