let _autoRefresh = true;
let _refreshTimer = null;
let _showDrafts = true;
let _allPrs = [];
const REFRESH_INTERVAL = 60_000;

// ── Bootstrap ─────────────────────────────────────────────────────────────────

async function init() {
  try {
    const cfg = await fetchJSON('/api/config');
    if (!cfg.has_token) {
      document.getElementById('setup-banner').style.display = 'flex';
      setEmptyState('ターミナルで gh auth login を実行してください。');
      return;
    }
    await loadPRs();
    // 自動更新をデフォルトONで開始
    _refreshTimer = setInterval(loadPRs, REFRESH_INTERVAL);
  } catch (e) {
    showError('初期化に失敗しました: ' + e.message);
  }
}

// ── Data loading ──────────────────────────────────────────────────────────────

async function loadPRs() {
  // 初回のみローディング表示。既存データがある場合はバックグラウンドで更新
  const isInitial = _allPrs.length === 0;
  if (isInitial) setEmptyState('読み込み中...');
  clearError();
  const btn = document.getElementById('btn-refresh');
  btn.disabled = true;
  try {
    const data = await fetchJSON('/api/prs');
    _allPrs = data.prs;
    applyFiltersAndRender();
  } catch (e) {
    // 既存表示がある場合はエラーバナーだけ出して画面を壊さない
    showError('PR取得に失敗しました: ' + e.message);
    if (isInitial) setEmptyState('');
  } finally {
    btn.disabled = false;
  }
}

// ── Filters ───────────────────────────────────────────────────────────────────

function applyFiltersAndRender() {
  const prs = _showDrafts ? _allPrs : _allPrs.filter(p => !p.isDraft);
  renderPRs(prs);
}

function toggleDraftVisibility() {
  _showDrafts = !_showDrafts;
  const btn = document.getElementById('btn-toggle-draft');
  btn.textContent = _showDrafts ? 'Draft非表示' : 'Draft表示';
  applyFiltersAndRender();
}

// ── Auto-refresh ──────────────────────────────────────────────────────────────

function toggleAutoRefresh() {
  _autoRefresh = !_autoRefresh;
  const btn = document.getElementById('btn-auto-refresh');
  if (_autoRefresh) {
    btn.textContent = '自動更新: ON';
    btn.classList.add('active');
    _refreshTimer = setInterval(loadPRs, REFRESH_INTERVAL);
  } else {
    btn.textContent = '自動更新: OFF';
    btn.classList.remove('active');
    clearInterval(_refreshTimer);
    _refreshTimer = null;
  }
}

// ── Rendering ─────────────────────────────────────────────────────────────────

function renderPRs(prs) {
  const container = document.getElementById('pr-list');
  if (!prs.length) {
    container.innerHTML = '<div class="empty-state">表示するPRがありません</div>';
    updateToggleAllBtn();
    return;
  }

  const repoOrder = [];
  const byRepo = {};
  for (const pr of prs) {
    if (!byRepo[pr.repoName]) { byRepo[pr.repoName] = []; repoOrder.push(pr.repoName); }
    byRepo[pr.repoName].push(pr);
  }

  container.innerHTML = repoOrder.map(repo => {
    const id = repoSectionId(repo);
    return `
    <div class="repo-section" id="${id}">
      <div class="repo-heading" onclick="toggleRepo('${id}')">
        <span class="chevron">▼</span>
        ${esc(repo)}
        <span class="pr-count">${byRepo[repo].length}</span>
      </div>
      <div class="repo-prs">
        ${byRepo[repo].map(renderCard).join('')}
      </div>
    </div>`;
  }).join('');

  updateToggleAllBtn();
}

function repoSectionId(repo) {
  return 'repo-' + repo.replace(/[^a-zA-Z0-9]/g, '-');
}

function toggleRepo(sectionId) {
  const section = document.getElementById(sectionId);
  const collapsed = section.querySelector('.repo-prs').classList.toggle('collapsed');
  section.querySelector('.chevron').textContent = collapsed ? '▶' : '▼';
  updateToggleAllBtn();
}

function toggleAllRepos() {
  const sections = [...document.querySelectorAll('.repo-section')];
  const anyExpanded = sections.some(s => !s.querySelector('.repo-prs').classList.contains('collapsed'));
  sections.forEach(s => {
    s.querySelector('.repo-prs').classList.toggle('collapsed', anyExpanded);
    s.querySelector('.chevron').textContent = anyExpanded ? '▶' : '▼';
  });
  updateToggleAllBtn();
}

function updateToggleAllBtn() {
  const sections = [...document.querySelectorAll('.repo-section')];
  const btn = document.getElementById('btn-toggle-all');
  if (!btn) return;
  const anyExpanded = sections.some(s => !s.querySelector('.repo-prs').classList.contains('collapsed'));
  btn.textContent = anyExpanded ? 'すべて折りたたむ' : 'すべて展開';
}

function renderCard(pr) {
  const a = pr.analysis;
  const scoreColor = a.importance_score >= 7 ? 'var(--red)'
    : a.importance_score >= 4 ? 'var(--yellow)'
    : 'var(--green)';

  const labelHtml = (pr.labels.nodes || []).map(l => {
    const fg = labelFg(l.color);
    return `<span class="label" style="background:#${l.color};color:${fg}">${esc(l.name)}</span>`;
  }).join('');

  const draftBtnLabel = pr.isDraft ? '公開に変更' : 'Draft化';
  const reviewBadge = renderReviewBadge(pr.reviewDecision);

  return `
<div class="pr-card" id="card-${pr.id}">
  <div class="pr-row">
    <div class="pr-left">
      ${pr.isDraft ? '<span class="badge draft">Draft</span>' : ''}
      <a href="${pr.url}" target="_blank" class="pr-title">${esc(pr.title)}</a>
    </div>
    <div class="pr-right">
      <div class="pr-labels">${labelHtml}</div>
      <span class="score" style="color:${scoreColor}" title="${esc(a.reason)}">${a.importance_score}</span>
      <span class="urgency ${a.urgency}">${a.urgency.toUpperCase()}</span>
      ${reviewBadge}
      <button class="btn btn-draft" id="btn-draft-${pr.id}" onclick="toggleDraft('${pr.id}', ${!pr.isDraft})">
        ${draftBtnLabel}
      </button>
      <button class="btn btn-close" onclick="closePR('${pr.id}')">
        Close
      </button>
    </div>
  </div>
</div>`;
}

function renderReviewBadge(decision) {
  switch (decision) {
    case 'APPROVED':
      return '<span class="review-badge approved">✓ Approved</span>';
    case 'CHANGES_REQUESTED':
      return '<span class="review-badge changes">変更要求</span>';
    case 'REVIEW_REQUIRED':
      return '<span class="review-badge pending">レビュー待ち</span>';
    default:
      return '';
  }
}

// ── Actions ───────────────────────────────────────────────────────────────────

async function toggleDraft(nodeId, makeDraft) {
  const btn = document.getElementById(`btn-draft-${nodeId}`);
  btn.disabled = true;
  clearError();
  try {
    const result = await postJSON(`/api/prs/${nodeId}/draft`, { is_draft: makeDraft });
    // ローカル状態も更新
    const pr = _allPrs.find(p => p.id === nodeId);
    if (pr) pr.isDraft = result.is_draft;

    const card = document.getElementById(`card-${nodeId}`);
    const badgeEl = card.querySelector('.badge.draft');
    if (result.is_draft) {
      if (!badgeEl) card.querySelector('.pr-left').insertAdjacentHTML('afterbegin', '<span class="badge draft">Draft</span>');
      btn.textContent = '公開に変更';
      btn.onclick = () => toggleDraft(nodeId, false);
    } else {
      badgeEl?.remove();
      btn.textContent = 'Draft化';
      btn.onclick = () => toggleDraft(nodeId, true);
    }
  } catch (e) {
    showError('Draft切替に失敗しました: ' + e.message);
  } finally {
    btn.disabled = false;
  }
}

async function closePR(nodeId) {
  const pr = _allPrs.find(p => p.id === nodeId);
  const title = pr ? pr.title : '';
  if (!confirm(`「${title}」をクローズしますか？`)) return;
  clearError();
  const card = document.getElementById(`card-${nodeId}`);
  card.style.opacity = '0.5';
  card.style.pointerEvents = 'none';
  try {
    await postJSON(`/api/prs/${nodeId}/close`);
    _allPrs = _allPrs.filter(p => p.id !== nodeId);
    card.remove();
    // リポジトリ内が空になったらセクションごと削除
    document.querySelectorAll('.repo-section').forEach(section => {
      if (!section.querySelector('.pr-card')) section.remove();
    });
    if (!document.querySelector('.pr-card')) {
      setEmptyState('表示するPRがありません');
    }
  } catch (e) {
    showError('クローズに失敗しました: ' + e.message);
    card.style.opacity = '';
    card.style.pointerEvents = '';
  }
}

// ── UI helpers ────────────────────────────────────────────────────────────────

function setEmptyState(msg) {
  document.getElementById('pr-list').innerHTML =
    msg ? `<div class="empty-state">${esc(msg)}</div>` : '';
}
function showError(msg) {
  const el = document.getElementById('error-banner');
  el.textContent = msg;
  el.style.display = 'flex';
}
function clearError() { document.getElementById('error-banner').style.display = 'none'; }

// ── HTTP helpers ──────────────────────────────────────────────────────────────

async function fetchJSON(url) {
  const res = await fetch(url);
  if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.detail || res.statusText); }
  return res.json();
}
async function postJSON(url, body = null) {
  const res = await fetch(url, {
    method: 'POST',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.detail || res.statusText); }
  return res.json();
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function labelFg(hex) {
  const r = parseInt(hex.slice(0,2),16), g = parseInt(hex.slice(2,4),16), b = parseInt(hex.slice(4,6),16);
  return (r*0.299 + g*0.587 + b*0.114) > 140 ? '#000' : '#fff';
}

// ── Start ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);
