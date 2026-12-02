/* 1.5°C 퀘스트 — 게임 상태, 기후 모델, 화면 렌더링 */
(function () {
  const { clamp, lerp, mix } = window.Scenes;
  const MISSIONS = window.MISSIONS, LEVELS = window.LEVELS, QUIZ = window.QUIZ;

  /* ---------- 모델 상수 ---------- */
  const C = {
    BASE: 4.4,      // 실천 없음 시 2100년 예측 상승 (고배출 SSP5-8.5 수준)
    GOAL: 1.5,      // 파리협정 목표
    NOW: 1.4,       // 2026년 장기 평균 상승 추정
    Y0: 2026, Y1: 2100,
    FACTOR: 0.03,   // 1kg 절감 → 2100년 예측 −0.03°C (모두가 함께 실천한다는 가정의 게임 환산)
    PENALTY: 0.08,  // 실천 없이 하루를 마치면 +0.08°C
    MAX: 5.0,
    QUIZ_KG: 1, QUIZ_PT: 30,
    TREE_KG: 6.6    // 소나무 1그루 연간 CO₂ 흡수량(국립산림과학원, 약 6.6kg)
  };
  const KEY = 'climate-quest-v1';

  /* ---------- 상태 ---------- */
  const fresh = () => ({ saved: 0, quizKg: 0, penalty: 0, day: 1, streak: 0, today: {}, counts: {}, quiz: {}, quizGranted: {}, badges: [], goalShown: false });
  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) return Object.assign(fresh(), JSON.parse(raw)); } catch (e) {}
    return fresh();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  let S = load();
  const ui = { scn: 'mine', year: 2100, playing: false, quizIdx: null, quizPicked: null };

  const totalKg = () => S.saved + S.quizKg;
  const proj = () => clamp(C.BASE + S.penalty - totalKg() * C.FACTOR, C.GOAL, C.MAX);
  const points = () => Math.round(S.saved * 10) + Object.keys(S.quizGranted).length * C.QUIZ_PT;
  const levelIdx = (p) => { let i = 0; LEVELS.forEach((l, k) => { if (p >= l.min) i = k; }); return i; };

  /* ---------- 기후 모델 (교육용 단순화) ---------- */
  const prog = (y) => clamp((y - C.Y0) / (C.Y1 - C.Y0));
  const tempAt = (y, P) => C.NOW + (P - C.NOW) * prog(y);
  const sevOf = (T) => clamp((T - C.NOW) / 3.0);
  const slrAt = (y, P) => 10 + Math.pow(prog(y), 1.3) * (35 + clamp((P - 1.5) / 2.9, 0, 1.2) * 50);
  function metrics(y, P) {
    const T = tempAt(y, P), s = sevOf(T), p = prog(y);
    return {
      T, s,
      arctic: clamp(4.3 - (T - C.NOW) * 2.6, 0, 4.3),          // 9월 해빙 면적 (백만 km²)
      antarctic: (150 + (T - C.NOW) * 170) * 10,               // 연간 손실 (억 톤)
      himalaya: clamp(100 - p * 25 - s * 55, 0, 100),          // 남은 빙하 부피 %
      slr: slrAt(y, P), slrNow: 10
    };
  }

  /* 온도 → 색 */
  const STOPS = [[1.0, '#3ddc97'], [2.0, '#ffd166'], [3.0, '#ff9f43'], [4.4, '#ff4d4d'], [5.0, '#e03131']];
  function tempColor(t) {
    for (let i = 0; i < STOPS.length - 1; i++) {
      const [t0, c0] = STOPS[i], [t1, c1] = STOPS[i + 1];
      if (t <= t1) return mix(c0, c1, (t - t0) / (t1 - t0));
    }
    return STOPS[STOPS.length - 1][1];
  }
  function statusOf(P) {
    if (P <= 1.505) return ['목표 달성 · 1.5°C 수호', '#3ddc97'];
    if (P < 2.0) return ['주의 · 거의 다 왔어요', '#8be0a4'];
    if (P < 3.0) return ['경고 · 빙하 손실 확대', '#ffd166'];
    if (P < 4.0) return ['심각 · 해빙과 빙붕 붕괴', '#ff9f43'];
    return ['위험 · 파국적 온난화', '#ff5d5d'];
  }

  /* ---------- 유틸 ---------- */
  const $ = (id) => document.getElementById(id);
  const fmt = (n, d = 1) => Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
  function toast(msg, kind = '') {
    const t = document.createElement('div');
    t.className = 'toast ' + kind;
    t.textContent = msg;
    const box = $('toasts');
    box.appendChild(t);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => t.remove(), 3400);
  }

  /* ---------- 배지 ---------- */
  const BADGES = [
    { id: 'first', icon: '🌱', name: '첫 걸음', desc: '첫 실천 미션 완료', test: () => S.saved > 0 },
    { id: 'fullday', icon: '🌟', name: '알찬 하루', desc: '하루에 미션 6개 이상 완료', test: () => Object.keys(S.today).length >= 6 },
    { id: 'streak3', icon: '🔥', name: '3일 연속', desc: '3일 연속 하루 미션 3개 이상', test: () => S.streak >= 3 },
    { id: 'streak7', icon: '🏅', name: '일주일 챌린지', desc: '7일 연속 하루 미션 3개 이상', test: () => S.streak >= 7 },
    { id: 'transit', icon: '🚌', name: '대중교통 마스터', desc: '대중교통·자전거 이용 5회', test: () => (S.counts.transit || 0) >= 5 },
    { id: 'veggie', icon: '🥦', name: '채식 챌린저', desc: '고기 없는 한 끼 5회', test: () => (S.counts.veggie || 0) >= 5 },
    { id: 'quiz', icon: '🎓', name: '기후 박사', desc: '퀴즈 전 문항 정답', test: () => QUIZ.every((q) => S.quizGranted[q.id]) },
    { id: 'arctic', icon: '🐻‍❄️', name: '북극곰의 친구', desc: '2100년 예측 2.5°C 이하 — 북극 여름 해빙 지키기', test: () => proj() <= 2.5 },
    { id: 'glacier', icon: '🏔️', name: '빙하 지킴이', desc: '2100년 예측 2.0°C 이하 — 히말라야 빙하 지키기', test: () => proj() <= 2.0 },
    { id: 'goal', icon: '🌏', name: '1.5°C 수호자', desc: '파리협정 목표 1.5°C 달성', test: () => proj() <= 1.5001 }
  ];
  function checkBadges() {
    BADGES.forEach((b) => {
      if (!S.badges.includes(b.id) && b.test()) {
        S.badges.push(b.id);
        toast(`🏆 배지 획득: ${b.icon} ${b.name}`, 'gold');
      }
    });
  }

  /* ---------- 진행 변화 처리 ---------- */
  function afterChange(prevPts) {
    const before = levelIdx(prevPts), after = levelIdx(points());
    checkBadges();
    if (after > before) {
      const L = LEVELS[after];
      toast(`🎉 레벨 업! ${L.icon} ${L.name}`, 'gold');
      confetti();
    }
    if (proj() <= 1.5001 && !S.goalShown) {
      S.goalShown = true;
      setTimeout(showGoalModal, 500);
    }
    save();
    render();
  }

  function toggleMission(id, btn) {
    const m = MISSIONS.find((x) => x.id === id);
    const prev = points();
    if (S.today[id]) {
      delete S.today[id];
      S.saved = Math.max(0, S.saved - m.kg);
      S.counts[id] = Math.max(0, (S.counts[id] || 1) - 1);
    } else {
      S.today[id] = true;
      S.saved += m.kg;
      S.counts[id] = (S.counts[id] || 0) + 1;
      toast(`${m.icon} ${m.title} · CO₂ −${m.kg}kg · 지구 온도 −${fmt(m.kg * C.FACTOR, 3)}°C`, 'good');
      if (btn) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
    }
    S.saved = Math.round(S.saved * 100) / 100;
    afterChange(prev);
  }

  function endDay() {
    const n = Object.keys(S.today).length;
    const prev = points();
    if (n === 0) {
      S.penalty = Math.round((S.penalty + C.PENALTY) * 100) / 100;
      S.streak = 0;
      toast(`🔥 실천 없이 하루가 지나 지구 온도가 +${C.PENALTY}°C 올랐어요`, 'bad');
    } else if (n >= 3) {
      S.streak += 1;
      toast(`✅ ${S.day}일차 완료! 미션 ${n}개 · 연속 ${S.streak}일`, 'good');
    } else {
      S.streak = 0;
      toast(`${S.day}일차 완료! 내일은 미션 3개 이상 도전해 연속 기록을 쌓아 보세요`, '');
    }
    checkBadges();
    S.day += 1;
    S.today = {};
    afterChange(prev);
  }

  /* ---------- 렌더링 ---------- */
  function renderGauge(P) {
    const cx = 150, cy = 150, r = 112, tMin = 1, tMax = 5;
    const ang = (t) => Math.PI * (1 - (clamp(t, tMin, tMax) - tMin) / (tMax - tMin));
    const pt = (t, rr) => [cx + rr * Math.cos(ang(t)), cy - rr * Math.sin(ang(t))];
    let g = '';
    const N = 48;
    for (let i = 0; i < N; i++) {
      const t0 = tMin + (tMax - tMin) * (i / N), t1 = tMin + (tMax - tMin) * ((i + 1) / N) + 0.01;
      const [x0, y0] = pt(t0, r), [x1, y1] = pt(t1, r);
      g += `<path d="M${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}" stroke="${tempColor(t0)}" stroke-width="18" fill="none" opacity="${t0 > P ? 0.28 : 1}"/>`;
    }
    [1.5, 2, 3, 4, 5].forEach((t) => {
      const [x0, y0] = pt(t, r - 14), [x1, y1] = pt(t, r - 22), [lx, ly] = pt(t, r - 36);
      g += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="#9bb2c8" stroke-width="2"/>`;
      g += `<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="${t === 1.5 ? '#3ddc97' : '#9bb2c8'}" font-weight="${t === 1.5 ? 700 : 400}">${t}°</text>`;
    });
    const [nx, ny] = pt(P, r - 30);
    g += `<line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="#e9f2fa" stroke-width="4" stroke-linecap="round" style="transition:all .6s"/>`;
    g += `<circle cx="${cx}" cy="${cy}" r="9" fill="#e9f2fa"/><circle cx="${cx}" cy="${cy}" r="4" fill="${tempColor(P)}"/>`;
    $('gauge').innerHTML = g;
  }

  function renderHero() {
    const P = proj(), pts = points(), li = levelIdx(pts), L = LEVELS[li];
    renderGauge(P);
    const col = tempColor(P);
    $('proj-temp').textContent = fmt(P, 2);
    document.querySelector('.gauge-value').style.color = col;
    document.documentElement.style.setProperty('--heat', col);
    const [label, sc] = statusOf(P);
    const pill = $('status-pill');
    pill.textContent = label;
    pill.style.background = sc + '22';
    pill.style.color = sc;
    pill.style.border = `1px solid ${sc}66`;
    const done = clamp((C.BASE - P) / (C.BASE - C.GOAL));
    $('goal-bar').style.width = (done * 100).toFixed(1) + '%';
    $('goal-label').textContent = P <= 1.505 ? '🎉 목표 달성! 1.5°C를 지켜냈어요' : `목표(1.5°C)까지 ${fmt(P - C.GOAL, 2)}°C · 진행률 ${Math.round(done * 100)}%`;
    const nx = LEVELS[li + 1];
    $('next-level').textContent = nx ? `${L.icon} ${L.name} — 다음 레벨 ${nx.icon} ${nx.name}까지 ${nx.min - pts}P` : `${L.icon} 최고 레벨 ${L.name} 달성!`;
    $('level-chip').textContent = `${L.icon} ${L.name} · ${pts.toLocaleString()}P`;
    $('st-kg').textContent = fmt(totalKg(), 1);
    $('st-pt').textContent = pts.toLocaleString();
    $('st-streak').textContent = S.streak;
    $('st-tree').textContent = fmt(totalKg() / C.TREE_KG, 1);
  }

  function renderChart() {
    const W = 640, H = 230, x0 = 44, x1 = 624, y0 = 196, y1 = 14, tMin = 1, tMax = 5;
    const X = (y) => x0 + (x1 - x0) * prog(y);
    const Y = (t) => y0 - (y0 - y1) * ((t - tMin) / (tMax - tMin));
    let g = '';
    [1, 2, 3, 4, 5].forEach((t) => {
      g += `<line x1="${x0}" x2="${x1}" y1="${Y(t)}" y2="${Y(t)}" stroke="rgba(148,190,230,.12)"/>`;
      g += `<text x="${x0 - 8}" y="${Y(t) + 4}" text-anchor="end" font-size="11" fill="#9bb2c8">+${t}°C</text>`;
    });
    [2026, 2040, 2060, 2080, 2100].forEach((y) => {
      g += `<text x="${X(y)}" y="${y0 + 20}" text-anchor="middle" font-size="11" fill="#9bb2c8">${y}</text>`;
    });
    g += `<line x1="${x0}" x2="${x1}" y1="${Y(1.5)}" y2="${Y(1.5)}" stroke="#8fd6ff" stroke-width="1.5" stroke-dasharray="2 4"/>`;
    g += `<text x="${x1}" y="${Y(1.5) - 6}" text-anchor="end" font-size="11" fill="#8fd6ff">1.5°C 목표선</text>`;
    const line = (P) => {
      let d = '';
      for (let y = C.Y0; y <= C.Y1; y += 2) d += (d ? ' L' : 'M') + X(y).toFixed(1) + ',' + Y(tempAt(y, P)).toFixed(1);
      return d;
    };
    const Pm = proj();
    // 실천으로 줄인 영역
    const pts = (P) => { const a = []; for (let y = C.Y0; y <= C.Y1; y += 2) a.push(X(y).toFixed(1) + ',' + Y(tempAt(y, P)).toFixed(1)); return a; };
    g += `<path d="M${pts(C.BASE).join(' L')} L${pts(Pm).reverse().join(' L')}Z" fill="rgba(61,220,151,.10)"/>`;
    g += `<path d="${line(C.BASE)}" stroke="#ff5d5d" stroke-width="2.5" fill="none" stroke-dasharray="7 5" opacity="${ui.scn === 'bau' ? 1 : 0.6}"/>`;
    g += `<path d="${line(Pm)}" stroke="#3ddc97" stroke-width="3" fill="none" opacity="${ui.scn === 'mine' ? 1 : 0.5}"/>`;
    g += `<text x="${x1 - 4}" y="${Y(C.BASE) - 8}" text-anchor="end" font-size="12" font-weight="700" fill="#ff5d5d">+${C.BASE}°C</text>`;
    if (C.BASE - Pm > 0.25) g += `<text x="${x1 - 4}" y="${Y(Pm) + 16}" text-anchor="end" font-size="12" font-weight="700" fill="#3ddc97">+${fmt(Pm, 2)}°C</text>`;
    const P = ui.scn === 'mine' ? Pm : C.BASE, T = tempAt(ui.year, P);
    g += `<line x1="${X(ui.year)}" x2="${X(ui.year)}" y1="${y1}" y2="${y0}" stroke="rgba(233,242,250,.45)" stroke-dasharray="3 3"/>`;
    g += `<circle cx="${X(ui.year)}" cy="${Y(T)}" r="7" fill="${tempColor(T)}" stroke="#fff" stroke-width="2"/>`;
    $('chart').innerHTML = g;
    void W; void H;
  }

  const DESC = {
    arctic: (v) => v >= 3 ? '해빙이 비교적 넓게 유지돼요. 북극곰이 물범을 사냥할 얼음판이 남아 있어요.'
      : v >= 1 ? '해빙이 빠르게 줄고 있어요. 북극곰은 먹이를 찾아 더 먼 거리를 헤엄쳐야 하고, 굶주림이 늘어요.'
        : '여름 북극 바다에 얼음이 거의 남지 않아요(Ice-free). 드러난 어두운 바다가 햇빛을 흡수해 온난화가 더 빨라져요.',
    antarctic: (v) => v < 3000 ? '빙붕이 비교적 안정적이에요. 펭귄들이 번식할 얼음이 충분해요.'
      : v < 5000 ? '빙붕에 균열이 생기고 거대한 빙산이 떨어져 나가요. 펭귄 서식지가 줄고 있어요.'
        : '빙붕이 무너지며 내륙의 빙하가 바다로 빠르게 흘러들어요. 해수면 상승이 가속돼요.',
    himalaya: (v) => v > 78 ? '빙하가 대부분 남아 강에 꾸준히 물을 공급하고 있어요.'
      : v > 45 ? '빙하가 후퇴하며 빙하호가 커지고 있어요. 둑이 무너지는 빙하호 범람(GLOF) 위험이 커져요.'
        : '빙하 대부분이 사라져 갠지스·인더스·브라마푸트라 강 유역의 수억~수십억 명이 물 부족을 겪을 수 있어요.',
    coast: (v) => v < 30 ? '해안 도시는 아직 버티고 있지만 태풍·폭풍 해일 때 침수 피해가 늘고 있어요.'
      : v < 60 ? '저지대 해안이 자주 침수되고 높은 방파제가 필요해져요. 지하수에 바닷물이 스며들어요.'
        : '해안 도시와 섬나라의 저지대가 상시 침수 위험에 놓여, 많은 사람이 삶의 터전을 떠나야 해요.'
  };

  function renderSim() {
    const P = ui.scn === 'mine' ? proj() : C.BASE;
    const m = metrics(ui.year, P);
    $('year-val').textContent = ui.year;
    $('year-temp').textContent = '+' + fmt(m.T, 2);
    $('year-temp').style.color = tempColor(m.T);
    $('year').value = ui.year;
    const Sc = window.Scenes;
    Sc.arctic.update($('scene-arctic'), m.s, m);
    Sc.antarctic.update($('scene-antarctic'), m.s, m);
    Sc.himalaya.update($('scene-himalaya'), m.s, m);
    Sc.coast.update($('scene-coast'), m.s, m);
    const set = (id, v, txt, col) => { $('m-' + id).textContent = txt; $('m-' + id).style.color = col; $('d-' + id).textContent = DESC[id](v); };
    set('arctic', m.arctic, fmt(m.arctic, 1), m.arctic < 1 ? '#ff5d5d' : m.arctic < 3 ? '#ffd166' : '#8fd6ff');
    set('antarctic', m.antarctic, Math.round(m.antarctic).toLocaleString(), m.antarctic > 5000 ? '#ff5d5d' : m.antarctic > 3000 ? '#ffd166' : '#8fd6ff');
    set('himalaya', m.himalaya, Math.round(m.himalaya) + '', m.himalaya < 45 ? '#ff5d5d' : m.himalaya < 78 ? '#ffd166' : '#8fd6ff');
    set('coast', m.slr, '+' + Math.round(m.slr), m.slr > 60 ? '#ff5d5d' : m.slr > 30 ? '#ffd166' : '#8fd6ff');
    renderChart();
  }

  function renderMissions() {
    const grid = $('mission-grid');
    if (!grid.children.length) {
      grid.innerHTML = MISSIONS.map((m) => `
        <button type="button" class="mission" data-id="${m.id}" aria-pressed="false">
          <span class="mi" aria-hidden="true">${m.icon}</span>
          <span class="mt">${m.title}</span>
          <span class="md">${m.desc}</span>
          <span class="mk">CO₂ −${m.kg}kg<span class="cnt"></span></span>
          <span class="check" aria-hidden="true">✓</span>
        </button>`).join('');
      grid.addEventListener('click', (e) => {
        const b = e.target.closest('.mission');
        if (b) toggleMission(b.dataset.id, b);
      });
    }
    grid.querySelectorAll('.mission').forEach((b) => {
      const id = b.dataset.id;
      b.setAttribute('aria-pressed', S.today[id] ? 'true' : 'false');
      b.querySelector('.cnt').textContent = `누적 ${S.counts[id] || 0}회`;
    });
    const todayKg = Object.keys(S.today).reduce((a, id) => a + MISSIONS.find((m) => m.id === id).kg, 0);
    $('day-num').textContent = S.day;
    $('streak').textContent = S.streak;
    $('today-kg').textContent = fmt(todayKg, 1);
    $('today-cnt').textContent = Object.keys(S.today).length;
    $('mission-total').textContent = MISSIONS.length;
  }

  function renderQuiz() {
    const box = $('quiz-box');
    if (ui.quizIdx === null) {
      const i = QUIZ.findIndex((q) => !(q.id in S.quiz));
      ui.quizIdx = i === -1 ? QUIZ.length : i;
    }
    const dots = QUIZ.map((q, i) => `<i class="${q.id in S.quiz ? (S.quiz[q.id] ? 'ok' : 'no') : ''} ${i === ui.quizIdx ? 'cur' : ''}"></i>`).join('');
    if (ui.quizIdx >= QUIZ.length) {
      const ok = Object.values(S.quiz).filter(Boolean).length;
      box.innerHTML = `<div class="quiz-done">
        <div class="quiz-dots" style="justify-content:center;margin-bottom:10px">${dots}</div>
        <div class="big">${ok === QUIZ.length ? '🎓' : '📘'}</div>
        <h3>${QUIZ.length}문제 중 ${ok}문제 정답!</h3>
        <p class="muted">${ok === QUIZ.length ? '완벽해요! 기후 박사 배지를 받았어요.' : '다시 풀어 모든 문제를 맞혀 보세요. 이미 받은 보너스는 유지돼요.'}</p>
        <div class="quiz-actions" style="justify-content:center"><button type="button" class="btn ghost" id="quiz-retry">↺ 다시 풀기</button></div>
      </div>`;
      $('quiz-retry').onclick = () => { S.quiz = {}; ui.quizIdx = 0; ui.quizPicked = null; save(); renderQuiz(); };
      return;
    }
    const q = QUIZ[ui.quizIdx];
    const answered = ui.quizPicked !== null;
    box.innerHTML = `
      <div class="quiz-top"><span>문제 ${ui.quizIdx + 1} / ${QUIZ.length}</span><span class="quiz-dots">${dots}</span></div>
      <h3>${q.q}</h3>
      <div class="opts">${q.opts.map((o, i) => {
        let cls = 'opt';
        if (answered && i === q.a) cls += ' correct';
        else if (answered && i === ui.quizPicked) cls += ' wrong';
        return `<button type="button" class="${cls}" data-i="${i}" ${answered ? 'disabled' : ''}>${String.fromCharCode(65 + i)}. ${o}</button>`;
      }).join('')}</div>
      ${answered ? `<div class="explain"><b>${ui.quizPicked === q.a ? '⭕ 정답이에요!' : '❌ 아쉬워요.'}</b> ${q.ex}</div>
        <div class="quiz-actions"><button type="button" class="btn primary" id="quiz-next">${ui.quizIdx + 1 < QUIZ.length ? '다음 문제 →' : '결과 보기'}</button></div>` : ''}`;
    box.querySelectorAll('.opt').forEach((b) => b.onclick = () => answerQuiz(q, +b.dataset.i));
    const nx = $('quiz-next');
    if (nx) nx.onclick = () => { ui.quizPicked = null; ui.quizIdx = null; renderQuiz(); };
  }

  function answerQuiz(q, i) {
    ui.quizPicked = i;
    const ok = i === q.a;
    S.quiz[q.id] = ok;
    const prev = points();
    if (ok && !S.quizGranted[q.id]) {
      S.quizGranted[q.id] = true;
      S.quizKg += C.QUIZ_KG;
      toast(`🧠 정답! +${C.QUIZ_PT}P · 지식 확산 보너스 CO₂ −${C.QUIZ_KG}kg`, 'good');
    }
    afterChange(prev);
  }

  function renderBadges() {
    const pts = points(), li = levelIdx(pts);
    $('levels').innerHTML = LEVELS.map((l, i) => `
      <div class="lvl ${pts >= l.min ? 'on' : ''} ${i === li ? 'cur' : ''}">
        <div class="li">${l.icon}</div><div class="ln">${l.name}</div><div class="lp">${l.min.toLocaleString()}P~</div>
      </div>`).join('');
    $('badge-grid').innerHTML = BADGES.map((b) => `
      <div class="badge ${S.badges.includes(b.id) ? 'on' : ''}" title="${b.desc}">
        <div class="bi">${b.icon}</div><div class="bn">${b.name}</div><div class="bd">${b.desc}</div>
      </div>`).join('');
  }

  function render() {
    renderHero();
    renderSim();
    renderMissions();
    renderQuiz();
    renderBadges();
  }

  /* ---------- 모달 & 공유 ---------- */
  function openModal(emoji, title, bodyHtml, actions) {
    $('modal-emoji').textContent = emoji;
    $('modal-title').textContent = title;
    $('modal-body').innerHTML = bodyHtml;
    const box = $('modal-actions');
    box.innerHTML = '';
    actions.forEach(([label, cls, fn]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn ' + cls; b.textContent = label;
      b.onclick = () => { fn && fn(); };
      box.appendChild(b);
    });
    $('modal').hidden = false;
    box.firstChild && box.firstChild.focus();
  }
  const closeModal = () => { $('modal').hidden = true; };
  $('modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  function showGoalModal() {
    confetti(); setTimeout(confetti, 600);
    openModal('🌏', '미션 성공! 1.5°C를 지켜냈어요',
      `<p>${S.day}일 동안의 실천으로 CO₂ <b>${fmt(totalKg(), 1)}kg</b>을 줄였어요.</p>
       <p>모두가 당신처럼 실천한다면 2100년에도 북극곰은 얼음 위를 걷고, 히말라야의 빙하는 강물을 내려보낼 거예요.</p>
       <p class="muted small">시뮬레이터에서 '실천 없음'과 비교해 보세요. 실천은 오늘도 계속됩니다!</p>`,
      [['시뮬레이터에서 확인', 'primary', () => { closeModal(); ui.scn = 'mine'; syncSeg(); location.hash = '#sim'; }], ['공유하기', 'ghost', share]]);
  }

  async function share() {
    const P = proj();
    const text = `🌏 1.5°C 퀘스트 — 나는 ${S.day}일 동안 CO₂ ${fmt(totalKg(), 1)}kg을 줄여 2100년 예측 지구 온도를 +${C.BASE}°C에서 +${fmt(P, 2)}°C로 낮췄어요! 함께 해요:`;
    const url = location.origin + location.pathname;
    try {
      if (navigator.share) { await navigator.share({ title: '1.5°C 퀘스트', text, url }); return; }
      await navigator.clipboard.writeText(text + ' ' + url);
      toast('📋 공유 문구를 복사했어요', 'good');
    } catch (e) {
      if (e && e.name !== 'AbortError') toast('공유를 지원하지 않는 환경이에요');
    }
  }

  /* ---------- 컨페티 ---------- */
  function confetti() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cv = $('confetti'), ctx = cv.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    ctx.scale(dpr, dpr);
    const cols = ['#3ddc97', '#4cc9f0', '#ffd166', '#ff9f43', '#ffffff'];
    const ps = Array.from({ length: 140 }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * 120, y: innerHeight * 0.35,
      vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 12 - 4,
      r: Math.random() * 6 + 3, c: cols[(Math.random() * cols.length) | 0], a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3
    }));
    let frame = 0;
    (function tick() {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      ps.forEach((p) => {
        p.vy += 0.32; p.x += p.vx; p.y += p.vy; p.vx *= 0.99; p.a += p.va;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c;
        ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
      });
      if (++frame < 150) requestAnimationFrame(tick); else ctx.clearRect(0, 0, innerWidth, innerHeight);
    })();
  }

  /* ---------- 이벤트 ---------- */
  function syncSeg() {
    document.querySelectorAll('.seg button').forEach((b) => {
      const on = b.dataset.scn === ui.scn;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    renderSim();
  }
  document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => { ui.scn = b.dataset.scn; syncSeg(); }));
  $('year').addEventListener('input', (e) => { ui.year = +e.target.value; stopPlay(); renderSim(); });

  let raf = null;
  function stopPlay() { ui.playing = false; cancelAnimationFrame(raf); $('play').textContent = '▶ 재생'; }
  $('play').addEventListener('click', () => {
    if (ui.playing) return stopPlay();
    ui.playing = true; $('play').textContent = '⏸ 정지';
    let y = ui.year >= C.Y1 ? C.Y0 : ui.year, last = performance.now();
    const step = (now) => {
      if (!ui.playing) return;
      y = Math.min(C.Y1, y + (now - last) / 1000 * 12); // 초당 12년
      last = now;
      ui.year = Math.round(y);
      renderSim();
      if (y < C.Y1) raf = requestAnimationFrame(step); else stopPlay();
    };
    renderSim();
    raf = requestAnimationFrame(step);
  });

  $('end-day').addEventListener('click', () => {
    if (Object.keys(S.today).length === 0) {
      openModal('🔥', '실천 없이 하루를 마칠까요?',
        `<p>오늘 체크한 미션이 없어요. 이대로 하루를 마치면 2100년 예측 지구 온도가 <b>+${C.PENALTY}°C</b> 올라가고 연속 기록이 끊겨요.</p>`,
        [['미션 하러 가기', 'primary', closeModal], ['그래도 마치기', 'ghost', () => { closeModal(); endDay(); }]]);
    } else endDay();
  });
  $('share-btn').addEventListener('click', share);
  $('reset-btn').addEventListener('click', () => {
    openModal('↺', '처음부터 다시 시작할까요?', '<p>포인트, 배지, 실천 기록이 모두 지워져요.</p>',
      [['취소', 'ghost', closeModal], ['초기화', 'primary', () => {
        S = fresh(); save(); ui.quizIdx = null; ui.quizPicked = null; closeModal(); render(); toast('새로운 퀘스트를 시작해요 🌱');
      }]]);
  });

  /* ---------- 시작 ---------- */
  window.Scenes.arctic.init($('scene-arctic'));
  window.Scenes.antarctic.init($('scene-antarctic'));
  window.Scenes.himalaya.init($('scene-himalaya'));
  window.Scenes.coast.init($('scene-coast'));
  render();
  void lerp;
})();
