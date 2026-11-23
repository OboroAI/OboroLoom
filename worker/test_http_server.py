"""Test the HTTP adapter over loopback sockets."""

import http.client
import json
import os
import secrets
import threading
import unittest
from unittest.mock import patch

from http_server import HttpConfig, WorkerHTTPServer

from worker import MAX_AUDIO_BYTES, WorkerError

TOKEN = secrets.token_urlsafe(32)


class HttpServerTests(unittest.TestCase):
    def test_requires_credentials_from_environment(self):
        with patch.dict(os.environ, {}, clear=True), self.assertRaises(ValueError):
            HttpConfig.from_environment()

    @classmethod
    def setUpClass(cls):
        cls.server = WorkerHTTPServer(HttpConfig(token=TOKEN, port=0))
        cls.engine = cls.server.engine
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def request(self, method, path, body=None, headers=None):
        connection = http.client.HTTPConnection("localhost", self.server.server_port, timeout=3)
        try:
            connection.request(method, path, body=body, headers=headers or {})
            response = connection.getresponse()

            return response.status, json.loads(response.read())
        finally:
            connection.close()

    def auth(self, **headers):
        return {"Authorization": "Bearer " + TOKEN, **headers}

    def test_health_requires_token_and_disallows_browser_origin(self):
        self.assertEqual(self.request("GET", "/health")[0], 401)
        self.assertEqual(self.request("GET", "/health", headers=self.auth(Origin="http://example.invalid"))[0], 403)

        status, body = self.request("GET", "/health", headers=self.auth())

        self.assertEqual(status, 200)
        self.assertEqual(body["models"]["music-clap"]["state"], "unloaded")

    def test_invalid_text_does_not_load_models(self):
        for payload in ({"text": ""}, {"text": 123}, {"text": "a" * 1001}, {"text": "ok", "path": "/etc/passwd"}):
            status, _ = self.request(
                "POST", "/embed/text", json.dumps(payload), self.auth(**{"Content-Type": "application/json"})
            )
            self.assertEqual(status, 400)

        self.assertIsNone(self.engine.runtime._torch)

    def test_rejects_large_content_length_before_reading(self):
        status, _ = self.request(
            "POST",
            "/embed/audio?model=clap",
            b"x",
            self.auth(**{"Content-Type": "audio/mpeg", "Content-Length": str(MAX_AUDIO_BYTES + 1)}),
        )

        self.assertEqual(status, 413)

    def test_rejects_unknown_or_ambiguous_model(self):
        for query in ("model=fake", "model=clap&model=mert", "model=clap&path=x"):
            status, _ = self.request("POST", "/embed/audio?" + query, b"x", self.auth(**{"Content-Type": "audio/mpeg"}))
            self.assertEqual(status, 400)

    def test_busy_returns_429_without_starting_second_inference(self):
        self.server.gate.acquire()
        try:
            status, body = self.request(
                "POST", "/embed/text", b'{"text":"techno"}', self.auth(**{"Content-Type": "application/json"})
            )

            self.assertEqual(status, 429)
            self.assertEqual(body["error"]["code"], "worker_busy")
        finally:
            self.server.gate.release()

    def test_text_route_uses_real_engine_interface(self):
        # Stub only the expensive model method, never the running worker or runtime verification.
        expected = {"model": "clap", "embedding": [0.6, 0.8]}

        with patch.object(self.engine, "embed_text", return_value=expected) as embed:
            status, body = self.request(
                "POST", "/embed/text", b'{"text":"dark techno"}', self.auth(**{"Content-Type": "application/json"})
            )

        self.assertEqual((status, body), (200, expected))
        embed.assert_called_once_with("dark techno")

    def test_text_model_selection_and_unknown_key_rejection(self):
        with patch.object(self.engine, "embed_text", return_value={"model": "music-clap"}) as embed:
            status, _body = self.request(
                "POST",
                "/embed/text",
                json.dumps({"text": "techno", "model": "music-clap"}),
                self.auth(**{"Content-Type": "application/json"}),
            )

        self.assertEqual(status, 200)
        embed.assert_called_once_with("techno", "music-clap")

        for model in ("mert", "https://example.invalid/model", {}, None):
            status, _ = self.request(
                "POST",
                "/embed/text",
                json.dumps({"text": "techno", "model": model}),
                self.auth(**{"Content-Type": "application/json"}),
            )
            self.assertEqual(status, 400)

    def test_explicit_semantic_errors_survive_http(self):
        with patch.object(
            self.engine, "embed_text", side_effect=WorkerError("text_too_long", "Shorten description", 422)
        ):
            status, body = self.request(
                "POST", "/embed/text", b'{"text":"long"}', self.auth(**{"Content-Type": "application/json"})
            )

        self.assertEqual((status, body["error"]["code"]), (422, "text_too_long"))
