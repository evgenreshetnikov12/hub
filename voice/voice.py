"""Голос — голосове керування ПК на Whisper (faster-whisper), локально.

Затисни гарячу клавішу (за замовчуванням правий Ctrl), скажи команду, відпусти.
Команди, програми й сайти редагуються в commands.json поруч із цим файлом.
"""

import datetime
import difflib
import json
import logging
import os
import queue
import re
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path
from urllib.parse import quote_plus

HERE = Path(__file__).resolve().parent
CONFIG_PATH = HERE / "commands.json"
LOG_PATH = HERE / "voice.log"
SAMPLE_RATE = 16000
SINGLE_INSTANCE_PORT = 47651

if LOG_PATH.exists() and LOG_PATH.stat().st_size > 1_000_000:
    LOG_PATH.unlink()
logging.basicConfig(
    filename=LOG_PATH,
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
    encoding="utf-8",
)
log = logging.getLogger("voice")


# ---------------------------------------------------------------- налаштування

def load_config():
    with open(CONFIG_PATH, encoding="utf-8") as f:
        cfg = json.load(f)
    cfg.setdefault("settings", {})
    cfg.setdefault("apps", {})
    cfg.setdefault("sites", {})
    cfg.setdefault("commands", [])
    return cfg


# ---------------------------------------------------------------- розбір тексту

OPEN_VERBS = ("відкрий", "відкрити", "запусти", "запустити", "відкрий мені", "увімкни", "включи")
SEARCH_VERBS = ("знайди", "пошукай", "загугли", "гугли", "шукай")
YOUTUBE_VERBS = ("знайди на ютубі", "пошукай на ютубі", "на ютубі", "ютуб")
TYPE_VERBS = ("напиши", "надрукуй", "введи", "набери")
VOLUME_VERBS = ("гучність", "звук на", "гучність на")

NUMBER_WORDS = {
    "нуль": 0, "десять": 10, "двадцять": 20, "тридцять": 30, "сорок": 40,
    "п'ятдесят": 50, "шістдесят": 60, "сімдесят": 70, "вісімдесят": 80,
    "дев'яносто": 90, "сто": 100, "половина": 50, "максимум": 100,
}


def norm(text):
    t = text.lower().replace("’", "'").replace("ʼ", "'").replace("`", "'")
    t = re.sub(r"[^\w\s']", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def best_match(phrase, options, cutoff):
    """Найближчий варіант зі списку (нечітко, бо Whisper інколи помиляється в літері)."""
    if not options:
        return None
    if phrase in options:
        return phrase
    found = difflib.get_close_matches(phrase, list(options), n=1, cutoff=cutoff)
    return found[0] if found else None


def strip_prefix(text, prefixes):
    for p in sorted(prefixes, key=len, reverse=True):
        if text == p:
            return ""
        if text.startswith(p + " "):
            return text[len(p) + 1:].strip()
    return None


def parse_number(rest):
    m = re.search(r"\d+", rest)
    if m:
        return int(m.group())
    total = 0
    for word in rest.split():
        word = word.strip("%")
        if word in NUMBER_WORDS:
            total += NUMBER_WORDS[word]
    return total if total or "нуль" in rest else None


def interpret(raw, cfg):
    """Текст -> (дія, параметр). Повертає None, якщо не зрозуміло."""
    text = norm(raw)
    if not text:
        return None

    # 1. Готові фрази з commands.json
    phrase_to_action = {}
    for cmd in cfg["commands"]:
        for say in cmd.get("say", []):
            phrase_to_action[norm(say)] = cmd["do"]
    hit = best_match(text, phrase_to_action, 0.82)
    if hit:
        return phrase_to_action[hit], None

    # 2. «гучність 40»
    rest = strip_prefix(text, VOLUME_VERBS)
    if rest:
        n = parse_number(rest)
        if n is not None:
            return "volume_set", max(0, min(100, n))

    # 3. «знайди на ютубі котики»
    rest = strip_prefix(text, YOUTUBE_VERBS)
    if rest:
        return "url", "https://www.youtube.com/results?search_query=" + quote_plus(rest)

    # 4. «знайди погоду у Львові»
    rest = strip_prefix(text, SEARCH_VERBS)
    if rest:
        return "url", "https://www.google.com/search?q=" + quote_plus(rest)

    # 5. «напиши привіт як справи» — друкує текст у активне вікно
    raw_clean = raw.strip()
    m = re.match(r"^\s*(напиши|надрукуй|введи|набери)[\s,:]+(.+)$", raw_clean, re.I)
    if m:
        return "type", m.group(2).strip()

    # 6. Hub: «запиши ...» -> стікер, «додай задачу ...» -> задача у відкриту сферу
    m = re.match(r"^\s*(додай задачу|нова задача|задача)[\s,:]+(.+)$", raw_clean, re.I)
    if m:
        return "hub_task", m.group(2).strip()
    m = re.match(r"^\s*(запиши|запам['’ʼ]ятай|нотатка|стікер)[\s,:]+(ідею|думку)?[\s,:]*(.+)$", raw_clean, re.I)
    if m:
        body = m.group(3).strip()
        return "hub_sticker", ("Ідея: " + body) if (m.group(2) or "").lower() == "ідею" else body[:1].upper() + body[1:]

    # 7. «відкрий ютуб / телеграм / що завгодно з меню Пуск»
    rest = strip_prefix(text, OPEN_VERBS)
    if rest:
        targets = {norm(k): ("site", v) for k, v in cfg["sites"].items()}
        targets.update({norm(k): ("app", v) for k, v in cfg["apps"].items()})
        key = best_match(rest, targets, 0.72)
        if key:
            kind, value = targets[key]
            return ("url" if kind == "site" else "open"), value
        return "open_any", rest

    # 8. Сказали лише назву сайту/програми без «відкрий»
    targets = {norm(k): ("site", v) for k, v in cfg["sites"].items()}
    targets.update({norm(k): ("app", v) for k, v in cfg["apps"].items()})
    key = best_match(text, targets, 0.85)
    if key:
        kind, value = targets[key]
        return ("url" if kind == "site" else "open"), value

    return None


# ---------------------------------------------------------------- дії

def start_menu_shortcuts():
    roots = [
        Path(os.environ.get("APPDATA", "")) / "Microsoft/Windows/Start Menu/Programs",
        Path(os.environ.get("PROGRAMDATA", "")) / "Microsoft/Windows/Start Menu/Programs",
        Path(os.environ.get("USERPROFILE", "")) / "Desktop",
        Path(os.environ.get("PUBLIC", "")) / "Desktop",
    ]
    found = {}
    for root in roots:
        if not root.exists():
            continue
        for p in root.rglob("*"):
            if p.suffix.lower() in (".lnk", ".url", ".appref-ms"):
                name = p.stem.lower()
                if "uninstall" in name or "видалити" in name:
                    continue
                found.setdefault(name, p)
    return found


def open_by_shortcut_name(name):
    shortcuts = start_menu_shortcuts()
    name = name.lower()
    # спочатку точний збіг, потім «назва містить», потім нечіткий
    if name in shortcuts:
        os.startfile(shortcuts[name])
        return True
    contains = sorted((k for k in shortcuts if name in k), key=len)
    if contains:
        os.startfile(shortcuts[contains[0]])
        return True
    hit = best_match(name, shortcuts, 0.6)
    if hit:
        os.startfile(shortcuts[hit])
        return True
    return False


def open_target(value):
    value = os.path.expandvars(value)
    looks_like_path = ("\\" in value or "/" in value or value.endswith(":")
                       or value.lower().endswith(".exe"))
    if looks_like_path and (value.endswith(":") or Path(value).exists()):
        os.startfile(value)
        return True
    if not looks_like_path:
        if open_by_shortcut_name(value):
            return True
        try:
            os.startfile(value)  # notepad, calc, taskmgr ...
            return True
        except OSError:
            return False
    # шлях не знайдено: пробуємо ярлик з такою ж назвою (Hub.exe -> «Hub»)
    return open_by_shortcut_name(Path(value).stem) if Path(value).stem else False


HUB_PORT = 47652


def hub_context():
    """Сфери тощо — Hub кладе hub-context.json поруч, коли Голос запущено з Hub."""
    try:
        with open(HERE / "hub-context.json", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def hub_send(payload):
    try:
        with socket.create_connection(("127.0.0.1", HUB_PORT), timeout=1.5) as s:
            s.sendall((json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8"))
        return True
    except OSError:
        return False


def press(key, times=1):
    import keyboard
    for _ in range(times):
        keyboard.send(key)
        time.sleep(0.01)


def run(action, param, ui):
    """Виконує дію. Повертає текст для підказки на екрані."""
    import keyboard

    if action == "volume_up":
        press("volume up", 5)
        return "Гучніше"
    if action == "volume_down":
        press("volume down", 5)
        return "Тихіше"
    if action == "volume_set":
        press("volume down", 50)
        press("volume up", round(param / 2))
        return f"Гучність {param}%"
    if action == "mute":
        press("volume mute")
        return "Звук вимкнено / увімкнено"
    if action == "play_pause":
        press("play/pause media")
        return "Пауза / відтворення"
    if action == "next_track":
        press("next track")
        return "Наступний трек"
    if action == "prev_track":
        press("previous track")
        return "Попередній трек"
    if action.startswith("keys:"):
        keyboard.send(action[5:])
        return None
    if action == "lock":
        subprocess.Popen(["rundll32.exe", "user32.dll,LockWorkStation"])
        return "Блокую"
    if action == "sleep":
        subprocess.Popen(["rundll32.exe", "powrprof.dll,SetSuspendState", "0,1,0"])
        return "Сплячий режим"
    if action == "shutdown":
        subprocess.Popen(["shutdown", "/s", "/t", "60"])
        return "ПК вимкнеться через 60 с. Скажи «скасуй вимкнення», щоб зупинити"
    if action == "restart":
        subprocess.Popen(["shutdown", "/r", "/t", "60"])
        return "Перезавантаження через 60 с. Скажи «скасуй вимкнення», щоб зупинити"
    if action == "cancel_shutdown":
        subprocess.Popen(["shutdown", "/a"])
        return "Вимкнення скасовано"
    if action == "time":
        return "Зараз " + datetime.datetime.now().strftime("%H:%M")
    if action == "url":
        webbrowser.open(param)
        return None
    if action == "open":
        if not open_target(param):
            return f"Не знайшов: {param}. Перевір шлях у commands.json"
        return None
    if action == "open_any":
        if open_target(param):
            return None
        webbrowser.open("https://www.google.com/search?q=" + quote_plus(param))
        return f"Не знайшов програму «{param}», шукаю в Google"
    if action == "type":
        keyboard.write(param, delay=0.005)
        return None
    if action in ("hub_task", "hub_note", "hub_sticker"):
        text, sphere, today = (param, "", False) if isinstance(param, str) else param
        kind = action[4:]
        if not hub_send({"kind": kind, "text": text, "sphere": sphere or "", "today": bool(today)}):
            return "Hub не запущено, не можу додати"
        return {"task": "Задачу додано в Hub", "note": "Нотатку додано в Hub", "sticker": "Стікер додано в Hub"}[kind]
    if action == "quit":
        ui.quit()
        return None
    if action.startswith("run:"):
        subprocess.Popen(os.path.expandvars(action[4:]), shell=True)
        return None
    if action.startswith("url:"):
        webbrowser.open(action[4:])
        return None
    return f"Невідома дія: {action}"


KEYS_OK = re.compile(r"^[a-z0-9]+( ?\+ ?[a-z0-9]+)*$")


def run_ai_action(a, cfg, ui):
    do, arg = a.get("do"), str(a.get("arg") or "").strip()
    if do == "answer":
        return None
    if do == "open":
        parsed = interpret("відкрий " + arg, cfg) if arg else None
        if not parsed or parsed[0] not in ("url", "open", "open_any"):
            parsed = ("open_any", arg)
        return run(parsed[0], parsed[1], ui)
    if do == "search":
        return run("url", "https://www.google.com/search?q=" + quote_plus(arg), ui)
    if do == "youtube":
        return run("url", "https://www.youtube.com/results?search_query=" + quote_plus(arg), ui)
    if do == "type":
        return run("type", arg, ui) if arg else None
    if do == "keys":
        combo = arg.lower().replace("win+", "windows+")
        return run("keys:" + combo, None, ui) if KEYS_OK.match(combo) else None
    if do == "volume_set":
        n = parse_number(arg)
        return run("volume_set", max(0, min(100, n)), ui) if n is not None else None
    if do in ("hub_task", "hub_note", "hub_sticker"):
        return run(do, (arg, a.get("sphere") or "", a.get("today", False)), ui) if arg else None
    return run(do, None, ui)


# ---------------------------------------------------------------- Whisper

def add_cuda_dll_dirs():
    """Бібліотеки CUDA з pip-пакетів nvidia-* (щоб не ставити CUDA Toolkit)."""
    if sys.platform != "win32":
        return
    for base in sys.path:
        nv = Path(base) / "nvidia"
        if nv.is_dir():
            for bin_dir in nv.glob("*/bin"):
                os.add_dll_directory(str(bin_dir))
                os.environ["PATH"] = str(bin_dir) + os.pathsep + os.environ["PATH"]


def load_model(setting, device_pref="auto"):
    import numpy as np
    from faster_whisper import WhisperModel

    add_cuda_dll_dirs()
    attempts = []
    has_cuda = False
    try:
        import ctranslate2
        has_cuda = ctranslate2.get_cuda_device_count() > 0
    except Exception:
        pass
    if device_pref == "cpu":
        has_cuda = False

    if setting == "auto":
        if has_cuda:
            attempts.append(("large-v3-turbo", "cuda", "float16"))
        attempts.append(("small", "cpu", "int8"))
    else:
        if has_cuda:
            attempts.append((setting, "cuda", "float16"))
        attempts.append((setting, "cpu", "int8"))
        attempts.append(("small", "cpu", "int8"))

    for name, device, compute in attempts:
        try:
            log.info("Loading model %s on %s", name, device)
            model = WhisperModel(name, device=device, compute_type=compute)
            # пробний прогін: якщо CUDA не працює, впаде тут, а не на першій команді
            list(model.transcribe(np.zeros(SAMPLE_RATE, dtype=np.float32), language="uk")[0])
            log.info("Model ready: %s on %s", name, device)
            return model, f"{name} ({'відеокарта' if device == 'cuda' else 'процесор'})"
        except Exception as e:
            log.warning("Model %s on %s failed: %s", name, device, e)
    raise RuntimeError("Не вдалося завантажити модель Whisper. Подробиці у voice.log")


def make_prompt(cfg):
    words = []
    for cmd in cfg["commands"]:
        words.extend(cmd.get("say", [])[:1])
    words += ["відкрий " + k for k in list(cfg["sites"])[:6] + list(cfg["apps"])[:6]]
    return "Команди: " + ", ".join(words) + "."


# ---------------------------------------------------------------- вікно-підказка і трей

class UI:
    """Маленька підказка внизу екрана + іконка в треї."""

    def __init__(self):
        import tkinter as tk
        self.tk = tk
        self.root = tk.Tk()
        self.root.withdraw()
        self.root.overrideredirect(True)
        self.root.attributes("-topmost", True)
        try:
            self.root.attributes("-alpha", 0.93)
        except tk.TclError:
            pass
        self.label = tk.Label(self.root, text="", font=("Segoe UI", 13), fg="white",
                              bg="#1f2430", padx=18, pady=10, wraplength=560, justify="left")
        self.label.pack()
        self.events = queue.Queue()
        self.hide_job = None
        self.icon = None
        self.on_reload = None
        self.root.after(50, self._pump)

    # викликається з будь-якого потоку
    def show(self, text, color="#1f2430", hide_after=2.5):
        self.events.put(("show", text, color, hide_after))

    def set_state(self, state):
        self.events.put(("state", state))

    def quit(self):
        self.events.put(("quit",))

    def _pump(self):
        try:
            while True:
                ev = self.events.get_nowait()
                if ev[0] == "show":
                    self._show(*ev[1:])
                elif ev[0] == "state":
                    self._set_icon(ev[1])
                elif ev[0] == "quit":
                    if self.icon:
                        self.icon.stop()
                    self.root.destroy()
                    os._exit(0)
        except queue.Empty:
            pass
        self.root.after(50, self._pump)

    def _show(self, text, color, hide_after):
        self.label.config(text=text, bg=color)
        self.root.update_idletasks()
        w, h = self.root.winfo_reqwidth(), self.root.winfo_reqheight()
        sw, sh = self.root.winfo_screenwidth(), self.root.winfo_screenheight()
        self.root.geometry(f"+{(sw - w) // 2}+{sh - h - 90}")
        self.root.deiconify()
        self.root.lift()
        if self.hide_job:
            self.root.after_cancel(self.hide_job)
            self.hide_job = None
        if hide_after:
            self.hide_job = self.root.after(int(hide_after * 1000), self.root.withdraw)

    def _icon_image(self, color):
        from PIL import Image, ImageDraw
        img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        d.ellipse((4, 4, 60, 60), fill=color)
        d.rounded_rectangle((25, 14, 39, 38), radius=7, fill="white")
        d.arc((18, 24, 46, 46), 0, 180, fill="white", width=4)
        d.line((32, 46, 32, 52), fill="white", width=4)
        return img

    def _set_icon(self, state):
        if not self.icon:
            return
        colors = {"idle": "#5b8def", "listen": "#e5484d", "think": "#f5a524", "loading": "#888888"}
        titles = {"idle": "Голос: затисни клавішу і говори", "listen": "Голос: слухаю",
                  "think": "Голос: розпізнаю", "loading": "Голос: завантажую модель"}
        self.icon.icon = self._icon_image(colors.get(state, "#5b8def"))
        self.icon.title = titles.get(state, "Голос")

    def start_tray(self):
        import pystray

        def open_commands(icon, item):
            os.startfile(CONFIG_PATH)

        def reload_commands(icon, item):
            if self.on_reload:
                self.on_reload()

        def open_log(icon, item):
            os.startfile(LOG_PATH)

        def install_ai(icon, item):
            subprocess.Popen(["cmd", "/c", str(HERE / "ai-setup.cmd")], cwd=str(HERE),
                             creationflags=0x00000010)  # нове вікно консолі

        menu = pystray.Menu(
            pystray.MenuItem("Змінити команди", open_commands),
            pystray.MenuItem("Оновити команди", reload_commands),
            pystray.MenuItem("Встановити ШІ", install_ai),
            pystray.MenuItem("Журнал", open_log),
            pystray.MenuItem("Вийти", lambda icon, item: self.quit()),
        )
        self.icon = pystray.Icon("voice", self._icon_image("#888888"), "Голос", menu)
        self.icon.run_detached()

    def mainloop(self):
        self.root.mainloop()


# ---------------------------------------------------------------- головний цикл

class Assistant:
    def __init__(self, ui):
        self.ui = ui
        self.cfg = load_config()
        self.model = None
        self.frames = []
        self.recording = False
        self.lock = threading.Lock()
        self.brain = None
        ui.on_reload = self.reload

    def reload(self):
        try:
            self.cfg = load_config()
            self.prompt = make_prompt(self.cfg)
            note = self._prepare_brain()
            self.ui.show("Команди оновлено" + (f"\n{note}" if note else ""))
        except Exception as e:
            self.ui.show(f"Помилка в commands.json: {e}", "#8b1e24", 6)

    def _prepare_brain(self):
        try:
            import brain
            self.brain = brain.Brain(self.cfg["settings"], log)
            return self.brain.prepare()
        except Exception as e:
            log.exception("brain")
            self.brain = None
            return f"ШІ недоступний: {e}"

    def beep(self, freq, ms):
        if self.cfg["settings"].get("beep", True) and sys.platform == "win32":
            import winsound
            threading.Thread(target=winsound.Beep, args=(freq, ms), daemon=True).start()

    def start(self):
        threading.Thread(target=self._worker, daemon=True).start()

    def _worker(self):
        import keyboard
        import sounddevice as sd

        self.ui.set_state("loading")
        self.ui.show("Голос: завантажую модель…", hide_after=0)
        try:
            self.model, desc = load_model(self.cfg["settings"].get("model", "auto"),
                                          self.cfg["settings"].get("device", "auto"))
        except Exception as e:
            log.exception("model")
            self.ui.show(str(e), "#8b1e24", 0)
            return
        self.prompt = make_prompt(self.cfg)
        hotkey = self.cfg["settings"].get("hotkey", "right ctrl")
        ai_note = self._prepare_brain()
        ai_desc = f"\nШІ: {self.brain.model}" if self.brain and self.brain.ready else ""
        self.ui.set_state("idle")
        self.ui.show(f"Голос готовий. Затисни «{hotkey}» і говори\nМодель: {desc}{ai_desc}"
                     + (f"\n{ai_note}" if ai_note else ""), "#1d6b45", 5 if not ai_note else 8)

        def callback(indata, frames, t, status):
            if self.recording:
                self.frames.append(indata.copy())

        stream = sd.InputStream(samplerate=SAMPLE_RATE, channels=1, dtype="float32",
                                callback=callback, blocksize=1024)
        stream.start()
        pressed = False
        while True:
            try:
                now = keyboard.is_pressed(hotkey)
            except Exception:
                now = False
            if now and not pressed:
                pressed = True
                self.frames = []
                self.recording = True
                self.ui.set_state("listen")
                self.beep(880, 60)
                self.ui.show("🎙 Слухаю…", "#8b1e24", hide_after=0)
            elif not now and pressed:
                pressed = False
                time.sleep(0.15)  # не обрізати останнє слово
                self.recording = False
                self.beep(660, 60)
                self._handle(list(self.frames))
                self.ui.set_state("idle")
            time.sleep(0.03)

    def _handle(self, frames):
        import numpy as np

        if not frames:
            self.ui.show("Нічого не почув", hide_after=1.5)
            return
        audio = np.concatenate(frames)[:, 0]
        if len(audio) < SAMPLE_RATE * 0.3:
            self.ui.show("Затримай клавішу, поки говориш", hide_after=2)
            return
        self.ui.set_state("think")
        self.ui.show("⏳ Розпізнаю…", hide_after=0)
        t0 = time.time()
        segments, _ = self.model.transcribe(
            audio,
            language=self.cfg["settings"].get("language", "uk"),
            beam_size=5,
            vad_filter=True,
            without_timestamps=True,
            condition_on_previous_text=False,
            initial_prompt=self.prompt,
        )
        text = " ".join(s.text.strip() for s in segments).strip()
        log.info("Heard (%.1fs): %s", time.time() - t0, text)
        if not text:
            self.ui.show("Нічого не почув", hide_after=1.5)
            return

        parsed = interpret(text, self.cfg)
        if not parsed:
            if self.brain and self.brain.enabled and not self.brain.ready:
                self.brain.prepare()  # раптом ШІ щойно встановили
            if self.brain and self.brain.ready:
                self._think(text)
            else:
                self.ui.show(f"Не зрозумів: «{text}»", "#5a4a1a", 3)
            return
        action, param = parsed
        log.info("Action: %s %s", action, param)
        try:
            note = run(action, param, self.ui)
        except Exception as e:
            log.exception("action")
            self.ui.show(f"Помилка: {e}", "#8b1e24", 4)
            return
        shown = f"✔ {text}" if self.cfg["settings"].get("show_text", True) else "✔"
        self.ui.show(shown + (f"\n{note}" if note else ""), "#1d6b45", 3 if not note else 5)


def _think_impl(self, text):
    self.ui.set_state("think")
    self.ui.show(f"🧠 Думаю… «{text}»", "#2d3a5c", hide_after=0)
    try:
        fixed, actions, say = self.brain.think(text, self.cfg, hub_context())
    except Exception as e:
        log.exception("brain think")
        self.ui.show(f"ШІ не відповів: {e}", "#8b1e24", 4)
        return
    notes = []
    for a in actions:
        try:
            n = run_ai_action(a, self.cfg, self.ui)
            if n:
                notes.append(n)
        except Exception as e:
            log.exception("ai action")
            notes.append(f"Помилка: {e}")
        time.sleep(0.15)
    lines = [f"✔ {fixed}"] if self.cfg["settings"].get("show_text", True) else []
    if say:
        lines.append(say)
    lines += [n for n in notes if n and n not in say]
    color = "#1d6b45" if actions else "#5a4a1a"
    self.ui.show("\n".join(lines) or "✔", color, min(12, 4 + len(say) / 20))


Assistant._think = _think_impl


def main():
    # тільки одна копія
    guard = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        guard.bind(("127.0.0.1", SINGLE_INSTANCE_PORT))
    except OSError:
        return
    ui = UI()
    guard.listen(4)

    def control():
        # Hub вимикає Голос, надсилаючи сюди «quit»
        while True:
            try:
                conn, _ = guard.accept()
                with conn:
                    conn.settimeout(1)
                    try:
                        data = conn.recv(16)
                    except OSError:
                        data = b""
                    if data.strip() == b"quit":
                        ui.quit()
            except OSError:
                time.sleep(0.5)

    threading.Thread(target=control, daemon=True).start()
    ui.start_tray()
    assistant = Assistant(ui)
    assistant.start()
    ui.mainloop()


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--test":
        # перевірка розбору фраз без мікрофона: python voice.py --test "відкрий ютуб"
        cfg = load_config()
        for phrase in sys.argv[2:]:
            print(phrase, "->", interpret(phrase, cfg))
    else:
        try:
            main()
        except Exception:
            log.exception("crash")
            raise
