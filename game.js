const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const hud = document.getElementById("hud");
const term = document.getElementById("terminal");
const cmdInput = document.getElementById("cmd");

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener("resize", resize);
resize();

const keys = {};
const mouse = { x: canvas.width / 2, y: canvas.height / 2, down: false };
let godMode = false;
let cash = 0;
let statusMessage = "WASD: move | Mouse: aim/shoot | Space: dash | R: reload | Q: special";
let statusTimer = 0;

const player = {
  x: canvas.width / 2, y: canvas.height / 2, r: 14, speed: 220,
  hp: 100, maxHp: 100, ammo: 12, maxAmmo: 12, damage: 15,
  reloading: false, dashCooldown: 0, ultCharge: 100, fireTimer: 0
};

const upgradeLevels = { speed: 0, damage: 0, health: 0, ammo: 0 };
const bullets = [];
const enemies = [];
const crates = [];
const explosions = [];
const visionRange = 360;
const visionHalfAngle = Math.PI / 6;

window.addEventListener("keydown", (e) => {
  if (e.key === "~" || e.key === "`" || e.key === "/") {
    e.preventDefault();
    term.style.display = term.style.display === "block" ? "none" : "block";
    if (term.style.display === "block") cmdInput.focus();
    return;
  }
  if (term.style.display === "block") return;

  keys[e.key.toLowerCase()] = true;
  if (e.code === "Space" && player.dashCooldown <= 0) {
    const ang = Math.atan2(mouse.y - player.y, mouse.x - player.x);
    player.x = Math.max(player.r, Math.min(canvas.width - player.r, player.x + Math.cos(ang) * 90));
    player.y = Math.max(player.r, Math.min(canvas.height - player.r, player.y + Math.sin(ang) * 90));
    player.dashCooldown = 1.5;
  }
  if (e.key.toLowerCase() === "r" && !player.reloading && player.ammo < player.maxAmmo) {
    player.reloading = true;
    setTimeout(() => { player.ammo = player.maxAmmo; player.reloading = false; }, 900);
  }
  if (e.key.toLowerCase() === "q" && player.ultCharge >= 100) {
    player.ultCharge = 0;
    for (let i = 0; i < 24; i++) {
      const a = (Math.PI * 2 * i) / 24;
      bullets.push({ x: player.x, y: player.y, vx: Math.cos(a) * 520, vy: Math.sin(a) * 520, life: 1.2 });
    }
  }
});

window.addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });
window.addEventListener("mousemove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
window.addEventListener("mousedown", () => { mouse.down = true; });
window.addEventListener("mouseup", () => { mouse.down = false; });
window.addEventListener("blur", () => {
  mouse.down = false;
  Object.keys(keys).forEach((key) => { keys[key] = false; });
});

function showMessage(message) {
  statusMessage = message;
  statusTimer = 4;
}

function buyUpgrade(stat) {
  const costs = { speed: 25, damage: 30, health: 25, ammo: 20 };
  if (!Object.prototype.hasOwnProperty.call(costs, stat)) {
    showMessage("Upgrade options: speed, damage, health, ammo");
    return;
  }

  const cost = costs[stat] + upgradeLevels[stat] * 15;
  if (cash < cost) {
    showMessage(`Not enough cash: ${stat} upgrade costs $${cost}`);
    return;
  }

  cash -= cost;
  upgradeLevels[stat]++;
  if (stat === "speed") player.speed += 25;
  if (stat === "damage") player.damage += 5;
  if (stat === "health") {
    player.maxHp += 20;
    player.hp = Math.min(player.maxHp, player.hp + 20);
  }
  if (stat === "ammo") {
    player.maxAmmo += 4;
    player.ammo += 4;
  }
  showMessage(`${stat} upgraded! Next cost: $${cost + 15}`);
}

cmdInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    const parts = cmdInput.value.trim().toLowerCase().split(/\s+/);
    const command = parts[0];
    if (command === "god") godMode = !godMode;
    else if (command === "refill") {
      player.hp = player.maxHp;
      player.ammo = player.maxAmmo;
      player.ultCharge = 100;
      showMessage("Health, ammo, and special refilled");
    } else if (command === "spawn") spawnEnemy();
    else if (command === "clear") enemies.length = 0;
    else if (command === "upgrade") buyUpgrade(parts[1]);
    else if (command === "help") showMessage("Commands: god, refill, spawn, clear, upgrade speed|damage|health|ammo");
    else if (command) showMessage("Unknown command. Type help for commands.");
    cmdInput.value = "";
    term.style.display = "none";
  }
});

function spawnEnemy() {
  const edge = Math.floor(Math.random() * 4);
  let x = Math.random() * canvas.width, y = Math.random() * canvas.height;
  if (edge === 0) y = -20;
  if (edge === 1) x = canvas.width + 20;
  if (edge === 2) y = canvas.height + 20;
  if (edge === 3) x = -20;
  enemies.push({
    x, y, r: 14, hp: 30, speed: 95 + Math.random() * 40,
    angle: Math.random() * Math.PI * 2, patrolTimer: 1 + Math.random() * 2,
    alertTimer: 0, targetX: x, targetY: y
  });
}

function spawnCrate() {
  if (crates.length >= 6) return;
  const roll = Math.random();
  const type = roll < 0.45 ? "ammo" : roll < 0.85 ? "cash" : "bomb";
  const margin = 30;
  crates.push({
    x: margin + Math.random() * Math.max(1, canvas.width - margin * 2),
    y: margin + Math.random() * Math.max(1, canvas.height - margin * 2),
    r: 13, type
  });
}

function angleDifference(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function detonateCrate(crate) {
  const blastRadius = 115;
  explosions.push({ x: crate.x, y: crate.y, radius: blastRadius, life: 0.35 });
  if (Math.hypot(player.x - crate.x, player.y - crate.y) <= blastRadius && !godMode) {
    player.hp = Math.max(0, player.hp - 35);
    showMessage("Bomb trap! You took 35 damage");
  } else {
    showMessage("Bomb trap! Keep your distance from crates marked !");
  }
  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    if (Math.hypot(enemy.x - crate.x, enemy.y - crate.y) <= blastRadius) {
      enemy.hp -= 45;
      if (enemy.hp <= 0) {
        enemies.splice(i, 1);
        player.ultCharge = Math.min(100, player.ultCharge + 10);
      }
    }
  }
}

let spawnTimer = 0;
let crateTimer = 2;
let last = performance.now();

function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  statusTimer = Math.max(0, statusTimer - dt);

  let dx = 0, dy = 0;
  if (keys["w"]) dy -= 1;
  if (keys["s"]) dy += 1;
  if (keys["a"]) dx -= 1;
  if (keys["d"]) dx += 1;
  if (dx || dy) {
    const len = Math.hypot(dx, dy);
    player.x += (dx / len) * player.speed * dt;
    player.y += (dy / len) * player.speed * dt;
  }
  player.x = Math.max(player.r, Math.min(canvas.width - player.r, player.x));
  player.y = Math.max(player.r, Math.min(canvas.height - player.r, player.y));

  if (player.dashCooldown > 0) player.dashCooldown -= dt;
  if (player.fireTimer > 0) player.fireTimer -= dt;

  if (mouse.down && player.fireTimer <= 0 && player.ammo > 0 && !player.reloading) {
    const ang = Math.atan2(mouse.y - player.y, mouse.x - player.x);
    bullets.push({ x: player.x, y: player.y, vx: Math.cos(ang) * 600, vy: Math.sin(ang) * 600, life: 1.5 });
    player.ammo--;
    player.fireTimer = 0.14;
  }

  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnEnemy();
    spawnTimer = 1.4;
  }
  crateTimer -= dt;
  if (crateTimer <= 0) {
    spawnCrate();
    crateTimer = 7;
  }

  for (let i = bullets.length - 1; i >= 0; i--) {
    const bullet = bullets[i];
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    bullet.life -= dt;
    if (bullet.life <= 0) bullets.splice(i, 1);
  }

  for (let i = crates.length - 1; i >= 0; i--) {
    const crate = crates[i];
    if (Math.hypot(player.x - crate.x, player.y - crate.y) > player.r + crate.r) continue;

    crates.splice(i, 1);
    if (crate.type === "ammo") {
      const gained = Math.min(8, player.maxAmmo - player.ammo);
      player.ammo += gained;
      showMessage(gained ? `Ammo crate: +${gained} rounds` : "Ammo crate found, but your ammo is full");
    } else if (crate.type === "cash") {
      const found = 10 + Math.floor(Math.random() * 21);
      cash += found;
      showMessage(`Cash crate: +$${found} | Try "upgrade speed" in the terminal`);
    } else {
      detonateCrate(crate);
    }
  }

  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    const distance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
    const toPlayer = Math.atan2(player.y - enemy.y, player.x - enemy.x);
    const canSeePlayer = distance <= visionRange &&
      Math.abs(angleDifference(toPlayer, enemy.angle)) <= visionHalfAngle;

    if (canSeePlayer) {
      enemy.angle = toPlayer;
      enemy.targetX = player.x;
      enemy.targetY = player.y;
      enemy.alertTimer = 2.5;
    } else if (enemy.alertTimer > 0) {
      enemy.alertTimer = Math.max(0, enemy.alertTimer - dt);
    }

    let moveAngle;
    let moveSpeed;
    if (enemy.alertTimer > 0) {
      moveAngle = Math.atan2(enemy.targetY - enemy.y, enemy.targetX - enemy.x);
      enemy.angle = moveAngle;
      moveSpeed = enemy.speed * 1.25;
    } else {
      enemy.patrolTimer -= dt;
      if (enemy.patrolTimer <= 0) {
        enemy.angle += (Math.random() - 0.5) * Math.PI;
        enemy.patrolTimer = 1 + Math.random() * 2;
      }
      moveAngle = enemy.angle;
      moveSpeed = enemy.speed * 0.25;
    }

    enemy.x += Math.cos(moveAngle) * moveSpeed * dt;
    enemy.y += Math.sin(moveAngle) * moveSpeed * dt;
    if (distance < player.r + enemy.r && !godMode) {
      player.hp = Math.max(0, player.hp - 25 * dt);
    }

    for (let j = bullets.length - 1; j >= 0; j--) {
      const bullet = bullets[j];
      if (Math.hypot(bullet.x - enemy.x, bullet.y - enemy.y) < enemy.r + 4) {
        enemy.hp -= player.damage;
        bullets.splice(j, 1);
        if (enemy.hp <= 0) {
          enemies.splice(i, 1);
          player.ultCharge = Math.min(100, player.ultCharge + 10);
          break;
        }
      }
    }
  }

  for (let i = explosions.length - 1; i >= 0; i--) {
    explosions[i].life -= dt;
    if (explosions[i].life <= 0) explosions.splice(i, 1);
  }

  ctx.fillStyle = "#181a1f";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  crates.forEach((crate) => {
    const colors = { ammo: "#4cc9f0", cash: "#8ac926", bomb: "#ff7b00" };
    ctx.fillStyle = colors[crate.type];
    ctx.fillRect(crate.x - crate.r, crate.y - crate.r, crate.r * 2, crate.r * 2);
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 2;
    ctx.strokeRect(crate.x - crate.r, crate.y - crate.r, crate.r * 2, crate.r * 2);
    ctx.fillStyle = "#111";
    ctx.font = "bold 15px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(crate.type === "ammo" ? "A" : crate.type === "cash" ? "$" : "!", crate.x, crate.y);
  });

  enemies.forEach((enemy) => {
    ctx.beginPath();
    ctx.moveTo(enemy.x, enemy.y);
    ctx.arc(enemy.x, enemy.y, visionRange, enemy.angle - visionHalfAngle, enemy.angle + visionHalfAngle);
    ctx.closePath();
    ctx.fillStyle = enemy.alertTimer > 0 ? "rgba(255, 75, 75, 0.11)" : "rgba(255, 230, 120, 0.08)";
    ctx.fill();

    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(enemy.x - enemy.r + 4, enemy.y - enemy.r + 6, enemy.r * 2, enemy.r * 2);
    ctx.fillStyle = enemy.alertTimer > 0 ? "#ff725e" : "#e04f5f";
    ctx.fillRect(enemy.x - enemy.r, enemy.y - enemy.r, enemy.r * 2, enemy.r * 2);
  });

  explosions.forEach((explosion) => {
    ctx.beginPath();
    ctx.arc(explosion.x, explosion.y, explosion.radius * (1 - explosion.life / 0.35), 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 123, 0, 0.35)";
    ctx.fill();
  });

  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.fillRect(player.x - player.r + 4, player.y - player.r + 6, player.r * 2, player.r * 2);
  ctx.fillStyle = "#4cc9f0";
  ctx.fillRect(player.x - player.r, player.y - player.r, player.r * 2, player.r * 2);

  ctx.fillStyle = "#ffd166";
  bullets.forEach((bullet) => ctx.fillRect(bullet.x - 3, bullet.y - 3, 6, 6));

  const status = statusTimer > 0 ? statusMessage : "WASD move | Mouse shoot | Space dash | R reload | Q special | ~ upgrades";
  hud.innerHTML = `HP: ${Math.ceil(player.hp)}/${player.maxHp} | AMMO: ${player.reloading ? "RELOADING..." : player.ammo + "/" + player.maxAmmo} | ULT [Q]: ${player.ultCharge}% | CASH: $${cash}<br>${status}`;
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
