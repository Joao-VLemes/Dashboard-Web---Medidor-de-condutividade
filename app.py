"""Dashboard web em tempo real - Medidor de Condutividade (Equipe 5).

Le as linhas enviadas pelo Arduino via serial, publica no navegador por
Server-Sent Events e grava um CSV bruto na pasta dados/.
"""
import csv
import json
import math
import queue
import random
import re
import threading
import time
from collections import deque
from datetime import datetime
from pathlib import Path

from flask import Flask, Response, jsonify, render_template, request

try:
    import serial
    from serial.tools import list_ports
except ImportError:  # permite rodar o modo simulacao sem pyserial
    serial = None
    list_ports = None

BASE = Path(__file__).parent
DATA_DIR = BASE / "dados"
DATA_DIR.mkdir(exist_ok=True)
BAUD = 9600
MAX_HISTORY = 5000

LINE_RE = re.compile(
    r"ADC:\s*(-?\d+)\s*\|\s*Tensao:\s*(-?[\d.]+)\s*V\s*\|\s*"
    r"Condutividade:\s*(-?[\d.]+)\s*uS/cm\s*\|\s*(.+)"
)


def parse_line(line):
    """Converte uma linha do Arduino em dict, ou None se for invalida."""
    m = LINE_RE.search(line)
    if not m:
        return None
    try:
        return {
            "adc": int(m.group(1)),
            "tensao": float(m.group(2)),
            "condutividade": float(m.group(3)),
            "classe": m.group(4).strip(),
        }
    except ValueError:
        return None


app = Flask(__name__)

lock = threading.Lock()
history = deque(maxlen=MAX_HISTORY)
subscribers = []
status = {"conectado": False, "porta": None, "erro": None}
worker = {"thread": None, "stop": None}
csv_state = {"file": None, "writer": None}


def broadcast(event):
    msg = json.dumps(event)
    with lock:
        for q in list(subscribers):
            try:
                q.put_nowait(msg)
            except queue.Full:
                pass


def set_status(**kw):
    status.update(kw)
    broadcast({"tipo": "status", **status})


def open_csv():
    close_csv()
    name = datetime.now().strftime("medidas_%Y%m%d_%H%M%S.csv")
    f = open(DATA_DIR / name, "w", newline="", encoding="utf-8")
    w = csv.writer(f)
    w.writerow(["timestamp", "adc", "tensao_V", "condutividade_uScm", "classificacao"])
    csv_state.update(file=f, writer=w)


def close_csv():
    f = csv_state.get("file")
    if f:
        try:
            f.close()
        except Exception:
            pass
    csv_state.update(file=None, writer=None)


def register(sample):
    sample["t"] = time.time()
    with lock:
        history.append(sample)
        w = csv_state.get("writer")
        if w:
            w.writerow([
                datetime.fromtimestamp(sample["t"]).isoformat(timespec="seconds"),
                sample["adc"], sample["tensao"], sample["condutividade"], sample["classe"],
            ])
            csv_state["file"].flush()
    broadcast({"tipo": "leitura", **sample})


def classify(cond):
    if cond < 50:
        return "SEM MEDIDA"
    if cond < 300:
        return "Nao-eletrolito / Baixa"
    if cond < 1900:
        return "Eletrolito fraco / Media"
    return "Eletrolito forte / Alta"


def serial_loop(port, stop):
    ser = None
    try:
        while not stop.is_set():
            if ser is None:
                try:
                    ser = serial.Serial(port, BAUD, timeout=2)
                    time.sleep(2)  # Arduino reinicia ao abrir a porta
                    ser.reset_input_buffer()
                    set_status(conectado=True, porta=port, erro=None)
                except Exception as e:
                    set_status(conectado=False, porta=port,
                               erro=f"Nao foi possivel abrir {port}: {e}. Tentando de novo...")
                    stop.wait(3)
                    continue
            try:
                raw = ser.readline().decode("utf-8", errors="ignore").strip()
            except Exception as e:
                try:
                    ser.close()
                except Exception:
                    pass
                ser = None
                set_status(conectado=False, porta=port, erro=f"Conexao perdida: {e}. Reconectando...")
                stop.wait(2)
                continue
            if not raw:
                continue
            sample = parse_line(raw)
            if sample:
                register(sample)
    finally:
        if ser:
            try:
                ser.close()
            except Exception:
                pass


def sim_loop(stop):
    set_status(conectado=True, porta="SIMULACAO", erro=None)
    # percorre solucoes ficticias: agua destilada -> padrao -> sal forte
    alvos = [(20, "agua destilada"), (120, "agua"), (1413, "padrao"), (2600, "sal forte")]
    i, passos = 0, 0
    cond = 20.0
    while not stop.is_set():
        alvo = alvos[i][0]
        cond += (alvo - cond) * 0.15
        passos += 1
        if passos > 25:
            passos, i = 0, (i + 1) % len(alvos)
        c = max(0.0, cond + random.gauss(0, max(2.0, cond * 0.01)))
        adc = int(round(c / 1413.0 * 230.0))
        register({
            "adc": adc,
            "tensao": round(adc * 5.0 / 1023.0, 2),
            "condutividade": round(c, 1),
            "classe": classify(c),
        })
        stop.wait(0.8)


def stop_worker():
    if worker["stop"]:
        worker["stop"].set()
    t = worker["thread"]
    if t and t.is_alive():
        t.join(timeout=5)
    worker.update(thread=None, stop=None)
    close_csv()


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/ports")
def api_ports():
    ports = []
    if list_ports:
        for p in list_ports.comports():
            ports.append({"device": p.device, "descricao": p.description})
    return jsonify({"portas": ports, "pyserial": serial is not None})


@app.route("/api/status")
def api_status():
    return jsonify(status)


@app.route("/api/connect", methods=["POST"])
def api_connect():
    port = (request.get_json(silent=True) or {}).get("porta", "")
    if not port:
        return jsonify({"erro": "Informe a porta."}), 400
    if port != "SIMULACAO" and serial is None:
        return jsonify({"erro": "pyserial nao instalado. Rode: pip install -r requirements.txt"}), 500
    stop_worker()
    open_csv()
    stop = threading.Event()
    target = sim_loop if port == "SIMULACAO" else serial_loop
    args = (stop,) if port == "SIMULACAO" else (port, stop)
    t = threading.Thread(target=target, args=args, daemon=True)
    worker.update(thread=t, stop=stop)
    set_status(conectado=False, porta=port, erro=None)
    t.start()
    return jsonify({"ok": True})


@app.route("/api/disconnect", methods=["POST"])
def api_disconnect():
    stop_worker()
    set_status(conectado=False, porta=None, erro=None)
    return jsonify({"ok": True})


@app.route("/api/reset", methods=["POST"])
def api_reset():
    with lock:
        history.clear()
    broadcast({"tipo": "reset"})
    return jsonify({"ok": True})


@app.route("/api/history")
def api_history():
    with lock:
        return jsonify({"leituras": list(history), **status})


@app.route("/stream")
def stream():
    q = queue.Queue(maxsize=200)
    with lock:
        subscribers.append(q)

    def gen():
        try:
            yield f"data: {json.dumps({'tipo': 'status', **status})}\n\n"
            while True:
                try:
                    yield f"data: {q.get(timeout=15)}\n\n"
                except queue.Empty:
                    yield ": keepalive\n\n"
        finally:
            with lock:
                if q in subscribers:
                    subscribers.remove(q)

    return Response(gen(), mimetype="text/event-stream",
                    headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


if __name__ == "__main__":
    print("Abra http://localhost:5001 no navegador")
    app.run(host="127.0.0.1", port=5001, threaded=True, debug=False)
