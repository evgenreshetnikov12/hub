"""«Мозок» Голосу: маленька локальна мовна модель через Ollama.

Вмикається, лише коли фраза не збіглася з готовою командою. Виправляє помилки
розпізнавання, розуміє вільну мову й кілька дій за раз, додає задачі/стікери в Hub,
коротко відповідає на питання. Все локально (http://127.0.0.1:11434).
"""

import json
import os
import re
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

OLLAMA = "http://127.0.0.1:11434"
DEFAULT_MODEL = "hf.co/INSAIT-Institute/MamayLM-Gemma-3-4B-IT-v1.0-GGUF"
FALLBACK_MODEL = "gemma3:4b"

ACTIONS = [
    "open", "search", "youtube", "type", "keys",
    "volume_up", "volume_down", "volume_set", "mute",
    "play_pause", "next_track", "prev_track",
    "lock", "sleep", "shutdown", "restart", "cancel_shutdown", "time",
    "hub_task", "hub_note", "hub_sticker", "answer",
]

SCHEMA = {
    "type": "object",
    "properties": {
        "fixed": {"type": "string"},
        "actions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "do": {"type": "string", "enum": ACTIONS},
                    "arg": {"type": "string"},
                    "sphere": {"type": "string"},
                    "today": {"type": "boolean"},
                },
                "required": ["do"],
            },
        },
        "say": {"type": "string"},
    },
    "required": ["fixed", "actions", "say"],
}

SYSTEM = """Ти голосовий помічник на ПК з Windows. Отримуєш фразу, розпізнану Whisper українською (у ній можуть бути помилки розпізнавання).
Поверни ТІЛЬКИ JSON: {"fixed": виправлена фраза, "actions": [...], "say": коротка відповідь людині українською, до 15 слів}.

Дії (do / arg):
- open: arg = назва програми чи сайту (бажано зі списку нижче)
- search: arg = що шукати в Google
- youtube: arg = що шукати на YouTube
- type: arg = текст, який треба надрукувати (диктування)
- keys: arg = сполучення клавіш англійською, напр. "ctrl+c", "alt+tab", "windows+d"
- volume_up, volume_down, mute, play_pause, next_track, prev_track
- volume_set: arg = число 0-100
- lock, sleep, shutdown, restart, cancel_shutdown, time
- hub_task: arg = текст задачі, sphere = сфера зі списку, today = true якщо «на сьогодні»
- hub_note: arg = нотатка, sphere = сфера
- hub_sticker: arg = текст стікера (швидка думка, ідея, «запиши/запам'ятай»)
- answer: лише відповісти в "say" (питання, порада, розрахунок)

Правила: кілька дій можна виконати одна за одною. Якщо незрозуміло, що робити, поверни actions: [] і в "say" коротко перепитай. Ніколи не вигадуй вимкнення ПК, якщо про це не просили."""

EXAMPLES = [
    ("відкрий ю туп", {"fixed": "відкрий ютуб", "actions": [{"do": "open", "arg": "ютуб"}], "say": "Відкриваю YouTube"}),
    ("зроби трохи тихіше і відкрий пошту", {"fixed": "зроби трохи тихіше і відкрий пошту",
     "actions": [{"do": "volume_down"}, {"do": "open", "arg": "пошта"}], "say": "Тихіше, відкриваю пошту"}),
    ("додай задачу підготувати проповідь у служіння на сьогодні", {"fixed": "додай задачу підготувати проповідь у служіння на сьогодні",
     "actions": [{"do": "hub_task", "arg": "Підготувати проповідь", "sphere": "Служіння", "today": True}], "say": "Додав задачу в Служіння"}),
    ("запиши ідею зняти ролик про монтаж", {"fixed": "запиши ідею зняти ролик про монтаж",
     "actions": [{"do": "hub_sticker", "arg": "Ідея: зняти ролик про монтаж"}], "say": "Записав на стікер"}),
    ("скільки буде 15 відсотків від 2400", {"fixed": "скільки буде 15 відсотків від 2400",
     "actions": [{"do": "answer"}], "say": "15% від 2400 = 360"}),
]


def _post(path, body, timeout):
    req = urllib.request.Request(OLLAMA + path, data=json.dumps(body).encode("utf-8"),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def ollama_exe():
    p = Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Ollama" / "ollama.exe"
    return str(p) if p.exists() else None


def ollama_up(timeout=1.5):
    try:
        with urllib.request.urlopen(OLLAMA + "/api/version", timeout=timeout):
            return True
    except Exception:
        return False


def ensure_ollama():
    """Якщо Ollama встановлена, але не запущена, тихо запускаємо її сервер."""
    if ollama_up():
        return True
    exe = ollama_exe()
    if not exe:
        return False
    flags = 0x08000000 if os.name == "nt" else 0  # CREATE_NO_WINDOW
    try:
        subprocess.Popen([exe, "serve"], creationflags=flags)
    except OSError:
        return False
    for _ in range(20):
        time.sleep(0.5)
        if ollama_up():
            return True
    return False


def installed_models():
    try:
        with urllib.request.urlopen(OLLAMA + "/api/tags", timeout=3) as r:
            return [m["name"] for m in json.loads(r.read().decode("utf-8")).get("models", [])]
    except Exception:
        return []


def pick_model(wanted):
    have = installed_models()
    for name in [wanted, FALLBACK_MODEL]:
        if not name:
            continue
        for h in have:
            if h == name or h.split(":")[0] == name.split(":")[0]:
                return h
    return have[0] if have else None


class Brain:
    def __init__(self, settings, log):
        ai = settings.get("ai", {}) if isinstance(settings.get("ai"), dict) else {}
        self.enabled = ai.get("enabled", True)
        self.wanted = ai.get("model", DEFAULT_MODEL)
        self.keep = ai.get("keep_loaded_minutes", 10)
        self.log = log
        self.model = None
        self.status = "off"

    def prepare(self):
        """Повертає None, якщо все готово, або текст, чого бракує."""
        if not self.enabled:
            self.status = "off"
            return None
        if not ensure_ollama():
            self.status = "no_ollama"
            return "ШІ не встановлено: іконка Голосу → «Встановити ШІ»"
        self.model = pick_model(self.wanted)
        if not self.model:
            self.status = "no_model"
            return "Модель ШІ не завантажена: іконка Голосу → «Встановити ШІ»"
        self.status = "ready"
        self.log.info("Brain model: %s", self.model)
        return None

    @property
    def ready(self):
        return self.enabled and self.status == "ready"

    def think(self, text, cfg, hub_ctx):
        apps = ", ".join(list(cfg.get("sites", {})) + list(cfg.get("apps", {})))
        spheres = ", ".join(hub_ctx.get("spheres", [])) or "немає даних (Hub не відкритий)"
        context = f"Програми й сайти: {apps}.\nСфери в Hub: {spheres}."
        messages = [{"role": "system", "content": SYSTEM + "\n\n" + context}]
        for q, a in EXAMPLES:
            messages.append({"role": "user", "content": q})
            messages.append({"role": "assistant", "content": json.dumps(a, ensure_ascii=False)})
        messages.append({"role": "user", "content": text})
        t0 = time.time()
        res = _post("/api/chat", {
            "model": self.model,
            "messages": messages,
            "stream": False,
            "format": SCHEMA,
            "keep_alive": f"{int(self.keep)}m",
            "options": {"temperature": 0.1, "top_k": 25, "num_predict": 300},
        }, timeout=60)
        raw = res.get("message", {}).get("content", "")
        self.log.info("Brain (%.1fs): %s", time.time() - t0, raw)
        try:
            out = json.loads(raw)
        except json.JSONDecodeError:
            m = re.search(r"\{.*\}", raw, re.S)
            out = json.loads(m.group()) if m else {"actions": [], "say": ""}
        acts = [a for a in out.get("actions", []) if isinstance(a, dict) and a.get("do") in ACTIONS]
        return out.get("fixed", text), acts[:5], str(out.get("say", ""))[:200]
