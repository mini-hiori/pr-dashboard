const API = '';
let _cfg = { has_token: false, model: '' };

// ── Bootstrap ────────────────────────────────────────────────────────────────

async function init() {
  try {
    _cfg = await fetchJSON('/api/config');
    if (!_cfg.has_token) {
      showSetupBanner();
      setEmptyState('ターミナルで gh auth login を実行してください。');
      return;
    }
    await loadPRs();
  } catch (e) {
    showError('初期化に失敗しました: ' + e.message);
  }
}

// ── Data loading ─────────────────────────────────────────────────────────────

async function loadPRs() {
  setEmptyState('読み込み中...');
  clearError();
  const btn = document.getElementById('btn-refresh');
  btn.disabled = true;
  try {
    const data = await fetchJSON('/api/prs');
    renderPRs(data.prs);
  } catch (e) {
    showError('PR取得に失敗しました: ' + e.message);
    setEmptyState('');
  } finally {
    btn.disabled = false;
  }
}

// ── Rendering ─────────────────────────────────────────────────────────────────

function renderPRs(prs) {
  const container = document.getElementById('pr-list');
  if (!prs.length) {
    container.innerHTML = '<div class="empty-state">Open状態のPRはありません</div>';
    return;
  }
  container.innerHTML = prs.map(renderCard).join('');
}

function renderCard(pr) {
  const labelHtml = (pr.labels.nodes || []).map(l => {
    const fg = labelFg(l.color);
    return `<span class="label" style="background:#${l.color};color:${fg}">${esc(l.name)}</span>`;
  }).join('');

  const analysisHtml = pr.analysis ? renderAnalysis(pr.analysis) : '';

  const draftLabel = pr.isDraft ? 'レビュー準備完了にする' : 'Draftに変更';

  return `
<div class="pr-card" id="card-${pr.id}">
  <div class="pr-header">
    ${pr.isDraft ? '<span class="badge draft">Draft</span>' : ''}
    <a href="${pr.url}" target="_blank" class="pr-title">${esc(pr.title)}</a>
  </div>
  <div class="pr-meta">
    <span class="repo">${esc(pr.repoName)}</span>
    <span>${pr.daysOpen}日前に作成</span>
    <span>+${pr.additions} -${pr.deletions} (${pr.changedFiles}ファイル)</span>
    <span>${pr.comments.totalCount}コメント</span>
  </div>
  <div class="pr-labels">${labelHtml}</div>
  <div id="analysis-${pr.id}">${analysisHtml}</div>
  <div class="pr-actions">
    <button class="btn btn-analyze" id="btn-analyze-${pr.id}" onclick="analyzePR('${pr.id}')">
      ${pr.analysis ? '再分析' : '分析する'}
    </button>
    <button class="btn btn-draft" id="btn-draft-${pr.id}" onclick="toggleDraft('${pr.id}', ${!pr.isDraft})">
      ${draftLabel}
    </button>
  </div>
</div>`;
}

function renderAnalysis(a) {
  const scoreColor = a.importance_score >= 8 ? 'var(--red)'
    : a.importance_score >= 5 ? 'var(--yellow)'
    : 'var(--green)';
  return `
<div class="analysis">
  <span class="score" style="color:${scoreColor}">${a.importance_score}<small>/10</small></span>
  <span class="urgency ${a.urgency}">${a.urgency.toUpperCase()}</span>
  <p class="analysis-summary">${esc(a.summary)}</p>
  <p class="analysis-reason">${esc(a.reason)}</p>
</div>`;
}

// ── Actions ──────────────────────────────────────────────────────────────────

async function analyzePR(nodeId) {
  const btn = document.getElementById(`btn-analyze-${nodeId}`);
  const area = document.getElementById(`analysis-${nodeId}`);
  btn.disabled = true;
  btn.textContent = '分析中...';
  clearError();
  try {
    const result = await postJSON(`/api/prs/${nodeId}/analyze`);
    area.innerHTML = renderAnalysis(result);
    btn.textContent = '再分析';
  } catch (e) {
    showError('分析に失敗しました: ' + e.message);
    btn.textContent = '分析する';
  } finally {
    btn.disabled = false;
  }
}

async function toggleDraft(nodeId, makeDraft) {
  const btn = document.getElementById(`btn-draft-${nodeId}`);
  btn.disabled = true;
  clearError();
  try {
    const result = await postJSON(`/api/prs/${nodeId}/draft`, { is_draft: makeDraft });
    // Update button and badge in card
    const card = document.getElementById(`card-${nodeId}`);
    const badgeEl = card.querySelector('.badge.draft');
    if (result.is_draft) {
      if (!badgeEl) {
        card.querySelector('.pr-header').insertAdjacentHTML('afterbegin', '<span class="badge draft">Draft</span>');
      }
      btn.textContent = 'レビュー準備完了にする';
      btn.onclick = () => toggleDraft(nodeId, false);
    } else {
      badgeEl?.remove();
      btn.textContent = 'Draftに変更';
      btn.onclick = () => toggleDraft(nodeId, true);
    }
  } catch (e) {
    showError('Draft切替に失敗しました: ' + e.message);
  } finally {
    btn.disabled = false;
  }
}

// ── Settings Modal ────────────────────────────────────────────────────────────

async function openSettings() {
  document.getElementById('modal-overlay').style.display = 'flex';
  document.getElementById('input-token').value = '';

  // Load available models
  const sel = document.getElementById('select-model');
  sel.innerHTML = '<option>読み込み中...</option>';
  try {
    const data = await fetchJSON('/api/models');
    sel.innerHTML = data.models
      .map(m => `<option value="${esc(m)}" ${m === _cfg.model ? 'selected' : ''}>${esc(m)}</option>`)
      .join('');
  } catch {
    sel.innerHTML = `<option value="${esc(_cfg.model)}">${esc(_cfg.model)}</option>`;
  }
}

function closeSettings() {
  document.getElementById('modal-overlay').style.display = 'none';
}

async function saveSettings() {
  const model = document.getElementById('select-model').value;
  clearError();

  try {
    await putJSON('/api/config/model', { model });
    _cfg.model = model;
    closeSettings();
  } catch (e) {
    showError('設定の保存に失敗しました: ' + e.message);
  }
}

// ── UI helpers ────────────────────────────────────────────────────────────────

function showSetupBanner() { document.getElementById('setup-banner').style.display = 'flex'; }
function hideSetupBanner() { document.getElementById('setup-banner').style.display = 'none'; }
function setEmptyState(msg) {
  const list = document.getElementById('pr-list');
  list.innerHTML = msg ? `<div class="empty-state">${esc(msg)}</div>` : '';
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
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail || res.statusText);
  }
  return res.json();
}

async function postJSON(url, body = null) {
  const res = await fetch(url, {
    method: 'POST',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail || res.statusText);
  }
  return res.json();
}

async function putJSON(url, body) {
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail || res.statusText);
  }
  return res.json();
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Choose black or white text based on label background color
function labelFg(hex) {
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return (r * 0.299 + g * 0.587 + b * 0.114) > 140 ? '#000' : '#fff';
}

// ── Start ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);
