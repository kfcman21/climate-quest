/* 1.5°C 퀘스트 — 게임 상태, 기후 모델, 6대 자연 현상,
 * 실천 퀘스트(다짐 → 실행 방법·계획 → 미션 퀴즈 → 인증서 발급) */
(function () {
  const { clamp, lerp, mix } = window.Scenes;
  const MISSIONS = window.MISSIONS;
  const MISSION_CATS = window.MISSION_CATS;
  const LEVELS = window.LEVELS;
  const QUIZ = window.QUIZ;
  const PLEDGE_PRESETS = window.PLEDGE_PRESETS;
  const PLAN_FREQ = window.PLAN_FREQ;
  const PLAN_WHERE = window.PLAN_WHERE;
  const MIN_PICKS = 3;

  /* ---------- 모델 상수 ---------- */
  const C = {
    BASE: 4.4,      // 실천 없음 시 2100년 예측 상승 (고배출 SSP5-8.5 수준)
    GOAL: 1.5,      // 파리협정 목표
    NOW: 1.4,       // 2026년 장기 평균 상승 추정
    Y0: 2026, Y1: 2100,
    FACTOR: 0.0012, // 1년 환산 1kg 절감 → 2100년 예측 −0.0012°C (전 세계 동참 캠페인 환산, 100kg = −0.12°C)
    MAX: 5.0,
    QUIZ_KG: 20, QUIZ_PT: 30,
    PLEDGE_PT: 50, PLAN_PT: 30, MISSION_PT: 50, CERT_PT: 100,
    TREE_KG: 6.6    // 소나무 1그루 연간 CO₂ 흡수량 (국립산림과학원, 약 6.6kg)
  };
  const KEY = 'climate-quest-v3';

  /* ---------- 상태 ---------- */
  const fresh = () => ({
    quizKg: 0,
    picks: [],          // 다짐한 미션 id
    plan: {},           // id → { freq, where }
    planned: false,     // 실행 계획 확정 여부
    planEver: false,
    passed: {},         // id → 통과 날짜 문자열
    tries: {},          // id → 도전 횟수
    cert: null,         // { no, date, count }
    quiz: {},
    quizGranted: {},
    badges: [],
    goalShown: false,
    pledge: { name: '', text: '', signed: false }
  });

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const st = Object.assign(fresh(), parsed);
        st.pledge = Object.assign(fresh().pledge, parsed.pledge || {});
        if (!Array.isArray(st.picks)) st.picks = [];
        st.picks = st.picks.filter((id) => MISSIONS.some((m) => m.id === id));
        return st;
      }
    } catch (e) {}
    return fresh();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  let S = load();
  const ui = {
    scn: 'mine', year: 2100, playing: false, cat: 'all', quizIdx: null, quizPicked: null,
    mqId: null, mqIdx: 0, mqPicked: null, mqOk: 0, mqDone: false
  };

  const mById = (id) => MISSIONS.find((x) => x.id === id);
  const planOf = (id) => S.plan[id] || { freq: 'w3', where: PLAN_WHERE[0] };
  const freqOf = (id) => PLAN_FREQ.find((f) => f.id === planOf(id).freq) || PLAN_FREQ[1];
  const yearKg = (id) => { const m = mById(id); return m ? m.kg * freqOf(id).perYear : 0; };
  const passedIds = () => Object.keys(S.passed).filter((id) => mById(id));
  const missionKg = () => passedIds().reduce((a, id) => a + yearKg(id), 0);
  const totalKg = () => missionKg() + S.quizKg;
  const proj = () => clamp(C.BASE - totalKg() * C.FACTOR, C.GOAL, C.MAX);
  const allPassed = () => S.picks.length >= MIN_PICKS && S.picks.every((id) => S.passed[id]);
  const points = () =>
    passedIds().length * C.MISSION_PT +
    Object.keys(S.quizGranted).length * C.QUIZ_PT +
    (S.pledge.signed ? C.PLEDGE_PT : 0) +
    (S.planEver ? C.PLAN_PT : 0) +
    (S.cert ? C.CERT_PT : 0);
  const curStep = () => !S.pledge.signed ? 1 : !S.planned ? 2 : !allPassed() ? 3 : 4;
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
      arctic: clamp(4.3 - (T - C.NOW) * 2.6, 0, 4.3),           // 9월 해빙 면적 (백만 km²)
      antarctic: (150 + (T - C.NOW) * 170) * 10,                // 연간 손실 (억 톤)
      himalaya: clamp(100 - p * 22 - s * 58, 0, 100),           // 남은 빙하 부피 %
      slr: slrAt(y, P), slrNow: 10,                             // 해수면 상승 (cm)
      heatdays: Math.round(12 + s * 78),                        // 연간 극한 폭염 일수
      coral: Math.round(clamp(25 + s * 74, 20, 99))             // 산호초 백화·소실 위험 %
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
    if (P < 4.0) return ['심각 · 해빙·빙붕 붕괴', '#ff9f43'];
    return ['위험 · 파국적 온난화', '#ff5d5d'];
  }

  /* ---------- 유틸 ---------- */
  const $ = (id) => document.getElementById(id);
  const fmt = (n, d = 1) => Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
  function toast(msg, kind = '') {
    const t = document.createElement('div');
    t.className = 'toast ' + kind;
    t.textContent = msg;
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), 3400);
  }

  /* ---------- 배지 (12종) ---------- */
  const BADGES = [
    { id: 'pledge', icon: '✍️', name: '기후 서약가', desc: 'STEP 1 실천 다짐 완료', test: () => S.pledge.signed },
    { id: 'planner', icon: '🗺️', name: '실행 계획가', desc: 'STEP 2 실행 계획 확정', test: () => S.planned },
    { id: 'first', icon: '🌱', name: '첫 미션 수행', desc: '미션 퀴즈 1개 통과', test: () => passedIds().length >= 1 },
    { id: 'three', icon: '🌟', name: '실천 3관왕', desc: '미션 퀴즈 3개 통과', test: () => passedIds().length >= 3 },
    { id: 'cert', icon: '📜', name: '인증서 발급', desc: 'STEP 4 실천 인증서 발급', test: () => !!S.cert },
    { id: 'energy', icon: '⚡', name: '에너지 마스터', desc: '이동·에너지 미션 5개 모두 통과', test: () => MISSIONS.filter((m) => m.cat === 'energy').every((m) => S.passed[m.id]) },
    { id: 'food', icon: '🥦', name: '식생활 마스터', desc: '식생활·소비 미션 4개 모두 통과', test: () => MISSIONS.filter((m) => m.cat === 'food').every((m) => S.passed[m.id]) },
    { id: 'spreader', icon: '📢', name: '캠페인 확산가', desc: '캠페인·확산 미션 3개 모두 통과', test: () => MISSIONS.filter((m) => m.cat === 'campaign').every((m) => S.passed[m.id]) },
    { id: 'quiz', icon: '🎓', name: '기후 박사', desc: '퀴즈 전 문항 정답', test: () => QUIZ.every((q) => S.quizGranted[q.id]) },
    { id: 'arctic', icon: '🐻‍❄️', name: '북극곰의 친구', desc: '2100년 예측 2.8°C 이하 — 북극 해빙 지키기', test: () => proj() <= 2.8 },
    { id: 'glacier', icon: '🏔️', name: '빙하·산림 수호자', desc: '2100년 예측 2.0°C 이하 — 히말라야·산림 회복', test: () => proj() <= 2.0 },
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

  /* ---------- 실천 퀘스트 ---------- */
  const todayStr = () => new Date().toLocaleDateString('ko-KR');

  function togglePick(id, btn) {
    const i = S.picks.indexOf(id);
    if (i >= 0) {
      if (S.passed[id]) { toast('이미 수행 완료한 미션은 다짐에서 뺄 수 없어요 ✅'); return; }
      S.picks.splice(i, 1);
    } else {
      S.picks.push(id);
      if (!S.plan[id]) S.plan[id] = { freq: 'w3', where: PLAN_WHERE[0] };
      if (btn) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
    }
    // 다짐한 뒤 미션을 바꾸면 계획을 다시 확인
    S.planned = S.planned && S.picks.every((p) => S.plan[p] && S.plan[p].ok);
    save();
    render();
  }

  function submitPledge() {
    if (S.picks.length < MIN_PICKS) {
      toast(`🙋 다짐할 미션을 ${MIN_PICKS}개 이상 골라 주세요 (지금 ${S.picks.length}개)`, 'bad');
      $('mission-grid').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const name = $('pledge-name').value.trim() || '지구 지킴이';
    const text = $('pledge-text').value.trim() ||
      S.picks.slice(0, 2).map((id) => mById(id).title).join('·') + ' 실천을 꼭 지키겠습니다';
    const first = !S.pledge.signed;
    const prev = points();
    S.pledge = { name, text, signed: true };
    $('pledge-text').value = text;
    if (first) { toast(`✍️ 실천 다짐 완료! +${C.PLEDGE_PT}P · 이제 실행 방법을 익혀요`, 'gold'); confetti(); }
    else toast('✍️ 다짐을 업데이트했어요!', 'good');
    afterChange(prev);
    setTimeout(() => $('plan').scrollIntoView({ behavior: 'smooth' }), 250);
  }

  function submitPlan() {
    if (!S.pledge.signed) return;
    const prev = points();
    S.picks.forEach((id) => { S.plan[id] = Object.assign(planOf(id), { ok: true }); });
    const first = !S.planned;
    S.planned = true;
    S.planEver = true;
    toast(first ? `🗺️ 실행 계획 확정! +${C.PLAN_PT}P · 미션 퀴즈로 수행해 보세요` : '🗺️ 실행 계획을 업데이트했어요', 'good');
    if (!ui.mqId || !S.picks.includes(ui.mqId) || S.passed[ui.mqId]) selectMq(S.picks.find((id) => !S.passed[id]) || S.picks[0], false);
    afterChange(prev);
    setTimeout(() => $('mission-quiz').scrollIntoView({ behavior: 'smooth' }), 250);
  }

  function selectMq(id, rerender = true) {
    ui.mqId = id; ui.mqIdx = 0; ui.mqPicked = null; ui.mqOk = 0; ui.mqDone = false;
    if (rerender) renderMissionQuiz();
  }

  function answerMq(i) {
    const m = mById(ui.mqId);
    const q = m.quiz[ui.mqIdx];
    ui.mqPicked = i;
    if (i === q.a) ui.mqOk += 1;
    renderMissionQuiz();
  }

  function nextMq() {
    const m = mById(ui.mqId);
    if (ui.mqIdx + 1 < m.quiz.length) {
      ui.mqIdx += 1; ui.mqPicked = null;
      renderMissionQuiz();
      return;
    }
    ui.mqDone = true;
    S.tries[m.id] = (S.tries[m.id] || 0) + 1;
    if (ui.mqOk === m.quiz.length) {
      const prev = points();
      if (!S.passed[m.id]) {
        S.passed[m.id] = todayStr();
        toast(`${m.icon} ${m.title} 미션 수행 완료! +${C.MISSION_PT}P · 1년 CO₂ −${fmt(yearKg(m.id), 0)}kg`, 'gold');
        confetti();
      }
      if (allPassed() && !S.cert) setTimeout(() => toast('📜 다짐한 미션을 모두 수행했어요! STEP 4에서 인증서를 발급받으세요', 'gold'), 900);
      afterChange(prev);
    } else {
      save();
      renderMissionQuiz();
    }
  }

  function issueCert() {
    if (!allPassed()) { toast('🔒 다짐한 미션의 퀴즈를 모두 통과해야 발급돼요', 'bad'); return; }
    const prev = points();
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const reissue = !!S.cert;
    S.cert = { no: `CQ-${ymd}-${String(Math.floor(1000 + Math.random() * 9000))}`, date: todayStr(), count: S.picks.length };
    toast(reissue ? '📜 인증서를 새 기록으로 다시 발급했어요!' : `📜 실천 인증서 발급 완료! +${C.CERT_PT}P`, 'gold');
    confetti(); setTimeout(confetti, 500);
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
      g += `<path d="M${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}" stroke="${tempColor(t0)}" stroke-width="18" fill="none" opacity="${t0 > P ? 0.25 : 1}"/>`;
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
    $('st-pass').textContent = passedIds().length;
    $('st-tree').textContent = fmt(totalKg() / C.TREE_KG, 1);
  }

  function activeProj() {
    if (ui.scn === 'bau') return C.BASE;
    if (ui.scn === 'goal') return C.GOAL;
    return proj();
  }

  function renderChart() {
    const cw = $('chart').getBoundingClientRect().width || $('chart').parentElement.clientWidth || innerWidth;
    const narrow = cw < 520 || innerWidth < 560; // 모바일: 축소 표시되는 만큼 글자를 키움
    const fs = narrow ? 20 : 11, fsB = narrow ? 21 : 12;
    const x0 = narrow ? 70 : 44, x1 = narrow ? 600 : 624, y0 = narrow ? 186 : 196, y1 = 20, tMin = 1, tMax = 5;
    const X = (y) => x0 + (x1 - x0) * prog(y);
    const Y = (t) => y0 - (y0 - y1) * ((t - tMin) / (tMax - tMin));
    let g = '';
    [1, 2, 3, 4, 5].forEach((t) => {
      g += `<line x1="${x0}" x2="${x1}" y1="${Y(t)}" y2="${Y(t)}" stroke="rgba(148,190,230,.12)"/>`;
      g += `<text x="${x0 - 8}" y="${Y(t) + 4}" text-anchor="end" font-size="${fs}" fill="#9bb2c8">+${t}°C</text>`;
    });
    [2026, 2040, 2060, 2080, 2100].forEach((y) => {
      g += `<text x="${X(y)}" y="${y0 + 20}" text-anchor="middle" font-size="${fs}" fill="#9bb2c8">${y}</text>`;
    });
    g += `<line x1="${x0}" x2="${x1}" y1="${Y(1.5)}" y2="${Y(1.5)}" stroke="#8fd6ff" stroke-width="1.5" stroke-dasharray="2 4"/>`;
    g += `<text x="${x1}" y="${Y(1.5) - 6}" text-anchor="end" font-size="${fs}" fill="#8fd6ff">1.5°C 목표선</text>`;

    const line = (P) => {
      let d = '';
      for (let y = C.Y0; y <= C.Y1; y += 2) d += (d ? ' L' : 'M') + X(y).toFixed(1) + ',' + Y(tempAt(y, P)).toFixed(1);
      return d;
    };
    const Pm = proj();
    const pts = (P) => { const a = []; for (let y = C.Y0; y <= C.Y1; y += 2) a.push(X(y).toFixed(1) + ',' + Y(tempAt(y, P)).toFixed(1)); return a; };
    const fillCol = Pm <= C.BASE ? 'rgba(61,220,151,.12)' : 'rgba(255,93,93,.12)';
    g += `<path d="M${pts(C.BASE).join(' L')} L${pts(Pm).reverse().join(' L')}Z" fill="${fillCol}"/>`;
    g += `<path d="${line(C.BASE)}" stroke="#ff5d5d" stroke-width="2.5" fill="none" stroke-dasharray="7 5" opacity="${ui.scn === 'bau' ? 1 : 0.6}"/>`;
    g += `<path d="${line(Pm)}" stroke="#3ddc97" stroke-width="3" fill="none" opacity="${ui.scn === 'mine' ? 1 : 0.55}"/>`;
    if (ui.scn === 'goal') {
      g += `<path d="${line(C.GOAL)}" stroke="#4cc9f0" stroke-width="3" fill="none"/>`;
    }
    g += `<text x="${x1 - 4}" y="${Y(C.BASE) - 8}" text-anchor="end" font-size="${fsB}" font-weight="700" fill="#ff5d5d">+${C.BASE}°C</text>`;
    if (Math.abs(C.BASE - Pm) > 0.2) {
      g += `<text x="${x1 - 4}" y="${Y(Pm) + 16}" text-anchor="end" font-size="${fsB}" font-weight="700" fill="#3ddc97">+${fmt(Pm, 2)}°C</text>`;
    }
    const P = activeProj(), T = tempAt(ui.year, P);
    g += `<line x1="${X(ui.year)}" x2="${X(ui.year)}" y1="${y1}" y2="${y0}" stroke="rgba(233,242,250,.45)" stroke-dasharray="3 3"/>`;
    g += `<circle cx="${X(ui.year)}" cy="${Y(T)}" r="7" fill="${tempColor(T)}" stroke="#fff" stroke-width="2"/>`;
    $('chart').innerHTML = g;
  }

  const DESC = {
    arctic: (v) => v >= 3 ? '해빙이 비교적 넓게 유지돼요. 북극곰이 물범을 사냥할 얼음판과 알베도 반사막이 지켜져요.'
      : v >= 1 ? '해빙이 빠르게 줄고 있어요. 북극곰은 더 먼 거리를 헤엄쳐야 하고 어두운 바다가 열을 흡수해요.'
        : '여름 북극 바다에 얼음이 거의 사라져요(Ice-free). 알베도 약화로 전 지구 온난화가 가속돼요.',
    antarctic: (v) => v < 3000 ? '남극 빙붕이 안정적이에요. 펭귄 번식지와 내륙 빙하의 버팀목이 유지돼요.'
      : v < 5000 ? '따뜻한 심층 해수가 빙붕 아래를 녹여 깊은 균열과 거대 빙산 붕괴가 잦아져요.'
        : '스웨이츠 빙붕 등 핵심 버팀목이 무너지며 내륙 빙하가 바다로 쏟아져 해수면이 급격히 올라요.',
    himalaya: (v) => v > 78 ? '만년설과 빙하가 안정적으로 유지되어 아시아 주요 강에 꾸준히 물을 공급해요.'
      : v > 45 ? '빙하가 후퇴하며 빙하호가 커져 빙하호 붕괴 홍수(GLOF) 위험이 급격히 높아져요.'
        : '빙하 대부분이 사라져 갠지스·인더스·브라마푸트라 강 유역 20억 명이 극심한 물 부족에 놓여요.',
    coast: (v) => v < 30 ? '해안 도시는 아직 버티고 있지만 태풍·만조 때 저지대 침수 주의가 필요해요.'
      : v < 60 ? '저지대 해안과 항구가 자주 침수되고, 염수 침입으로 지하수·농경지 피해가 커져요.'
        : '해안 대도시와 섬나라 저지대가 상시 침수 위험에 놓여 대규모 기후 이주가 발생해요.',
    wildfire: (v) => v < 28 ? '제트기류가 안정되어 숲과 하천 생태계가 건강하게 유지돼요.'
      : v < 55 ? '제트기류 약화로 열돔 폭염과 가뭄이 길어지며 대형 산불이 번지기 쉬운 환경이 돼요.'
        : '극한 폭염과 메마른 대지가 이어져 초대형 산불이 숲을 태우고 막대한 탄소를 다시 뿜어내요.',
    storm: (v) => v < 45 ? '해양 수온이 안정되어 산호초 생태계와 연안 날씨가 비교적 평온해요.'
      : v < 75 ? '뜨거워진 바다가 태풍을 키우고 극한 호우가 잦아지며 산호초 백화가 빠르게 퍼져요.'
        : '초강력 슈퍼 태풍과 기록적 폭우가 반복되고, 해양 산호초의 대부분이 하얗게 죽어가요.'
  };

  function renderSim() {
    const P = activeProj();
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
    Sc.wildfire.update($('scene-wildfire'), m.s, m);
    Sc.storm.update($('scene-storm'), m.s, m);
    apply3d(m.s);

    const set = (id, v, txt, col) => {
      $('m-' + id).textContent = txt;
      $('m-' + id).style.color = col;
      $('d-' + id).textContent = DESC[id](v);
    };
    set('arctic', m.arctic, fmt(m.arctic, 1), m.arctic < 1 ? '#ff5d5d' : m.arctic < 3 ? '#ffd166' : '#8fd6ff');
    set('antarctic', m.antarctic, Math.round(m.antarctic).toLocaleString(), m.antarctic > 5000 ? '#ff5d5d' : m.antarctic > 3000 ? '#ffd166' : '#8fd6ff');
    set('himalaya', m.himalaya, Math.round(m.himalaya) + '', m.himalaya < 45 ? '#ff5d5d' : m.himalaya < 78 ? '#ffd166' : '#8fd6ff');
    set('coast', m.slr, '+' + Math.round(m.slr), m.slr > 60 ? '#ff5d5d' : m.slr > 30 ? '#ffd166' : '#8fd6ff');
    set('wildfire', m.heatdays, m.heatdays + '', m.heatdays >= 55 ? '#ff5d5d' : m.heatdays >= 28 ? '#ffd166' : '#8fd6ff');
    set('storm', m.coral, m.coral + '', m.coral >= 75 ? '#ff5d5d' : m.coral >= 45 ? '#ffd166' : '#8fd6ff');

    // 도미노 상태 배지 갱신
    const db = $('domino-status');
    const [dTxt, dCol] = m.s < 0.15
      ? ['✓ 연쇄 위기 차단 · 회복 안정', '#3ddc97']
      : m.s < 0.45
        ? ['🟡 연쇄 피해 완화 중', '#ffd166']
        : m.s < 0.72
          ? ['🟠 연쇄 기상 이변 확대', '#ff9f43']
          : ['🔴 치명적 도미노 연쇄 위험', '#ff5d5d'];
    db.textContent = dTxt;
    db.style.background = dCol + '22';
    db.style.color = dCol;
    db.style.border = `1px solid ${dCol}66`;

    renderChart();
  }

  /* ---------- 3D 캡처 장면 (Tripo 3D 디오라마를 연도별 4단계로 캡처해 카드에 반영) ---------- */
  const IMG3D_VER = '20261202c';
  const SCENES_3D = ['arctic', 'antarctic', 'himalaya', 'coast', 'wildfire'];
  const LEVELS_3D = 4;
  ui.view3d = localStorage.getItem('cq-view3d') !== '0';
  const img3d = (k, i) => `img/3d/${k}-${i}.jpg?v=${IMG3D_VER}`;
  function init3dScenes() {
    SCENES_3D.forEach((k) => {
      const el = $('scene-' + k);
      if (!el || el.querySelector('.s3d')) return;
      const a = document.createElement('img'), b = document.createElement('img');
      a.className = 's3d s3d-a'; b.className = 's3d s3d-b';
      a.alt = ''; b.alt = ''; a.decoding = b.decoding = 'async';
      a.setAttribute('aria-hidden', 'true'); b.setAttribute('aria-hidden', 'true');
      el.prepend(b); el.prepend(a);
      const tag = document.createElement('span');
      tag.className = 's3d-badge'; tag.textContent = '🧊 3D';
      el.appendChild(tag);
      for (let i = 0; i < LEVELS_3D; i++) { const p = new Image(); p.src = img3d(k, i); }
    });
    const btn = $('view-mode');
    if (btn) btn.addEventListener('click', () => {
      ui.view3d = !ui.view3d;
      try { localStorage.setItem('cq-view3d', ui.view3d ? '1' : '0'); } catch (e) {}
      renderSim();
    });
  }
  function apply3d(s) {
    const pos = clamp(s) * (LEVELS_3D - 1);
    const lo = Math.floor(pos), hi = Math.min(LEVELS_3D - 1, lo + 1), frac = pos - lo;
    SCENES_3D.forEach((k) => {
      const el = $('scene-' + k);
      if (!el) return;
      el.classList.toggle('mode3d', ui.view3d);
      const a = el.querySelector('.s3d-a'), b = el.querySelector('.s3d-b');
      if (!a || !ui.view3d) return;
      const sa = img3d(k, lo), sb = img3d(k, hi);
      if (a.getAttribute('src') !== sa) a.setAttribute('src', sa);
      if (b.getAttribute('src') !== sb) b.setAttribute('src', sb);
      b.style.opacity = frac.toFixed(3);
    });
    const btn = $('view-mode');
    if (btn) {
      btn.textContent = ui.view3d ? '🎨 일러스트로 보기' : '🧊 3D 장면으로 보기';
      btn.setAttribute('aria-pressed', ui.view3d ? 'true' : 'false');
    }
  }

  function renderLiveImpact() {
    const P = proj();
    const drop = Math.max(0, C.BASE - P);
    const col = tempColor(P);
    $('li-now').textContent = '+' + fmt(P, 2) + '°C';
    $('li-now').style.color = col;
    $('li-diff').textContent = P <= 1.505
      ? '🎉 1.5°C 목표 달성! 기후 위기 해소'
      : drop > 0.005
        ? `↓ ${fmt(drop, 2)}°C 낮췄어요! (수행 완료 미션 ${passedIds().length}개)`
        : '다짐한 미션의 퀴즈를 통과해 지구를 식혀 보세요!';

    const m = metrics(2100, P);
    const items = [
      ['❄️ 북극', m.arctic < 1 ? '위험' : m.arctic < 3 ? '회복중' : '안정', m.arctic < 1 ? '#ff5d5d' : m.arctic < 3 ? '#ffd166' : '#3ddc97'],
      ['🧊 남극', m.antarctic > 5000 ? '위험' : m.antarctic > 3000 ? '회복중' : '안정', m.antarctic > 5000 ? '#ff5d5d' : m.antarctic > 3000 ? '#ffd166' : '#3ddc97'],
      ['🏔️ 히말라야', m.himalaya < 45 ? '위험' : m.himalaya < 78 ? '회복중' : '안정', m.himalaya < 45 ? '#ff5d5d' : m.himalaya < 78 ? '#ffd166' : '#3ddc97'],
      ['🔥 폭염·산불', m.heatdays >= 55 ? '위험' : m.heatdays >= 28 ? '회복중' : '안정', m.heatdays >= 55 ? '#ff5d5d' : m.heatdays >= 28 ? '#ffd166' : '#3ddc97'],
      ['🌀 태풍·산호', m.coral >= 75 ? '위험' : m.coral >= 45 ? '회복중' : '안정', m.coral >= 75 ? '#ff5d5d' : m.coral >= 45 ? '#ffd166' : '#3ddc97']
    ];
    $('li-pills').innerHTML = items.map(([k, st, c]) =>
      `<span class="li-pill" style="border-color:${c}55;color:${c}">${k} ${st}</span>`).join('');
  }

  function renderMissions() {
    renderLiveImpact();

    const tabs = $('cat-tabs');
    if (!tabs.children.length) {
      tabs.innerHTML = MISSION_CATS.map((c) =>
        `<button type="button" class="cat-tab ${c.id === ui.cat ? 'active' : ''}" data-cat="${c.id}" role="tab" aria-selected="${c.id === ui.cat}">${c.label}</button>`).join('');
      tabs.addEventListener('click', (e) => {
        const b = e.target.closest('.cat-tab');
        if (!b) return;
        ui.cat = b.dataset.cat;
        tabs.querySelectorAll('.cat-tab').forEach((el) => {
          const on = el.dataset.cat === ui.cat;
          el.classList.toggle('active', on);
          el.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        renderMissionCards();
      });
    }
    renderStepper();
    renderMissionCards();
    renderPlan();
    renderMissionQuiz();
  }

  function setStatus(id, txt, kind) {
    const el = $(id);
    el.textContent = txt;
    el.className = 'qstatus ' + (kind || '');
  }

  function renderStepper() {
    const cur = curStep();
    const done = [S.pledge.signed, S.planned, allPassed(), !!S.cert];
    document.querySelectorAll('#stepper a').forEach((a) => {
      const n = +a.dataset.step;
      a.classList.toggle('done', done[n - 1]);
      a.classList.toggle('cur', n === cur && !done[n - 1]);
      a.classList.toggle('locked', n > cur);
      if (n === cur) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current');
    });
    setStatus('s1-status', S.pledge.signed ? '✓ 다짐 완료' : '진행 중', S.pledge.signed ? 'done' : 'cur');
    setStatus('s2-status', S.planned ? '✓ 계획 확정' : S.pledge.signed ? '진행 중' : '잠김', S.planned ? 'done' : S.pledge.signed ? 'cur' : 'lock');
    const np = S.picks.filter((id) => S.passed[id]).length;
    setStatus('s3-status', allPassed() ? '✓ 모든 미션 수행' : S.planned ? `${np}/${S.picks.length} 수행` : '잠김', allPassed() ? 'done' : S.planned ? 'cur' : 'lock');
    setStatus('s4-status', S.cert ? '✓ 발급 완료' : allPassed() ? '발급 가능' : '잠김', S.cert ? 'done' : allPassed() ? 'cur' : 'lock');
    $('step1').classList.toggle('is-done', S.pledge.signed);
    $('plan').classList.toggle('locked', !S.pledge.signed);
    $('mission-quiz').classList.toggle('locked', !S.planned);
    $('step4').classList.toggle('locked', !allPassed());
    $('s2-lock').hidden = S.pledge.signed;
    $('s3-lock').hidden = S.planned;
    $('pledge-submit').textContent = S.pledge.signed ? '✍️ 다짐 업데이트하기' : '✍️ 다짐하고 실행 방법 보기 →';
    $('pledge-bonus-note').innerHTML = S.pledge.signed
      ? '✅ 다짐 완료! 미션을 더 추가하면 STEP 2·3에서 계획과 퀴즈를 이어서 진행해요.'
      : `첫 다짐을 완료하면 <b>+${C.PLEDGE_PT}P</b>와 <b>✍️ 기후 서약가</b> 배지를 받아요!`;
  }

  function renderMissionCards() {
    const grid = $('mission-grid');
    const list = ui.cat === 'all' ? MISSIONS : MISSIONS.filter((m) => m.cat === ui.cat);
    grid.innerHTML = list.map((m) => {
      const on = S.picks.includes(m.id), ok = !!S.passed[m.id];
      return `
      <button type="button" class="mission ${ok ? 'passed' : ''}" data-id="${m.id}" aria-pressed="${on ? 'true' : 'false'}">
        <span class="mi" aria-hidden="true">${m.icon}</span>
        <span class="mt">${m.title}</span>
        <span class="md">${m.desc}</span>
        <span class="mk">CO₂ −${m.kg}kg / 1회<span class="cnt">${ok ? '✅ 수행 완료' : on ? '✍️ 다짐함' : '다짐하기'}</span></span>
        <span class="check" aria-hidden="true">✓</span>
      </button>`;
    }).join('');
    const n = S.picks.length;
    const pc = $('pick-count');
    pc.textContent = n >= MIN_PICKS ? `${n}개 선택 ✓` : `${n}개 선택 (${MIN_PICKS}개 이상)`;
    pc.classList.toggle('ok', n >= MIN_PICKS);
  }

  function renderPlan() {
    const grid = $('plan-grid');
    if (!S.pledge.signed) { grid.innerHTML = ''; $('s2-actions').hidden = true; return; }
    $('s2-actions').hidden = false;
    grid.innerHTML = S.picks.map((id) => {
      const m = mById(id), p = planOf(id);
      return `
      <article class="plan-card ${S.passed[id] ? 'passed' : ''}" data-id="${id}">
        <div class="pc-head"><span class="pc-icon" aria-hidden="true">${m.icon}</span><b>${m.title}</b>${S.passed[id] ? '<span class="pc-tag">✅ 수행 완료</span>' : ''}</div>
        <p class="pc-why">💡 왜? ${m.desc}</p>
        <div class="pc-how-t">🛠️ 이렇게 실행해요</div>
        <ol class="pc-how">${m.how.map((h) => `<li>${h}</li>`).join('')}</ol>
        <div class="pc-sel">
          <label>얼마나 자주?
            <select data-k="freq" data-id="${id}">${PLAN_FREQ.map((f) => `<option value="${f.id}" ${f.id === p.freq ? 'selected' : ''}>${f.label}</option>`).join('')}</select>
          </label>
          <label>어디에서?
            <select data-k="where" data-id="${id}">${PLAN_WHERE.map((w) => `<option ${w === p.where ? 'selected' : ''}>${w}</option>`).join('')}</select>
          </label>
        </div>
        <div class="pc-kg">1년 동안 지키면 CO₂ 약 <b>${fmt(yearKg(id), 0)}kg</b> 절감 · 소나무 ${fmt(yearKg(id) / C.TREE_KG, 0)}그루 효과</div>
      </article>`;
    }).join('');
    const sum = S.picks.reduce((a, id) => a + yearKg(id), 0);
    $('plan-total').innerHTML = `계획대로 1년 실천하면 CO₂ <b>${fmt(sum, 0)}kg</b> 절감 · 2100년 지구 온도 약 <b>−${fmt(sum * C.FACTOR, 2)}°C</b>`;
    $('plan-submit').textContent = S.planned ? '🗺️ 계획 업데이트하기' : '🗺️ 실행 계획 확정하고 미션 퀴즈 풀기 →';
  }

  function renderMissionQuiz() {
    const list = $('mq-list'), box = $('mq-box');
    if (!S.planned) { list.innerHTML = ''; box.innerHTML = ''; $('mq-layout').hidden = true; return; }
    $('mq-layout').hidden = false;
    if (!ui.mqId || !S.picks.includes(ui.mqId)) selectMq(S.picks.find((id) => !S.passed[id]) || S.picks[0], false);
    list.innerHTML = S.picks.map((id) => {
      const m = mById(id), ok = !!S.passed[id];
      return `<button type="button" class="mq-item ${ok ? 'ok' : ''} ${id === ui.mqId ? 'cur' : ''}" data-id="${id}" role="tab" aria-selected="${id === ui.mqId}">
        <span aria-hidden="true">${m.icon}</span><span class="mq-t">${m.title}</span><span class="mq-s">${ok ? '✅ 통과' : (S.tries[id] ? '재도전' : '도전')}</span></button>`;
    }).join('');

    const m = mById(ui.mqId);
    if (!m) { box.innerHTML = ''; return; }
    const total = m.quiz.length;
    if (ui.mqDone) {
      const pass = ui.mqOk === total;
      const nextId = S.picks.find((id) => !S.passed[id]);
      box.innerHTML = `<div class="quiz-done">
        <div class="big">${pass ? '✅' : '🔁'}</div>
        <h3>${pass ? `${m.icon} ${m.title} — 미션 수행 완료!` : `${total}문제 중 ${ui.mqOk}문제 정답`}</h3>
        <p class="muted">${pass
          ? `계획: <b>${freqOf(m.id).label} · ${planOf(m.id).where}</b> · 1년 CO₂ −${fmt(yearKg(m.id), 0)}kg 효과가 지구 온도에 반영됐어요.`
          : '아래 실행 방법을 다시 읽고 재도전해 보세요. 모두 맞히면 미션 수행 완료!'}</p>
        ${pass ? '' : `<ol class="pc-how mq-hint">${m.how.map((h) => `<li>${h}</li>`).join('')}</ol>`}
        <div class="quiz-actions" style="justify-content:center">
          ${pass ? '' : '<button type="button" class="btn primary" id="mq-retry">↺ 다시 도전</button>'}
          ${pass && nextId ? `<button type="button" class="btn primary" id="mq-next-mission">다음 미션: ${mById(nextId).icon} ${mById(nextId).title} →</button>` : ''}
          ${pass && !nextId ? '<a href="#campaign" class="btn primary">📜 인증서 발급하러 가기 →</a>' : ''}
        </div>
      </div>`;
      const r = $('mq-retry'); if (r) r.onclick = () => selectMq(m.id);
      const nm = $('mq-next-mission'); if (nm) nm.onclick = () => selectMq(nextId);
      return;
    }
    const q = m.quiz[ui.mqIdx];
    const answered = ui.mqPicked !== null;
    const dots = m.quiz.map((_, i) => `<i class="${i < ui.mqIdx ? 'ok' : ''} ${i === ui.mqIdx ? 'cur' : ''}"></i>`).join('');
    box.innerHTML = `
      <div class="quiz-top"><span>${m.icon} <b>${m.title}</b> · 문제 ${ui.mqIdx + 1} / ${total}${S.passed[m.id] ? ' · ✅ 이미 통과 (복습)' : ''}</span><span class="quiz-dots">${dots}</span></div>
      <h3>${q.q}</h3>
      <div class="opts">${q.opts.map((o, i) => {
        let cls = 'opt';
        if (answered && i === q.a) cls += ' correct';
        else if (answered && i === ui.mqPicked) cls += ' wrong';
        return `<button type="button" class="${cls}" data-i="${i}" ${answered ? 'disabled' : ''}>${String.fromCharCode(65 + i)}. ${o}</button>`;
      }).join('')}</div>
      ${answered ? `<div class="explain"><b>${ui.mqPicked === q.a ? '⭕ 정답이에요!' : '❌ 아쉬워요.'}</b> ${q.ex}</div>
        <div class="quiz-actions"><button type="button" class="btn primary" id="mq-next">${ui.mqIdx + 1 < total ? '다음 문제 →' : '결과 확인'}</button></div>` : ''}`;
    box.querySelectorAll('.opt').forEach((b) => { b.onclick = () => answerMq(+b.dataset.i); });
    const nx = $('mq-next'); if (nx) nx.onclick = nextMq;
  }

  /* ---------- 다짐 UI & 인증서 캔버스 ---------- */
  function initPledgeUI() {
    const presets = $('pledge-presets');
    presets.innerHTML = PLEDGE_PRESETS.map((txt) => `<button type="button" class="preset-chip">${txt}</button>`).join('');
    presets.addEventListener('click', (e) => {
      const b = e.target.closest('.preset-chip');
      if (b) $('pledge-text').value = b.textContent;
    });
    if (S.pledge.name) $('pledge-name').value = S.pledge.name;
    if (S.pledge.text) $('pledge-text').value = S.pledge.text;

    $('pledge-form').addEventListener('submit', (e) => { e.preventDefault(); submitPledge(); });
    $('pledge-submit').addEventListener('click', submitPledge);
    $('plan-submit').addEventListener('click', submitPlan);
    $('plan-grid').addEventListener('change', (e) => {
      const sel = e.target.closest('select');
      if (!sel) return;
      const id = sel.dataset.id;
      const prev = points();
      S.plan[id] = Object.assign({}, planOf(id), { [sel.dataset.k]: sel.value });
      afterChange(prev);
    });
    $('mq-list').addEventListener('click', (e) => {
      const b = e.target.closest('.mq-item');
      if (b) selectMq(b.dataset.id);
    });

    $('cert-issue').addEventListener('click', issueCert);
    $('cert-download').addEventListener('click', () => {
      if (!S.cert) { toast('📜 먼저 인증서를 발급받아 주세요', 'bad'); return; }
      renderCertificate();
      const a = document.createElement('a');
      a.download = `1.5도-퀘스트-실천인증서-${S.pledge.name || '지구지킴이'}.png`;
      a.href = $('cert-canvas').toDataURL('image/png');
      a.click();
      toast('📥 실천 인증서 이미지를 저장했어요!', 'good');
    });
    $('cert-share').addEventListener('click', share);
    $('cert-canvas').addEventListener('click', () => {
      renderCertificate();
      const src = $('cert-canvas').toDataURL('image/png');
      openModal('📜', '인증서 크게 보기',
        `<div class="cert-zoom"><img src="${src}" alt="1.5°C 퀘스트 실천 인증서" /></div>
         <p class="muted small cert-zoom-hint">휴대폰에서는 좌우로 밀어서 보거나 가로 화면으로 돌려 보세요.</p>`,
        [['닫기', 'ghost', closeModal]]);
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function renderCertificate() {
    const cv = $('cert-canvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const P = proj(), pts = points(), L = LEVELS[levelIdx(pts)];
    const issued = !!S.cert;
    const name = S.pledge.name || '지구 지킴이';
    const text = S.pledge.text || '작은 실천을 모아 2100년 지구의 열을 1.5°C로 되돌리겠습니다.';
    const col = tempColor(P);
    ctx.save();
    ctx.clearRect(0, 0, W, H);

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#071626');
    bg.addColorStop(0.55, '#0c243d');
    bg.addColorStop(1, '#082524');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.84, H * 0.18, 10, W * 0.84, H * 0.18, 320);
    glow.addColorStop(0, 'rgba(61,220,151,0.22)');
    glow.addColorStop(1, 'rgba(61,220,151,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    roundRect(ctx, 22, 22, W - 44, H - 44, 24);
    ctx.strokeStyle = issued ? 'rgba(255, 209, 102, 0.7)' : 'rgba(76, 201, 240, 0.35)';
    ctx.lineWidth = issued ? 3 : 2;
    ctx.stroke();
    roundRect(ctx, 32, 32, W - 64, H - 64, 18);
    ctx.strokeStyle = 'rgba(148,190,230,0.15)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#4cc9f0';
    ctx.font = '700 17px "Noto Sans KR", sans-serif';
    ctx.fillText('🌏  1.5°C 퀘스트 · 기후위기 극복 실천 캠페인', 54, 72);
    ctx.fillStyle = '#9bb2c8';
    ctx.font = '500 15px "Noto Sans KR", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(issued ? `제 ${S.cert.no} 호` : '발급 전 미리보기', W - 54, 72);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#ffd166';
    ctx.font = '900 34px "Noto Sans KR", sans-serif';
    ctx.fillText('기후 실천 미션 인증서', 54, 122);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 40px "Noto Sans KR", sans-serif';
    ctx.fillText(name, 54, 180);
    const nw = ctx.measureText(name).width;
    ctx.fillStyle = '#3ddc97';
    ctx.font = '700 18px "Noto Sans KR", sans-serif';
    ctx.fillText(`${L.icon} ${L.name} · ${pts.toLocaleString()}P · 배지 ${S.badges.length}/${BADGES.length}`, 54 + nw + 18, 178);

    // 다짐
    roundRect(ctx, 54, 202, W - 108, 70, 14);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148,190,230,0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#9bb2c8';
    ctx.font = '700 13px "Noto Sans KR", sans-serif';
    ctx.fillText('나의 기후 실천 다짐', 72, 226);
    ctx.fillStyle = '#e9f2fa';
    ctx.font = '700 21px "Noto Sans KR", sans-serif';
    ctx.fillText(`“${text}”`, 72, 257, W - 144);

    // 수행 완료 미션 목록
    ctx.fillStyle = '#9bb2c8';
    ctx.font = '700 13px "Noto Sans KR", sans-serif';
    ctx.fillText('퀴즈로 수행을 인증한 실천 미션과 나의 실행 계획', 54, 302);
    const done = S.picks.filter((id) => S.passed[id]);
    const show = done.slice(0, 6);
    const colW = (W - 108 - 16) / 2;
    show.forEach((id, i) => {
      const m = mById(id), x = 54 + (i % 2) * (colW + 16), y = 314 + Math.floor(i / 2) * 40;
      roundRect(ctx, x, y, colW, 32, 10);
      ctx.fillStyle = 'rgba(61,220,151,0.10)';
      ctx.fill();
      ctx.fillStyle = '#e9f2fa';
      ctx.font = '700 15px "Noto Sans KR", sans-serif';
      ctx.fillText(`✅ ${m.icon} ${m.title}`, x + 12, y + 22, colW - 150);
      ctx.fillStyle = '#8be0a4';
      ctx.font = '500 13px "Noto Sans KR", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${freqOf(id).label} · ${planOf(id).where}`, x + colW - 12, y + 21);
      ctx.textAlign = 'left';
    });
    if (!show.length) {
      ctx.fillStyle = '#6f87a0';
      ctx.font = '500 15px "Noto Sans KR", sans-serif';
      ctx.fillText('아직 수행 완료한 미션이 없어요. STEP 3 미션 퀴즈를 통과해 보세요!', 54, 338);
    }
    if (done.length > 6) {
      ctx.fillStyle = '#9bb2c8';
      ctx.font = '500 13px "Noto Sans KR", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`외 ${done.length - 6}개 미션`, W - 54, 302);
      ctx.textAlign = 'left';
    }

    const cards = [
      ['2100년 지구 온도 변화', `+4.40°C → +${fmt(P, 2)}°C`, col],
      ['1년 실천 시 CO₂ 절감', `${fmt(totalKg(), 0)}kg (소나무 ${fmt(totalKg() / C.TREE_KG, 0)}그루)`, '#3ddc97'],
      ['미션 수행 인증', `${done.length}/${Math.max(S.picks.length, MIN_PICKS)}개 통과`, '#4cc9f0']
    ];
    const cw = (W - 108 - 32) / 3;
    cards.forEach(([k, v, c], idx) => {
      const cx = 54 + idx * (cw + 16);
      roundRect(ctx, cx, 442, cw, 80, 14);
      ctx.fillStyle = 'rgba(6, 18, 32, 0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148,190,230,0.22)';
      ctx.stroke();
      ctx.fillStyle = '#9bb2c8';
      ctx.font = '600 14px "Noto Sans KR", sans-serif';
      ctx.fillText(k, cx + 16, 468);
      ctx.fillStyle = c;
      ctx.font = '900 20px "Noto Sans KR", sans-serif';
      ctx.fillText(v, cx + 16, 504, cw - 30);
    });

    ctx.fillStyle = '#9bb2c8';
    ctx.font = '500 14px "Noto Sans KR", sans-serif';
    ctx.fillText(issued ? `위 사람은 기후 실천을 다짐하고 실행 방법을 익혀 미션 퀴즈를 모두 통과하였기에 이 인증서를 드립니다.  발급일 ${S.cert.date}` : '다짐한 미션의 퀴즈를 모두 통과하면 발급 번호와 발급일이 새겨진 인증서가 완성돼요.', 54, 556, W - 108);

    if (issued) {
      // 인증 도장
      ctx.save();
      ctx.translate(W - 120, 140);
      ctx.rotate(-0.18);
      ctx.strokeStyle = 'rgba(255, 93, 93, 0.85)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, 54, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, 46, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255, 93, 93, 0.9)';
      ctx.textAlign = 'center';
      ctx.font = '900 22px "Noto Sans KR", sans-serif';
      ctx.fillText('인증', 0, -2);
      ctx.font = '700 12px "Noto Sans KR", sans-serif';
      ctx.fillText('1.5°C 퀘스트', 0, 20);
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(W / 2, H / 2 + 10);
      ctx.rotate(-0.12);
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.font = '900 84px "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('미리보기', 0, 0);
      ctx.restore();
    }
    ctx.restore();

    // 안내/버튼 상태
    const ap = allPassed();
    $('cert-issue').disabled = !ap;
    $('cert-issue').textContent = S.cert ? '📜 최신 기록으로 다시 발급' : '📜 인증서 발급하기';
    $('cert-download').disabled = !S.cert;
    $('cert-guide').innerHTML = S.cert
      ? `✅ <b>${S.cert.date}</b>에 인증서(제 ${S.cert.no} 호)가 발급됐어요. PNG로 저장해 학급 게시판이나 가족에게 공유해 보세요.`
      : ap
        ? '🎉 다짐한 미션을 모두 수행했어요! <b>인증서 발급하기</b>를 눌러 나만의 인증서를 받으세요.'
        : `다짐한 미션의 퀴즈를 모두 통과하면 인증서를 발급받을 수 있어요. (현재 ${S.picks.filter((id) => S.passed[id]).length}/${Math.max(S.picks.length, MIN_PICKS)}개 수행)`;
  }

  /* ---------- 퀴즈 ---------- */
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
    box.querySelectorAll('.opt').forEach((b) => { b.onclick = () => answerQuiz(q, +b.dataset.i); });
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

  /* ---------- 배지 & 히스토리 ---------- */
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

    const hbox = $('history-box');
    const done = passedIds();
    if (done.length) {
      hbox.hidden = false;
      $('history-list').innerHTML = done.map((id) => {
        const m = mById(id);
        return `<span class="hist-chip good"><b>${m.icon} ${m.title}</b> · ${S.passed[id]} 수행 · ${freqOf(id).label} 계획</span>`;
      }).join('') + (S.cert ? `<span class="hist-chip good"><b>📜 인증서 발급</b> · ${S.cert.date} · 제 ${S.cert.no} 호</span>` : '');
    } else {
      hbox.hidden = true;
    }
  }

  function render() {
    renderHero();
    renderSim();
    renderMissions();
    renderCertificate();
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
      `<p>다짐한 실천을 1년 동안 지키면 CO₂ <b>${fmt(totalKg(), 0)}kg</b>을 줄일 수 있어요.</p>
       <p>북극곰의 얼음판, 남극의 빙붕, 히말라야의 만년설, 건강한 산림과 산호초를 지켜냈어요!</p>
       <p class="muted small">시뮬레이터에서 '실천 없음(+4.4°C)'과 비교하고, 실천 인증서를 저장해 공유해 보세요.</p>`,
      [
        ['시뮬레이터에서 확인', 'primary', () => { closeModal(); ui.scn = 'mine'; syncSeg(); location.hash = '#sim'; }],
        ['인증서 받으러 가기', 'ghost', () => { closeModal(); location.hash = '#campaign'; }]
      ]);
  }

  async function share() {
    const P = proj();
    const text = `🌏 1.5°C 퀘스트 — 나는 실천 미션 ${passedIds().length}개를 다짐하고 퀴즈로 수행을 인증했어요! 1년 동안 지키면 CO₂ ${fmt(totalKg(), 0)}kg을 줄여 2100년 예측 지구 온도를 +${C.BASE}°C에서 +${fmt(P, 2)}°C로 낮출 수 있어요. 함께해요:`;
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

  $('mission-grid').addEventListener('click', (e) => {
    const b = e.target.closest('.mission');
    if (b) togglePick(b.dataset.id, b);
  });

  let raf = null;
  function stopPlay() { ui.playing = false; cancelAnimationFrame(raf); $('play').textContent = '▶ 재생'; }
  $('play').addEventListener('click', () => {
    if (ui.playing) return stopPlay();
    ui.playing = true; $('play').textContent = '⏸ 정지';
    let y = ui.year >= C.Y1 ? C.Y0 : ui.year, last = performance.now();
    const step = (now) => {
      if (!ui.playing) return;
      y = Math.min(C.Y1, y + (now - last) / 1000 * 12);
      last = now;
      ui.year = Math.round(y);
      renderSim();
      if (y < C.Y1) raf = requestAnimationFrame(step); else stopPlay();
    };
    renderSim();
    raf = requestAnimationFrame(step);
  });

  $('share-btn').addEventListener('click', share);
  $('reset-btn').addEventListener('click', () => {
    openModal('↺', '처음부터 다시 시작할까요?', '<p>포인트, 배지, 다짐·실행 계획, 미션 수행 기록, 인증서가 모두 초기화돼요.</p>',
      [['취소', 'ghost', closeModal], ['초기화', 'primary', () => {
        S = fresh(); save();
        $('pledge-name').value = '';
        $('pledge-text').value = '';
        ui.quizIdx = null; ui.quizPicked = null; ui.mqId = null; ui.mqDone = false;
        closeModal(); render(); toast('새로운 퀘스트를 시작해요 🌱');
      }]]);
  });

  /* ---------- 시작 ---------- */
  window.Scenes.arctic.init($('scene-arctic'));
  window.Scenes.antarctic.init($('scene-antarctic'));
  window.Scenes.himalaya.init($('scene-himalaya'));
  window.Scenes.coast.init($('scene-coast'));
  window.Scenes.wildfire.init($('scene-wildfire'));
  window.Scenes.storm.init($('scene-storm'));
  init3dScenes();
  initPledgeUI();
  render();
  // 화면 크기·방향이 바뀌면 차트 글자 크기를 다시 계산
  let rzT = null;
  window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(renderChart, 150); });
  window.addEventListener('load', renderChart);
  void lerp;
})();
