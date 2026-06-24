from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import config
import github_client
import pr_analyzer

app = FastAPI(title="PR Dashboard")

# In-memory cache: node_id -> PR data / analysis result
_prs: dict[str, dict] = {}
_analyses: dict[str, dict] = {}

FRONTEND_DIR = Path(__file__).parent / "frontend"


# ── Config ──────────────────────────────────────────────────────────────────

@app.get("/api/config")
async def get_config():
    return {
        "has_token": config.get_github_token() is not None,
        "model": config.get_ollama_model(),
    }


class ModelRequest(BaseModel):
    model: str


@app.put("/api/config/model")
async def set_model(req: ModelRequest):
    config.set_ollama_model(req.model)
    return {"ok": True}


@app.get("/api/models")
async def get_models():
    try:
        models = await pr_analyzer.list_models()
        return {"models": models}
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Ollamaに接続できません: {e}")


# ── PRs ─────────────────────────────────────────────────────────────────────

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
        _prs[pr["id"]] = pr
        if pr["id"] in _analyses:
            pr["analysis"] = _analyses[pr["id"]]
    return {"prs": prs}


@app.post("/api/prs/{node_id}/analyze")
async def analyze_pr(node_id: str):
    pr = _prs.get(node_id)
    if not pr:
        raise HTTPException(status_code=404, detail="PRが見つかりません。まず一覧を更新してください")
    model = config.get_ollama_model()
    try:
        result = await pr_analyzer.analyze_pr(pr, model)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    _analyses[node_id] = result
    return result


class DraftRequest(BaseModel):
    is_draft: bool


@app.post("/api/prs/{node_id}/draft")
async def toggle_draft(node_id: str, req: DraftRequest):
    token = config.get_github_token()
    if not token:
        raise HTTPException(status_code=401, detail="gh auth login が必要です")
    pr = _prs.get(node_id)
    if not pr:
        raise HTTPException(status_code=404, detail="PRが見つかりません。まず一覧を更新してください")
    try:
        is_draft = await github_client.toggle_draft(token, node_id, req.is_draft)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    if node_id in _prs:
        _prs[node_id]["isDraft"] = is_draft
    return {"is_draft": is_draft}


# ── Static files (frontend) ──────────────────────────────────────────────────

app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
