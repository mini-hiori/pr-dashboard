from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import config
import github_client
import scorer

app = FastAPI(title="PR Dashboard")

_prs: dict[str, dict] = {}

FRONTEND_DIR = Path(__file__).parent / "frontend"


# ── Config ───────────────────────────────────────────────────────────────────

@app.get("/api/config")
async def get_config():
    return {
        "has_token": config.get_github_token() is not None,
    }


# ── PRs ──────────────────────────────────────────────────────────────────────

@app.get("/api/prs")
async def get_prs():
    token = config.get_github_token()
    if not token:
        raise HTTPException(status_code=401, detail="gh auth login が必要です")
    try:
        prs = await github_client.get_open_prs(token)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    _prs.clear()
    for pr in prs:
        pr["analysis"] = scorer.score_pr(pr)
        _prs[pr["id"]] = pr

    prs.sort(key=lambda p: p["analysis"]["importance_score"], reverse=True)
    return {"prs": prs}


class DraftRequest(BaseModel):
    is_draft: bool


@app.post("/api/prs/{node_id}/draft")
async def toggle_draft(node_id: str, req: DraftRequest):
    token = config.get_github_token()
    if not token:
        raise HTTPException(status_code=401, detail="gh auth login が必要です")
    if node_id not in _prs:
        raise HTTPException(status_code=404, detail="PRが見つかりません。まず一覧を更新してください")
    try:
        is_draft = await github_client.toggle_draft(token, node_id, req.is_draft)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    _prs[node_id]["isDraft"] = is_draft
    return {"is_draft": is_draft}


@app.post("/api/prs/{node_id}/close")
async def close_pr(node_id: str):
    token = config.get_github_token()
    if not token:
        raise HTTPException(status_code=401, detail="gh auth login が必要です")
    if node_id not in _prs:
        raise HTTPException(status_code=404, detail="PRが見つかりません。まず一覧を更新してください")
    try:
        await github_client.close_pr(token, node_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    del _prs[node_id]
    return {"ok": True}


# ── Static files ──────────────────────────────────────────────────────────────

app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
