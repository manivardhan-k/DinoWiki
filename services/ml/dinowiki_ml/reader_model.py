"""Local structured inference. V2 bounds the wait for its single inference slot."""

import json
import socket
import threading
from http.client import HTTPConnection, HTTPException
from time import monotonic

MODEL = "qwen3:4b"
DIGEST = "359d7dd4bcdab3d86b87d73ac27966f4dbb9f5efdfcc75d34a8764a09474fae7"
CONTEXT_TOKENS = 4096
MAX_PAYLOAD_BYTES = 12000


def pinned_model(tags):
    models = tags.get("models") if isinstance(tags, dict) else None
    return isinstance(models, list) and any(
        isinstance(entry, dict) and entry.get("name") == MODEL and entry.get("digest") == DIGEST
        for entry in models
    )


def check_model(connection):
    try:
        connection.request("GET", "/api/tags")
        response = connection.getresponse()
        return response.status == 200 and pinned_model(json.loads(response.read(256 * 1024)))
    except (OSError, HTTPException, TypeError, ValueError):
        return False


def probe_model():
    connection = HTTPConnection("127.0.0.1", 11434, timeout=1)
    try:
        return check_model(connection)
    finally:
        connection.close()


def _chat(connection, schema, instructions, data, *, choices=None, canceled=None, deadline=None):
    """V1 chooses one passage ID. V2 keeps its larger structured response budget."""
    if not check_model(connection) or (canceled is not None and canceled.is_set()):
        return None
    if deadline is not None:
        remaining = deadline - monotonic()
        if remaining <= 0:
            return None
        connection.timeout = remaining
        if connection.sock:
            connection.sock.settimeout(remaining)
    output = schema.model_json_schema()
    if choices is not None:
        output["properties"]["id"] = {"enum": [None, *choices]}
        options = {"temperature": 0, "num_ctx": 2048, "num_predict": 40}
    else:
        options = {"temperature": 0, "num_ctx": CONTEXT_TOKENS, "num_predict": 600, "seed": 21}
    payload = {
        "model": MODEL, "stream": False, "think": False, "keep_alive": "2m" if choices is not None else "5m",
        "messages": [{"role": "system", "content": instructions}, {"role": "user", "content": data}],
        "format": output, "options": options,
    }
    try:
        connection.request("POST", "/api/chat", json.dumps(payload).encode(), {"Content-Type": "application/json"})
        response = connection.getresponse()
        if response.status != 200 or (canceled is not None and canceled.is_set()):
            return None
        reply = json.loads(response.read(64 * 1024 if choices is not None else 64000))
        if reply.get("done") is True:
            return schema.model_validate_json(reply["message"]["content"])
    except (OSError, HTTPException, AttributeError, KeyError, TypeError, ValueError):
        return None
    return None


def select_passage(schema, instructions, question, passages):
    data = json.dumps({"question": question, "passages": passages}, ensure_ascii=False)
    connection = HTTPConnection("127.0.0.1", 11434, timeout=12)
    try:
        reply = _chat(connection, schema, instructions, data, choices=[p["id"] for p in passages])
        return reply.id if reply else None
    finally:
        connection.close()


class ReaderModel:
    def __init__(self):
        self.slot = threading.Lock()
        self.waiter = threading.Lock()
        self.completed = set()
        self.active_lock = threading.Lock()
        self.active = {}

    def cancel(self, request):
        with self.active_lock:
            connection = self.active.get(request)
            sock = connection.sock if connection else None
        if sock:
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass

    def __call__(self, stage, schema, instructions, inputs, deadline, canceled):
        data = json.dumps(inputs, ensure_ascii=False, separators=(",", ":"))
        remaining = deadline - monotonic()
        if canceled.is_set() or remaining <= 0 or len(data.encode()) > MAX_PAYLOAD_BYTES:
            return None
        if not self.slot.acquire(blocking=False):
            if not self.waiter.acquire(blocking=False):
                return None
            try:
                if not self.slot.acquire(timeout=min(.08, remaining)):
                    return None
            finally:
                self.waiter.release()
        connection = HTTPConnection("127.0.0.1", 11434, timeout=max(.01, deadline - monotonic()))
        try:
            with self.active_lock:
                if canceled.is_set() or monotonic() >= deadline:
                    return None
                self.active[canceled] = connection
            reply = _chat(connection, schema, instructions, data, canceled=canceled, deadline=deadline)
            if reply is None or canceled.is_set() or monotonic() >= deadline:
                return None
            self.completed.add(stage)
            return reply
        finally:
            with self.active_lock:
                self.active.pop(canceled, None)
            connection.close()
            self.slot.release()
