"""Authoring script for data/themes.json (curated 3D layouts in tank-local metres).
x: -0.59..0.59 (left-right), z: -0.24 (back) .. 0.24 (front). y is snapped at runtime."""
import json, sys
def I(t, x, z, s=1.0, r=0, c=0, q=0, y=0.0):
    d = {'t': t, 'x': x, 'z': z, 's': s, 'r': r, 'c': c}
    if q: d['q'] = q
    if y: d['y'] = y
    return d
themes = []
themes.append(dict(id='coral_paradise', kk='Маржан жұмағы', en='Coral Paradise',
  desc='Жарқын түрлі-түсті маржандар, ашық құм, орталықтағы үлкен риф және көгілдір су.',
  preview='assets/images/themes/coral_paradise.jpg', ground='coral_rubble', lighting='aqua', water='#53d2ee', back='#0b3d5c', rays=0.8, fluor=0.4,
  bubbles=[[-0.5, -0.2], [0.47, -0.2]],
  items=[I('rock_ledge', 0, -0.08, .75), I('rock_boulder', -0.36, -0.1, .6, 30), I('rock_boulder', 0.38, -0.12, .55, -20),
         I('rock_pillar', -0.17, -0.18, .85, 20), I('rock_boulder', 0.2, 0.07, .3, 60),
         I('coral_branching', 0.02, -0.08, 1.05, 0, 1), I('coral_plate', -0.13, -0.05, .7, 20, 0), I('coral_brain', 0.14, -0.05, .8, 0, 0),
         I('coral_soft', -0.04, -0.15, .9, 0, 0), I('coral_fan', -0.39, -0.16, .9, 10, 0), I('coral_tube', -0.31, -0.04, .9, 0, 0),
         I('coral_branching', 0.37, -0.12, 1.1, 40, 0), I('coral_plate', 0.43, -0.04, .6, 0, 1), I('anemone', -0.22, 0.09, .9, 0, 0),
         I('sponge', 0.52, -0.18, 1.0, 0, 0), I('seaweed_kelp', -0.53, -0.18, 1.1), I('seaweed_kelp', 0.54, -0.04, .9, q=1),
         I('seaweed_grass', 0.05, 0.13, .8), I('seaweed_grass', -0.46, 0.1, .7, q=1), I('starfish', 0.31, 0.17, 1.0, 20),
         I('shell_scallop', -0.05, 0.19, 1.0, 30), I('shell_conch', 0.13, 0.18, 1.0, 120, q=1), I('stones', -0.35, 0.17, 1.0),
         I('coral_soft', 0.2, 0.07, .65, 0, 1, q=1), I('coral_brain', 0.47, 0.14, .55, 0, 3, q=2), I('coral_tube', 0.0, 0.09, .6, 0, 1, q=2),
         I('coral_branching', -0.17, -0.18, .8, 0, 3, q=1)]))
themes.append(dict(id='deep_blue', kk='Мұхит тереңдігі', en='Deep Blue Ocean',
  desc='Қою көк реңк, биік жартастар, үңгірлер, күлгін маржандар және салқын жарық сәулелері.',
  preview='assets/images/themes/deep_blue.jpg', ground='mixed', lighting='deep_blue', water='#2a6fd6', back='#030b1c', rays=1.0, fluor=0.7,
  bubbles=[[0.3, -0.05], [-0.55, -0.2]],
  items=[I('rock_pillar', -0.42, -0.16, 1.15, 10), I('rock_pillar', 0.1, -0.18, 1.25, 40), I('rock_pillar', 0.47, -0.15, 1.0, 70),
         I('reef_cave', 0.28, -0.01, .75, -15), I('reef_arch', -0.24, -0.02, .7, 10), I('rock_boulder', -0.5, 0.06, .4, 0), I('rock_boulder', -0.02, -0.06, .42, 50),
         I('coral_fan', -0.06, -0.21, 1.1, 0, '#7a5cff'), I('coral_fan', 0.33, -0.2, .9, -10, 0), I('coral_branching', 0.1, -0.18, .9, 0, 2),
         I('coral_plate', -0.42, -0.16, .6, 0, 1), I('coral_soft', -0.01, -0.06, .8, 0, 2), I('anemone', 0.52, 0.13, .8, 0, 3),
         I('coral_brain', -0.5, 0.06, .7, 0, 3), I('coral_tube', 0.14, 0.11, .7, 0, 3), I('seaweed_kelp', -0.56, -0.2, 1.2, 0, 3, q=1),
         I('seaweed_grass', 0.4, 0.16, 1.0, 0, 2, q=1), I('starfish', -0.15, 0.18, 1.0, 0, 2), I('stones', 0.04, 0.17, 1.0, 0, 2),
         I('sponge', 0.55, -0.07, .9, 0, 2, q=1), I('coral_branching', 0.47, -0.15, .7, 0, 2, q=2)]))
themes.append(dict(id='tropical_lagoon', kk='Тропикалық лагуна', en='Tropical Lagoon',
  desc='Ашық тастар, көгілдір су, көп жасыл өсімдіктер, жұмсақ маржандар және жарық күндізгі сәуле.',
  preview='assets/images/themes/tropical_lagoon.jpg', ground='golden_sand', lighting='daylight', water='#69d8f0', back='#2a7fa8', rays=0.9, fluor=0.1,
  bubbles=[[0.0, -0.2]],
  items=[I('rock_boulder', -0.3, -0.12, .45, 0, 1), I('rock_boulder', 0.35, -0.14, .4, 40, 1), I('stones', -0.1, 0.12, 1.2, 0, 1), I('stones', 0.45, 0.05, 1.0, 0, 1),
         I('seaweed_kelp', -0.5, -0.18, 1.2), I('seaweed_kelp', -0.38, -0.2, 1.0, 40), I('seaweed_kelp', -0.1, -0.2, 1.3, 0, 1), I('seaweed_kelp', 0.12, -0.19, 1.1, 90),
         I('seaweed_kelp', 0.48, -0.18, 1.2, 20), I('seaweed_kelp', 0.55, -0.04, .9, q=1), I('seaweed_kelp', -0.55, 0.0, .8, 0, 1, q=1),
         I('seaweed_grass', -0.2, 0.05, 1.1), I('seaweed_grass', 0.0, 0.0, 1.0, 0, 1), I('seaweed_grass', 0.25, 0.06, 1.2), I('seaweed_grass', 0.42, 0.13, 1.0, q=1),
         I('seaweed_grass', -0.43, 0.13, 1.0, 0, 2, q=1), I('seaweed_grass', 0.1, 0.16, .8, q=2),
         I('coral_soft', -0.3, -0.12, .8, 0, 3), I('coral_soft', 0.35, -0.14, .7, 0, 4), I('coral_soft', 0.0, -0.08, .9, 0, 0),
         I('coral_brain', 0.2, -0.05, .6, 0, 1), I('anemone', -0.12, 0.1, .8, 0, 1), I('starfish', 0.3, 0.18, 1.0, 0, 1),
         I('shell_scallop', -0.26, 0.18, 1.0), I('shell_conch', 0.05, 0.19, 1.0, 40, q=1)]))
themes.append(dict(id='neon_reef', kk='Неонды риф', en='Neon Reef',
  desc='Күлгін және қызғылт реңктер, флуоресцентті маржандар, көгілдір екпіндер және түнгі сәндік жарық.',
  preview='assets/images/themes/neon_reef.jpg', ground='black_sand', lighting='purple_reef', water='#5a3cff', back='#05050f', rays=0.5, fluor=1.6,
  bubbles=[[-0.52, -0.18], [0.5, 0.0]],
  items=[I('rock_ledge', -0.15, -0.1, .7, 10, 3), I('rock_boulder', 0.33, -0.12, .55, 0, 3), I('rock_boulder', -0.45, 0.03, .35, 0, 3),
         I('coral_branching', -0.2, -0.1, 1.1, 0, '#ff4fd8'), I('coral_branching', 0.33, -0.12, 1.0, 0, '#40ffe0'), I('coral_plate', -0.02, -0.08, .7, 0, '#b46bff'),
         I('coral_brain', -0.32, -0.04, .7, 0, '#7dff6a'), I('coral_tube', 0.45, -0.04, .8, 0, '#ffe14a'), I('coral_soft', 0.2, -0.02, .7, 0, '#ff7ad0'),
         I('anemone', -0.1, 0.1, 1.0, 0, '#ff4fa0'), I('anemone', 0.26, 0.12, .7, 0, '#5affd0', q=1), I('coral_fan', 0.1, -0.21, 1.0, 0, '#ff3ad0'),
         I('coral_fan', -0.45, -0.2, .9, 15, '#7a5cff', q=1), I('sponge', 0.53, -0.18, 1.0, 0, 3), I('starfish', -0.35, 0.18, 1.0, 0, 3),
         I('stones', 0.05, 0.18, 1.0, 0, 2), I('seaweed_grass', 0.48, 0.15, 1.0, 0, 2, q=1), I('coral_branching', -0.45, 0.03, .7, 0, '#40c8ff', q=2)]))
themes.append(dict(id='underwater_cave', kk='Суасты үңгірі', en='Underwater Cave',
  desc='Ірі тас құрылымдар, аркалар мен үңгірлер, жартастарды айнала өскен рифтер және бәсең жарық.',
  preview='assets/images/themes/underwater_cave.jpg', ground='gravel', lighting='ocean_blue', water='#3a9ad0', back='#06121e', rays=0.6, fluor=0.5,
  bubbles=[[-0.3, -0.2]],
  items=[I('reef_cave', 0.0, -0.06, .95, 0), I('reef_arch', -0.4, -0.03, .6, 25), I('rock_pillar', 0.45, -0.16, 1.1, 30), I('rock_pillar', -0.49, -0.19, .9, 0),
         I('rock_boulder', 0.3, 0.09, .38, 20), I('rock_boulder', -0.2, 0.11, .3, 70), I('rock_ledge', 0.22, -0.19, .6, -10),
         I('coral_branching', 0.05, -0.09, .9, 0, 0), I('coral_plate', -0.11, -0.1, .6, 0, 0), I('coral_soft', 0.45, -0.16, .8, 0, 0),
         I('coral_tube', 0.3, 0.09, .8, 0, 0), I('coral_fan', -0.49, -0.21, .9, 0, 0), I('anemone', -0.26, 0.16, .7, 0, 2),
         I('coral_brain', 0.2, -0.19, .7, 0, 0), I('sponge', 0.56, 0.0, .9, 0, 0, q=1), I('seaweed_kelp', -0.57, 0.02, .9, q=1),
         I('starfish', 0.1, 0.19, 1.0, 0, 1), I('stones', -0.04, 0.17, 1.0, 0, 2), I('shell_conch', 0.45, 0.18, 1.0, 60, q=1)]))
themes.append(dict(id='premium_marine', kk='Премиум аквариум', en='Premium Marine',
  desc='Заманауи панорамалық аквариум: таза ақ құм, талғампаз маржан композициясы және ақ-көгілдір жарық.',
  preview='assets/images/themes/premium_marine.jpg', ground='white_sand', lighting='daylight', water='#7ad8f4', back='#0e2a44', rays=0.7, fluor=0.5,
  bubbles=[[0.0, -0.21]],
  items=[I('rock_ledge', -0.33, -0.06, .6, 15), I('rock_boulder', -0.37, -0.14, .45, 0), I('rock_boulder', 0.34, -0.08, .5, -20), I('rock_pillar', 0.41, -0.17, .7, 50),
         I('coral_branching', -0.32, -0.08, .9, 0, 3), I('coral_branching', 0.33, -0.08, .85, 0, 2), I('coral_plate', -0.2, -0.03, .55, 0, 1),
         I('coral_plate', 0.42, -0.17, .5, 0, 0), I('coral_brain', -0.45, -0.03, .55, 0, 0), I('coral_tube', 0.24, -0.03, .6, 0, 1),
         I('coral_soft', -0.38, -0.15, .7, 0, 0, q=1), I('anemone', 0.12, 0.11, .7, 0, 2), I('stones', -0.05, 0.15, 1.0, 0, 1),
         I('starfish', 0.41, 0.18, 1.0, 0, 1, q=1), I('shell_scallop', -0.2, 0.19, 1.0, 0, 2, q=2)]))
json.dump({'themes': themes}, open(sys.argv[1], 'w'), ensure_ascii=False, indent=1)
print(len(themes), [len(t['items']) for t in themes])
