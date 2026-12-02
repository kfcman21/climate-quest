/* 1.5°C 퀘스트 — 게임 상태, 기후 모델, 6대 자연 현상, 캠페인 서약 & 인증서 */
(function () {
  const { clamp, lerp, mix } = window.Scenes;
  const MISSIONS = window.MISSIONS;
  const MISSION_CATS = window.MISSION_CATS;
  const LEVELS = window.LEVELS;
  const QUIZ = window.QUIZ;
  const PLEDGE_PRESETS = window.PLEDGE_PRESETS;

  /* ---------- 모델 상수 ---------- */
  const C = {
    BASE: 4.4,      // 실천 없음 시 2100년 예측 상승 (고배출 SSP5-8.5 수준)
    GOAL: 1.5,      // 파리협정 목표
    NOW: 1.4,       // 2026년 장기 평균 상승 추정
    Y0: 2026, Y1: 2100,
    FACTOR: 0.09,   // 1kg 절감 → 2100년 예측 −0.09°C (전 세계 동참 캠페인 환산)
    PENALTY: 0.08,  // 실천 없이 하루를 마치면 +0.08°C
    MAX: 5.0,
    QUIZ_KG: 1.0, QUIZ_PT: 30,
    PLEDGE_KG: 1.5, PLEDGE_PT: 50,
    TREE_KG: 6.6    // 소나무 1그루 연간 CO₂ 흡수량 (국립산림과학원, 약 6.6kg)
  };
  const KEY = 'climate-quest-v2';

  /* ---------- 상태 ---------- */
  const fresh = () => ({
    saved: 0,
    quizKg: 0,
    pledgeKg: 0,
    penalty: 0,
    day: 1,
    streak: 0,
    today: {},
    counts: {},
    quiz: {},
    quizGranted: {},
    badges: [],
    goalShown: false,
    pledge: { name: '', text: '', signed: false },
    history: []
  });

  function load() {
    try {
      const raw = localStorage.getItem(KEY) || localStorage.getItem('climate-quest-v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        const st = Object.assign(fresh(), parsed);
        st.pledge = Object.assign(fresh().pledge, parsed.pledge || {});
        if (!Array.isArray(st.history)) st.history = [];
        return st;
      }
    } catch (e) {}
    return fresh();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  let S = load();
  const ui = { scn: 'mine', year: 2100, playing: false, cat: 'all', quizIdx: null, quizPicked: null };

  const totalKg = () => S.saved + S.quizKg + S.pledgeKg;
  const proj = () => clamp(C.BASE + S.penalty - totalKg() * C.FACTOR, C.GOAL, C.MAX);
  const points = () =>
    Math.round(S.saved * 12) +
    Object.keys(S.quizGranted).length * C.QUIZ_PT +
    (S.pledge.signed ? C.PLEDGE_PT : 0);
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
    { id: 'first', icon: '🌱', name: '첫 걸음', desc: '첫 실천 미션 완료', test: () => S.saved > 0 },
    { id: 'pledge', icon: '✍️', name: '기후 서약가', desc: '나의 기후 실천 서약 완료', test: () => S.pledge.signed },
    { id: 'fullday', icon: '🌟', name: '알찬 하루', desc: '하루에 미션 6개 이상 완료', test: () => Object.keys(S.today).length >= 6 },
    { id: 'streak3', icon: '🔥', name: '3일 연속', desc: '3일 연속 하루 미션 3개 이상', test: () => S.streak >= 3 },
    { id: 'streak7', icon: '🏅', name: '일주일 챌린지', desc: '7일 연속 하루 미션 3개 이상', test: () => S.streak >= 7 },
    { id: 'transit', icon: '🚌', name: '대중교통 마스터', desc: '대중교통·자전거 이용 3회', test: () => (S.counts.transit || 0) >= 3 },
    { id: 'veggie', icon: '🥦', name: '채식 챌린저', desc: '고기 없는 한 끼 3회', test: () => (S.counts.veggie || 0) >= 3 },
    { id: 'spreader', icon: '📢', name: '캠페인 확산가', desc: '기후 소식 공유·플로깅 합산 3회', test: () => ((S.counts.share || 0) + (S.counts.plogging || 0)) >= 3 },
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

  function toggleMission(id, btn) {
    const m = MISSIONS.find((x) => x.id === id);
    if (!m) return;
    const prev = points();
    if (S.today[id]) {
      delete S.today[id];
      S.saved = Math.max(0, S.saved - m.kg);
      S.counts[id] = Math.max(0, (S.counts[id] || 1) - 1);
    } else {
      S.today[id] = true;
      S.saved += m.kg;
      S.counts[id] = (S.counts[id] || 0) + 1;
      toast(`${m.icon} ${m.title} · CO₂ −${m.kg}kg · 지구 온도 −${fmt(m.kg * C.FACTOR, 2)}°C`, 'good');
      if (btn) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
    }
    S.saved = Math.round(S.saved * 100) / 100;
    afterChange(prev);
  }

  function endDay() {
    const ids = Object.keys(S.today);
    const n = ids.length;
    const todayKg = ids.reduce((a, id) => {
      const m = MISSIONS.find((x) => x.id === id);
      return a + (m ? m.kg : 0);
    }, 0);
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

    S.history.unshift({ day: S.day, cnt: n, kg: Math.round(todayKg * 10) / 10, temp: Math.round(proj() * 100) / 100 });
    if (S.history.length > 10) S.history.length = 10;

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
    $('st-streak').textContent = S.streak;
    $('st-tree').textContent = fmt(totalKg() / C.TREE_KG, 1);
  }

  function activeProj() {
    if (ui.scn === 'bau') return C.BASE;
    if (ui.scn === 'goal') return C.GOAL;
    return proj();
  }

  function renderChart() {
    const x0 = 44, x1 = 624, y0 = 196, y1 = 14, tMin = 1, tMax = 5;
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
    const pts = (P) => { const a = []; for (let y = C.Y0; y <= C.Y1; y += 2) a.push(X(y).toFixed(1) + ',' + Y(tempAt(y, P)).toFixed(1)); return a; };
    const fillCol = Pm <= C.BASE ? 'rgba(61,220,151,.12)' : 'rgba(255,93,93,.12)';
    g += `<path d="M${pts(C.BASE).join(' L')} L${pts(Pm).reverse().join(' L')}Z" fill="${fillCol}"/>`;
    g += `<path d="${line(C.BASE)}" stroke="#ff5d5d" stroke-width="2.5" fill="none" stroke-dasharray="7 5" opacity="${ui.scn === 'bau' ? 1 : 0.6}"/>`;
    g += `<path d="${line(Pm)}" stroke="#3ddc97" stroke-width="3" fill="none" opacity="${ui.scn === 'mine' ? 1 : 0.55}"/>`;
    if (ui.scn === 'goal') {
      g += `<path d="${line(C.GOAL)}" stroke="#4cc9f0" stroke-width="3" fill="none"/>`;
    }
    g += `<text x="${x1 - 4}" y="${Y(C.BASE) - 8}" text-anchor="end" font-size="12" font-weight="700" fill="#ff5d5d">+${C.BASE}°C</text>`;
    if (Math.abs(C.BASE - Pm) > 0.2) {
      g += `<text x="${x1 - 4}" y="${Y(Pm) + 16}" text-anchor="end" font-size="12" font-weight="700" fill="#3ddc97">+${fmt(Pm, 2)}°C</text>`;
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

  function renderLiveImpact() {
    const P = proj();
    const drop = Math.max(0, C.BASE - P);
    const col = tempColor(P);
    $('li-now').textContent = '+' + fmt(P, 2) + '°C';
    $('li-now').style.color = col;
    $('li-diff').textContent = P <= 1.505
      ? '🎉 1.5°C 목표 달성! 기후 위기 해소'
      : drop > 0.005
        ? `↓ ${fmt(drop, 2)}°C 낮췄어요!`
        : '아래 미션을 눌러 지구를 식혀 보세요!';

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

    renderMissionCards();

    const todayKg = Object.keys(S.today).reduce((a, id) => {
      const m = MISSIONS.find((x) => x.id === id);
      return a + (m ? m.kg : 0);
    }, 0);
    $('day-num').textContent = S.day;
    $('streak').textContent = S.streak;
    $('today-kg').textContent = fmt(todayKg, 1);
    $('today-cnt').textContent = Object.keys(S.today).length;
    $('mission-total').textContent = MISSIONS.length;
  }

  function renderMissionCards() {
    const grid = $('mission-grid');
    const list = ui.cat === 'all' ? MISSIONS : MISSIONS.filter((m) => m.cat === ui.cat);
    grid.innerHTML = list.map((m) => `
      <button type="button" class="mission" data-id="${m.id}" aria-pressed="${S.today[m.id] ? 'true' : 'false'}">
        <span class="mi" aria-hidden="true">${m.icon}</span>
        <span class="mt">${m.title}</span>
        <span class="md">${m.desc}</span>
        <span class="mk">CO₂ −${m.kg}kg<span class="cnt">누적 ${S.counts[m.id] || 0}회</span></span>
        <span class="check" aria-hidden="true">✓</span>
      </button>`).join('');
  }

  /* ---------- 캠페인 서약 & 인증서 캔버스 ---------- */
  function initPledgeUI() {
    const presets = $('pledge-presets');
    presets.innerHTML = PLEDGE_PRESETS.map((txt) => `<button type="button" class="preset-chip">${txt}</button>`).join('');
    presets.addEventListener('click', (e) => {
      const b = e.target.closest('.preset-chip');
      if (b) $('pledge-text').value = b.textContent;
    });

    if (S.pledge.name) $('pledge-name').value = S.pledge.name;
    if (S.pledge.text) $('pledge-text').value = S.pledge.text;

    $('pledge-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('pledge-name').value.trim() || '지구 지킴이';
      const text = $('pledge-text').value.trim() || PLEDGE_PRESETS[0];
      const firstSign = !S.pledge.signed;
      const prev = points();
      S.pledge = { name, text, signed: true };
      if (firstSign) {
        S.pledgeKg = C.PLEDGE_KG;
        toast(`✍️ 기후 서약 완료! +${C.PLEDGE_PT}P · CO₂ −${C.PLEDGE_KG}kg`, 'gold');
        confetti();
      } else {
        toast('✍️ 실천 서약과 인증서를 업데이트했어요!', 'good');
      }
      afterChange(prev);
    });

    $('cert-download').addEventListener('click', () => {
      renderCertificate();
      const a = document.createElement('a');
      a.download = `1.5도-퀘스트-실천인증서-${S.pledge.name || '지구지킴이'}.png`;
      a.href = $('cert-canvas').toDataURL('image/png');
      a.click();
      toast('📥 실천 인증서 이미지를 저장했어요!', 'good');
    });

    $('cert-share').addEventListener('click', share);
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
    const name = S.pledge.name || '지구 지킴이';
    const text = S.pledge.text || '작은 실천을 모아 2100년 지구의 열을 1.5°C로 되돌리겠습니다.';
    const col = tempColor(P);

    // 배경 그라데이션
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#071626');
    bg.addColorStop(0.55, '#0c243d');
    bg.addColorStop(1, '#082524');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 은은한 글로우
    const glow = ctx.createRadialGradient(W * 0.84, H * 0.2, 10, W * 0.84, H * 0.2, 320);
    glow.addColorStop(0, 'rgba(61,220,151,0.22)');
    glow.addColorStop(1, 'rgba(61,220,151,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 테두리
    roundRect(ctx, 22, 22, W - 44, H - 44, 24);
    ctx.strokeStyle = 'rgba(76, 201, 240, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 상단 배지
    ctx.fillStyle = '#4cc9f0';
    ctx.font = '700 18px "Noto Sans KR", sans-serif';
    ctx.fillText('🌏  1.5°C 퀘스트 · 기후위기 극복 실천 캠페인 인증서', 54, 74);

    // 날짜
    const todayStr = new Date().toLocaleDateString('ko-KR');
    ctx.fillStyle = '#9bb2c8';
    ctx.font = '500 16px "Noto Sans KR", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`발급일 ${todayStr}`, W - 54, 74);
    ctx.textAlign = 'left';

    // 이름 & 레벨
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px "Noto Sans KR", sans-serif';
    ctx.fillText(name, 54, 152);

    ctx.fillStyle = '#3ddc97';
    ctx.font = '700 20px "Noto Sans KR", sans-serif';
    ctx.fillText(`${L.icon} ${L.name}  ·  ${pts.toLocaleString()}P  ·  배지 ${S.badges.length}/${BADGES.length}개`, 54, 190);

    // 다짐 박스
    roundRect(ctx, 54, 218, W - 108, 92, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148,190,230,0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#9bb2c8';
    ctx.font = '700 14px "Noto Sans KR", sans-serif';
    ctx.fillText('나의 기후 실천 다짐', 74, 248);

    ctx.fillStyle = '#e9f2fa';
    ctx.font = '700 22px "Noto Sans KR", sans-serif';
    ctx.fillText(`“${text}”`, 74, 286, W - 148);

    // 3대 핵심 지표 카드
    const cards = [
      ['2100년 지구 온도 변화', `+4.40°C → +${fmt(P, 2)}°C`, col],
      ['누적 CO₂ 절감량', `${fmt(totalKg(), 1)} kg (소나무 ${fmt(totalKg() / C.TREE_KG, 1)}그루)`, '#3ddc97'],
      ['캠페인 참여 기록', `${S.day}일차 · 연속 ${S.streak}일 실천`, '#4cc9f0']
    ];
    const cw = (W - 108 - 32) / 3;
    cards.forEach(([k, v, c], idx) => {
      const cx = 54 + idx * (cw + 16);
      roundRect(ctx, cx, 336, cw, 114, 16);
      ctx.fillStyle = 'rgba(6, 18, 32, 0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148,190,230,0.22)';
      ctx.stroke();

      ctx.fillStyle = '#9bb2c8';
      ctx.font = '600 15px "Noto Sans KR", sans-serif';
      ctx.fillText(k, cx + 18, 372);

      ctx.fillStyle = c;
      ctx.font = '900 22px "Noto Sans KR", sans-serif';
      ctx.fillText(v, cx + 18, 418, cw - 34);
    });

    // 하단 문구
    ctx.fillStyle = '#9bb2c8';
    ctx.font = '500 15px "Noto Sans KR", sans-serif';
    ctx.fillText('북극 해빙 · 남극 빙붕 · 히말라야 빙하 · 산림과 바다를 지키는 나의 실천이 미래를 바꿉니다.', 54, 492);

    const note = $('pledge-bonus-note');
    if (note) {
      note.innerHTML = S.pledge.signed
        ? '✅ 서약 보너스(<b>CO₂ −1.5kg · +50P</b>)를 받았어요! 다짐은 언제든 수정할 수 있어요.'
        : '첫 서약을 완료하면 <b>CO₂ −1.5kg · +50P</b>와 <b>✍️ 기후 서약가</b> 배지를 받아요!';
    }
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
    if (S.history.length) {
      hbox.hidden = false;
      $('history-list').innerHTML = S.history.map((h) => `
        <span class="hist-chip ${h.cnt >= 3 ? 'good' : h.cnt === 0 ? 'bad' : ''}">
          <b>${h.day}일차</b> · 미션 ${h.cnt}개 · −${fmt(h.kg, 1)}kg · +${fmt(h.temp, 2)}°C
        </span>`).join('');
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
      `<p>${S.day}일 동안의 실천으로 CO₂ <b>${fmt(totalKg(), 1)}kg</b>을 줄였어요.</p>
       <p>북극곰의 얼음판, 남극의 빙붕, 히말라야의 만년설, 건강한 산림과 산호초를 지켜냈어요!</p>
       <p class="muted small">시뮬레이터에서 '실천 없음(+4.4°C)'과 비교하고, 실천 인증서를 저장해 공유해 보세요.</p>`,
      [
        ['시뮬레이터에서 확인', 'primary', () => { closeModal(); ui.scn = 'mine'; syncSeg(); location.hash = '#sim'; }],
        ['인증서 저장하러 가기', 'ghost', () => { closeModal(); location.hash = '#campaign'; }]
      ]);
  }

  async function share() {
    const P = proj();
    const text = `🌏 1.5°C 퀘스트 — 나는 ${S.day}일 동안 CO₂ ${fmt(totalKg(), 1)}kg을 줄여 2100년 예측 지구 온도를 +${C.BASE}°C에서 +${fmt(P, 2)}°C로 낮췄어요! 함께 실천해요:`;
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
    if (b) toggleMission(b.dataset.id, b);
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

  $('end-day').addEventListener('click', () => {
    if (Object.keys(S.today).length === 0) {
      openModal('🔥', '실천 없이 하루를 마칠까요?',
        `<p>오늘 체크한 미션이 없어요. 이대로 하루를 마치면 2100년 예측 지구 온도가 <b>+${C.PENALTY}°C</b> 올라가고 연속 기록이 끊겨요.</p>`,
        [['미션 하러 가기', 'primary', closeModal], ['그래도 마치기', 'ghost', () => { closeModal(); endDay(); }]]);
    } else endDay();
  });

  $('share-btn').addEventListener('click', share);
  $('reset-btn').addEventListener('click', () => {
    openModal('↺', '처음부터 다시 시작할까요?', '<p>포인트, 배지, 실천 기록, 서약 내용이 모두 초기화돼요.</p>',
      [['취소', 'ghost', closeModal], ['초기화', 'primary', () => {
        S = fresh(); save();
        $('pledge-name').value = '';
        $('pledge-text').value = '';
        ui.quizIdx = null; ui.quizPicked = null;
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
  initPledgeUI();
  render();
  void lerp;
})();
