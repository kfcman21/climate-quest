/* 기후 장면 SVG 렌더러
 * 각 장면은 init(el)로 정적 구조를 만들고, update(s, m)으로 심각도(0~1)에 맞춰 동적 요소를 갱신합니다. */
(function () {
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const hex = (h) => { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16)); };
  const mix = (a, b, t) => {
    const A = hex(a), B = hex(b);
    return 'rgb(' + A.map((v, i) => Math.round(lerp(v, B[i], clamp(t)))).join(',') + ')';
  };
  const f = (n) => Math.round(n * 10) / 10;
  const svg = (label, inner) =>
    `<svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
  const $ = (root, id) => root.querySelector('#' + id);
  const setStop = (root, id, c) => $(root, id).setAttribute('stop-color', c);

  /* 하늘 색: 차가운 파랑 → 뿌연 주황 */
  const skyTop = (s) => mix('#7cc4ee', '#e98a5c', s);
  const skyBot = (s) => mix('#d9f0ff', '#ffd2a1', s);

  function wavePath(y, amp, len, x0, x1) {
    let d = `M${x0},${y}`;
    for (let x = x0; x < x1; x += len) {
      d += ` q${len / 4},${-amp} ${len / 2},0 t${len / 2},0`;
    }
    return d;
  }

  /* ---------- 북극 ---------- */
  function bear(x, y, k) {
    // x,y = 발 위치 중앙, k = 크기
    const c = '#f6f2e6', st = '#cfc6ae';
    return `<g transform="translate(${f(x)},${f(y)}) scale(${k})">
      <ellipse cx="0" cy="-12" rx="15" ry="9" fill="${c}" stroke="${st}" stroke-width="1"/>
      <rect x="-12" y="-8" width="5" height="8" rx="2" fill="${c}" stroke="${st}" stroke-width=".8"/>
      <rect x="-5" y="-7" width="5" height="7" rx="2" fill="${c}" stroke="${st}" stroke-width=".8"/>
      <rect x="4" y="-8" width="5" height="8" rx="2" fill="${c}" stroke="${st}" stroke-width=".8"/>
      <rect x="9" y="-7" width="5" height="7" rx="2" fill="${c}" stroke="${st}" stroke-width=".8"/>
      <ellipse cx="15" cy="-19" rx="7" ry="5.5" fill="${c}" stroke="${st}" stroke-width="1"/>
      <circle cx="12" cy="-24" r="2" fill="${c}" stroke="${st}" stroke-width=".8"/>
      <circle cx="21.5" cy="-19" r="1.3" fill="#222"/>
      <circle cx="17" cy="-20.5" r=".9" fill="#222"/>
    </g>`;
  }

  const FLOES = [
    { x: 250, y: 147, rx: 42, ry: 6, th: 0.45 },
    { x: 70, y: 158, rx: 58, ry: 8, th: 0.6 },
    { x: 335, y: 160, rx: 48, ry: 7, th: 0.4 },
    { x: 195, y: 182, rx: 74, ry: 11, th: 9, bear: true },
    { x: 105, y: 206, rx: 62, ry: 10, th: 0.75 },
    { x: 300, y: 214, rx: 50, ry: 9, th: 0.32 },
    { x: 20, y: 226, rx: 38, ry: 8, th: 0.25 },
    { x: 385, y: 194, rx: 34, ry: 6, th: 0.28 }
  ];

  const arctic = {
    init(el) {
      el.innerHTML = svg('북극 해빙 시뮬레이션', `
        <defs>
          <linearGradient id="ar-sky" x1="0" y1="0" x2="0" y2="1"><stop id="ar-s1" offset="0"/><stop id="ar-s2" offset="1"/></linearGradient>
          <linearGradient id="ar-sea" x1="0" y1="0" x2="0" y2="1"><stop id="ar-w1" offset="0"/><stop id="ar-w2" offset="1"/></linearGradient>
        </defs>
        <rect width="400" height="140" fill="url(#ar-sky)"/>
        <circle id="ar-glow" cx="330" cy="50" r="40" opacity=".25"/>
        <circle id="ar-sun" cx="330" cy="50" r="20"/>
        <path d="M0,140 L40,128 L80,134 L120,124 L160,133 L200,127 L240,135 L290,126 L340,134 L400,128 L400,140Z" id="ar-far" />
        <rect y="138" width="400" height="102" fill="url(#ar-sea)"/>
        <g class="waves" opacity=".22" stroke="#fff" fill="none" stroke-width="1">
          <path d="${wavePath(170, 2, 40, -40, 480)}"/>
          <path d="${wavePath(200, 2, 40, -20, 480)}"/>
          <path d="${wavePath(230, 2, 40, -40, 480)}"/>
        </g>
        <g class="bob"><g id="ar-floes"></g></g>
        <text id="ar-tag" x="12" y="22" font-size="12" font-weight="700" fill="#0b2740"></text>`);
    },
    update(el, s) {
      setStop(el, 'ar-s1', skyTop(s));
      setStop(el, 'ar-s2', skyBot(s));
      setStop(el, 'ar-w1', mix('#3a86b8', '#1f4f73', s));
      setStop(el, 'ar-w2', mix('#1c4f7a', '#0f2d48', s));
      $(el, 'ar-sun').setAttribute('fill', mix('#fff6c8', '#ff9248', s));
      $(el, 'ar-sun').setAttribute('r', f(18 + s * 10));
      $(el, 'ar-glow').setAttribute('fill', mix('#fff6c8', '#ff6a2b', s));
      $(el, 'ar-glow').setAttribute('r', f(34 + s * 26));
      $(el, 'ar-far').setAttribute('fill', mix('#eef8ff', '#2a6a96', clamp(s * 1.6)));
      let g = '';
      for (const fl of FLOES) {
        let k = fl.bear ? Math.max(0.2, 1 - s * 0.85) : clamp(1 - s / fl.th);
        if (k < 0.04) continue;
        const rx = fl.rx * k, ry = fl.ry * (0.55 + 0.45 * k);
        g += `<ellipse cx="${fl.x}" cy="${f(fl.y + 3)}" rx="${f(rx)}" ry="${f(ry)}" fill="#8fbcd6"/>`;
        g += `<ellipse cx="${fl.x}" cy="${fl.y}" rx="${f(rx)}" ry="${f(ry)}" fill="#fbfeff"/>`;
        if (s > 0.25 && k > 0.35) {
          g += `<ellipse cx="${f(fl.x - rx * 0.3)}" cy="${f(fl.y)}" rx="${f(rx * 0.18)}" ry="${f(ry * 0.35)}" fill="#7fc3e6" opacity=".8"/>`;
        }
        if (fl.bear) g += bear(fl.x - 4, fl.y + 1, 0.95);
      }
      $(el, 'ar-floes').innerHTML = g;
      $(el, 'ar-tag').textContent = s > 0.66 ? '⚠ 여름철 해빙 소멸' : '';
    }
  };

  /* ---------- 남극 ---------- */
  function penguin(x, y) {
    return `<g transform="translate(${f(x)},${f(y)})">
      <ellipse cx="0" cy="-6" rx="3.2" ry="6" fill="#1b2430"/>
      <ellipse cx=".9" cy="-5" rx="2" ry="4.4" fill="#fff"/>
      <circle cx="0" cy="-12.5" r="2.6" fill="#1b2430"/>
      <path d="M2.2,-12.6 l2.4,.7 l-2.4,.6z" fill="#ff9a2e"/>
      <ellipse cx="-.3" cy="-10.6" rx="1.6" ry=".7" fill="#ffc23a" opacity=".9"/>
    </g>`;
  }
  const antarctic = {
    init(el) {
      el.innerHTML = svg('남극 빙붕 시뮬레이션', `
        <defs>
          <linearGradient id="an-sky" x1="0" y1="0" x2="0" y2="1"><stop id="an-s1" offset="0"/><stop id="an-s2" offset="1"/></linearGradient>
          <linearGradient id="an-shelf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cfe6f3"/></linearGradient>
          <linearGradient id="an-face" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#bfe0f2"/><stop offset="1" stop-color="#8cc4e2"/></linearGradient>
        </defs>
        <rect width="400" height="160" fill="url(#an-sky)"/>
        <path d="M0,96 L50,62 L90,80 L140,48 L190,76 L240,58 L300,84 L350,66 L400,90 L400,110 L0,110Z" fill="#e8f3fa"/>
        <path d="M0,104 L70,80 L120,92 L180,72 L260,94 L330,78 L400,100 L400,118 L0,118Z" fill="#d7eaf6"/>
        <rect y="146" width="400" height="94" id="an-sea"/>
        <g class="waves" opacity=".2" stroke="#fff" fill="none" stroke-width="1">
          <path d="${wavePath(180, 2, 40, -40, 480)}"/>
          <path d="${wavePath(212, 2, 40, -20, 480)}"/>
        </g>
        <g id="an-shelfg"></g>
        <g class="drift"><g class="bob2" id="an-bergs"></g></g>
        <text id="an-tag" x="12" y="22" font-size="12" font-weight="700" fill="#0b2740"></text>`);
    },
    update(el, s) {
      setStop(el, 'an-s1', mix('#9fd3f5', '#d98f6a', s));
      setStop(el, 'an-s2', mix('#eaf7ff', '#ffd9b5', s));
      $(el, 'an-sea').setAttribute('fill', mix('#2c6f9c', '#173d5e', s));
      const L = lerp(330, 110, s); // 빙붕 끝 위치
      let g = `<path d="M0,112 L${f(L - 12)},118 L${f(L)},121 L${f(L)},158 L0,158Z" fill="url(#an-shelf)"/>`;
      g += `<path d="M${f(L - 9)},121 L${f(L)},121 L${f(L)},158 L${f(L - 9)},158Z" fill="url(#an-face)"/>`;
      // 균열
      if (s > 0.2) {
        const n = Math.min(4, Math.floor((s - 0.2) * 7) + 1);
        for (let i = 0; i < n; i++) {
          const cx = L - 28 - i * 34;
          if (cx < 20) break;
          g += `<path d="M${f(cx)},${f(115 + cx / 70)} l3,8 l-4,7 l3,9 l-2,8" stroke="#5c9cc4" stroke-width="1.4" fill="none"/>`;
        }
      }
      // 펭귄
      const pn = Math.round(9 * (1 - s));
      for (let i = 0; i < pn; i++) {
        const px = 22 + i * Math.min(26, (L - 60) / Math.max(pn, 1));
        const py = 112 + (px / Math.max(L, 1)) * 6 + 1;
        g += penguin(px, py);
      }
      $(el, 'an-shelfg').innerHTML = g;
      // 빙산
      let b = '';
      const bn = Math.round(s * 7);
      const span = 400 - L - 10;
      for (let i = 0; i < bn; i++) {
        const w = 18 + ((i * 37) % 22);
        const h = 7 + ((i * 13) % 8);
        const x = L + 14 + (i % 4) * (span / 4) + ((i * 29) % 15);
        const y = 162 + Math.floor(i / 4) * 30 + ((i * 17) % 14);
        if (x + w > 400) continue;
        b += `<path d="M${f(x)},${y} L${f(x + 3)},${y - h} L${f(x + w - 3)},${y - h} L${f(x + w)},${y}Z" fill="#f4fbff"/>`;
        b += `<path d="M${f(x)},${y} L${f(x + w)},${y} L${f(x + w - 4)},${y + h * 0.8} L${f(x + 4)},${y + h * 0.8}Z" fill="#9fd0ea" opacity=".45"/>`;
      }
      $(el, 'an-bergs').innerHTML = b;
      $(el, 'an-tag').textContent = s > 0.6 ? '⚠ 빙붕 붕괴 진행 중' : '';
    }
  };

  /* ---------- 히말라야 ---------- */
  const MT = 'M0,205 L30,150 L60,165 L105,78 L140,120 L172,92 L210,30 L245,100 L272,74 L300,118 L335,64 L368,120 L400,98 L400,240 L0,240Z';
  const himalaya = {
    init(el) {
      el.innerHTML = svg('히말라야 빙하 시뮬레이션', `
        <defs>
          <linearGradient id="hi-sky" x1="0" y1="0" x2="0" y2="1"><stop id="hi-s1" offset="0"/><stop id="hi-s2" offset="1"/></linearGradient>
          <linearGradient id="hi-mt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6b7f95"/><stop offset="1" stop-color="#3d4d60"/></linearGradient>
          <clipPath id="hi-clip"><rect id="hi-snowrect" x="0" y="0" width="400" height="120"/></clipPath>
          <clipPath id="hi-mtclip"><path d="${MT}"/></clipPath>
        </defs>
        <rect width="400" height="240" fill="url(#hi-sky)"/>
        <path d="M0,170 L50,120 L90,140 L150,96 L200,130 L260,90 L320,128 L370,100 L400,120 L400,240 L0,240Z" fill="#9aaec2" opacity=".55"/>
        <path d="${MT}" fill="url(#hi-mt)"/>
        <g clip-path="url(#hi-mtclip)">
          <g clip-path="url(#hi-clip)"><path d="${MT}" fill="#f7fbff"/></g>
          <path id="hi-glacier" fill="#e4f3fb" stroke="#bcdcee" stroke-width="1"/>
        </g>
        <path d="M0,212 Q100,200 200,210 T400,206 L400,240 L0,240Z" id="hi-ground"/>
        <ellipse id="hi-lake" cx="222" cy="212" fill="#49b3c9" stroke="#2c8aa2" stroke-width="1"/>
        <path id="hi-river" fill="none" stroke="#4aa9c6" stroke-linecap="round"/>
        <g id="hi-village">
          <g transform="translate(300,220)"><rect width="14" height="10" fill="#c9845a"/><path d="M-2,0 L7,-7 L16,0Z" fill="#8a3f2a"/></g>
          <g transform="translate(322,224)"><rect width="12" height="9" fill="#d29a6c"/><path d="M-2,0 L6,-6 L14,0Z" fill="#7a3a28"/></g>
          <g transform="translate(345,219)"><rect width="14" height="10" fill="#c9845a"/><path d="M-2,0 L7,-7 L16,0Z" fill="#8a3f2a"/></g>
        </g>
        <g id="hi-warn" class="blink"></g>`);
    },
    update(el, s) {
      setStop(el, 'hi-s1', mix('#6fb4e6', '#d78a62', s));
      setStop(el, 'hi-s2', mix('#d7eefc', '#ffd8ae', s));
      // 설선: s가 커질수록 눈 덮인 영역이 봉우리 쪽으로 후퇴
      const snowY = lerp(150, 58, s);
      $(el, 'hi-snowrect').setAttribute('height', f(snowY));
      // 빙하 혀: 봉우리(210,30)에서 계곡으로
      const endY = lerp(205, 95, s);
      const w = lerp(16, 9, s);
      const d = `M200,52 C203,${f(lerp(52, endY, 0.4))} ${f(208 - w * 0.2)},${f(lerp(52, endY, 0.75))} ${f(214 - w / 2)},${f(endY)}
                 Q214,${f(endY + 5)} ${f(214 + w / 2)},${f(endY)}
                 C${f(222 + w * 0.2)},${f(lerp(52, endY, 0.75))} 224,${f(lerp(52, endY, 0.4))} 222,52Z`;
      const gl = $(el, 'hi-glacier');
      gl.setAttribute('d', d);
      gl.setAttribute('fill', mix('#e4f3fb', '#a9b4ba', s * 0.8));
      $(el, 'hi-ground').setAttribute('fill', mix('#5d8a4c', '#8a7a4c', s));
      const lake = $(el, 'hi-lake');
      lake.setAttribute('rx', f(6 + s * 46));
      lake.setAttribute('ry', f(2 + s * 7));
      // 강: 장기적으로 물이 줄어듦(물 부족) → 선 굵기 감소
      const rv = $(el, 'hi-river');
      rv.setAttribute('d', `M${f(222 + 6 + s * 40)},214 Q270,226 320,234 T400,236`);
      rv.setAttribute('stroke-width', f(lerp(5, 1.2, s)));
      $(el, 'hi-warn').innerHTML = s > 0.45
        ? `<rect x="146" y="176" width="152" height="20" rx="10" fill="#ff5d5d"/><text x="222" y="190" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">⚠ 빙하호 범람(GLOF) 위험</text>`
        : '';
    }
  };

  /* ---------- 해안 도시 ---------- */
  const BUILDINGS = [
    [8, 120, 34], [46, 92, 30], [80, 140, 26], [110, 70, 36], [150, 110, 28], [182, 54, 40],
    [226, 100, 30], [260, 128, 24], [288, 84, 34], [326, 116, 28], [358, 96, 36]
  ]; // [x, topY, width]
  const coast = {
    init(el) {
      let bld = '';
      BUILDINGS.forEach(([x, y, w], i) => {
        const h = 190 - y;
        bld += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${['#2c4560', '#334e6b', '#28405a'][i % 3]}"/>`;
        for (let wy = y + 8; wy < 184; wy += 12) {
          for (let wx = x + 5; wx < x + w - 6; wx += 9) {
            bld += `<rect x="${wx}" y="${wy}" width="4" height="6" fill="#ffd66b" opacity="${((wx * 7 + wy * 3) % 5) > 1 ? 0.75 : 0.15}"/>`;
          }
        }
      });
      el.innerHTML = svg('해안 도시 해수면 상승 시뮬레이션', `
        <defs>
          <linearGradient id="co-sky" x1="0" y1="0" x2="0" y2="1"><stop id="co-s1" offset="0"/><stop id="co-s2" offset="1"/></linearGradient>
          <linearGradient id="co-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b8fc2" stop-opacity=".92"/><stop offset="1" stop-color="#174a72"/></linearGradient>
        </defs>
        <rect width="400" height="240" fill="url(#co-sky)"/>
        <circle id="co-sun" cx="60" cy="44" r="18"/>
        ${bld}
        <rect x="0" y="188" width="400" height="8" fill="#6f7f8c"/>
        <rect x="0" y="196" width="400" height="44" fill="#4a5966"/>
        <line id="co-mark" x1="0" x2="400" stroke="#fff" stroke-dasharray="4 4" stroke-width="1" opacity=".55"/>
        <text id="co-mark-t" x="394" text-anchor="end" font-size="10" fill="#fff" opacity=".8">2026년 해수면</text>
        <g class="waves"><path id="co-water" fill="url(#co-sea)"/></g>
        <text id="co-tag" x="12" y="22" font-size="12" font-weight="700" fill="#0b2740"></text>`);
    },
    update(el, s, m) {
      setStop(el, 'co-s1', mix('#79bde8', '#d47e5a', s));
      setStop(el, 'co-s2', mix('#d3ecfb', '#ffcf9c', s));
      $(el, 'co-sun').setAttribute('fill', mix('#fff2b0', '#ff8a3d', s));
      // 해수면(cm) → 화면 높이 (과장 표현)
      const base = 212;
      const slr = m ? m.slr : 10;
      const y = base - (slr - 10) * 0.95;
      const mk = base - ((m ? m.slrNow : 10) - 10) * 0.95;
      $(el, 'co-mark').setAttribute('y1', f(mk));
      $(el, 'co-mark').setAttribute('y2', f(mk));
      $(el, 'co-mark-t').setAttribute('y', f(mk - 4));
      $(el, 'co-water').setAttribute('d', wavePath(y, 3, 40, -40, 480) + ` L480,260 L-40,260Z`);
      $(el, 'co-tag').textContent = y < 188 ? '⚠ 해안 저지대 침수' : '';
    }
  };

  window.Scenes = { arctic, antarctic, himalaya, coast, mix, clamp, lerp };
})();
