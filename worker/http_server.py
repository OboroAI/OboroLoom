"""Optional localhost HTTP adapter for the CLAP embedding engine."""

import argparse
import hmac
import json
import logging
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from oboro_worker.constants import (
    LOG,
    LOG_FORMAT,
    MAX_AUDIO_BYTES,
    MAX_CONCURRENT_INFERENCES,
    MAX_HTTP_CONNECTIONS,
    MAX_JSON_BYTES,
    MODELS,
    TEXT_MODELS,
    WARMUP_TARGETS,
)
from oboro_worker.embedding_engine import EmbeddingEngine
from oboro_worker.errors import WorkerError
from oboro_worker.types.http_config import HttpConfig


class WorkerHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, config, engine=None):
        self.config = config
        self.engine = engine or EmbeddingEngine(config)
        self.gate = threading.BoundedSemaphore(MAX_CONCURRENT_INFERENCES)
        # Bound socket handler count, including unauthenticated or slow uploads.
        self.connections = threading.BoundedSemaphore(MAX_HTTP_CONNECTIONS)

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
        self._handle()

    def do_POST(self):
        self._handle()

    def _handle(self):
        owns_gate = False
        try:
            self._authorized()

            route = urlsplit(self.path)
            if self.command == "GET" and route.path == "/health" and not route.query:
                self._json(200, self.server.engine.health())
                return

            if self.command != "POST" or route.path not in ("/embed/text", "/embed/audio"):
                raise WorkerError("not_found", "Unknown worker endpoint", 404)

            owns_gate = self.server.gate.acquire(blocking=False)
            if not owns_gate:
                raise WorkerError("worker_busy", "Another embedding is running", 429)

            content_type = self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
            if route.path == "/embed/text":
                result = self._embed_text(route.query, content_type)
            else:
                result = self._embed_audio(route.query, content_type)

            self._json(200, result)
        except WorkerError as exc:
            self._json_error(exc.status, exc.code, str(exc))
        except TimeoutError:
            self._json_error(408, "request_timeout", "Request body timed out")
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:  # noqa: BLE001 - isolate failures at the HTTP boundary.
            LOG.exception("embedding_request_failed")
            self._json_error(500, "embedding_failed", "Embedding failed; check the worker log")
        finally:
            if owns_gate:
                self.server.gate.release()

    def _json_error(self, status: int, code: str, message: str) -> None:
        self._json(status, {"error": {"code": code, "message": message}})

    def _embed_text(self, query: str, content_type: str) -> dict:
        if query or content_type != "application/json":
            raise WorkerError("invalid_request", "Use application/json with no query string", 415)

        try:
            payload = json.loads(self._body(MAX_JSON_BYTES))
        except ValueError as exc:
            raise WorkerError("invalid_json", "The request body is not valid JSON") from exc

        if not isinstance(payload, dict) or "text" not in payload or set(payload) - {"text", "model"}:
            raise WorkerError("invalid_request", "Expected a JSON object containing text and optional model")

        if "model" not in payload:
            return self.server.engine.embed_text(payload["text"])

        model = payload["model"]
        if not isinstance(model, str) or model not in TEXT_MODELS:
            raise WorkerError("invalid_model", "Select CLAP, Music-CLAP or MuQ for text search")

        return self.server.engine.embed_text(payload["text"], model)

    def _embed_audio(self, query: str, content_type: str) -> dict:
        parameters = parse_qs(query, keep_blank_values=True)
        if set(parameters) != {"model"} or len(parameters["model"]) != 1 or parameters["model"][0] not in MODELS:
            raise WorkerError("invalid_model", "Use exactly one known model key")

        if not (content_type.startswith("audio/") or content_type == "application/octet-stream"):
            raise WorkerError("invalid_content_type", "Send binary audio with an audio/* content type", 415)

        return self.server.engine.embed_audio(self._body(MAX_AUDIO_BYTES), parameters["model"][0])


def main() -> None:
    """Start the configured localhost worker."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--warmup", choices=WARMUP_TARGETS, help="Load/download pinned models before listening")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format=LOG_FORMAT)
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
