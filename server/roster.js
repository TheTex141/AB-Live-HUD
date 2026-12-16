// Team / player roster (per game). Players saved here are recognised in every match by their ID, so their
// display name, photo and country are applied automatically.
//
//   roster: { teams: [{ id, name, short, logo, color, players: [{ id, name, pid, photo, country }] }] }
//   CS2: pid = SteamID64.  Rocket League: pid = SteamID64, Epic account ID, the full "Steam|…|0" ID, or left blank to
//   match by in-game name.
const fs = require('fs');
const path = require('path');

const norm = s => String(s || '').trim().toLowerCase();

// ---------- CS2: SteamID64 -> roster player ----------
function cs2Index(roster) {
  const map = {};
  for (const t of (roster && roster.teams) || []) {
    for (const p of t.players || []) {
      const id = String(p.pid || '').trim();
      if (/^\d{5,20}$/.test(id)) map[id] = { ...p, teamId: t.id, teamName: t.name };   // SteamID64 (exact match)
    }
  }
  return map;
}

// ---------- Rocket League: match "Steam|7656…|0" / "Epic|abc…|0" / name ----------
function rlMatcher(roster) {
  const exact = new Map(), byName = new Map();
  for (const t of (roster && roster.teams) || []) {
    for (const p of t.players || []) {
      const rp = { ...p, teamId: t.id, teamName: t.name };
      const pid = String(p.pid || '').trim();
      if (pid) {
        if (pid.includes('|')) exact.set(norm(pid), rp);
        else if (/^\d{17}$/.test(pid)) exact.set(norm(`steam|${pid}|0`), rp);
        else { exact.set(norm(`epic|${pid}|0`), rp); exact.set('mid:' + norm(pid), rp); }
      }
      if (p.name) byName.set(norm(p.name), rp);
    }
  }
  return (id, name) => {
    const k = norm(id);
    if (exact.has(k)) return exact.get(k);
    const mid = k.split('|')[1];
    if (mid && exact.has('mid:' + mid)) return exact.get('mid:' + mid);
    return byName.get(norm(name)) || null;
  };
}

// ---------- countries ----------
let countries = null;
function loadCountries(publicDir) {
  if (countries) return countries;
  try { countries = JSON.parse(fs.readFileSync(path.join(publicDir, 'flags', 'countries.json'), 'utf8')); } catch (_) { countries = []; }
  return countries;
}
const ALIASES = { 'usa': 'us', 'united states': 'us', 'uk': 'gb', 'great britain': 'gb', 'england': 'gb-eng', 'scotland': 'gb-sct',
  'wales': 'gb-wls', 'russian federation': 'ru', 'korea, republic of': 'kr', 'republic of korea': 'kr', 'czech republic': 'cz',
  'czechia': 'cz', 'bosnia and herzegovina': 'ba', 'macedonia': 'mk', 'the netherlands': 'nl', 'holland': 'nl', 'turkiye': 'tr', 'türkiye': 'tr',
  'viet nam': 'vn', 'iran, islamic republic of': 'ir', 'moldova, republic of': 'md', 'taiwan, province of china': 'tw' };
function countryCode(text, publicDir) {
  const t = norm(text);
  if (!t) return '';
  if (ALIASES[t]) return ALIASES[t];
  const list = loadCountries(publicDir);
  if (/^[a-z]{2}(-[a-z]{3})?$/.test(t) && list.some(c => c.code === t)) return t;
  const hit = list.find(c => norm(c.name) === t);
  return hit ? hit.code : '';
}

// ---------- Steam public profile (no API key needed) ----------
function parseSteamXml(xml) {
  const tag = name => { const m = xml.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`)); return m ? m[1].trim() : ''; };
  if (/<error>/i.test(xml) && !tag('steamID64')) return { error: tag('error') || 'Profile not found' };
  return { steamid: tag('steamID64'), name: tag('steamID'), avatar: tag('avatarFull') || tag('avatarMedium'), location: tag('location'),
    privacy: tag('privacyState') };
}
async function steamProfile(steamid, { assetsDir, publicDir }) {
  if (!/^\d{17}$/.test(String(steamid || ''))) throw new Error('That isn\'t a SteamID64 (17 digits, e.g. 76561198000000000).');
  const res = await fetch(`https://steamcommunity.com/profiles/${steamid}/?xml=1`, { headers: { 'User-Agent': 'AB-LIVE-Vantage' } });
  if (!res.ok) throw new Error(`Steam answered ${res.status}`);
  const p = parseSteamXml(await res.text());
  if (p.error) throw new Error(p.error);
  // Location is "City, Region, Country" when the player has filled it in and the profile is public.
  const parts = String(p.location || '').split(',').map(s => s.trim()).filter(Boolean);
  const country = parts.length ? countryCode(parts[parts.length - 1], publicDir) : '';
  let photo = '';
  if (p.avatar) {
    try {
      const img = await fetch(p.avatar);
      if (img.ok) {
        const ext = (p.avatar.match(/\.(jpe?g|png|gif)(\?|$)/i) || [, 'jpg'])[1].toLowerCase();
        const file = `steam_${steamid}.${ext}`;
        fs.writeFileSync(path.join(assetsDir, file), Buffer.from(await img.arrayBuffer()));
        photo = `/assets/${file}?v=${Date.now()}`;
      }
    } catch (_) {}
  }
  return { steamid, name: p.name, photo, country, location: p.location || '', private: p.privacy && p.privacy !== 'public' };
}

module.exports = { cs2Index, rlMatcher, countryCode, parseSteamXml, steamProfile };
