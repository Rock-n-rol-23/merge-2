# Витрина «Усадьбы у маяка»

Названия, которые должны совпадать в игре и на карточке площадки:

| Язык | Название |
|---|---|
| Русский | Усадьба у маяка |
| English | Lighthouse Manor |
| Português (BR) | Mansão do Farol |

Файлы лежат в [`store/`](../store/). Тексты карточки — в `store/yandex/ru.txt` и `store/yandex/en.txt`.

На обложке — разрушенное «до» или поле слияния, не серая копия целой комнаты.

## Яндекс Игры

| Файл | Размер | Что это |
|---|---|---|
| `store/yandex/icon-512.png` | 512×512 PNG | иконка |
| `store/yandex/cover-800x470.png` | 800×470 PNG | обложка |
| `store/yandex/cover-sets-desktop-1560x520.jpg` | 1560×520 | обложка подборки, компьютер |
| `store/yandex/cover-sets-mobile-1400x1400.png` | 1400×1400 | обложка подборки, телефон |
| `store/yandex/screens/mobile-*-1.jpg`, `mobile-*-2.jpg` | 9:16, длинная сторона 2560 | скриншоты телефона, RU и EN |
| `store/yandex/screens/desktop-*-1.jpg` | 1920×1080 | скриншоты компьютера, RU и EN |
| `store/yandex/screens/desktop-*-2.jpg` | 1280×720 | скриншоты усадьбы, RU и EN |
| `store/yandex/gameplay-horizontal.mp4` | 1280×720, 16:9, меньше 28 с | горизонтальное видео геймплея |

Скриншот из игры нельзя ставить вместо иконки или обложки.

## CrazyGames

| Файл | Размер | Что это |
|---|---|---|
| `store/crazygames/landscape-1920x1080.png` | 1920×1080, 16:9 | обложка |
| `store/crazygames/portrait-800x1200.png` | 800×1200, 2:3 | обложка |
| `store/crazygames/portrait-900x1200.png` | 900×1200, 3:4 | обложка 3:4 |
| `store/crazygames/square-800x800.png` | 800×800, 1:1 | обложка |
| `store/yandex/gameplay-horizontal.mp4` | 16:9 | видео-превью; для CrazyGames звук не нужен |

На обложке CrazyGames допустимо только название игры.

Сборка для первого этапа: `npm run build:crazygames -- --basic`. В ней нет кнопок за ролик и нет рекламы между делами. Для полного запуска — `npm run build:crazygames`.

## Poki

| Файл | Размер | Что это |
|---|---|---|
| `store/poki/thumbnail-1080.png` | 1080×1080, без текста | квадратная обложка |
| `store/poki/thumbnail-animated.mp4` | 1080×1080, 50 кадров/с, 5,5 с, без звука | видео-превью |

## VK Игры

Покупки VK (`VKWebAppShowOrderBox`) в выкладку на Яндекс Игры, CrazyGames и Poki не входят. Чтобы выдать покупку, площадке нужен свой сервер: VK присылает уведомление о заказе, сервер проверяет подпись и только потом подтверждает заказ. Без этого сервера и ключей приложения покупки VK в 0.4.1 не включаются. Сборка `npm run build:vk` остаётся без покупок.

## Как пересобрать

```bash
python3 tools/store-art.py
node tools/store-shots.mjs
```
