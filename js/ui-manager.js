/* UI manager: Ocean Glass interface (top bar, compact status, side controls, bottom navigation,
   bottom sheets with visual cards, toasts, dialogs, loading + error screens, clean view mode). */
(function () {
  'use strict';
  const Aqua = window.Aqua;
  const U = Aqua.util;
  const I = (n, c) => Aqua.icons.svg(n, c);
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const SIZES = [
    { id: 'mini', kk: 'Mini', sub: 'Үстел үсті' },
    { id: 'medium', kk: 'Medium', sub: 'Орташа' },
    { id: 'large', kk: 'Large', sub: 'Интерьерлік' },
    { id: 'ocean', kk: 'Ocean', sub: 'Демонстрация' }
  ];
  Aqua.SIZES = SIZES;

  class UIManager {
    constructor(mode) {
      this.mode = mode;
      this.sheet = null;
      this.designTab = 'themes';
      this.decorCat = 'corals';
      this.exploreId = null;
      this.viewer = null;
      this.root = document.getElementById('app-ui');
      this.render();
      this.bind();
    }

    // ------------------------------------------------------------ skeleton
    render() {
      const m = this.mode;
      const statusLabel = m === 'ar' ? 'AR дайындалуда' : m === 'ocean' ? 'Мұхитқа саяхат' : '3D режим';
      this.root.className = 'ui mode-' + m;
      this.root.innerHTML = `
        <header class="topbar glass">
          <a class="brand" href="index.html" aria-label="Басты бет">${this.logo()}<span><b>AR Aquarium</b><small>Interactive Ocean Reef</small></span></a>
          <span class="status-pill" id="statusPill"><span class="dot"></span><span id="statusText">${statusLabel}</span></span>
          <div class="top-actions">
            <button class="icon-btn" data-act="open-sheet" data-sheet="settings" aria-label="Баптаулар">${I('settings')}</button>
            <button class="icon-btn" data-act="hide-ui" aria-label="Интерфейсті жасыру">${I('eye-off')}</button>
          </div>
        </header>
        <button class="mini-status glass" id="miniStatus" data-act="toggle-status" aria-expanded="false"></button>
        <div class="selected-chip glass" id="selectedChip" hidden></div>
        <div class="banner glass" id="banner" hidden></div>
        <aside class="side-panel glass" id="sidePanel">
          <button class="icon-btn" data-act="scale" data-dir="1" aria-label="Үлкейту">${I('zoom-in')}</button>
          <span class="scale-readout" id="scaleReadout">100%</span>
          <button class="icon-btn" data-act="scale" data-dir="-1" aria-label="Кішірейту">${I('zoom-out')}</button>
          <button class="icon-btn" data-act="rotate" aria-label="Бұру">${I('rotate')}</button>
          ${m === 'ar' ? `<button class="icon-btn" data-act="replace" aria-label="Қайта орналастыру">${I('place')}</button>` : `<button class="icon-btn" data-act="reset-view" aria-label="Көріністі қалпына келтіру">${I('home')}</button>`}
        </aside>
        <nav class="bottom-nav glass" id="bottomNav">
          ${this.navBtn('fish', 'fish', 'Балықтар')}${this.navBtn('food', 'food', 'Қорек')}${this.navBtn('design', 'design', 'Дизайн')}${this.navBtn('light', 'light', 'Жарық')}${this.navBtn('explore', 'explore', 'Зерттеу')}
        </nav>
        <section class="sheet glass" id="sheet" aria-hidden="true">
          <div class="sheet-grip" data-act="close-sheet"><span></span></div>
          <header class="sheet-head"><h2 id="sheetTitle"></h2><button class="icon-btn" data-act="close-sheet" aria-label="Жабу">${I('close')}</button></header>
          <div class="sheet-body" id="sheetBody"></div>
        </section>
        <button class="show-ui glass" data-act="show-ui" aria-label="Интерфейсті қайтару">${I('eye')}</button>
        <div class="toasts" id="toasts" aria-live="polite"></div>
        <div class="modal" id="modal" hidden></div>
        <div class="loading" id="loading"><div class="loading-card glass">${this.logo('lg')}<strong>AR Aquarium</strong><span id="loadingLabel">Жүктелуде…</span><div class="progress"><span id="loadingBar"></span></div></div></div>
      `;
    }
    logo(size) {
      return `<svg class="logo ${size || ''}" viewBox="0 0 40 40" aria-hidden="true"><defs><linearGradient id="lg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#64D8FF"/><stop offset="1" stop-color="#20D9C5"/></linearGradient></defs><rect x="3" y="7" width="34" height="26" rx="7" fill="none" stroke="url(#lg1)" stroke-width="2.4"/><path d="M9 21c3-4 7-5.5 10-5.5 2.6 0 4.6 2 5.4 5.5-.8 3.5-2.8 5.5-5.4 5.5-3 0-7-1.5-10-5.5z" fill="url(#lg1)"/><path d="M9 21l-2.4-3M9 21l-2.4 3" stroke="#64D8FF" stroke-width="2" stroke-linecap="round"/><circle cx="29" cy="14" r="1.6" fill="#F4FAFF"/><circle cx="32" cy="19" r="1" fill="#F4FAFF" opacity=".7"/></svg>`;
    }
    navBtn(id, icon, label) {
      return `<button class="nav-btn" data-act="open-sheet" data-sheet="${id}" id="nav-${id}">${I(icon)}<span>${label}</span></button>`;
    }

    // ------------------------------------------------------------ events
    bind() {
      this.root.addEventListener('click', e => {
        const ex = e.target.closest('[data-explore]');
        if (ex) { Aqua.audio && Aqua.audio.ui(); this.openExplore(ex.dataset.explore); return; }
        const b = e.target.closest('[data-act]');
        if (!b || b.disabled) return;
        const act = b.dataset.act;
        Aqua.audio && Aqua.audio.ui();
        this.handle(act, b, e);
      });
      this.root.addEventListener('input', e => {
        const t = e.target;
        if (t.dataset.input) this.handleInput(t.dataset.input, t, false);
      });
      this.root.addEventListener('change', e => {
        const t = e.target;
        if (t.dataset.input) this.handleInput(t.dataset.input, t, true);
      });
      // drag sheet down to close
      const sheet = $('#sheet', this.root);
      let sy = null, dy = 0;
      sheet.addEventListener('touchstart', e => {
        const grip = e.target.closest('.sheet-grip, .sheet-head');
        if (!grip) return; sy = e.touches[0].clientY; dy = 0; sheet.style.transition = 'none';
      }, { passive: true });
      sheet.addEventListener('touchmove', e => {
        if (sy == null) return; dy = Math.max(0, e.touches[0].clientY - sy); sheet.style.transform = 'translateY(' + dy + 'px)';
      }, { passive: true });
      sheet.addEventListener('touchend', () => {
        if (sy == null) return; sheet.style.transition = ''; sheet.style.transform = '';
        if (dy > 80) this.closeSheet(); sy = null;
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#modal').hidden) this.closeModal(); else this.closeSheet(); } });
      Aqua.bus.on('loading', d => {
        const l = $('#loading', this.root); if (!l) return;
        $('#loadingBar', this.root).style.width = Math.round(d.p * 100) + '%';
        $('#loadingLabel', this.root).textContent = d.label;
        if (d.p >= 1) setTimeout(() => l.classList.add('done'), 250);
      });
      Aqua.bus.on('state', () => this.refresh());
      Aqua.bus.on('fish-selected', f => this.renderSelected(f));
      Aqua.bus.on('decor-selected', () => { if (this.sheet === 'design' && this.designTab === 'decor') this.renderSheet(); });
    }

    handle(act, b) {
      const app = Aqua.app;
      const id = b.dataset.id;
      switch (act) {
        case 'open-sheet': this.toggleSheet(b.dataset.sheet); break;
        case 'close-sheet': this.closeSheet(); break;
        case 'hide-ui': document.body.classList.add('ui-hidden'); this.toast('Таза көрініс режимі. Қайтару үшін көз белгісін басыңыз.', 'info', 2500); break;
        case 'show-ui': document.body.classList.remove('ui-hidden'); break;
        case 'toggle-status': this.toggleStatus(); break;
        case 'scale': app.scaleBy(b.dataset.dir === '1' ? 1.12 : 1 / 1.12); break;
        case 'rotate': app.rotateBy(15); break;
        case 'replace': Aqua.ar && Aqua.ar.startPlacement(); break;
        case 'reset-view': app.resetView(); break;
        // fish
        case 'fish-plus': app.addFish(id); break;
        case 'fish-minus': app.removeOneFish(id); break;
        case 'fish-remove-species': app.removeSpecies(id); break;
        case 'fish-info': this.openSheet('explore'); this.openExplore(id); break;
        case 'fish-clear': this.confirm('Аквариумдағы барлық балықтарды алып тастау керек пе?', 'Иә, тазалау', () => app.clearFish()); break;
        case 'max-fish': app.setMaxFish(+b.dataset.val); break;
        case 'sel-close': app.selectFish(null); break;
        case 'sel-remove': app.removeSelectedFish(); break;
        case 'sel-info': if (Aqua.world.fish.selected) { this.openSheet('explore'); this.openExplore(Aqua.world.fish.selected.sp.id); } break;
        case 'sel-follow': app.toggleFollow(); break;
        case 'sel-next': app.cycleFish(); break;
        // food
        case 'food-type': app.setFood(id, null); break;
        case 'portion': app.setFood(null, b.dataset.val); break;
        case 'feed': app.feed(); break;
        case 'tap-feed': app.toggleTapFeed(); break;
        // design
        case 'design-tab': this.designTab = b.dataset.val; this.renderSheet(); break;
        case 'theme': app.setTheme(id); break;
        case 'ground': app.setGround(id); break;
        case 'decor-cat': this.decorCat = b.dataset.val; this.renderSheet(); break;
        case 'decor-add': app.addDecor(id); break;
        case 'decor-edit': app.toggleDecorEdit(); break;
        case 'decor-move': app.moveDecor(+b.dataset.dx, +b.dataset.dz); break;
        case 'decor-rot': app.rotateDecor(+b.dataset.val); break;
        case 'decor-scale': app.scaleDecor(+b.dataset.val); break;
        case 'decor-color': app.recolorDecor(isNaN(+b.dataset.val) ? b.dataset.val : +b.dataset.val); break;
        case 'decor-del': app.removeDecor(); break;
        case 'decor-next': app.selectNextDecor(+b.dataset.val); break;
        case 'decor-deselect': Aqua.world.decor.select(null); break;
        case 'decor-reset': this.confirm('Декорацияны таңдалған тақырыптың бастапқы күйіне қайтару керек пе?', 'Қайтару', () => app.setTheme(Aqua.state.theme)); break;
        // light
        case 'light-preset': app.setLightPreset(id); break;
        case 'light-swatch': app.setLightColor(b.dataset.val); break;
        case 'light-reset': app.resetLight(); break;
        // explore
        case 'explore-open': this.openExplore(id); break;
        case 'explore-back': this.exploreId = null; this.disposeViewer(); this.renderSheet(); break;
        case 'watch-species': app.watchSpecies(id); break;
        case 'add-fish': app.addFish(id); break;
        case 'ocean-view': app.goOceanView(); break;
        // settings
        case 'size': app.setSize(b.dataset.val); break;
        case 'quality': app.setQuality(b.dataset.val); break;
        case 'save': app.save(); break;
        case 'load': app.loadSaved(); break;
        case 'new': this.confirm('Жаңа аквариум ашылады: бастапқы балықтар мен «Маржан жұмағы» тақырыбы. Сақталған аквариум өзгермейді.', 'Жаңа аквариум', () => app.newAquarium()); break;
        case 'reset': this.confirm('Барлық балықтар, декор, жарық және әсер баптаулары бастапқы күйге оралады. Жалғастырасыз ба?', 'Қалпына келтіру', () => app.resetAll(), true); break;
        case 'go': app.navigate(b.dataset.href); break;
        case 'modal-cancel': this.closeModal(); break;
        case 'modal-ok': { const fn = this._modalOk; this.closeModal(); fn && fn(); break; }
        case 'toast-action': { const fn = this._toastActions && this._toastActions[b.dataset.tid]; fn && fn(); b.closest('.toast').remove(); break; }
        case 'low-quality': app.setQuality('low'); break;
        default: break;
      }
    }

    handleInput(key, el, committed) {
      const app = Aqua.app;
      const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
      switch (key) {
        case 'brightness': app.setLightValue('brightness', v); break;
        case 'ledIntensity': app.setLightValue('ledIntensity', v); break;
        case 'rgbSpeed': app.setLightValue('rgbSpeed', v); break;
        case 'rays': app.setLightValue('rays', v); break;
        case 'led': app.setLightValue('led', v); break;
        case 'color': app.setLightColor(v); break;
        case 'bubbles': case 'particles': case 'caustics': case 'backPanel': app.setEffect(key, v); break;
        case 'sound': app.setAudio('enabled', v); break;
        case 'volume': app.setAudio('volume', v); break;
        default: break;
      }
      const out = el.parentElement && el.parentElement.querySelector('output');
      if (out && el.type === 'range') out.textContent = Math.round(v * 100) + '%';
    }

    // ------------------------------------------------------------ sheets
    toggleSheet(id) { if (this.sheet === id) this.closeSheet(); else this.openSheet(id); }
    openSheet(id) {
      if (this.sheet !== id) { this.exploreId = null; this.disposeViewer(); const sb = $('#sheetBody', this.root); if (sb) sb.scrollTop = 0; }
      this.sheet = id;
      const s = $('#sheet', this.root);
      s.classList.add('open'); s.setAttribute('aria-hidden', 'false');
      document.body.classList.add('sheet-open');
      $$('.nav-btn', this.root).forEach(n => n.classList.toggle('active', n.dataset.sheet === id));
      this.renderSheet();
      Aqua.bus.emit('sheet', id);
    }
    closeSheet() {
      if (!this.sheet) return;
      this.sheet = null; this.disposeViewer();
      const s = $('#sheet', this.root);
      s.classList.remove('open'); s.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('sheet-open');
      $$('.nav-btn', this.root).forEach(n => n.classList.remove('active'));
      Aqua.bus.emit('sheet', null);
    }

    renderSheet() {
      if (!this.sheet || !Aqua.data) return;
      const titles = { fish: 'Балықтар каталогы', food: 'Қоректендіру', design: 'Аквариум дизайны', light: 'Жарықтандыру', explore: 'Мұхитты зерттеу', settings: 'Баптаулар және күй' };
      $('#sheetTitle', this.root).textContent = titles[this.sheet] || '';
      const body = $('#sheetBody', this.root);
      const scroll = body.scrollTop;
      const fn = { fish: this.fishSheet, food: this.foodSheet, design: this.designSheet, light: this.lightSheet, explore: this.exploreSheet, settings: this.settingsSheet }[this.sheet];
      body.innerHTML = fn.call(this);
      body.scrollTop = scroll;
      if (this.sheet === 'explore' && this.exploreId) this.mountViewer();
    }

    refresh() {
      this.renderMiniStatus();
      const st = Aqua.state; if (!st) return;
      const ro = $('#scaleReadout', this.root);
      if (ro) ro.textContent = Math.round(Aqua.app.currentScaleFactor() * 100) + '%';
      if (!this.sheet) return;
      if (this.sheet === 'light' || (this.sheet === 'explore' && this.exploreId)) {
        // update light selection / keep sliders intact
        if (this.sheet === 'light') {
          $$('[data-act="light-preset"]', this.root).forEach(b => b.classList.toggle('selected', b.dataset.id === Aqua.world.lighting.presetId()));
        }
        return;
      }
      if (this._refreshT) return;
      this._refreshT = requestAnimationFrame(() => { this._refreshT = null; this.renderSheet(); });
    }

    // --- fish
    fishSheet() {
      const w = Aqua.world, st = Aqua.state, fm = w && w.fish;
      if (!fm) return this.loadingNote();
      const total = fm.count(), max = fm.max;
      let html = `<div class="sheet-toolbar">
        <div class="stat-big"><strong>${total}<small> / ${max}</small></strong><span>балық · ${fm.speciesCount()} түр</span></div>
        <div class="seg" role="group" aria-label="Шек">${[10, 15, 20].map(n => `<button class="${st.maxFish === n ? 'on' : ''}" data-act="max-fish" data-val="${n}">${n}</button>`).join('')}</div>
        <button class="btn btn-ghost btn-sm" data-act="fish-clear" ${total ? '' : 'disabled'}>${I('trash')} Тазалау</button></div>
        <p class="note">${I('info')} ${U.esc(Aqua.data.fishNote)}</p><div class="card-list">`;
      for (const s of Aqua.data.fish) {
        const c = fm.count(s.id);
        html += `<article class="fish-card ${c ? 'has' : ''}">
          <div class="fish-thumb"><img src="${s.preview}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"></div>
          <div class="fish-info">
            <h3>${U.esc(s.kk)} ${s.freshwater ? '<span class="tag tag-warn">оқу экспонаты</span>' : ''}</h3>
            <p class="sci">${U.esc(s.en)} · <i>${U.esc(s.sci)}</i></p>
            <p class="desc">${U.esc(s.short)}</p>
            <div class="chips"><span class="chip">${I('food')} ${U.esc(Aqua.DIET_KK[s.dietKey])}</span><span class="chip">${I('ruler')} ${U.esc(s.sizeText)}</span></div>
            <div class="fish-actions">
              <div class="stepper"><button data-act="fish-minus" data-id="${s.id}" aria-label="Азайту" ${c ? '' : 'disabled'}>${I('minus')}</button><output>${c}</output><button data-act="fish-plus" data-id="${s.id}" aria-label="Қосу" ${total >= max ? 'disabled' : ''}>${I('plus')}</button></div>
              <button class="btn btn-ghost btn-sm" data-act="fish-info" data-id="${s.id}">${I('info')} Толығырақ</button>
              <button class="icon-btn sm" data-act="fish-remove-species" data-id="${s.id}" aria-label="Түрді жою" ${c ? '' : 'disabled'}>${I('trash')}</button>
            </div>
          </div></article>`;
      }
      return html + '</div>';
    }

    // --- food
    foodSheet() {
      const w = Aqua.world, st = Aqua.state;
      if (!w || !w.feeding) return this.loadingNote();
      const cfg = Aqua.data.food;
      const sel = st.food.type, por = st.food.portion;
      const chk = w.feeding.canFeed();
      const fans = Aqua.data.fish.filter(s => (s.food[sel] || 0) >= 0.9).map(s => s.kk);
      let html = '<div class="food-grid">';
      for (const t of cfg.types) {
        html += `<button class="food-card ${t.id === sel ? 'selected' : ''}" data-act="food-type" data-id="${t.id}">
          <img src="${t.image}" alt=""><strong>${U.esc(t.kk)}</strong><span>${U.esc(t.desc)}</span></button>`;
      }
      html += `</div><div class="row-label">Порция</div><div class="seg wide">${cfg.portions.map(p => `<button class="${p.id === por ? 'on' : ''}" data-act="portion" data-val="${p.id}">${p.kk}</button>`).join('')}</div>
        <div class="feed-actions">
          <button class="btn btn-primary btn-lg" data-act="feed" ${chk.ok ? '' : 'disabled'}>${I('food')} ${chk.ok ? 'Қоректендіру' : chk.reason === 'cooldown' ? 'Күтіңіз · ' + chk.wait + ' с' : 'Қорек жеткілікті'}</button>
          <button class="btn ${Aqua.app.tapFeed ? 'btn-on' : 'btn-ghost'}" data-act="tap-feed">${I('tap')} Нүктеге себу</button>
        </div>
        <p class="note">${I('tap')} «Нүктеге себу» қосулы болса, аквариумның кез келген жерін түртіңіз: қорек сол тұстағы су бетінен түседі.</p>
        <div class="mini-stats">
          <div><span>Тойымдылық*</span><div class="progress"><span style="width:${Math.round(st.stats.satiety * 100)}%"></span></div></div>
          <div><span>Соңғы қоректендіру</span><strong>${U.timeAgo(st.lastFed)}</strong></div>
        </div>
        <p class="note">${I('fish')} Бұл қоректі ерекше ұнататындар: ${fans.length ? U.esc(fans.join(', ')) : '—'}.</p>
        <p class="fine">* Шартты ойын көрсеткіші, нақты биологиялық өлшем емес.</p>`;
      return html;
    }

    // --- design
    designSheet() {
      const w = Aqua.world, st = Aqua.state;
      if (!w || !w.decor) return this.loadingNote();
      const tab = this.designTab;
      let html = `<div class="seg wide tabs">${[['themes', 'Тақырыптар'], ['decor', 'Декор'], ['ground', 'Топырақ']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="design-tab" data-val="${k}">${l}</button>`).join('')}</div>`;
      if (tab === 'themes') {
        html += '<div class="theme-grid">';
        for (const t of Aqua.data.themes) {
          html += `<button class="theme-card ${t.id === st.theme && !st.decor ? 'selected' : t.id === st.theme ? 'selected custom' : ''}" data-act="theme" data-id="${t.id}">
            <img src="${t.preview}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><div><strong>${U.esc(t.kk)}</strong><small>${U.esc(t.en)}</small><span>${U.esc(t.desc)}</span></div></button>`;
        }
        html += '</div><p class="fine">Тақырыпты ауыстырғанда балықтар сақталады, камера қайта қосылмайды.</p>';
      } else if (tab === 'ground') {
        html += '<div class="ground-grid">';
        const cur = w.currentGround;
        for (const [id, g] of Object.entries(Aqua.GROUND_TYPES)) {
          html += `<button class="ground-card ${id === cur ? 'selected' : ''}" data-act="ground" data-id="${id}"><span class="swatch" style="background-image:url('${g.tex}')"></span><strong>${U.esc(g.kk)}</strong></button>`;
        }
        html += '</div>';
      } else {
        const d = w.decor, types = Aqua.data.decor.types;
        const sel = d.selected;
        html += `<div class="sheet-toolbar"><div class="stat-big"><strong>${d.items.length}<small> / ${d.maxItems}</small></strong><span>декор</span></div>
          <button class="btn ${Aqua.app.decorEdit ? 'btn-on' : 'btn-ghost'} btn-sm" data-act="decor-edit">${I('hand')} Өңдеу режимі</button>
          <button class="btn btn-ghost btn-sm" data-act="decor-reset">${I('reset')} Тақырып</button></div>`;
        if (sel) {
          const t = types[sel.t];
          html += `<div class="editor glass-inner"><div class="editor-head"><strong>${U.esc(t.kk)}</strong>
              <div><button class="icon-btn sm" data-act="decor-next" data-val="-1" aria-label="Алдыңғы">${I('arrow-left')}</button><button class="icon-btn sm" data-act="decor-next" data-val="1" aria-label="Келесі">${I('arrow-right')}</button><button class="icon-btn sm" data-act="decor-deselect" aria-label="Таңдауды алу">${I('close')}</button></div></div>
            <div class="editor-grid">
              <div class="dpad">
                <button data-act="decor-move" data-dx="0" data-dz="-0.025" aria-label="Артқа" class="up">${I('arrow-up')}</button>
                <button data-act="decor-move" data-dx="-0.025" data-dz="0" aria-label="Солға" class="left">${I('arrow-left')}</button>
                <button data-act="decor-move" data-dx="0.025" data-dz="0" aria-label="Оңға" class="right">${I('arrow-right')}</button>
                <button data-act="decor-move" data-dx="0" data-dz="0.025" aria-label="Алға" class="down">${I('arrow-down')}</button>
              </div>
              <div class="editor-tools">
                <div class="tool-row"><span>Бұру</span><button class="icon-btn sm" data-act="decor-rot" data-val="-15">${I('rotate-l')}</button><button class="icon-btn sm" data-act="decor-rot" data-val="15">${I('rotate')}</button></div>
                <div class="tool-row"><span>Өлшем</span><button class="icon-btn sm" data-act="decor-scale" data-val="0.9">${I('minus')}</button><button class="icon-btn sm" data-act="decor-scale" data-val="1.1">${I('plus')}</button></div>
                <div class="tool-row colors">${t.palette.map((c, i) => `<button class="color-dot ${(sel.c === i || sel.c === c) ? 'on' : ''}" style="--c:${c}" data-act="decor-color" data-val="${i}" aria-label="Түс ${i + 1}"></button>`).join('')}</div>
                <button class="btn btn-danger btn-sm" data-act="decor-del">${I('trash')} Жою</button>
              </div></div>
            <p class="fine">${Aqua.app.decorEdit ? 'Сахнада объектіні саусақпен сүйреп жылжытуға болады.' : 'Сахнада сүйреу үшін «Өңдеу режимін» қосыңыз.'}</p></div>`;
        } else {
          html += `<p class="note">${I('hand')} Объектіні таңдау: «Өңдеу режимін» қосып, сахнадағы декорды түртіңіз немесе <button class="link" data-act="decor-next" data-val="1">келесісін таңдаңыз</button>.</p>`;
        }
        html += `<div class="chip-row">${Aqua.data.decor.categories.map(c => `<button class="chip-btn ${c.id === this.decorCat ? 'on' : ''}" data-act="decor-cat" data-val="${c.id}">${I(c.icon)} ${U.esc(c.kk)}</button>`).join('')}</div><div class="decor-grid">`;
        for (const [id, t] of Object.entries(types)) {
          if (t.category !== this.decorCat) continue;
          const n = d.items.filter(i => i.t === id).length;
          html += `<button class="decor-card" data-act="decor-add" data-id="${id}"><img src="assets/images/decor/${id}.png" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><strong>${U.esc(t.kk)}</strong><span>${n ? n + ' дана · ' : ''}${I('plus')} Қосу</span></button>`;
        }
        html += '</div>';
      }
      return html;
    }

    // --- light
    lightSheet() {
      const w = Aqua.world, st = Aqua.state;
      if (!w || !w.lighting) return this.loadingNote();
      const L = st.lighting, cur = w.lighting.presetId();
      const P = Aqua.LIGHT_PRESETS;
      let html = '<div class="light-grid">';
      for (const [id, p] of Object.entries(P)) {
        if (id === 'custom') continue;
        const bg = id === 'rgb_ocean' ? 'conic-gradient(from 90deg,#4fc8ff,#5a6dff,#a46bff,#ff6fc0,#3fe0c0,#4fc8ff)' : `radial-gradient(circle at 30% 25%, #fff 0%, ${p.key} 38%, ${p.ground} 100%)`;
        html += `<button class="light-card ${id === cur ? 'selected' : ''}" data-act="light-preset" data-id="${id}"><span class="light-swatch" style="background:${bg}"></span><strong>${p.kk}</strong><small>${p.label}</small></button>`;
      }
      const quick = ['#ffffff', '#9fd8ff', '#3fa0ff', '#20D9C5', '#7a5cff', '#ff6fc0', '#ffb060', '#6fe08a'];
      html += `</div><div class="row-label">Өз түсіңіз</div><div class="color-row">
          <label class="color-input ${cur === 'custom' ? 'selected' : ''}">${I('palette')}<input type="color" value="${L.color}" data-input="color" aria-label="Түс палитрасы"></label>
          ${quick.map(c => `<button class="color-dot ${cur === 'custom' && L.color.toLowerCase() === c.toLowerCase() ? 'on' : ''}" style="--c:${c}" data-act="light-swatch" data-val="${c}" aria-label="${c}"></button>`).join('')}
        </div>
        ${this.slider('brightness', 'Жарықтылық', L.brightness, 0.3, 1.5)}
        ${this.slider('ledIntensity', 'Сәндік жарық қарқыны', L.ledIntensity, 0, 1.5)}
        ${this.slider('rgbSpeed', 'Түстердің ауысу жылдамдығы', L.rgbSpeed, 0, 1)}
        ${this.toggle('rays', 'Жарық сәулелері', L.rays)}
        ${this.toggle('led', 'LED жарықтандыру', L.led)}
        <button class="btn btn-ghost" data-act="light-reset">${I('reset')} Стандартты жарықты қайтару</button>
        <p class="fine">Жарық түсі маржандарға, суға, құмдағы жарық ойнақтарына және балықтарға әсер етеді. Түнгі режимде балықтар көрінетіндей әлсіз жарықтандырылады.</p>`;
      return html;
    }
    slider(key, label, val, min, max) {
      return `<label class="slider"><span>${label}</span><input type="range" min="${min}" max="${max}" step="0.01" value="${val}" data-input="${key}"><output>${Math.round(val * 100)}%</output></label>`;
    }
    toggle(key, label, on) {
      return `<label class="toggle"><span>${label}</span><input type="checkbox" ${on ? 'checked' : ''} data-input="${key}"><i></i></label>`;
    }

    // --- explore
    exploreSheet() {
      if (!Aqua.data) return this.loadingNote();
      if (this.exploreId) {
        return `<button class="btn btn-ghost btn-sm back" data-act="explore-back">${I('arrow-left')} Коллекция</button>` + Aqua.Explorer.cardHTML(this.exploreId);
      }
      return `<button class="ocean-cta" data-act="ocean-view">${I('waves')}<span><strong>Мұхитқа саяхат</strong><small>Ocean View: рифті ішінен интерактивті 3D көру (VR көзілдіріксіз)</small></span>${I('arrow-right')}</button>` +
        Aqua.Explorer.collectionHTML();
    }
    openExplore(id) {
      if (this.exploreId !== id) { const sb = $('#sheetBody', this.root); if (sb) sb.scrollTop = 0; }
      this.exploreId = id;
      const isNew = Aqua.Explorer.open(id);
      if (this.sheet !== 'explore') this.openSheet('explore'); else this.renderSheet();
      if (isNew) this.toast('Жаңа түр коллекцияға қосылды: ' + Aqua.Explorer.progressText(), 'success');
    }
    mountViewer() {
      this.disposeViewer();
      const c = $('.fish-viewer', this.root);
      const sp = Aqua.data.fish.find(s => s.id === this.exploreId);
      if (!c || !sp) return;
      try { this.viewer = new Aqua.FishViewer(c); this.viewer.show(sp); }
      catch (e) { console.warn(e); c.parentElement.innerHTML = '<img class="viewer-fallback" src="' + sp.preview + '" alt="">'; }
    }
    disposeViewer() { if (this.viewer) { this.viewer.dispose(); this.viewer = null; } }

    // --- settings
    settingsSheet() {
      const st = Aqua.state, w = Aqua.world;
      if (!w || !w.fish) return this.loadingNote();
      const s = this.statusData();
      const otherMode = this.mode === 'ar' ? ['demo.html', 'cube', '3D режим'] : ['ar.html', 'camera', 'AR режимі'];
      return `<div class="status-grid">
          ${this.stat('fish', 'Балықтар', s.fish)}${this.stat('layers', 'Түрлер', s.species)}${this.stat('design', 'Тақырып', s.theme)}${this.stat('light', 'Жарық', s.light)}
          ${this.stat('coral', 'Декор', s.decor)}${this.stat('clock', 'Соңғы қорек', s.fed)}${this.stat('explore', 'Зерттелді', s.explored)}${this.stat('gauge', 'Сапа', s.quality)}
        </div>
        <div class="row-label">Шартты ойын көрсеткіштері</div>
        <div class="mini-stats three">
          <div><span>${I('food')} Тойымдылық</span><div class="progress"><span style="width:${Math.round(st.stats.satiety * 100)}%"></span></div></div>
          <div><span>${I('drop')} Су тазалығы</span><div class="progress"><span style="width:${Math.round(st.stats.clarity * 100)}%"></span></div></div>
          <div><span>${I('heart')} Аквариум күйі</span><div class="progress"><span style="width:${Math.round(s.health * 100)}%"></span></div></div>
        </div>
        <p class="fine">Бұл көрсеткіштер ойын элементі ғана, нақты биологиялық өлшем емес.</p>
        <div class="row-label">Аквариум өлшемі</div>
        <div class="size-grid">${SIZES.map(z => `<button class="size-card ${st.size === z.id ? 'selected' : ''}" data-act="size" data-val="${z.id}"><strong>${z.kk}</strong><small>${z.sub}</small></button>`).join('')}</div>
        <div class="row-label">Графика сапасы</div>
        <div class="seg wide">${[['low', 'Low'], ['medium', 'Medium'], ['high', 'High']].map(([k, l]) => `<button class="${st.effects.quality === k ? 'on' : ''}" data-act="quality" data-val="${k}">${l}</button>`).join('')}</div>
        <div class="row-label">Су асты әсерлері</div>
        ${this.toggle('bubbles', 'Көпіршіктер', st.effects.bubbles)}${this.toggle('particles', 'Судағы бөлшектер', st.effects.particles)}
        ${this.toggle('caustics', 'Құмдағы жарық ойнақтары', st.effects.caustics)}${this.toggle('backPanel', 'Артқы фон', st.effects.backPanel)}
        <div class="row-label">Дыбыс</div>
        ${this.toggle('sound', 'Атмосфералық дыбыс', st.audio.enabled)}${this.slider('volume', 'Дыбыс деңгейі', st.audio.volume, 0, 1)}
        <div class="row-label">Менің аквариумым</div>
        <div class="btn-grid">
          <button class="btn btn-primary" data-act="save">${I('save')} Аквариумды сақтау</button>
          <button class="btn btn-ghost" data-act="load" ${Aqua.Storage.hasSaved() ? '' : 'disabled'}>${I('folder')} Менің аквариумым</button>
          <button class="btn btn-ghost" data-act="new">${I('new')} Жаңа аквариум</button>
          <button class="btn btn-danger" data-act="reset">${I('reset')} Қалпына келтіру</button>
        </div>
        <div class="row-label">Режимдер</div>
        <div class="btn-grid">
          ${this.mode !== 'ocean' ? `<button class="btn btn-ghost" data-act="ocean-view">${I('waves')} Мұхитқа саяхат</button>` : ''}
          <button class="btn btn-ghost" data-act="go" data-href="${otherMode[0]}">${I(otherMode[1])} ${otherMode[2]}</button>
          <button class="btn btn-ghost" data-act="go" data-href="explorer.html">${I('explore')} Ocean Explorer беті</button>
          <button class="btn btn-ghost" data-act="go" data-href="index.html">${I('home')} Басты бет</button>
        </div>`;
    }
    stat(icon, label, value) { return `<div class="stat">${I(icon)}<span>${label}</span><strong>${U.esc(value)}</strong></div>`; }
    loadingNote() { return '<p class="note">Аквариум жүктелуде…</p>'; }

    statusData() {
      const st = Aqua.state, w = Aqua.world;
      const theme = Aqua.data.themes.find(t => t.id === st.theme);
      const lp = Aqua.LIGHT_PRESETS[w.lighting ? w.lighting.presetId() : 'aqua'];
      const s = st.stats;
      return {
        fish: w.fish ? w.fish.count() + ' / ' + w.fish.max : '—',
        species: w.fish ? String(w.fish.speciesCount()) : '—',
        theme: (theme ? theme.kk : '—') + (st.decor ? ' (жеке)' : ''),
        light: lp ? lp.kk : '—',
        decor: w.decor ? String(w.decor.countVisible()) : '—',
        fed: U.timeAgo(st.lastFed),
        explored: Aqua.Explorer.progressText(),
        quality: st.effects.quality.toUpperCase(),
        health: U.clamp(s.satiety * 0.45 + s.clarity * 0.55, 0, 1)
      };
    }

    renderMiniStatus() {
      const el = $('#miniStatus', this.root);
      if (!el || !Aqua.state || !Aqua.data || !Aqua.world || !Aqua.world.fish) return;
      const s = this.statusData();
      const open = el.classList.contains('open');
      el.innerHTML = `<span class="ms-line">${I('fish')}<b>${s.fish}</b><i></i>${I('layers')}<b>${s.species}</b><i></i>${I('light')}<b>${U.esc(s.light)}</b>${I('chevron', 'chev')}</span>` +
        (open ? `<span class="ms-more"><span>Тақырып: <b>${U.esc(s.theme)}</b></span><span>Декор: <b>${s.decor}</b></span><span>Соңғы қорек: <b>${s.fed}</b></span><span>Зерттелді: <b>${s.explored}</b></span><span>Күйі*: <b>${Math.round(s.health * 100)}%</b></span><small>* шартты ойын көрсеткіші</small></span>` : '');
    }
    toggleStatus() {
      const el = $('#miniStatus', this.root);
      el.classList.toggle('open'); el.setAttribute('aria-expanded', el.classList.contains('open'));
      this.renderMiniStatus();
    }

    renderSelected(f) {
      const el = $('#selectedChip', this.root);
      if (!f) { el.hidden = true; return; }
      const follow = Aqua.app.following;
      el.hidden = false;
      el.innerHTML = `<img src="${f.sp.preview}" alt="" onerror="this.style.visibility='hidden'"><div><strong>${U.esc(f.sp.kk)}</strong><span id="selState">${Aqua.FISH_STATE_KK[f.agent.state] || ''}</span></div>
        ${this.mode !== 'ar' ? `<button class="icon-btn sm ${follow ? 'on' : ''}" data-act="sel-follow" aria-label="Бақылау">${I('follow')}</button>` : ''}
        <button class="icon-btn sm" data-act="sel-next" aria-label="Келесі балық">${I('arrow-right')}</button>
        <button class="icon-btn sm" data-act="sel-info" aria-label="Ақпарат">${I('info')}</button>
        <button class="icon-btn sm" data-act="sel-remove" aria-label="Осы балықты жою">${I('trash')}</button>
        <button class="icon-btn sm" data-act="sel-close" aria-label="Жабу">${I('close')}</button>`;
    }
    updateSelectedState(f) {
      const s = $('#selState', this.root);
      if (s && f) s.textContent = Aqua.FISH_STATE_KK[f.agent.state] || '';
    }

    // ------------------------------------------------------------ status pill, banner, toasts, modal
    setStatus(text, kind) {
      const p = $('#statusPill', this.root); if (!p) return;
      $('#statusText', this.root).textContent = text;
      p.className = 'status-pill ' + (kind || '');
    }
    banner(html, kind) {
      const b = $('#banner', this.root); if (!b) return;
      if (!html) { b.hidden = true; return; }
      b.hidden = false; b.className = 'banner glass ' + (kind || ''); b.innerHTML = html;
    }
    toast(msg, kind, ms, action) {
      const box = $('#toasts', this.root); if (!box) return;
      const t = document.createElement('div');
      const icon = { success: 'check', warn: 'warning', error: 'warning', info: 'info' }[kind || 'info'];
      t.className = 'toast glass ' + (kind || 'info');
      let actionHtml = '';
      if (action) {
        const tid = U.uid(); this._toastActions = this._toastActions || {}; this._toastActions[tid] = action.fn;
        actionHtml = `<button class="btn btn-sm btn-primary" data-act="toast-action" data-tid="${tid}">${U.esc(action.label)}</button>`;
      }
      t.innerHTML = I(icon) + '<span>' + U.esc(msg) + '</span>' + actionHtml;
      box.appendChild(t);
      while (box.children.length > 3) box.removeChild(box.firstChild);
      requestAnimationFrame(() => t.classList.add('show'));
      setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, ms || (action ? 6500 : 2800));
    }
    confirm(text, okLabel, fn, danger) {
      const m = $('#modal', this.root);
      this._modalOk = fn;
      m.innerHTML = `<div class="modal-card glass" role="dialog" aria-modal="true"><div class="modal-icon">${I(danger ? 'warning' : 'info')}</div><p>${U.esc(text)}</p>
        <div class="btn-row"><button class="btn btn-ghost" data-act="modal-cancel">Бас тарту</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="modal-ok">${U.esc(okLabel)}</button></div></div>`;
      m.hidden = false;
    }
    closeModal() { const m = $('#modal', this.root); m.hidden = true; m.innerHTML = ''; this._modalOk = null; }

    fatal(title, text, actions) {
      const el = document.createElement('div');
      el.className = 'fatal';
      el.innerHTML = `<div class="fatal-card glass"><div class="modal-icon">${I('warning')}</div><h2>${U.esc(title)}</h2><p>${U.esc(text)}</p><div class="btn-col">${(actions || []).map(a => `<a class="btn ${a.primary ? 'btn-primary' : 'btn-ghost'}" href="${a.href}">${U.esc(a.label)}</a>`).join('')}</div></div>`;
      document.body.appendChild(el);
      const l = $('#loading', this.root); if (l) l.classList.add('done');
    }
  }
  Aqua.UIManager = UIManager;
})();
