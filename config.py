import json
import subprocess
from pathlib import Path

DEFAULT_MODEL = "qwen3:32b"
OLLAMA_BASE_URL = "http://localhost:11434"
_CONFIG_FILE = Path(__file__).parent / "config.json"


def get_github_token() -> str | None:
    try:
        result = subprocess.run(
            ["gh", "auth", "token"],
            capture_output=True, text=True, check=True,
        )
        return result.stdout.strip() or None
    except (subprocess.CalledProcessError, FileNotFoundError):
        return None


def get_ollama_model() -> str:
    if _CONFIG_FILE.exists():
        try:
            return json.loads(_CONFIG_FILE.read_text(encoding="utf-8")).get("model", DEFAULT_MODEL)
        except Exception:
            pass
    return DEFAULT_MODEL


def set_ollama_model(model: str) -> None:
    data: dict = {}
    if _CONFIG_FILE.exists():
        try:
            data = json.loads(_CONFIG_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
    data["model"] = model
    _CONFIG_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
