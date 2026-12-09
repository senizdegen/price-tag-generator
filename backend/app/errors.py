"""Domain errors raised by services and repositories; app.main maps them to HTTP statuses."""


class NotFoundError(LookupError):
    """→ 404"""


class ConflictError(ValueError):
    """→ 409"""
