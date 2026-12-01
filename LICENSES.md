# Лицензии и источники

## Код проекта
AR Aquarium 2.0 основан на исходном проекте AR Aquarium (AR_Aquarium_Markerless). Лицензия проекта сохранена: **GPL-3.0** (`LICENSE`).
Весь JavaScript, CSS и HTML версии 2.0 написан для этого проекта.

## 3D-модели, текстуры, изображения — оригинальные
Создано процедурно скриптами из `tools/` специально для этого проекта (Python, numpy, Pillow); сторонние модели и фото не используются.
Распространяются вместе с проектом на условиях GPL-3.0.

| Ассеты | Источник |
|---|---|
| `assets/models/fish/*.glb` (10 видов) | `tools/gen_fish.py` — геометрия тела, плавники, глаза, рисунок окраски |
| `assets/models/{corals,rocks,reefs,plants}/*.glb` (19 объектов) | `tools/gen_decor.py` |
| `assets/models/aquarium/aquarium_panorama.glb` | `tools/gen_decor.py` |
| `assets/textures/*` (грунт, каустика, лучи, пузырьки, частицы, фон) | `tools/gen_textures.py` |
| `assets/images/fish`, `decor`, `themes`, `hero.jpg` | рендер моделей проекта в браузере |
| `assets/images/food/*.svg`, `assets/icons/favicon.svg`, SVG-иконки в `js/icons.js` | нарисованы в коде для проекта |
| Звуки | синтезируются в браузере (Web Audio API) в `js/audio-manager.js`, аудиофайлов нет |

Исходные модели 1.0 (`models/*.glb`) в версию 2.0 не включены — заменены новыми.

## Сторонние компоненты

| Компонент | Лицензия | Как подключён |
|---|---|---|
| **8-Frame 1.3.0** (форк A-Frame от 8th Wall) | MIT — https://github.com/8thwall/8frame | CDN `cdn.8thwall.com`, только `ar.html`; не входит в архив |
| **8th Wall Distributed Engine Binary** (SLAM) | отдельная binary-only лицензия 8th Wall — https://github.com/8thwall/engine , https://8thwall.org/docs/open-source/ | CDN `cdn.jsdelivr.net/npm/@8thwall/engine-binary@1`, только `ar.html`; не входит в архив |
| **A-Frame 1.3.0** (включает three.js r137, MIT) | MIT — https://github.com/aframevr/aframe | `js/vendor/aframe-v1.3.0.min.js` (локально): 3D режим, Ocean View, Explorer; запасной вариант в `ar.html` при недоступном CDN |
| **Inter** (шрифт, поддерживает казахскую кириллицу) | SIL Open Font License 1.1 — `assets/fonts/Inter-OFL.txt` | `assets/fonts/inter-*.woff2` (подмножества latin, cyrillic, cyrillic-ext) |

## Научные данные
Описания видов (`data/fish.json`) составлены для проекта по общедоступным сведениям о видах; это учебные тексты, не цитаты.
