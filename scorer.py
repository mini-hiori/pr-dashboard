from __future__ import annotations

_IMPORTANT_LABELS = frozenset({
    "bug", "hotfix", "critical", "security", "urgent", "blocker",
    "regression", "vulnerability", "production", "p0", "p1",
})
_LOW_LABELS = frozenset({
    "documentation", "docs", "chore", "dependencies", "dependabot",
    "wip", "do-not-merge", "blocked", "on-hold", "hold",
})
_URGENT_WORDS = frozenset({
    "fix", "bug", "hotfix", "security", "urgent", "critical",
    "crash", "broken", "error", "regression", "revert", "vulnerability",
})
_LOW_WORDS = frozenset({
    "wip", "poc", "experiment", "draft", "cleanup", "chore",
})


def score_pr(pr: dict) -> dict:
    points = 5.0
    reasons: list[str] = []

    # Age — newer PRs are more urgent; stale PRs are deprioritized
    days = pr.get("daysOpen", 0)
    if days == 0:
        points += 2.0
        reasons.append("本日作成")
    elif days <= 2:
        points += 1.0
    elif days <= 7:
        pass  # neutral
    elif days <= 14:
        points -= 1.0
        reasons.append(f"{days}日経過")
    else:
        points -= 2.0
        reasons.append(f"{days}日経過")

    # Draft
    if pr.get("isDraft"):
        points -= 3.0
        reasons.append("Draft")

    # Labels
    labels = {l["name"].lower() for l in pr.get("labels", {}).get("nodes", [])}
    high = labels & _IMPORTANT_LABELS
    low = labels & _LOW_LABELS
    if high:
        points += 2.5
        reasons.append(f"ラベル: {', '.join(sorted(high))}")
    if low:
        points -= 1.5
        if not high:
            reasons.append(f"ラベル: {', '.join(sorted(low))}")

    # Title keywords (word-boundary check)
    title_words = set(pr.get("title", "").lower().split())
    if title_words & _URGENT_WORDS:
        points += 1.0
        reasons.append("緊急キーワード")
    if title_words & _LOW_WORDS:
        points -= 0.5

    # Change scope
    if pr.get("changedFiles", 0) >= 10 or pr.get("additions", 0) + pr.get("deletions", 0) >= 500:
        points += 0.5
        reasons.append("広範囲の変更")

    # Comment activity
    if pr.get("comments", {}).get("totalCount", 0) >= 5:
        points += 0.5
        reasons.append("活発なコメント")

    score = max(1, min(10, round(points)))
    return {
        "importance_score": score,
        "urgency": "high" if score >= 7 else "medium" if score >= 4 else "low",
        "reason": " / ".join(reasons) if reasons else "標準的なPR",
    }
