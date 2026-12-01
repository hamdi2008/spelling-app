/*
  Spelling: daily session.

  Everything is stored on this device in localStorage under one key.
  There are no scores or stats on screen; level and review words only
  decide which words come up.
*/
(function () {
  'use strict';

  // ---------- Settings ----------

  var STORE_KEY = 'spelling.v1';
  var SESSION_LENGTH = 10;
  var MAX_REVIEW_PER_SESSION = 3;  // missed words mixed into a day's ten
  var REVIEW_TIMES_TO_CLEAR = 3;   // first-try correct spellings before a missed word stops coming back
  var MIN_LEVEL = 1;
  var MAX_LEVEL = 5;
  var START_LEVEL = 2;
  var LEVEL_UP_AT = 9;             // first-try correct out of 10 to move up
  var LEVEL_DOWN_AT = 6;           // or fewer to move down

  // ---------- Word data ----------

  var WORDS = window.WORDS || [];
  var BY_WORD = {};
  var BY_LEVEL = {};
  WORDS.forEach(function (w) {
    BY_WORD[w.word] = w;
    (BY_LEVEL[w.level] = BY_LEVEL[w.level] || []).push(w);
  });

  function formsOf(w) { return [w.word].concat(w.variants || []); }

  // ---------- Helpers ----------

  function localDate(d) {
    d = d || new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function dateLabel() {
    return new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  }

  function clampLevel(n) {
    n = Math.round(Number(n));
    if (!isFinite(n)) return START_LEVEL;
    return Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, n));
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function norm(s) {
    return String(s).trim().toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ');
  }

  function matchForm(w, typed) {
    var t = norm(typed);
    if (!t) return null;
    var forms = formsOf(w);
    for (var i = 0; i < forms.length; i++) {
      if (forms[i].toLowerCase() === t) return forms[i];
    }
    return null;
  }

  // ---------- Daily reminder (a repeating calendar event) ----------

  var DEFAULT_REMINDER = '0800';

  function timeLabel(hhmm) {
    var d = new Date(2000, 0, 1, Number(hhmm.slice(0, 2)), Number(hhmm.slice(2)));
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  function reminderOptions(selected) {
    var html = '';
    for (var m = 0; m < 24 * 60; m += 15) {
      var v = String(Math.floor(m / 60)).padStart(2, '0') + String(m % 60).padStart(2, '0');
      html += '<option value="' + v + '"' + (v === selected ? ' selected' : '') + '>' + esc(timeLabel(v)) + '</option>';
    }
    return html;
  }

  function icsUrl(hhmm) { return 'reminders/' + hhmm + '.ics'; }

  // Google Calendar's "add event" page, for phones whose calendar won't open .ics files.
  function googleUrl(hhmm) {
    var appUrl = location.href.split(/[?#]/)[0];
    var d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(Number(hhmm.slice(0, 2)), Number(hhmm.slice(2)), 0, 0);
    var e = new Date(d.getTime() + 5 * 60000);
    function stamp(x) { return localDate(x).replace(/-/g, '') + 'T' + String(x.getHours()).padStart(2, '0') + String(x.getMinutes()).padStart(2, '0') + '00'; }
    var tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (err) { /* ignore */ }
    var q = 'action=TEMPLATE' +
      '&text=' + encodeURIComponent('Spelling') +
      '&details=' + encodeURIComponent("Today's words are ready. Ten words, a few minutes.\n" + appUrl) +
      '&dates=' + stamp(d) + '/' + stamp(e) +
      '&recur=' + encodeURIComponent('RRULE:FREQ=DAILY') +
      (tz ? '&ctz=' + encodeURIComponent(tz) : '');
    return 'https://calendar.google.com/calendar/render?' + q;
  }

  // ---------- Storage ----------

  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(STORE_KEY)); } catch (e) { /* ignore */ }
    if (!s || typeof s !== 'object') s = {};
    return {
      level: clampLevel(s.level == null ? START_LEVEL : s.level),
      reviewWords: Array.isArray(s.reviewWords)
        ? s.reviewWords.filter(function (r) { return r && BY_WORD[r.word]; })
        : [],
      seen: s.seen && typeof s.seen === 'object' ? s.seen : {},
      today: s.today && typeof s.today === 'object' ? s.today : null,
      reminderTime: /^([01]\d|2[0-3])(00|15|30|45)$/.test(s.reminderTime) ? s.reminderTime : null
    };
  }

  var state = load();

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ }
  }

  // ---------- Choosing the day's words ----------

  function levelOrder(level) {
    var order = [level];
    for (var d = 1; d < MAX_LEVEL; d++) { order.push(level - d, level + d); }
    return order.filter(function (l) { return l >= MIN_LEVEL && l <= MAX_LEVEL; });
  }

  function buildSession(date) {
    var picked = [];
    var has = {};
    function add(word) { if (!has[word]) { has[word] = true; picked.push(word); } }
    function need() { return SESSION_LENGTH - picked.length; }

    // 1. Missed words due for another go (oldest first), not ones missed today.
    state.reviewWords
      .filter(function (r) { return r.lastSeen !== date; })
      .sort(function (a, b) { return String(a.lastSeen || '').localeCompare(String(b.lastSeen || '')); })
      .slice(0, MAX_REVIEW_PER_SESSION)
      .forEach(function (r) { add(r.word); });

    // 2. New words at the current level, then the nearest levels.
    levelOrder(state.level).forEach(function (l) {
      shuffle((BY_LEVEL[l] || []).filter(function (w) {
        return !state.seen[w.word] && !has[w.word];
      })).forEach(function (w) { if (need() > 0) add(w.word); });
    });

    // 3. If every word has been seen, reuse the ones seen longest ago, closest to the level.
    if (need() > 0) {
      WORDS.filter(function (w) { return !has[w.word]; })
        .sort(function (a, b) {
          return Math.abs(a.level - state.level) - Math.abs(b.level - state.level) ||
            String(state.seen[a.word] || '').localeCompare(String(state.seen[b.word] || ''));
        })
        .forEach(function (w) { if (need() > 0) add(w.word); });
    }

    return {
      date: date,
      words: shuffle(picked),
      index: 0,
      phase: 'listen',   // listen | retry | spell | right | copied | done
      attempts: [],
      shown: null,       // spelling shown on Right / The spelling / Copied
      results: [],       // per word: first | second | missed
      completed: false
    };
  }

  function ensureToday() {
    var date = localDate();
    var t = state.today;
    var valid = t && t.date === date && Array.isArray(t.words) && t.words.length &&
      t.words.every(function (w) { return BY_WORD[w]; });
    if (!valid) {
      state.today = buildSession(date);
      save();
    }
    return state.today;
  }

  function currentWord() {
    var t = state.today;
    return BY_WORD[t.words[t.index]];
  }

  // ---------- Recording outcomes (behind the scenes only) ----------

  function resolveWord(result) {
    var t = state.today;
    var w = currentWord();
    t.results[t.index] = result;
    state.seen[w.word] = t.date;

    var review = null;
    for (var i = 0; i < state.reviewWords.length; i++) {
      if (state.reviewWords[i].word === w.word) { review = state.reviewWords[i]; break; }
    }

    if (result === 'missed') {
      if (review) { review.correctCount = 0; review.lastSeen = t.date; }
      else state.reviewWords.push({ word: w.word, correctCount: 0, lastSeen: t.date });
    } else if (review) {
      if (result === 'first') review.correctCount = (review.correctCount || 0) + 1;
      review.lastSeen = t.date;
      if (review.correctCount >= REVIEW_TIMES_TO_CLEAR) {
        state.reviewWords = state.reviewWords.filter(function (r) { return r !== review; });
      }
    }
  }

  function finishSession() {
    var t = state.today;
    var firstTry = t.results.filter(function (r) { return r === 'first'; }).length;
    if (firstTry >= LEVEL_UP_AT) state.level = clampLevel(state.level + 1);
    else if (firstTry <= LEVEL_DOWN_AT) state.level = clampLevel(state.level - 1);
    t.completed = true;
    t.phase = 'done';
  }

  // ---------- Spelling differences (Levenshtein alignment) ----------

  function editDistance(a, b) {
    a = a.toLowerCase(); b = b.toLowerCase();
    var prev = [], cur = [];
    for (var j = 0; j <= b.length; j++) prev[j] = j;
    for (var i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }

  function closestForm(w, attempt) {
    var best = w.word, bestD = Infinity;
    formsOf(w).forEach(function (f) {
      var d = editDistance(attempt, f);
      if (d < bestD) { best = f; bestD = d; }
    });
    return best;
  }

  // Marks which letters differ in the attempt and in the correct word.
  // Returns { aBad, bBad, gaps }, where gaps are positions in the attempt
  // where letters are missing.
  function diff(attempt, correct) {
    var a = Array.from(attempt), b = Array.from(correct);
    var A = a.map(function (c) { return c.toLowerCase(); });
    var B = b.map(function (c) { return c.toLowerCase(); });
    var n = a.length, m = b.length, i, j;

    var dp = [];
    for (i = 0; i <= n; i++) {
      dp[i] = [i];
      for (j = 1; j <= m; j++) {
        dp[i][j] = i === 0 ? j : Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1)
        );
        if (swapped(i, j)) dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }

    // Two neighbouring letters in the wrong order ("recieve").
    function swapped(i, j) {
      return i > 1 && j > 1 && A[i - 1] !== B[j - 1] && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1];
    }

    var aBad = a.map(function () { return false; });
    var bBad = b.map(function () { return false; });
    var gaps = {};

    function markRun(chars, bad, idx, ch) {
      // Mark the run of identical letters at idx (used for doubled-letter mistakes).
      if (idx < 0 || idx >= chars.length || chars[idx] !== ch) return false;
      var s = idx, e = idx;
      while (s > 0 && chars[s - 1] === ch) s--;
      while (e < chars.length - 1 && chars[e + 1] === ch) e++;
      for (var k = s; k <= e; k++) bad[k] = true;
      return true;
    }

    i = n; j = m;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && A[i - 1] === B[j - 1] && dp[i][j] === dp[i - 1][j - 1]) {
        i--; j--;
      } else if (swapped(i, j) && dp[i][j] === dp[i - 2][j - 2] + 1) {
        aBad[i - 1] = aBad[i - 2] = true;
        bBad[j - 1] = bBad[j - 2] = true;
        i -= 2; j -= 2;
      } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
        // Extra letter in the attempt.
        aBad[i - 1] = true;
        markRun(A, aBad, i - 1, A[i - 1]);
        markRun(B, bBad, j - 1, A[i - 1]) || markRun(B, bBad, j, A[i - 1]);
        i--;
      } else if (j > 0 && dp[i][j] === dp[i][j - 1] + 1) {
        // Letter missing from the attempt.
        bBad[j - 1] = true;
        markRun(B, bBad, j - 1, B[j - 1]);
        if (!(markRun(A, aBad, i - 1, B[j - 1]) || markRun(A, aBad, i, B[j - 1]))) gaps[i] = true;
        j--;
      } else {
        // Wrong letter.
        aBad[i - 1] = true;
        bBad[j - 1] = true;
        i--; j--;
      }
    }
    return { aBad: aBad, bBad: bBad, gaps: gaps };
  }

  function markup(chars, bad, gaps) {
    var html = '', open = false;
    for (var i = 0; i <= chars.length; i++) {
      if (gaps && gaps[i]) {
        if (open) { html += '</span>'; open = false; }
        html += '<span class="gap" aria-label="missing letter"></span>';
      }
      if (i === chars.length) break;
      if (bad[i] && !open) { html += '<span class="diff">'; open = true; }
      if (!bad[i] && open) { html += '</span>'; open = false; }
      html += esc(chars[i]);
    }
    if (open) html += '</span>';
    return html;
  }

  // ---------- Speech ----------

  var Speech = (function () {
    var synth = window.speechSynthesis;
    var supported = !!(synth && window.SpeechSynthesisUtterance);
    var voice = null;
    var token = 0;
    var timer = null;
    var listener = function () {};

    function pickVoice() {
      if (!supported) return;
      var voices = synth.getVoices() || [];
      var us = voices.filter(function (v) { return /^en[-_]US/i.test(v.lang); });
      var en = voices.filter(function (v) { return /^en/i.test(v.lang); });
      var good = /(Samantha|Ava|Allison|Susan|Google US English|Natural|Enhanced|Premium|Aria|Jenny)/i;
      voice = us.filter(function (v) { return good.test(v.name); })[0] ||
        us.filter(function (v) { return v.localService; })[0] || us[0] || en[0] || null;
    }

    if (supported) {
      pickVoice();
      if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', pickVoice);
      else synth.onvoiceschanged = pickVoice;
    }

    function done(t) {
      if (t !== token) return;
      clearTimeout(timer);
      listener(false);
    }

    return {
      supported: supported,
      onChange: function (fn) { listener = fn; },
      speak: function (text) {
        if (!supported) return;
        if (!voice) pickVoice();
        if (synth.speaking || synth.pending) synth.cancel();
        var t = ++token;
        var u = new SpeechSynthesisUtterance(text);
        if (voice) { u.voice = voice; u.lang = voice.lang; } else { u.lang = 'en-US'; }
        u.rate = 0.9;
        u.onend = function () { done(t); };
        u.onerror = function () { done(t); };
        listener(true);
        clearTimeout(timer);
        // Safety net in case the browser never reports the end.
        timer = setTimeout(function () { done(t); }, 2500 + text.length * 110);
        synth.speak(u);
      },
      stop: function () {
        if (!supported) return;
        token++;
        clearTimeout(timer);
        if (synth.speaking || synth.pending) synth.cancel();
        listener(false);
      }
    };
  })();

  var playing = false;

  Speech.onChange(function (on) {
    playing = on;
    var btn = app.querySelector('.replay');
    var label = app.querySelector('.replay-label');
    if (btn) btn.classList.toggle('playing', on);
    if (label) label.textContent = on ? 'Playing…' : 'Hear again';
  });

  function play() {
    var w = currentWord();
    if (!w) return;
    var sentence = w.sentence.replace(/[.!?]+$/, '');
    Speech.speak(w.word + '. ' + sentence + '.');
  }

  // ---------- Rendering ----------

  var app = document.getElementById('app');
  var view = 'today'; // today | session | done

  function progressHtml(t) {
    var html = '<div class="progress" aria-hidden="true">';
    for (var i = 0; i < t.words.length; i++) {
      html += '<span' + (i <= t.index ? ' class="on"' : '') + '></span>';
    }
    return html + '</div>';
  }

  function topHtml(t) {
    return '<header class="top">' + progressHtml(t) +
      '<button type="button" class="close" data-act="close">Close</button></header>';
  }

  var INPUT_ATTRS = 'type="text" class="answer" name="spelling-answer-' + Date.now().toString(36) + '" ' +
    'autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" ' +
    'inputmode="text" enterkeyhint="done" aria-label="Type the word you hear" ' +
    'data-1p-ignore data-lpignore="true" data-form-type="other"';

  function replayHtml() {
    return '<button type="button" class="replay' + (playing ? ' playing' : '') + '" data-act="replay" aria-label="Hear the word again">' +
      '<span class="tri"></span></button>' +
      '<div class="replay-label" aria-live="polite">' + (playing ? 'Playing…' : 'Hear again') + '</div>';
  }

  function reminderLinkHtml() {
    var label = state.reminderTime ? 'Daily reminder · ' + timeLabel(state.reminderTime) : 'Set a daily reminder';
    return '<button type="button" class="textlink" data-act="reminder">' + esc(label) + '</button>';
  }

  function reminderHtml() {
    var sel = reminderPick || state.reminderTime || DEFAULT_REMINDER;
    var set = state.reminderTime;
    return '<header class="top top-plain"><button type="button" class="close" data-act="close">Close</button></header>' +
      '<main class="stage s-reminder">' +
        '<div class="content">' +
          '<h1 class="display">Daily reminder</h1>' +
          '<p class="body">Pick a time. Your calendar will remind you every day.</p>' +
          '<label class="time-pick"><span class="sr-only">Reminder time</span>' +
            '<select class="time-select" data-role="time">' + reminderOptions(sel) + '</select>' +
          '</label>' +
          (set ? '<p class="note">Your reminder is set for ' + esc(timeLabel(set)) + '. To change it, delete that one in your calendar, then add a new one.</p>' : '') +
        '</div>' +
        '<div class="actions">' +
          '<a class="btn" data-act="add-ics" href="' + icsUrl(sel) + '" target="_blank" rel="noopener">Add to calendar</a>' +
          '<a class="textlink" data-act="add-google" href="' + esc(googleUrl(sel)) + '" target="_blank" rel="noopener">Use Google Calendar instead</a>' +
        '</div>' +
      '</main>';
  }

  function screenHtml() {
    var t = state.today;

    if (view === 'reminder') return reminderHtml();

    if (view === 'today') {
      return '<main class="stage s-today">' +
        '<div class="content">' +
          '<p class="date">' + esc(dateLabel()) + '</p>' +
          '<h1 class="display">Ten words for today.</h1>' +
          '<p class="body">Each word is read aloud. Type what you hear. Spellcheck and suggestions are off.</p>' +
        '</div>' +
        '<div class="actions">' +
          '<p class="meta phone-only">Turn your sound on, or use headphones.</p>' +
          '<button type="button" class="btn" data-act="begin">Begin</button>' +
          '<p class="meta web-only">Enter to begin · Turn your sound on</p>' +
          reminderLinkHtml() +
        '</div>' +
      '</main>';
    }

    if (view === 'done') {
      return '<main class="stage s-done">' +
        '<div class="content">' +
          '<h1 class="display">Done for today.</h1>' +
          '<p class="body">See you tomorrow.</p>' +
        '</div>' +
        '<div class="actions">' + reminderLinkHtml() + '</div>' +
      '</main>';
    }

    var w = currentWord();
    var isLast = t.index === t.words.length - 1;
    var nextLabel = isLast ? 'Finish' : 'Next word';
    var nextActions = '<div class="actions">' +
      '<button type="button" class="btn" data-act="next">' + nextLabel + '</button>' +
      '<p class="meta web-only">Enter</p></div>';

    switch (t.phase) {
      case 'listen':
        return topHtml(t) + '<main class="stage s-listen"><div class="content">' +
          replayHtml() +
          '<input ' + INPUT_ATTRS + '>' +
          '<p class="meta hint web-only">Enter to check · Shift + Enter to hear again</p>' +
          '</div></main>';

      case 'retry':
        return topHtml(t) + '<main class="stage s-retry"><div class="content">' +
          replayHtml() +
          '<div class="miss" role="status">Not quite. One more try.</div>' +
          '<div class="struck">' + esc(t.attempts[0] || '') + '</div>' +
          '<input ' + INPUT_ATTRS + '>' +
          '<p class="meta hint web-only">Enter to check · Shift + Enter to hear again</p>' +
          '</div></main>';

      case 'spell': {
        var attempt = t.attempts[1] || '';
        var correct = t.shown || w.word;
        var d = diff(attempt, correct);
        return topHtml(t) + '<main class="stage s-spell"><div class="content">' +
          '<div class="word-spell" aria-label="' + esc(correct) + '">' + markup(Array.from(correct), d.bBad) + '</div>' +
          '<p class="note you-wrote">you wrote ' + markup(Array.from(attempt), d.aBad, d.gaps) + '</p>' +
          '<input ' + INPUT_ATTRS + '>' +
          (t.copyMisses
            ? '<p class="meta type-once nudge" role="status">Not the same. Copy the top word: ' + esc(correct) + '</p>'
            : '<p class="meta type-once">type it once</p>') +
          '<p class="meta hint web-only">Enter to check</p>' +
          '</div>' +
          (t.copyMisses
            ? '<div class="actions"><button type="button" class="textlink" data-act="next">Skip this word</button></div>'
            : '') +
          '</main>';
      }

      case 'right': {
        var shown = t.shown || w.word;
        var others = formsOf(w).filter(function (f) { return f.toLowerCase() !== shown.toLowerCase(); });
        return topHtml(t) + '<main class="stage s-right"><div class="content">' +
          '<div class="ok" role="status">Right.</div>' +
          '<div class="word-big">' + esc(shown) + '</div>' +
          (others.length ? '<p class="note">also spelled ' + esc(others.join(' or ')) + '</p>' : '') +
          '</div>' + nextActions + '</main>';
      }

      case 'copied':
        return topHtml(t) + '<main class="stage s-copied"><div class="content">' +
          '<div class="word-big">' + esc(t.shown || w.word) + '</div>' +
          '<p class="note">This word will come back in a later session.</p>' +
          '</div>' + nextActions + '</main>';
    }
    return '';
  }

  function render() {
    app.innerHTML = screenHtml();
    var input = app.querySelector('.answer');
    if (input) {
      input.addEventListener('keydown', onInputKey);
      input.addEventListener('input', function () {
        var nudge = app.querySelector('.type-once.nudge');
        if (nudge) nudge.classList.remove('nudge');
      });
      input.focus({ preventScroll: true });
    } else if (document.activeElement && document.activeElement !== document.body) {
      document.activeElement.blur(); // dismiss the phone keyboard
    }
    fitViewport();
  }

  // ---------- Actions ----------

  function begin() {
    var t = ensureToday();
    if (t.completed) { view = 'done'; render(); return; }
    view = 'session';
    render();
    if (t.phase === 'listen' || t.phase === 'retry' || t.phase === 'spell') play();
  }

  var reminderPick = null;

  function openReminder() {
    reminderPick = null;
    view = 'reminder';
    render();
  }

  function close() {
    reminderPick = null;
    Speech.stop();
    view = state.today && state.today.completed ? 'done' : 'today';
    render();
  }

  function check(value) {
    var t = state.today;
    var w = currentWord();
    if (!norm(value)) return;

    if (t.phase === 'spell') {
      if (matchForm(w, value)) {
        t.phase = 'copied';
        Speech.stop();
        save();
        render();
      } else {
        // Say what went wrong and offer a way past (the word is already
        // marked missed, so it comes back in a later session either way).
        t.copyMisses = (t.copyMisses || 0) + 1;
        save();
        render();
      }
      return;
    }

    var match = matchForm(w, value);
    if (match) {
      resolveWord(t.phase === 'listen' ? 'first' : 'second');
      t.phase = 'right';
      t.shown = match;
      Speech.stop();
    } else if (t.phase === 'listen') {
      t.attempts = [value.trim()];
      t.phase = 'retry';
    } else {
      t.attempts = [t.attempts[0] || '', value.trim()];
      resolveWord('missed');
      t.phase = 'spell';
      t.shown = closestForm(w, value.trim());
      Speech.stop();
    }
    save();
    render();
  }

  function next() {
    var t = state.today;
    Speech.stop();
    t.index++;
    t.attempts = [];
    t.shown = null;
    t.copyMisses = 0;
    if (t.index >= t.words.length) {
      t.index = t.words.length - 1;
      finishSession();
      save();
      view = 'done';
      render();
      return;
    }
    t.phase = 'listen';
    save();
    render();
    play();
  }

  function replay() {
    play();
    var input = app.querySelector('.answer');
    if (input) input.focus({ preventScroll: true });
  }

  // ---------- Events ----------

  function onInputKey(e) {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (e.shiftKey) { replay(); return; }
    check(e.target.value);
  }

  app.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'add-ics' || act === 'add-google') {
      // The link opens the calendar; remember the time so the start screen can show it.
      state.reminderTime = reminderPick || state.reminderTime || DEFAULT_REMINDER;
      save();
      setTimeout(render, 600);
      return;
    }
    if (act === 'reminder') openReminder();
    else if (act === 'begin') begin();
    else if (act === 'close') close();
    else if (act === 'next') next();
    else if (act === 'replay') replay();
  });

  app.addEventListener('change', function (e) {
    if (e.target.getAttribute('data-role') !== 'time') return;
    reminderPick = e.target.value;
    app.querySelector('[data-act="add-ics"]').href = icsUrl(reminderPick);
    app.querySelector('[data-act="add-google"]').href = googleUrl(reminderPick);
  });

  // Keep the field focused (and the phone keyboard open) when tapping replay.
  app.addEventListener('mousedown', function (e) {
    if (e.target.closest('.replay') && app.querySelector('.answer')) e.preventDefault();
  });

  document.addEventListener('keydown', function (e) {
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT') return;
    if (view === 'reminder') { if (e.key === 'Escape') close(); return; }
    var input = app.querySelector('.answer');

    if (e.key === 'Enter') {
      if (e.repeat || e.isComposing) return;
      if (tag === 'BUTTON') return; // the button's own click handles it
      if (view === 'today') { e.preventDefault(); begin(); return; }
      if (view !== 'session') return;
      var phase = state.today.phase;
      if (phase === 'right' || phase === 'copied') { e.preventDefault(); next(); return; }
      if (e.shiftKey && input) { e.preventDefault(); replay(); return; }
      if (input) { e.preventDefault(); input.focus({ preventScroll: true }); check(input.value); }
      return;
    }

    // Typing anywhere goes into the field.
    if (input && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      input.focus({ preventScroll: true });
    }
  });

  // On phones, size the app to the area above the keyboard.
  function fitViewport() {
    var vv = window.visualViewport;
    if (!vv) return;
    document.documentElement.style.setProperty('--vvh', vv.height + 'px');
    app.style.transform = vv.offsetTop ? 'translateY(' + vv.offsetTop + 'px)' : '';
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', fitViewport);
    window.visualViewport.addEventListener('scroll', fitViewport);
  }

  // A new day while the app is open: refresh the start screens.
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    if (view !== 'session' && (!state.today || state.today.date !== localDate())) {
      var t = ensureToday();
      view = t.completed ? 'done' : 'today';
      render();
    }
  });

  // ---------- Start ----------

  var today = ensureToday();
  view = today.completed ? 'done' : 'today';
  render();

  // For testing in the browser console only.
  window.__spelling = { state: function () { return state; }, diff: diff };
})();
