from datetime import datetime, timezone

import httpx

GITHUB_GRAPHQL = "https://api.github.com/graphql"

_PR_QUERY = """
query {
  viewer {
    pullRequests(states: OPEN, first: 50, orderBy: {field: CREATED_AT, direction: DESC}) {
      nodes {
        id
        title
        url
        createdAt
        isDraft
        repository {
          nameWithOwner
        }
        labels(first: 10) {
          nodes { name color }
        }
        additions
        deletions
        changedFiles
        comments { totalCount }
        reviewDecision
      }
    }
  }
}
"""

_CONVERT_TO_DRAFT = """
mutation($prId: ID!) {
  convertPullRequestToDraft(input: {pullRequestId: $prId}) {
    pullRequest { id isDraft }
  }
}
"""

_MARK_READY = """
mutation($prId: ID!) {
  markPullRequestReadyForReview(input: {pullRequestId: $prId}) {
    pullRequest { id isDraft }
  }
}
"""


def _headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


async def get_open_prs(token: str) -> list[dict]:
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(
            GITHUB_GRAPHQL,
            headers=_headers(token),
            json={"query": _PR_QUERY},
        )
        resp.raise_for_status()
        data = resp.json()
        if "errors" in data:
            raise ValueError(data["errors"][0]["message"])

        now = datetime.now(timezone.utc)
        prs = data["data"]["viewer"]["pullRequests"]["nodes"]
        for pr in prs:
            created = datetime.fromisoformat(pr["createdAt"].replace("Z", "+00:00"))
            pr["daysOpen"] = (now - created).days
            pr["repoName"] = pr["repository"]["nameWithOwner"]
        return prs


_CLOSE_PR = """
mutation($prId: ID!) {
  closePullRequest(input: {pullRequestId: $prId}) {
    pullRequest { id state }
  }
}
"""


async def close_pr(token: str, node_id: str) -> None:
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(
            GITHUB_GRAPHQL,
            headers=_headers(token),
            json={"query": _CLOSE_PR, "variables": {"prId": node_id}},
        )
        resp.raise_for_status()
        data = resp.json()
        if "errors" in data:
            raise ValueError(data["errors"][0]["message"])


async def toggle_draft(token: str, node_id: str, make_draft: bool) -> bool:
    mutation = _CONVERT_TO_DRAFT if make_draft else _MARK_READY
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(
            GITHUB_GRAPHQL,
            headers=_headers(token),
            json={"query": mutation, "variables": {"prId": node_id}},
        )
        resp.raise_for_status()
        data = resp.json()
        if "errors" in data:
            raise ValueError(data["errors"][0]["message"])
        key = "convertPullRequestToDraft" if make_draft else "markPullRequestReadyForReview"
        return data["data"][key]["pullRequest"]["isDraft"]
