"""Process pool for CPU-bound rendering.

reportlab and PyMuPDF are pure CPU work that holds the GIL; running them in the event loop
(or a thread) would stall every other request. Worker processes keep the loop free.
"""

import asyncio
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor
from functools import partial

from app.config import get_settings
from app.rendering.fonts import register_fonts

_pool: ProcessPoolExecutor | None = None


def start_pool(workers: int) -> None:
    global _pool
    if _pool is None:
        _pool = ProcessPoolExecutor(max_workers=workers, initializer=register_fonts)


def shutdown_pool() -> None:
    global _pool
    if _pool is not None:
        _pool.shutdown(cancel_futures=True)
        _pool = None


async def run_cpu[**P, T](fn: Callable[P, T], *args: P.args, **kwargs: P.kwargs) -> T:
    if _pool is None:
        start_pool(get_settings().render_workers)
    assert _pool is not None
    return await asyncio.get_running_loop().run_in_executor(_pool, partial(fn, *args, **kwargs))
