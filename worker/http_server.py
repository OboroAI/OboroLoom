"""Optional localhost HTTP adapter for the CLAP embedding engine."""

import argparse
import hmac
import json
import logging
import os
import socket
import threading
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from worker import Config, EmbeddingEngine, LOG, MAX_AUDIO_BYTES, MAX_JSON_BYTES, MODELS, TEXT_MODELS, WorkerError


@dataclass(frozen=True)
class HttpConfig(Config):
    token: str = ""
    host: str = "localhost"
    port: int = 8765
    read_timeout: int = 30

    @classmethod
    def from_environment(cls):
        config = super().from_environment(
            offline=False,
            token=os.environ.get("OBORO_WORKER_TOKEN", ""),
            port=int(os.environ.get("OBORO_WORKER_PORT", "8765")),
        )
        if len(config.token) < 24 or any(not 33 <= ord(character) <= 126 for character in config.token):
            raise ValueError("OBORO_WORKER_TOKEN must contain at least 24 non-whitespace ASCII characters")
        if not 1 <= config.port <= 65535:
            raise ValueError("Invalid worker port")
        return config


class WorkerHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, config, engine=None):
        self.config = config
        self.engine = engine or EmbeddingEngine(config)
        self.gate = threading.BoundedSemaphore(1)
        # Bound socket handler count, including unauthenticated or slow uploads.
        self.connections = threading.BoundedSemaphore(8)
        super().__init__((config.host, config.port), WorkerHandler)

    def process_request(self, request, client_address):
        if not self.connections.acquire(blocking=False):
            try:
                request.sendall(b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
            finally:
                self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.connections.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.connections.release()


class WorkerHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "OboroWorker/3"

    def setup(self):
        super().setup()
        self.connection.settimeout(self.server.config.read_timeout)

    def log_message(self, fmt, *args):
        # Never log request bodies, tokens, full request targets or query strings.
        pass

    def _json(self, status, payload):
        body = json.dumps(payload, allow_nan=False, separators=(",", ":")).encode()
        self.close_connection = True
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        if status == 429:
            self.send_header("Retry-After", "2")
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self):
        # The worker is a local service for non-browser clients.
        if self.headers.get("Origin"):
            raise WorkerError("forbidden_origin", "Use a local non-browser client", 403)
        expected = "Bearer " + self.server.config.token
        provided = self.headers.get("Authorization", "")
        if not hmac.compare_digest(provided.encode(), expected.encode()):
            raise WorkerError("unauthorized", "Worker authentication required", 401)

    def _body(self, limit):
        if self.headers.get("Transfer-Encoding"):
            raise WorkerError("unsupported_encoding", "Use a bounded Content-Length body", 400)
        lengths = self.headers.get_all("Content-Length", [])
        if len(lengths) != 1 or not lengths[0].isascii() or not lengths[0].isdecimal():
            raise WorkerError("length_required", "A valid Content-Length is required", 411)
        length = int(lengths[0])
        if length <= 0:
            raise WorkerError("empty_body", "Request body is empty", 400)
        if length > limit:
            raise WorkerError("body_too_large", "Request body exceeds the size limit", 413)
        body = self.rfile.read(length)
        if len(body) != length:
            raise WorkerError("incomplete_body", "Request body was interrupted", 400)
        return body

    def do_GET(self):
        self._handle(False)

    def do_POST(self):
        self._handle(True)

    def _handle(self, post):
        gate = False
        try:
            self._authorized()
            route = urlsplit(self.path)
            if not post and route.path == "/health" and not route.query:
                self._json(200, self.server.engine.health())
                return
            if not post or route.path not in ("/embed/text", "/embed/audio"):
                raise WorkerError("not_found", "Unknown worker endpoint", 404)
            gate = self.server.gate.acquire(blocking=False)
            if not gate:
                raise WorkerError("worker_busy", "Another embedding is running", 429)
            content_type = self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
            if route.path == "/embed/text":
                if route.query or content_type != "application/json":
                    raise WorkerError("invalid_request", "Use application/json with no query string", 415)
                try:
                    payload = json.loads(self._body(MAX_JSON_BYTES))
                except (ValueError, UnicodeError) as exc:
                    raise WorkerError("invalid_json", "The request body is not valid JSON") from exc
                if not isinstance(payload, dict) or "text" not in payload or set(payload) - {"text", "model"}:
                    raise WorkerError("invalid_request", "Expected a JSON object containing text and optional model")
                if "model" in payload:
                    if not isinstance(payload["model"], str) or payload["model"] not in TEXT_MODELS:
                        raise WorkerError("invalid_model", "Text model must be clap or music-clap")
                    result = self.server.engine.embed_text(payload["text"], payload["model"])
                else:
                    result = self.server.engine.embed_text(payload["text"])
            else:
                query = parse_qs(route.query, keep_blank_values=True)
                if set(query) != {"model"} or len(query["model"]) != 1 or query["model"][0] not in MODELS:
                    raise WorkerError("invalid_model", "Use exactly one known model key")
                if not (content_type.startswith("audio/") or content_type == "application/octet-stream"):
                    raise WorkerError("invalid_content_type", "Send binary audio with an audio/* content type", 415)
                result = self.server.engine.embed_audio(self._body(MAX_AUDIO_BYTES), query["model"][0])
            self._json(200, result)
        except WorkerError as exc:
            self._json(exc.status, {"error": {"code": exc.code, "message": str(exc)}})
        except (socket.timeout, TimeoutError):
            self._json(408, {"error": {"code": "request_timeout", "message": "Request body timed out"}})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:
            LOG.exception("embedding_request_failed")
            self._json(500, {"error": {"code": "embedding_failed", "message": "Embedding failed; check the worker log"}})
        finally:
            if gate:
                self.server.gate.release()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--warmup", choices=(*MODELS, "translator", "all"),
                        help="Load/download pinned models before listening")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    config = HttpConfig.from_environment()
    engine = EmbeddingEngine(config)
    if args.warmup:
        engine.warmup(args.warmup)
    server = WorkerHTTPServer(config, engine)
    LOG.info("listening host=%s port=%s device=%s", config.host, config.port, config.device)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
