export const game = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
<meta name="theme-color" content="#2a2a3a" />
<title>Lexi Leap</title>
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #2a2a3a; overflow: hidden; touch-action: none; -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent; }
  #game { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
  #game canvas { display: block; }
  .err { color: #e8e8ff; font-family: Verdana, sans-serif; text-align: center; padding-top: 38vh; font-size: 16px; line-height: 1.7; }
</style>
</head>
<body>
<div id="game"></div>
<script src="https://cdn.jsdelivr.net/npm/phaser@3.80.1/dist/phaser.min.js"></script>
<script>
"use strict";
/* LEXI LEAP - guess the hidden five-letter word in six tries.
   Green = right letter, right spot. Yellow = in the word,
   wrong spot. Solve three words to win. */
(function () {
  var W = 450, H = 800;
  var FONT = '"Arial Rounded MT Bold","Segoe UI",Verdana,Arial,sans-serif';
  var LS_KEY = 'lexileap_best';
  var WORDS = ['CRANE', 'LIGHT', 'MOUSE', 'TIGER', 'STONE', 'FLAME', 'BRICK', 'WATER', 'QUEST', 'PIXEL'];
  var MAXG = 6;
  var CELL = 52, GRID_X0 = (W - 5 * 58) / 2, GRID_Y0 = 150;

  function loadBest() { try { var v = parseInt(localStorage.getItem(LS_KEY) || '0', 10); return (Number.isFinite(v) && v > 0) ? v : 0; } catch (e) { return 0; } }
  function saveBest(v) { try { localStorage.setItem(LS_KEY, String(v)); } catch (e) {} }

  var SFX = function () { this.ctx = null; };
  SFX.prototype.unlock = function () { try { if (!this.ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) this.ctx = new AC(); } if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(function () {}); } catch (e) { this.ctx = null; } };
  SFX.prototype.ok = function () { return this.ctx && this.ctx.state === 'running'; };
  SFX.prototype.tone = function (f, d, type, v, slide, delay) {
    if (!this.ok()) return;
    var t0 = this.ctx.currentTime + (delay || 0);
    var o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t0 + d);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v || 0.22, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(t0); o.stop(t0 + d + 0.05);
  };
  SFX.prototype.click = function () { this.tone(700, 0.05, 'sine', 0.16); };
  SFX.prototype.good = function () { this.tone(660, 0.16, 'sine', 0.2, 880); };
  SFX.prototype.bad = function () { this.tone(190, 0.14, 'sawtooth', 0.14, 130); };
  SFX.prototype.win = function () { var self = this; [523, 659, 784, 1047, 1319].forEach(function (f, i) { self.tone(f, 0.22, 'triangle', 0.22, null, i * 0.11); }); };
  SFX.prototype.over = function () { this.tone(392, 0.2, 'sine', 0.26); this.tone(311, 0.24, 'sine', 0.26, null, 0.16); this.tone(233, 0.4, 'sine', 0.26, null, 0.32); };

  function makeTextures(scene) {
    var g1 = scene.add.graphics(); g1.fillStyle(0xffffff, 1); g1.fillCircle(12, 12, 11); g1.generateTexture('p_circle', 24, 24); g1.destroy();
    var g2 = scene.add.graphics(); g2.fillStyle(0xffffff, 1); g2.fillRoundedRect(0, 0, 14, 14, 4); g2.generateTexture('p_sq', 14, 14); g2.destroy();
  }
  function makeBg(scene, grad, blobs) {
    var tex = scene.textures.createCanvas('bg', W, H);
    var ctx = tex.getContext();
    var grd = ctx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, grad[0]); grd.addColorStop(0.55, grad[1]); grd.addColorStop(1, grad[2]);
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H); tex.refresh();
    scene.add.image(0, 0, 'bg').setOrigin(0, 0).setDepth(-100);
    scene.rebuildAmbient = function () {
      if (scene.bgC) scene.bgC.destroy(true);
      scene.bgC = scene.add.container(0, 0).setDepth(-90);
      for (var i = 0; i < blobs.length; i++) {
        var b = blobs[i];
        var img = scene.add.image(b[0], b[1], 'p_circle').setScale(b[2]).setAlpha(b[3]).setTint(b[4]);
        scene.bgC.add(img);
        scene.tweens.add({ targets: img, x: b[0] + 40, y: b[1] - 36, duration: b[5], yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      }
    };
    scene.rebuildAmbient();
  }
  function hueTile(g, size, hue) {
    g.fillStyle(Phaser.Display.Color.HSLToColor(hue / 360, 0.5, 0.52).color, 1);
    g.fillRoundedRect(-size / 2, -size / 2, size, size, 10);
    g.fillStyle(Phaser.Display.Color.HSLToColor(hue / 360, 0.5, 0.66).color, 1);
    g.fillRoundedRect(-size / 2 + 3, -size / 2 + 3, size - 6, size * 0.3, 7);
    g.lineStyle(2, Phaser.Display.Color.HSLToColor(hue / 360, 0.5, 0.32).color, 0.85);
    g.strokeRoundedRect(-size / 2 + 1, -size / 2 + 1, size - 2, size - 2, 10);
  }

  var LexiLeap = new Phaser.Class({
    Extends: Phaser.Scene,
    initialize: function LexiLeap() { Phaser.Scene.call(this, { key: 'game' }); },
    create: function () {
      makeTextures(this);
      makeBg(this, ['#36364e', '#2a2a3a', '#191926'], [[90, 130, 13, 0.05, 0x8a8aff, 5600], [370, 520, 16, 0.04, 0x5a5ad9, 6600]]);
      this.sfx = new SFX();
      this.best = loadBest();
      this.menuC = null; this.overC = null; this.playC = null;
      this.MENU_WORDS = ['LEXI', 'LEAP'];
      this.state = 'menu';
      this.buildHud();
      this.showMenu();
      this.input.on('pointerdown', this.onDown, this);
      // hidden-boot defense: some panes boot the scene while hidden so the
      // loop callback and sys.sceneUpdate stay NOOPs; drive update via the
      // UPDATE event instead so the game can never freeze on a dark canvas
      var self = this;
      this.sys.events.on('update', function (t, d) { self.update(t, d); });
      this.time.delayedCall(1, function () { self.sys.sceneUpdate = function () {}; });
    },
    buildHud: function () {
      this.scoreTxt = this.add.text(W / 2, 58, '', { fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setDepth(100).setVisible(false);
      this.scoreTxt.setShadow(0, 3, 'rgba(0,0,0,0.35)', 6, true, true);
      this.subTxt = this.add.text(W / 2, 104, '', { fontFamily: FONT, fontSize: '16px', fontStyle: 'bold', color: '#8a8ac8' }).setOrigin(0.5).setDepth(100).setVisible(false);
    },
    burst: function (x, y, tint, count) {
      var em = this.add.particles(0, 0, 'p_circle', { speed: { min: 50, max: 200 }, angle: { min: 0, max: 360 }, lifespan: { min: 300, max: 540 }, scale: { start: 0.8, end: 0 }, tint: tint, emitting: false }).setDepth(140);
      em.explode(count || 10, x, y);
      this.time.delayedCall(800, function () { em.destroy(); });
    },
    showMenu: function () {
      this.clearAll();
      this.state = 'menu';
      this.scoreTxt.setVisible(false); this.subTxt.setVisible(false);
      var c = this.add.container(0, 0).setDepth(60);
      this.menuC = c;
      var words = this.MENU_WORDS, li = 0;
      for (var r = 0; r < words.length; r++) {
        var n = words[r].length, gap = 7;
        var size = Math.min(52, Math.floor((W - 60 - (n - 1) * gap) / n));
        var total = n * size + (n - 1) * gap;
        var x0 = W / 2 - total / 2 + size / 2;
        var yy = 250 + r * (size + 14) - (words.length - 1) * (size + 14) / 2;
        for (var i = 0; i < n; i++) {
          li++;
          var g = this.add.graphics(); hueTile(g, size, (245 + li * 20) % 360);
          g.setPosition(x0 + i * (size + gap), yy).setScale(0);
          var t = this.add.text(x0 + i * (size + gap), yy, words[r][i], { fontFamily: FONT, fontSize: Math.floor(size * 0.56) + 'px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setAlpha(0);
          t.setShadow(0, 3, 'rgba(0,0,0,0.4)', 6, true, true);
          c.add([g, t]);
          this.tweens.add({ targets: g, scale: { from: 0, to: 1 }, duration: 420, delay: 120 + li * 55, ease: 'Back.Out' });
          this.tweens.add({ targets: t, alpha: { from: 0, to: 1 }, duration: 300, delay: 180 + li * 55 });
          this.tweens.add({ targets: [g, t], y: yy - 8, duration: 1000, delay: 1250 + li * 40, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
        }
      }
      var tag1 = this.add.text(W / 2, 402, 'Guess the 5-letter word in 6 tries', { fontFamily: FONT, fontSize: '17px', fontStyle: 'bold', color: '#c9c9f0' }).setOrigin(0.5).setAlpha(0);
      var tag2 = this.add.text(W / 2, 426, 'Green = right spot, yellow = wrong spot', { fontFamily: FONT, fontSize: '13px', color: '#7a7ab8' }).setOrigin(0.5).setAlpha(0);
      c.add([tag1, tag2]);
      this.tweens.add({ targets: [tag1, tag2], alpha: { from: 0, to: 1 }, duration: 400, delay: 800 });
      if (this.best > 0) {
        var chip = this.add.graphics();
        chip.fillStyle(0xffffff, 0.1); chip.fillRoundedRect(-100, -21, 200, 42, 21);
        chip.lineStyle(1.5, 0xffffff, 0.22); chip.strokeRoundedRect(-100, -21, 200, 42, 21);
        chip.setPosition(W / 2, 478);
        var bt = this.add.text(W / 2, 478, 'BEST WORDS  ' + this.best + '/3', { fontFamily: FONT, fontSize: '16px', fontStyle: 'bold', color: '#ffd166' }).setOrigin(0.5);
        c.add([chip, bt]);
      }
      var tp = this.add.text(W / 2, 556, 'TAP TO PLAY', { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setAlpha(0);
      tp.setShadow(0, 3, 'rgba(0,0,0,0.4)', 6, true, true);
      c.add(tp);
      this.tweens.add({ targets: tp, alpha: { from: 0, to: 1 }, duration: 300, delay: 650 });
      this.tweens.add({ targets: tp, scale: 1.07, duration: 620, yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: 950 });
    },
    clearAll: function () {
      if (this.menuC) { this.menuC.destroy(true); this.menuC = null; }
      if (this.overC) { this.overC.destroy(true); this.overC = null; }
      if (this.playC) { this.playC.destroy(true); this.playC = null; }
      this.tweens.killAll();
      this.time.removeAllEvents();
      this.rebuildAmbient();
    },
    startGame: function () {
      this.clearAll();
      this.state = 'play';
      this.wordIdx = 0;
      this.picked = [];
      var pool = WORDS.slice();
      this.answers = [];
      for (var i = 0; i < 3; i++) {
        var k = Phaser.Math.Between(0, pool.length - 1);
        this.answers.push(pool[k]);
        pool.splice(k, 1);
      }
      this.keyState = {};
      this.playC = this.add.container(0, 0).setDepth(5);
      this.scoreTxt.setVisible(true); this.subTxt.setVisible(true);
      this.buildRound();
      this.sfx.tone(440, 0.12, 'triangle', 0.22, 660);
    },
    buildRound: function () {
      var self = this;
      if (this.roundC) this.roundC.destroy(true);
      this.roundC = this.add.container(0, 0).setDepth(6);
      this.playC.add(this.roundC);
      this.answer = this.answers[this.wordIdx];
      this.guessNo = 0;
      this.cur = '';
      // grid cells 5 x 6
      this.cells = [];
      for (var r = 0; r < MAXG; r++) {
        var row = [];
        for (var c = 0; c < 5; c++) {
          var g = this.add.graphics();
          g.lineStyle(2.5, 0x5a5a8a, 1);
          g.strokeRoundedRect(GRID_X0 + c * 58 + 2, GRID_Y0 + r * 58 + 2, CELL, CELL, 10);
          this.roundC.add(g);
          var t = this.add.text(GRID_X0 + c * 58 + 2 + CELL / 2, GRID_Y0 + r * 58 + 2 + CELL / 2, '', { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setDepth(12);
          this.roundC.add(t);
          row.push({ g: g, t: t, ch: null });
        }
        this.cells.push(row);
      }
      // keyboard
      this.keys = {};
      var rowsK = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
      var ky = 520;
      for (var kr = 0; kr < rowsK.length; kr++) {
        var kk = rowsK[kr];
        var kw = kr === 2 ? 40 : 38;
        var total = kk.length * kw + (kk.length - 1) * 5;
        var kx0 = W / 2 - total / 2 + kw / 2;
        for (var ki = 0; ki < kk.length; ki++) {
          this.makeKey(kk[ki], kx0 + ki * (kw + 5), ky + kr * 52, kw, 44);
        }
      }
      this.makeKey('ENTER', W / 2 - 116, ky + 3 * 52, 104, 44, 16);
      this.makeKey('DEL', W / 2 + 66, ky + 3 * 52, 90, 44, 16);
      this.updateHud();
    },
    makeKey: function (label, x, y, w, h, radius) {
      var self = this;
      var c = this.add.container(x, y).setDepth(14);
      var g = this.add.graphics();
      g.fillStyle(0x4a4a7a, 1);
      g.fillRoundedRect(-w / 2, -h / 2, w, h, radius || 9);
      g.lineStyle(2, 0x6a6aa8, 0.9);
      g.strokeRoundedRect(-w / 2, -h / 2, w, h, radius || 9);
      var t = this.add.text(0, 1, label.length === 1 ? label : label, { fontFamily: FONT, fontSize: label.length === 1 ? '20px' : '14px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5);
      c.add([g, t]);
      c.setInteractive(new Phaser.Geom.Rectangle(-w / 2, -h / 2, w, h), Phaser.Geom.Rectangle.Contains);
      c.on('pointerdown', function () { self.sfx.unlock(); self.sfx.click(); self.pressKey(label); });
      this.roundC.add(c);
      if (label.length === 1) this.keys[label] = { c: c, g: g, t: t };
    },
    setKeyColor: function (ch, color) {
      var k = this.keys[ch];
      if (!k) return;
      var order = { gray: 0, yellow: 1, green: 2 };
      if (k.color && order[k.color] >= order[color]) return;
      k.color = color;
      k.g.clear();
      var fills = { gray: 0x3a3a4e, yellow: 0xd9a83f, green: 0x4aa84e };
      k.g.fillStyle(fills[color], 1);
      k.g.fillRoundedRect(-19, -22, 38, 44, 9);
      k.g.lineStyle(2, 0x6a6aa8, 0.9);
      k.g.strokeRoundedRect(-19, -22, 38, 44, 9);
    },
    pressKey: function (k) {
      if (this.state !== 'play' || this.locked) return;
      if (k === 'DEL') {
        if (this.cur.length) {
          this.cur = this.cur.slice(0, -1);
          this.cells[this.guessNo][this.cur.length].t.setText('');
          this.cells[this.guessNo][this.cur.length].ch = null;
        }
        return;
      }
      if (k === 'ENTER') {
        if (this.cur.length < 5) { this.sfx.bad(); return; }
        this.submit();
        return;
      }
      if (this.cur.length < 5) {
        this.cur += k;
        var cell = this.cells[this.guessNo][this.cur.length - 1];
        cell.ch = k;
        cell.t.setText(k);
        cell.t.setScale(0.7);
        this.tweens.add({ targets: cell.t, scale: 1, duration: 120, ease: 'Back.Out' });
      }
    },
    submit: function () {
      var self = this;
      var guess = this.cur;
      var ans = this.answer;
      var row = this.guessNo;
      var result = [];
      var pool = ans.split('');
      // greens first
      var i;
      for (i = 0; i < 5; i++) {
        if (guess[i] === ans[i]) { result[i] = 'green'; pool[pool.indexOf(guess[i])] = null; }
        else result[i] = null;
      }
      for (i = 0; i < 5; i++) {
        if (result[i]) continue;
        var j = pool.indexOf(guess[i]);
        if (j >= 0) { result[i] = 'yellow'; pool[j] = null; }
        else result[i] = 'gray';
      }
      this.locked = true;
      for (i = 0; i < 5; i++) {
        (function (ci) {
          self.time.delayedCall(ci * 160, function () {
            var cell = self.cells[row][ci];
            var fills = { green: 0x4aa84e, yellow: 0xd9a83f, gray: 0x3a3a4e };
            cell.g.clear();
            cell.g.fillStyle(fills[result[ci]], 1);
            cell.g.fillRoundedRect(GRID_X0 + ci * 58 + 2, GRID_Y0 + row * 58 + 2, CELL, CELL, 10);
            self.setKeyColor(guess[ci], result[ci]);
            self.tweens.add({ targets: cell.t, scale: { from: 1.15, to: 1 }, duration: 150, ease: 'Quad.out' });
            self.sfx.tone(380 + ci * 60, 0.08, 'triangle', 0.14);
          });
        })(i);
      }
      this.time.delayedCall(5 * 160 + 200, function () {
        self.locked = false;
        self.cur = '';
        var solved = result.every(function (r2) { return r2 === 'green'; });
        if (solved) {
          self.sfx.good();
          for (var c2 = 0; c2 < 5; c2++) self.burst(GRID_X0 + c2 * 58 + 2 + CELL / 2, GRID_Y0 + row * 58 + 2 + CELL / 2, [0x4aa84e, 0xffffff], 6);
          self.wordDone();
          return;
        }
        self.guessNo++;
        if (self.guessNo >= MAXG) self.loseGame();
        else self.updateHud();
      });
    },
    wordDone: function () {
      var self = this;
      var done = this.wordIdx + 1;
      if (done > this.best) { this.best = done; saveBest(this.best); }
      if (done >= 3) {
        this.state = 'won';
        this.sfx.win();
        this.time.delayedCall(650, this.showModal.bind(this, true, 'LEXICON LEGEND!', [
          { label: 'WORDS', value: '3 / 3', big: true }
        ]), [], this);
        return;
      }
      var t = this.add.text(W / 2, 420, 'WORD ' + (this.wordIdx + 2), { fontFamily: FONT, fontSize: '46px', fontStyle: 'bold', color: '#8a8aff' }).setOrigin(0.5).setDepth(160).setScale(0.5).setAlpha(0);
      t.setShadow(0, 4, 'rgba(0,0,0,0.4)', 8, true, true);
      this.tweens.add({ targets: t, scale: { from: 0.5, to: 1.1 }, alpha: { from: 0, to: 1 }, duration: 380, ease: 'Back.Out' });
      this.tweens.add({ targets: t, alpha: 0, delay: 850, duration: 300, onComplete: function () { t.destroy(); } });
      this.time.delayedCall(1000, function () { self.wordIdx++; self.buildRound(); });
    },
    loseGame: function () {
      var self = this;
      this.state = 'over';
      this.sfx.over();
      var t = this.add.text(W / 2, 480, 'It was ' + this.answer, { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#ffd166' }).setOrigin(0.5).setDepth(160);
      this.time.delayedCall(700, this.showModal.bind(this, false, 'OUT OF TRIES', [
        { label: 'THE WORD WAS', value: this.answer, big: true }
      ]), [], this);
    },
    updateHud: function () {
      this.scoreTxt.setText('WORD ' + (this.wordIdx + 1) + '/3');
      this.subTxt.setText('TRY ' + (this.guessNo + 1) + '/' + MAXG + '   BEST ' + this.best + '/3');
    },
    onDown: function (p) {
      this.sfx.unlock();
      if (this.state === 'menu') { this.startGame(); return; }
    },
    showModal: function (win, headline, rows) {
      var self = this;
      this.state = 'over';
      var c = this.add.container(0, 0).setDepth(300);
      this.overC = c;
      var overlay = this.add.rectangle(W / 2, H / 2, W, H, 0x05071c, 0.62).setAlpha(0);
      c.add(overlay);
      this.tweens.add({ targets: overlay, alpha: { from: 0, to: 1 }, duration: 260 });
      var pw = 332, ph = 440, py = 380;
      var pc = this.add.container(W / 2, py).setAlpha(0).setScale(0.82);
      c.add(pc);
      var panelG = this.add.graphics();
      panelG.fillStyle(0x28283e, 0.97);
      panelG.fillRoundedRect(-pw / 2, -ph / 2, pw, ph, 26);
      panelG.lineStyle(2, 0x5a5a9a, 0.9);
      panelG.strokeRoundedRect(-pw / 2 + 1, -ph / 2 + 1, pw - 2, ph - 2, 26);
      panelG.fillStyle(0xffffff, 0.05);
      panelG.fillRoundedRect(-pw / 2 + 12, -ph / 2 + 12, pw - 24, 64, 16);
      pc.add(panelG);
      var hl = this.add.text(0, -172, headline, { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: win ? '#ffd166' : '#ffffff' }).setOrigin(0.5);
      hl.setShadow(0, 3, 'rgba(0,0,0,0.4)', 6, true, true);
      pc.add(hl);
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i], yL = -118 + i * 76;
        var lab = this.add.text(0, yL, row.label, { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#7a7ab8' }).setOrigin(0.5).setAlpha(0.9);
        var val = this.add.text(0, yL + 34, row.value, { fontFamily: FONT, fontSize: row.big ? '36px' : '24px', fontStyle: 'bold', color: row.big ? (win ? '#ffe08a' : '#ffffff') : '#c9c9f0' }).setOrigin(0.5);
        pc.add([lab, val]);
      }
      var retry = this.makeButton(0, 124, 252, 58, win ? 'PLAY AGAIN' : 'RETRY', 1, function () { self.overC.destroy(true); self.overC = null; self.startGame(); });
      var menu = this.makeButton(0, 196, 252, 44, 'MENU', 0, function () { self.overC.destroy(true); self.overC = null; self.showMenu(); });
      pc.add([retry, menu]);
      var sfFix = function (obj) { if (obj.setScrollFactor) obj.setScrollFactor(0); if (obj.list) for (var i = 0; i < obj.list.length; i++) sfFix(obj.list[i]); };
      sfFix(c);
      this.tweens.add({ targets: pc, alpha: { from: 0, to: 1 }, scale: { from: 0.82, to: 1 }, duration: 320, ease: 'Back.Out' });
      if (win) this.confetti();
    },
    makeButton: function (x, y, w, h, label, kind, cb) {
      var c = this.add.container(x, y);
      var g = this.add.graphics();
      var main = kind === 1;
      var base = main ? 0x8a8aff : 0x3c3c5e;
      var dark = main ? 0x5a5ad9 : 0x2a2a44;
      var draw = function (down) {
        g.clear();
        g.fillStyle(0x000000, 0.28); g.fillRoundedRect(-w / 2, -h / 2 + 4, w, h, h / 2);
        g.fillStyle(down ? dark : base, 1); g.fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
        g.fillStyle(0xffffff, down ? 0.1 : 0.18); g.fillRoundedRect(-w / 2 + 4, -h / 2 + 3, w - 8, h * 0.42, h * 0.2);
        g.lineStyle(2, main ? 0xb0b0ff : 0x5a5a9a, 0.9); g.strokeRoundedRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, h / 2);
      };
      draw(false);
      var t = this.add.text(0, 1, label, { fontFamily: FONT, fontSize: (h >= 52 ? '22px' : '19px'), fontStyle: 'bold', color: main ? '#20204a' : '#c9c9f0' }).setOrigin(0.5);
      t.setShadow(0, 2, 'rgba(0,0,0,0.25)', 4, true, true);
      c.add([g, t]);
      c.setInteractive(new Phaser.Geom.Rectangle(-w / 2, -h / 2, w, h), Phaser.Geom.Rectangle.Contains);
      c.on('pointerdown', function () { draw(true); c.setScale(0.95); this.sfx.unlock(); this.sfx.click(); }, this);
      c.on('pointerout', function () { draw(false); c.setScale(1); });
      c.on('pointerup', function () { draw(false); c.setScale(1); cb(); });
      return c;
    },
    confetti: function () {
      var em = this.add.particles(0, 0, 'p_sq', { speed: { min: 130, max: 360 }, angle: { min: 205, max: 335 }, gravityY: 520, lifespan: { min: 900, max: 1700 }, scale: { start: 1, end: 0.15 }, rotate: { start: 0, end: 360 }, tint: [0xffd166, 0xef476f, 0x06d6a0, 0x4cc9f0, 0xff9770, 0xffffff], emitting: false }).setDepth(330);
      em.explode(24, W * 0.3, 240);
      em.explode(24, W * 0.7, 240);
      this.time.delayedCall(2000, function () { em.destroy(); });
    }
  });

  if (window.Phaser) {
    var game = new Phaser.Game({
      type: Phaser.AUTO, parent: 'game', width: W, height: H,
      backgroundColor: '#2a2a3a', banner: false, audio: { noAudio: true },
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      render: { antialias: true }, scene: [LexiLeap]
    });
    window.G = { get scene() { return game.scene.getScene('game'); } };
  } else {
    document.getElementById('game').innerHTML = '<div class="err">Needs internet: Phaser CDN could not be loaded.<br>Please reconnect and refresh the page.</div>';
  }
})();
</script>
</body>
</html>
`;
