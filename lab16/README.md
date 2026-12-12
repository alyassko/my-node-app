# Лабораторная работа №16. Сервер на Express

Голубович Алиса, группа 478, вариант 4.

Цель работы — изучить маршруты Express, промежуточные обработчики и REST API.

Установка и запуск из папки работы

```powershell
npm ci
$env:LAB_LEVEL = '1'
npm start
```

Откройте `http://localhost:3000`. После каждого изменения `LAB_LEVEL` остановите сервер по Ctrl+C и запустите снова. Группу можно изменить переменной `LAB_GROUP`, порт — переменной `PORT`.

| Уровень | Что проверить |
| --- | --- |
| 1 | HTML-страницы `/`, `/about` и `/contacts` |
| 2 | CRUD по `/api/books`, поиск по `/api/books/search?author=Толстой`, ответы 400 и 404 |
| 3 | `/error` и `/async-error`, сжатие gzip/deflate, заголовки лимита и ответ 429 после 100 запросов в минуту |
| 4 | `/api/books?yearFrom=1800&yearTo=1900&sort=-year&limit=2&page=1`, статистику, проверку дубликатов и файл `operations.log` |
| 5 | 100 учебных записей, JWT, роли, отзывы, импорт и экспорт, рекомендации, наличие, кэш и Swagger |

Для уровня 5 задайте администратора перед запуском. Пароль ниже подходит для локальной проверки.

```powershell
$env:LAB_LEVEL = '5'
$env:ADMIN_EMAIL = 'admin@example.com'
$env:ADMIN_PASSWORD = 'local-demo-2026'
npm start
```

В другом окне выполните вход и проверьте каталог.

```powershell
$base = 'http://localhost:3000'
$body = @{email='admin@example.com'; password='local-demo-2026'} | ConvertTo-Json
$login = Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body $body
$headers = @{Authorization="Bearer $($login.token)"}
(Invoke-RestMethod "$base/api/books" -Headers $headers).Count
Invoke-RestMethod "$base/api/books/stats" -Headers $headers
curl.exe -H "Authorization: Bearer $($login.token)" -F "file=@books.csv" "$base/api/books/import"
```

Интерактивная документация доступна на `http://localhost:3000/api-docs/`. Для защищённых маршрутов нажмите Authorize и вставьте JWT. Книги, учётные записи и кэш хранятся в памяти процесса. После перезапуска восстанавливается исходный каталог. Кэш хранит ответы пять минут. Изменение каталога очищает кэш.

`npm test` запускает проверки всех уровней. Вывод проверок сохранён в `Проверка.txt`.
