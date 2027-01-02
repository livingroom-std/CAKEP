/* CAKEP — Frontend PWA v3 (Edit Transaksi + Rekap Harian + Cache-Buster) */
(() => {
  'use strict';

  const STORAGE = {
    URL: 'cakep_api_url',
    PIN_LOCAL: 'cakep_pin_local',
    PIN_SESSION: 'cakep_pin_session',
    REMEMBER: 'cakep_remember_pin',
  };

  const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const MONTHS_FULL = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const DAYS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  const MENU_META = {
    pemasukan: { label: 'Pemasukan', badge: 'badge-emerald' },
    pengeluaran: { label: 'Pengeluaran', badge: 'badge-rose' },
    saving: { label: 'Saving', badge: 'badge-sky' },
    hutang: { label: 'Hutang', badge: 'badge-orange' },
    piutang: { label: 'Piutang', badge: 'badge-violet' },
  };

  const ARAH_OPTIONS = {
    pemasukan: [{ value: 'masuk', label: 'Uang Masuk' }],
    pengeluaran: [{ value: 'keluar', label: 'Uang Keluar' }],
    saving: [
      { value: 'setor', label: 'Setor / Tambah Tabungan' },
      { value: 'tarik', label: 'Tarik Tabungan' },
    ],
    hutang: [
      { value: 'tambah_hutang', label: 'Tambah Hutang Baru' },
      { value: 'bayar_hutang', label: 'Bayar / Cicil Hutang' },
    ],
    piutang: [
      { value: 'beri_pinjaman', label: 'Beri Pinjaman / Talangan' },
      { value: 'terima_bayar', label: 'Terima Pengembalian' },
    ],
  };

  const PAGE_TITLES = {
    dashboard: 'Beranda',
    input: 'Catat & Scan Struk',
    riwayat: 'Riwayat & Harian',
    'pos-khusus': 'Saving, Hutang & Piutang',
    arsip: 'Arsip Struk',
    settings: 'Pengaturan',
  };

  const nowJakarta = todayJakarta();
  const state = {
    apiUrl: localStorage.getItem(STORAGE.URL) || '',
    pin: sessionStorage.getItem(STORAGE.PIN_SESSION) || localStorage.getItem(STORAGE.PIN_LOCAL) || '',
    year: Number(nowJakarta.slice(0, 4)),
    month: nowJakarta.slice(5, 7),
    activeView: 'dashboard',
    inputMode: 'manual',
    pkTab: 'saving',
    rTab: 'list', // 'list' | 'daily' | 'mom'
    dailyRange: '14', // '7' | '14' | '30' | 'month'
    chartDailyRange: '14',
    dateFilter: '',
    lastSync: '',

    categories: [],
    transactions: [],
    transaction_items: [],
    receipt_groups: [],
    receipt_files: [],
    saldo_kumulatif: { saving: 0, hutang: 0, piutang: 0 },

    receiptPhotos: [],
    receiptDraft: null,
    editingManualTx: null,
    returnView: 'riwayat',

    imageCache: new Map(),
    detailTxId: null,
    charts: { daily: null, cashflow: null, expense: null },
  };

  // ==================== HELPERS ====================
  const $ = id => document.getElementById(id);

  function todayJakarta() {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }

  function shiftDate(iso, deltaDays) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
  }

  function dayNameId(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return DAYS_ID[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  }

  function daysInMonth(year, month1Based) {
    return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
  }

  function makeUuid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  function normDate(val) {
    if (!val) return '';
    return String(val).slice(0, 10);
  }

  function formatRp(n) {
    const val = Math.round(Number(n) || 0);
    const sign = val < 0 ? '-' : '';
    return sign + 'Rp ' + Math.abs(val).toLocaleString('id-ID');
  }

  function formatRpCompact(n) {
    const abs = Math.abs(Number(n) || 0);
    const sign = n < 0 ? '-' : '';
    if (abs >= 1e6) return sign + (abs / 1e6).toFixed(1).replace('.0', '') + 'jt';
    if (abs >= 1e3) return sign + Math.round(abs / 1e3) + 'rb';
    return sign + Math.round(abs);
  }

  function parseIntInput(val) {
    const clean = String(val ?? '').replace(/[^\d]/g, '');
    return clean ? Number(clean) : 0;
  }

  function parseDecimal(val) {
    const clean = String(val ?? '').replace(',', '.').replace(/[^\d.]/g, '');
    const num = parseFloat(clean);
    return Number.isFinite(num) && num > 0 ? num : 1;
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function formatDateId(iso, withDay = false) {
    const s = normDate(iso);
    if (!s || s.length < 10) return s || '-';
    const [y, m, d] = s.split('-');
    const core = `${Number(d)} ${MONTHS_ID[Number(m) - 1] || m} ${y}`;
    return withDay ? `${dayNameId(s)}, ${core}` : core;
  }

  function dayBadgeHtml(iso) {
    const today = todayJakarta();
    if (iso === today) return '<span class="badge badge-emerald">Hari Ini</span>';
    if (iso === shiftDate(today, -1)) return '<span class="badge badge-slate">Kemarin</span>';
    return '';
  }

  function toast(msg, type = '') {
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    $('toast-container').appendChild(el);
    setTimeout(() => el.remove(), 3600);
  }

  function showConfirm(title, message) {
    return new Promise(resolve => {
      $('confirm-title').textContent = title;
      $('confirm-message').textContent = message;
      $('confirm-modal').classList.remove('hidden');

      const done = val => {
        $('confirm-modal').classList.add('hidden');
        $('btn-confirm-ok').onclick = null;
        $('btn-confirm-cancel').onclick = null;
        resolve(val);
      };
      $('btn-confirm-ok').onclick = () => done(true);
      $('btn-confirm-cancel').onclick = () => done(false);
    });
  }

  function activeCategories(menu) {
    return state.categories
      .filter(c => {
        const active = c.is_active !== false && String(c.is_active).toUpperCase() !== 'FALSE';
        return active && (!menu || c.menu === menu);
      })
      .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
  }

  function catById(id) {
    return state.categories.find(c => String(c.id) === String(id));
  }

  function catLabel(cat) {
    if (!cat) return 'Tanpa Pos';
    return cat.sub_pos ? `${cat.pos} — ${cat.sub_pos}` : cat.pos;
  }

  function fillCategorySelect(selectEl, menu, selectedId = '', includeAll = false) {
    const list = activeCategories(menu);
    const groups = new Map();
    list.forEach(c => {
      if (!groups.has(c.pos)) groups.set(c.pos, []);
      groups.get(c.pos).push(c);
    });

    let html = includeAll ? '<option value="">Semua Pos</option>' : '';
    groups.forEach((items, pos) => {
      if (items.length === 1 && !items[0].sub_pos) {
        const c = items[0];
        const sel = String(c.id) === String(selectedId) ? 'selected' : '';
        html += `<option value="${esc(c.id)}" ${sel}>${esc(pos)}</option>`;
      } else {
        html += `<optgroup label="${esc(pos)}">`;
        items.forEach(c => {
          const sel = String(c.id) === String(selectedId) ? 'selected' : '';
          html += `<option value="${esc(c.id)}" ${sel}>${esc(c.sub_pos || c.pos)}</option>`;
        });
        html += `</optgroup>`;
      }
    });
    selectEl.innerHTML = html;
  }

  function matchCategoryId(hint) {
    const expCats = activeCategories('pengeluaran');
    if (!expCats.length) return '';
    const q = String(hint || '').toLowerCase().trim();
    if (q) {
      const exactSub = expCats.find(c => c.sub_pos && q.includes(c.sub_pos.toLowerCase()));
      if (exactSub) return exactSub.id;
      const exactPos = expCats.find(c => q.includes(c.pos.toLowerCase()));
      if (exactPos) return exactPos.id;
      const words = q.split(/[^a-z0-9]+/).filter(w => w.length >= 3);
      for (const w of words) {
        const hit = expCats.find(c => `${c.pos} ${c.sub_pos}`.toLowerCase().includes(w));
        if (hit) return hit.id;
      }
    }
    const def = expCats.find(c => c.pos.toLowerCase().includes('belanja rumah tangga'));
    return def ? def.id : expCats[0].id;
  }

  function getPrevYearMonth() {
    if (state.month === 'all') return null;
    const m = Number(state.month);
    if (m === 1) return `${state.year - 1}-12`;
    return `${state.year}-${String(m - 1).padStart(2, '0')}`;
  }

  function getSelectedYm() {
    return state.month === 'all' ? `${state.year}-` : `${state.year}-${state.month}`;
  }

  function txMatchesSelectedPeriod(tx) {
    const d = normDate(tx.tanggal);
    return state.month === 'all' ? d.startsWith(`${state.year}-`) : d.startsWith(getSelectedYm());
  }

  function signedAmount(tx) {
    const jml = Number(tx.jumlah) || 0;
    if (tx.menu === 'pemasukan') return jml;
    if (tx.menu === 'pengeluaran') return -jml;
    if (tx.menu === 'saving') return tx.arah === 'setor' ? -jml : jml;
    if (tx.menu === 'hutang') return tx.arah === 'tambah_hutang' ? jml : -jml;
    if (tx.menu === 'piutang') return tx.arah === 'terima_bayar' ? jml : -jml;
    return 0;
  }

  // ==================== AGREGASI HARIAN ====================
  function buildDailyMap() {
    const map = new Map();
    state.transactions.forEach(t => {
      if (t.menu !== 'pemasukan' && t.menu !== 'pengeluaran') return;
      const d = normDate(t.tanggal);
      if (!d) return;
      if (!map.has(d)) map.set(d, { iso: d, inc: 0, exp: 0, count: 0 });
      const b = map.get(d);
      const j = Number(t.jumlah) || 0;
      if (t.menu === 'pemasukan') b.inc += j;
      else b.exp += j;
      b.count += 1;
    });
    return map;
  }

  function getDailyDateWindow(range) {
    const today = todayJakarta();
    const minLoaded = `${state.year - 1}-12-01`;
    const maxLoaded = `${state.year}-12-31`;
    const todayInLoaded = today >= minLoaded && today <= maxLoaded;

    if (range === 'month') {
      if (state.month === 'all') {
        const dates = [...new Set(
          state.transactions
            .filter(t => (t.menu === 'pemasukan' || t.menu === 'pengeluaran') && normDate(t.tanggal).startsWith(`${state.year}-`))
            .map(t => normDate(t.tanggal))
        )].sort();
        return dates;
      }
      const mNum = Number(state.month);
      const lastDayNum = daysInMonth(state.year, mNum);
      let endIso = `${state.year}-${state.month}-${String(lastDayNum).padStart(2, '0')}`;
      const isCurrentMonth = state.year === Number(today.slice(0, 4)) && state.month === today.slice(5, 7);
      if (isCurrentMonth) {
        const latestTxInMonth = state.transactions
          .map(t => normDate(t.tanggal))
          .filter(d => d.startsWith(`${state.year}-${state.month}`))
          .sort()
          .pop() || today;
        endIso = latestTxInMonth > today ? latestTxInMonth : today;
      }
      const startIso = `${state.year}-${state.month}-01`;
      const out = [];
      for (let d = startIso; d <= endIso; d = shiftDate(d, 1)) out.push(d);
      return out;
    }

    const n = Number(range) || 14;
    const anchor = todayInLoaded ? today : `${state.year}-12-31`;
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const iso = shiftDate(anchor, -i);
      if (iso >= minLoaded && iso <= maxLoaded) out.push(iso);
    }
    return out;
  }

  function dayDeltaHtml(cur, prev, invertColor = false, labelSuffix = 'vs kemarin') {
    const diff = cur - prev;
    if (prev === 0 && cur === 0) return `${labelSuffix}: Rp 0`;
    if (prev === 0) {
      const good = invertColor ? false : true;
      return `<span class="${good ? 'delta-pos' : 'delta-neg'}">${diff >= 0 ? '▲' : '▼'} ${formatRp(Math.abs(diff))}</span> (kemarin Rp 0)`;
    }
    const pct = (diff / prev) * 100;
    const up = diff >= 0;
    const good = invertColor ? !up : up;
    const cls = diff === 0 ? '' : (good ? 'delta-pos' : 'delta-neg');
    const arrow = diff === 0 ? '' : (up ? '▲ ' : '▼ ');
    return `<span class="${cls}">${arrow}${Math.abs(pct).toFixed(1)}%</span> ${labelSuffix} (${formatRp(prev)})`;
  }

  // ==================== API (CORS-FRIENDLY text/plain) ====================
  async function apiCall(payload) {
    if (!state.apiUrl) throw new Error('Web App URL belum diatur.');
    const res = await fetch(state.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...payload, pin: state.pin }),
    });
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('Respons server bukan JSON. Pastikan URL /exec & akses Deploy "Anyone".');
    }
    if (!data.ok) throw new Error(data.error || 'Terjadi kesalahan pada server.');
    return data;
  }

  async function syncData(silent = false) {
    const data = await apiCall({ action: 'init_data', year: state.year });
    state.categories = data.categories || [];
    state.transactions = data.transactions || [];
    state.transaction_items = data.transaction_items || [];
    state.receipt_groups = data.receipt_groups || [];
    state.receipt_files = data.receipt_files || [];
    state.saldo_kumulatif = data.saldo_kumulatif || { saving: 0, hutang: 0, piutang: 0 };
    state.lastSync = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
    refreshManualCategories();
    renderAll();
    if (!silent) toast('Data tersinkronisasi', 'ok');
  }

  // ==================== AUTH ====================
  function persistPin(remember) {
    localStorage.setItem(STORAGE.REMEMBER, remember ? '1' : '0');
    if (remember) {
      localStorage.setItem(STORAGE.PIN_LOCAL, state.pin);
      sessionStorage.removeItem(STORAGE.PIN_SESSION);
    } else {
      sessionStorage.setItem(STORAGE.PIN_SESSION, state.pin);
      localStorage.removeItem(STORAGE.PIN_LOCAL);
    }
  }

  function showAuthScreen(errorMsg = '') {
    $('app-shell').classList.add('hidden');
    $('auth-screen').classList.remove('hidden');
    $('auth-url').value = state.apiUrl;
    $('auth-remember').checked = localStorage.getItem(STORAGE.REMEMBER) === '1';
    if (errorMsg) {
      $('auth-error').textContent = errorMsg;
      $('auth-error').classList.remove('hidden');
    } else {
      $('auth-error').classList.add('hidden');
    }
  }

  function showAppShell() {
    $('auth-screen').classList.add('hidden');
    $('app-shell').classList.remove('hidden');
  }

  function lockApp() {
    state.pin = '';
    sessionStorage.removeItem(STORAGE.PIN_SESSION);
    localStorage.removeItem(STORAGE.PIN_LOCAL);
    $('auth-pin').value = '';
    showAuthScreen();
  }

  // ==================== EDIT MODE & NAV ====================
  function resetManualForm() {
    $('m-jumlah').value = '';
    $('m-jumlah-preview').textContent = 'Rp 0';
    $('m-uraian').value = '';
    $('m-keterangan').value = '';
    $('m-pihak').value = '';
    $('m-jatuh-tempo').value = '';
    $('m-tanggal').value = todayJakarta();
  }

  function exitEditUi() {
    const wasManual = Boolean(state.editingManualTx);
    state.editingManualTx = null;
    $('m-edit-banner').classList.add('hidden');
    $('m-cancel-edit').classList.add('hidden');
    $('m-submit').textContent = 'Simpan Transaksi';
    $('btn-save-receipt').textContent = 'Simpan & Arsipkan Struk';
    $('btn-cancel-receipt').textContent = 'Batal';
    $('input-mode-tabs').classList.remove('hidden');
    if (wasManual) resetManualForm();
  }

  function startEditTransaction(txId) {
    const tx = state.transactions.find(t => String(t.id) === String(txId));
    if (!tx) {
      toast('Data transaksi tidak ditemukan.', 'err');
      return;
    }

    state.returnView = state.activeView || 'riwayat';
    const items = state.transaction_items
      .filter(it => String(it.transaction_id) === String(tx.id))
      .sort((a, b) => (Number(a.urutan) || 0) - (Number(b.urutan) || 0));

    switchView('input');

    if (items.length > 0) {
      const rg = tx.receipt_group_id
        ? state.receipt_groups.find(g => String(g.id) === String(tx.receipt_group_id))
        : null;
      openReceiptEditor({
        toko: tx.uraian || (rg ? rg.toko : ''),
        tanggal: normDate(tx.tanggal),
        items,
        diskon_total: Number(tx.diskon_total) || 0,
        pajak_biaya: Number(tx.pajak_biaya) || 0,
        total_struk: Number(tx.jumlah) || 0,
        catatan_pembacaan: tx.receipt_group_id
          ? 'Mode Edit: foto arsip struk lama di Google Drive tetap terhubung dan tidak perlu diunggah ulang.'
          : 'Mode Edit transaksi rincian item.',
      }, tx.sumber || 'manual', 'Edit Transaksi', {
        txId: tx.id,
        receiptGroupId: tx.receipt_group_id || '',
        categoryId: tx.category_id,
        acceptDiff: Boolean(rg && rg.status_koreksi === 'selisih_diterima'),
      });
      return;
    }

    switchInputMode('manual');
    state.editingManualTx = tx;
    $('input-mode-tabs').classList.add('hidden');
    $('m-edit-banner').classList.remove('hidden');
    $('m-cancel-edit').classList.remove('hidden');
    $('m-submit').textContent = 'Simpan Perubahan';

    $('m-menu').value = tx.menu;
    refreshManualCategories(true);
    if (tx.arah) $('m-arah').value = tx.arah;
    if (tx.category_id) $('m-cat').value = tx.category_id;
    $('m-tanggal').value = normDate(tx.tanggal) || todayJakarta();
    const nominal = Math.round(Number(tx.jumlah) || 0);
    $('m-jumlah').value = String(nominal);
    $('m-jumlah-preview').textContent = formatRp(nominal);
    $('m-uraian').value = tx.uraian || '';
    $('m-pihak').value = tx.pihak || '';
    $('m-jatuh-tempo').value = normDate(tx.jatuh_tempo) || '';
    $('m-keterangan').value = tx.keterangan || '';
    $('m-jumlah').focus();
  }

  function populatePeriodSelectors() {
    const curY = Number(todayJakarta().slice(0, 4));
    const ys = $('year-select');
    ys.innerHTML = '';
    for (let y = curY + 1; y >= curY - 4; y--) {
      const opt = document.createElement('option');
      opt.value = String(y);
      opt.textContent = String(y);
      if (y === state.year) opt.selected = true;
      ys.appendChild(opt);
    }

    const ms = $('month-select');
    ms.innerHTML = `<option value="all">Semua</option>` + MONTHS_ID.map((m, i) => {
      const v = String(i + 1).padStart(2, '0');
      return `<option value="${v}" ${v === state.month ? 'selected' : ''}>${m}</option>`;
    }).join('');
  }

  function switchView(view) {
    if (view !== 'input' && (state.editingManualTx || (state.receiptDraft && state.receiptDraft.editingTxId))) {
      const wasReceiptEdit = Boolean(state.receiptDraft && state.receiptDraft.editingTxId);
      exitEditUi();
      if (wasReceiptEdit) {
        state.receiptDraft = null;
        $('receipt-editor').classList.add('hidden');
      }
      switchInputMode(state.inputMode);
    }

    state.activeView = view;
    $('page-title').textContent = PAGE_TITLES[view] || 'CAKEP';
    document.querySelectorAll('.view').forEach(el => el.classList.add('hidden'));
    $('view-' + view).classList.remove('hidden');
    document.querySelectorAll('[data-nav]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.nav === view);
    });
    if (view === 'dashboard') renderDashboard();
    if (view === 'riwayat') renderRiwayat();
    if (view === 'pos-khusus') renderPosKhusus();
    if (view === 'arsip') renderArsip();
    if (view === 'settings') renderSettings();
  }

  function switchInputMode(mode) {
    state.inputMode = mode;
    document.querySelectorAll('[data-input-mode]').forEach(b => {
      b.classList.toggle('active', b.dataset.inputMode === mode);
    });
    $('panel-manual').classList.toggle('hidden', mode !== 'manual');
    $('panel-scan').classList.toggle('hidden', mode !== 'scan');
    $('panel-json').classList.toggle('hidden', mode !== 'json');
    renderPhotoLists();
  }

  function updateRiwayatTabs() {
    document.querySelectorAll('[data-r-tab]').forEach(x => {
      x.classList.toggle('active', x.dataset.rTab === state.rTab);
    });
    $('r-view-list').classList.toggle('hidden', state.rTab !== 'list');
    $('r-view-daily').classList.toggle('hidden', state.rTab !== 'daily');
    $('r-view-mom').classList.toggle('hidden', state.rTab !== 'mom');
    $('btn-export-csv').textContent = state.rTab === 'daily' ? 'Export CSV Harian' : 'Export CSV';
  }

  // ==================== RENDER ALL ====================
  function renderAll() {
    renderDashboard();
    renderRiwayat();
    renderPosKhusus();
    renderArsip();
    renderSettings();
  }

  // ==================== 1. BERANDA ====================
  function renderDashboard() {
    const dailyMap = buildDailyMap();
    const todayIso = todayJakarta();
    const yestIso = shiftDate(todayIso, -1);
    const minLoaded = `${state.year - 1}-12-01`;
    const maxLoaded = `${state.year}-12-31`;
    const todayInLoaded = todayIso >= minLoaded && todayIso <= maxLoaded;

    $('dash-today-label').textContent = `· ${formatDateId(todayIso, true)}`;
    if (todayInLoaded) {
      const tStat = dailyMap.get(todayIso) || { inc: 0, exp: 0, count: 0 };
      const yStat = dailyMap.get(yestIso) || { inc: 0, exp: 0, count: 0 };
      const netToday = tStat.inc - tStat.exp;
      let sum7Exp = 0;
      for (let i = 1; i <= 7; i++) {
        sum7Exp += (dailyMap.get(shiftDate(todayIso, -i)) || { exp: 0 }).exp;
      }
      const avg7Exp = sum7Exp / 7;

      $('dash-today-kpis').innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Pemasukan Hari Ini</div>
          <div class="kpi-val">${formatRp(tStat.inc)}</div>
          <div class="kpi-sub">${dayDeltaHtml(tStat.inc, yStat.inc, false)}</div>
        </div>
        <div class="kpi-card is-expense">
          <div class="kpi-label">Pengeluaran Hari Ini</div>
          <div class="kpi-val">${formatRp(tStat.exp)}</div>
          <div class="kpi-sub">${dayDeltaHtml(tStat.exp, yStat.exp, true)}</div>
        </div>
        <div class="kpi-card is-net">
          <div class="kpi-label">Bersih Hari Ini</div>
          <div class="kpi-val ${netToday >= 0 ? 'amt-in' : 'amt-out'}">${formatRp(netToday)}</div>
          <div class="kpi-sub">${tStat.count} transaksi · rata-rata 7H keluar: <strong>${formatRp(avg7Exp)}</strong>/hr</div>
        </div>
      `;
    } else {
      $('dash-today-kpis').innerHTML = `
        <div class="card" style="grid-column:1/-1;padding:12px 14px">
          <span class="muted small">Filter tahun sedang berada di <strong>${state.year}</strong>. Ubah tahun ke <strong>${todayIso.slice(0, 4)}</strong> untuk memantau ringkasan hari ini.</span>
        </div>
      `;
    }

    const curTx = state.transactions.filter(txMatchesSelectedPeriod);
    const prevYm = getPrevYearMonth();
    const prevTx = prevYm ? state.transactions.filter(t => normDate(t.tanggal).startsWith(prevYm)) : [];

    const sum = (list, menu) => list.filter(t => t.menu === menu).reduce((a, b) => a + (Number(b.jumlah) || 0), 0);
    const inc = sum(curTx, 'pemasukan');
    const exp = sum(curTx, 'pengeluaran');
    const net = inc - exp;
    const pInc = sum(prevTx, 'pemasukan');
    const pExp = sum(prevTx, 'pengeluaran');

    const deltaMonthHtml = (cur, prev, invertColor = false) => {
      if (!prevYm || prev === 0) return prevYm ? 'Belum ada data bulan lalu' : `Total tahun ${state.year}`;
      const pct = ((cur - prev) / prev) * 100;
      const up = pct >= 0;
      const good = invertColor ? !up : up;
      const arrow = up ? '▲' : '▼';
      return `<span class="${good ? 'delta-pos' : 'delta-neg'}">${arrow} ${Math.abs(pct).toFixed(1)}%</span> vs bln lalu`;
    };

    const periodText = state.month === 'all' ? `Tahun ${state.year}` : `${MONTHS_FULL[Number(state.month) - 1]} ${state.year}`;

    $('dash-kpis').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Pemasukan (${periodText})</div>
        <div class="kpi-val">${formatRp(inc)}</div>
        <div class="kpi-sub">${deltaMonthHtml(inc, pInc, false)}</div>
      </div>
      <div class="kpi-card is-expense">
        <div class="kpi-label">Pengeluaran (${periodText})</div>
        <div class="kpi-val">${formatRp(exp)}</div>
        <div class="kpi-sub">${deltaMonthHtml(exp, pExp, true)}</div>
      </div>
      <div class="kpi-card is-net">
        <div class="kpi-label">Arus Kas Bersih</div>
        <div class="kpi-val ${net >= 0 ? 'amt-in' : 'amt-out'}">${formatRp(net)}</div>
        <div class="kpi-sub">${curTx.length} transaksi tercatat</div>
      </div>
    `;

    const sk = state.saldo_kumulatif;
    $('dash-kumulatif').innerHTML = `
      <div class="kpi-card is-saving" style="cursor:pointer" data-goto-pk="saving">
        <div class="kpi-label">Saldo Saving</div>
        <div class="kpi-val">${formatRp(sk.saving)}</div>
        <div class="kpi-sub">Total tabungan terkumpul</div>
      </div>
      <div class="kpi-card is-hutang" style="cursor:pointer" data-goto-pk="hutang">
        <div class="kpi-label">Sisa Hutang</div>
        <div class="kpi-val">${formatRp(sk.hutang)}</div>
        <div class="kpi-sub">Kewajiban belum lunas</div>
      </div>
      <div class="kpi-card is-piutang" style="cursor:pointer" data-goto-pk="piutang">
        <div class="kpi-label">Total Piutang</div>
        <div class="kpi-val">${formatRp(sk.piutang)}</div>
        <div class="kpi-sub">Belum dikembalikan</div>
      </div>
    `;
    document.querySelectorAll('[data-goto-pk]').forEach(card => {
      card.onclick = () => {
        state.pkTab = card.dataset.gotoPk;
        switchView('pos-khusus');
      };
    });

    $('chart-year-label').textContent = state.year;
    $('chart-period-label').textContent = periodText;
    renderDailyChart(dailyMap);
    renderCharts(curTx);

    const recent = [...curTx]
      .sort((a, b) => normDate(b.tanggal).localeCompare(normDate(a.tanggal)) || String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 6);
    $('dash-recent').innerHTML = recent.length
      ? recent.map(txRowHtml).join('')
      : '<div class="empty-state">Belum ada transaksi di periode ini.</div>';
    bindTxRowClicks($('dash-recent'));
  }

  function renderDailyChart(dailyMap) {
    document.querySelectorAll('[data-daily-chart]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.dailyChart === state.chartDailyRange);
    });

    const dCanvas = $('chart-daily');
    const dFallback = $('chart-daily-fallback');

    if (typeof Chart === 'undefined') {
      dCanvas.classList.add('hidden');
      dFallback.classList.remove('hidden');
      dFallback.textContent = 'Grafik membutuhkan koneksi pertama ke CDN Chart.js.';
      return;
    }

    const dates = getDailyDateWindow(state.chartDailyRange);
    if (!dates.length) {
      dCanvas.classList.add('hidden');
      dFallback.classList.remove('hidden');
      dFallback.textContent = 'Belum ada transaksi harian di rentang ini.';
      return;
    }

    dCanvas.classList.remove('hidden');
    dFallback.classList.add('hidden');

    const todayIso = todayJakarta();
    const labels = dates.map(iso => {
      const [, m, d] = iso.split('-');
      const short = `${Number(d)} ${MONTHS_ID[Number(m) - 1]}`;
      return iso === todayIso ? `${short}*` : short;
    });
    const incData = dates.map(iso => (dailyMap.get(iso) || { inc: 0 }).inc);
    const expData = dates.map(iso => (dailyMap.get(iso) || { exp: 0 }).exp);

    if (state.charts.daily) state.charts.daily.destroy();
    state.charts.daily = new Chart(dCanvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Pemasukan', data: incData, backgroundColor: '#10b981', borderRadius: 4 },
          { label: 'Pengeluaran', data: expData, backgroundColor: '#f43f5e', borderRadius: 4 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom' },
          tooltip: {
            callbacks: {
              title: items => {
                const idx = items[0] ? items[0].dataIndex : 0;
                const iso = dates[idx];
                return iso === todayIso ? `${formatDateId(iso, true)} (Hari Ini)` : formatDateId(iso, true);
              },
              label: ctx => `${ctx.dataset.label}: ${formatRp(ctx.raw)}`,
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { callback: v => formatRpCompact(v) },
          },
        },
      },
    });
  }

  function renderCharts(curTx) {
    const cfCanvas = $('chart-cashflow');
    const exCanvas = $('chart-expense');
    const cfFallback = $('chart-cashflow-fallback');
    const exFallback = $('chart-expense-fallback');

    if (typeof Chart === 'undefined') {
      cfCanvas.classList.add('hidden');
      exCanvas.classList.add('hidden');
      cfFallback.classList.remove('hidden');
      exFallback.classList.remove('hidden');
      cfFallback.textContent = 'Grafik membutuhkan koneksi pertama ke CDN Chart.js.';
      exFallback.textContent = 'Grafik membutuhkan koneksi pertama ke CDN Chart.js.';
      return;
    }

    cfCanvas.classList.remove('hidden');
    exCanvas.classList.remove('hidden');
    cfFallback.classList.add('hidden');
    exFallback.classList.add('hidden');

    const incM = Array(12).fill(0);
    const expM = Array(12).fill(0);
    state.transactions.forEach(t => {
      const d = normDate(t.tanggal);
      if (!d.startsWith(`${state.year}-`)) return;
      const mi = Number(d.slice(5, 7)) - 1;
      if (mi < 0 || mi > 11) return;
      const j = Number(t.jumlah) || 0;
      if (t.menu === 'pemasukan') incM[mi] += j;
      if (t.menu === 'pengeluaran') expM[mi] += j;
    });

    if (state.charts.cashflow) state.charts.cashflow.destroy();
    state.charts.cashflow = new Chart(cfCanvas, {
      type: 'bar',
      data: {
        labels: MONTHS_ID,
        datasets: [
          { label: 'Pemasukan', data: incM, backgroundColor: '#10b981', borderRadius: 5 },
          { label: 'Pengeluaran', data: expM, backgroundColor: '#f43f5e', borderRadius: 5 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: { y: { beginAtZero: true, ticks: { callback: v => formatRpCompact(v) } } },
      },
    });

    const posTotals = new Map();
    curTx.filter(t => t.menu === 'pengeluaran').forEach(t => {
      const c = catById(t.category_id);
      const key = c ? c.pos : 'Lainnya';
      posTotals.set(key, (posTotals.get(key) || 0) + (Number(t.jumlah) || 0));
    });
    const sorted = [...posTotals.entries()].sort((a, b) => b[1] - a[1]);

    if (state.charts.expense) state.charts.expense.destroy();
    if (!sorted.length) {
      exCanvas.classList.add('hidden');
      exFallback.classList.remove('hidden');
      exFallback.textContent = 'Belum ada data pengeluaran di periode ini.';
      return;
    }

    const palette = ['#059669', '#0284c7', '#f59e0b', '#e11d48', '#7c3aed', '#ea580c', '#14b8a6', '#64748b'];
    state.charts.expense = new Chart(exCanvas, {
      type: 'doughnut',
      data: {
        labels: sorted.map(x => x[0]),
        datasets: [{ data: sorted.map(x => x[1]), backgroundColor: sorted.map((_, i) => palette[i % palette.length]), borderWidth: 1 }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 11, font: { size: 11 } } },
          tooltip: { callbacks: { label: ctx => `${ctx.label}: ${formatRp(ctx.raw)}` } },
        },
      },
    });
  }

  function txRowHtml(tx) {
    const c = catById(tx.category_id);
    const meta = MENU_META[tx.menu] || { label: tx.menu, badge: 'badge-slate' };
    const s = signedAmount(tx);
    const amtClass = tx.menu === 'pemasukan' ? 'amt-in' : (tx.menu === 'pengeluaran' ? 'amt-out' : 'amt-neutral');
    const prefix = tx.menu === 'pemasukan' ? '+' : (tx.menu === 'pengeluaran' ? '-' : (s >= 0 ? '+' : '-'));
    const hasReceipt = Boolean(tx.receipt_group_id);

    return `
      <div class="tx-row" data-tx-id="${esc(tx.id)}">
        <div class="tx-left">
          <div class="tx-title">${esc(tx.uraian || catLabel(c))}</div>
          <div class="tx-meta">
            <span class="badge ${meta.badge}">${esc(meta.label)}</span>
            <span>${esc(catLabel(c))}</span>
            ${tx.pihak ? `<span>• ${esc(tx.pihak)}</span>` : ''}
            ${hasReceipt ? `<span class="badge badge-slate">Struk</span>` : ''}
          </div>
        </div>
        <div class="tx-right">
          <div class="tx-amount ${amtClass}">${prefix}${formatRp(Number(tx.jumlah) || 0)}</div>
          <div class="muted" style="font-size:.74rem">${formatDateId(tx.tanggal)}</div>
        </div>
      </div>
    `;
  }

  function bindTxRowClicks(container) {
    container.querySelectorAll('[data-tx-id]').forEach(el => {
      el.onclick = () => openTransactionDetail(el.dataset.txId);
    });
  }

  // ==================== 2. INPUT MANUAL & HYBRID SCAN ====================
  function refreshManualCategories(keepMenu = false) {
    const menu = $('m-menu').value;
    const arahSel = $('m-arah');
    const opts = ARAH_OPTIONS[menu] || [];
    arahSel.innerHTML = opts.map(o => `<option value="${o.value}">${o.label}</option>`).join('');
    $('m-arah-wrap').classList.toggle('hidden', opts.length <= 1);
    $('m-pihak-wrap').classList.toggle('hidden', menu !== 'hutang' && menu !== 'piutang');
    fillCategorySelect($('m-cat'), menu);
    fillCategorySelect($('r-filter-cat'), '', $('r-filter-cat').value, true);
    if (!keepMenu && !$('m-tanggal').value) $('m-tanggal').value = todayJakarta();
  }

  function prefillManual(menu, arah, categoryId, pihak = '') {
    exitEditUi();
    switchView('input');
    switchInputMode('manual');
    $('m-menu').value = menu;
    refreshManualCategories(true);
    if (arah) $('m-arah').value = arah;
    if (categoryId) $('m-cat').value = categoryId;
    if (pihak) $('m-pihak').value = pihak;
    $('m-tanggal').value = todayJakarta();
    $('m-jumlah').focus();
  }

  async function handleManualSubmit(e) {
    e.preventDefault();
    const menu = $('m-menu').value;
    const categoryId = $('m-cat').value;
    const jumlah = parseIntInput($('m-jumlah').value);
    if (!categoryId || jumlah <= 0) {
      toast('Pilih pos dan masukkan nominal lebih dari Rp 0.', 'err');
      return;
    }

    const editingTx = state.editingManualTx;
    const isEdit = Boolean(editingTx);
    const btn = $('m-submit');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
    try {
      const tgl = $('m-tanggal').value || todayJakarta();
      const uraian = $('m-uraian').value.trim();
      const pihak = (menu === 'hutang' || menu === 'piutang') ? $('m-pihak').value.trim() : '';
      const jatuhTempo = (menu === 'hutang' || menu === 'piutang') ? ($('m-jatuh-tempo').value || '') : '';

      const payload = {
        action: isEdit ? 'update_transaction' : 'save_transaction',
        transaction: {
          id: isEdit ? editingTx.id : makeUuid(),
          tanggal: tgl,
          menu,
          category_id: categoryId,
          arah: $('m-arah').value,
          uraian,
          jumlah,
          subtotal_item: isEdit ? undefined : null,
          diskon_total: isEdit ? undefined : 0,
          pajak_biaya: isEdit ? undefined : 0,
          keterangan: $('m-keterangan').value.trim(),
          pihak,
          jatuh_tempo: jatuhTempo,
          sumber: isEdit ? (editingTx.sumber || 'manual') : 'manual',
          receipt_group_id: isEdit ? (editingTx.receipt_group_id || '') : '',
        },
      };

      if (!isEdit) {
        payload.items = [];
      } else if (editingTx.receipt_group_id) {
        payload.receipt_group = { toko: uraian, tanggal_struk: tgl, total_struk: jumlah };
      }

      await apiCall(payload);
      const savedYear = Number(tgl.slice(0, 4));
      if (isEdit) {
        const backTo = state.returnView || 'riwayat';
        exitEditUi();
        toast('Perubahan transaksi disimpan!', 'ok');
        await syncData(true);
        switchView(backTo);
      } else {
        resetManualForm();
        toast('Transaksi berhasil disimpan!', 'ok');
        await syncData(true);
      }
      if (savedYear !== state.year && savedYear !== state.year - 1) {
        toast(`Tersimpan di tahun ${savedYear}. Ganti filter tahun untuk melihatnya.`, 'ok');
      }
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = state.editingManualTx ? 'Simpan Perubahan' : 'Simpan Transaksi';
    }
  }

  function compressImage(file, maxWidth = 1280, quality = 0.78) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
        img.onload = () => {
          const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * ratio);
          canvas.height = Math.round(img.height * ratio);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          let dataUrl = canvas.toDataURL('image/webp', quality);
          let mimeType = 'image/webp';
          if (!dataUrl.startsWith('data:image/webp')) {
            dataUrl = canvas.toDataURL('image/jpeg', quality);
            mimeType = 'image/jpeg';
          }
          const base64 = dataUrl.split(',')[1];
          const sizeBytes = Math.round((base64.length * 3) / 4);
          resolve({ id: makeUuid(), dataUrl, base64, mimeType, sizeBytes, uploadedMeta: null });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function addReceiptFiles(fileList) {
    const files = [...fileList].slice(0, Math.max(0, 4 - state.receiptPhotos.length));
    if (!files.length) {
      toast('Maksimal 4 foto per struk.', 'err');
      return;
    }
    for (const f of files) {
      try {
        const comp = await compressImage(f);
        state.receiptPhotos.push(comp);
      } catch (err) {
        toast(err.message, 'err');
      }
    }
    renderPhotoLists();
  }

  function renderPhotoLists() {
    const build = container => {
      container.innerHTML = state.receiptPhotos.map((p, idx) => `
        <div class="photo-tile">
          <img src="${p.dataUrl}" alt="Potongan struk ${idx + 1}" />
          <div class="photo-tile-meta">
            <span>#${idx + 1} · ${formatBytes(p.sizeBytes)}</span>
            <div class="photo-tile-actions">
              ${idx > 0 ? `<button type="button" data-mv-up="${idx}" title="Geser ke atas">↑</button>` : ''}
              ${idx < state.receiptPhotos.length - 1 ? `<button type="button" data-mv-dn="${idx}" title="Geser ke bawah">↓</button>` : ''}
              <button type="button" data-rm-ph="${idx}" title="Hapus">✕</button>
            </div>
          </div>
        </div>
      `).join('');

      container.querySelectorAll('[data-mv-up]').forEach(b => b.onclick = () => {
        const i = Number(b.dataset.mvUp);
        [state.receiptPhotos[i - 1], state.receiptPhotos[i]] = [state.receiptPhotos[i], state.receiptPhotos[i - 1]];
        state.receiptPhotos.forEach(x => { x.uploadedMeta = null; });
        renderPhotoLists();
      });
      container.querySelectorAll('[data-mv-dn]').forEach(b => b.onclick = () => {
        const i = Number(b.dataset.mvDn);
        [state.receiptPhotos[i], state.receiptPhotos[i + 1]] = [state.receiptPhotos[i + 1], state.receiptPhotos[i]];
        state.receiptPhotos.forEach(x => { x.uploadedMeta = null; });
        renderPhotoLists();
      });
      container.querySelectorAll('[data-rm-ph]').forEach(b => b.onclick = () => {
        state.receiptPhotos.splice(Number(b.dataset.rmPh), 1);
        renderPhotoLists();
      });
    };

    build($('scan-photo-list'));
    build($('json-photo-list'));
    const total = state.receiptPhotos.reduce((a, b) => a + b.sizeBytes, 0);
    $('scan-total-size').textContent = state.receiptPhotos.length
      ? `${state.receiptPhotos.length}/4 foto siap · total ${formatBytes(total)}`
      : '';
    $('btn-run-scan').disabled = state.receiptPhotos.length === 0;
  }

  async function runAiScan() {
    if (!state.receiptPhotos.length) return;
    const btn = $('btn-run-scan');
    const st = $('scan-status');
    btn.disabled = true;
    btn.textContent = 'Membaca struk dengan AI...';
    st.className = 'alert alert-info';
    st.textContent = 'Mengirim potongan foto ke Gemini API (model utama + auto-fallback)...';
    st.classList.remove('hidden');

    try {
      const res = await apiCall({
        action: 'scan_receipt',
        images: state.receiptPhotos.map(p => ({ mimeType: p.mimeType, base64: p.base64 })),
      });
      st.textContent = `Berhasil dibaca menggunakan model: ${res.model_used}`;
      openReceiptEditor(res.result, 'scan_api', `AI (${res.model_used})`);
      toast('Struk terbaca! Cek validasi sebelum simpan.', 'ok');
    } catch (err) {
      st.className = 'alert alert-error';
      st.textContent = err.message;
      toast('Scan gagal — coba tab Tempel JSON jika server AI sibuk.', 'err');
    } finally {
      btn.disabled = state.receiptPhotos.length === 0;
      btn.textContent = 'Proses Scan AI';
    }
  }

  function buildCopyPrompt() {
    const posNames = [...new Set(activeCategories('pengeluaran').map(c => c.sub_pos ? `${c.pos} (${c.sub_pos})` : c.pos))];
    return [
      'Kamu membaca foto struk belanja Indonesia (jika lebih dari 1 foto, urut dari ATAS ke BAWAH untuk SATU struk yang sama).',
      'Tugas:',
      '1. Gabungkan seluruh baris barang dan hapus baris duplikat akibat overlap sambungan foto.',
      '2. Jika ada item serupa yang ragu apakah beli 2x atau overlap, tetap masukkan dan beri duplikat_curiga: true.',
      '3. Nominal bilangan bulat Rupiah murni tanpa titik/Rp. qty boleh desimal.',
      '4. Pisahkan diskon_total (positif), pajak_biaya (PPN/admin/kantong positif), dan total_struk (Grand Total tercetak).',
      '5. Pilih suggested_pos paling cocok dari: ' + posNames.join(', ') + '.',
      'Balas HANYA JSON valid dengan skema:',
      '{"toko":"","tanggal":"YYYY-MM-DD","suggested_pos":"","items":[{"nama_item":"","qty":1,"satuan":"pcs","harga_satuan":0,"diskon_item":0,"subtotal":0,"saran_pos":"","duplikat_curiga":false}],"diskon_total":0,"pajak_biaya":0,"total_struk":0,"catatan_pembacaan":""}',
    ].join('\n');
  }

  function parsePastedJson() {
    const raw = $('json-input').value.trim();
    const st = $('json-status');
    st.classList.add('hidden');
    if (!raw) {
      st.textContent = 'Tempel teks JSON terlebih dahulu.';
      st.classList.remove('hidden');
      return;
    }
    try {
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const first = cleaned.indexOf('{');
      const last = cleaned.lastIndexOf('}');
      if (first < 0 || last <= first) throw new Error('Objek JSON { ... } tidak ditemukan.');
      const obj = JSON.parse(cleaned.slice(first, last + 1));
      openReceiptEditor(obj, 'paste_json', 'Tempel JSON');
      toast('JSON valid! Silakan cek kecocokan nominal.', 'ok');
    } catch (err) {
      st.textContent = 'Gagal membaca JSON: ' + err.message;
      st.classList.remove('hidden');
    }
  }

  function openReceiptEditor(data, source, badgeText, editMeta = null) {
    const defaultCat = (editMeta && editMeta.categoryId) || matchCategoryId(data.suggested_pos || '');
    const items = Array.isArray(data.items) ? data.items.map(it => {
      const qty = parseDecimal(it.qty);
      const harga = Math.round(Number(it.harga_satuan) || 0);
      const disc = Math.round(Number(it.diskon_item) || 0);
      const sub = editMeta
        ? Math.round(Number(it.subtotal) || 0)
        : (Number(it.subtotal) > 0 ? Math.round(Number(it.subtotal)) : Math.max(0, Math.round(qty * harga - disc)));
      return {
        nama_item: String(it.nama_item || ''),
        qty,
        satuan: String(it.satuan || 'pcs'),
        harga_satuan: harga,
        diskon_item: disc,
        subtotal: sub,
        category_id: it.category_id || matchCategoryId(it.saran_pos || data.suggested_pos || '') || defaultCat,
        is_duplikat_curiga: Boolean(it.duplikat_curiga || it.is_duplikat_curiga),
      };
    }) : [];

    state.receiptDraft = {
      source,
      toko: String(data.toko || ''),
      tanggal: normDate(data.tanggal) || todayJakarta(),
      category_id: defaultCat,
      diskon_total: Math.round(Number(data.diskon_total) || 0),
      pajak_biaya: Math.round(Number(data.pajak_biaya) || 0),
      total_struk: Math.round(Number(data.total_struk) || 0),
      note: String(data.catatan_pembacaan || ''),
      items,
      editingTxId: editMeta ? editMeta.txId : null,
      editingGroupId: editMeta ? (editMeta.receiptGroupId || '') : '',
    };

    $('re-source-badge').textContent = badgeText;
    $('re-toko').value = state.receiptDraft.toko;
    $('re-tanggal').value = state.receiptDraft.tanggal;
    fillCategorySelect($('re-cat'), 'pengeluaran', defaultCat);
    $('re-diskon').value = state.receiptDraft.diskon_total;
    $('re-pajak').value = state.receiptDraft.pajak_biaya;
    $('re-total-struk').value = state.receiptDraft.total_struk;
    $('re-accept-diff').checked = Boolean(editMeta && editMeta.acceptDiff);
    $('re-save-status').classList.add('hidden');
    $('btn-save-receipt').textContent = editMeta ? 'Simpan Perubahan' : 'Simpan & Arsipkan Struk';
    $('btn-cancel-receipt').textContent = editMeta ? 'Batal Edit' : 'Batal';

    if (editMeta) {
      $('input-mode-tabs').classList.add('hidden');
      $('panel-manual').classList.add('hidden');
      $('panel-scan').classList.add('hidden');
      $('panel-json').classList.add('hidden');
    }

    if (state.receiptDraft.note) {
      $('re-note').textContent = editMeta ? state.receiptDraft.note : ('Catatan AI: ' + state.receiptDraft.note);
      $('re-note').classList.remove('hidden');
    } else {
      $('re-note').classList.add('hidden');
    }

    $('receipt-editor').classList.remove('hidden');
    renderReceiptItems();
    updateChecksum();
    $('receipt-editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderReceiptItems() {
    const d = state.receiptDraft;
    if (!d) return;
    $('re-item-count').textContent = String(d.items.length);

    $('re-items-list').innerHTML = d.items.map((it, idx) => `
      <div class="item-row-card ${it.is_duplikat_curiga ? 'is-dup' : ''}">
        <div class="item-row-top">
          <strong>Item #${idx + 1} ${it.is_duplikat_curiga ? '<span class="badge badge-amber">Duplikat?</span>' : ''}</strong>
          <button type="button" class="btn btn-danger-outline btn-sm" data-del-item="${idx}">Hapus</button>
        </div>
        <div class="item-grid">
          <div class="span-2">
            <label>Nama Barang</label>
            <input type="text" data-it-field="nama_item" data-idx="${idx}" value="${esc(it.nama_item)}" />
          </div>
          <div>
            <label>Qty</label>
            <input type="text" inputmode="decimal" data-it-field="qty" data-idx="${idx}" value="${it.qty}" />
          </div>
          <div>
            <label>Satuan</label>
            <input type="text" data-it-field="satuan" data-idx="${idx}" value="${esc(it.satuan)}" />
          </div>
          <div>
            <label>Harga Satuan</label>
            <input type="text" inputmode="numeric" data-it-field="harga_satuan" data-idx="${idx}" value="${it.harga_satuan}" />
          </div>
          <div>
            <label>Diskon Item</label>
            <input type="text" inputmode="numeric" data-it-field="diskon_item" data-idx="${idx}" value="${it.diskon_item}" />
          </div>
          <div>
            <label>Subtotal</label>
            <input type="text" inputmode="numeric" data-it-field="subtotal" data-idx="${idx}" value="${it.subtotal}" />
          </div>
          <div class="span-2">
            <label>Pos Kategori Item</label>
            <select data-it-field="category_id" data-idx="${idx}"></select>
          </div>
        </div>
      </div>
    `).join('');

    $('re-items-list').querySelectorAll('select[data-it-field="category_id"]').forEach(sel => {
      const idx = Number(sel.dataset.idx);
      fillCategorySelect(sel, 'pengeluaran', d.items[idx].category_id);
      sel.onchange = () => { d.items[idx].category_id = sel.value; };
    });

    $('re-items-list').querySelectorAll('input[data-it-field]').forEach(inp => {
      const idx = Number(inp.dataset.idx);
      const field = inp.dataset.itField;
      inp.oninput = () => {
        const item = d.items[idx];
        if (field === 'nama_item' || field === 'satuan') {
          item[field] = inp.value;
        } else if (field === 'qty') {
          item.qty = parseDecimal(inp.value);
          item.subtotal = Math.max(0, Math.round(item.qty * item.harga_satuan - item.diskon_item));
          const subEl = $('re-items-list').querySelector(`input[data-it-field="subtotal"][data-idx="${idx}"]`);
          if (subEl) subEl.value = item.subtotal;
        } else if (field === 'harga_satuan' || field === 'diskon_item') {
          item[field] = parseIntInput(inp.value);
          item.subtotal = Math.max(0, Math.round(item.qty * item.harga_satuan - item.diskon_item));
          const subEl = $('re-items-list').querySelector(`input[data-it-field="subtotal"][data-idx="${idx}"]`);
          if (subEl) subEl.value = item.subtotal;
        } else if (field === 'subtotal') {
          item.subtotal = parseIntInput(inp.value);
        }
        updateChecksum();
      };
    });

    $('re-items-list').querySelectorAll('[data-del-item]').forEach(btn => {
      btn.onclick = () => {
        d.items.splice(Number(btn.dataset.delItem), 1);
        renderReceiptItems();
        updateChecksum();
      };
    });
  }

  function calcChecksum() {
    const d = state.receiptDraft;
    const sumItems = d.items.reduce((a, it) => a + (Number(it.subtotal) || 0), 0);
    const disc = parseIntInput($('re-diskon').value);
    const tax = parseIntInput($('re-pajak').value);
    const totalStruk = parseIntInput($('re-total-struk').value);
    const calculated = sumItems - disc + tax;
    const diff = totalStruk - calculated;
    return { sumItems, disc, tax, totalStruk, calculated, diff };
  }

  function updateChecksum() {
    if (!state.receiptDraft) return;
    const c = calcChecksum();
    const box = $('re-checksum-box');
    const isOk = c.totalStruk > 0 && c.diff === 0;
    box.className = 'checksum-box ' + (isOk ? 'ok' : 'warn');
    box.innerHTML = `
      <div>Subtotal item: <strong>${formatRp(c.sumItems)}</strong> − Diskon: <strong>${formatRp(c.disc)}</strong> + Pajak/Biaya: <strong>${formatRp(c.tax)}</strong></div>
      <div>Total Hitung: <strong>${formatRp(c.calculated)}</strong> · Total Tercetak: <strong>${formatRp(c.totalStruk)}</strong></div>
      <div>${isOk
        ? '✓ <strong>Cocok!</strong> Selisih Rp 0.'
        : `⚠ <strong>Selisih ${formatRp(c.diff)}</strong> — periksa baris barang, diskon, atau pajak sebelum menyimpan.`}</div>
    `;
    $('re-diff-actions').classList.toggle('hidden', isOk);
    $('re-accept-wrap').classList.toggle('hidden', isOk);
  }

  async function saveReceiptTransaction() {
    const d = state.receiptDraft;
    if (!d) return;
    const c = calcChecksum();
    const finalTotal = c.totalStruk > 0 ? c.totalStruk : c.calculated;
    if (finalTotal <= 0) {
      toast('Total transaksi harus lebih dari Rp 0.', 'err');
      return;
    }
    if (c.totalStruk > 0 && c.diff !== 0 && !$('re-accept-diff').checked) {
      toast('Masih ada selisih. Koreksi nominal atau centang "Tetap simpan".', 'err');
      return;
    }

    const btn = $('btn-save-receipt');
    const st = $('re-save-status');
    btn.disabled = true;
    st.className = 'alert alert-info';
    st.classList.remove('hidden');

    try {
      const tanggal = $('re-tanggal').value || todayJakarta();
      const tahun = tanggal.slice(0, 4);
      const bulan = tanggal.slice(5, 7);
      const catId = $('re-cat').value || matchCategoryId('');
      const toko = $('re-toko').value.trim() || 'Belanja Struk';

      if (d.editingTxId) {
        st.textContent = 'Menyimpan perubahan transaksi & rincian item...';
        await apiCall({
          action: 'update_transaction',
          transaction: {
            id: d.editingTxId,
            tanggal,
            menu: 'pengeluaran',
            category_id: catId,
            arah: 'keluar',
            uraian: toko,
            jumlah: finalTotal,
            subtotal_item: c.sumItems,
            diskon_total: c.disc,
            pajak_biaya: c.tax,
            keterangan: d.items.length ? `${d.items.length} item (${d.source})` : '',
            pihak: '',
            jatuh_tempo: '',
            sumber: d.source,
            receipt_group_id: d.editingGroupId || '',
          },
          receipt_group: d.editingGroupId ? {
            toko,
            tanggal_struk: tanggal,
            total_struk: finalTotal,
            status_koreksi: c.diff === 0 ? 'terverifikasi' : 'selisih_diterima',
          } : null,
          items: d.items.map(it => ({
            category_id: it.category_id || catId,
            nama_item: it.nama_item,
            qty: it.qty,
            satuan: it.satuan,
            harga_satuan: it.harga_satuan,
            diskon_item: it.diskon_item,
            subtotal: it.subtotal,
            is_duplikat_curiga: Boolean(it.is_duplikat_curiga),
          })),
        });

        const backTo = state.returnView || 'riwayat';
        const savedYear = Number(tanggal.slice(0, 4));
        state.receiptDraft = null;
        $('receipt-editor').classList.add('hidden');
        exitEditUi();
        switchInputMode(state.inputMode);
        toast('Perubahan transaksi struk disimpan!', 'ok');
        await syncData(true);
        switchView(backTo);
        if (savedYear !== state.year && savedYear !== state.year - 1) {
          toast(`Tersimpan di tahun ${savedYear}. Ganti filter tahun untuk melihatnya.`, 'ok');
        }
        return;
      }

      let receiptGroupId = '';
      const uploadedFiles = [];

      if (state.receiptPhotos.length > 0) {
        receiptGroupId = d.groupId || makeUuid();
        d.groupId = receiptGroupId;

        for (let i = 0; i < state.receiptPhotos.length; i++) {
          const p = state.receiptPhotos[i];
          if (p.uploadedMeta) {
            uploadedFiles.push(p.uploadedMeta);
            continue;
          }
          st.textContent = `Mengunggah foto arsip ${i + 1}/${state.receiptPhotos.length} ke Google Drive...`;
          const up = await apiCall({
            action: 'upload_receipt_part',
            receipt_group_id: receiptGroupId,
            urutan: i + 1,
            tahun,
            bulan,
            mimeType: p.mimeType,
            base64: p.base64,
          });
          p.uploadedMeta = {
            urutan: up.urutan,
            file_id: up.file_id,
            mime_type: up.mime_type,
            ukuran_bytes: up.ukuran_bytes,
          };
          uploadedFiles.push(p.uploadedMeta);
        }
      }

      st.textContent = 'Menyimpan transaksi & rincian item ke Spreadsheet...';
      const txId = d.txId || makeUuid();
      d.txId = txId;

      await apiCall({
        action: 'save_transaction',
        transaction: {
          id: txId,
          tanggal,
          menu: 'pengeluaran',
          category_id: catId,
          arah: 'keluar',
          uraian: toko,
          jumlah: finalTotal,
          subtotal_item: c.sumItems,
          diskon_total: c.disc,
          pajak_biaya: c.tax,
          keterangan: d.items.length ? `${d.items.length} item (${d.source})` : '',
          pihak: '',
          jatuh_tempo: '',
          sumber: d.source,
          receipt_group_id: receiptGroupId,
        },
        receipt_group: uploadedFiles.length > 0 ? {
          id: receiptGroupId,
          toko,
          tanggal_struk: tanggal,
          total_struk: finalTotal,
          status_koreksi: c.diff === 0 ? 'terverifikasi' : 'selisih_diterima',
        } : null,
        uploaded_files: uploadedFiles,
        items: d.items.map(it => ({
          category_id: it.category_id || catId,
          nama_item: it.nama_item,
          qty: it.qty,
          satuan: it.satuan,
          harga_satuan: it.harga_satuan,
          diskon_item: it.diskon_item,
          subtotal: it.subtotal,
          is_duplikat_curiga: Boolean(it.is_duplikat_curiga),
        })),
      });

      state.receiptDraft = null;
      state.receiptPhotos = [];
      $('receipt-editor').classList.add('hidden');
      $('json-input').value = '';
      $('scan-status').classList.add('hidden');
      $('json-status').classList.add('hidden');
      renderPhotoLists();
      toast('Struk & rincian berhasil disimpan!', 'ok');
      await syncData(true);
      switchView('riwayat');
    } catch (err) {
      st.className = 'alert alert-error';
      st.textContent = err.message;
      toast('Gagal menyimpan struk. Foto yang sudah terunggah tidak hilang saat dicoba ulang.', 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = (state.receiptDraft && state.receiptDraft.editingTxId)
        ? 'Simpan Perubahan'
        : 'Simpan & Arsipkan Struk';
    }
  }

  // ==================== 3. RIWAYAT, REKAP HARIAN & MOM ====================
  function getFilteredRiwayat() {
    const q = $('r-search').value.trim().toLowerCase();
    const menuF = $('r-filter-menu').value;
    const catF = $('r-filter-cat').value;

    const itemTextByTx = new Map();
    if (q) {
      state.transaction_items.forEach(it => {
        const prev = itemTextByTx.get(it.transaction_id) || '';
        itemTextByTx.set(it.transaction_id, prev + ' ' + String(it.nama_item || '').toLowerCase());
      });
    }

    return state.transactions.filter(tx => {
      const d = normDate(tx.tanggal);
      if (state.dateFilter) {
        if (d !== state.dateFilter) return false;
      } else if (!txMatchesSelectedPeriod(tx)) {
        return false;
      }
      if (menuF && tx.menu !== menuF) return false;
      if (catF && String(tx.category_id) !== String(catF)) return false;
      if (q) {
        const c = catById(tx.category_id);
        const hay = `${tx.uraian} ${tx.keterangan} ${tx.pihak} ${catLabel(c)} ${itemTextByTx.get(tx.id) || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => normDate(b.tanggal).localeCompare(normDate(a.tanggal)) || String(b.created_at).localeCompare(String(a.created_at)));
  }

  function renderRiwayat() {
    updateRiwayatTabs();

    const chipRow = $('r-date-chip');
    if (state.dateFilter) {
      chipRow.classList.remove('hidden');
      chipRow.innerHTML = `
        <span class="date-chip">
          Filter tanggal: ${formatDateId(state.dateFilter, true)}
          <button type="button" id="btn-clear-date-filter" aria-label="Hapus filter tanggal">✕</button>
        </span>
      `;
      $('btn-clear-date-filter').onclick = () => {
        state.dateFilter = '';
        renderRiwayat();
      };
    } else {
      chipRow.classList.add('hidden');
      chipRow.innerHTML = '';
    }

    const list = getFilteredRiwayat();
    const inc = list.filter(t => t.menu === 'pemasukan').reduce((a, b) => a + (Number(b.jumlah) || 0), 0);
    const exp = list.filter(t => t.menu === 'pengeluaran').reduce((a, b) => a + (Number(b.jumlah) || 0), 0);
    $('r-summary').innerHTML = `
      <span>Jumlah: <strong>${list.length}</strong> transaksi</span>
      <span>Masuk: <strong class="amt-in">${formatRp(inc)}</strong></span>
      <span>Keluar: <strong class="amt-out">${formatRp(exp)}</strong></span>
      <span>Bersih: <strong class="${inc - exp >= 0 ? 'amt-in' : 'amt-out'}">${formatRp(inc - exp)}</strong></span>
    `;

    const byDate = new Map();
    list.forEach(t => {
      const d = normDate(t.tanggal);
      if (!byDate.has(d)) byDate.set(d, []);
      byDate.get(d).push(t);
    });

    const box = $('r-list-container');
    if (!list.length) {
      box.innerHTML = '<div class="empty-state">Tidak ada transaksi yang cocok dengan filter ini.</div>';
    } else {
      let html = '';
      byDate.forEach((rows, d) => {
        const dayIn = rows.filter(x => x.menu === 'pemasukan').reduce((a, b) => a + (Number(b.jumlah) || 0), 0);
        const dayOut = rows.filter(x => x.menu === 'pengeluaran').reduce((a, b) => a + (Number(b.jumlah) || 0), 0);
        const dayNet = dayIn - dayOut;
        html += `
          <div class="tx-date-head">
            <span class="tx-date-title">${formatDateId(d, true)} ${dayBadgeHtml(d)}</span>
            <span class="tx-date-totals">
              ${dayIn ? `<span class="amt-in">Masuk +${formatRp(dayIn)}</span>` : ''}
              ${dayOut ? `<span class="amt-out">Keluar -${formatRp(dayOut)}</span>` : ''}
              ${(dayIn || dayOut) ? `<span class="${dayNet >= 0 ? 'amt-in' : 'amt-out'}">Bersih ${dayNet >= 0 ? '+' : ''}${formatRp(dayNet)}</span>` : ''}
            </span>
          </div>
        `;
        html += rows.map(txRowHtml).join('');
      });
      box.innerHTML = html;
      bindTxRowClicks(box);
    }

    renderDailyRecap();
    renderMom();
  }

  function renderDailyRecap() {
    document.querySelectorAll('[data-daily-range]').forEach(b => {
      b.classList.toggle('active', b.dataset.dailyRange === state.dailyRange);
    });

    const dailyMap = buildDailyMap();
    const datesAsc = getDailyDateWindow(state.dailyRange);
    const wrap = $('r-daily-container');
    const kpiBox = $('daily-kpis');

    if (!datesAsc.length) {
      kpiBox.innerHTML = '';
      wrap.innerHTML = '<div class="empty-state">Belum ada data harian di rentang ini.</div>';
      return;
    }

    const statsDesc = [...datesAsc].reverse().map(iso => dailyMap.get(iso) || { iso, inc: 0, exp: 0, count: 0 });
    const totalInc = statsDesc.reduce((a, b) => a + b.inc, 0);
    const totalExp = statsDesc.reduce((a, b) => a + b.exp, 0);
    const avgExp = totalExp / statsDesc.length;
    const peak = [...statsDesc].sort((a, b) => b.exp - a.exp)[0];

    kpiBox.innerHTML = `
      <div class="daily-stat">
        <div class="kpi-label">Total Masuk (${statsDesc.length} hari)</div>
        <div class="kpi-val amt-in">${formatRp(totalInc)}</div>
      </div>
      <div class="daily-stat">
        <div class="kpi-label">Total Keluar (${statsDesc.length} hari)</div>
        <div class="kpi-val amt-out">${formatRp(totalExp)}</div>
      </div>
      <div class="daily-stat">
        <div class="kpi-label">Rata-rata Keluar / Hari</div>
        <div class="kpi-val">${formatRp(avgExp)}</div>
      </div>
      <div class="daily-stat">
        <div class="kpi-label">Pengeluaran Tertinggi</div>
        <div class="kpi-val amt-out">${formatRp(peak ? peak.exp : 0)}</div>
        <div class="kpi-sub">${peak && peak.exp > 0 ? formatDateId(peak.iso, true) : '-'}</div>
      </div>
    `;

    const todayIso = todayJakarta();
    const minLoaded = `${state.year - 1}-12-01`;

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Tanggal</th>
            <th class="num">Tx</th>
            <th class="num">Pemasukan</th>
            <th class="num">Pengeluaran</th>
            <th class="num">Bersih</th>
            <th class="num">Keluar vs H-1</th>
          </tr>
        </thead>
        <tbody>
          ${statsDesc.map(r => {
            const net = r.inc - r.exp;
            const prevIso = shiftDate(r.iso, -1);
            let vsHtml = '<span class="muted">—</span>';
            if (prevIso >= minLoaded) {
              const prevExp = (dailyMap.get(prevIso) || { exp: 0 }).exp;
              const diff = r.exp - prevExp;
              if (r.exp === 0 && prevExp === 0) {
                vsHtml = '<span class="muted">—</span>';
              } else if (diff === 0) {
                vsHtml = '<span class="muted">Sama</span>';
              } else if (prevExp === 0) {
                vsHtml = `<span class="delta-neg">▲ +${formatRpCompact(diff)}</span>`;
              } else {
                const pct = Math.abs((diff / prevExp) * 100).toFixed(0);
                const cls = diff > 0 ? 'delta-neg' : 'delta-pos';
                const arrow = diff > 0 ? '▲' : '▼';
                vsHtml = `<span class="${cls}">${arrow} ${pct}%</span><span class="sub-delta ${cls}">${diff > 0 ? '+' : '-'}${formatRpCompact(Math.abs(diff))}</span>`;
              }
            }
            return `
              <tr class="daily-row-click ${r.iso === todayIso ? 'is-today' : ''}" data-pick-date="${r.iso}">
                <td><strong>${formatDateId(r.iso, true)}</strong> ${dayBadgeHtml(r.iso)}</td>
                <td class="num muted">${r.count}</td>
                <td class="num ${r.inc ? 'amt-in' : 'muted'}">${formatRp(r.inc)}</td>
                <td class="num ${r.exp ? 'amt-out' : 'muted'}">${formatRp(r.exp)}</td>
                <td class="num ${net === 0 ? 'muted' : (net > 0 ? 'amt-in' : 'amt-out')}">${net > 0 ? '+' : ''}${formatRp(net)}</td>
                <td class="num">${vsHtml}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('[data-pick-date]').forEach(tr => {
      tr.onclick = () => {
        state.dateFilter = tr.dataset.pickDate;
        state.rTab = 'list';
        renderRiwayat();
      };
    });
  }

  function renderMom() {
    const wrap = $('r-mom-container');
    const prevYm = getPrevYearMonth();
    if (!prevYm) {
      $('mom-period-label').textContent = '';
      wrap.innerHTML = '<div class="empty-state">Pilih satu bulan spesifik di atas untuk melihat perbandingan MoM.</div>';
      return;
    }
    const curYm = getSelectedYm();
    $('mom-period-label').textContent = `${curYm} vs ${prevYm}`;

    const curTx = state.transactions.filter(t => normDate(t.tanggal).startsWith(curYm));
    const prevTx = state.transactions.filter(t => normDate(t.tanggal).startsWith(prevYm));

    const map = new Map();
    const add = (tx, bucket) => {
      if (tx.menu !== 'pemasukan' && tx.menu !== 'pengeluaran') return;
      const c = catById(tx.category_id);
      const key = `${tx.menu}|${c ? c.pos : 'Lainnya'}`;
      if (!map.has(key)) map.set(key, { menu: tx.menu, pos: c ? c.pos : 'Lainnya', cur: 0, prev: 0 });
      map.get(key)[bucket] += Number(tx.jumlah) || 0;
    };
    curTx.forEach(t => add(t, 'cur'));
    prevTx.forEach(t => add(t, 'prev'));

    const rows = [...map.values()].sort((a, b) => a.menu.localeCompare(b.menu) || b.cur - a.cur);
    if (!rows.length) {
      wrap.innerHTML = '<div class="empty-state">Belum ada data pemasukan/pengeluaran untuk dibandingkan.</div>';
      return;
    }

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Pos</th>
            <th>Menu</th>
            <th class="num">Bulan Lalu</th>
            <th class="num">Bulan Ini</th>
            <th class="num">Selisih</th>
            <th class="num">%</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(r => {
            const diff = r.cur - r.prev;
            const pct = r.prev > 0 ? ((diff / r.prev) * 100).toFixed(1) + '%' : 'Baru';
            const good = r.menu === 'pemasukan' ? diff >= 0 : diff <= 0;
            const cls = diff === 0 ? '' : (good ? 'delta-pos' : 'delta-neg');
            return `
              <tr>
                <td><strong>${esc(r.pos)}</strong></td>
                <td><span class="badge ${MENU_META[r.menu].badge}">${MENU_META[r.menu].label}</span></td>
                <td class="num">${formatRp(r.prev)}</td>
                <td class="num">${formatRp(r.cur)}</td>
                <td class="num ${cls}">${diff >= 0 ? '+' : ''}${formatRp(diff)}</td>
                <td class="num ${cls}">${pct}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  }

  function exportCsv() {
    const escCsv = v => `"${String(v ?? '').replace(/"/g, '""')}"`;

    if (state.rTab === 'daily') {
      const dailyMap = buildDailyMap();
      const dates = getDailyDateWindow(state.dailyRange);
      if (!dates.length) {
        toast('Tidak ada data harian untuk diekspor.', 'err');
        return;
      }
      const header = ['Tanggal', 'Hari', 'Jumlah Tx', 'Pemasukan', 'Pengeluaran', 'Bersih'];
      const lines = [header.join(',')].concat([...dates].reverse().map(iso => {
        const s = dailyMap.get(iso) || { inc: 0, exp: 0, count: 0 };
        return [iso, dayNameId(iso), s.count, s.inc, s.exp, s.inc - s.exp].map(escCsv).join(',');
      }));
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `CAKEP_Harian_${state.year}_${state.dailyRange}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
      return;
    }

    const rows = getFilteredRiwayat();
    if (!rows.length) {
      toast('Tidak ada data untuk diekspor.', 'err');
      return;
    }
    const header = ['Tanggal', 'Menu', 'Pos', 'Arah', 'Uraian', 'Jumlah', 'Diskon', 'Pajak', 'Pihak', 'Jatuh Tempo', 'Keterangan', 'Sumber'];
    const lines = [header.join(',')].concat(rows.map(t => [
      normDate(t.tanggal), t.menu, catLabel(catById(t.category_id)), t.arah,
      t.uraian, Number(t.jumlah) || 0, Number(t.diskon_total) || 0, Number(t.pajak_biaya) || 0,
      t.pihak, normDate(t.jatuh_tempo), t.keterangan, t.sumber,
    ].map(escCsv).join(',')));

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `CAKEP_${state.year}_${state.month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // ==================== 4. POS KHUSUS ====================
  function renderPosKhusus() {
    const sk = state.saldo_kumulatif;
    $('pk-summary').innerHTML = `
      <div class="kpi-card is-saving"><div class="kpi-label">Saving (Sepanjang Waktu)</div><div class="kpi-val">${formatRp(sk.saving)}</div></div>
      <div class="kpi-card is-hutang"><div class="kpi-label">Hutang (Sepanjang Waktu)</div><div class="kpi-val">${formatRp(sk.hutang)}</div></div>
      <div class="kpi-card is-piutang"><div class="kpi-label">Piutang (Sepanjang Waktu)</div><div class="kpi-val">${formatRp(sk.piutang)}</div></div>
    `;
    $('pk-note').textContent = `Kartu total di atas adalah akumulasi sepanjang waktu dari server. Rincian per pos di bawah membaca mutasi periode ${state.year - 1}-12 s.d. ${state.year}-12.`;

    document.querySelectorAll('[data-pk-tab]').forEach(b => {
      b.classList.toggle('active', b.dataset.pkTab === state.pkTab);
    });

    const tab = state.pkTab;
    const cats = activeCategories(tab);
    const txList = state.transactions.filter(t => t.menu === tab);

    const calcNet = (list, menu) => list.reduce((acc, t) => {
      const j = Number(t.jumlah) || 0;
      if (menu === 'saving') return acc + (t.arah === 'setor' ? j : -j);
      if (menu === 'hutang') return acc + (t.arah === 'tambah_hutang' ? j : -j);
      if (menu === 'piutang') return acc + (t.arah === 'beri_pinjaman' ? j : -j);
      return acc;
    }, 0);

    const cards = cats.map(c => {
      const rows = txList.filter(t => String(t.category_id) === String(c.id));
      const net = calcNet(rows, tab);
      const latestDue = rows.map(r => normDate(r.jatuh_tempo)).filter(Boolean).sort().pop() || '';
      const pihakSet = [...new Set(rows.map(r => r.pihak).filter(Boolean))];
      const duePast = latestDue && latestDue < todayJakarta() && net > 0;

      const btn1 = tab === 'saving'
        ? { label: '+ Setor', arah: 'setor', cls: 'btn-primary' }
        : (tab === 'hutang'
          ? { label: 'Bayar / Cicil', arah: 'bayar_hutang', cls: 'btn-primary' }
          : { label: 'Terima Bayar', arah: 'terima_bayar', cls: 'btn-primary' });
      const btn2 = tab === 'saving'
        ? { label: 'Tarik', arah: 'tarik' }
        : (tab === 'hutang'
          ? { label: '+ Hutang Baru', arah: 'tambah_hutang' }
          : { label: '+ Beri Pinjaman', arah: 'beri_pinjaman' });

      return `
        <div class="special-card">
          <div class="special-card-top">
            <div>
              <strong>${esc(catLabel(c))}</strong>
              <div class="muted small">${rows.length} mutasi dimuat${pihakSet.length ? ' · ' + esc(pihakSet.join(', ')) : ''}</div>
            </div>
            <span class="badge ${MENU_META[tab].badge}">${MENU_META[tab].label}</span>
          </div>
          <div class="special-val">${formatRp(net)}</div>
          ${latestDue ? `<div class="${duePast ? 'due-warn' : 'muted small'}">Jatuh tempo terakhir: ${formatDateId(latestDue)} ${duePast ? '(Lewat!)' : ''}</div>` : ''}
          <div class="btn-row">
            <button type="button" class="btn ${btn1.cls} btn-sm" data-pk-act="${tab}|${btn1.arah}|${esc(c.id)}|${esc(pihakSet[0] || '')}">${btn1.label}</button>
            <button type="button" class="btn btn-ghost btn-sm" data-pk-act="${tab}|${btn2.arah}|${esc(c.id)}|${esc(pihakSet[0] || '')}">${btn2.label}</button>
          </div>
        </div>
      `;
    }).join('');

    $('pk-list').innerHTML = cards || '<div class="empty-state">Belum ada kategori di menu ini.</div>';
    $('pk-list').querySelectorAll('[data-pk-act]').forEach(btn => {
      btn.onclick = () => {
        const [menu, arah, catId, pihak] = btn.dataset.pkAct.split('|');
        prefillManual(menu, arah, catId, pihak);
      };
    });
  }

  // ==================== 5. ARSIP STRUK ====================
  function renderArsip() {
    const q = $('a-search').value.trim().toLowerCase();
    const groups = [...state.receipt_groups]
      .filter(g => !q || `${g.toko} ${normDate(g.tanggal_struk)}`.toLowerCase().includes(q))
      .sort((a, b) => normDate(b.tanggal_struk).localeCompare(normDate(a.tanggal_struk)));

    if (!groups.length) {
      $('a-list').innerHTML = '<div class="empty-state">Belum ada arsip foto struk pada periode ini.</div>';
      return;
    }

    $('a-list').innerHTML = groups.map(g => {
      const files = state.receipt_files.filter(f => String(f.receipt_group_id) === String(g.id));
      const tx = state.transactions.find(t => String(t.receipt_group_id) === String(g.id));
      const ok = g.status_koreksi === 'terverifikasi';
      return `
        <div class="special-card">
          <div class="special-card-top">
            <div>
              <strong>${esc(g.toko || 'Struk Belanja')}</strong>
              <div class="muted small">${formatDateId(g.tanggal_struk)} · ${files.length} potongan foto</div>
            </div>
            <span class="badge ${ok ? 'badge-emerald' : 'badge-amber'}">${ok ? 'Cocok' : esc(g.status_koreksi || 'Cek')}</span>
          </div>
          <div class="special-val">${formatRp(g.total_struk)}</div>
          <div class="btn-row">
            <button type="button" class="btn btn-outline btn-sm" data-open-tx="${esc(tx ? tx.id : '')}" data-open-group="${esc(g.id)}">Lihat Struk &amp; Rincian</button>
          </div>
        </div>
      `;
    }).join('');

    $('a-list').querySelectorAll('[data-open-group]').forEach(btn => {
      btn.onclick = () => {
        if (btn.dataset.openTx) openTransactionDetail(btn.dataset.openTx);
        else openReceiptOnlyModal(btn.dataset.openGroup);
      };
    });
  }

  // ==================== 6. PENGATURAN ====================
  function renderSettings() {
    $('s-url').value = state.apiUrl;
    $('s-remember-pin').checked = localStorage.getItem(STORAGE.REMEMBER) === '1';
    $('s-last-sync').textContent = state.lastSync || '-';
    $('s-cat-count').textContent = String(activeCategories('').length);

    const menus = ['pemasukan', 'pengeluaran', 'saving', 'hutang', 'piutang'];
    $('s-cat-list').innerHTML = menus.map(m => {
      const cats = activeCategories(m);
      return `
        <div class="cat-group-box">
          <strong>${MENU_META[m].label} (${cats.length})</strong>
          <div class="cat-tags">${cats.map(c => `<span class="badge badge-slate">${esc(catLabel(c))}</span>`).join('')}</div>
        </div>
      `;
    }).join('');
  }

  // ==================== DETAIL TRANSAKSI & FOTO PRIVAT ====================
  async function loadReceiptGallery(groupId, container) {
    const files = state.receipt_files
      .filter(f => String(f.receipt_group_id) === String(groupId))
      .sort((a, b) => (Number(a.urutan) || 0) - (Number(b.urutan) || 0));
    if (!files.length) return;

    container.innerHTML = `<div class="muted small">Memuat ${files.length} foto arsip dari Google Drive...</div>`;
    const grid = document.createElement('div');
    grid.className = 'receipt-gallery';
    container.innerHTML = '';
    container.appendChild(grid);

    for (const f of files) {
      const holder = document.createElement('div');
      holder.className = 'muted small';
      holder.textContent = `Memuat bagian #${f.urutan}...`;
      grid.appendChild(holder);
      try {
        let dataUrl = state.imageCache.get(f.file_id);
        if (!dataUrl) {
          const res = await apiCall({ action: 'get_receipt_image', file_id: f.file_id });
          dataUrl = res.data_url;
          state.imageCache.set(f.file_id, dataUrl);
        }
        const img = document.createElement('img');
        img.src = dataUrl;
        img.alt = `Potongan struk #${f.urutan}`;
        img.onclick = () => {
          $('lightbox-img').src = dataUrl;
          $('lightbox-caption').textContent = `Potongan Struk #${f.urutan}`;
          $('lightbox-modal').classList.remove('hidden');
        };
        holder.replaceWith(img);
      } catch (err) {
        holder.textContent = `Gagal memuat #${f.urutan}: ${err.message}`;
      }
    }
  }

  function openTransactionDetail(txId) {
    const tx = state.transactions.find(t => String(t.id) === String(txId));
    if (!tx) return;
    state.detailTxId = tx.id;
    const c = catById(tx.category_id);
    const items = state.transaction_items.filter(it => String(it.transaction_id) === String(tx.id));

    $('detail-title').textContent = tx.uraian || catLabel(c);

    // Binding langsung ke transaksi yang sedang dibuka (anti-miss click)
    const editBtn = $('btn-detail-edit');
    const delBtn = $('btn-detail-delete');
    editBtn.classList.remove('hidden');
    delBtn.classList.remove('hidden');

    editBtn.onclick = () => {
      $('detail-modal').classList.add('hidden');
      try {
        startEditTransaction(tx.id);
      } catch (err) {
        toast('Gagal membuka form edit: ' + err.message, 'err');
      }
    };

    delBtn.onclick = async () => {
      const ok = await showConfirm(
        'Hapus Transaksi?',
        'Transaksi dan rincian item akan dihapus dari Spreadsheet. Jika ada foto struk, file cadangannya tetap aman di folder CAKEP_Arsip_Struk Google Drive.'
      );
      if (!ok) return;
      try {
        await apiCall({ action: 'delete_transaction', id: tx.id });
        $('detail-modal').classList.add('hidden');
        toast('Transaksi dihapus.', 'ok');
        await syncData(true);
      } catch (err) {
        toast(err.message, 'err');
      }
    };

    let html = `
      <div class="meta-rows">
        <div><span>Tanggal</span><strong>${formatDateId(tx.tanggal, true)}</strong></div>
        <div><span>Menu</span><span class="badge ${MENU_META[tx.menu].badge}">${MENU_META[tx.menu].label}</span></div>
        <div><span>Pos / Sub-Pos</span><strong>${esc(catLabel(c))}</strong></div>
        <div><span>Jumlah</span><strong>${formatRp(tx.jumlah)}</strong></div>
        ${tx.diskon_total ? `<div><span>Diskon Total</span><strong>${formatRp(tx.diskon_total)}</strong></div>` : ''}
        ${tx.pajak_biaya ? `<div><span>Pajak / Biaya</span><strong>${formatRp(tx.pajak_biaya)}</strong></div>` : ''}
        ${tx.pihak ? `<div><span>Pihak</span><strong>${esc(tx.pihak)}</strong></div>` : ''}
        ${tx.jatuh_tempo ? `<div><span>Jatuh Tempo</span><strong>${formatDateId(tx.jatuh_tempo)}</strong></div>` : ''}
        ${tx.keterangan ? `<div><span>Keterangan</span><strong>${esc(tx.keterangan)}</strong></div>` : ''}
        <div><span>Sumber</span><strong>${esc(tx.sumber || 'manual')}</strong></div>
      </div>
    `;

    if (items.length) {
      html += `
        <h4 style="margin:4px 0 0">Rincian Item (${items.length})</h4>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Barang</th><th class="num">Qty</th><th class="num">Subtotal</th></tr></thead>
            <tbody>
              ${items.sort((a, b) => (Number(a.urutan) || 0) - (Number(b.urutan) || 0)).map(it => `
                <tr>
                  <td>${esc(it.nama_item)}</td>
                  <td class="num">${it.qty} ${esc(it.satuan)}</td>
                  <td class="num">${formatRp(it.subtotal)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    html += `<div id="detail-receipt-photos"></div>`;
    $('detail-body').innerHTML = html;
    $('detail-modal').classList.remove('hidden');

    if (tx.receipt_group_id) {
      loadReceiptGallery(tx.receipt_group_id, $('detail-receipt-photos'));
    }
  }

  function openReceiptOnlyModal(groupId) {
    state.detailTxId = null;
    $('btn-detail-delete').classList.add('hidden');
    $('btn-detail-edit').classList.add('hidden');
    $('btn-detail-delete').onclick = null;
    $('btn-detail-edit').onclick = null;
    const g = state.receipt_groups.find(x => String(x.id) === String(groupId));
    $('detail-title').textContent = g ? (g.toko || 'Arsip Struk') : 'Arsip Struk';
    $('detail-body').innerHTML = `<div id="detail-receipt-photos"></div>`;
    $('detail-modal').classList.remove('hidden');
    loadReceiptGallery(groupId, $('detail-receipt-photos'));
  }

  // ==================== EVENT WIRING ====================
  function bindEvents() {
    $('auth-toggle-pin').onclick = () => {
      const inp = $('auth-pin');
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      $('auth-toggle-pin').textContent = show ? 'Sembunyi' : 'Lihat';
    };

    $('auth-form').onsubmit = async e => {
      e.preventDefault();
      const url = $('auth-url').value.trim();
      const pin = $('auth-pin').value.trim();
      const rem = $('auth-remember').checked;
      $('auth-error').classList.add('hidden');
      $('auth-status').textContent = 'Memverifikasi PIN & memuat data...';
      $('auth-status').classList.remove('hidden');
      $('auth-submit').disabled = true;

      try {
        state.apiUrl = url;
        state.pin = pin;
        await syncData(true);
        localStorage.setItem(STORAGE.URL, url);
        persistPin(rem);
        showAppShell();
        toast('Selamat datang di CAKEP!', 'ok');
      } catch (err) {
        $('auth-error').textContent = err.message;
        $('auth-error').classList.remove('hidden');
        state.pin = '';
      } finally {
        $('auth-status').classList.add('hidden');
        $('auth-submit').disabled = false;
      }
    };

    document.querySelectorAll('[data-nav]').forEach(btn => {
      btn.onclick = () => switchView(btn.dataset.nav);
    });
    $('btn-quick-scan').onclick = () => {
      switchView('input');
      switchInputMode('scan');
    };
    $('btn-goto-daily').onclick = () => {
      state.rTab = 'daily';
      switchView('riwayat');
    };
    $('btn-sync').onclick = () => syncData(false).catch(e => toast(e.message, 'err'));
    $('btn-lock').onclick = lockApp;
    $('sidebar-lock').onclick = lockApp;

    // Filter periode
    $('year-select').onchange = async () => {
      state.year = Number($('year-select').value);
      state.dateFilter = '';
      try { await syncData(true); } catch (e) { toast(e.message, 'err'); }
    };
    $('month-select').onchange = () => {
      state.month = $('month-select').value;
      state.dateFilter = '';
      renderDashboard();
      renderRiwayat();
    };

    // Rentang harian di Beranda
    document.querySelectorAll('[data-daily-chart]').forEach(btn => {
      btn.onclick = () => {
        state.chartDailyRange = btn.dataset.dailyChart;
        renderDailyChart(buildDailyMap());
      };
    });

    // Input mode tabs
    document.querySelectorAll('[data-input-mode]').forEach(b => {
      b.onclick = () => switchInputMode(b.dataset.inputMode);
    });
    $('m-menu').onchange = () => refreshManualCategories(true);
    $('m-jumlah').oninput = () => {
      $('m-jumlah-preview').textContent = formatRp(parseIntInput($('m-jumlah').value));
    };
    $('m-cancel-edit').onclick = () => {
      exitEditUi();
      switchView(state.returnView || 'riwayat');
    };
    $('manual-form').onsubmit = handleManualSubmit;

    // Scan & JSON
    $('scan-file-input').onchange = e => { addReceiptFiles(e.target.files); e.target.value = ''; };
    $('json-file-input').onchange = e => { addReceiptFiles(e.target.files); e.target.value = ''; };
    $('btn-run-scan').onclick = runAiScan;
    $('btn-copy-prompt').onclick = async () => {
      const prompt = buildCopyPrompt();
      try {
        await navigator.clipboard.writeText(prompt);
        toast('Prompt disalin! Tempel bersama foto struk di Gemini.', 'ok');
      } catch {
        $('json-input').value = prompt;
        toast('Clipboard ditolak browser — prompt diletakkan di kotak teks.', 'ok');
      }
    };
    $('btn-parse-json').onclick = parsePastedJson;

    // Receipt Editor
    ['re-diskon', 're-pajak', 're-total-struk'].forEach(id => {
      $(id).oninput = updateChecksum;
    });
    $('btn-add-item').onclick = () => {
      if (!state.receiptDraft) return;
      state.receiptDraft.items.push({
        nama_item: '', qty: 1, satuan: 'pcs', harga_satuan: 0,
        diskon_item: 0, subtotal: 0, category_id: $('re-cat').value, is_duplikat_curiga: false,
      });
      renderReceiptItems();
      updateChecksum();
    };
    $('btn-use-calc').onclick = () => {
      $('re-total-struk').value = calcChecksum().calculated;
      updateChecksum();
    };
    $('btn-diff-to-tax').onclick = () => {
      const c = calcChecksum();
      if (c.diff > 0) {
        $('re-pajak').value = c.tax + c.diff;
        updateChecksum();
      } else {
        toast('Selisih negatif — gunakan tombol Selisih → Diskon.', 'err');
      }
    };
    $('btn-diff-to-disc').onclick = () => {
      const c = calcChecksum();
      if (c.diff < 0) {
        $('re-diskon').value = c.disc + Math.abs(c.diff);
        updateChecksum();
      } else {
        toast('Selisih positif — gunakan tombol Selisih → Pajak/Biaya.', 'err');
      }
    };
    $('btn-cancel-receipt').onclick = () => {
      const wasEditing = Boolean(state.receiptDraft && state.receiptDraft.editingTxId);
      state.receiptDraft = null;
      $('receipt-editor').classList.add('hidden');
      if (wasEditing) {
        exitEditUi();
        switchInputMode(state.inputMode);
        switchView(state.returnView || 'riwayat');
      }
    };
    $('btn-save-receipt').onclick = saveReceiptTransaction;

    // Riwayat & Harian
    $('r-search').oninput = renderRiwayat;
    $('r-filter-menu').onchange = renderRiwayat;
    $('r-filter-cat').onchange = renderRiwayat;
    $('btn-export-csv').onclick = exportCsv;
    document.querySelectorAll('[data-r-tab]').forEach(b => {
      b.onclick = () => {
        state.rTab = b.dataset.rTab;
        updateRiwayatTabs();
        if (state.rTab === 'daily') renderDailyRecap();
        if (state.rTab === 'mom') renderMom();
      };
    });
    document.querySelectorAll('[data-daily-range]').forEach(b => {
      b.onclick = () => {
        state.dailyRange = b.dataset.dailyRange;
        renderDailyRecap();
      };
    });

    // Pos Khusus & Arsip
    document.querySelectorAll('[data-pk-tab]').forEach(b => {
      b.onclick = () => { state.pkTab = b.dataset.pkTab; renderPosKhusus(); };
    });
    $('a-search').oninput = renderArsip;

    // Settings
    $('s-remember-pin').onchange = () => persistPin($('s-remember-pin').checked);
    $('btn-s-save-url').onclick = () => {
      const v = $('s-url').value.trim();
      if (!v) return;
      state.apiUrl = v;
      localStorage.setItem(STORAGE.URL, v);
      toast('Web App URL disimpan.', 'ok');
    };
    $('btn-s-test').onclick = async () => {
      const st = $('s-status');
      st.className = 'alert alert-info';
      st.textContent = 'Menguji koneksi ke backend...';
      st.classList.remove('hidden');
      try {
        const res = await fetch(state.apiUrl);
        const json = await res.json();
        st.textContent = json.ok ? `Terhubung (${json.app}).` : 'Respons tidak sesuai.';
      } catch (err) {
        st.className = 'alert alert-error';
        st.textContent = 'Gagal terhubung: ' + err.message;
      }
    };
    $('btn-s-resync').onclick = () => syncData(false).catch(e => toast(e.message, 'err'));
    $('btn-s-lock').onclick = lockApp;
    $('btn-s-clear-all').onclick = async () => {
      const ok = await showConfirm('Hapus Data Lokal?', 'URL API dan PIN yang tersimpan di browser ini akan dihapus. Data di Google Sheets & Drive tetap aman.');
      if (!ok) return;
      localStorage.clear();
      sessionStorage.clear();
      state.apiUrl = '';
      state.pin = '';
      showAuthScreen();
    };

    // Modals close
    document.querySelectorAll('[data-close]').forEach(el => {
      el.onclick = () => $(el.dataset.close).classList.add('hidden');
    });
    $('btn-close-detail').onclick = () => $('detail-modal').classList.add('hidden');
    $('btn-close-lightbox').onclick = () => $('lightbox-modal').classList.add('hidden');
  }

  // ==================== BOOT ====================
  async function init() {
    populatePeriodSelectors();
    $('m-tanggal').value = todayJakarta();
    bindEvents();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then(reg => reg.update()).catch(() => {});
    }

    if (state.apiUrl && state.pin) {
      try {
        await syncData(true);
        showAppShell();
      } catch (err) {
        showAuthScreen(err.message);
      }
    } else {
      showAuthScreen();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
