# Конструктор ценников

Сервис создаёт ценники по настраиваемым шаблонам и собирает PDF для печати на листах A4.
Шаблоны хранятся как данные (JSON в Postgres), поэтому новый дизайн ценника добавляется без изменения кода:
его можно загрузить файлом, создать через API или нарисовать в графическом редакторе.

> Исходное задание: [zfazylz/price-tag-generator-winter-camp-2026](https://github.com/zfazylz/price-tag-generator-winter-camp-2026).
> Образцы ценников лежат в [`samples/`](samples/), а по ним сделаны три шаблона-примера.

## Что умеет

| Требование | Как сделано |
|---|---|
| Произвольное количество шаблонов без изменения кода | Шаблон — это JSON-документ (DSL ниже). CRUD через API, импорт и экспорт JSON-файлом, графический редактор |
| Размер в см или мм, расположение текста, цен, характеристик, QR | `unit: "mm" \| "cm"`, у каждого элемента свои координаты и размеры; плейсхолдеры `{price_with_tariff\|money}`, `{tariff.internet_gb}` и т. п. |
| PDF для любого числа товаров и копий с переносом на следующие листы | Ценники раскладываются сеткой на A4; поля, отступы и линии реза настраиваются |
| Хранение товаров | Postgres; при старте товары загружаются из `samples/products.json` |
| Docker Compose, примеры, инструкция, тесты | `docker compose up`, 3 шаблона и иконки в `backend/seed_data/`, 70+ тестов pytest, CI |
| **Бонус:** графический редактор | React + Konva: перетаскивание, изменение размера, слои, панель свойств, загрузка картинок |
| **Бонус:** предпросмотр без скачивания | Превью ценника в редакторе и превью листа A4 на странице печати |
| **Бонус:** деплой со входом | Вход по логину; роли editor и viewer; конфигурация для Railway |

## Быстрый старт

```bash
cp .env.example .env        # необязательно: значения по умолчанию подходят для локального запуска
docker compose up --build
```

- Приложение: http://localhost:8080
- Документация API (Swagger): http://localhost:8080/api/docs
- API напрямую: http://localhost:8001

Демо-учётки (задаются в `.env`):

| Логин | Пароль | Роль |
|---|---|---|
| `admin` | `admin` | editor: создаёт, редактирует и удаляет шаблоны |
| `viewer` | `viewer` | viewer: смотрит шаблоны, делает превью и печатает |

При первом запуске контейнер `api` сам применяет миграции Alembic и загружает примеры: 3 товара, 3 шаблона и иконки.

## Архитектура

```
 Браузер ──▶ web (nginx)
              ├─ /        → собранный React (SPA)
              └─ /api/*   → api (FastAPI + uvicorn)
                              ├─ async: роутеры → сервисы → SQLAlchemy → db (Postgres)
                              └─ ProcessPoolExecutor: рендер PDF/PNG (reportlab + PyMuPDF)
```

| Контейнер | Что внутри |
|---|---|
| `web` | nginx отдаёт фронтенд и проксирует `/api`. Фронт и API живут на одном домене, поэтому cookie авторизации работает без CORS |
| `api` | FastAPI, Python 3.13, uv. Слои: `api/` (HTTP) → `services/` (логика) → `repositories/` (интерфейсы хранилища) → Postgres |
| `db` | Postgres 17: товары, шаблоны (JSONB), картинки (bytea), пользователи |

Ключевые решения:

- **Слой репозиториев за интерфейсами.** `app/repositories/__init__.py` описывает интерфейсы
  (`typing.Protocol`): `ProductRepository`, `TemplateRepository`, `AssetRepository`, `UserRepository`.
  Сервисы и роутеры работают только с ними и с доменными объектами из `app/domain.py`.
  SQLAlchemy импортируется лишь в `repositories/postgres.py`, `models.py`, `db.py` и в точке сборки `deps.get_repositories`.
  Вторая реализация, `repositories/memory.py`, проходит тот же контрактный тест (`tests/repositories/test_contract.py`).
  Это доказывает, что выше слоя репозиториев нет зависимости от Postgres.
  Чтобы перейти на MongoDB, достаточно написать `repositories/mongo.py`, который проходит этот контракт, и поменять одну строку в `deps.py`.
  Сервисы, роутеры и рендер при этом не меняются.
- **Рендер не блокирует event loop.** Генерация PDF нагружает CPU и держит GIL, поэтому `app/rendering` содержит
  только чистые синхронные функции без БД и HTTP. API асинхронно загружает данные, а рендер запускает через
  `run_in_executor` в пуле процессов (`app/executor.py`). Отдельная очередь (Redis или RabbitMQ) здесь избыточна:
  лист из сотен ценников рендерится за секунды, и пользователь ждёт результат синхронно.
  Если понадобится печать тысяч листов пачками, тот же `app/rendering` можно вынести в воркер очереди
  без изменений в коде рендера.
- **Превью = PDF.** Картинка превью растеризуется (PyMuPDF) из того же PDF, который уходит на печать,
  поэтому превью и печать не расходятся. Холст редактора показывает приблизительный вид для перетаскивания,
  а точный результат виден рядом.
- **Валидация шаблона.** Pydantic проверяет структуру (discriminated union по `type`, цвета, размеры,
  уникальные id, неизвестные поля запрещены). Дополнительно проверяется, что все плейсхолдеры существуют
  и все картинки загружены. Опечатка вроде `{prise}` даёт 422 с именем поля, а не пустую цену на бумаге.
- **Шрифт.** В образ встроен Noto Sans (OFL): в нём есть казахские буквы (қ ң ұ ү ө і ғ һ ә) и знак ₸.

## Формат шаблона

```json
{
  "name": "Витрина 60×40",
  "unit": "mm",
  "size": { "width": 60, "height": 40 },
  "background": "#FFFFFF",
  "elements": [
    { "id": "title", "type": "text", "x": 3, "y": 3, "width": 54, "height": 8,
      "text": "{name}", "font_size": 9, "bold": true, "align": "center", "max_lines": 2 },
    { "id": "price", "type": "text", "x": 3, "y": 14, "width": 30, "height": 10,
      "text": "{price_with_tariff|money}", "font_size": 16, "bold": true, "color": "#882FCE" },
    { "id": "qr", "type": "qr", "x": 38, "y": 14, "size": 20, "data": "{qr_data}" }
  ]
}
```

- Координаты и размеры элементов задаются в `unit` (`mm` или `cm`), начало координат — левый верхний угол
  ценника. `font_size`, `stroke_width` и `dash` задаются в пунктах (pt).
- Порядок в `elements` определяет порядок слоёв. Всё, что выходит за границу ценника, обрезается.

| `type` | Поля (кроме `id`, `x`, `y`) |
|---|---|
| `text` | `width`, `height`, `text`, `font_size`, `bold`, `color`, `align` (left/center/right), `valign` (top/middle/bottom), `max_lines`, `line_height`. Перенос по словам; лишние строки обрезаются с «…» |
| `rect` | `width`, `height`, `fill`, `stroke`, `stroke_width`, `radius`, `dash` |
| `ellipse` | `width`, `height`, `fill`, `stroke`, `stroke_width` |
| `line` | `x2`, `y2`, `stroke`, `stroke_width`, `dash` |
| `qr` | `size`, `data` (по умолчанию `{qr_data}`), `color`, `background` |
| `image` | `width`, `height`, `asset_id` (PNG или JPEG, загружаются через `/api/assets`) |

Плейсхолдеры — это пути в данных товара с необязательным форматтером:
`{name}`, `{installment.months}`, `{tariff.internet_gb}`, `{price_without_tariff|money}` → `414 990 ₸`,
`{installment.monthly_payment|int}` → `69 166`, `{name|upper}`. `{{` и `}}` выводят фигурные скобки.

Примеры: [`backend/seed_data/templates/`](backend/seed_data/templates/). Шаблон `promo.json` задан в сантиметрах.

## API (кратко)

Полная схема доступна в Swagger: `/api/docs`.

| Метод и путь | Назначение |
|---|---|
| `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` | Вход (JWT в httpOnly cookie) |
| `GET /api/products` | Товары |
| `GET/POST /api/templates` · `GET/PUT/DELETE /api/templates/{id}` | Шаблоны (запись только для editor) |
| `POST /api/templates/import` · `GET /api/templates/{id}/export` | Загрузка и выгрузка JSON-файлом |
| `GET/POST /api/assets` · `GET /api/assets/{id}` | Картинки для шаблонов |
| `POST /api/render/pdf` | PDF на A4: `{template_id, items: [{product_id, copies}], page: {margin, gap, cut_lines}}`; заголовок `X-Page-Count` |
| `POST /api/render/page-preview` | PNG одного листа (`page_number`) |
| `POST /api/render/preview` | PNG одного ценника из сохранённого шаблона или несохранённого черновика |

Пример печати:

```bash
curl -c c.txt -H 'Content-Type: application/json' -d '{"username":"admin","password":"admin"}' \
  http://localhost:8080/api/auth/login
curl -b c.txt http://localhost:8080/api/templates          # взять id шаблона
curl -b c.txt -H 'Content-Type: application/json' -o tags.pdf \
  -d '{"template_id":"<id>","items":[{"product_id":"samsung-galaxy-s25-fe-128-white","copies":12}]}' \
  http://localhost:8080/api/render/pdf
```

## Разработка и тесты

```bash
docker compose up -d db            # Postgres; база pricetags_test создаётся автоматически
cd backend
uv sync
uv run pytest                      # unit-тесты рендера и раскладки + API-тесты на реальном Postgres
uv run ruff check . && uv run mypy app
uv run uvicorn app.main:app --reload    # API на :8000 (нужен DATABASE_URL на localhost)

cd ../frontend
npm install
VITE_API_PROXY=http://localhost:8000 npm run dev
```

Что покрыто тестами: перевод единиц, форматтеры и плейсхолдеры, валидация DSL, расчёт сетки и перенос на листы,
рендер (число страниц, извлечение текста из PDF, в том числе казахского, обрезка длинных названий,
превью рисует только запрошенный лист, одинаковые QR встраиваются в PDF один раз),
все три шаблона-примера на всех товарах, авторизация и роли, CRUD и импорт/экспорт шаблонов, загрузка картинок,
ошибки (ценник больше A4, 0 копий, неизвестный товар или плейсхолдер), а также то, что рендер не блокирует
event loop. CI запускает ruff, mypy, pytest, сборку фронта и `docker compose build`.

## Деплой на Render (основной)

На Render приложение работает как **один контейнер**: FastAPI отдаёт и API, и собранный фронт.
Образ собирается из [`Dockerfile.render`](Dockerfile.render), а [`render.yaml`](render.yaml) описывает весь стенд.
Почему не три контейнера, как локально: бесплатный сервис Render не принимает запросы по внутренней сети,
поэтому nginx не смог бы проксировать к API. Один контейнер к тому же «просыпается» один раз, а не два.

1. Зайдите на [render.com](https://render.com) через GitHub.
2. **New → Blueprint**, выберите этот репозиторий. Render прочитает `render.yaml` и создаст:
   - Postgres `pricetags-db` (free);
   - веб-сервис `price-tag-generator` (free, Docker).
3. Render попросит задать `ADMIN_PASSWORD` и `VIEWER_PASSWORD`. Остальное подставится само:
   - `DATABASE_URL` берётся из базы;
   - `JWT_SECRET` генерируется;
   - `COOKIE_SECURE=true`.
4. Дождитесь деплоя (первая сборка занимает 5–10 минут) и откройте `https://<имя-сервиса>.onrender.com`.

Миграции и демо-данные применяются при каждом старте автоматически.

Ограничения бесплатного тарифа:
- **Сон.** Сервис засыпает после 15 минут без запросов, первый запрос будит его примерно за минуту.
  Перед показом откройте сайт заранее.
- **Ресурсы.** 512 МБ памяти и 0,1 CPU, поэтому рендер идёт в одном процессе (`RENDER_WORKERS=1`).
  Измерено: контейнер занимает около 150 МБ после рендера.
- **База.** Бесплатная база живёт 30 дней.

## Деплой на Railway (альтернатива)

1. Создайте проект и добавьте плагин **PostgreSQL**.
2. Сервис **api** из этого репозитория:
   - Settings → Root Directory: `/`, Config file: `/backend/railway.toml`.
   - Переменные: `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `PORT=8000`, `HOST=::`, `COOKIE_SECURE=true`,
     `JWT_SECRET=<длинная случайная строка>`, `ADMIN_PASSWORD=…`, `VIEWER_PASSWORD=…`.
3. Сервис **web** из этого же репозитория:
   - Root Directory: `/frontend`.
   - Переменная `API_UPSTREAM=http://${{api.RAILWAY_PRIVATE_DOMAIN}}:8000`.
   - Settings → Networking → Generate Domain.
4. Откройте домен `web` и войдите под editor-учёткой.

Наружу открыт только `web`; `api` и Postgres доступны лишь по приватной сети Railway.

Если `COOKIE_SECURE=true`, API откажется стартовать без `JWT_SECRET` длиной от 32 символов. Пароли демо-учёток
берутся из переменных окружения при каждом старте, поэтому смена `ADMIN_PASSWORD` применяется после перезапуска.

## Структура

```
backend/
  app/rendering/   DSL шаблона, плейсхолдеры, раскладка A4, отрисовка элементов, PDF, PNG-превью (без БД)
  app/api/         HTTP-роутеры        app/services/  логика (валидация шаблонов, подготовка рендера)
  app/repositories/ интерфейсы + postgres.py / memory.py   app/domain.py  доменные объекты
  app/executor.py  пул процессов       app/seed.py    загрузка примеров
  alembic/         миграции            seed_data/     шаблоны-примеры и иконки
  fonts/           Noto Sans (OFL)     tests/         pytest
frontend/src/
  pages/           Вход, Шаблоны, Печать, Редактор
  editor/          Konva-холст, панели слоёв и свойств, точное превью
docs/superpowers/  дизайн и план реализации
```
