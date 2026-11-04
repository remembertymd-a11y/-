(() => {
  'use strict';

  const STORE_KEY = 'voiceMemos.v1';
  const SILENCE_AUTO_SAVE_MS = 8000; // 話し終えて8秒無音なら自動で保存（運転中に再タップ不要）

  const $ = id => document.getElementById(id);
  const micBtn = $('micBtn'), statusEl = $('status'), liveEl = $('live');
  const listEl = $('memos'), emptyEl = $('empty'), countEl = $('count');
  const searchEl = $('search'), tpl = $('memoTpl');

  // ---------- 保存 ----------
  const load = () => { try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; } catch { return []; } };
  const persist = memos => localStorage.setItem(STORE_KEY, JSON.stringify(memos));
  let memos = load();

  function addMemo(text) {
    text = text.trim();
    if (!text) return false;
    memos.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), createdAt: Date.now(), text });
    persist(memos);
    render();
    return true;
  }

  // ---------- 一覧表示 ----------
  const fmt = new Intl.DateTimeFormat('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });

  function render() {
    const q = searchEl.value.trim().toLowerCase();
    const shown = q ? memos.filter(m => m.text.toLowerCase().includes(q)) : memos;
    listEl.replaceChildren(...shown.map(m => {
      const li = tpl.content.firstElementChild.cloneNode(true);
      li.dataset.id = m.id;
      const t = li.querySelector('time');
      t.dateTime = new Date(m.createdAt).toISOString();
      t.textContent = fmt.format(m.createdAt);
      li.querySelector('.text').textContent = m.text;
      if (!navigator.share) li.querySelector('[data-act="share"]').remove();
      return li;
    }));
    countEl.textContent = memos.length ? `(${memos.length})` : '';
    emptyEl.hidden = shown.length > 0;
    emptyEl.textContent = memos.length ? '該当するメモはありません' : 'まだメモはありません';
  }

  listEl.addEventListener('click', async e => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const li = btn.closest('.memo');
    const memo = memos.find(m => m.id === li.dataset.id);
    if (!memo) return;
    const textEl = li.querySelector('.text');

    switch (btn.dataset.act) {
      case 'copy':
        try { await navigator.clipboard.writeText(memo.text); toast('コピーしました'); }
        catch { toast('コピーできませんでした'); }
        break;
      case 'share':
        try { await navigator.share({ text: memo.text }); } catch { /* キャンセル */ }
        break;
      case 'edit':
        if (textEl.isContentEditable) {
          memo.text = textEl.innerText.trim();
          if (!memo.text) { memos = memos.filter(m => m !== memo); }
          persist(memos); render(); toast('保存しました');
        } else {
          textEl.contentEditable = 'true'; textEl.focus(); btn.textContent = '保存';
        }
        break;
      case 'delete':
        if (confirm('このメモを削除しますか？')) { memos = memos.filter(m => m !== memo); persist(memos); render(); }
        break;
    }
  });
  searchEl.addEventListener('input', render);

  $('exportBtn').addEventListener('click', async () => {
    if (!memos.length) return toast('メモがありません');
    const body = memos.map(m => `■ ${fmt.format(m.createdAt)}\n${m.text}`).join('\n\n');
    const file = new File([body], `voice-memo-${new Date().toISOString().slice(0, 10)}.txt`, { type: 'text/plain' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch { /* fallthrough */ }
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  let toastTimer;
  function toast(msg) {
    document.querySelector('.toast')?.remove();
    const el = Object.assign(document.createElement('div'), { className: 'toast', textContent: msg });
    document.body.append(el);
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), 1800);
  }

  render();

  // ---------- 音声認識 ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    $('unsupported').hidden = false;
    micBtn.disabled = true; micBtn.style.opacity = .4;
    statusEl.textContent = '音声認識が使えません';
    return;
  }

  let rec = null, recording = false;
  let finalText = '', interimText = '';
  let silenceTimer = null, wakeLock = null;

  function createRecognizer() {
    const r = new SR();
    r.lang = 'ja-JP';
    r.continuous = true;
    r.interimResults = true;

    r.onresult = e => {
      interimText = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t; else interimText += t;
      }
      showLive();
      armSilenceTimer();
    };
    r.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        stop(false);
        statusEl.textContent = 'マイクの使用が許可されていません（ブラウザの設定を確認）';
      } else if (e.error === 'network') {
        statusEl.textContent = '通信エラー（音声認識にはネット接続が必要な場合があります）';
      }
      // no-speech / aborted は onend で再開する
    };
    // ブラウザは無音などで勝手に終了するので、録音中なら再開する
    r.onend = () => {
      if (!recording) return;
      if (interimText) { finalText += interimText; interimText = ''; }
      try { r.start(); } catch { setTimeout(() => recording && safeStart(), 300); }
    };
    return r;
  }

  function safeStart() {
    try { rec.start(); } catch { /* already started */ }
  }

  function showLive() {
    liveEl.replaceChildren(
      document.createTextNode(finalText),
      Object.assign(document.createElement('span'), { className: 'interim', textContent: interimText })
    );
  }

  function armSilenceTimer() {
    clearTimeout(silenceTimer);
    if ((finalText + interimText).trim()) silenceTimer = setTimeout(() => stop(true), SILENCE_AUTO_SAVE_MS);
  }

  async function start() {
    finalText = ''; interimText = '';
    recording = true;
    rec = rec || createRecognizer();
    safeStart();
    micBtn.classList.add('recording');
    micBtn.setAttribute('aria-pressed', 'true');
    micBtn.setAttribute('aria-label', '録音停止して保存');
    statusEl.textContent = '聞いています…（タップで保存）';
    liveEl.textContent = '';
    navigator.vibrate?.(40);
    try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* 非対応 */ }
  }

  function stop(save = true) {
    if (!recording) return;
    recording = false;
    clearTimeout(silenceTimer);
    try { rec.stop(); } catch { /* noop */ }
    const text = (finalText + interimText).trim();
    finalText = ''; interimText = '';
    micBtn.classList.remove('recording');
    micBtn.setAttribute('aria-pressed', 'false');
    micBtn.setAttribute('aria-label', '録音開始');
    wakeLock?.release().catch(() => {}); wakeLock = null;
    navigator.vibrate?.([30, 60, 30]);
    if (save && addMemo(text)) {
      statusEl.textContent = '保存しました ✓';
      liveEl.textContent = text;
      setTimeout(() => { if (!recording) { statusEl.textContent = 'タップして話す'; liveEl.textContent = ''; } }, 3000);
    } else {
      statusEl.textContent = save ? '何も聞き取れませんでした' : statusEl.textContent;
    }
  }

  micBtn.addEventListener('click', () => recording ? stop(true) : start());

  // アプリを閉じたり別アプリに切り替えても、話した内容を失わない
  const flush = () => { if (recording) stop(true); };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

  // ?autostart=1 で開くとすぐ録音開始（ホーム画面ショートカット用）
  if (new URLSearchParams(location.search).has('autostart')) start();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
