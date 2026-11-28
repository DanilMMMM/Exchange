# ApexTrade — Криптовалютная торговая платформа (Spot & Perpetual Futures)

Профессиональная полнофункциональная веб-платформа симуляции биржевых торгов на реальных потоковых рыночных котировках **Bybit v5 Public API** с чистой архитектурой (**.NET 8 Clean Architecture + PostgreSQL + SignalR**) и современным терминалом (**React 18 + TypeScript + Tailwind CSS + TradingView Lightweight Charts**).

---

## Архитектура проекта

### 1. Backend (`backend/CryptoExchange.sln` — C# / .NET 8)
Решение спроектировано по канонам **Clean / Layered Architecture** и полностью готово к запуску в **Visual Studio 2022** или через `.NET CLI`:
- **`Exchange.Domain`** — доменные сущности (`User`, `Asset`, `TradingPair`, `Wallet`, `CryptoAddress`, `Order`, `Trade`, `FuturesPosition`, `Transfer`, `RefreshToken`, `FavoritePair`), перечисления и точная финансовая математика на типе `decimal`.
- **`Exchange.Application`** — интерфейсы бизнес-сервисов, контракты DTO, монада `Result<T>`.
- **`Exchange.Infrastructure`** — контекст `AppDbContext` (EF Core + Npgsql со строгим `snake_case` Fluent API маппингом 1-в-1 к SQL-схеме без авто-миграций), сервисы торговли, профилей и безопасности (`TotpHelper` RFC 6238 2FA, `ValidationHelper`), потокобезопасный `PriceCache` и фоновые движки:
  - `BybitWebSocketService` — предварительный прогрев тикеров через REST + живой поток `wss://stream.bybit.com/v5/public/spot` (тикеры, стакан `orderbook.50`, лента сделок `publicTrade`), пинг каждые 20 сек и экспоненциальный реконнект.
  - `MatchingEngineService` — фоновое исполнение лимитных ордеров (Spot и Futures) в ACID-транзакциях PostgreSQL с блокировкой строк `FOR UPDATE`.
  - `LiquidationEngineService` — фоновый риск-движок изолированной маржи: автоматическая ликвидация при касании `LiquidationPrice` и закрытие по `Take Profit / Stop Loss` с оптимистической блокировкой (`version`).
- **`Exchange.API`** — REST-контроллеры, SignalR-хаб (`/hubs/exchange`), JWT Bearer + Refresh Token аутентификация, `JsonStringEnumConverter`, Swagger с поддержкой `Authorize`, глобальный `GlobalExceptionMiddleware`.
- **`Exchange.Tests`** — **35 модульных тестов xUnit** (ликвидация Long/Short, PnL, ROE %, комиссии, блокировка/возврат балансов, TOTP 2FA, валидация TP/SL и уникальность крипто-адресов).

### 2. Frontend (`frontend/` — React 18 + TypeScript + Vite)
- **Торговый терминал (Спот и Бессрочные Фьючерсы до 50x)**:
  - График **TradingView Lightweight Charts** со свечами, объёмами, индикаторами `EMA20 / SMA50`, живой легендой `OHLCV` и инструментами технического анализа (горизонтальные ценовые уровни и сетка Фибоначчи с прямым перетаскиванием мышью прямо по графику).
  - Живой **Стакан ордеров (Order Book)** с переключателями режимов, динамической группировкой шага цены и индикатором соотношения покупателей/продавцов + **Лента рыночных сделок**.
  - Панель выставления заявок (**Рыночные и Лимитные**, покупка/продажа, Long/Short, выбор плеча `1x–50x`, быстрый перевод `Спот ⇄ Фьючерсы` в один клик, предрасчёт маржи, ликвидации, комиссий и ожидаемого `TP/SL PnL`).
  - Нижняя панель управления: открытые позиции (с частичным и полным закрытием, редактированием TP/SL), открытые лимитные ордера, история позиций, ордеров и сделок.
- **Профиль и безопасность**: UID трейдера, расчёт `VIP`-уровня от 30-дневного объёма, смена логина/почты, смена пароля с проверкой BCrypt и **двухфакторная аутентификация (2FA Google Authenticator с QR-кодом)**.
- **Рынки**: 25+ криптовалютных пар к USDT, карточки лидеров роста/объёма, избранные пары (синхронизируются с БД), сортировка и поиск.
- **Кошелёк**: раздельные счета Spot и Futures, генерация мультисетевых крипто-адресов (`BTC`, `ERC20`, `TRC20`, `SOL`, `TON` и др.) с QR-кодом, внутренние переводы другим пользователям по адресу в ACID-транзакции и пополнение демо-счёта (`+10 000 USDT`).
- **Аналитика портфеля**: интерактивный SVG-график кривой доходности (`Equity Curve`), кольцевая диаграмма распределения активов, `Win Rate %`, лучший/худший трейд и экспорт истории сделок в **CSV**.

---

## Быстрый запуск проекта

### Шаг 1. Инициализация базы данных PostgreSQL
1. Откройте **pgAdmin 4** или **DBeaver** и создайте базу данных:
   ```sql
   CREATE DATABASE crypto_exchange_db;
   ```
2. Откройте скрипт `database/init_db.sql` и выполните его целиком (создаст все 11 таблиц, индексы, ограничения и заполнит 26 активов и 25 торговых пар к USDT).
3. Проверьте параметры подключения в `backend/Exchange.API/appsettings.json`:
   `Host=localhost;Port=5432;Database=crypto_exchange_db;Username=postgres;Password=123`

### Шаг 2. Запуск Backend (.NET 8)
- **Через Visual Studio:** откройте `backend/CryptoExchange.sln`, выберите `Exchange.API` стартовым проектом и нажмите `F5` (профиль `http` — порт `5000`).
- **Или двойным кликом:** запустите `1_run_backend.bat`.
- **Или через терминал:**
  ```powershell
  cd backend/Exchange.API
  dotnet run --launch-profile http
  ```
  Swagger UI доступен по адресу: `http://localhost:5000/swagger`

### Шаг 3. Запуск Frontend (React + Vite)
- **Двойным кликом:** запустите `2_run_frontend.bat`.
- **Или через терминал:**
  ```powershell
  cd frontend
  npm install
  npm run dev
  ```
  Откройте в браузере: `http://localhost:5173`
