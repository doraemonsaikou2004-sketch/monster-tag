// モンスタータッグ Web版 — オンライン機能（Firebase）
// 工程8で FIREBASE_CONFIG にFirebaseの接続情報を入れると有効になる。
// 未設定の間はローカルプレイのみ（ゲーム本体はそのまま動く）。
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyARvYiK-KNOsM0iUAeB4xRO-rKCPiWb_2k",
  authDomain: "monster-tag-21f4d.firebaseapp.com",
  projectId: "monster-tag-21f4d",
  storageBucket: "monster-tag-21f4d.firebasestorage.app",
  messagingSenderId: "753868121802",
  appId: "1:753868121802:web:843810b770d1ebe028b633"
}; // ← 工程8で設定

(function(){
  if (!FIREBASE_CONFIG) { window.MT_ONLINE = { enabled:false }; return; }
  const s1 = document.createElement('script');
  s1.src = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js';
  const s2 = document.createElement('script');
  s2.src = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js';
  const s3 = document.createElement('script');
  s3.src = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js';
  document.head.appendChild(s1); document.head.appendChild(s2); document.head.appendChild(s3);
  let tries = 0;
  const wait = setInterval(() => {
    tries++;
    if (window.firebase && firebase.auth && firebase.firestore){ clearInterval(wait); init(); }
    if (tries > 60){ clearInterval(wait); console.warn('Firebase load timeout'); }
  }, 150);

  let db = null, auth = null, user = null;
  window.MT_ONLINE = { enabled: true, ready: false };

  function init(){
    firebase.initializeApp(FIREBASE_CONFIG);
    db = firebase.firestore();
    auth = firebase.auth();
    window.MT_ONLINE.db = db;
    // ログインボタンはタイトル画面の中に置く（以前はbody直下に浮かせていて
    // 下部ナビ全体に透明な帯がかかり、下のボタンが押せなくなっていた）
    const bar = document.createElement('div');
    bar.id = 'login-bar';
    bar.style.cssText = 'display:flex;justify-content:center;position:relative;z-index:5;width:100%';
    bar.innerHTML = '<button id="google-login" style="background:rgba(8,10,44,.72);color:#eaf2ff;font-weight:800;border:1.5px solid rgba(120,170,255,.9);border-radius:10px;padding:12px 18px;font-size:13px;box-shadow:0 0 14px rgba(90,120,255,.45);cursor:pointer;width:min(88vw,430px)">Googleでログイン</button>';
    const titleEl = document.getElementById('title-screen');
    if (titleEl) titleEl.appendChild(bar); else document.body.appendChild(bar);
    document.getElementById('google-login').addEventListener('click', (ev) => {
      ev.stopPropagation(); // タイトル画面の「タップでスタート」に伝わらないように
      toggleLogin();
    });
    auth.getRedirectResult().catch(e => console.warn('redirect result', e));
    auth.onAuthStateChanged(async (u) => {
      user = u;
      const btn = document.getElementById('google-login');
      if (btn) btn.textContent = u ? ('ログイン中：' + (u.displayName || 'プレイヤー') + '（タップでログアウト）') : 'Googleでログイン';
      if (!u) return;
      window.MT_ONLINE.ready = true;
      window.MT_ONLINE.uid = u.uid;
      await syncOnLogin(u);
      enableOnlineButtons();
      setInterval(uploadSave, 15000);
      document.addEventListener('visibilitychange', () => { if (document.hidden) uploadSave(); });
    });
  }

  async function syncOnLogin(u){
    try {
      const ref = db.collection('users').doc(u.uid);
      const snap = await ref.get();
      if (snap.exists){
        const data = snap.data();
        if (data && data.saveJson && (data.updatedAt || 0) > (save.cloudUpdatedAt || 0) && !(save.resetAt && save.resetAt > (data.updatedAt || 0))){
          let cloud = null;
          try { cloud = JSON.parse(data.saveJson); } catch(e) { cloud = null; }
          if (cloud && cloud.gen === 2){
            cloud.cloudUpdatedAt = data.updatedAt;
            localStorage.setItem('monstertag-web-save-v3', JSON.stringify(cloud));
            location.reload();
            return;
          }
        }
      }
      await uploadSave();
      // フレンド検索用に自分のIDを公開ドキュメントへ
      await db.collection('players').doc(save.playerId).set({
        uid: u.uid, name: save.name, iconSpecies: save.iconSpecies, updatedAt: Date.now(),
        monsterCount: save.monsters.length, clearedCount: (save.clearedStages || []).length,
        zukanCount: new Set(save.monsters.map(m => m.speciesId)).size, towerCleared: save.towerCleared || 0, rankBest: save.rankBest || 0, rankTeam: save.rankTeam || [], tradeOpen: save.tradeOpen !== false,
        comment: (save.profile && save.profile.comment) || '',
        favorites: (save.profile && save.profile.favorites) || []
      }, { merge: true });
    } catch(e){ console.warn('sync failed', e); }
  }
  async function uploadSave(){
    if (!user) return;
    try {
      save.gen = 2;
      save.cloudUpdatedAt = Date.now();
      localStorage.setItem('monstertag-web-save-v3', JSON.stringify(save));
      await db.collection('users').doc(user.uid).set({
        saveJson: JSON.stringify(save), updatedAt: save.cloudUpdatedAt
      }, { merge: true });
      await db.collection('players').doc(save.playerId).set({
        uid: user.uid, name: save.name, iconSpecies: save.iconSpecies, updatedAt: Date.now(),
        monsterCount: save.monsters.length, clearedCount: (save.clearedStages || []).length,
        zukanCount: new Set(save.monsters.map(m => m.speciesId)).size, towerCleared: save.towerCleared || 0, rankBest: save.rankBest || 0, rankTeam: save.rankTeam || [], tradeOpen: save.tradeOpen !== false,
        comment: (save.profile && save.profile.comment) || '',
        favorites: (save.profile && save.profile.favorites) || []
      }, { merge: true });
    } catch(e){ console.warn('upload failed', e); }
  }
  window.MT_ONLINE.uploadSave = uploadSave;

  // オーナー専用：現在オンライン人数（players.updatedAt が2分以内のドキュメント数）
  const OWNER_EMAIL_HASH = 'e2bd37775328bddec37a92cf59c067bc1fed0780fd386af2971d104486cdcfa5';
  let ownerCache = null;
  async function checkOwner(){
    if (ownerCache !== null) return ownerCache;
    if (!user || !user.email || !(window.crypto && crypto.subtle && crypto.subtle.digest)){ ownerCache = false; return ownerCache; }
    try {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(user.email).toLowerCase()));
      ownerCache = ([...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('') === OWNER_EMAIL_HASH);
    } catch(e){ ownerCache = false; }
    return ownerCache;
  }
  async function fetchOnlineCount(){
    if (!(await checkOwner())) return -1;
    try {
      const snap = await db.collection('players').where('updatedAt', '>', Date.now() - 120000).get();
      return snap.size;
    } catch(e){ console.warn('online count failed', e); return -1; }
  }
  async function fetchTotalPlayers(){
    if (!(await checkOwner())) return -1;
    try {
      const snap = await db.collection('players').get();
      return snap.size;
    } catch(e){ console.warn('total players failed', e); return -1; }
  }
  async function fetchPlayerList(){
    if (!(await checkOwner())) return null;
    try {
      const snap = await db.collection('players').get();
      const arr = [];
      snap.forEach(d => { const p = d.data() || {}; arr.push({ pid: d.id, name: p.name || '名無し', monsters: p.monsterCount || 0, updatedAt: p.updatedAt || 0 }); });
      arr.sort((a, b) => b.updatedAt - a.updatedAt);
      return arr;
    } catch(e){ console.warn('player list failed', e); return null; }
  }
  window.MT_ONLINE.checkOwner = checkOwner;
  window.MT_ONLINE.fetchOnlineCount = fetchOnlineCount;
  window.MT_ONLINE.fetchTotalPlayers = fetchTotalPlayers;
  window.MT_ONLINE.fetchPlayerList = fetchPlayerList;

  // ログイン／ログアウト（ポップアップが使えない環境ではリダイレクト方式に切り替える）
  function toggleLogin(){
    if (user){ auth.signOut().then(() => location.reload()); return; }
    // LINEなどのアプリ内ブラウザはログインが失敗しやすいので、先に案内を出す
    if (/Line\/|FBAN|FBAV|Instagram|Twitter for|; wv\)/i.test(navigator.userAgent || '')){
      alert('アプリ内ブラウザではGoogleログインが失敗することがあります。\nメニューの「ブラウザで開く」からSafariやChromeで開いてからログインしてね。\n（このまま続けることもできます）');
    }
    const provider = new firebase.auth.GoogleAuthProvider();
    auth.signInWithPopup(provider).catch(err => {
      console.warn('popup sign-in failed', err);
      const code = err && err.code;
      if (['auth/popup-blocked','auth/operation-not-supported-in-this-environment','auth/internal-error','auth/cancelled-popup-request'].includes(code)){
        auth.signInWithRedirect(provider);
      }
    });
  }
  window.MT_ONLINE.toggleLogin = toggleLogin;
  window.MT_ONLINE.userLabel = () => user ? (user.displayName || 'プレイヤー') : null;
  // フレンド追加時の相手検索（players公開ドキュメントを引く）
  window.MT_ONLINE.lookupPlayer = async (pid) => {
    const s = await db.collection('players').doc(String(pid)).get();
    return s.exists ? s.data() : null;
  };

  // ===== オンラインバトル共通 =====
  function oFighter(sp, level, mon){
    const st = statOf(sp, level);
    const bonus = mon ? mon.bonus : {hp:0, atk:0, def:0, spd:0};
    const maxHp = st.hp + (bonus.hp || 0);
    const fl = flagsOfMon(sp, mon);
    let def = st.def + (bonus.def || 0);
    let spd = st.spd + (bonus.spd || 0);
    if (fl.sturdy) def = Math.floor(def * 1.12);
    if (fl.swift) spd = Math.floor(spd * 1.15);
    const names = (mon && Array.isArray(mon.moves) && mon.moves.length === 2) ? mon.moves : [sp[4], sp[5]];
    const specs = names.map(n => moveSpecOfName(sp, n));
    return { speciesId: sp[0], name: sp[1], dname: (mon && mon.nickname) ? mon.nickname : sp[1], type: sp[2], rank: sp[3], level,
      maxHp, hp: maxHp, atk: st.atk + (bonus.atk || 0), def, spd,
      moves: specs.map(ms => ({ name: ms.name, kind: ms.kind, power: ms.power, pp: ms.pp, status: ms.status || null, stat: ms.stat || null, dir: ms.dir || null, target: ms.target || null })),
      pp: specs.map(ms => ms.pp),
      special: { name: sp[6], power: 160, type: moveTypeOfO(sp, sp[6]) }, gauge: 0, status: null, statusTurns: 0, fainted: false, uid: mon ? mon.uid : 0, ability: abilityOfMon(sp, mon), flags: fl,
      stages: { atk: 0, def: 0, spd: 0 } };
  }
  const MOVE_TYPE_WORDS_O = [
    ['電気', ['電','雷','サンダー','スパーク','ボルト','ビリ']],
    ['火', ['火','炎','フレイム','マグマ','溶岩','バーン','ほのお']],
    ['水', ['水','アクア','バブル','波','シャワー','みず','海','うみ']],
    ['氷', ['氷','雪','フロスト','ブリザード','つらら','こおり','冷']],
    ['草', ['草','リーフ','つる','花','種','はっぱ','木','森']],
    ['岩', ['岩','ロック','ストーン','砂','グランド','地']]
  ];
  function moveTypeOfO(sp, name){
    for (const [t, words] of MOVE_TYPE_WORDS_O) if (words.some(w => name.includes(w))) return t;
    return sp[2];
  }
  function moveSpecOfName(sp, name){
    if (typeof MOVE_POOL !== 'undefined'){
      for (const t of Object.keys(MOVE_POOL)){
        const hit = MOVE_POOL[t].find(p => p.name === name);
        if (hit){
          if (hit.kind === 'damage') return { name, kind:'attack', power: hit.power, pp: hit.rider ? 5 : (hit.power <= 60 ? 25 : hit.power <= 90 ? 15 : hit.power <= 120 ? 10 : 5), status: hit.effect || null, type: t, rider: hit.rider || null };
          if (hit.kind === 'status') return { name, kind:'statusOnly', power: 0, pp: 10, status: hit.effect, type: t, rider: null };
          return { name, kind:'stat', power: 0, pp: hit.amount >= 2 ? 5 : 15, stat: hit.stat, dir: hit.dir, target: hit.target, amount: hit.amount || 1, type: t, rider: null };
        }
      }
    }
    let h = 0; for (const ch of sp[0] + name) h = (h * 31 + ch.charCodeAt(0)) % 997;
    const type = moveTypeOfO(sp, name);
    const healWords = ['回復','恵み','癒し','暖か','お茶','甘い香り'];
    if (healWords.some(w => name.includes(w))) return { name, kind:'heal', power:0, pp:5, type, rider: null };
    const tiers = [60, 80, 100, 120];
    const power = tiers[h % 4];
    const pp = power <= 60 ? 25 : power <= 90 ? 15 : power <= 120 ? 10 : 5;
    let status = null;
    if (name.includes('毒')) status = 'どく';
    else if (['まひ','ビリビリ','放電','電撃','稲妻','雷'].some(w => name.includes(w))) status = 'まひ';
    else if (['炎','ほのお','フレイム','マグマ','溶岩','熱々'].some(w => name.includes(w))) status = 'やけど';
    else if (['雪','氷','こおり','粉雪','冷気','フロスト','ブリザード'].some(w => name.includes(w))) status = 'こおり';
    else if (['眠り','ねむ','子守','歌'].some(w => name.includes(w))) status = 'ねむり';
    else if (['こんらん','混乱','あやしい','フラフラ','超音波'].some(w => name.includes(w))) status = 'こんらん';
    else if (['呪い','のろい'].some(w => name.includes(w))) status = 'のろい';
    let rider = null;
    const r = h % 8;
    if (r === 0) rider = { target:'foe', stat:'def', dir:'down' };
    else if (r === 1) rider = { target:'foe', stat:'atk', dir:'down' };
    else if (r === 2) rider = { target:'self', stat:'atk', dir:'up' };
    return { name, kind:'attack', power, pp, status, type, rider };
  }
  function oStageMult(f, key){
    if (!f.stages) return 1;
    const s = Math.max(-3, Math.min(3, f.stages[key] || 0));
    return Math.pow(1.3, s);
  }
  function oEffSpd(f){ return f.spd * oStageMult(f, 'spd') * (f.status === 'まひ' ? .5 : 1); }
  function oDodge(att, def){
    const a = oEffSpd(att), d = oEffSpd(def);
    if (d <= a) return 0;
    return Math.min(0.25, (d / a - 1) * 0.35);
  }
  function oDamage(att, def, power, mType){
    const mt = mType || att.type;
    const mult = (TYPE_CHART[mt] || []).includes(def.type) ? 2
      : (TYPE_CHART[def.type] || []).includes(mt) ? 0.75 : 1;
    const stab = mt === att.type ? 1.2 : 1;
    const aAtk = att.atk * oStageMult(att, 'atk');
    const dDef = def.def * oStageMult(def, 'def');
    let dmg = Math.floor(((2 * att.level / 5 + 2) * power * stab * aAtk / dDef) / 50) + 2;
    if (att.status === 'やけど') dmg = Math.floor(dmg * 0.7);
    if (def.flags && def.flags.intimidate) dmg = Math.floor(dmg * 0.9);
    if (att.flags && att.flags.powerUp) dmg = Math.floor(dmg * 1.3);
    if (def.flags && def.flags.tough) dmg = Math.floor(dmg / 1.3);
    dmg = Math.max(1, Math.floor(dmg * mult * (0.85 + Math.random() * 0.15)));
    const crit = Math.random() < (att.flags && att.flags.critUp ? 1 / 6 : 1 / 16);
    if (crit) dmg = Math.max(1, Math.floor(dmg * 1.5));
    return { dmg, mult, crit, stab: stab > 1 };
  }
  function oAttack(att, def, mv, log){
    if (att.status === 'ねむり'){
      if (Math.random() < 0.25){ att.status = null; log.push(att.name + 'は目を覚ました！'); }
      else { log.push(att.name + 'は眠っている…'); return; }
    }
    if (att.status === 'こおり'){
      if (Math.random() < 0.25){ att.status = null; log.push(att.name + 'の氷が解けた！'); }
      else { log.push(att.name + 'は凍って動けない！'); return; }
    }
    if (att.status === 'まひ'){
      if (Math.random() < 0.25){ att.status = null; log.push(att.name + 'の まひが治った！'); }
      else if (Math.random() < 0.25){ log.push(att.name + 'はまひして動けない！'); return; }
    }
    if (att.status === 'こんらん'){
      att.statusTurns--;
      if (att.statusTurns <= 0){ att.status = null; log.push(att.name + 'のこんらんが解けた！'); }
      else if (Math.random() < 0.33){
        const selfDmg = Math.max(1, Math.floor(att.maxHp / 10));
        att.hp -= selfDmg;
        log.push(att.name + 'はこんらんして自分を攻撃した！ ' + selfDmg + 'ダメージ');
        if (att.hp <= 0){ att.hp = 0; att.fainted = true; log.push(att.name + 'は倒れた！'); }
        return;
      } else log.push(att.name + 'はこんらんしている…');
    }
    if (mv.kind === 'heal'){
      const heal = Math.floor(att.maxHp * 0.35);
      att.hp = Math.min(att.maxHp, att.hp + heal);
      log.push(att.name + 'の' + mv.name + '！ HPが' + heal + '回復した');
      att.gauge = Math.min(100, att.gauge + 15);
      return;
    }
    if (mv.kind === 'stat'){
      const tgt = mv.target === 'self' ? att : def;
      if (!tgt.stages) tgt.stages = { atk: 0, def: 0, spd: 0 };
      const key = mv.stat, before = tgt.stages[key] || 0;
      tgt.stages[key] = Math.max(-3, Math.min(3, before + (mv.dir === 'up' ? (mv.amount || 1) : -(mv.amount || 1))));
      const label = key === 'atk' ? '攻撃' : key === 'def' ? '防御' : '素早さ';
      log.push(att.name + 'の' + mv.name + '！ ' + tgt.name + 'の' + label + (tgt.stages[key] === before ? 'はもう変わらない' : (mv.amount || 1) >= 2 ? (mv.dir === 'up' ? 'が大きく上がった！' : 'が大きく下がった！') : (mv.dir === 'up' ? 'が少し上がった！' : 'が少し下がった！')));
      att.gauge = Math.min(100, att.gauge + 10);
      return;
    }
    if (mv.kind === 'statusOnly'){
      if (!def.status && !(def.flags && def.flags.immune) && def.hp > 0){
        def.status = mv.status;
        def.statusTurns = mv.status === 'こんらん' ? 3 : (mv.status === 'のろい' || mv.status === 'やどりぎ') ? 4 : 2;
        log.push(att.name + 'の' + mv.name + '！ ' + def.name + 'は' + mv.status + 'になった！');
      } else log.push(att.name + 'の' + mv.name + '！ しかし効かなかった…');
      att.gauge = Math.min(100, att.gauge + 10);
      return;
    }
    if (def.flags && def.flags.evade && Math.random() < 0.1){
      log.push(att.name + 'の' + mv.name + '！ しかし' + def.name + 'は攻撃をかわした！');
      att.gauge = Math.min(100, att.gauge + (att.flags && att.flags.gaugeUp ? 30 : 20));
      return;
    }
    const odk = oDodge(att, def);
    if (odk > 0 && Math.random() < odk){
      log.push(att.name + 'の' + mv.name + '！ しかし' + def.name + 'は素早くかわした！');
      att.gauge = Math.min(100, att.gauge + (att.flags && att.flags.gaugeUp ? 30 : 20));
      return;
    }
    const { dmg, mult, crit, stab } = oDamage(att, def, mv.power, mv.type || att.type);
    let oEndured = false;
    if (def.flags && def.flags.endure && def.hp - dmg <= 0 && def.hp > 1 && Math.random() < 0.3){ def.hp = 1; oEndured = true; }
    else def.hp -= dmg;
    log.push(att.name + 'の' + mv.name + '！ ' + def.name + 'に' + dmg + 'ダメージ' + (crit ? '（急所に当たった！）' : '') + (stab ? '（タイプ一致！）' : '') + (mult > 1 ? '（効果ばつぐん！）' : mult < 1 ? '（いまひとつ…）' : '') + (oEndured ? ' しかし特性で耐えた！' : ''));
    att.gauge = Math.min(100, att.gauge + (att.flags && att.flags.gaugeUp ? 38 : 25));
    def.gauge = Math.min(100, def.gauge + (def.flags && def.flags.gaugeUp ? 23 : 15));
    if (mv.status && !def.status && !(def.flags && def.flags.immune) && def.hp > 0 && Math.random() < 0.3){
      def.status = mv.status;
      def.statusTurns = mv.status === 'こんらん' ? 3 : (mv.status === 'のろい' || mv.status === 'やどりぎ') ? 4 : 2;
      log.push(def.name + 'は' + mv.status + 'になった！');
    }
    if (mv.rider && (mv.rider.target === 'self' ? att.hp > 0 : def.hp > 0)){
      const rt = mv.rider.target === 'self' ? att : def;
      if (rt.hp > 0 && !rt.fainted){
        if (!rt.stages) rt.stages = { atk: 0, def: 0, spd: 0 };
        const key = mv.rider.stat, label = key === 'atk' ? '攻撃' : key === 'def' ? '防御' : '素早さ';
        for (let ri = 0; ri < (mv.rider.amount || 1); ri++){
          const before = rt.stages[key] || 0;
          rt.stages[key] = Math.max(-3, Math.min(3, before + (mv.rider.dir === 'up' ? 1 : -1)));
          if (rt.stages[key] !== before) log.push(rt.name + 'の' + label + (mv.rider.dir === 'up' ? 'が少し上がった！' : 'が少し下がった！'));
        }
      }
    }
    if (def.hp <= 0){ def.hp = 0; def.fainted = true; log.push(def.name + 'は倒れた！'); }
    if (att.hp > 0 && !att.fainted){
      if (att.flags && att.flags.drain){
        const rec = Math.max(1, Math.floor(dmg * 0.3));
        att.hp = Math.min(att.maxHp, att.hp + rec);
        log.push(att.name + 'は体力を吸収した！');
      }
      let reflect = 0;
      if (def.flags && def.flags.thorns) reflect += Math.max(1, Math.floor(def.maxHp / 16));
      if (def.flags && def.flags.counter && def.hp > 0) reflect += Math.max(1, Math.floor(dmg * 0.1));
      if (reflect > 0){
        att.hp -= reflect;
        log.push(att.name + 'は反動で' + reflect + 'ダメージを受けた');
        if (att.hp <= 0){ att.hp = 0; att.fainted = true; log.push(att.name + 'は倒れた！'); }
      }
      if (att.hp > 0 && !att.status && !(att.flags && att.flags.immune) && def.flags){
        let cs = null;
        if (def.flags.contactPoison && Math.random() < 0.25) cs = 'どく';
        else if (def.flags.contactBurn && Math.random() < 0.25) cs = 'やけど';
        else if (def.flags.contactSpore && Math.random() < 0.2) cs = 'ねむり';
        if (cs){ att.status = cs; att.statusTurns = 2; log.push(att.name + 'は' + cs + 'になった！'); }
      }
    }
  }
  function oStatusDamage(f, log, foe){
    if (!f.fainted && (f.status === 'どく' || f.status === 'やけど' || f.status === 'のろい' || f.status === 'やどりぎ')){
      const d = Math.max(1, Math.floor(f.maxHp / (f.status === 'どく' || f.status === 'のろい' ? 8 : 16)));
      f.hp -= d; log.push(f.name + 'は' + f.status + 'のダメージを受けた');
      if (f.status === 'やどりぎ' && foe && !foe.fainted && f.hp > 0){
        foe.hp = Math.min(foe.maxHp, foe.hp + d);
        log.push(foe.name + 'はやどりぎで回復した');
      }
      if (f.status === 'のろい' || f.status === 'やどりぎ'){
        f.statusTurns--;
        if (f.statusTurns <= 0 && f.hp > 0){ log.push(f.name + 'の' + f.status + 'が解けた'); f.status = null; }
      }
      if (f.hp <= 0){ f.hp = 0; f.fainted = true; log.push(f.name + 'は倒れた！'); }
    }
    if (!f.fainted && f.flags && f.flags.regen && f.hp < f.maxHp){
      const rec = Math.max(1, Math.floor(f.maxHp / 16));
      f.hp = Math.min(f.maxHp, f.hp + rec);
      log.push(f.name + 'は少し回復した');
    }
  }
  window.MT_ONLINE.oFighter = oFighter;
  window.MT_ONLINE.oAttack = oAttack;
  window.MT_ONLINE.oStatusDamage = oStatusDamage;
  window.MT_ONLINE.oStageMult = oStageMult;

  function enableOnlineButtons(){
    // バトルメニューが表示中なら、ログイン状態に合わせて描き直す
    if (typeof window.MT_renderBattleMenu === 'function' && document.getElementById('bm-stage')) window.MT_renderBattleMenu();
    if (typeof window.MT_refreshLoginBtn === 'function') window.MT_refreshLoginBtn();
  }
  window.MT_ONLINE.enableOnlineButtons = enableOnlineButtons;
})();

// ===== オンラインロビー＆対戦＆協力ボス（第2部：MT_ONLINE の公開APIを使う） =====
(function(){
  const O = window.MT_ONLINE;
  if (!O || !O.enabled) return;
  let roomCode = null, roomRef = null, unsub = null, isHost = false, mode = 'versus';
  let myRole = 'host', pendingAct = null, rewardedRoom = null, roomCache = null;
  let myTeamSel = [];
  let hbTimer = null, pickSort = 'level', roomGone = false;

  function stopHeartbeat(){ if (hbTimer){ clearInterval(hbTimer); hbTimer = null; } }
  function startHeartbeat(){
    stopHeartbeat();
    hbTimer = setInterval(() => {
      if (!roomRef) return;
      const upd = {}; upd[myRole === 'host' ? 'seenH' : myRole === 'guest2' ? 'seenG2' : 'seenG'] = Date.now();
      roomRef.update(upd).catch(() => {});
    }, 5000);
  }
  function cleanupRoom(){
    stopHeartbeat();
    if (unsub){ unsub(); unsub = null; }
    if (roomRef && isHost) roomRef.delete().catch(() => {});
    roomRef = null; roomCode = null;
  }
  function exitToMenu(){
    window.MT_IN_BATTLE = false;
    cleanupRoom();
    if (window.MT_renderBattleMenu) window.MT_renderBattleMenu();
    else location.reload();
  }

  function root(){ return document.getElementById('battle-root'); }
  function code6(){ const c = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 6; i++) s += c[Math.floor(Math.random() * c.length)]; return s; }

  O.openOnlineLobby = function(m){
    mode = m;
    root().innerHTML =
      '<div class="gold-panel" style="padding:16px;text-align:center">' +
      '<div style="font-size:19px;font-weight:900">' + (m === 'versus' ? 'オンライン対戦' : 'オンライン協力ボス戦') + '</div>' +
      (m === 'boss' ? '<div style="margin-top:10px"><div style="font-size:12px;color:#9fc2ff">ボスの強さ（ルームを作る人が選べます）<br>最大3人で協力！ 敵はボス＋お供2体で、攻撃する相手を選べます</div><div style="display:flex;gap:6px;margin-top:6px">' +
        BOSS_TIERS.map(t => '<button class="btn-3d ' + (bossTier === t.level ? 'btn-gold' : 'btn-blue') + '" data-boss-tier="' + t.level + '" style="flex:1;padding:8px 2px;font-size:12px">【' + t.label + '】<br>Lv.' + t.level + '</button>').join('') + '</div></div>' : '') +
      '<button class="btn-3d btn-gold modal-close" id="ol-create">ルームを作る</button>' +
      (m === 'versus' ? '<button class="btn-3d btn-purple modal-close" id="ol-quick">ランダムマッチ（すぐ対戦）</button>' : '') +
      '<div style="display:flex;gap:8px;margin-top:10px">' +
      '<input id="ol-code" type="text" placeholder="ルームコード" style="flex:1;text-transform:uppercase;background:rgba(8,14,34,.9);color:#fff;border:1.5px solid #3f66b0;border-radius:10px;padding:9px 10px;font-weight:800">' +
      '<button class="btn-3d btn-blue" id="ol-join" style="padding:8px 16px">参加</button></div>' +
      '<div id="ol-msg"></div>' +
      '<button class="btn-3d btn-blue modal-close" id="ol-back">もどる</button></div>';
    document.getElementById('ol-back').addEventListener('click', () => {
      if (window.MT_renderBattleMenu) window.MT_renderBattleMenu(); else location.reload();
    });
    document.querySelectorAll('[data-boss-tier]').forEach(b => b.addEventListener('click', () => { bossTier = Number(b.dataset.bossTier); O.openOnlineLobby(mode); }));
    document.getElementById('ol-create').addEventListener('click', () => pickTeam(true));
    const quickBtn = document.getElementById('ol-quick');
    if (quickBtn) quickBtn.addEventListener('click', () => pickTeam('quick'));
    document.getElementById('ol-join').addEventListener('click', () => {
      const v = document.getElementById('ol-code').value.trim().toUpperCase();
      if (v.length !== 6) return msg('コードは6文字です', true);
      pickTeam(false, v);
    });
  };
  function msg(t, err){
    const m = document.getElementById('ol-msg');
    if (m) m.innerHTML = '<div class="detail-msg' + (err ? ' err' : '') + '" style="margin-top:8px">' + t + '</div>';
  }
  function pickTeam(host, joinCode){
    myTeamSel = [];
    const need = mode === 'versus' ? 3 : 1;
    const sorted = window.MT_sortMonsters ? window.MT_sortMonsters(save.monsters, pickSort) : save.monsters;
    root().innerHTML =
      '<div class="box-count">自分の' + (mode === 'versus' ? '3体' : '1体') + 'を選んでね（' + '0/' + need + '）</div>' +
      '<div style="font-size:11px;color:#9fc2ff;margin-top:2px">キャラを長押しすると能力が見れるよ</div>' +
      '<button class="btn-3d btn-gold modal-close" id="opick-go-top" disabled>決定</button>' +
      '<div style="margin-top:8px"><select id="opick-sort">' + (window.MT_SORT_OPTIONS || '') + '</select></div>' +
      '<div class="party-pick">' + sorted.map(m => {
        const sp = speciesById(m.speciesId);
        return '<div class="box-cell" data-opick="' + m.uid + '"><img src="assets/' + sp[0] + '.jpg" alt="">' +
          '<span class="rank-badge rank-' + sp[3] + '">' + sp[3] + '</span><span class="box-lv">Lv.' + m.level + '</span></div>';
      }).join('') + '</div>' +
      '<button class="btn-3d btn-gold modal-close" id="opick-go" disabled>決定</button>' +
      '<button class="btn-3d btn-blue modal-close" id="opick-back">もどる</button>';
    const sortSel = document.getElementById('opick-sort');
    if (sortSel){
      sortSel.value = pickSort;
      sortSel.addEventListener('change', e => {
        pickSort = e.target.value;
        const keep = myTeamSel.slice();
        pickTeam(host, joinCode);
        myTeamSel = keep;
        root().querySelectorAll('[data-opick]').forEach(c => c.classList.toggle('picked', myTeamSel.includes(Number(c.dataset.opick))));
        root().querySelector('.box-count').textContent = '自分の' + (mode === 'versus' ? '3体' : '1体') + 'を選んでね（' + myTeamSel.length + '/' + need + '）';
        document.querySelectorAll('#opick-go, #opick-go-top').forEach(b => b.disabled = myTeamSel.length !== need);
      });
    }
    document.getElementById('opick-back').addEventListener('click', () => O.openOnlineLobby(mode));
    root().querySelectorAll('[data-opick]').forEach(c => { if (window.MT_attachLongPress) window.MT_attachLongPress(c, Number(c.dataset.opick)); c.addEventListener('click', () => {
      const uid = Number(c.dataset.opick);
      if (window.MT_lpFired === uid){ window.MT_lpFired = null; return; }
      const i = myTeamSel.indexOf(uid);
      if (i >= 0) myTeamSel.splice(i, 1);
      else if (myTeamSel.length < need) myTeamSel.push(uid);
      c.classList.toggle('picked', myTeamSel.includes(uid));
      root().querySelector('.box-count').textContent = '自分の' + (mode === 'versus' ? '3体' : '1体') + 'を選んでね（' + myTeamSel.length + '/' + need + '）';
      document.querySelectorAll('#opick-go, #opick-go-top').forEach(b => b.disabled = myTeamSel.length !== need);
    }); });
    const goFn = () => {
      if (host === 'quick') quickJoinOrCreate();
      else if (host) createRoom(false);
      else joinRoom(joinCode);
    };
    document.getElementById('opick-go').addEventListener('click', goFn);
    document.getElementById('opick-go-top').addEventListener('click', goFn);
  }
  async function quickJoinOrCreate(){
    if (!O.ready) return msg('ログイン中です…少し待ってね', true);
    try {
      const qs = await O.db.collection('rooms')
        .where('quick', '==', true).where('status', '==', 'waiting')
        .orderBy('createdAt').limit(5).get();
      for (const doc of qs.docs){
        const d = doc.data();
        if (d.host && d.host.uid !== O.uid){ joinRoom(doc.id); return; }
      }
    } catch (e) { /* クエリ失敗時は自分がホストになる */ }
    createRoom(true);
  }
  function myFighters(){
    return myTeamSel.map(uid => {
      const m = save.monsters.find(x => x.uid === uid);
      return O.oFighter(speciesById(m.speciesId), m.level, m);
    });
  }
  const BOSS_TIERS = [
    { level: 30, label: '強敵級' }, { level: 50, label: '魔王級' },
    { level: 80, label: '終焉級' }, { level: 100, label: '神話級' }
  ];
  const BOSS_POOL_S = ['bahamuuto', 'shinryuu', 'enma', 'nekuromansaa', 'hekatonkeiru', 'uroborosu', 'ririsu', 'banshii'];
  const BOSS_POOL_Z = ['omegadoragon', 'abisuzero', 'shinrabanshou', 'jinraishin', 'abusoryuutozero', 'kosumoendo', 'infinitifenikkusu'];
  let bossTier = 50;
  let pendingInvitePid = null;
  function bossForTier(tier){
    const pool = tier >= 80 ? BOSS_POOL_Z : BOSS_POOL_S;
    const id = pool[Math.floor(Math.random() * pool.length)];
    const t = BOSS_TIERS.find(x => x.level === tier) || BOSS_TIERS[1];
    return { id, level: tier, label: t.label, hpMul: tier >= 80 ? 1.5 : 2.2 };
  }
  async function createRoom(quick){
    if (!O.ready) return msg('ログイン中です…少し待ってね', true);
    if (window.MT_setLoading) window.MT_setLoading(true, 'ルームを作成中…');
    roomCode = code6(); isHost = true; roomGone = false; myRole = 'host'; pendingAct = null;
    const invitedPid = pendingInvitePid; pendingInvitePid = null;
    roomRef = O.db.collection('rooms').doc(roomCode);
    const me = { uid: O.uid, name: save.name, playerId: save.playerId };
    const data = { mode, status:'waiting', host: me, guest: null, quick: !!quick, seenH: Date.now(), seenG: null, log:['ルームが作られました'], createdAt: Date.now() };
    if (mode === 'versus'){ data.teamH = myFighters(); data.teamG = null; data.iH = 0; data.iG = 0; data.actions = { host:null, guest:null }; data.winner = null; }
    else {
      const b = bossForTier(bossTier);
      data.boss = O.oFighter(speciesById(b.id), b.level, null);
      data.boss.maxHp = Math.floor(data.boss.maxHp * b.hpMul); data.boss.hp = data.boss.maxHp;
      data.log.push('【' + b.label + '】Lv.' + b.level + ' ' + data.boss.name + ' が現れた！');
      data.pH = { team: myFighters(), idx: 0 }; data.pG = null;
      data.guest2 = null; data.pG2 = null; data.seenG2 = null;
      const glv = Math.max(10, b.level - 10);
      data.foes = BOSS_POOL_S.filter(id => id !== b.id).sort(() => Math.random() - 0.5).slice(0, 2).map(id => O.oFighter(speciesById(id), glv, null));
      data.actions = { host:null, guest:null, guest2:null }; data.winner = null;
    }
    await roomRef.set(data);
    if (invitedPid){
      try { await O.db.collection('trades').add({ kind: 'mail', mtype: 'invite', to: String(invitedPid), from: save.playerId, fromName: save.name, room: roomCode, at: Date.now() }); } catch(e) { console.warn('invite mail failed', e); }
    }
    if (window.MT_setLoading) window.MT_setLoading(false);
    watchRoom();
    startHeartbeat();
    root().innerHTML = '<div class="gold-panel" style="padding:22px;text-align:center">' +
      (quick
        ? '<div style="font-size:19px;font-weight:900">マッチング中…</div>' +
          '<div style="font-size:13px;margin-top:8px">対戦相手を探しています…</div>'
        : '<div style="font-size:15px;color:#cfe0ff">ルームコード</div>' +
          '<div style="font-size:34px;font-weight:900;letter-spacing:4px;color:#ffd94d">' + roomCode + '</div>' +
          '<div style="font-size:13px;margin-top:8px">相手が参加するのを待っています…</div>' +
          (invitedPid ? '<div style="font-size:13px;margin-top:6px;color:#ffd94d">フレンドに招待メールを送りました</div>' : '')) +
      '<button class="btn-3d btn-blue modal-close" id="ol-cancel">やめる（もどる）</button></div>';
    document.getElementById('ol-cancel').addEventListener('click', exitToMenu);
  }
  async function joinRoom(code){
    if (!O.ready) return;
    if (window.MT_setLoading) window.MT_setLoading(true, 'ルームに接続中…');
    roomCode = code; isHost = false; roomGone = false;
    roomRef = O.db.collection('rooms').doc(code);
    const snap = await roomRef.get();
    if (!snap.exists){ if (window.MT_setLoading) window.MT_setLoading(false); root().innerHTML = ''; O.openOnlineLobby(mode); return msg2('そのルームは見つかりませんでした'); }
    const d = snap.data();
    if (d.status !== 'waiting'){ if (window.MT_setLoading) window.MT_setLoading(false); root().innerHTML = ''; O.openOnlineLobby(mode); return msg2('そのルームはもう始まっています'); }
    const me = { uid: O.uid, name: save.name, playerId: save.playerId };
    if (d.mode === 'versus'){ myRole = 'guest'; await roomRef.update({ guest: me, teamG: myFighters(), status:'fighting', seenG: Date.now(), log:['対戦開始！'] }); }
    else if (!d.guest){ myRole = 'guest'; await roomRef.update({ guest: me, pG: { team: myFighters(), idx: 0 }, seenG: Date.now() }); }
    else if (!d.guest2){ myRole = 'guest2'; await roomRef.update({ guest2: me, pG2: { team: myFighters(), idx: 0 }, seenG2: Date.now() }); }
    else { if (window.MT_setLoading) window.MT_setLoading(false); root().innerHTML = ''; O.openOnlineLobby(mode); return msg2('そのルームは満員です'); }
    if (window.MT_setLoading) window.MT_setLoading(false);
    watchRoom();
    startHeartbeat();
  }
  function msg2(t){ const el = document.getElementById('ol-msg'); if (el) el.innerHTML = '<div class="detail-msg err" style="margin-top:8px">' + t + '</div>'; }

  function watchRoom(){
    if (unsub) unsub();
    unsub = roomRef.onSnapshot(snap => {
      if (!snap.exists){
        if (!roomGone){
          roomGone = true;
          stopHeartbeat();
          root().innerHTML = '<div class="gold-panel" style="padding:22px;text-align:center">' +
            '<div style="font-size:16px;font-weight:900">ルームが解散しました</div>' +
            '<button class="btn-3d btn-gold modal-close" id="ol-gone">バトルメニューへ</button></div>';
          document.getElementById('ol-gone').addEventListener('click', exitToMenu);
        }
        return;
      }
      const d = snap.data();
      roomCache = d;
      if (d.status === 'waiting' && d.mode === 'boss'){ renderBossWaiting(d); return; }
      if (d.status === 'fighting'){
        let stale = false;
        if (d.mode === 'boss'){
          const seens = myRole === 'host' ? [d.guest ? d.seenG : null, d.guest2 ? d.seenG2 : null] : [d.seenH];
          stale = seens.some(s => s && Date.now() - s > 25000);
        } else {
          const foeSeen = isHost ? d.seenG : d.seenH;
          stale = !!(foeSeen && Date.now() - foeSeen > 25000);
        }
        if (stale){
          stopHeartbeat();
          root().innerHTML = '<div class="gold-panel" style="padding:22px;text-align:center">' +
            '<div style="font-size:16px;font-weight:900">相手の接続が切れたみたいです</div>' +
            '<button class="btn-3d btn-gold modal-close" id="ol-disc">バトルメニューへ</button></div>';
          document.getElementById('ol-disc').addEventListener('click', exitToMenu);
          return;
        }
      }
      if (d.status === 'fighting' || d.status === 'done') renderRoom(d);
      if (d.status === 'done' && d.mode === 'boss' && d.winner === 'coop' && rewardedRoom !== roomCode){ rewardedRoom = roomCode; rewardBoss(d.boss, d.foes || []); }
      if (isHost && d.status === 'fighting') maybeResolve(d);
    });
  }
  function hpPanelO(f, cls, label){
    const pct = Math.max(0, Math.round(f.hp / f.maxHp * 100));
    return '<div class="hp-panel ' + cls + '"><div>' + label + ' ' + (f.dname || f.name) + ' Lv.' + f.level +
      '<span class="type-badge type-' + f.type + '" style="margin-left:6px">' + f.type + 'タイプ</span>' +
      (f.status ? '<span class="status-tag">' + f.status + '</span>' : '') + '</div>' +
      '<div style="margin-top:2px">HP ' + Math.max(0, f.hp) + ' / ' + f.maxHp + '</div>' +
      '<div class="hp-bar"><i class="' + (pct <= 25 ? 'low' : '') + '" style="width:' + pct + '%"></i></div>' +
      '<div class="gauge-bar"><i style="width:' + f.gauge + '%"></i></div></div>';
  }
  function renderBossWaiting(d){
    const members = [['ホスト', d.host], ['ゲスト', d.guest], ['ゲスト2', d.guest2]].filter(([, u]) => u);
    root().innerHTML = '<div class="gold-panel" style="padding:20px;text-align:center">' +
      '<div style="font-size:15px;color:#cfe0ff">ルームコード</div>' +
      '<div style="font-size:32px;font-weight:900;letter-spacing:4px;color:#ffd94d">' + roomCode + '</div>' +
      '<div style="margin:10px 0">' + members.map(([l, u]) => '<div style="margin:3px 0">' + l + '：' + u.name + '</div>').join('') + '</div>' +
      '<div style="font-size:13px">参加者 ' + members.length + ' / 3人（2人以上で開始できます）</div>' +
      (isHost ? '<button class="btn-3d btn-gold modal-close" id="o-start"' + (members.length < 2 ? ' disabled' : '') + '>バトル開始！</button>'
              : '<div class="box-count" style="margin-top:8px">ホストが開始するのを待っています…</div>') +
      '<button class="btn-3d btn-blue modal-close" id="ol-cancel">やめる（もどる）</button></div>';
    const st = document.getElementById('o-start');
    if (st) st.addEventListener('click', async () => { await roomRef.update({ status:'fighting', log:['協力ボス戦開始！'] }); });
    document.getElementById('ol-cancel').addEventListener('click', exitToMenu);
  }
  function renderRoom(d){
    window.MT_IN_BATTLE = d.status === 'fighting';
    if (d.mode === 'versus') renderVersusRoom(d); else renderBossRoom(d);
  }
  function myActive(d){
    if (d.mode === 'versus') return isHost ? d.teamH[d.iH] : d.teamG[d.iG];
    const P = myRole === 'host' ? d.pH : myRole === 'guest2' ? d.pG2 : d.pG;
    return P ? P.team[P.idx] : null;
  }
  function oBadge(t){ return t ? '<span class="type-badge type-' + t + '">' + t + '</span>' : ''; }
  function oSpecInfo(mv){
    if (!mv) return '';
    if (mv.kind === 'heal') return 'HP回復';
    if (mv.kind === 'statusOnly') return mv.status + 'にする';
    if (mv.kind === 'stat') return (mv.target === 'self' ? '自分の' : '相手の') + (mv.stat === 'atk' ? '攻撃' : mv.stat === 'def' ? '防御' : '素早さ') + (mv.dir === 'up' ? '↑' : '↓') + (mv.amount >= 2 ? '×2' : '');
    let s = '';
    if (mv.status) s = mv.status + '30%';
    if (mv.rider) s += (s ? '・' : '') + (mv.rider.target === 'self' ? '自分の' : '相手の') + (mv.rider.stat === 'atk' ? '攻撃' : mv.rider.stat === 'def' ? '防御' : '素早さ') + (mv.rider.dir === 'up' ? '↑' : '↓');
    return s;
  }
  function actionButtons(d, f){
    const myKey = myRole;
    if (d.status === 'done') return '<div class="detail-msg">' + (d.winner === myRole ? '勝ちました！' : d.winner === 'coop' ? 'ボスを倒した！' : '負けてしまいました…') + '</div><button class="btn-3d btn-gold modal-close" id="o-exit">バトルメニューへ</button>';
    if (d.actions[myKey]) return '<div class="box-count">みんなの入力を待っています…</div>';
    if (d.mode === 'boss' && f && f.fainted) return '<div class="box-count">倒れてしまった…仲間の戦いを見守ろう</div>';
    if (d.mode === 'boss' && pendingAct){
      const foes = [d.boss].concat(d.foes || []);
      return '<div class="box-count">攻撃する相手を選んでね</div><div class="battle-actions">' +
        foes.map((e, i) => '<button class="btn-3d btn-red" data-otarget="' + i + '"' + (e.fainted ? ' disabled' : '') + '>' + (i === 0 ? 'ボス：' : 'お供：') + e.name + ' Lv.' + e.level + '<br><small>HP ' + Math.max(0, e.hp) + '/' + e.maxHp + '</small></button>').join('') +
        '<button class="btn-3d btn-blue" data-otarget="back">もどる</button></div>';
    }
    return '<div class="battle-actions">' +
      f.moves.map((mv, i) => '<button class="btn-3d btn-blue" data-oact="move:' + i + '"' + (f.pp[i] <= 0 ? ' disabled' : '') + '>' + mv.name + ' ' + oBadge(mv.type) + '<br><small>' + (mv.kind === 'heal' ? '回復' : mv.kind === 'attack' ? '威力' + mv.power : '変化') + ' PP ' + f.pp[i] + '/' + mv.pp + (oSpecInfo(mv) ? ' / ' + oSpecInfo(mv) : '') + '</small></button>').join('') +
      (f.pp.every(p => p <= 0) ? '<button class="btn-3d btn-red" data-oact="move:tataku">たたく<br><small>威力10 PP ∞</small></button>' : '') +
      '<button class="btn-3d btn-gold" data-oact="special"' + (f.gauge < 100 ? ' disabled' : '') + '>' + f.special.name + '（必殺技・威力160）' + oBadge(f.special.type) + '</button>' +
      (d.mode === 'boss' ? '<button class="btn-3d btn-purple" data-oact="heal">回復アイテム（' + (save.items.heal || 0) + '）</button>' +
      '<button class="btn-3d btn-red" data-oact="revive">蘇生アイテム（' + (save.items.revive || 0) + '）</button>' +
      '<button class="btn-3d btn-green" data-oact="pp">PP回復アイテム（' + (save.items.pp || 0) + '）</button>' : '') +
      (d.mode === 'versus' ? (() => {
        const team = myRole === 'host' ? d.teamH : d.teamG;
        const idx = myRole === 'host' ? d.iH : d.iG;
        return team.map((m, i) => [m, i]).filter(([, i]) => i !== idx && !team[i].fainted)
          .map(([m, i]) => '<button class="btn-3d btn-purple" data-oswitch="' + i + '">' + m.name + 'と交代<br><small>HP ' + Math.max(0, m.hp) + '/' + m.maxHp + '</small></button>').join('');
      })() : '') +
      '</div>';
  }
  function bindActions(d){
    const exitBtn = document.getElementById('o-exit');
    if (exitBtn) exitBtn.addEventListener('click', exitToMenu);
    const quitBtn = document.getElementById('o-quit');
    if (quitBtn) quitBtn.addEventListener('click', async () => {
      try {
        if (roomCache && roomCache.status === 'fighting'){
          if (roomCache.mode === 'versus') await roomRef.update({ status:'done', winner: myRole === 'host' ? 'guest' : 'host' });
          else if (myRole === 'host') await roomRef.update({ status:'done', winner:'boss' });
          else {
            const key = myRole === 'guest2' ? 'pG2' : 'pG';
            const P = roomCache[key];
            if (P){ const team = P.team.map(f => Object.assign({}, f)); team[P.idx].fainted = true; team[P.idx].hp = 0; const upd = {}; upd[key + '.team'] = team; await roomRef.update(upd); }
          }
        }
      } catch(e) {}
      exitToMenu();
    });
    root().querySelectorAll('[data-oswitch]').forEach(b => b.addEventListener('click', async () => {
      const upd = {}; upd['actions.' + myRole] = { type:'switch', idx: Number(b.dataset.oswitch) };
      await roomRef.update(upd);
    }));
    root().querySelectorAll('[data-otarget]').forEach(b => b.addEventListener('click', async () => {
      if (b.dataset.otarget === 'back'){ pendingAct = null; renderRoom(d); return; }
      const act = Object.assign({}, pendingAct, { target: Number(b.dataset.otarget) });
      pendingAct = null;
      const upd = {}; upd['actions.' + myRole] = act;
      await roomRef.update(upd);
    }));
    root().querySelectorAll('[data-oact]').forEach(b => b.addEventListener('click', async () => {
      const v = b.dataset.oact;
      let act;
      if (v === 'special') act = { type:'special' };
      else if (v === 'heal'){ if ((save.items.heal || 0) <= 0) return; save.items.heal--; persist(); act = { type:'item-heal' }; }
      else if (v === 'revive'){ if ((save.items.revive || 0) <= 0) return; save.items.revive--; persist(); act = { type:'item-revive' }; }
      else if (v === 'pp'){ if ((save.items.pp || 0) <= 0) return; save.items.pp--; persist(); act = { type:'item-pp' }; }
      else { const ri = v.split(':')[1]; act = { type:'move', idx: ri === 'tataku' ? 'tataku' : Number(ri) }; }
      if (d.mode === 'boss' && (act.type === 'special' || act.type === 'move')){
        const me = myActive(d);
        const mv = act.type === 'special' ? { kind:'attack' } : act.idx === 'tataku' ? { kind:'attack' } : (me ? me.moves[act.idx] : null);
        if (mv && (mv.kind === 'attack' || mv.kind === 'statusOnly' || (mv.kind === 'stat' && mv.target === 'foe'))){ pendingAct = act; renderRoom(d); return; }
      }
      const upd = {}; upd['actions.' + myRole] = act;
      await roomRef.update(upd);
    }));
  }
  // ===== オンラインバトルのエフェクト（HP変化を見て再生） =====
  let fxPrevHp = null, fxPrevGauge = null, fxPrevSp = null, fxRoomKey = null;
  function oFxNum(el, text, cls){
    if (!el) return;
    const pop = document.createElement('div');
    pop.className = 'dmg-num ' + (cls || '');
    pop.style.left = '50%'; pop.style.top = '30%'; pop.style.marginLeft = '-30px';
    pop.textContent = text;
    el.appendChild(pop);
    setTimeout(() => pop.remove(), 2250);
  }
  function oFxBurst(el, n, color){
    if (!el) return;
    for (let i = 0; i < n; i++){
      const p = document.createElement('div');
      const sz = 11 + Math.random() * 13;
      p.style.cssText = 'position:absolute;z-index:6;left:50%;top:45%;width:' + sz + 'px;height:' + sz + 'px;border-radius:50%;background:' + color + ';pointer-events:none';
      el.appendChild(p);
      const ang = (Math.PI * 2 * i) / n + Math.random() * .5, dist = 65 + Math.random() * 90;
      if (p.animate){
        const anim = p.animate([{ transform: 'translate(0,0)', opacity: 1 }, { transform: 'translate(' + (Math.cos(ang) * dist).toFixed(0) + 'px,' + (Math.sin(ang) * dist).toFixed(0) + 'px)', opacity: 0 }], { duration: 1000 + Math.random() * 450, easing: 'ease-out' });
        anim.onfinish = () => p.remove();
      } else setTimeout(() => p.remove(), 1500);
    }
  }
  function oFxApply(d, elems){
    const key = (d.code || '') + ':' + d.mode;
    const cur = {}, curG = {}, curS = {};
    for (const k of Object.keys(elems)){ cur[k] = elems[k].f.hp; curG[k] = elems[k].f.gauge || 0; curS[k] = elems[k].f.speciesId; }
    if (fxRoomKey === key && fxPrevHp){
      let specialUsed = false;
      for (const k of Object.keys(elems)) if ((fxPrevGauge[k] || 0) >= 100 && (curG[k] || 0) < 100) specialUsed = true;
      for (const k of Object.keys(elems)){
        if (fxPrevSp[k] !== curS[k]) continue;
        const before = fxPrevHp[k]; if (before === undefined) continue;
        const diff = Math.round(cur[k] - before);
        const el = elems[k].el; if (!el) continue;
        if (diff < 0){
          const img = el.querySelector('img');
          if (img){ img.style.animation = 'none'; void img.offsetWidth; img.style.animation = 'hitflash .45s ease'; }
          oFxNum(el, String(-diff), -diff >= 120 ? 'dmg-big' : -diff < 25 ? 'dmg-small' : '');
          oFxBurst(el, specialUsed ? 56 : 32, specialUsed ? '#ffd54f' : '#90caf9');
          if (cur[k] <= 0 && el.classList.contains('fighter')) el.classList.add('faint');
        } else if (diff > 0){
          oFxNum(el, '+' + diff, 'heal-num');
        }
      }
      if (specialUsed){
        const stage = root().querySelector('.battle-stage');
        if (stage){ const fl = document.createElement('div'); fl.className = 'fx-flash'; stage.appendChild(fl); setTimeout(() => fl.remove(), 520); }
      }
    }
    fxRoomKey = key; fxPrevHp = cur; fxPrevGauge = curG; fxPrevSp = curS;
  }
  function renderVersusRoom(d){
    const foe = isHost ? d.teamG[d.iG] : d.teamH[d.iH];
    const me = myActive(d);
    root().innerHTML =
      '<div class="battle-stage">' + hpPanelO(foe, 'enemy', '相手') + hpPanelO(me, 'mine', '自分') +
      '<div class="fighter enemy"><img src="assets/' + foe.speciesId + '.jpg" alt=""></div>' +
      '<div class="fighter mine"><img src="assets/' + me.speciesId + '.jpg" alt=""></div></div>' +
      '<div class="battle-log">' + (d.log || []).slice(-12).join('<br>') + '</div>' +
      '<div id="o-actions">' + actionButtons(d, me) + '</div>' +
      (d.status === 'fighting' ? '<button class="btn-3d btn-red modal-close" id="o-quit" style="margin-top:8px">やめる（もどる）</button>' : '');
    bindActions(d);
    const blv = root().querySelector('.battle-log');
    if (blv) blv.scrollTop = blv.scrollHeight;
    oFxApply(d, { foe: { f: foe, el: root().querySelector('.fighter.enemy') }, me: { f: me, el: root().querySelector('.fighter.mine') } });
  }
  function renderBossRoom(d){
    const me = myActive(d);
    if (!me){ root().innerHTML = '<div class="box-count">読み込み中…</div>'; return; }
    const foes = d.foes || [];
    const allies = [['ホスト', d.host, d.pH, 'host'], ['ゲスト', d.guest, d.pG, 'guest'], ['ゲスト2', d.guest2, d.pG2, 'guest2']]
      .filter(([, u, P, r]) => u && P && r !== myRole)
      .map(([l, u, P]) => { const f = P.team[P.idx]; return '<div class="box-count" style="margin-top:4px">仲間（' + l + '・' + u.name + '）：' + (f ? f.name + ' HP ' + Math.max(0, f.hp) + '/' + f.maxHp + (f.fainted ? '（倒れた）' : '') : '') + '</div>'; }).join('');
    root().innerHTML =
      '<div class="battle-stage">' + hpPanelO(d.boss, 'enemy', 'ボス') + hpPanelO(me, 'mine', '自分') +
      '<div class="fighter enemy"><img src="assets/' + d.boss.speciesId + '.jpg" alt=""></div>' +
      '<div class="fighter mine"><img src="assets/' + me.speciesId + '.jpg" alt=""></div></div>' +
      (foes.length ? '<div style="display:flex;gap:8px;margin-top:8px">' + foes.map((e, ei) =>
        '<div style="flex:1;position:relative" data-oguard="' + ei + '">' + hpPanelO(e, 'enemy', 'お供') + '<img src="assets/' + e.speciesId + '.jpg" alt="" style="width:100%;height:84px;object-fit:cover;border-radius:10px;margin-top:4px"></div>').join('') + '</div>' : '') +
      allies +
      '<div class="battle-log">' + (d.log || []).slice(-12).join('<br>') + '</div>' +
      '<div id="o-actions">' + actionButtons(d, me) + '</div>' +
      (d.status === 'fighting' ? '<button class="btn-3d btn-red modal-close" id="o-quit" style="margin-top:8px">やめる（もどる）</button>' : '');
    bindActions(d);
    const bl = root().querySelector('.battle-log');
    if (bl) bl.scrollTop = bl.scrollHeight;
    const fxElems = { boss: { f: d.boss, el: root().querySelector('.fighter.enemy') }, me: { f: me, el: root().querySelector('.fighter.mine') } };
    foes.forEach((e, ei) => { fxElems['guard' + ei] = { f: e, el: root().querySelector('[data-oguard="' + ei + '"]') }; });
    oFxApply(d, fxElems);
  }
  async function maybeResolve(d){
    if (d.mode === 'boss'){
      const parts = [['host', d.pH], ['guest', d.pG]];
      if (d.pG2) parts.push(['guest2', d.pG2]);
      const ready = parts.every(([k, P]) => d.actions[k] || (P && P.team.every(f => f.fainted)));
      if (!ready) return;
    } else if (!d.actions.host || !d.actions.guest) return;
    const log = [];
    if (d.mode === 'versus') resolveVersus(d, log); else resolveBoss(d, log);
    d.log = (d.log || []).concat(log).slice(-48);
    d.actions = { host: null, guest: null, guest2: null };
    await roomRef.set(d);
  }
  function applyAction(att, def, act, log, team){
    if (!att || att.fainted) return;
    if (act.type === 'special'){
      if (att.gauge < 100) return;
      att.gauge = 0;
      const mv = { name: att.special.name, kind:'attack', power: att.special.power, status: null };
      O.oAttack(att, def, mv, log);
    } else if (act.type === 'move'){
      if (act.idx === 'tataku'){ O.oAttack(att, def, { name:'たたく', kind:'attack', power:10, status:null, type:'なし', rider:null }, log); return; }
      const mv = att.moves[act.idx];
      if (!mv || att.pp[act.idx] <= 0) return;
      att.pp[act.idx]--;
      O.oAttack(att, def, mv, log);
    } else if (act.type === 'item-heal'){
      att.hp = Math.min(att.maxHp, att.hp + Math.floor(att.maxHp / 2));
      log.push(att.name + 'は回復アイテムでHPが回復した！');
    } else if (act.type === 'item-pp'){
      att.pp = att.pp.map((p, i) => Math.min(att.moves[i].pp, p + 10));
      log.push(att.name + 'の技のPPが回復した！');
    } else if (act.type === 'item-revive'){
      const t = (team || []).find(f => f.fainted);
      if (t){ t.fainted = false; t.hp = Math.floor(t.maxHp / 2); t.status = null; log.push(t.name + 'が復活した！'); }
      else log.push('復活できる仲間はいなかった');
    }
  }
  function resolveVersus(d, log){
    let H = d.teamH[d.iH], G = d.teamG[d.iG];
    let hSwitched = false, gSwitched = false;
    if (d.actions.host && d.actions.host.type === 'switch'){ d.iH = d.actions.host.idx; hSwitched = true; H = d.teamH[d.iH]; log.push(d.host.name + 'は' + H.name + 'に交代した！'); }
    if (d.actions.guest && d.actions.guest.type === 'switch'){ d.iG = d.actions.guest.idx; gSwitched = true; G = d.teamG[d.iG]; log.push(d.guest.name + 'は' + G.name + 'に交代した！'); }
    const spdOf = f => f.spd * O.oStageMult(f, 'spd') * (f.status === 'まひ' ? .5 : 1);
    const order = spdOf(H) >= spdOf(G)
      ? [['host', H, G], ['guest', G, H]] : [['guest', G, H], ['host', H, G]];
    for (const [key, att, def] of order){
      if ((key === 'host' && hSwitched) || (key === 'guest' && gSwitched)) continue;
      if (!att.fainted && !def.fainted) applyAction(att, def, d.actions[key], log, key === 'host' ? d.teamH : d.teamG);
    }
    for (const f of [H, G]) if (!f.fainted && f.flags && f.flags.spCharge) f.gauge = Math.min(100, f.gauge + 10);
    O.oStatusDamage(H, log, G); O.oStatusDamage(G, log, H);
    if (G.fainted){ const n = d.teamG.findIndex(f => !f.fainted); if (n === -1){ d.status = 'done'; d.winner = 'host'; log.push('ホストの勝ち！'); } else { d.iG = n; log.push('相手は' + d.teamG[n].name + 'をくりだした！'); } }
    if (H.fainted){ const n = d.teamH.findIndex(f => !f.fainted); if (n === -1){ d.status = 'done'; d.winner = 'guest'; log.push('ゲストの勝ち！'); } else { d.iH = n; log.push('ホストは' + d.teamH[n].name + 'をくりだした！'); } }
  }
  function resolveBoss(d, log){
    const foes = [d.boss].concat(d.foes || []);
    const parts = [['host', d.pH], ['guest', d.pG]];
    if (d.pG2) parts.push(['guest2', d.pG2]);
    const units = [];
    for (const [key, P] of parts){ const f = P.team[P.idx]; if (f && !f.fainted) units.push({ side:'p', key, f, team: P.team, act: d.actions[key] }); }
    for (const e of foes) if (!e.fainted) units.push({ side:'e', f: e });
    const spdOf = f => f.spd * O.oStageMult(f, 'spd') * (f.status === 'まひ' ? .5 : 1);
    units.sort((a, b) => spdOf(b.f) - spdOf(a.f));
    for (const u of units){
      if (u.f.fainted) continue;
      if (u.side === 'p'){
        if (!u.act) continue;
        let tgt = null;
        if (u.act.type === 'move' || u.act.type === 'special'){
          tgt = foes[u.act.target || 0];
          if (!tgt || tgt.fainted) tgt = foes.find(e => !e.fainted);
          if (!tgt) break;
        }
        applyAction(u.f, tgt || foes[0], u.act, log, u.team);
      } else {
        const targets = parts.map(([, P]) => P.team[P.idx]).filter(f => f && !f.fainted);
        if (!targets.length) break;
        const t = targets[Math.floor(Math.random() * targets.length)];
        const b = u.f;
        const useSpecial = b.gauge >= 100;
        const mv = useSpecial ? { name: b.special.name, kind:'attack', power: b.special.power, status: null } : b.moves[Math.floor(Math.random() * b.moves.length)];
        if (useSpecial) b.gauge = 0;
        O.oAttack(b, t, mv, log);
      }
    }
    for (const [, P] of parts){ const f = P.team[P.idx]; if (f && !f.fainted && f.flags && f.flags.spCharge) f.gauge = Math.min(100, f.gauge + 10); }
    for (const e of foes) if (!e.fainted && e.flags && e.flags.spCharge) e.gauge = Math.min(100, e.gauge + 10);
    for (const [, P] of parts){ const f = P.team[P.idx]; if (f) O.oStatusDamage(f, log, foes.find(e => !e.fainted) || d.boss); }
    for (const e of foes){ if (!e.fainted){ const t = parts.map(([, P]) => P.team[P.idx]).find(f => f && !f.fainted); if (t) O.oStatusDamage(e, log, t); } }
    if (foes.every(e => e.fainted)){ d.status = 'done'; d.winner = 'coop'; log.push('敵を全て倒した！'); }
    else if (parts.every(([, P]) => P.team.every(f => f.fainted))){ d.status = 'done'; d.winner = 'boss'; log.push('全滅してしまった…'); }
  }
  function rewardBoss(boss, foes){
    // 自分の参加モンスターに経験値（ボスの強さに応じて）、コイン100（各プレイヤーが自分の端末で受け取る）
    save.coins += boss ? boss.level * 5 : 100;
    const RANK_EXP = { E:55, D:85, C:140, B:225, A:370, S:620, Z:1150 };
    let expGain = boss ? Math.round((RANK_EXP[boss.rank] || 58) * (0.6 + boss.level / 12)) : 120;
    for (const e of (foes || [])){ expGain += Math.round((RANK_EXP[e.rank] || 58) * (0.6 + e.level / 12)); save.coins += e.level * 2; }
    for (const uid of myTeamSel){
      const m = save.monsters.find(x => x.uid === uid);
      if (!m) continue;
      m.exp += Math.round(expGain * (1 + (m.affection || 0) / 400)); m.affection = Math.min(100, (m.affection || 0) + 2);
      while (m.level < LEVEL_CAP && m.exp >= expNeedFor(m.level, speciesById(m.speciesId)[3])){ m.exp -= expNeedFor(m.level, speciesById(m.speciesId)[3]); m.level++; }
    }
    persist();
    if (O.uploadSave) O.uploadSave();
  }
})();

// ===== 交換の送受信（第3部：Firestore経由・同ランク同士のみ） =====
(function(){
  const O = window.MT_ONLINE;
  if (!O || !O.enabled) return;
  let started = false;
  const seenDone = new Set(JSON.parse(localStorage.getItem('mt-trade-done') || '[]'));

  function monsterData(m){
    return { speciesId: m.speciesId, level: m.level, exp: m.exp || 0, affection: m.affection || 0, bonus: m.bonus, ability: m.ability || null };
  }
  function addMonsterFromData(d){
    save.monsters.push({ uid: save.nextUid++, speciesId: d.speciesId, level: d.level, exp: d.exp || 0, affection: d.affection || 0, bonus: d.bonus || {hp:0, atk:0, def:0, spd:0}, ability: d.ability || rollAbilityFor(speciesById(d.speciesId)) });
    persist();
    if (typeof renderBox === 'function') renderBox();
  }
  async function flushOffers(){
    if (!O.ready || !save.tradeOffers) return;
    for (const o of save.tradeOffers){
      if (o.sentId) continue;
      const m = save.monsters.find(x => x.uid === o.uid);
      if (!m){ o.sentId = 'dropped'; continue; }
      if (['S','Z'].includes(speciesById(m.speciesId)[3])){ o.sentId = 'dropped'; continue; }
      const ref = await O.db.collection('trades').add({
        from: save.playerId, fromName: save.name, to: o.to,
        offer: monsterData(m), rank: o.rank, status: 'open', createdAt: Date.now(), give: null
      });
      o.sentId = ref.id;
      persist();
    }
  }
  O.flushTrades = flushOffers;
  O.pushRank = async function(best){
    if (!O.ready || !O.db) return;
    try { await O.db.collection('players').doc(String(save.playerId)).set({ rankBest: best, rankTeam: save.rankTeam || [], name: save.name, playerId: String(save.playerId) }, { merge: true }); } catch(e) { console.warn(e); }
  };
  O.fetchRanking = async function(){
    if (!O.ready || !O.db) return [];
    const snap = await O.db.collection('players').orderBy('rankBest', 'desc').limit(50).get();
    const rows = [];
    snap.forEach(doc => { const d = doc.data(); if (d && (d.rankBest || 0) > 0) rows.push({ name: d.name || 'プレイヤー', rankBest: d.rankBest, rankTeam: Array.isArray(d.rankTeam) ? d.rankTeam : [], playerId: String(d.playerId || doc.id) }); });
    return rows;
  };
  function showIncoming(trades){
    let bar = document.getElementById('trade-inbox');
    if (!trades.length){ if (bar) bar.remove(); return; }
    if (!bar){
      bar = document.createElement('div');
      bar.id = 'trade-inbox';
      bar.style.cssText = 'position:fixed;left:10px;right:10px;bottom:86px;max-height:calc(100dvh - 110px);overflow-y:auto;-webkit-overflow-scrolling:touch;z-index:45;background:linear-gradient(180deg,#2a1c56,#171038);border:2px solid #ffd94d;border-radius:14px;padding:12px;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.5)';
      document.body.appendChild(bar);
    }
    bar.innerHTML = '<div style="font-weight:900">交換の申し込みが届いています（' + trades.length + '件）</div>' +
      trades.map(t => {
        const sp = speciesById(t.offer.speciesId);
        return '<div style="margin-top:8px;font-size:13px">' + t.fromName + 'さん：' + sp[1] + '（' + t.rank + 'ランク Lv.' + t.offer.level + '）' +
          '<div style="display:flex;gap:8px;margin-top:6px">' +
          '<button class="btn-3d btn-gold" data-tacc="' + t.id + '" style="flex:1;padding:8px">受ける</button>' +
          '<button class="btn-3d btn-red" data-tdec="' + t.id + '" style="flex:1;padding:8px">断る</button></div></div>';
      }).join('');
    bar.querySelectorAll('[data-tdec]').forEach(b => b.addEventListener('click', async () => {
      await O.db.collection('trades').doc(b.dataset.tdec).update({ status: 'declined' });
    }));
    bar.querySelectorAll('[data-tacc]').forEach(b => b.addEventListener('click', () => pickGive(trades.find(t => t.id === b.dataset.tacc))));
  }
  let giveSort = 'level', giveTrade = null;
  function pickGive(t){
    if (!t) return;
    giveTrade = t;
    const bar = document.getElementById('trade-inbox');
    const ORDER = ['E','D','C','B','A','S','Z'];
    const ti = ORDER.indexOf(t.rank);
    const candidates = save.monsters.filter(m => !m.locked && !['S','Z'].includes(speciesById(m.speciesId)[3]) && Math.abs(ORDER.indexOf(speciesById(m.speciesId)[3]) - ti) <= 1);
    if (!candidates.length){
      bar.innerHTML = '<div style="font-weight:800">' + t.rank + 'ランクの前後1ランクまでのモンスターを持っていません</div>' +
        '<button class="btn-3d btn-blue" style="width:100%;margin-top:8px" onclick="document.getElementById(\'trade-inbox\').remove()">閉じる</button>';
      return;
    }
    const sortedC = window.MT_sortMonsters ? window.MT_sortMonsters(candidates, giveSort) : candidates;
    bar.innerHTML = '<div style="font-weight:900">出すモンスターを選んでね（' + t.rank + 'ランクの前後1ランクまで）</div>' +
      '<div style="margin-top:8px"><select id="give-sort">' + (window.MT_SORT_OPTIONS || '') + '</select></div>' +
      '<div class="party-pick" style="margin-top:8px">' + sortedC.map(m => {
        const sp = speciesById(m.speciesId);
        return '<div class="box-cell" data-give="' + m.uid + '"><img src="assets/' + sp[0] + '.jpg" alt="">' +
          '<span class="box-lv">Lv.' + m.level + '</span></div>';
      }).join('') + '</div>';
    const gs = document.getElementById('give-sort');
    if (gs){ gs.value = giveSort; gs.addEventListener('change', e => { giveSort = e.target.value; pickGive(giveTrade); }); }
    bar.querySelectorAll('[data-give]').forEach(c => c.addEventListener('click', async () => {
      const m = save.monsters.find(x => x.uid === Number(c.dataset.give));
      if (!m) return;
      await O.db.collection('trades').doc(t.id).update({ status: 'accepted', give: monsterData(m), giveUid: m.uid });
      bar.innerHTML = '<div style="font-weight:800">交換を承諾しました。相手の完了を待っています…</div>';
    }));
  }
  // ===== メール（フレンド申請・対戦招待） tradesコレクションに kind:'mail' で保存 =====
  let mailCache = [];
  let mailStarted = false;
  function mailChanged(){
    window.MT_MAILS = mailCache;
    if (window.MT_onMails) window.MT_onMails();
  }
  function startMail(){
    if (mailStarted || !O.ready) return;
    mailStarted = true;
    O.db.collection('trades').where('to', '==', save.playerId).where('kind', '==', 'mail')
      .onSnapshot(snap => {
        const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        let changedFriends = false;
        for (const m of docs.filter(x => x.mtype === 'friendok')){
          if (!save.friends.some(f => f.id === m.from) && save.friends.length < 30){
            save.friends.push({ id: m.from, name: m.fromName || ('プレイヤー' + String(m.from).slice(-4)) });
            changedFriends = true;
          }
          O.db.collection('trades').doc(m.id).delete().catch(() => {});
        }
        if (changedFriends) persist();
        mailCache = docs.filter(x => x.mtype !== 'friendok');
        mailChanged();
      });
  }
  O.sendFriendRequest = async (toPid) => {
    if (!O.ready) return { ok: false, msg: 'ログイン中です…少し待ってね' };
    try {
      const qs = await O.db.collection('trades')
        .where('from', '==', save.playerId).where('kind', '==', 'mail').where('mtype', '==', 'friend').where('to', '==', String(toPid))
        .get();
      if (!qs.empty) return { ok: false, msg: 'もう申請を送っています。相手の返事を待ってね' };
      await O.db.collection('trades').add({ kind: 'mail', mtype: 'friend', to: String(toPid), from: save.playerId, fromName: save.name, at: Date.now() });
      return { ok: true };
    } catch(e) { console.warn('sendFriendRequest failed', e); return { ok: false, msg: '申請を送れませんでした' }; }
  };
  O.acceptFriendMail = async (id) => {
    const m = mailCache.find(x => x.id === id);
    if (!m || m.mtype !== 'friend') return;
    if (!save.friends.some(f => f.id === m.from) && save.friends.length < 30){
      save.friends.push({ id: m.from, name: m.fromName || ('プレイヤー' + String(m.from).slice(-4)) });
      persist();
    }
    try { await O.db.collection('trades').add({ kind: 'mail', mtype: 'friendok', to: String(m.from), from: save.playerId, fromName: save.name, at: Date.now() }); } catch(e) {}
    try { await O.db.collection('trades').doc(id).delete(); } catch(e) {}
  };
  O.deleteMail = async (id) => {
    try { await O.db.collection('trades').doc(id).delete(); } catch(e) {}
  };
  O.inviteFriend = (pid) => {
    if (!O.ready) return;
    pendingInvitePid = String(pid);
    mode = 'versus';
    pickTeam(true);
  };
  O.joinInvite = (code) => {
    if (!O.ready) return;
    mode = 'versus';
    pickTeam(false, String(code).toUpperCase());
  };
  function start(){
    if (started || !O.ready) return;
    started = true;
    flushOffers();
    startMail();
    setInterval(flushOffers, 10000);
    O.db.collection('trades').where('to', '==', save.playerId).where('status', '==', 'open')
      .onSnapshot(snap => showIncoming(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
    O.db.collection('trades').where('from', '==', save.playerId).where('status', '==', 'accepted')
      .onSnapshot(snap => {
        snap.docs.forEach(doc => {
          const t = doc.data();
          const offer = (save.tradeOffers || []).find(o => o.sentId === doc.id);
          if (offer){
            save.monsters = save.monsters.filter(x => x.uid !== offer.uid);
            save.tradeOffers = save.tradeOffers.filter(o => o.sentId !== doc.id);
          }
          if (t.give) addMonsterFromData(t.give);
          doc.ref.update({ status: 'done' });
          persist();
        });
      });
    O.db.collection('trades').where('to', '==', save.playerId).where('status', '==', 'done')
      .onSnapshot(snap => {
        snap.docs.forEach(doc => {
          if (seenDone.has(doc.id)) return;
          const t = doc.data();
          seenDone.add(doc.id);
          localStorage.setItem('mt-trade-done', JSON.stringify([...seenDone]));
          if (t.giveUid != null){
            save.monsters = save.monsters.filter(x => x.uid !== t.giveUid);
          }
          if (t.offer) addMonsterFromData(t.offer);
          persist();
        });
      });
  }
  const wait = setInterval(() => { if (O.ready){ start(); } }, 1000);
  setTimeout(() => clearInterval(wait), 60000);
})();
