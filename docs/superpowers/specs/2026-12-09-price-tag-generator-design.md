# Конструктор ценников — дизайн

Дата: 2026-12-09 · Дедлайн: сегодня (~5 ч на всё)

## Зачем
Тестовое задание на стажировку Kcell. Сеть магазинов печатает ценники на A4: маркетинг делает дизайн (шаблон), магазин выбирает товары и печатает. Сервис должен закрыть **все** требования и **все** бонусы из README и быть защищаемым на дефенсе.

## Цели
- Шаблоны — данные, не код: загрузка/создание/редактирование без изменения кода, любое количество.
- Размеры в `mm` или `cm`; настраиваемое положение текста, цен, характеристик, QR.
- PDF на A4 для любого числа товаров × экземпляров, перенос на следующие листы.
- Docker Compose, примеры данных и шаблонов (3 шаблона по `samples/*.pdf`), README, тесты.
- Бонусы: drag-and-drop редактор, превью без скачивания PDF, деплой на Railway со входом.

## Не цели
- CRUD товаров (только чтение; данные сидятся из `samples/products.json`).
- Очередь/воркер (Redis, RabbitMQ) — осознанно отказались, аргумент избыточности — на дефенсе.
- Разные шаблоны на одном листе, поворот элементов, регистрация пользователей, i18n интерфейса.

## Анти-цели (провал, даже если «работает»)
- Превью не совпадает с PDF.
- Казахские буквы (қ ң ұ ү ө і ғ һ ә) или ₸ рендерятся квадратами.
- Рендер PDF блокирует event loop.

## Подходы (рассмотрены)
- **Рендер:** reportlab (выбран: точные мм, clipping, скругления, встроенный QR, легко ложится на модель «элемент = координаты», которую двигает редактор) vs HTML+WeasyPrint (сложнее точно позиционировать и синхронизировать с canvas-редактором).
- **CPU-нагрузка рендера:** (A) `ProcessPoolExecutor` внутри API — **выбран пользователем**; (B) Redis + arq воркер; (C) RabbitMQ / event-driven — избыточно.
- **Фронт:** (A) React + TS + Vite + react-konva — **выбран пользователем**; (B) ванильный JS от FastAPI.
- **Хранение:** всё в Postgres — **решение пользователя**.
- **Деплой:** Railway, все сервисы, включая фронт — **решение пользователя** (Vercel отвергнут: cross-domain cookie).

## Стек
Backend: Python 3.13, uv, FastAPI, uvicorn, SQLAlchemy 2.0 async + asyncpg, Alembic, Pydantic v2 + pydantic-settings, reportlab, PyMuPDF (PDF→PNG для превью), PyJWT, pwdlib[bcrypt]. Качество: ruff, mypy, pytest + pytest-asyncio + httpx.
Frontend: React + TypeScript + Vite, react-konva, react-router, TanStack Query, Tailwind.
Infra: Docker Compose (`db`, `api`, `web`), Postgres 17, nginx во `web`, GitHub Actions (lint + tests), Railway.

## Структура репозитория
```
backend/            uv-проект
  app/
    main.py config.py db.py deps.py
    api/            роутеры: auth, products, templates, assets, render, health
    models/         SQLAlchemy
    schemas/        Pydantic (включая DSL шаблона)
    repositories/   доступ к БД
    services/       бизнес-логика
    rendering/      units, fonts, placeholders, elements, layout, pdf, preview  (чистый sync-код, без БД)
    seed/           загрузка примеров
  alembic/
  fonts/            шрифты с кириллицей+казахским+₸
  seed_data/        templates/*.json, assets/*.png
  tests/
  Dockerfile
frontend/           Vite-проект, Dockerfile (build → nginx), nginx.conf.template
samples/            как в исходном репо
docker-compose.yml  README.md  .env.example  .github/workflows/ci.yml
```

## DSL шаблона (JSON, хранится в `templates.definition` JSONB, валидируется Pydantic)
```json
{
  "unit": "mm",
  "size": {"width": 100, "height": 80},
  "background": "#FFFFFF",
  "elements": [
    {"id": "title", "type": "text", "x": 2, "y": 2, "width": 96, "height": 6,
     "text": "{name}", "font_size": 9, "bold": false, "color": "#222222",
     "align": "center", "valign": "top", "max_lines": 2, "line_height": 1.2},
    {"id": "banner", "type": "rect", "x": 22, "y": 9, "width": 56, "height": 12,
     "fill": "#8A2BE2", "stroke": null, "stroke_width": 0, "radius": 1.5, "dash": null},
    {"id": "dot", "type": "ellipse", "x": 10, "y": 10, "width": 5, "height": 5, "fill": "#6B2C91"},
    {"id": "sep", "type": "line", "x": 0, "y": 30, "x2": 100, "y2": 30, "stroke": "#CCC", "stroke_width": 0.2},
    {"id": "qr", "type": "qr", "x": 70, "y": 40, "size": 20, "data": "{qr_data}", "color": "#000000"},
    {"id": "icon", "type": "image", "x": 5, "y": 32, "width": 4, "height": 4, "asset_id": "<uuid>"}
  ]
}
```
- `unit`: `mm` | `cm` — все координаты и размеры элементов в этой единице; внутри переводятся в pt. `font_size`, `stroke_width` — в pt.
- Начало координат — левый верхний угол ценника (как в редакторе); в reportlab переводится.
- Порядок в `elements` = порядок слоёв. Всё обрезается по границе ценника (clip) — образцы (21) и (23) рисуют телефон за край.
- Плейсхолдеры `{path}` по вложенным полям товара: `{name}`, `{installment.months}`, `{tariff.internet_gb}`. Форматтеры через `|`: `money` (`414990` → `414 990 ₸`, валюта из `currency`), `int` (разделители разрядов). Неизвестное поле → ошибка валидации при рендере (422), а не пустота.
- Текст: перенос по словам в `width`, обрезка по `max_lines` с «…».
- Валидация: дискриминированный union по `type`; положительные размеры; цвета `#RRGGBB`; `id` элементов уникальны.

## Раскладка на A4
- A4 portrait 210×297 мм. Параметры запроса: `margin` (по умолч. 5 мм), `gap` (0), `cut_lines` (true — пунктирная рамка вокруг каждого ценника, как в образцах).
- Колонки/строки = `floor((W − 2·margin + gap) / (w + gap))`; сетка от левого верхнего угла; ценники идут построчно, экземпляры товара подряд; не влезло — следующий лист.
- Ценник больше листа → 422 с понятной ошибкой.
- Один шаблон на запрос печати.

## Рендер и неблокирующий event loop
- `rendering/` — чистые sync-функции: `render_pdf(template: dict, products: list[dict], items, page, assets: dict[id, bytes]) -> bytes` и `render_preview_png(...) -> bytes` (рендерит PDF одного ценника → PyMuPDF → PNG, dpi параметр). Превью **всегда** через тот же PDF-рендер — гарантия совпадения.
- API загружает из БД всё нужное асинхронно, затем вызывает рендер через `loop.run_in_executor(process_pool, ...)`. Пул создаётся в lifespan, размер из конфига. Аргументы — только picklable (dict/bytes).
- Шрифты регистрируются в reportlab при импорте модуля в процессе-воркере пула.

## API (`/api`)
| Метод | Путь | Роль |
|---|---|---|
| POST | /auth/login, /auth/logout; GET /auth/me | — / любой |
| GET | /products, /products/{id} | viewer |
| GET | /templates, /templates/{id} | viewer |
| POST/PUT/DELETE | /templates, /templates/{id} | editor |
| POST | /templates/import (upload JSON-файла) | editor |
| GET | /templates/{id}/export | viewer |
| GET | /assets, /assets/{id} (байты картинки) | viewer |
| POST | /assets (upload PNG/JPEG) | editor |
| POST | /render/preview → `image/png` (тело: `template_id` **или** inline `template` черновик, `product_id`, `dpi`) | viewer |
| POST | /render/pdf → `application/pdf` (тело: `template_id`, `items: [{product_id, copies}]`, `page`) | viewer |
| POST | /render/pdf/preview → `image/png` первой (или N-й) страницы листа | viewer |
| GET | /health | — |

Роли: `editor` ⊃ `viewer`.

## Данные (Postgres)
- `products`: id (text PK), name, currency, price_without_tariff, price_with_tariff, installment_monthly_payment, installment_months, tariff_minutes_to_other_networks, tariff_internet_gb, qr_data. В рендер отдаётся вложенный dict в форме `products.json`.
- `templates`: id uuid, name (unique), definition jsonb, created_at, updated_at.
- `assets`: id uuid, name, content_type, data bytea, created_at.
- `users`: id, username unique, password_hash, role.
- Миграции Alembic. `python -m app.seed` идемпотентен: товары из `samples/products.json`, 3 шаблона + ассеты из `seed_data/`, пользователи из env (`ADMIN_USERNAME/ADMIN_PASSWORD` → editor, `VIEWER_USERNAME/VIEWER_PASSWORD` → viewer).

## Авторизация
JWT (HS256, секрет из env) в httpOnly cookie, `SameSite=Lax`, `Secure` в проде. Пароли — bcrypt через pwdlib. Регистрации нет.

## Шаблоны-примеры (по `samples/`)
1. **mini-qr** (~40×40 мм): название жирным по центру + фиолетовый QR.
2. **installment** (~100×80 мм): название; фиолетовая плашка «69 166 x 6» + «ай/мес»; блок «120мин + 30 ГБ» с иконками и двуязычными подписями; две карточки цен (Тарифпен/С тарифом, Тарифсіз/Без тарифа); чипы «Trade-In» и «0 - 0 - {installment.months}»; рамка телефона (rect со скруглением и толстой обводкой) с QR и текстами, обрезанная краем.
3. **promo** (~70×100 мм): название; цветные круги; рамка «+ смартфон тариф»; «В КОМПЛЕКТЕ ДЕШЕВЛЕ»; «KCELL»; большой салатовый круг, телефон с фиолетовым QR, обрезан краем.
Размеры подбираются визуально по образцам; иконки — простые PNG в `seed_data/assets`.

## Фронтенд
- Страницы: **Вход**; **Шаблоны** (список, создать, импорт/экспорт JSON, удалить); **Редактор**; **Печать** (выбор шаблона, товары × копии, параметры листа, превью листа, скачать PDF).
- Редактор: Konva-canvas в масштабе мм→px, перетаскивание и ресайз (Transformer), выбор элемента, панель свойств (все поля DSL), добавление/удаление/порядок слоёв, выбор товара для подстановки, кнопка «Сохранить». Рядом — **точное превью** (PNG от `/render/preview` с inline-черновиком, debounce ~400 мс). Canvas показывает приблизительный вид (текст с подставленными данными, прямоугольник-заглушка для QR), истина — превью.
- Для viewer редактор только на чтение.

## Инфраструктура
- `docker compose up --build` поднимает `db` (healthcheck), `api` (entrypoint: `alembic upgrade head` → seed → uvicorn), `web` (nginx: статика + прокси `/api` → `api`). Открыть http://localhost:8080.
- Dockerfile backend — на образе uv, `uv sync --frozen`, non-root.
- Railway: 3 сервиса из одного GitHub-репо (root dirs `backend/`, `frontend/`) + Postgres-плагин. `DATABASE_URL` Railway (`postgresql://`) нормализуется в `postgresql+asyncpg://`. nginx берёт upstream из env через `envsubst` (`API_UPSTREAM`), слушает `$PORT`.
- CI: GitHub Actions — ruff, mypy, pytest (с сервисом postgres), сборка фронта.

## Тесты
- Unit: перевод единиц, форматтеры и плейсхолдеры, валидация DSL, расчёт сетки и пагинации (напр. 10 ценников по 9 на лист → 2 страницы).
- Рендер: PDF открывается PyMuPDF, верное число страниц, текст содержит название и «414 996», казахский текст извлекается без потерь.
- API: login/роли (viewer получает 403 на запись шаблона), CRUD шаблонов, `/render/pdf` возвращает PDF, `/render/preview` возвращает PNG. Против Postgres (в compose / сервис в CI).

## Оставлено исполнителю
Точные координаты элементов примеров, выбор конкретного шрифта (проверить наличие казахских глифов и ₸ — напр. Noto Sans / DejaVu Sans), вид UI, детали Tailwind, генерация TS-типов из OpenAPI или ручные типы.

## Репозиторий
Работаем в склонированном `price-tag-generator-winter-camp-2026`: `origin` переименовать в `upstream`, создать собственный репозиторий на GitHub и сделать его `origin`.
