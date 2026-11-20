"""Translate worker failures into typed transport errors."""


class WorkerError(Exception):
    """Carry the error code and status shared by both transports."""

    def __init__(self, code: str, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.code, self.status = code, status
