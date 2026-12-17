// Serve this game's Unity score requests inside its own iframe.
(() => {
  'use strict';

  const storageKey = 'slope3-local-leaderboard-v1';
  const authHost = 'player-auth.services.api.unity.com';
  const nameHost = 'social.services.api.unity.com';
  const scoreHost = 'leaderboards.services.api.unity.com';
  const periods = {
    'slope3-today': 1,
    'slope3-week': 7,
    'slope3-month': 30,
    'slope3-alltime': 0
  };
  const encoder = new TextEncoder();
  const networkFetch = window.fetch.bind(window);
  let sessionState;
  let persistent = true;
  let pendingResponse = Promise.resolve();

  function loadState() {
    try {
      const stored = persistent ? JSON.parse(localStorage.getItem(storageKey)) : null;
      if (stored && typeof stored.id === 'string' && typeof stored.name === 'string'
          && Array.isArray(stored.days)) {
        sessionState = stored;
      }
    } catch {
      persistent = false;
    }
    if (!sessionState) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const id = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
      sessionState = { id, name: 'Player#0001', best: null, days: [] };
      saveState(sessionState);
    }
    return sessionState;
  }

  function saveState(state) {
    sessionState = state;
    try {
      if (persistent) localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      persistent = false;
    }
  }

  function dayStart(time) {
    return new Date(time).setHours(0, 0, 0, 0);
  }

  function startOfPeriod(days, currentTime) {
    const date = new Date(dayStart(currentTime));
    date.setDate(date.getDate() - (days - 1));
    return date.getTime();
  }

  function recordScore(state, data, time) {
    const score = data?.score;
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 0) {
      return false;
    }

    const metadata = data.metadata ?? {};
    const day = dayStart(time);
    const record = { score, metadata, time, day };
    if (state.best === null || record.score > state.best.score) {
      state.best = record;
    }

    // A daily best is sufficient for all of the game's rolling time ranges.
    state.days = state.days.filter(entry => entry.day >= startOfPeriod(30, time));
    const index = state.days.findIndex(entry => entry.day === day);
    if (index < 0) {
      state.days.push(record);
    } else if (record.score > state.days[index].score) {
      state.days[index] = record;
    }
    saveState(state);
    return true;
  }

  function scoreEntry(state, board, time) {
    const days = periods[board];
    let best = state.best;
    if (days > 0) {
      const cutoff = startOfPeriod(days, time);
      best = null;
      for (const entry of state.days) {
        if (entry.day >= cutoff && (best === null || entry.score > best.score)) {
          best = entry;
        }
      }
    }
    if (best === null) return null;
    return {
      playerId: state.id,
      playerName: state.name,
      rank: 0,
      score: best.score,
      updatedTime: new Date(best.time).toISOString(),
      metadata: best.metadata
    };
  }

  function tokenPart(value) {
    return btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  }

  function localSignIn(state, time) {
    // This session is consumed by the offline adapter only.
    const issuedAt = Math.floor(time / 1000);
    const header = tokenPart({ alg: 'none', typ: 'JWT' });
    const claims = tokenPart({
      sub: state.id,
      aud: ['envId:local'],
      iat: issuedAt,
      exp: issuedAt + 3600
    });
    return {
      userId: state.id,
      idToken: header + '.' + claims + '.',
      sessionToken: 'local-' + state.id,
      expiresIn: 3600,
      user: { id: state.id, createdAt: new Date(time).toISOString(), externalIds: [] }
    };
  }

  function json(data, status = 200) {
    const bytes = encoder.encode(JSON.stringify(data));
    return new Response(bytes, {
      status,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': 'no-store'
      }
    });
  }

  function findRoute(url) {
    if (url.protocol !== 'https:') return null;

    if (url.hostname === authHost) {
      if (url.pathname === '/v1/authentication/anonymous'
          || url.pathname === '/v1/authentication/session-token') {
        return { type: 'session' };
      }
    }

    if (url.hostname === nameHost) {
      const match = /^\/v1\/names\/([^/]+)$/.exec(url.pathname);
      if (match) return { type: 'name', player: match[1] };
    }

    if (url.hostname === scoreHost) {
      const match = /^\/v1\/projects\/[^/]+\/leaderboards\/([^/]+)\/scores(?:\/players\/([^/]+))?$/.exec(url.pathname);
      if (match && Object.hasOwn(periods, match[1])) {
        return { type: 'scores', board: match[1], player: match[2] };
      }
    }

    return null;
  }

  function localResponse(route, method, data, query) {
    const state = loadState();
    const time = Date.now();

    if (route.type === 'session' && method === 'POST') return json(localSignIn(state, time));

    if (route.type === 'name' && (method === 'GET' || method === 'POST')) {
      if (route.player !== 'me' && route.player !== state.id) {
        return json({ title: 'Player not found', status: 404 }, 404);
      }
      if (method === 'POST') {
        const name = typeof data?.name === 'string' ? data.name.trim().slice(0, 48) : '';
        if (!name) return json({ title: 'A player name is required', status: 400 }, 400);
        state.name = /#[0-9]{4}$/.test(name) ? name : name + '#0001';
        saveState(state);
      }
      return json({ id: state.id, name: state.name, autoGenerated: false });
    }

    if (route.type === 'scores') {
      if (route.player && route.player !== 'me' && route.player !== state.id) {
        return json({ title: 'Player not found', status: 404 }, 404);
      }
      if (method === 'POST' && route.player) {
        if (!recordScore(state, data, time)) {
          return json({ title: 'Invalid score', status: 400 }, 400);
        }
        return json(scoreEntry(state, route.board, time));
      }
      if (method === 'GET') {
        const entry = scoreEntry(state, route.board, time);
        if (route.player) return entry ? json(entry) : json({ title: 'Score not found', status: 404 }, 404);
        const offset = Math.max(0, Number.parseInt(query.get('offset'), 10) || 0);
        const limit = Math.min(1000, Math.max(1, Number.parseInt(query.get('limit'), 10) || 10));
        return json({ offset, limit, total: entry ? 1 : 0, results: entry && offset === 0 ? [entry] : [] });
      }
    }

    return json({ title: 'Method not supported', status: 405 }, 405);
  }

  window.fetch = async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    const route = findRoute(url);
    if (!route) return networkFetch(input, options);

    // Use the SDK's original request body and reply before any network access.
    const request = new Request(input instanceof Request ? input : url, options);
    // Serialize local API responses so a list request can see the score that
    // was submitted just before the results screen requested the list.
    const response = pendingResponse.then(async () => {
      if (request.signal.aborted) throw request.signal.reason;
      let data = null;
      if (request.body) {
        try {
          data = await request.json();
        } catch {
          return json({ title: 'Invalid JSON', status: 400 }, 400);
        }
      }
      if (request.signal.aborted) throw request.signal.reason;
      return localResponse(route, request.method, data, url.searchParams);
    });
    pendingResponse = response.catch(() => {});
    return response;
  };
})();
