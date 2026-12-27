export const game = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
<meta name="theme-color" content="#0b1020" />
<title>Meteor Dodge</title>
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #0b1020; overflow: hidden; touch-action: none; -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent; }
  #game { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
  #game canvas { display: block; }
  .err { color: #c8d6ff; font-family: Verdana, sans-serif; text-align: center; padding-top: 38vh; font-size: 16px; line-height: 1.7; }
</style>
</head>
<body>
<div id="game"></div>
<script crossorigin="anonymous" src="https://cdn.jsdelivr.net/npm/phaser@3.80.1/dist/phaser.min.js?nc=1797336797055"></script>
<script>
"use strict";
/* METEOR DODGE - drag your ship anywhere in the lower sky.
   Meteors rain down faster and thicker the longer you last.
   Survive 25 seconds to win; three hits end the run. */
(function () {
  var W = 420, H = 760;
  var FONT = '"Arial Rounded MT Bold","Segoe UI",Verdana,Arial,sans-serif';
  var LS_KEY = 'meteordodge_best';
  var SURVIVE_S = 25, LIVES = 3;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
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
  SFX.prototype.near = function () { this.tone(900, 0.05, 'sine', 0.05); };
  SFX.prototype.hit = function () { this.tone(150, 0.3, 'sawtooth', 0.24, 50); };
  SFX.prototype.win = function () { var self = this; [523, 659, 784, 1047, 1319].forEach(function (f, i) { self.tone(f, 0.22, 'triangle', 0.22, null, i * 0.11); }); };
  SFX.prototype.over = function () { this.tone(392, 0.2, 'sine', 0.26); this.tone(311, 0.24, 'sine', 0.26, null, 0.16); this.tone(233, 0.4, 'sine', 0.26, null, 0.32); };

  function makeTextures(scene) {
    var g1 = scene.add.graphics(); g1.fillStyle(0xffffff, 1); g1.fillCircle(12, 12, 11); g1.generateTexture('p_circle', 24, 24); g1.destroy();
    var g2 = scene.add.graphics(); g2.fillStyle(0xffffff, 1); g2.fillRoundedRect(0, 0, 14, 14, 4); g2.generateTexture('p_sq', 14, 14); g2.destroy();
  }
  function makeBg(scene) {
    var tex = scene.textures.createCanvas('bg', W, H);
    var ctx = tex.getContext();
    var grd = ctx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#05070f'); grd.addColorStop(0.6, '#0f1830'); grd.addColorStop(1, '#1a2450');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
    for (var i = 0; i < 70; i++) {
      var x = (i * 97) % W, y = (i * 53) % H;
      ctx.fillStyle = 'rgba(255,255,255,' + (0.25 + (i % 4) * 0.15) + ')';
      ctx.fillRect(x, y, 2, 2);
    }
    tex.refresh();
    scene.add.image(0, 0, 'bg').setOrigin(0, 0).setDepth(-100);
    scene.rebuildAmbient = function () {
      if (scene.bgC) scene.bgC.destroy(true);
      scene.bgC = scene.add.container(0, 0).setDepth(-90);
      var b = [[340, 130, 9, 0.12, 0x6a8ad0], [80, 600, 6, 0.1, 0x8a6ad0]];
      for (var k = 0; k < b.length; k++) {
        var img = scene.add.image(b[k][0], b[k][1], 'p_circle').setScale(b[k][2]).setAlpha(b[k][3]).setTint(b[k][4]);
        scene.bgC.add(img);
        scene.tweens.add({ targets: img, x: b[k][0] + 30, y: b[k][1] - 30, duration: 7000 + k * 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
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

  var MeteorDodge = new Phaser.Class({
    Extends: Phaser.Scene,
    initialize: function MeteorDodge() { Phaser.Scene.call(this, { key: 'game' }); },
    create: function () {
      makeTextures(this);
      makeBg(this);
      this.sfx = new SFX();
      this.best = loadBest();
      this.menuC = null; this.overC = null; this.playC = null;
      this.meteors = [];
      this.MENU_WORDS = ['METEOR', 'DODGE'];
      this.state = 'menu';
      this.buildHud();
      this.showMenu();
      this.input.on('pointerdown', this.onDown, this);
      this.input.on('pointermove', this.onMove, this);
      var self = this;
      this.sys.events.on('update', function (t, d) { self.update(t, d); });
      this.time.delayedCall(1, function () { self.sys.sceneUpdate = function () {}; });
      this.__wdLast = -1;
      this.__wdT = performance.now();
      this.__wd = setInterval(function () {
        var f = self.game.loop.frame;
        if (f === self.__wdLast) {
          self.__wdT += 200;
          if (self.sys.settings.status === 7) self.sys.settings.status = 5;
          try { self.game.loop.step(self.__wdT, 200); } catch (e) {}
        }
        self.__wdLast = self.game.loop.frame;
      }, 200);
      self.events.once('shutdown', function () { clearInterval(self.__wd); });
    },

    buildHud: function () {
      this.scoreTxt = this.add.text(W / 2, 62, '', { fontFamily: FONT, fontSize: '44px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setDepth(100).setVisible(false);
      this.scoreTxt.setShadow(0, 3, 'rgba(0,0,0,0.35)', 6, true, true);
      this.subTxt = this.add.text(W / 2, 112, '', { fontFamily: FONT, fontSize: '17px', fontStyle: 'bold', color: '#8ca8f0' }).setOrigin(0.5).setDepth(100).setVisible(false);
      this.pbBg = this.add.rectangle(W / 2, 146, 360, 12, 0x10182a, 1).setStrokeStyle(2, 0x3a5a9a).setDepth(99).setVisible(false);
      this.pbFill = this.add.rectangle(W / 2 - 180, 146, 360, 8, 0x4cc9f0, 1).setOrigin(0, 0.5).setDepth(100).setVisible(false);
    },

    burst: function (x, y, tint, count) {
      var em = this.add.particles(0, 0, 'p_circle', { speed: { min: 60, max: 240 }, angle: { min: 0, max: 360 }, lifespan: { min: 280, max: 560 }, scale: { start: 0.9, end: 0 }, tint: tint, emitting: false }).setDepth(140);
      em.explode(count || 10, x, y);
      this.time.delayedCall(700, function () { em.destroy(); });
    },

    showMenu: function () {
      this.clearAll();
      this.state = 'menu';
      this.scoreTxt.setVisible(false); this.subTxt.setVisible(false);
      this.pbBg.setVisible(false); this.pbFill.setVisible(false);
      var c = this.add.container(0, 0).setDepth(60);
      this.menuC = c;
      var ship = this.add.container(W / 2, 150);
      var sg = this.add.graphics();
      sg.fillStyle(0x4cc9f0, 1); sg.fillTriangle(0, -34, 24, 26, -24, 26);
      sg.fillStyle(0xffffff, 0.7); sg.fillCircle(0, 0, 8);
      sg.fillStyle(0xff9770, 1); sg.fillTriangle(-10, 28, 10, 28, 0, 44);
      ship.add(sg);
      c.add(ship);
      this.tweens.add({ targets: ship, y: 138, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      var words = this.MENU_WORDS, li = 0;
      for (var r = 0; r < words.length; r++) {
        var n = words[r].length, gap = 7;
        var size = Math.min(52, Math.floor((W - 60 - (n - 1) * gap) / n));
        var total = n * size + (n - 1) * gap;
        var x0 = W / 2 - total / 2 + size / 2;
        var yy = 310 + r * (size + 14) - (words.length - 1) * (size + 14) / 2;
        for (var i = 0; i < n; i++) {
          li++;
          var g = this.add.graphics(); hueTile(g, size, (205 + li * 20) % 360);
          g.setPosition(x0 + i * (size + gap), yy).setScale(0);
          var t = this.add.text(x0 + i * (size + gap), yy, words[r][i], { fontFamily: FONT, fontSize: Math.floor(size * 0.56) + 'px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setAlpha(0);
          t.setShadow(0, 3, 'rgba(0,0,0,0.4)', 6, true, true);
          c.add([g, t]);
          this.tweens.add({ targets: g, scale: { from: 0, to: 1 }, duration: 420, delay: 120 + li * 55, ease: 'Back.Out' });
          this.tweens.add({ targets: t, alpha: { from: 0, to: 1 }, duration: 300, delay: 180 + li * 55 });
          this.tweens.add({ targets: [g, t], y: yy - 8, duration: 1000, delay: 1250 + li * 40, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
        }
      }
      var tag1 = this.add.text(W / 2, 452, 'Drag the ship - survive 25 seconds', { fontFamily: FONT, fontSize: '17px', fontStyle: 'bold', color: '#c8d6ff' }).setOrigin(0.5).setAlpha(0);
      var tag2 = this.add.text(W / 2, 476, 'Three meteor hits end the flight', { fontFamily: FONT, fontSize: '13px', color: '#8ca8f0' }).setOrigin(0.5).setAlpha(0);
      c.add([tag1, tag2]);
      this.tweens.add({ targets: [tag1, tag2], alpha: { from: 0, to: 1 }, duration: 400, delay: 800 });
      if (this.best > 0) {
        var chip = this.add.graphics();
        chip.fillStyle(0xffffff, 0.14); chip.fillRoundedRect(-100, -21, 200, 42, 21);
        chip.lineStyle(1.5, 0xffffff, 0.26); chip.strokeRoundedRect(-100, -21, 200, 42, 21);
        chip.setPosition(W / 2, 522);
        var bt = this.add.text(W / 2, 522, 'BEST HULL  ' + this.best + '/3', { fontFamily: FONT, fontSize: '16px', fontStyle: 'bold', color: '#ffd166' }).setOrigin(0.5);
        c.add([chip, bt]);
      }
      var tp = this.add.text(W / 2, 590, 'TAP TO PLAY', { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setAlpha(0);
      tp.setShadow(0, 3, 'rgba(0,0,0,0.4)', 6, true, true);
      c.add(tp);
      this.tweens.add({ targets: tp, alpha: { from: 0, to: 1 }, duration: 300, delay: 650 });
      this.tweens.add({ targets: tp, scale: 1.07, duration: 620, yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: 950 });
    },

    clearAll: function () {
      if (this.menuC) { this.menuC.destroy(true); this.menuC = null; }
      if (this.overC) { this.overC.destroy(true); this.overC = null; }
      if (this.playC) { this.playC.destroy(true); this.playC = null; }
      this.meteors = [];
      this.shipC = null;
      this.tweens.killAll();
      this.time.removeAllEvents();
      this.rebuildAmbient();
    },

    startGame: function () {
      this.clearAll();
      this.state = 'play';
      this.playC = this.add.container(0, 0).setDepth(5);
      this.survT = 0;
      this.lives = LIVES;
      this.spawnT = 0.6;
      this.inv = 0;
      this.tx = W / 2; this.ty = 600;
      this.shipC = this.add.container(W / 2, 600).setDepth(20);
      var sg = this.add.graphics();
      sg.fillStyle(0x4cc9f0, 1); sg.fillTriangle(0, -26, 20, 20, -20, 20);
      sg.fillStyle(0xffffff, 0.7); sg.fillCircle(0, 0, 7);
      sg.fillStyle(0xff9770, 1); sg.fillTriangle(-9, 22, 9, 22, 0, 36);
      this.shipC.add(sg);
      this.playC.add(this.shipC);
      this.scoreTxt.setVisible(true); this.subTxt.setVisible(true);
      this.pbBg.setVisible(true); this.pbFill.setVisible(true);
      this.updateHud();
      this.sfx.tone(440, 0.12, 'triangle', 0.22, 660);
    },

    onDown: function (p) {
      this.sfx.unlock();
      if (this.state === 'menu') { this.startGame(); return; }
      if (this.state !== 'play') return;
      this.tx = p.x; this.ty = p.y;
    },
    onMove: function (p) {
      if (this.state !== 'play') return;
      if (p.isDown || p.wasTouch) { this.tx = p.x; this.ty = p.y; }
    },

    spawnMeteor: function () {
      var r = Phaser.Math.Between(13, 30);
      var x = Phaser.Math.Between(r, W - r);
      var cont = this.add.container(x, -r - 10).setDepth(12);
      var g = this.add.graphics();
      var rot = Math.random() * 6.28;
      g.fillStyle(0x6a5548, 1); g.fillCircle(0, 0, r);
      g.fillStyle(0x8a7362, 1); g.fillCircle(-r * 0.2, -r * 0.2, r * 0.55);
      g.fillStyle(0x4a3a30, 1); g.fillCircle(r * 0.3, r * 0.1, r * 0.25); g.fillCircle(-r * 0.35, r * 0.35, r * 0.18);
      g.lineStyle(2, 0x3a2a20, 0.6); g.strokeCircle(0, 0, r);
      cont.add(g);
      cont.rotation = rot;
      this.playC.add(cont);
      var prog = clamp(this.survT / SURVIVE_S, 0, 1);
      this.meteors.push({ cont: cont, r: r, vy: 160 + prog * 190 + Math.random() * 70, vx: Phaser.Math.Between(-40, 40), spin: Phaser.Math.Between(-90, 90) / 60 });
    },

    loseLife: function (m) {
      var self = this;
      this.lives--;
      this.inv = 1.3;
      this.sfx.hit();
      this.burst(this.shipC.x, this.shipC.y, [0xff9770, 0xffffff, 0x6a5548], 16);
      this.cameras.main.shake(220, 0.014);
      m.cont.destroy();
      this.meteors.splice(this.meteors.indexOf(m), 1);
      this.updateHud();
      if (this.lives <= 0) {
        this.state = 'over';
        this.sfx.over();
        if (this.best < 0) this.best = 0;
        this.time.delayedCall(800, function () {
          self.showModal(false, 'SHIP DOWN!', [
            { label: 'SURVIVED', value: self.survT.toFixed(1) + 's', big: true },
            { label: 'TARGET', value: SURVIVE_S + 's' },
            { label: 'BEST HULL', value: self.best > 0 ? self.best + '/3' : '--' }
          ]);
        });
      }
    },

    winGame: function () {
      var self = this;
      this.state = 'finish';
      var isBest = this.lives > this.best;
      if (isBest) { this.best = this.lives; saveBest(this.best); }
      this.sfx.win();
      this.cameras.main.flash(240, 255, 255, 255);
      this.burst(this.shipC.x, this.shipC.y, [0x4cc9f0, 0xffd166, 0xffffff], 22);
      this.time.delayedCall(750, function () {
        self.showModal(true, 'CLEARED THE STORM!', [
          { label: 'SURVIVED', value: SURVIVE_S + 's', big: true },
          { label: 'HULL LEFT', value: self.lives + '/3' },
          { label: 'BEST HULL', value: self.best + '/3' + (isBest ? '  NEW!' : '') }
        ]);
      });
    },

    updateHud: function () {
      this.scoreTxt.setText(this.survT.toFixed(1) + 's');
      this.subTxt.setText('HULL ' + this.lives + '/3   SURVIVE ' + SURVIVE_S + 's' + (this.best > 0 ? '   BEST ' + this.best + '/3' : ''));
      this.pbFill.width = 360 * clamp(this.survT / SURVIVE_S, 0, 1);
    },

    update: function (time, delta) {
      if (this.state !== 'play') return;
      var dt = Math.min(delta, 50) / 1000;
      this.survT += dt;
      if (this.inv > 0) this.inv -= dt;
      if (this.survT >= SURVIVE_S) { this.winGame(); return; }
      // ship follows the pointer with a capped speed
      var dx = this.tx - this.shipC.x, dy = this.ty - this.shipC.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      var mx = 620 * dt;
      if (d > 1) {
        var step = Math.min(d, mx);
        this.shipC.x += dx / d * step;
        this.shipC.y += dy / d * step;
      }
      this.shipC.x = clamp(this.shipC.x, 22, W - 22);
      this.shipC.y = clamp(this.shipC.y, 240, H - 46);
      this.shipC.alpha = this.inv > 0 ? (Math.floor(time / 70) % 2 === 0 ? 0.25 : 1) : 1;
      // spawn
      var prog = clamp(this.survT / SURVIVE_S, 0, 1);
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = 0.6 - prog * 0.26;
        this.spawnMeteor();
      }
      // meteors
      for (var i = this.meteors.length - 1; i >= 0; i--) {
        var m = this.meteors[i];
        m.cont.y += m.vy * dt;
        m.cont.x += m.vx * dt;
        m.cont.rotation += m.spin * dt;
        if (m.cont.y > H + 60) { m.cont.destroy(); this.meteors.splice(i, 1); continue; }
        var sx = m.cont.x - this.shipC.x, sy = m.cont.y - this.shipC.y;
        var dd = Math.sqrt(sx * sx + sy * sy);
        if (this.inv <= 0 && dd < m.r + 15) { this.loseLife(m); if (this.state !== 'play') return; }
      }
      this.updateHud();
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
      panelG.fillStyle(0x141c34, 0.97);
      panelG.fillRoundedRect(-pw / 2, -ph / 2, pw, ph, 26);
      panelG.lineStyle(2, 0x4c8ad0, 0.9);
      panelG.strokeRoundedRect(-pw / 2 + 1, -ph / 2 + 1, pw - 2, ph - 2, 26);
      panelG.fillStyle(0xffffff, 0.05);
      panelG.fillRoundedRect(-pw / 2 + 12, -ph / 2 + 12, pw - 24, 64, 16);
      pc.add(panelG);
      var hl = this.add.text(0, -172, headline, { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: win ? '#ffd166' : '#ffffff' }).setOrigin(0.5);
      hl.setShadow(0, 3, 'rgba(0,0,0,0.4)', 6, true, true);
      pc.add(hl);
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i], yL = -118 + i * 76;
        var lab = this.add.text(0, yL, row.label, { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#8ca8f0' }).setOrigin(0.5).setAlpha(0.9);
        var val = this.add.text(0, yL + 34, row.value, { fontFamily: FONT, fontSize: row.big ? '40px' : '24px', fontStyle: 'bold', color: row.big ? (win ? '#ffe08a' : '#ffffff') : '#c8d6ff' }).setOrigin(0.5);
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
      var base = main ? 0x4cc9f0 : 0x1c2a4a;
      var dark = main ? 0x3aa8d0 : 0x14203a;
      var draw = function (down) {
        g.clear();
        g.fillStyle(0x000000, 0.28); g.fillRoundedRect(-w / 2, -h / 2 + 4, w, h, h / 2);
        g.fillStyle(down ? dark : base, 1); g.fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
        g.fillStyle(0xffffff, down ? 0.1 : 0.18); g.fillRoundedRect(-w / 2 + 4, -h / 2 + 3, w - 8, h * 0.42, h * 0.2);
        g.lineStyle(2, main ? 0xb0e8ff : 0x4c8ad0, 0.9); g.strokeRoundedRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, h / 2);
      };
      draw(false);
      var t = this.add.text(0, 1, label, { fontFamily: FONT, fontSize: (h >= 52 ? '22px' : '19px'), fontStyle: 'bold', color: main ? '#08303c' : '#c8d6ff' }).setOrigin(0.5);
      t.setShadow(0, 2, 'rgba(0,0,0,0.25)', 4, true, true);
      c.add([g, t]);
      c.setInteractive(new Phaser.Geom.Rectangle(-w / 2, -h / 2, w, h), Phaser.Geom.Rectangle.Contains);
      c.on('pointerdown', function () { draw(true); c.setScale(0.95); this.sfx.unlock(); this.sfx.click(); }, this);
      c.on('pointerout', function () { draw(false); c.setScale(1); });
      c.on('pointerup', function () { draw(false); c.setScale(1); cb(); });
      return c;
    },

    confetti: function () {
      var em = this.add.particles(0, 0, 'p_sq', { speed: { min: 130, max: 360 }, angle: { min: 205, max: 335 }, gravityY: 520, lifespan: { min: 900, max: 1700 }, scale: { start: 1, end: 0.15 }, rotate: { start: 0, end: 360 }, tint: [0xffd166, 0x4cc9f0, 0xffffff, 0xff9770, 0x9d6bff], emitting: false }).setDepth(330);
      em.explode(24, W * 0.3, 240);
      em.explode(24, W * 0.7, 240);
      this.time.delayedCall(2000, function () { em.destroy(); });
    }
  });

  if (window.Phaser) {
    var game = new Phaser.Game({
      type: Phaser.AUTO, parent: 'game', width: W, height: H,
      backgroundColor: '#0b1020', banner: false, audio: { noAudio: true },
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      render: { antialias: true }, scene: [MeteorDodge]
    });
    window.G = { get scene() { return game.scene.getScene('game'); } };
    (function () {
      var t0 = performance.now();
      var iv = setInterval(function () {
        var sc = game.scene && game.scene.getScene('game');
        if (!sc) return;
        if (sc.sys.settings.status >= 5) { clearInterval(iv); return; }
        t0 += 200;
        try { game.loop.step(t0, 200); } catch (e) {}
      }, 200);
    })();
  } else {
    document.getElementById('game').innerHTML = '<div class="err">Needs internet: Phaser CDN could not be loaded.<br>Please reconnect and refresh the page.</div>';
  }
})();
</script>
</body>
</html>
`;
