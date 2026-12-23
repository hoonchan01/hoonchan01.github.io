// 로그인과 저장소. Firebase 설정(firebase-config.js)이 있으면 Firebase Auth와 Firestore를 쓰고,
// 없으면(아티팩트 미리보기) 게스트 모드로 이 기기와 아티팩트 저장소에 저장한다.
(function (root) {
  const SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const S = { fb: null, user: null, ready: false, listeners: [] };

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('스크립트를 불러오지 못했습니다: ' + src));
      document.head.appendChild(s);
    });
  }

  async function init() {
    const cfg = root.FIREBASE_CONFIG;
    if (cfg && cfg.apiKey && !/^여기/.test(cfg.apiKey)) {
      if (!root.firebase) {
        await loadScript(SDK + 'firebase-app-compat.js');
        await loadScript(SDK + 'firebase-auth-compat.js');
        await loadScript(SDK + 'firebase-firestore-compat.js');
      }
      const app = root.firebase.initializeApp(cfg);
      S.fb = { auth: app.auth(), db: app.firestore() };
      await new Promise(r => {
        let first = true;
        S.fb.auth.onAuthStateChanged(u => {
          S.user = u ? { uid: u.uid, name: u.displayName || u.email || '사용자', email: u.email || '' } : null;
          S.listeners.forEach(f => f(S.user));
          if (first) { first = false; r(); }
        });
      });
    }
    S.ready = true;
  }

  const hasFirebase = () => !!S.fb;
  const onUser = f => S.listeners.push(f);

  function korErr(e) {
    const c = (e && e.code) || '';
    const m = {
      'auth/invalid-email': '이메일 형식이 올바르지 않습니다.',
      'auth/missing-password': '비밀번호를 입력하세요.',
      'auth/weak-password': '비밀번호는 6자 이상이어야 합니다.',
      'auth/email-already-in-use': '이미 가입된 이메일입니다. 로그인해 주세요.',
      'auth/invalid-credential': '이메일 또는 비밀번호가 맞지 않습니다.',
      'auth/wrong-password': '이메일 또는 비밀번호가 맞지 않습니다.',
      'auth/user-not-found': '가입되지 않은 이메일입니다.',
      'auth/too-many-requests': '시도가 너무 많습니다. 잠시 후 다시 해 주세요.',
      'auth/popup-closed-by-user': '로그인 창이 닫혔습니다.',
      'auth/popup-blocked': '팝업이 차단됐습니다. 팝업을 허용해 주세요.',
      'auth/network-request-failed': '네트워크 연결을 확인해 주세요.'
    };
    return m[c] || ('로그인 오류: ' + (e && e.message ? e.message : c));
  }

  async function signInGoogle() {
    const p = new root.firebase.auth.GoogleAuthProvider();
    await S.fb.auth.signInWithPopup(p);
  }
  async function signInEmail(email, pw) { await S.fb.auth.signInWithEmailAndPassword(email, pw); }
  async function signUpEmail(email, pw) { await S.fb.auth.createUserWithEmailAndPassword(email, pw); }
  async function resetPw(email) { await S.fb.auth.sendPasswordResetEmail(email); }
  async function signOut() { if (S.fb) await S.fb.auth.signOut(); }

  // ----- 게스트 저장 (이 기기 + 아티팩트 저장소) -----
  let claudeDb = null;
  const getClaudeDb = () => claudeDb || (claudeDb = (async () => {
    try { return await Promise.race([root.claude?.use?.('db'), new Promise(r => setTimeout(() => r(null), 10000))]) || null; }
    catch (e) { return null; }
  })());
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const key = k => k + '_' + (S.user ? S.user.uid : 'guest');

  const clean = o => JSON.parse(JSON.stringify(o));
  // Firestore는 배열 안의 배열을 저장할 수 없어서 수순을 숫자 하나(색*1000+위치)로 바꿔 저장한다
  const toFs = r => ({ ...r, moves: (r.moves || []).map(([c, p]) => c * 1000 + p), movesEnc: 1 });
  const fromFs = r => r.movesEnc ? { ...r, moves: r.moves.map(v => [Math.floor(v / 1000), v % 1000]), movesEnc: undefined } : r;
  const userCol = () => S.fb.db.collection('users').doc(S.user.uid);

  async function listGames() {
    let list = [];
    if (S.fb && S.user) {
      const snap = await userCol().collection('games').get();
      list = snap.docs.map(d => fromFs({ ...d.data(), id: d.id }));
    } else {
      const db = await getClaudeDb();
      if (db) { try { const snap = await db.collection('games').get(); list = snap.docs.map(d => ({ ...d.data(), id: d.data().id || d.id })); } catch (e) {} }
    }
    const seen = new Set(list.map(x => x.id));
    for (const g of lsGet(key('kg_games'), [])) if (!seen.has(g.id)) list.push(g);
    if (!S.user) for (const g of lsGet('kg_games', [])) if (!seen.has(g.id) && !list.some(x => x.id === g.id)) list.push(g);
    return list;
  }

  async function saveGame(rec) {
    const r = clean(rec);
    const a = lsGet(key('kg_games'), []).filter(x => x.id !== r.id); a.unshift(r); lsSet(key('kg_games'), a.slice(0, 30));
    try {
      if (S.fb && S.user) await userCol().collection('games').doc(r.id).set(toFs(r));
      else { const db = await getClaudeDb(); if (db) await db.doc('games/' + r.id).set(r); }
    } catch (e) { console.warn('기보 저장 실패', e); }
  }

  async function loadTs() {
    const local = lsGet(key('kg_ts'), null) || (S.user ? {} : lsGet('kg_ts', {}));
    if (S.fb && S.user) {
      try { const d = await userCol().get(); const remote = (d.exists && d.data().tsProg) || {}; return { ...local, ...remote }; } catch (e) {}
    }
    return local;
  }
  async function saveTs(prog) {
    lsSet(key('kg_ts'), prog);
    if (S.fb && S.user) { try { await userCol().set({ tsProg: prog }, { merge: true }); } catch (e) {} }
  }
  const loadCur = () => lsGet(key('kg_cur'), null);
  const saveCur = c => lsSet(key('kg_cur'), c);

  root.STORE = { init, hasFirebase, onUser, get user() { return S.user; }, signInGoogle, signInEmail, signUpEmail, resetPw, signOut, korErr,
    listGames, saveGame, loadTs, saveTs, loadCur, saveCur };
})(this);
