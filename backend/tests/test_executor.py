import asyncio
import time

from app.executor import run_cpu


async def test_run_cpu_does_not_block_event_loop() -> None:
    loop = asyncio.get_running_loop()
    await run_cpu(time.sleep, 0)  # warm up the pool (process start-up is not what we measure)

    start = loop.time()
    finished_at: dict[str, float] = {}

    async def tick() -> None:
        await asyncio.sleep(0.1)
        finished_at["tick"] = loop.time() - start

    await asyncio.gather(run_cpu(time.sleep, 0.6), tick())
    assert finished_at["tick"] < 0.4
