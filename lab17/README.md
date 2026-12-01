# Лабораторная работа №17. CLI-приложение

Голубович Алиса, группа 478, вариант 4.

Цель работы — разобрать аргументы и флаги командной строки, провести диалог с пользователем и собрать CLI с несколькими командами.

Готовый бинарник для Windows x64 находится в `dist/my-cli.exe`. Для запуска исходников установите зависимости командой `npm ci`. Команды ниже выполнены из папки работы в PowerShell. Можно использовать `npm link`, чтобы вместо `node bin/my-cli.js` запускать `my-cli`.

### 1. Позиционные аргументы

```powershell
node basic.js
node basic.js greet Иван
node basic.js info
node basic.js unknown
$LASTEXITCODE
```

### 2. Флаги и опции

```powershell
node bin/my-cli.js --help
node bin/my-cli.js generate --help
node bin/my-cli.js generate -t pdf -o report.pdf --verbose
node bin/my-cli.js generate --type html --dry-run
node bin/my-cli.js generate --type unknown
node bin/my-cli.js --version
```

По умолчанию `generate` создаёт HTML. Команда `convert samples/example.json -t csv` сохраняет данные JSON в CSV. Для перезаписи добавьте `--force`.

### 3. Диалог

```powershell
node bin/my-cli.js init
node bin/my-cli.js init --name my-app --type cli --typescript --prettier --git
node bin/my-cli.js init --no-interactive
'pipe-app' | node bin/my-cli.js init --type cli --no-interactive
```

Интерактивный диалог показывает текстовое поле, список, чекбоксы, подтверждение и поле с маской. Учебный токен можно оставить пустым. Он нигде не сохраняется. Дополнительные опции записываются в конфигурацию. Стартовый проект использует Node.js без внешних пакетов.

### 4. Вывод и прогресс

```powershell
node bin/my-cli.js process --files 'samples/*.txt'
node bin/my-cli.js process --files samples/a.txt missing.txt > result.json
Get-Content result.json
node bin/my-cli.js process
$LASTEXITCODE
```

При работе в терминале видны цветные сообщения, спиннер и прогресс-бар. При перенаправлении результата цвета и анимация отключаются. JSON пишется в stdout, сообщения об ошибках — в stderr. Пустой вызов process завершается без вывода.

### 5. Сборка и тесты

```powershell
node bin/my-cli.js init --name demo --type cli
node bin/my-cli.js build --config demo/config.json
node bin/my-cli.js test --config demo/config.json
node bin/my-cli.js deploy --config demo/config.json --env staging --force
$env:NODE_ENV = 'development'
node bin/my-cli.js build
Remove-Item Env:NODE_ENV
npm test
npm run build:exe
.\dist\my-cli.exe --version
```

Развёртывание локальное, результат попадает в `demo/.deploy/staging`. Подтверждение можно дать в интерактивном окне, запустив deploy без `--force`. Для отладки включается полный стек через `NODE_ENV=development`.

Команды регистрации флагов находятся в `bin/`, обработчики в `commands/`, работа с файлами и конфигурацией в `services/`, вывод в `utils/`. В `test/` лежат модульные и интеграционные проверки. Группу для вывода можно заменить переменной `LAB_GROUP`.

В ветке GitHub бинарник собирается командой `npm run build:exe`. Готовый файл входит в скачиваемый комплект лабораторных.
