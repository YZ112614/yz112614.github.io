/* 읽기 전용 스냅샷: 앱의 /api/* GET 호출을 data/*.json 으로 돌리고, 쓰기(POST 등)는 거절한다. */
(() => {
  const origFetch = window.fetch.bind(window);
  const RO_MSG = '읽기 전용 스냅샷이라 이 기능은 쓸 수 없어요. 맥미니 앱에서 해 주세요.';
  const STALE_HOURS = 2.5; // 앱의 수집기 정체 기준과 같음
  let manifestP = null;
  const manifest = () => (manifestP ||= origFetch('data/manifest.json').then((r) => r.json()));
  const jsonRes = (obj, status = 200) =>
    new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
  const getData = async (file) => {
    const r = await origFetch('data/' + file, { cache: 'no-cache' });
    if (!r.ok) throw new Error('data/' + file + ' ' + r.status);
    return r.json();
  };
  const ageHours = (iso) => {
    const t = Date.parse(iso || '');
    return Number.isFinite(t) ? Math.max(0, Math.round(((Date.now() - t) / 36e5) * 100) / 100) : null;
  };

  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input && input.url;
    if (!url || !url.startsWith('/api/')) return origFetch(input, init);
    const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (method !== 'GET') return jsonRes({ detail: RO_MSG }, 405);
    const u = new URL(url, location.origin);
    try {
      const m = await manifest();
      if (u.pathname === '/api/overview') {
        const d = await getData('overview.json');
        const age = ageHours(d.health && d.health.latest_live_kst);
        if (age !== null) {
          d.health.live_age_hours = age;
          if (age > STALE_HOURS) d.health.collector_stale = true;
        }
        return jsonRes(d);
      }
      if (u.pathname === '/api/workshop') {
        const slug = u.searchParams.get('char_slug') || '';
        const d = await getData(m.workshop[slug] || m.workshop['']);
        const age = ageHours(m.snapshot_kst);
        if (age !== null && age > STALE_HOURS) d.collector_stale = true;
        return jsonRes(d);
      }
      if (u.pathname === '/api/trends') {
        const days = u.searchParams.get('lookback_days') || '14';
        return jsonRes(await getData(m.trends[days] || m.trends['14']));
      }
      if (u.pathname === '/api/ledger') return jsonRes(await getData('ledger.json'));
      if (u.pathname === '/api/warroom') {
        const area = u.searchParams.get('dungeon_area') || '';
        const map = m.warroom || { '': 'warroom.json' };
        return jsonRes(await getData(map[area] || map[''] || 'warroom.json'));
      }
      if (u.pathname === '/api/bis') {
        const env = u.searchParams.get('target_env') || 'raid';
        const mode = u.searchParams.get('fight_mode') || 'auto';
        const map = m.bis || {};
        const bits = [env + '|' + mode];
        for (const k of ['preset_yujip', 'preset_juyeon', 'preset_jingyu', 'build_yujip', 'build_juyeon', 'build_jingyu']) {
          const v = u.searchParams.get(k);
          if (v) bits.push(k + '=' + v);
        }
        const file = map[bits.join('|')] || map[env + '|' + mode] || map[''] || 'bis_raid_auto.json';
        return jsonRes(await getData(file));
      }
      if (u.pathname === '/api/tiers') {
        return jsonRes(await getData(m.tiers || 'tiers.json'));
      }
      if (u.pathname === '/api/talents') {
        const slug = u.searchParams.get('char_slug') || '';
        const build = u.searchParams.get('build_id') || '';
        const map = m.talents || {};
        const file = (build && map[slug + '|' + build]) || map[slug] || map[''];
        if (!file) return jsonRes({ detail: RO_MSG }, 404);
        return jsonRes(await getData(file));
      }
      if (u.pathname === '/api/skillup') {
        const unl = u.searchParams.get('include_unlearned');
        const flag = (unl == null || unl === '' || unl === 'true' || unl === '1') ? 'true' : 'false';
        const delta = u.searchParams.get('target_delta') || '25';
        const map = m.skillup || {};
        const file = map[flag + '|' + delta] || map['true|25'] || map[''] || 'skillup_true_25.json';
        return jsonRes(await getData(file));
      }
      if (u.pathname === '/api/writs') {
        return jsonRes(await getData(m.writs || 'writs.json'));
      }
    } catch (e) {
      return jsonRes({ detail: String(e && e.message || e) }, 502);
    }
    return jsonRes({ detail: RO_MSG }, 404);
  };

  // 마지막 갱신 도장은 data/manifest.json 의 시각으로 한 번 더 맞춘다 (HTML 에도 구워 둠).
  document.addEventListener('DOMContentLoaded', async () => {
    try {
      const m = await manifest();
      const el = document.getElementById('snapshot-stamp');
      if (el && m.stamp) el.textContent = m.stamp;
    } catch (_) { /* HTML 에 구운 값을 그대로 둔다 */ }
  });
})();
