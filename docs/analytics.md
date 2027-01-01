# Аналитика «Усадьбы у маяка»

События копятся в игре и никуда сами не уходят. Приёмник Яндекс Метрики подключается только если при сборке задан `VITE_YM_ID`, и только в своей сборке и в сборке для Яндекс Игр. Без номера игра наружу не ходит.

В отладке (`?debug=1`) каждое событие видно в консоли. Кольцевой буфер последних событий лежит в `window.__analytics`.

## Воронка первых минут

Ключ в хранилище браузера: `lighthouse-manor.funnel`.

Вехи, каждая ставится один раз, в момент первого достижения:

| Веха | Когда |
|---|---|
| `intro_done` | закрыто вступление новой игры |
| `ftue_step_1` … `ftue_step_7` | пройден соответствующий шаг обучения |
| `first_repair` | первый ремонт |
| `second_repair` | второй ремонт |

Счётчики за всю игру: `sessions`, `orders_done`, `energy_empty`, `rewarded_complete`, `interstitial_shown`, `purchases`.

Новая игра (`ftue_step` с шагом 0) начинает сводку заново.

Выгрузка файлом: открыть игру с `?analytics=1`. Кнопка появляется в меню на своей странице или в отладке. В файле — сводка, секунды до каждой вехи и последние события. Личных данных нет: ни имени, ни номера игрока, ни адреса страницы.

## События

У каждого события есть `platform` и `version`.

| Событие | Поля | Когда |
|---|---|---|
| `session_start` | `session`, `returning` | запуск |
| `session_end` | `sec` | вкладку скрыли |
| `intro_done` | | вступление закрыто |
| `ftue_step` | `step` | шаг обучения; `0` — новая игра |
| `ftue_hook` | | починена дверь крыльца |
| `merge` | `n` | слияние, пока обучение не закончено |
| `order_complete` | `diff`, `coins`, `stars`, `lights` | заказ сдан |
| `repair` | `task`, `chapter`, `n` | ремонт |
| `chapter_end` | `chapter` | конец главы |
| `energy_empty` | `n`, `rewarded_left`, `near_goal` | кончилась энергия |
| `gen_empty` | `id`, `ready_orders`, `pairs`, `other_gens` | ящик опустел |
| `gen_recharge_action` | `action`, `from` | что сделали, пока ящик отдыхает: `ad`, `gems`, `wait`, `merge`, `order`, `gen`, `manor`, `shop`, `calendar`. `from`: `card`, `window`, `hint` |
| `no_moves_modal` | `ads`, `calendar`, `book`, `shop` | открылось окно «Генераторы отдыхают» |
| `ad_offer` | `placement` | показано предложение ролика |
| `ad_start` | `type`, `placement` | ролик или межстраничная реклама запрошены |
| `ad_complete` | `type`, `placement`, `result` | реклама кончилась |
| `ad_error` | `type`, `placement`, `result` | реклама не открылась |
| `iap_start` | `productId` | начата покупка |
| `iap_success` | `productId` | покупка выдана |
| `iap_fail` | `productId`, `reason` | покупка не выдана |
| `level_up` | `level` | новый уровень |
| `beam_fire` | `how`, `n` | выстрел луча маяка |
| `bubble_offer` | `item`, `ads` | на поле появился пузырь |
| `bubble_buy` | `how`, `price` | пузырь забран |
| `bubble_pop` | | пузырь лопнул сам |
| `sell_warn` | `item` | переспрос перед продажей нужного заказу |
| `sell_needed` | | продан предмет, нужный заказу |
| `race_start` | `n` | началась гонка заказов |
| `race_end` | `n`, `points`, `place` | гонка кончилась |
| `race_claim` | `n`, `place` | награда гонки забрана |
| `album_reward` | `chain` | награда коллекции |
| `guests_open` | | маяк начал принимать гостей |
| `guests_level` | `level` | уровень гостеприимства |
| `error` | `message` | ошибка страницы, не больше 20 за запуск |
