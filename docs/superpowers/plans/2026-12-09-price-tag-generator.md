# Price Tag Generator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Backend-сервис (FastAPI) + React-редактор для генерации ценников по JSON-шаблонам в PDF на A4, с превью, входом и деплоем на Railway.

**Architecture:** Монолит FastAPI со слоями api → services → repositories → Postgres; чистый sync-пакет `app/rendering` (reportlab + PyMuPDF), вызываемый через `ProcessPoolExecutor`, чтобы не блокировать event loop. Фронт — Vite/React/react-konva за nginx, который проксирует `/api`.

**Tech Stack:** Python 3.13, uv, FastAPI, SQLAlchemy 2 async + asyncpg, Alembic, Pydantic v2, reportlab, PyMuPDF, PyJWT, pwdlib[bcrypt], pytest; React + TS + Vite, react-konva, TanStack Query, react-router, Tailwind; Docker Compose, nginx, Postgres 17, GitHub Actions, Railway.

**Spec:** `docs/superpowers/specs/2026-12-09-price-tag-generator-design.md`

## Global Constraints
- Python 3.13, менеджер пакетов uv (`uv add`, `uv run`), lock-файл в репо.
- Шаблон хранится в `templates.definition` (JSONB); единицы `unit: "mm" | "cm"`; `font_size`, `stroke_width` — в pt; начало координат — левый верхний угол; всё клипуется по границе ценника; порядок `elements` = слои.
- Форматтер `money`: разделитель разрядов и перед валютой — U+00A0; `KZT` → `₸`. `414990` → `"414 990 ₸"` (с NBSP).
- A4 = 210×297 мм; `PageSettings` по умолчанию: `margin=5`, `gap=0`, `cut_lines=true` (мм).
- Рендер вызывается только через пул процессов; аргументы — dict/bytes/list.
- Превью — всегда PDF-рендер → PyMuPDF → PNG.
- Шрифт обязан содержать `қңұүөіғһә` и `₸`.
- Роли: `editor` ⊃ `viewer`. JWT в httpOnly cookie `access_token`, `SameSite=Lax`.
- Порты: api 8000, web 8080 (локально), db 5432.
- Commit после каждой задачи; сообщения заканчиваются `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
- Длинное название (`Apple AirPods 5 with Wireless Charging Case White`) в узком поле — переносится и обрезается `…` по `max_lines`, не вылезает. Тест в Task 3.
- Ценник больше листа (например 250×100 мм) → 422 с понятным сообщением, не пустой PDF. Тест в Task 3 и Task 6.
- Опечатка плейсхолдера `{prise}` в шаблоне → 422 с именем поля. Тест в Task 2 и Task 6.
- `copies: 0` или пустой `items` → 422. Тест в Task 6.
- Шаблон ссылается на несуществующий `asset_id` → 422 при сохранении/рендере. Тест в Task 6.

---

### Task 1: Backend scaffold + Docker Compose

**Files:**
- Create: `backend/pyproject.toml` (через `uv init --app`), `backend/app/__init__.py`, `backend/app/main.py`, `backend/app/config.py`, `backend/app/db.py`, `backend/tests/conftest.py`, `backend/tests/test_health.py`, `backend/Dockerfile`, `backend/.dockerignore`, `backend/entrypoint.sh`, `docker-compose.yml`, `.env.example`
- Modify: `.gitignore` (node_modules, frontend/dist)

**Interfaces:**
- Produces: `app.config.Settings` (поля: `database_url: str`, `jwt_secret: str`, `jwt_ttl_minutes: int = 720`, `cookie_secure: bool = False`, `admin_username/admin_password/viewer_username/viewer_password: str`, `render_workers: int = 2`, `products_json: Path = ../samples/products.json`, `seed_dir: Path = seed_data`); validator нормализует `postgres://`/`postgresql://` → `postgresql+asyncpg://`. `get_settings() -> Settings` (lru_cache).
- Produces: `app.db.Base` (DeclarativeBase), `engine`, `SessionLocal: async_sessionmaker`, `get_session() -> AsyncIterator[AsyncSession]`.
- Produces: `app.main.app` с `/api/health` → `{"status": "ok"}`; lifespan-хук, куда Task 6 добавит пул.

- [ ] **Step 1:** `uv init --app backend`, `uv add fastapi uvicorn[standard] sqlalchemy asyncpg alembic pydantic-settings reportlab pymupdf pyjwt "pwdlib[bcrypt]" python-multipart`, `uv add --dev pytest pytest-asyncio httpx ruff mypy`. Настроить ruff (line-length 100, select E,F,I,UP,B) и mypy (strict для `app`), pytest `asyncio_mode = "auto"`.
- [ ] **Step 2: Тест** `test_health`: `GET /api/health` через `httpx.AsyncClient(transport=ASGITransport(app))` → 200, `{"status": "ok"}`.
- [ ] **Step 3:** Реализовать `config.py`, `db.py`, `main.py`. Run: `uv run pytest tests/test_health.py -v` → PASS.
- [ ] **Step 4:** Dockerfile (база `ghcr.io/astral-sh/uv:python3.13-bookworm-slim`, `uv sync --frozen --no-dev`, non-root, `entrypoint.sh` пока только `exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}`; миграции и сид добавит Task 4). Compose: `db` (postgres:17, healthcheck `pg_isready`, volume, init-скрипт создаёт также БД `pricetags_test`), `api` (build `backend`, depends_on healthy). Чтобы `samples/products.json` попал в образ на Railway, build context api — корень репо (`dockerfile: backend/Dockerfile`), копируются `backend/` и `samples/products.json`.
- [ ] **Step 5:** Run: `docker compose up -d --build db api`, `curl localhost:8000/api/health` → `{"status":"ok"}`.
- [ ] **Step 6:** `uv run ruff check . && uv run mypy app` → чисто. Commit `chore: backend scaffold and docker compose`.

### Task 2: DSL шаблона, единицы, плейсхолдеры

**Files:**
- Create: `backend/app/rendering/__init__.py`, `errors.py`, `dsl.py`, `units.py`, `placeholders.py`
- Test: `backend/tests/rendering/test_dsl.py`, `test_units.py`, `test_placeholders.py`

**Interfaces:**
- Produces `errors.py`: `RenderError(ValueError)`, `PlaceholderError(RenderError)`, `LayoutError(RenderError)`.
- Produces `dsl.py`: Pydantic-модели `TextElement`, `RectElement`, `EllipseElement`, `LineElement`, `QrElement`, `ImageElement` (поля как в spec, раздел «DSL шаблона»; `type: Literal[...]`), `Element = Annotated[Union[...], Field(discriminator="type")]`, `TemplateDefinition(unit, size: Size, background: Color | None, elements: list[Element])`, `PageSettings(margin: float = 5, gap: float = 0, cut_lines: bool = True)` (мм). `Color` — str по regex `^#[0-9A-Fa-f]{6}$`. `TextElement`: `align: Literal["left","center","right"]="left"`, `valign: Literal["top","middle","bottom"]="top"`, `max_lines: int | None`, `line_height: float = 1.2`, `bold: bool = False`, `color = "#000000"`. `QrElement.data` по умолчанию `"{qr_data}"`, `color="#000000"`. `ImageElement.asset_id: str`. Метод `TemplateDefinition.asset_ids() -> set[str]` и `placeholders() -> set[str]` (пути полей из всех text/qr).
- Produces `units.py`: `to_pt(value: float, unit: Literal["mm","cm"]) -> float`; `MM_PER_UNIT = {"mm": 1, "cm": 10}`; `mm_to_pt(v) -> float`.
- Produces `placeholders.py`: `fill(template: str, product: dict[str, Any]) -> str` (синтаксис `{a.b|formatter}`, `{{`/`}}` — литеральные скобки), `format_money(value: int, currency: str) -> str`, `format_int(value: int) -> str`. Неизвестный путь/форматтер → `PlaceholderError` с именем поля в сообщении. Валюты: `KZT→₸`, иначе код валюты.

- [ ] **Step 1: Тесты:**
  - `test_to_pt`: `to_pt(10, "mm") == pytest.approx(28.3465, rel=1e-3)`, `to_pt(1, "cm") == to_pt(10, "mm")`.
  - `test_format_money`: `format_money(414990, "KZT") == "414 990 ₸"`, `format_money(8001, "KZT") == "8 001 ₸"`, `format_money(990, "USD") == "990 USD"`.
  - `test_fill_nested`: `fill("{installment.monthly_payment|int} x {installment.months}", product) == "69 166 x 6"` (product = первый из `samples/products.json`).
  - `test_fill_unknown_field`: `fill("{prise}", product)` → `PlaceholderError`, `"prise" in str(exc)`.
  - `test_fill_literal_braces`: `fill("{{x}}", product) == "{x}"`.
  - `test_dsl_discriminator`: валидный шаблон с одним элементом каждого типа парсится; `{"type": "star"}` → `ValidationError`; `width: -1` → `ValidationError`; цвет `"red"` → `ValidationError`; дублирующиеся `id` элементов → `ValidationError`.
  - `test_dsl_placeholders`: `placeholders()` для шаблона с `"{name}"` и QR по умолчанию == `{"name", "qr_data"}`.
- [ ] **Step 2:** Run `uv run pytest tests/rendering -v` → FAIL (модули отсутствуют).
- [ ] **Step 3:** Реализовать модули.
- [ ] **Step 4:** Run → PASS. Commit `feat: template DSL, units and placeholders`.

### Task 3: Рендер PDF, раскладка, превью

**Files:**
- Create: `backend/app/rendering/fonts.py`, `elements.py`, `layout.py`, `pdf.py`, `preview.py`, `backend/fonts/` (TTF regular + bold, + LICENSE)
- Test: `backend/tests/rendering/test_layout.py`, `test_pdf.py`, `test_fonts.py`

**Interfaces:**
- Consumes: Task 2 (`TemplateDefinition`, `PageSettings`, `fill`, `to_pt`, ошибки).
- Produces `fonts.py`: `register_fonts() -> None` (идемпотентно), имена `FONT_REGULAR = "Main"`, `FONT_BOLD = "Main-Bold"`. Шрифт выбрать с проверкой глифов (кандидаты: DejaVu Sans, Noto Sans); визуально близкий к Arial/Helvetica из образцов предпочтительнее.
- Produces `layout.py`: `grid(tag_w_mm: float, tag_h_mm: float, page: PageSettings) -> tuple[int, int]` (cols, rows; `floor((210 - 2*margin + gap) / (w + gap))`, аналогично по высоте 297); при 0 → `LayoutError("ценник ... не помещается на A4 ...")`. `slots(count: int, tag_w_mm, tag_h_mm, page) -> list[Slot]`, `Slot = NamedTuple(page: int, x_mm: float, y_mm: float)` (y от верха).
- Produces `elements.py`: `draw_tag(c: Canvas, definition: TemplateDefinition, product: dict, assets: dict[str, bytes], x_pt: float, y_top_pt: float) -> None` — `saveState`, clip-путь по прямоугольнику ценника, фон, элементы по порядку, `restoreState`. Text: перенос по словам через `pdfmetrics.stringWidth`, `max_lines` с «…». QR: `reportlab.graphics.barcode.qr.QrCodeWidget`, цвет `barFillColor`, вписать в `size`. Image: `ImageReader(BytesIO(...))`. Rect: `roundRect` при `radius>0`, `setDash` при `dash`.
- Produces `pdf.py`: `render_pdf(definition: dict, items: list[tuple[dict, int]], page: dict, assets: dict[str, bytes]) -> bytes` (валидирует dict через Pydantic внутри; копии товара подряд; `cut_lines` → пунктир `#999999` 0.5pt вокруг каждого ценника; `copies < 1` или пустой items → `RenderError`); `render_tag_pdf(definition: dict, product: dict, assets: dict[str, bytes]) -> bytes` (страница размером с ценник).
- Produces `preview.py`: `render_tag_png(definition, product, assets, dpi: int = 150) -> bytes`; `render_page_png(definition, items, page, assets, page_number: int = 1, dpi: int = 100) -> bytes` (номер вне диапазона → `RenderError`).

- [ ] **Step 1: Тесты:**
  - `test_grid_basic`: `grid(60, 80, PageSettings()) == (3, 3)`; `grid(100, 80, PageSettings()) == (2, 3)`; `grid(250, 100, PageSettings())` → `LayoutError`.
  - `test_slots_paging`: `slots(10, 60, 80, PageSettings())` → `len == 10`, `slots[9].page == 1`, `slots[0] == Slot(0, 5, 5)`, `slots[1].x_mm == 65`.
  - `test_render_pdf_pages`: шаблон 60×80 с `{name}` + QR, items `[(p1, 7), (p2, 3)]` → `fitz.open(stream=pdf).page_count == 2`; текст страницы 0 содержит `"Samsung Galaxy S25 FE"`.
  - `test_render_money_text`: элемент `"{price_with_tariff|money}"` → извлечённый текст содержит `"414"` и `"996"` и `"₸"`.
  - `test_kazakh_text`: текст `"Барлық бөліп төлеу нұсқалары"` → извлекается из PDF без изменений (после нормализации NBSP→пробел).
  - `test_long_name_truncated`: `TextElement(width=20, max_lines=2)` с названием AirPods → извлечённый текст ценника заканчивается на `"…"` и содержит не более 2 строк этого элемента.
  - `test_empty_items` / `test_zero_copies` → `RenderError`.
  - `test_preview_png`: `render_tag_png(...)` начинается с `b"\x89PNG"`; `render_page_png(..., page_number=5)` при 1 странице → `RenderError`.
  - `test_fonts_cover_glyphs`: каждый символ `"қңұүөіғһәҚҢҰҮӨІҒҺӘ₸"` присутствует в cmap TTF (через `reportlab.pdfbase.ttfonts.TTFont(...).face.charToGlyph`).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Скачать шрифт в `backend/fonts/`, реализовать модули.
- [ ] **Step 4:** Run `uv run pytest tests/rendering -v` → PASS. Commit `feat: pdf rendering, A4 layout and png preview`.

### Task 4: Модели, миграция, сид (товары, пользователи, 3 шаблона, ассеты)

**Files:**
- Create: `backend/app/models.py`, `backend/alembic.ini`, `backend/alembic/env.py` (async), `backend/alembic/versions/0001_initial.py`, `backend/app/seed.py`, `backend/app/security.py`, `backend/seed_data/templates/{mini-qr,installment,promo}.json`, `backend/seed_data/assets/{icon-phone,icon-globe,icon-tradein}.png`
- Modify: `backend/entrypoint.sh` (миграции + сид), `backend/tests/conftest.py`
- Test: `backend/tests/test_seed.py`, `backend/tests/rendering/test_seed_templates.py`

**Interfaces:**
- Produces `models.py`: `Product` (поля spec; `to_render_dict() -> dict` в форме `products.json`), `Template(id: UUID, name: str unique, definition: dict JSONB, created_at, updated_at)`, `Asset(id: str PK slug, name, content_type, data: bytes, created_at)`, `User(id: int, username unique, password_hash, role: str)`.
- Produces `security.py`: `hash_password(p) -> str`, `verify_password(p, h) -> bool`, `create_token(user_id: int, role: str) -> str`, `decode_token(token) -> dict` (бросает `jwt.InvalidTokenError`).
- Produces `seed.py`: `async def seed(session: AsyncSession, settings: Settings) -> None` — upsert товаров по id; ассеты по id = имя файла без расширения; шаблоны вставляются, если нет шаблона с таким `name` (`name` берётся из поля `"name"` файла, `definition` — остальное); пользователи создаются, если нет. `main()` для `python -m app.seed`.
- Produces `tests/conftest.py`: фикстуры `session` (БД из `TEST_DATABASE_URL`, по умолчанию `postgresql+asyncpg://postgres:postgres@localhost:5432/pricetags_test`; `drop_all/create_all` на сессию тестов, транзакция-откат на тест), `client` (AsyncClient с override `get_session`), `editor_client`, `viewer_client` (залогинены, Task 5). Тесты с БД помечены `@pytest.mark.db`.

- [ ] **Step 1: Тесты:**
  - `test_seed_idempotent`: `seed()` дважды → `products == 3`, `templates == 3`, `users == 2`, ассеты ≥ 3.
  - `test_product_render_dict`: `to_render_dict()` Samsung == соответствующему объекту из `samples/products.json`.
  - `test_seed_templates_render`: для каждого JSON в `seed_data/templates` и каждого из 3 товаров `render_tag_pdf` отрабатывает без ошибок (ассеты из `seed_data/assets`).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Реализовать модели, миграцию (`alembic revision --autogenerate`, проверить руками), сид. Составить 3 шаблона по `samples/qr (19|21|23).pdf`: рендерить `render_tag_png` и сравнивать глазами с образцом (Read PNG), итерировать до похожести. Иконки — простые PNG (можно нарисовать Pillow-скриптом в `scripts/`, не коммитя Pillow в рантайм-зависимости → `uv add --dev pillow`).
- [ ] **Step 4:** Run `uv run pytest -v` (с поднятой `db` и созданной `pricetags_test`) → PASS. `docker compose up --build` → в логах сид прошёл. Commit `feat: models, migrations, seed data and sample templates`.

### Task 5: Авторизация

**Files:**
- Create: `backend/app/api/__init__.py`, `backend/app/api/auth.py`, `backend/app/deps.py`, `backend/app/repositories/users.py`, `backend/app/schemas.py` (API-схемы)
- Test: `backend/tests/api/test_auth.py`

**Interfaces:**
- Produces `deps.py`: `current_user(...) -> User` (401 без/с битым cookie), `require_editor(user=Depends(current_user)) -> User` (403 для viewer).
- Produces эндпоинты: `POST /api/auth/login {username, password}` → 200 `{username, role}` + Set-Cookie `access_token` (httpOnly, SameSite=Lax, Secure=`settings.cookie_secure`); неверный пароль → 401. `POST /api/auth/logout` → удаляет cookie. `GET /api/auth/me` → `{username, role}`.

- [ ] **Step 1: Тесты:** `test_login_ok` (cookie выставлен, `httponly` в заголовке), `test_login_wrong_password` → 401, `test_me_requires_auth` → 401, `test_me_after_login` → `role == "editor"`, `test_logout_clears_cookie`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** реализовать. **Step 4:** Run → PASS. Commit `feat: cookie JWT auth with roles`.

### Task 6: API товаров, шаблонов, ассетов, рендера (пул процессов)

**Files:**
- Create: `backend/app/executor.py`, `backend/app/api/{products,templates,assets,render}.py`, `backend/app/repositories/{products,templates,assets}.py`, `backend/app/services/{templates,render}.py`
- Modify: `backend/app/main.py` (роутеры, пул в lifespan, обработчик `RenderError` → 422 `{"detail": str}`), `backend/app/schemas.py`
- Test: `backend/tests/api/test_products.py`, `test_templates.py`, `test_assets.py`, `test_render.py`, `backend/tests/test_executor.py`

**Interfaces:**
- Produces `executor.py`: `start_pool(workers: int) -> None`, `shutdown_pool() -> None`, `async def run_cpu(fn: Callable[..., T], *args) -> T` (через `asyncio.get_running_loop().run_in_executor`); initializer пула вызывает `register_fonts()`.
- Produces `services/templates.py`: `validate_definition(definition: dict, session) -> TemplateDefinition` — Pydantic + проверка, что все `asset_ids()` есть в БД (иначе 422 с id) и все `placeholders()` резолвятся на первом товаре (иначе 422 с именем поля).
- Produces `services/render.py`: `async def render_pdf(session, template_id | definition, items, page) -> bytes`, `async def preview_tag(...) -> bytes`, `async def preview_page(...) -> bytes` — грузят данные, затем `run_cpu(...)`.
- Produces эндпоинты (как в spec, таблица API). Схемы: `TemplateIn {name: str, definition: dict}`, `TemplateOut {id, name, definition, updated_at}`, `PrintRequest {template_id: UUID, items: list[{product_id: str, copies: int >= 1}] (min 1), page: PageSettings = default}`, `PreviewRequest {template_id: UUID | None, template: dict | None (ровно одно из), product_id: str, dpi: int = 150 (72..300)}`, `PagePreviewRequest = PrintRequest + page_number: int = 1`. `POST /api/templates/import` — multipart `file` (JSON с `name` и полями definition). `GET /api/templates/{id}/export` — JSON-файл `Content-Disposition: attachment`. Неизвестный `product_id` → 404 с id.

- [ ] **Step 1: Тесты:**
  - `test_list_products` (viewer) → 3 товара; без логина → 401.
  - `test_template_crud`: editor создаёт → 201, читает, обновляет `name`, удаляет → 204; viewer `POST` → 403.
  - `test_template_invalid`: definition с `{prise}` → 422, `"prise"` в detail; с `asset_id: "nope"` → 422, `"nope"` в detail; дубликат name → 409.
  - `test_template_import_export`: импорт файла `seed_data/templates/mini-qr.json` с новым name → 201; export → тот же definition.
  - `test_asset_upload`: PNG upload → 201 c id; `GET /api/assets/{id}` → `image/png`; не-картинка → 415.
  - `test_render_pdf`: items `[{samsung, 20}]`, шаблон mini-qr → 200, `application/pdf`, `page_count >= 1`.
  - `test_render_pdf_validation`: `copies: 0` → 422; `items: []` → 422; неизвестный товар → 404; шаблон 250×100 мм (inline-созданный) → 422 с «A4».
  - `test_preview_inline`: inline черновик + product → `image/png`; одновременно `template_id` и `template` → 422.
  - `test_page_preview`: page_number=1 → PNG.
  - `test_run_cpu_not_blocking`: `asyncio.gather(run_cpu(time.sleep, 0.5), asyncio.sleep(0.1))` — `asyncio.sleep` завершается раньше 0.3 c (замер `loop.time()`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** реализовать. **Step 4:** Run `uv run pytest -v` → PASS, `ruff`/`mypy` чисто. Commit `feat: templates, assets and render API with process pool`.

### Task 7: Frontend — каркас, вход, шаблоны, печать, Docker

**Files:**
- Create: `frontend/` (`npm create vite@latest frontend -- --template react-ts`), `frontend/src/api.ts`, `frontend/src/types.ts`, `frontend/src/auth.tsx`, `frontend/src/pages/{Login,Templates,Print}.tsx`, `frontend/src/components/Layout.tsx`, `frontend/Dockerfile`, `frontend/nginx.conf.template`
- Modify: `frontend/vite.config.ts` (proxy `/api` → `http://localhost:8000`, Tailwind plugin), `docker-compose.yml` (сервис `web`, порт 8080, `API_UPSTREAM=http://api:8000`)

**Interfaces:**
- Produces `types.ts`: TS-типы, зеркалящие DSL (`TemplateDefinition`, `Element` union по `type`, `PageSettings`), `Product`, `TemplateOut`, `User`.
- Produces `api.ts`: `request<T>(path, init)` (`credentials: "include"`, ошибки → `ApiError{status, detail}`), функции `login`, `logout`, `me`, `listProducts`, `listTemplates`, `getTemplate`, `createTemplate`, `updateTemplate`, `deleteTemplate`, `importTemplate(file)`, `exportTemplateUrl(id)`, `listAssets`, `uploadAsset(file)`, `assetUrl(id)`, `renderPdf(req) -> Blob`, `previewTag(req) -> Blob`, `previewPage(req) -> Blob`.
- Produces `auth.tsx`: `AuthProvider`, `useAuth() -> {user, login, logout}`, `RequireAuth`.
- Страница **Печать**: выбор шаблона, таблица товаров с полем «копий», margin/gap/cut_lines, кнопка «Превью» (PNG листа, переключатель страниц) и «Скачать PDF»; ошибки 422 показываются текстом `detail`.

- [ ] **Step 1:** Каркас, Tailwind, роутинг (`/login`, `/templates`, `/templates/:id/edit`, `/print`).
- [ ] **Step 2:** Реализовать страницы. Проверка: `npm run build` без ошибок TS; `npm run dev` + локальный api — вход под editor, список из 3 шаблонов, печать 10 копий → превью листа и скачанный PDF на 2+ страницах.
- [ ] **Step 3:** Dockerfile (node:22-alpine build → nginx:alpine; `nginx.conf.template` с `listen ${PORT}`, `location /api/ { proxy_pass ${API_UPSTREAM}; }`, SPA fallback `try_files $uri /index.html`; `NGINX_ENVSUBST_FILTER` или default `PORT=8080`). `docker compose up --build` → http://localhost:8080 работает целиком.
- [ ] **Step 4:** Commit `feat: frontend scaffold, login, templates and print pages`.

### Task 8: Frontend — графический редактор с превью

**Files:**
- Create: `frontend/src/pages/Editor.tsx`, `frontend/src/editor/{Canvas,ElementNode,PropertiesPanel,LayersPanel,Toolbar,PreviewPane}.tsx`, `frontend/src/editor/defaults.ts`, `frontend/src/editor/units.ts`

**Interfaces:**
- Consumes: `types.ts`, `api.ts` (Task 7).
- Produces `units.ts`: `toPx(value: number, unit, scale) -> number`, `fromPx(px, unit, scale) -> number` (округление до 0.1).
- Produces `defaults.ts`: `newElement(type: Element["type"]) -> Element` (уникальный `id`).
- Поведение: Konva `Stage` масштаба `scale` px/мм (зум ±); элементы рисуются приблизительно (Text с подставленными данными выбранного товара — простая подстановка на клиенте без форматтеров, QR — заглушка-квадрат, image — `assetUrl`); drag → обновляет `x/y`; `Transformer` → `width/height` (для qr — `size`, для line — `x2/y2` через концы); клип по Stage-группе. Панель свойств редактирует все поля выбранного элемента + `unit`, `size`, `background`, `name`. Слои: вверх/вниз/удалить/дублировать. Выбор товара для подстановки. `PreviewPane`: debounce 400 мс → `previewTag({template: draft, product_id})` → `<img>`; ошибки 422 — текстом. «Сохранить» → `updateTemplate`/`createTemplate`; viewer видит редактор только на чтение (без drag и кнопки сохранения). Смена `unit` пересчитывает координаты, чтобы ценник не менял физический размер.
- [ ] **Step 1:** Реализовать. Проверка: открыть шаблон `installment`, перетащить QR → превью справа обновилось и совпадает; сменить mm→cm — визуально ничего не сдвинулось; сохранить, перезагрузить — позиция сохранилась; `npm run build` чисто.
- [ ] **Step 2:** Commit `feat: drag-and-drop template editor with live preview`.

### Task 9: CI, README, Railway

**Files:**
- Create: `.github/workflows/ci.yml`, `backend/railway.toml`, `frontend/railway.toml`, `README.md` (переписать: задание кратко сохранить ссылкой на upstream)
- Modify: `.env.example`

- [ ] **Step 1:** CI: job `backend` (service postgres:17, `uv sync`, `ruff check`, `ruff format --check`, `mypy app`, `pytest`), job `frontend` (`npm ci`, `npm run build`).
- [ ] **Step 2:** README: что это, архитектура (схема контейнеров), запуск `cp .env.example .env && docker compose up --build`, URL, демо-учётки, формат шаблона (таблица элементов и плейсхолдеров/форматтеров), API (ссылка на `/api/docs`), тесты, деплой на Railway, решения и компромиссы (почему пул процессов, а не очередь; почему превью = PDF).
- [ ] **Step 3:** Railway: `railway.toml` с `builder = "DOCKERFILE"`; сервисы `api` (root `backend`, env из `.env.example`, `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `COOKIE_SECURE=true`) и `web` (root `frontend`, `API_UPSTREAM=http://api.railway.internal:8000`… порт api зафиксировать `PORT=8000`), Postgres-плагин. Деплой делает пользователь в дашборде по инструкции из README; проверить публичный URL: вход → печать → PDF.
- [ ] **Step 4:** Push, CI зелёный. Commit `docs: readme, ci and railway config`.
