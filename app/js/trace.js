'use strict';
/* SyzDraw – Bitmap vektorisieren (Vektorisierung): Farbreduktion, Flächen, Konturverfolgung, Bézier-Anpassung */
(function (SD) {
  const U = SD.U, M = SD.M, h = U.h;
  const Tr = SD.Trace = {};

  /* ---------- Farbreduktion ---------- */
  function medianCut(S, n) {            // S: Array von [r,g,b]
    let boxes = [S];
    while (boxes.length < n) {
      let bi = -1, best = -1, ch = 0;
      boxes.forEach((b, i) => {
        if (b.length < 2) return;
        for (let c = 0; c < 3; c++) { let lo = 255, hi = 0; for (const p of b) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c]; } const sc = (hi - lo) * Math.sqrt(b.length); if (sc > best) { best = sc; bi = i; ch = c; } }
      });
      if (bi < 0 || best <= 0) break;
      const b = boxes[bi].slice().sort((p, q) => p[ch] - q[ch]), m = b.length >> 1;
      boxes.splice(bi, 1, b.slice(0, m), b.slice(m));
    }
    return boxes.map(b => { let r = 0, g = 0, bl = 0; for (const p of b) { r += p[0]; g += p[1]; bl += p[2]; } const k = b.length || 1; return [r / k, g / k, bl / k]; });
  }
  function kmeans(S, pal, it) {
    for (let t = 0; t < it; t++) {
      const sum = pal.map(() => [0, 0, 0, 0]);
      for (const p of S) {
        let bi = 0, bd = 1e18;
        for (let k = 0; k < pal.length; k++) { const c = pal[k], d = (p[0] - c[0]) ** 2 * 2 + (p[1] - c[1]) ** 2 * 4 + (p[2] - c[2]) ** 2 * 3; if (d < bd) { bd = d; bi = k; } }
        const s = sum[bi]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
      }
      pal = pal.map((c, k) => sum[k][3] ? [sum[k][0] / sum[k][3], sum[k][1] / sum[k][3], sum[k][2] / sum[k][3]] : c);
      kmeans.cnt = sum.map(q => q[3]);
    }
    return pal;
  }
  function otsu(px, N) {
    const hist = new Float64Array(256); let tot = 0;
    for (let i = 0; i < N; i++) if (px[i * 4 + 3] >= 128) { hist[px[i * 4]]++; tot++; }
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let wB = 0, sB = 0, best = 0, th = 127;
    for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = tot - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; th = t; } }
    return th;
  }
  function blur3(px, W, H, passes) {
    const N = W * H; let a = px, b = new Uint8ClampedArray(px.length);
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x; let r = 0, g = 0, bl = 0, c = 0;
        for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= H) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= W) continue; const j = (yy * W + xx) * 4; if (a[j + 3] < 128) continue; r += a[j]; g += a[j + 1]; bl += a[j + 2]; c++; } }
        const o = i * 4; if (c) { b[o] = r / c; b[o + 1] = g / c; b[o + 2] = bl / c; } else { b[o] = a[o]; b[o + 1] = a[o + 1]; b[o + 2] = a[o + 2]; } b[o + 3] = a[o + 3];
      }
      const t = a; a = b; b = t === px ? new Uint8ClampedArray(px.length) : t;
    }
    return a;
  }

  /* ---------- Verbundene Flächen: kleine Flecken auflösen ---------- */
  function removeSpeckles(L, W, H, minSize, thin, pal, keepD) {
    if (minSize <= 1 && !thin) return;
    const N = W * H, seen = new Uint8Array(N), q = new Int32Array(N), cnt = new Int32Array(256);
    for (let s = 0; s < N; s++) {
      if (seen[s] || L[s] === 255) continue;
      const lab = L[s]; let qh = 0, qt = 0; q[qt++] = s; seen[s] = 1;
      while (qh < qt) {
        const i = q[qh++], x = i % W, y = (i / W) | 0;
        if (x > 0 && !seen[i - 1] && L[i - 1] === lab) { seen[i - 1] = 1; q[qt++] = i - 1; }
        if (x < W - 1 && !seen[i + 1] && L[i + 1] === lab) { seen[i + 1] = 1; q[qt++] = i + 1; }
        if (y > 0 && !seen[i - W] && L[i - W] === lab) { seen[i - W] = 1; q[qt++] = i - W; }
        if (y < H - 1 && !seen[i + W] && L[i + W] === lab) { seen[i + W] = 1; q[qt++] = i + W; }
      }
      let ec = 0; for (let k = 0; k < qt; k++) { const i = q[k], x = i % W, y = (i / W) | 0; if ((x > 0 && L[i - 1] !== lab) || (x < W - 1 && L[i + 1] !== lab) || (y > 0 && L[i - W] !== lab) || (y < H - 1 && L[i + W] !== lab)) ec++; }
      const thinC = thin && qt < ec * 1.2 && qt < 60000, soft = pal ? 6 : 1;
      if (qt >= minSize * soft && !thinC) continue;
      cnt.fill(0);
      for (let k = 0; k < qt; k++) {
        const i = q[k], x = i % W, y = (i / W) | 0;
        if (x > 0 && L[i - 1] !== lab) cnt[L[i - 1]]++; if (x < W - 1 && L[i + 1] !== lab) cnt[L[i + 1]]++;
        if (y > 0 && L[i - W] !== lab) cnt[L[i - W]]++; if (y < H - 1 && L[i + W] !== lab) cnt[L[i + W]]++;
      }
      let bl = -1, bc = 0; for (let k = 0; k < 255; k++) if (cnt[k] > bc) { bc = cnt[k]; bl = k; }
      if (bl >= 0 && pal && qt >= minSize && !thinC) { const a = pal[lab], b = pal[bl]; if (Math.hypot((a[0] - b[0]) * 0.8, (a[1] - b[1]), (a[2] - b[2]) * 0.9) > 20) continue; }   // große Fläche mit deutlichem Farbunterschied bleibt
      if (bl >= 0 && pal && keepD && qt >= 6) { const a = pal[lab], b = pal[bl], dd = Math.hypot((a[0] - b[0]) * 0.8, (a[1] - b[1]), (a[2] - b[2]) * 0.9); if (dd > keepD) continue; }   // kontrastreiche kleine Details (z. B. dunkle Kanten) bleiben erhalten
      if (bl >= 0) for (let k = 0; k < qt; k++) L[q[k]] = bl;
    }
  }

  /* ---------- Konturverfolgung an Pixelkanten ---------- */
  function traceMask(mask, W, H) {
    const W1 = W + 1, bits = new Uint8Array(W1 * (H + 1)), loops = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!mask[y * W + x]) continue;
      if (y === 0 || !mask[(y - 1) * W + x]) bits[y * W1 + x] |= 1;
      if (x === W - 1 || !mask[y * W + x + 1]) bits[y * W1 + x + 1] |= 2;
      if (y === H - 1 || !mask[(y + 1) * W + x]) bits[(y + 1) * W1 + x + 1] |= 4;
      if (x === 0 || !mask[y * W + x - 1]) bits[(y + 1) * W1 + x] |= 8;
    }
    const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
    for (let sv = 0; sv < bits.length; sv++) {
      while (bits[sv]) {
        const b = bits[sv]; let d0 = 0; while (!(b & (1 << d0))) d0++;
        const sx = sv % W1, sy = (sv / W1) | 0; let x = sx, y = sy, d = d0, prev = -1, first = true, vi = sv; const pts = [];
        for (let guard = 0; guard < 1e8; guard++) {
          if (d !== prev) pts.push([x, y]);
          prev = d;
          if (!first) bits[vi] &= ~(1 << d);
          first = false;
          x += DX[d]; y += DY[d]; vi = y * W1 + x;
          const bb = bits[vi]; let nd = -1;
          const r = (d + 1) & 3, l = (d + 3) & 3;
          if (bb & (1 << r)) nd = r; else if (bb & (1 << d)) nd = d; else if (bb & (1 << l)) nd = l;
          if (x === sx && y === sy && nd === d0) break;
          if (nd < 0) break;
          d = nd;
        }
        bits[sv] &= ~(1 << d0);
        if (pts.length >= 4) loops.push(pts);
      }
    }
    return loops;
  }

  /* ---------- Glätten & Kurven anpassen ---------- */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, k) => [a[0] * k, a[1] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1], len = a => Math.hypot(a[0], a[1]);
  const nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
  function bezAt(b, t) { const u = 1 - t; return [u * u * u * b[0][0] + 3 * u * u * t * b[1][0] + 3 * u * t * t * b[2][0] + t * t * t * b[3][0], u * u * u * b[0][1] + 3 * u * u * t * b[1][1] + 3 * u * t * t * b[2][1] + t * t * t * b[3][1]]; }
  function bez1(b, t) { const u = 1 - t; return [3 * u * u * (b[1][0] - b[0][0]) + 6 * u * t * (b[2][0] - b[1][0]) + 3 * t * t * (b[3][0] - b[2][0]), 3 * u * u * (b[1][1] - b[0][1]) + 6 * u * t * (b[2][1] - b[1][1]) + 3 * t * t * (b[3][1] - b[2][1])]; }
  function bez2(b, t) { const u = 1 - t; return [6 * u * (b[2][0] - 2 * b[1][0] + b[0][0]) + 6 * t * (b[3][0] - 2 * b[2][0] + b[1][0]), 6 * u * (b[2][1] - 2 * b[1][1] + b[0][1]) + 6 * t * (b[3][1] - 2 * b[2][1] + b[1][1])]; }
  function genBez(P, f, l, u, t1, t2) {
    const p0 = P[f], p3 = P[l], n = l - f + 1; const C = [[0, 0], [0, 0]], X = [0, 0];
    for (let i = 0; i < n; i++) {
      const t = u[i], s = 1 - t, b0 = s * s * s, b1 = 3 * t * s * s, b2 = 3 * t * t * s, b3 = t * t * t;
      const A1 = mul(t1, b1), A2 = mul(t2, b2);
      C[0][0] += dot(A1, A1); C[0][1] += dot(A1, A2); C[1][1] += dot(A2, A2);
      const tmp = sub(P[f + i], add(add(mul(p0, b0 + b1), mul(p3, b2 + b3)), [0, 0]));
      X[0] += dot(A1, tmp); X[1] += dot(A2, tmp);
    }
    C[1][0] = C[0][1];
    const det = C[0][0] * C[1][1] - C[1][0] * C[0][1], dist = len(sub(p3, p0));
    let a1, a2;
    if (Math.abs(det) > 1e-12) { a1 = (X[0] * C[1][1] - X[1] * C[0][1]) / det; a2 = (C[0][0] * X[1] - C[1][0] * X[0]) / det; } else { a1 = a2 = 0; }
    const eps = 1e-6 * dist;
    if (a1 < eps || a2 < eps || !isFinite(a1) || !isFinite(a2)) { a1 = a2 = dist / 3; }
    return [p0, add(p0, mul(t1, a1)), add(p3, mul(t2, a2)), p3];
  }
  function maxErr(P, f, l, b, u) {
    let m = 0, si = (f + l) >> 1;
    for (let i = f + 1; i < l; i++) { const d = sub(bezAt(b, u[i - f]), P[i]), e = dot(d, d); if (e >= m) { m = e; si = i; } }
    return [m, si];
  }
  function reparam(P, f, l, u, b) {
    return u.map((t, i) => {
      const d = sub(bezAt(b, t), P[f + i]), d1 = bez1(b, t), d2 = bez2(b, t), num = dot(d, d1), den = dot(d1, d1) + dot(d, d2);
      return den === 0 ? t : Math.min(1, Math.max(0, t - num / den));
    });
  }
  function fitCubic(P, f, l, t1, t2, err, out, depth) {
    if (l - f === 1) { const dd = len(sub(P[l], P[f])) / 3; out.push([P[f], add(P[f], mul(t1, dd)), add(P[l], mul(t2, dd)), P[l]]); return; }
    const u = [0]; for (let i = f + 1; i <= l; i++) u.push(u[u.length - 1] + len(sub(P[i], P[i - 1]))); const tot = u[u.length - 1] || 1; for (let i = 0; i < u.length; i++) u[i] /= tot;
    let b = genBez(P, f, l, u, t1, t2), [e, si] = maxErr(P, f, l, b, u);
    if (e < err) { out.push(b); return; }
    if (e < err * 16) {
      let uu = u;
      for (let k = 0; k < 4; k++) { uu = reparam(P, f, l, uu, b); b = genBez(P, f, l, uu, t1, t2); [e, si] = maxErr(P, f, l, b, uu); if (e < err) { out.push(b); return; } }
    }
    if (depth > 40) { out.push(b); return; }
    si = Math.min(l - 1, Math.max(f + 1, si));
    let tc = nrm(sub(P[si - 1], P[si + 1]));
    if (!isFinite(tc[0]) || (tc[0] === 0 && tc[1] === 0)) tc = nrm(sub(P[si - 1], P[si]));
    fitCubic(P, f, si, t1, tc, err, out, depth + 1); fitCubic(P, si, l, mul(tc, -1), t2, err, out, depth + 1);
  }
  function rdp(P, eps) {                       // offene Punktfolge vereinfachen
    if (P.length < 3) return P;
    const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st = [[0, P.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); let md = 0, mi = -1; const A = P[a], B = P[b], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((P[i][0] - A[0]) * dy - (P[i][1] - A[1]) * dx) / L; if (d > md) { md = d; mi = i; } }
      if (md > eps && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return P.filter((_, i) => keep[i]);
  }
  function fitRun(P, err, closedSmooth) {       // P offen (>=2 Punkte) -> Beziers
    const n = P.length; if (n < 2) return [];
    const t1 = closedSmooth ? closedSmooth[0] : nrm(sub(P[1], P[0])), t2 = closedSmooth ? closedSmooth[1] : nrm(sub(P[n - 2], P[n - 1]));
    const out = []; fitCubic(P, 0, n - 1, t1, t2, err, out, 0); return out;
  }
  /* Eine Schleife (Pixelkanten-Polygon) -> geschlossene Bézier-Knoten: gerade Kanten bleiben Geraden, Ecken bleiben scharf, Rest wird als Kurve angepasst */
  function rdpIdx(P, eps) {
    const n = P.length, keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st = [[0, n - 1]];
    while (st.length) {
      const [a, b] = st.pop(); if (b - a < 2) continue; let md = 0, mi = -1; const A = P[a], B = P[b], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy);
      for (let i = a + 1; i < b; i++) { const d = L < 1e-9 ? Math.hypot(P[i][0] - A[0], P[i][1] - A[1]) : Math.abs((P[i][0] - A[0]) * dy - (P[i][1] - A[1]) * dx) / L; if (d > md) { md = d; mi = i; } }
      if (md > eps && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    const r = []; for (let i = 0; i < n; i++) if (keep[i]) r.push(i); return r;
  }
  function loopToNodes(V, o) {
    const nV = V.length, D = [];
    for (let i = 0; i < nV; i++) { const a = V[i], b = V[(i + 1) % nV], d = len(sub(b, a)), st = Math.max(1, Math.round(d)), dir = mul(sub(b, a), 1 / (d || 1)); for (let k = 0; k < st; k++) D.push([a[0] + dir[0] * k, a[1] + dir[1] * k]); }
    const N = D.length; if (N < 4) return null;
    // glatte Version gegen Treppeneffekt
    let S = D; const sw = Math.max(2, Math.round(o.longLen * 0.6)); for (let it = 0; it < 3; it++) { const T = new Array(N), w = sw; for (let i = 0; i < N; i++) { let x = 0, y = 0; for (let k = -w; k <= w; k++) { const p = S[(i + k + N * 4) % N]; x += p[0]; y += p[1]; } T[i] = [x / (2 * w + 1), y / (2 * w + 1)]; } S = T; }
    // Polygon per Douglas-Peucker auf den Rohpunkten (geschlossen: zwei Hälften)
    let far = 0, fd = -1; for (let i = 1; i < N; i++) { const d = (D[i][0] - D[0][0]) ** 2 + (D[i][1] - D[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
    const h1 = D.slice(0, far + 1), h2 = D.slice(far).concat([D[0]]);
    const K = rdpIdx(h1, o.rdpEps).concat(rdpIdx(h2, o.rdpEps).slice(1, -1).map(i => i + far));
    const m = K.length, Q = K.map(i => D[i]);
    if (m < 3) return null;
    const segL = Q.map((p, j) => len(sub(Q[(j + 1) % m], p)));
    const th = o.cornerDeg * Math.PI / 180, corner = new Array(m).fill(false);
    // Ist ein Abschnitt zwischen zwei Polygonpunkten wirklich gerade (kaum Abweichung von der Sehne)?
    const straight = new Array(m).fill(false);
    for (let j = 0; j < m; j++) {
      const A = Q[j], B = Q[(j + 1) % m], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1; let md = 0, i = K[j]; const ie = K[(j + 1) % m];
      let cntI = 0; const nI = ((ie - i + N) % N), trim = Math.min(5, nI >> 2); for (i = (i + 1) % N; i !== ie; i = (i + 1) % N) { cntI++; if (cntI <= trim || cntI > nI - trim) continue; const d = Math.abs((D[i][0] - A[0]) * dy - (D[i][1] - A[1]) * dx) / L; if (d > md) md = d; }
      straight[j] = md <= Math.max(1.0, 0.016 * L) && L >= 3;
    }
    const kk = Math.max(6, Math.round(o.longLen * 1.6));                 // Messabstand für den Richtungswechsel
    let S1 = D; for (let it = 0; it < 2; it++) { const T = new Array(N); for (let i = 0; i < N; i++) { let x = 0, y = 0; for (let k = -2; k <= 2; k++) { const p = S1[(i + k + N * 4) % N]; x += p[0]; y += p[1]; } T[i] = [x / 5, y / 5]; } S1 = T; }
    const angAt = (i0, k) => { const a = sub(S1[i0], S1[(i0 - k + N * 4) % N]), b = sub(S1[(i0 + k) % N], S1[i0]); if (len(a) < 1e-6 || len(b) < 1e-6) return 3; return Math.acos(Math.max(-1, Math.min(1, dot(nrm(a), nrm(b))))); };
    const kA = Math.max(6, Math.round(sw * 1.3)), kB = kA * 2;
    for (let j = 0; j < m; j++) {
      // Ecke = Richtungswechsel, der schon auf kleinem Abstand fast vollständig da ist; Rundung = Wechsel wächst mit dem Abstand
      let i0 = K[j], best = 0, bi = i0;
      for (let q = -3; q <= 3; q++) { const ii = (K[j] + q + N) % N, a = angAt(ii, kA); if (a > best) { best = a; bi = ii; } }
      const ang1 = best, ang2 = angAt(bi, kB);
      const LL = Math.max(12, o.longLen * 2.5), sp = straight[(j - 1 + m) % m] && segL[(j - 1 + m) % m] >= LL, sn = straight[j] && segL[j] >= LL;
      const sharp = ang1 >= 0.6 * ang2 && ang1 > 0.45;
      if ((sharp && (ang2 > th * 0.8 || ang2 > 0.65)) || (sp && sn && ang1 > 0.22 && sharp)) corner[j] = true;
    }
    // fast waagerechte / senkrechte gerade Kanten exakt ausrichten
    for (let j = 0; j < m; j++) {
      const k = (j + 1) % m; if (!corner[j] || !corner[k]) continue; const A = Q[j], B = Q[k], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy); if (L < 4) continue;
      if (Math.abs(dy) <= 0.06 * L) { const y = (A[1] + B[1]) / 2; Q[j] = [A[0], y]; Q[k] = [B[0], y]; }
      else if (Math.abs(dx) <= 0.06 * L) { const x = (A[0] + B[0]) / 2; Q[j] = [x, A[1]]; Q[k] = [x, B[1]]; }
    }
    let cidx = []; for (let j = 0; j < m; j++) if (corner[j]) cidx.push(j);
    if (cidx.length === 1) { corner[(cidx[0] + (m >> 1)) % m] = true; cidx = []; for (let j = 0; j < m; j++) if (corner[j]) cidx.push(j); }
    const beziers = [];
    if (!cidx.length) {
      const hi = N >> 1, tg = i => nrm(sub(S[(i + 1) % N], S[(i - 1 + N) % N]));
      const runA = [], runB = []; for (let i = 0; i <= hi; i++) runA.push(S[i]); for (let i = hi; i <= N; i++) runB.push(S[i % N]);
      const t0 = tg(0), t1 = tg(hi);
      [[runA, t0, mul(t1, -1)], [runB, t1, mul(t0, -1)]].forEach(([r, ta, tb]) => { const R = r.length > 600 ? r.filter((_, q) => q % 2 === 0 || q === r.length - 1) : r; if (R.length < 2) return; fitCubic(R, 0, R.length - 1, ta, tb, o.err, beziers, 0); });
    } else {
      for (let c = 0; c < cidx.length; c++) {
        const ja = cidx[c], jb = cidx[(c + 1) % cidx.length], gap = (jb - ja + m) % m || m;
        if (gap === 1 && straight[ja]) { beziers.push([Q[ja], Q[ja], Q[jb], Q[jb]]); continue; }
        const ia = K[ja], ib = K[jb], run = []; let i = ia; run.push(Q[ja]); i = (i + 1) % N; while (i !== ib) { run.push(S[i]); i = (i + 1) % N; } run.push(Q[jb]);
        { const A = run[0], B = run[run.length - 1], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1, tr = Math.min(run.length >> 2, Math.max(6, 3 * sw)); let md = 0;
          for (let q = tr; q < run.length - tr; q++) { const d = Math.abs((run[q][0] - A[0]) * dy - (run[q][1] - A[1]) * dx) / L; if (d > md) md = d; }
          if (md <= Math.max(1.0, 0.016 * L)) { beziers.push([A, A, B, B]); continue; } }
        // Anfang und Ende: Richtung aus den Rohpunkten (die Glättung rundet sonst die Ecke an), Mitte aus der geglätteten Kontur
        const nI = (ib - ia + N) % N, dd = Math.min(Math.max(6, Math.round(1.5 * sw)), nI >> 2);
        const mid = [Q[ja]]; for (let q = dd; q <= nI - dd; q++) mid.push(S[(ia + q) % N]); mid.push(Q[jb]);
        const tg1 = nrm(sub(D[(ia + dd) % N], Q[ja])), tg2 = nrm(sub(D[(ib - dd + N) % N], Q[jb]));
        const R = mid.length > 600 ? mid.filter((_, q) => q % 2 === 0 || q === mid.length - 1) : mid;
        if (R.length === 2) { beziers.push([R[0], R[0], R[1], R[1]]); continue; }
        beziers.push(...fitRun(R, o.err, (isFinite(tg1[0]) && isFinite(tg2[0])) ? [tg1, tg2] : null));
      }
    }
    if (!beziers.length) return null;
    { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of D) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
      const mg = Math.max(2, 0.25 * Math.max(x1 - x0, y1 - y0)); let bad = false;
      for (const b of beziers) for (const p of b) if (!isFinite(p[0]) || !isFinite(p[1]) || p[0] < x0 - mg || p[0] > x1 + mg || p[1] < y0 - mg || p[1] > y1 + mg) bad = true;
      if (bad) return Q.map(p => ({ x: p[0], y: p[1] })); }
    return beziers.map((b, i) => { const p = beziers[(i - 1 + beziers.length) % beziers.length]; const nd = { x: b[0][0], y: b[0][1] }; if (b[1][0] !== b[0][0] || b[1][1] !== b[0][1]) nd.o = [b[1][0], b[1][1]]; if (p[2][0] !== b[0][0] || p[2][1] !== b[0][1]) nd.i = [p[2][0], p[2][1]]; return nd; });
  }
  /* Einfacher, robuster Umriss für viele Farben: glätten, vereinfachen, mit Catmull-Rom-ähnlichen Kurven verbinden */
  function loopToNodesSimple(V, o) {
    const nV = V.length, D = [];
    for (let i = 0; i < nV; i++) { const a = V[i], b = V[(i + 1) % nV], d = Math.hypot(b[0] - a[0], b[1] - a[1]), st = Math.max(1, Math.round(d)), dx = (b[0] - a[0]) / (d || 1), dy = (b[1] - a[1]) / (d || 1); for (let k = 0; k < st; k++) D.push([a[0] + dx * k, a[1] + dy * k]); }
    const N = D.length; if (N < 6) return null;
    let S = D; const w = Math.max(1, Math.min(N >> 4, o.sw || 3));
    for (let it = 0; it < 2; it++) { const T = new Array(N); for (let i = 0; i < N; i++) { let x = 0, y = 0; for (let k = -w; k <= w; k++) { const p = S[(i + k + N * 4) % N]; x += p[0]; y += p[1]; } T[i] = [x / (2 * w + 1), y / (2 * w + 1)]; } S = T; }
    let far = 0, fd = -1; for (let i = 1; i < N; i++) { const d = (S[i][0] - S[0][0]) ** 2 + (S[i][1] - S[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
    const h1 = S.slice(0, far + 1), h2 = S.slice(far).concat([S[0]]);
    const K = rdpIdx(h1, o.eps).concat(rdpIdx(h2, o.eps).slice(1, -1).map(i => i + far));
    const m = K.length; if (m < 3) return null;
    const P = K.map(i => S[i]), seg = P.map((p, j) => Math.hypot(P[(j + 1) % m][0] - p[0], P[(j + 1) % m][1] - p[1]));
    const th = o.cornerDeg * Math.PI / 180 * 0.6, nodes = [];
    for (let j = 0; j < m; j++) {
      const p = P[j], a = P[(j - 1 + m) % m], b = P[(j + 1) % m], sa = seg[(j - 1 + m) % m], sb = seg[j], nd = { x: p[0], y: p[1] };
      const ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1], lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1;
      const turn = Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv))));
      if (!(turn > th && sa >= 6 && sb >= 6)) {
        let tx = b[0] - a[0], ty = b[1] - a[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        const mn = Math.min(sa, sb), ho = Math.min(sb, 2.5 * mn) / 3, hi = Math.min(sa, 2.5 * mn) / 3;   // lange gerade Kanten dürfen keine riesigen Ausbeulungen erzeugen
        nd.o = [p[0] + tx * ho, p[1] + ty * ho]; nd.i = [p[0] - tx * hi, p[1] - ty * hi];
      }
      nodes.push(nd);
    }
    return nodes;
  }
  function loopArea(V) { let a = 0; for (let i = 0, n = V.length; i < n; i++) { const p = V[i], q = V[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }

  /* Kantenerhaltende Glättung (Bilateral): beruhigt Rauschen/JPEG-Artefakte in Verläufen, Kanten bleiben */
  function bilateral(px, W, H, r, sc) {
    const out = new Uint8ClampedArray(px.length), inv = 1 / (2 * sc * sc), wr = new Float32Array(3 * 255 * 255 / 255 * 0 + 1);
    const R = new Float32Array(1024); for (let i = 0; i < 1024; i++) R[i] = Math.exp(-i * inv);   // i = Summe der quadrierten Abweichungen / 64
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, r0 = px[i], g0 = px[i + 1], b0 = px[i + 2];
      let sr = 0, sg = 0, sb = 0, sw = 0;
      for (let dy = -r; dy <= r; dy++) { const yy = y + dy; if (yy < 0 || yy >= H) continue; for (let dx = -r; dx <= r; dx++) { const xx = x + dx; if (xx < 0 || xx >= W) continue; const j = (yy * W + xx) * 4, dr = px[j] - r0, dg = px[j + 1] - g0, db = px[j + 2] - b0, d = (dr * dr + dg * dg + db * db) >> 6; const w = d < 1024 ? R[d] : 0; if (w > 0) { sr += px[j] * w; sg += px[j + 1] * w; sb += px[j + 2] * w; sw += w; } } }
      out[i] = sr / sw; out[i + 1] = sg / sw; out[i + 2] = sb / sw; out[i + 3] = px[i + 3];
    }
    return out;
  }
  /* Mehrheitsfilter auf der Farbflächen-Karte: glättet das Rauschen an Verlaufsgrenzen (viele Farben) */
  function modeFilter(L, W, H, passes, pal, maxD) {
    let A = L, B = new Uint8Array(L.length); const cnt = new Uint16Array(256), nb = new Uint8Array(9);
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, c0 = A[i]; if (c0 === 255) { B[i] = 255; continue; }
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= H) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= W) continue; const v = A[yy * W + xx]; if (v === 255) continue; if (cnt[v]++ === 0) nb[n++] = v; } }
        let best = c0, bc = cnt[c0];
        for (let k = 0; k < n; k++) { const v = nb[k]; if (cnt[v] > bc) { bc = cnt[v]; best = v; } }
        if (best !== c0 && pal && maxD) { const a = pal[c0], b = pal[best]; if (Math.hypot((a[0] - b[0]) * 0.8, a[1] - b[1], (a[2] - b[2]) * 0.9) > maxD) best = c0; }   // dünne kontrastreiche Linien nicht wegfiltern
        for (let k = 0; k < n; k++) cnt[nb[k]] = 0;
        B[i] = best;
      }
      const t = A; A = B; B = t;
    }
    if (A !== L) L.set(A);
  }
  /* ---------- Hauptfunktion ---------- */
  /* rgba: Uint8ClampedArray, opts: {mode:'color'|'gray'|'bw', colors, speckle, smooth(0-10), corner(Grad), blur(0-3), dropBg, overlap} */
  function* procGen(rgba, W, H, opts) {
    const N = W * H, mode = opts.mode || 'color';
    let px = rgba;
    if (mode !== 'color') { px = new Uint8ClampedArray(rgba); for (let i = 0; i < N; i++) { const g = Math.round(0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]); px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = g; } }
    if (opts.blur > 0) px = blur3(px, W, H, opts.blur | 0);
    if (mode === 'color' && (opts.pre != null ? opts.pre : (opts.colors | 0) > 40) && !opts.auto) { const rr = Math.max(2, Math.round(Math.max(W, H) / 450)), sg = (opts.preSigma || 24) / 8; for (let it = 0; it < (opts.prePasses || 3); it++) px = bilateral(px, W, H, rr, sg); }
    let pal;
    if (mode === 'bw') { const th = otsu(px, N); pal = [[0, 0, 0], [255, 255, 255]]; px = px === rgba ? new Uint8ClampedArray(px) : px; for (let i = 0; i < N; i++) { const v = px[i * 4] <= th ? 0 : 255; px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v; } }
    else {
      const stepS = Math.max(1, Math.floor(N / 30000)), S = [];
      for (let i = 0; i < N; i += stepS) if (px[i * 4 + 3] >= 128) S.push([px[i * 4], px[i * 4 + 1], px[i * 4 + 2]]);
      if (!S.length) return { layers: [], W, H };
      pal = kmeans(S, medianCut(S, opts.auto ? 16 : Math.min(250, Math.max(2, opts.colors | 0))), 4);
      if (opts.auto) {                                   // ähnliche Farben und winzige Anteile zusammenfassen
        let cnt = kmeans.cnt.slice(), tot = cnt.reduce((a, b) => a + b, 0);
        const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        for (;;) {
          let bi = -1, bj = -1, bd = 1e9;
          for (let i = 0; i < pal.length; i++) for (let j = i + 1; j < pal.length; j++) { const d = dist(pal[i], pal[j]) * (1 + 6 * Math.min(1, Math.min(cnt[i], cnt[j]) / (tot * 0.02)) * 0 ); if (d < bd) { bd = d; bi = i; bj = j; } }
          const small = cnt.findIndex(c => c < tot * 0.004);
          if (pal.length > 2 && small >= 0) { let nj = -1, nd = 1e9; for (let j = 0; j < pal.length; j++) if (j !== small) { const d = dist(pal[small], pal[j]); if (d < nd) { nd = d; nj = j; } } bi = small; bj = nj; }
          else if (!(bd < (opts.autoThr || 52) && pal.length > 2)) break;
          const w1 = cnt[bi], w2 = cnt[bj], w = (w1 + w2) || 1;
          pal[bj] = pal[bj].map((v, c) => (v * w2 + pal[bi][c] * w1) / w); cnt[bj] = w1 + w2; pal.splice(bi, 1); cnt.splice(bi, 1);
        }
      }
    }
    const nP = pal.length, LUT = new Uint8Array(1 << 18).fill(254), L = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (px[i * 4 + 3] < 128) { L[i] = 255; continue; }
      const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
      let v = LUT[key];
      if (v === 254) { let bi = 0, bd = 1e18; for (let k = 0; k < nP; k++) { const c = pal[k], d = (r - c[0]) ** 2 * 2 + (g - c[1]) ** 2 * 4 + (b - c[2]) ** 2 * 3; if (d < bd) { bd = d; bi = k; } } v = LUT[key] = bi; }
      L[i] = v;
    }
    if (mode !== 'bw' && nP > 2) {            // Mischfarben an Kanten (sehr kleine Anteile) auf die nächste Hauptfarbe schlagen
      const cntA = new Float64Array(256); let opq = 0; for (let i = 0; i < N; i++) if (L[i] !== 255) { cntA[L[i]]++; opq++; }
      const edgeA = new Float64Array(256);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, l = L[i]; if (l === 255) continue; if ((x > 0 && L[i - 1] !== l) || (x < W - 1 && L[i + 1] !== l) || (y > 0 && L[i - W] !== l) || (y < H - 1 && L[i + W] !== l)) edgeA[l]++; }
      const fs = Math.min(1, 16 / nP); const keep = []; for (let k = 0; k < nP; k++) if (cntA[k] >= opq * 0.005 * fs * fs && !(cntA[k] < opq * 0.06 * fs && edgeA[k] > cntA[k] * (opts.auto ? 0.55 : 0.8))) keep.push(k);
      if (keep.length >= 2 && keep.length < nP) {
        const map = new Uint8Array(256); for (let k = 0; k < nP; k++) { let bi = k, bd = 1e18; if (keep.includes(k)) { map[k] = k; continue; } for (const q of keep) { const d = (pal[k][0] - pal[q][0]) ** 2 * 2 + (pal[k][1] - pal[q][1]) ** 2 * 4 + (pal[k][2] - pal[q][2]) ** 2 * 3; if (d < bd) { bd = d; bi = q; } } map[k] = bi; }
        for (let i = 0; i < N; i++) if (L[i] !== 255) L[i] = map[L[i]];
      }
    }
    { const mp = opts.modePasses != null ? opts.modePasses : (nP > 24 ? 1 : 0); if (mp > 0 && mode !== 'bw') modeFilter(L, W, H, mp, pal, 28); }
    removeSpeckles(L, W, H, opts.speckle | 0, true, mode === 'color' ? pal : null, nP > 24 ? 45 : 0); removeSpeckles(L, W, H, opts.speckle | 0, true, mode === 'color' ? pal : null, nP > 24 ? 45 : 0);
    if (opts.labelOnly) return { L, pal, W, H, labels: true };
    const area = new Float64Array(256); for (let i = 0; i < N; i++) area[L[i]]++;
    const order = []; for (let k = 0; k < nP; k++) if (area[k] > 0) order.push(k);
    order.sort((a, b) => area[b] - area[a]);
    const rank = new Int16Array(256).fill(-1); order.forEach((k, i) => { rank[k] = i; });
    const sm = opts.smooth == null ? 4 : opts.smooth, hf = nP > 40 ? 1 + Math.min(0.7, (nP - 40) / 200) : 1, params = { dbg: opts.dbg, longLen: 0.012 * Math.max(W, H), cornerDeg: opts.corner == null ? 70 : opts.corner, rdpEps: (1.0 + sm * 0.2) * hf * Math.max(1, Math.max(W, H) / 700), err: ((0.4 * (1.1 + sm * 0.12)) * hf * Math.max(1, Math.max(W, H) / 700)) ** 2 };
    const simple = opts.simple != null ? opts.simple : nP > 60;
    const layers = [], mask = new Uint8Array(N);
    for (let ri = 0; ri < order.length; ri++) {
      const lab = order[ri]; yield ri / order.length;
      if (opts.dropBg && ri === 0 && order.length > 1) continue;
      const overlap = opts.overlap !== false;
      for (let i = 0; i < N; i++) { const l = L[i]; mask[i] = l !== 255 && (overlap ? rank[l] >= ri : l === lab) ? 1 : 0; }
      const loops = traceMask(mask, W, H), subs = [];
      for (const V of loops) { if (Math.abs(loopArea(V)) < Math.max(2, (opts.speckle | 0) * 0.5)) continue; const nodes = simple ? loopToNodesSimple(V, { eps: 1.7 * (opts.epsMul || 1) * Math.max(1, Math.max(W, H) / 700), sw: Math.max(2, Math.round(Math.max(W, H) / 280)), cornerDeg: params.cornerDeg }) : loopToNodes(V, params); if (nodes && nodes.length > 1) subs.push(nodes); }
      if (subs.length) layers.push({ col: pal[lab].map(Math.round), subs });
    }
    { const cl = (v, m) => v < 0 ? 0 : v > m ? m : v; for (const l of layers) for (const sub of l.subs) for (const n of sub) { n.x = cl(n.x, W); n.y = cl(n.y, H); if (n.o) { n.o[0] = cl(n.o[0], W); n.o[1] = cl(n.o[1], H); } if (n.i) { n.i[0] = cl(n.i[0], W); n.i[1] = cl(n.i[1], H); } } }
    return { layers, W, H };
  }
  Tr.process = function (rgba, W, H, opts) { const g = procGen(rgba, W, H, opts); let r; do r = g.next(); while (!r.done); return r.value; };
  /* Asynchron: gibt dem Browser zwischendurch Luft (kein Einfrieren) und meldet den Fortschritt */
  Tr.processAsync = function (rgba, W, H, opts, onProg) {
    return new Promise((res, rej) => { const g = procGen(rgba, W, H, opts); let t0 = performance.now(); const step = () => { try { for (;;) { const r = g.next(); if (r.done) { res(r.value); return; } if (performance.now() - t0 > 40) { if (onProg) onProg(r.value); t0 = performance.now(); setTimeout(step, 0); return; } } } catch (e) { rej(e); } }; setTimeout(step, 0); });
  };
  Tr.speckleFor = d => Math.round(Math.pow(Math.max(0, 100 - d), 1.5) * 1.4);   // Mindestfläche (px² bei ca. 0,75 MP)
  Tr._trace = traceMask; Tr._ln = loopToNodes;
  Tr.countNodes = res => res.layers.reduce((a, l) => a + l.subs.reduce((b, s) => b + s.length, 0), 0);
  /* SVG-Vorschau */
  Tr.toSvg = function (res) {
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${res.W} ${res.H}" preserveAspectRatio="xMidYMid meet" style="width:100%;height:100%">`;
    for (const l of res.layers) { let d = ''; for (const nodes of l.subs) d += M.nodesToD(nodes, true); s += `<path d="${d}" fill="rgb(${l.col.join(',')})" fill-rule="evenodd"/>`; }
    return s + '</svg>';
  };
  /* Ergebnis -> SyzDraw-Objekte (Gruppe) an der Stelle des Bildes o */
  Tr.toObjects = function (res, o) {
    const x0 = o.cx - o.w / 2, y0 = o.cy - o.h / 2, kx = o.w / res.W, ky = o.h / res.H, out = [];
    for (const l of res.layers) {
      const subs = l.subs.map(nodes => ({ closed: true, nodes: nodes.map(n => { const q = { x: x0 + n.x * kx, y: y0 + n.y * ky }; if (n.i) q.i = [x0 + n.i[0] * kx, y0 + n.i[1] * ky]; if (n.o) q.o = [x0 + n.o[0] * kx, y0 + n.o[1] * ky]; return q; }) }));
      const p = M.baseObj('path', { nodes: subs[0].nodes, closed: true, subs: subs.slice(1) });
      p.fill = { t: 'solid', col: { m: 'rgb', v: l.col } }; p.stroke = null; p.rule = 'evenodd'; p.opacity = 1;
      M.normalizePath(p, true); out.push(p);
    }
    return out;
  };


  /* ---------- VTracer (WebAssembly): hierarchische Farbcluster + Spline-Anpassung ---------- */
  function parseD(d) {
    const tk = d.match(/[MmLlHhVvCcZz]|-?(?:\d+\.?\d*|\.\d+)/g) || [], subs = []; let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cur = null;
    const num = () => parseFloat(tk[i++]), isC = t => /^[A-Za-z]$/.test(t);
    const fin = () => { if (!cur) return; if (cur.length > 1) { const a = cur[0], b = cur[cur.length - 1]; if (Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6) { if (b.i) a.i = b.i; cur.pop(); } } if (cur.length >= 3) subs.push(cur); cur = null; };
    while (i < tk.length) {
      if (isC(tk[i])) { cmd = tk[i++]; if (cmd === 'Z' || cmd === 'z') { fin(); x = sx; y = sy; continue; } }
      if (!cmd) break;
      const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
      if (C === 'M') { let nx = num(), ny = num(); if (rel) { nx += x; ny += y; } fin(); cur = [{ x: nx, y: ny }]; sx = nx; sy = ny; x = nx; y = ny; cmd = rel ? 'l' : 'L'; }
      else if (C === 'L') { let nx = num(), ny = num(); if (rel) { nx += x; ny += y; } if (cur) cur.push({ x: nx, y: ny }); x = nx; y = ny; }
      else if (C === 'H') { let nx = num(); if (rel) nx += x; if (cur) cur.push({ x: nx, y }); x = nx; }
      else if (C === 'V') { let ny = num(); if (rel) ny += y; if (cur) cur.push({ x, y: ny }); y = ny; }
      else if (C === 'C') {
        let a = num(), b = num(), c = num(), d2 = num(), e = num(), f = num();
        if (rel) { a += x; b += y; c += x; d2 += y; e += x; f += y; }
        if (cur) { cur[cur.length - 1].o = [a, b]; cur.push({ x: e, y: f, i: [c, d2] }); } x = e; y = f;
      } else i++;
    }
    fin(); return subs;
  }
  function svgToResult(svg, W, H, dropBg) {
    const layers = [], re = /<path\s+d="([^"]*)"\s+fill="#([0-9a-fA-F]{6})"/g; let m;
    while ((m = re.exec(svg))) {
      const subs = parseD(m[1]); if (!subs.length) continue; const c = parseInt(m[2], 16);
      layers.push({ col: [c >> 16 & 255, c >> 8 & 255, c & 255], subs });
    }
    if (dropBg && layers.length > 1) {     // Hintergrundfläche (deckt das ganze Bild) entfernen
      const l = layers[0]; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const n of l.subs[0]) { x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y); }
      if ((x1 - x0) > W * 0.9 && (y1 - y0) > H * 0.9) layers.shift();
    }
    return { W, H, layers };
  }
  const VT = { w: null, id: 0, pend: null };
  function vtWorkerSrc() { return window.VT_GLUE + '\nlet ready=false;onmessage=function(e){const m=e.data;try{if(!ready){initSync({module:m.wasm});ready=true;}const svg=vectorize_rgba(new Uint8Array(m.rgba),m.W,m.H,m.opts);postMessage({id:m.id,svg:svg});}catch(err){postMessage({id:m.id,err:String(err&&err.message||err)});}};'; }
  const b64 = s => { const t = atob(s), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a; };
  let vtMain = null;
  /* rechnet im Hintergrund (Worker); ein neuer Auftrag bricht den laufenden ab */
  Tr.vtrace = function (rgba, W, H, opts) {
    if (!window.VT_WASM) return Promise.reject(new Error('VTracer nicht geladen'));
    const px = new Uint8Array(rgba.buffer.slice(rgba.byteOffset, rgba.byteOffset + rgba.byteLength)), id = ++VT.id;
    if (VT.pend) { VT.pend.rej(new Error('abgebrochen')); VT.pend = null; if (VT.w) { VT.w.terminate(); VT.w = null; } }
    return new Promise((res, rej) => {
      VT.pend = { id, res, rej };
      let w = VT.w;
      if (!w) { try { w = VT.w = new Worker(URL.createObjectURL(new Blob([vtWorkerSrc()], { type: 'text/javascript' }))); } catch (e) { w = null; } }
      if (w) {
        w.onmessage = e => { const m = e.data; if (!VT.pend || VT.pend.id !== m.id) return; const p = VT.pend; VT.pend = null; if (m.err) p.rej(new Error(m.err)); else p.res(m.svg); };
        w.onerror = e => { if (VT.pend) { const p = VT.pend; VT.pend = null; VT.w = null; p.rej(new Error(e.message || 'Worker-Fehler')); } };
        w.postMessage({ id, wasm: b64(window.VT_WASM), rgba: px, W, H, opts }, [px.buffer]); return;
      }
      /* Ersatz ohne Worker: im Hauptthread (asynchron initialisieren) */
      (async () => {
        try {
          if (!vtMain) { vtMain = new Function(window.VT_GLUE + '\nreturn {init:__wbg_init,run:vectorize_rgba};')(); await vtMain.init({ module_or_path: b64(window.VT_WASM) }); }
          const svg = vtMain.run(px, W, H, opts); if (VT.pend && VT.pend.id === id) { VT.pend = null; res(svg); }
        } catch (e) { if (VT.pend && VT.pend.id === id) { VT.pend = null; rej(e); } }
      })();
    });
  };
  Tr.vtEnabled = () => !!window.VT_WASM;
  /* Pixel vorbereiten (Graustufen / Kantenglättung) und mit VTracer in das gemeinsame Ergebnisformat bringen */
  Tr.vtResult = async function (px, W, H, o) {
    let d = new Uint8ClampedArray(px);
    if (o.flat) {
      /* wenige Farben: erst sauber in Flächen einteilen (Kantenmischfarben, Rauschen, JPEG-Artefakte weg), dann mit VTracer nachzeichnen */
      const lab = Tr.process(d, W, H, Object.assign({ labelOnly: true }, o.flat)), N = W * H, f = new Uint8ClampedArray(N * 4);
      for (let i = 0; i < N; i++) { const l = lab.L[i]; if (l === 255) continue; const c = lab.pal[l]; f[i * 4] = Math.round(c[0]); f[i * 4 + 1] = Math.round(c[1]); f[i * 4 + 2] = Math.round(c[2]); f[i * 4 + 3] = 255; }
      const svg = await Tr.vtrace(f, W, H, o.vt);
      return svgToResult(svg, W, H, o.dropBg);
    }
    if (o.mode === 'gray' || o.mode === 'bw') for (let i = 0; i < d.length; i += 4) { const l = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]); d[i] = d[i + 1] = d[i + 2] = l; }
    if (o.blur > 0) d = blur3(d, W, H, o.blur | 0);
    const svg = await Tr.vtrace(d, W, H, o.vt);
    return svgToResult(svg, W, H, o.dropBg);
  };

  /* ---------- Dialog ---------- */
  const loadImg = url => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = url; });
  const getPx = (im, maxSide, up) => { const k = (up ? Math.min(4, maxSide / Math.max(im.naturalWidth, im.naturalHeight)) : Math.min(1, maxSide / Math.max(im.naturalWidth, im.naturalHeight))), W = Math.max(1, Math.round(im.naturalWidth * k)), H = Math.max(1, Math.round(im.naturalHeight * k)); const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d', { willReadFrequently: true }); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(im, 0, 0, W, H); return { px: c.getImageData(0, 0, W, H).data, W, H }; };
  Tr.dialog = async function () {
    const o = SD.selObjs().find(x => x.type === 'image'); if (!o) { SD.toast('Bitte zuerst ein Bitmap auswählen.'); return; }
    const url = SD.doc().assets[o.asset], im = await loadImg(url); if (!im) { SD.toast('Bild konnte nicht gelesen werden.'); return; }
    const mode = h('select', {}, [['color', 'Farbe'], ['gray', 'Graustufen'], ['bw', 'Schwarzweiß (Strichgrafik)']].map(a => h('option', { value: a[0] }, a[1])));
    /* Bildtypen wie in CorelDRAW PowerTRACE: Detail / Glättung / Farbanzahl */
    const PRE = { 'Strichgrafik': [80, 25, 32], 'Logo': [60, 25, 28], 'Detailliertes Logo': [70, 25, 130], 'Clipart': [80, 25, 30], 'Bild niedriger Qualität': [58, 25, 46], 'Bild hoher Qualität': [77, 25, 201] };
    /* Bildtyp automatisch vorschlagen: wenige Hauptfarben -> Logo/Clipart, viele Farbtöne -> Foto */
    const autoType = () => {
      const k = Math.min(1, 220 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * k)), hh = Math.max(1, Math.round(im.naturalHeight * k)), cv = document.createElement('canvas'); cv.width = w; cv.height = hh;
      const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0, w, hh); const d = cx.getImageData(0, 0, w, hh).data, bins = {}; let n = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const key = ((d[i] >> 5) << 6) | ((d[i + 1] >> 5) << 3) | (d[i + 2] >> 5); bins[key] = (bins[key] || 0) + 1; n++; }
      /* wie viele Hauptfarben braucht man, um 95 % der Fläche abzudecken? (Kantenmischfarben und Rauschen zählen kaum) */
      const cnt = Object.entries(bins).sort((a, b) => b[1] - a[1]); let acc = 0, need = 0, gray = true;
      for (const [key, v] of cnt) { acc += v; need++; const r = key >> 6 & 7, g = key >> 3 & 7, b = key & 7; if (Math.max(r, g, b) - Math.min(r, g, b) > 1) gray = false; if (acc >= n * 0.95) break; }
      autoType.info = need + ' Hauptfarben';
      return need <= 2 && gray ? 'Strichgrafik' : need <= 5 ? 'Logo' : need <= 12 ? 'Clipart' : need <= 40 ? 'Bild niedriger Qualität' : 'Bild hoher Qualität';
    };
    const autoT = autoType();
    const ptype = h('select', {}, Object.keys(PRE).map(k => h('option', { value: k, selected: k === autoT }, k)));
    const sli = (min, max, val) => h('input', { type: 'range', min, max, value: val });
    /* Zahlenfeld neben dem Regler: Wert direkt eintippen; textContent-Zuweisungen (Regler -> Feld) werden auf value umgeleitet */
    const numBox = (slider, val, unit) => {
      const n = h('input', { type: 'number', min: slider.min, max: slider.max, step: 1, value: val, style: 'width:64px;min-width:64px;max-width:64px;flex:none;padding:2px 4px;font-size:12px' });
      Object.defineProperty(n, 'textContent', { set(v) { n.value = String(v).replace(/[^\d.-]/g, ''); }, get() { return n.value; } });
      n.unit = unit || '';
      n.addEventListener('input', () => { if (n.value === '') return; let v = Math.round(+n.value); if (isNaN(v)) return; v = Math.max(+slider.min, Math.min(+slider.max, v)); slider.value = v; sched(); });
      n.addEventListener('change', () => { n.value = slider.value; });
      n.addEventListener('keydown', e => e.stopPropagation());
      return n;
    };
    const P0 = PRE[autoT];
    const detail = sli(0, 100, P0[0]), dV = numBox(detail, P0[0]);
    const smooth = sli(0, 100, P0[1]), _t1 = (smooth.title = 'Kurvenglättung: wie stark die fertige Kurve vereinfacht wird (weniger Knoten, weichere Linien)'), smV = numBox(smooth, P0[1]);
    const edge = sli(0, 100, 0), _t2 = (edge.title = 'Kantenglättung: macht die Pixelkanten im Bild weich, bevor nachgezeichnet wird (hilft gegen kleine Zacken)'), edV = numBox(edge, 0);
    const colors = sli(2, 250, P0[2]), colV = numBox(colors, P0[2]);
    const corner = sli(20, 180, 100), coV = numBox(corner, 100, '°');
    const dropBg = h('input', { type: 'checkbox' }), overlap = h('input', { type: 'checkbox', checked: true }), del = h('input', { type: 'checkbox', checked: true });
    const fullPrev = h('input', { type: 'checkbox', checked: autoT !== 'Bild hoher Qualität' && autoT !== 'Detailliertes Logo' });
    const info = h('div', { class: 'pu', style: 'margin-top:6px;min-height:18px' }, 'Bildtyp automatisch erkannt: ' + autoT + ' (' + autoType.info + ')' + '  |  Zoom: Mausrad, verschieben: ziehen, zurücksetzen: Doppelklick');
    /* Vorschau mit Zoom (Mausrad), Verschieben (Ziehen) und Zurücksetzen (Doppelklick) - beide Seiten laufen synchron */
    const PH = 360, pane = (inner) => h('div', { style: 'flex:1;height:' + PH + 'px;border:1px solid #bbb;' + 'background:repeating-conic-gradient(#eee 0 25%,#fff 0 50%) 0 0/16px 16px' + ';overflow:hidden;position:relative;cursor:grab' }, inner);
    const oInner = h('div', { style: 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;transform-origin:0 0' }, h('img', { src: url, draggable: false, style: 'max-width:100%;max-height:100%' }));
    const rInner = h('div', { style: 'position:absolute;inset:0;transform-origin:0 0' });
    const orig = pane(oInner), res = pane(rInner);
    const view = { s: 1, x: 0, y: 0 };
    const applyView = () => { const t = `translate(${view.x}px,${view.y}px) scale(${view.s})`; oInner.style.transform = t; rInner.style.transform = t; };
    [orig, res].forEach(pn => {
      pn.addEventListener('wheel', e => {
        e.preventDefault(); const r = pn.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
        const ns = Math.max(1, Math.min(60, view.s * (e.deltaY < 0 ? 1.25 : 0.8)));
        view.x = mx - (mx - view.x) * ns / view.s; view.y = my - (my - view.y) * ns / view.s; view.s = ns;
        if (ns > 1.6 && !fullPrev.checked) { fullPrev.checked = true; SD.toast('Vorschau wird für die Detailansicht in voller Auflösung berechnet …'); sched(); }
        if (ns === 1) { view.x = 0; view.y = 0; }
        applyView();
      }, { passive: false });
      pn.addEventListener('mousedown', e => {
        if (e.button !== 0) return; e.preventDefault(); const sx = e.clientX, sy = e.clientY, ox = view.x, oy = view.y; pn.style.cursor = 'grabbing';
        const mv = ev => { view.x = ox + ev.clientX - sx; view.y = oy + ev.clientY - sy; applyView(); };
        const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); pn.style.cursor = 'grab'; };
        document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
      });
      pn.addEventListener('dblclick', () => { view.s = 1; view.x = 0; view.y = 0; applyView(); });
    });
    const sl = (el, v) => h('span', { style: 'display:flex;align-items:center;gap:8px;flex:1' }, el, v);
    void 0;
    const bindV = (el, v, fmt) => el.addEventListener('input', () => { v.textContent = fmt ? fmt(el.value) : el.value; sched(); });
    let timer = null, prevData = null;
    /* Reglerwerte (Corel-Skala 0–100) -> Parameter des Vektorisierers */
    const isFew = () => mode.value === 'bw' || +colors.value <= 80;
    const side = () => { const nat = Math.max(im.naturalWidth, im.naturalHeight); return isFew() ? Math.round(Math.min(2400, Math.max(1600, nat * 2))) : Math.round(500 + (+detail.value) * 13); };
    const options = (W, H) => {
      const sc = Math.max(W, H) / 1672, c = +colors.value, bw = mode.value === 'bw';
      const cp = c <= 16 ? 5 : c <= 40 ? 6 : c <= 80 ? 7 : 8;
      const few = bw || c <= 80;     // Logo, Clipart, Strichgrafik: erst saubere Farbflächen bilden, dann mit VTracer nachzeichnen
      const up = Math.max(1, Math.max(W, H) / Math.max(im.naturalWidth, im.naturalHeight));   // Vergrößerung gegenüber dem Original (Kanten werden dadurch genauer)
      const spk = Math.max(3, Math.round(Math.pow((100 - +detail.value) / 100, 1.2) * 20));
      const fl = few ? { mode: mode.value, auto: true, autoThr: 24 + (80 - c) * 0.35, colors: c, speckle: Math.round(spk * up), blur: Math.round(+edge.value / 33), pre: false, overlap: true } : null;
      return { mode: mode.value, blur: Math.round(+edge.value / 33), dropBg: dropBg.checked, flat: fl, vt: few ? {
        clustering: 'color-cluster', hierarchical: overlap.checked ? 'stacked' : 'cutout', mode: 'spline', filterSpeckle: Math.round(2 * up), colorPrecision: 8, layerDifference: 0,
        cornerThreshold: Math.round(+corner.value * 0.6), lengthThreshold: 4, spliceThreshold: 45,
        simplify: (0.25 + +smooth.value / 100) * up, pathPrecision: 2 } : {
        clustering: bw ? 'bw' : 'color-cluster', hierarchical: overlap.checked ? 'stacked' : 'cutout', mode: 'spline',
        filterSpeckle: Math.max(Math.round(2 * Math.max(0.6, sc)), Math.round(Math.pow((100 - +detail.value) / 100, 1.5) * 55 * sc)),
        colorPrecision: cp, layerDifference: Math.max(3, Math.min(24, Math.round(300 / c))),
        cornerThreshold: Math.round(+corner.value * 0.6), lengthThreshold: 4, spliceThreshold: 45,
        simplify: Math.min(3.5, 0.5 + +smooth.value / 100 * 6) * Math.max(0.5, sc), pathPrecision: 2 } };
    };
    const sched = () => { clearTimeout(timer); info.textContent = 'Berechne …'; timer = setTimeout(run, 180); };
    let runId = 0;
    async function run() {
      const k = fullPrev.checked ? side() : 520; if (!prevData || prevData.k !== k) { prevData = getPx(im, k, isFew() && fullPrev.checked); prevData.k = k; }
      const my = ++runId, op = options(prevData.W, prevData.H), t0 = performance.now();
      try {
        const r = await Tr.vtResult(prevData.px, prevData.W, prevData.H, op);
        if (my !== runId) return;
        rInner.innerHTML = Tr.toSvg(r); info.textContent = `Vorschau: ${r.layers.length} Farbflächen, ${Tr.countNodes(r)} Knoten (${Math.round(performance.now() - t0)} ms)`;
      } catch (e) { if (e.message !== 'abgebrochen') info.textContent = 'Fehler: ' + e.message; }
    }
    const setSl = (el, v, val, fmt) => { el.value = val; v.textContent = fmt ? fmt(val) : val; };
    const applyPre = () => { const p = PRE[ptype.value]; setSl(detail, dV, p[0]); setSl(smooth, smV, p[1]); setSl(colors, colV, p[2]); sched(); };
    ptype.addEventListener('change', applyPre);
    mode.addEventListener('change', () => { colors.disabled = mode.value === 'bw'; sched(); });
    bindV(detail, dV); bindV(smooth, smV); bindV(edge, edV); bindV(colors, colV); bindV(corner, coV);
    [dropBg, overlap, fullPrev].forEach(e => e.addEventListener('change', sched));
    const body = h('div', { style: 'display:flex;flex-direction:column;gap:8px' },
      h('div', { style: 'display:flex;gap:10px' }, h('div', { style: 'flex:1' }, h('div', { class: 'pu' }, 'Original'), orig), h('div', { style: 'flex:1' }, h('div', { class: 'pu' }, 'Vektor-Ergebnis (Vorschau)'), res)),
      info,
      SD.row('Bildtyp', ptype), SD.row('Farbmodus', mode), SD.row('Detail', sl(detail, dV)), SD.row('Kurvenglättung', sl(smooth, smV)), SD.row('Kantenglättung', sl(edge, edV)),
      SD.row('Farbanzahl', sl(colors, colV)), SD.row('Ecken ab (°)', sl(corner, coV)),
      SD.row('Vorschau in voller Auflösung (zum genauen Prüfen, langsamer)', fullPrev), SD.row('Hintergrundfarbe entfernen', dropBg), SD.row('Flächen überlappen (keine Lücken)', overlap), SD.row('Originalbild löschen', del));
    const dlg = SD.dialog({
      title: 'Bitmap vektorisieren', width: 900, body,
      buttons: [{ label: 'Abbrechen' }, { label: 'Vektorisieren', primary: true, onclick: () => {
        SD.toast('Vektorisiere … 0 %');
        setTimeout(async () => {
          try {
            const d = getPx(im, side(), isFew()); let op = options(d.W, d.H);
            SD.toast('Vektorisiere … (kann bei hoher Qualität bis zu einer halben Minute dauern)');
            let r = await Tr.vtResult(d.px, d.W, d.H, op);
            const BUDGET = 150000; let nn = Tr.countNodes(r), tries = 0;
            while (nn > BUDGET && tries < 3) {   // zu viele Knoten würden das Programm ausbremsen: gröber vereinfachen und noch einmal rechnen
              tries++; op.vt.simplify *= 1.5; op.vt.filterSpeckle = Math.round(op.vt.filterSpeckle * 1.6) + 2;
              SD.toast('Vereinfache (' + nn + ' Knoten waren zu viel) …');
              r = await Tr.vtResult(d.px, d.W, d.H, op); nn = Tr.countNodes(r);
            }
            if (!r.layers.length) { SD.toast('Es wurde nichts erkannt.'); return; }
            const objs = Tr.toObjects(r, o), D = SD.cur(), pg = SD.page();
            const f = M.findObj(pg, o.id), idx = f ? f.i : -1, list = f ? f.list : SD.layer().objs;
            objs.forEach(p => { p.name = ''; });
            let g;
            if (objs.length > 1) { g = M.baseObj('group', { children: objs, fill: null, stroke: null }); M.syncGroup(g); } else g = objs[0];
            if (o.rot) M.rotateAbout(g, o.cx, o.cy, o.rot);
            g.name = 'Vektorisiert';
            if (del.checked && f) { list.splice(idx, 1, g); } else if (f) { list.splice(idx + 1, 0, g); } else list.push(g);
            D.sel = [g.id]; SD.commit('Bitmap vektorisieren'); SD.emit('sel');
            SD.toast(`Vektorisiert: ${r.layers.length} Farbflächen, ${Tr.countNodes(r)} Knoten.`);
          } catch (e) { console.error(e); SD.toast('Vektorisieren fehlgeschlagen: ' + e.message); }
        }, 30);
      } }]
    });
    setTimeout(run, 50);
  };
  SD.A['bmp.trace'] = () => Tr.dialog();
})(window.SD);
