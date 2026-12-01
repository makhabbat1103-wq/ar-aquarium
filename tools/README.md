# tools/ — генераторы ассетов

Все 3D-модели и текстуры проекта созданы этими скриптами (процедурно, без сторонних моделей).
Запускать не обязательно: готовые файлы уже лежат в `assets/` и `data/`.

Требуется Python 3.9+ с `numpy` и `Pillow` (`pip install numpy pillow`). Запуск из папки `tools/`:

```bash
python gen_fish.py     ../assets/models/fish          # 10 моделей рыб (.glb)
python gen_decor.py    ../assets/models               # кораллы, камни, рифы, растения, аквариум
python gen_textures.py ../assets/textures             # грунт, каустика, лучи, пузырьки, задний фон
python gen_themes.py   ../data/themes.json            # раскладки 6 тем
```

Превью в `assets/images/` (рыбы, декор, темы, hero.jpg) отрендерены из этих же моделей в headless Chrome
(через three.js из A-Frame 1.3.0), SVG корма нарисованы вручную в коде.
