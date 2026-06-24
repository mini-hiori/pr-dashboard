import json

import httpx

from config import DEFAULT_MODEL, OLLAMA_BASE_URL

_PROMPT = """/no_think
以下のGitHub PRを分析し、JSONのみを返してください。余分なテキストは不要です。

タイトル: {title}
説明: {body}
ラベル: {labels}
作成から: {days_open}日経過
変更規模: +{additions} -{deletions} ({changed_files}ファイル)

返すJSON（このJSONのみ、他のテキスト不要）:
{{
  "importance_score": 1から10の整数（10が最重要）,
  "urgency": "high" または "medium" または "low",
  "summary": "50文字以内の日本語要約",
  "reason": "スコアの根拠を日本語で一文"
}}"""


async def analyze_pr(pr: dict, model: str = DEFAULT_MODEL) -> dict:
    labels = [label["name"] for label in pr.get("labels", {}).get("nodes", [])]
    prompt = _PROMPT.format(
        title=pr.get("title", ""),
        body=(pr.get("body") or "なし")[:600],
        labels=", ".join(labels) if labels else "なし",
        days_open=pr.get("daysOpen", 0),
        additions=pr.get("additions", 0),
        deletions=pr.get("deletions", 0),
        changed_files=pr.get("changedFiles", 0),
    )

    async with httpx.AsyncClient(timeout=120) as client:
        resp = await client.post(
            f"{OLLAMA_BASE_URL}/api/chat",
            json={
                "model": model,
                "format": "json",
                "stream": False,
                "messages": [{"role": "user", "content": prompt}],
                "options": {"temperature": 0.1},
            },
        )
        resp.raise_for_status()
        content = resp.json()["message"]["content"]
        return json.loads(content)


async def list_models() -> list[str]:
    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.get(f"{OLLAMA_BASE_URL}/api/tags")
        resp.raise_for_status()
        return [m["name"] for m in resp.json().get("models", [])]
