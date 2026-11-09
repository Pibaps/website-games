import { normalizeUrl, type Cartridge } from '@webarcade/shared';

const wikiNorm = normalizeUrl('https://fr.wikipedia.org/wiki/Ornithorynque');
const hnNorm = normalizeUrl('https://news.ycombinator.com/');
const exampleNorm = normalizeUrl('https://example.com/');

export const DEMO_CARTRIDGES: Cartridge[] = [
  {
    version: '1.0',
    id: wikiNorm.cartridgeId,
    url: wikiNorm.canonicalUrl,
    createdAt: '2026-11-08T22:50:00Z',
    pioneer: {
      username: 'Pibaps',
      model: 'anthropic/claude-sonnet-4-5',
      visionUsed: true,
    },
    meta: {
      title: 'Ornithorynque Défense Tactique',
      instruction: 'REPOUSSE LES NATURALISTES !',
      description:
        "Les scientifiques du 18e siècle croient que tu es un canular ! Utilise l'image ou le bouclier pour tirer des aiguillons venimeux sur les paragraphes sceptiques avant qu'ils ne dévorent le titre principal.",
      controls: ['mouse', 'click'],
      tags: ['shooter', 'absurde', 'wikipedia'],
    },
    requirements: {
      requiredSelectors: ['h1', 'p'],
      minMatchRatio: 0.5,
    },
    script: `function createGame(wa) {
  let score = 0;
  let lives = 3;
  wa.ui.setStat('Score', score);
  wa.ui.setStat('Vies', '❤️❤️❤️');
  wa.ui.announce('DÉFENDS LE TITRE !', 2000);

  const title = wa.dom.fromSelector('h1') || wa.spawn.sprite({
    x: wa.viewport.width / 2, y: 80, text: 'ORNITHORYNQUE', bg: '#1e293b', color: '#ffea00'
  });

  const paragraphs = wa.dom.fromSelectorAll('p, li', { limit: 15 });
  const bullets = [];
  const activeEnemies = [];

  const player = wa.dom.fromSelector('.infobox img, article img, img, button') || wa.spawn.sprite({
    x: wa.viewport.width / 2, y: wa.viewport.height - 100, emoji: '🦫'
  });
  player.followMouse(0.25);

  wa.every(1.4, () => {
    let candidate = wa.random.pick(paragraphs);
    if (!candidate || candidate.destroyed || candidate.data.active) {
      candidate = wa.spawn.sprite({
        x: wa.random.int(80, wa.viewport.width - 80),
        y: wa.viewport.height - 40,
        text: 'Canular taxonomique !',
        bg: '#7f1d1d',
        color: '#fecaca'
      });
    }
    candidate.data.active = true;
    candidate.data.hp = 2;
    candidate.tint('#ff4444');
    activeEnemies.push(candidate);
    wa.sound.play('alarm');
  });

  wa.onUpdate((dt) => {
    if (wa.input.mouse.justPressed) {
      const b = wa.spawn.projectile({
        from: player,
        angle: -Math.PI / 2,
        speed: 580,
        emoji: '⚡'
      });
      bullets.push(b);
      wa.sound.play('shoot');
    }

    for (let i = activeEnemies.length - 1; i >= 0; i--) {
      const enemy = activeEnemies[i];
      if (enemy.destroyed) {
        activeEnemies.splice(i, 1);
        continue;
      }
      wa.physics.moveTowards(enemy, title, 95);

      if (wa.physics.overlaps(enemy, title)) {
        enemy.destroy({ explode: true });
        activeEnemies.splice(i, 1);
        lives -= 1;
        wa.fx.shake(12, 300);
        wa.sound.play('explosion');
        wa.ui.setStat('Vies', '❤️'.repeat(Math.max(0, lives)));
        if (lives <= 0) {
          wa.ui.gameOver('Le titre principal a été dévoré par les naturalistes sceptiques !');
        }
      }
    }
  });

  wa.physics.onCollide(bullets, activeEnemies, (bullet, enemy) => {
    bullet.destroy();
    enemy.data.hp -= 1;
    wa.fx.particles(bullet.x, bullet.y, { count: 8, color: '#ffcc00' });
    wa.sound.play('hit');

    if (enemy.data.hp <= 0) {
      score += 100;
      wa.ui.setStat('Score', score);
      wa.fx.floatingText(enemy.x, enemy.y, '+100', '#00ff88');
      enemy.destroy({ explode: true });
      const idx = activeEnemies.indexOf(enemy);
      if (idx !== -1) activeEnemies.splice(idx, 1);
      wa.sound.play('coin');
      if (score >= 800) {
        wa.ui.victory('Tu as prouvé que l\\'ornithorynque existe vraiment !');
      }
    }
  });
}`,
  },
  {
    version: '1.0',
    id: hnNorm.cartridgeId,
    url: hnNorm.canonicalUrl,
    createdAt: '2026-11-08T23:10:00Z',
    pioneer: {
      username: 'CyberArcade',
      model: 'google/gemini-2.5-pro',
      visionUsed: false,
    },
    meta: {
      title: 'Hacker News Upvote Breaker',
      instruction: 'CASSE LES LIENS AVEC LE CURSEUR !',
      description:
        'Un casse-briques frénétique où les liens et titres de la page deviennent des briques à pulvériser avec une fusée Orange Startup !',
      controls: ['mouse'],
      tags: ['breakout', 'arcade', 'hackernews'],
    },
    requirements: {
      requiredSelectors: ['a'],
      minMatchRatio: 0.5,
    },
    script: `function createGame(wa) {
  let score = 0;
  const targetScore = 600;
  wa.ui.setStat('Karma', score);
  wa.ui.setProgressBar('Frontpage Clear', 0, targetScore, '#ff6600');
  wa.ui.announce('PULVÉRISE LA FRONTPAGE !', 1800);

  const bricks = wa.dom.fromSelectorAll('a, h2, h3, button', { limit: 18 });
  if (bricks.length === 0) {
    for (let i = 0; i < 10; i++) {
      bricks.push(wa.spawn.sprite({
        x: 120 + (i % 5) * 140,
        y: 120 + Math.floor(i / 5) * 60,
        text: 'Show HN #' + (i + 1),
        bg: '#ff6600',
        color: '#fff'
      }));
    }
  }

  const paddle = wa.spawn.sprite({
    x: wa.viewport.width / 2,
    y: wa.viewport.height - 70,
    width: 130,
    height: 22,
    text: '▲ UPVOTE PAD ▲',
    bg: '#ff6600',
    color: '#ffffff',
    borderRadius: 12
  });
  paddle.followMouse(0.35, 'x');

  const ball = wa.spawn.sprite({
    x: wa.viewport.width / 2,
    y: wa.viewport.height - 140,
    width: 32,
    height: 32,
    emoji: '🔥',
    physics: true,
    vx: 260,
    vy: -320,
    bounce: 1,
    keepInBounds: true
  });

  wa.onUpdate(() => {
    if (ball.y > wa.viewport.height - 25) {
      wa.fx.shake(10, 250);
      wa.ui.gameOver('La balle est tombée dans /newest !');
    }
  });

  wa.physics.onCollide(ball, paddle, (b, p) => {
    b.vy = -Math.abs(b.vy) * 1.03;
    const offset = (b.x - p.x) / (p.width / 2);
    b.vx = offset * 340;
    wa.sound.play('jump');
    wa.fx.particles(b.x, b.y, { count: 6, color: '#ff6600' });
  });

  wa.physics.onCollide(ball, bricks, (b, brick) => {
    b.vy = -b.vy;
    brick.destroy({ explode: true });
    score += 100;
    wa.ui.setStat('Karma', score);
    wa.ui.setProgressBar('Frontpage Clear', score, targetScore, '#ff6600');
    wa.fx.floatingText(brick.x, brick.y, '+100 KARMA', '#ff6600');
    wa.sound.play('coin');

    if (score >= targetScore || bricks.every((item) => item.destroyed)) {
      wa.ui.victory('Tu es #1 sur Hacker News !');
    }
  });
}`,
  },
  {
    version: '1.0',
    id: exampleNorm.cartridgeId,
    url: exampleNorm.canonicalUrl,
    createdAt: '2026-11-08T23:30:00Z',
    pioneer: {
      username: 'RetroMaster',
      model: 'openai/gpt-4o',
      visionUsed: true,
    },
    meta: {
      title: 'pluie de Mots Cosmique',
      instruction: 'ATTRAPE LES MOTS DU SITE !',
      description:
        'Les phrases de la page se découpent en mots gravitationnels ! Déplace ton panier magnétique pour capturer les mots dorés et esquiver les bombes.',
      controls: ['mouse', 'keyboard'],
      tags: ['catcher', 'mots', 'arcade'],
    },
    requirements: {
      requiredSelectors: ['p', 'h1'],
      minMatchRatio: 0.5,
    },
    script: `function createGame(wa) {
  let score = 0;
  let misses = 0;
  wa.ui.setStat('Mots Capturés', score);
  wa.ui.setStat('Erreurs', '0 / 3');
  wa.ui.announce('ATTRAPE LES MOTS !', 1800);

  const words = wa.dom.splitWords('p');
  const catcher = wa.dom.fromSelector('a, button, h1') || wa.spawn.sprite({
    x: wa.viewport.width / 2,
    y: wa.viewport.height - 80,
    width: 140,
    height: 38,
    text: '🧲 COLLECTEUR',
    bg: '#0ea5e9',
    color: '#fff'
  });
  catcher.y = wa.viewport.height - 80;
  catcher.followMouse(0.3, 'x');

  const falling = [];

  wa.every(0.85, () => {
    const candidate = wa.random.pick(words);
    if (candidate && !candidate.destroyed && !candidate.data.falling) {
      candidate.data.falling = true;
      candidate.vy = wa.random.int(140, 240);
      candidate.tint('#38bdf8');
      falling.push(candidate);
      wa.sound.play('click');
    } else {
      const bonus = wa.spawn.sprite({
        x: wa.random.int(80, wa.viewport.width - 80),
        y: 60,
        emoji: '⭐',
        vy: 210
      });
      bonus.data.falling = true;
      falling.push(bonus);
    }
  });

  wa.onUpdate(() => {
    for (let i = falling.length - 1; i >= 0; i--) {
      const item = falling[i];
      if (item.destroyed) {
        falling.splice(i, 1);
        continue;
      }
      if (item.y > wa.viewport.height - 20) {
        item.destroy();
        falling.splice(i, 1);
        misses += 1;
        wa.ui.setStat('Erreurs', misses + ' / 3');
        wa.sound.play('hit');
        wa.fx.shake(8, 200);
        if (misses >= 3) {
          wa.ui.gameOver('Trop de mots ont sombré dans le néant du footer !');
        }
      }
    }
  });

  wa.physics.onCollide(catcher, falling, (player, item) => {
    item.destroy();
    score += 1;
    wa.ui.setStat('Mots Capturés', score);
    wa.fx.particles(item.x, item.y, { count: 10, color: '#38bdf8' });
    wa.fx.floatingText(item.x, item.y, '+1 MOT', '#38bdf8');
    wa.sound.play('coin');
    if (score >= 8) {
      wa.ui.victory('Tous les mots de la page ont été archivés avec succès !');
    }
  });
}`,
  },
];
