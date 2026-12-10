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

const WORLD_WIDTH = Math.max(2800, canvas.width * 2.5);
const WORLD_HEIGHT = Math.max(1900, canvas.height * 2.5);
const RIVER_TOP = 1210;
const RIVER_BOTTOM = 1340;
const ROAD_WIDTH = 82;
const ROAD_XS = Array.from({ length: 4 }, (_, column) => 410 + column * 520);
const ROAD_YS = [385, 755, 1125];

const keys = {};
const mouse = { x: canvas.width / 2, y: canvas.height / 2, down: false };
let godMode = false;
let cash = 0;
let kills = 0;
let statusMessage = "WASD move | Mouse shoot | Space dash | R reload | Q special";
let statusTimer = 0;

const player = {
  x: WORLD_WIDTH / 2, y: 1145, r: 14, speed: 220,
  hp: 100, maxHp: 100, ammo: 12, maxAmmo: 12, damage: 15,
  reloading: false, dashCooldown: 0, ultCharge: 100, fireTimer: 0
};

const upgradeLevels = { speed: 0, damage: 0, health: 0, ammo: 0 };
const bullets = [];
const enemies = [];
const crates = [];
const explosions = [];
const buildings = [];
const trees = [];
const grass = [];
const visionRange = 360;
const visionHalfAngle = Math.PI / 6;

function addWall(building, x, y, width, height) {
  building.walls.push({ x, y, width, height });
}

function addDoorwayWall(building, x, y, length, thickness, horizontal, openingAt, openingWidth) {
  const before = openingAt - openingWidth / 2;
  const after = openingAt + openingWidth / 2;
  if (before > 0) {
    addWall(
      building,
      x,
      y,
      horizontal ? before : thickness,
      horizontal ? thickness : before
    );
  }
  if (length > after) {
    addWall(
      building,
      horizontal ? x + after : x,
      y + (horizontal ? 0 : after),
      horizontal ? length - after : thickness,
      horizontal ? thickness : length - after
    );
  }
}

function addMultiDoorwayWall(building, x, y, length, thickness, openings, openingWidth) {
  let segmentStart = 0;
  openings.sort((a, b) => a - b).forEach((openingAt) => {
    const segmentEnd = openingAt - openingWidth / 2;
    if (segmentEnd > segmentStart) {
      addWall(building, x, y + segmentStart, thickness, segmentEnd - segmentStart);
    }
    segmentStart = openingAt + openingWidth / 2;
  });
  if (length > segmentStart) {
    addWall(building, x, y + segmentStart, thickness, length - segmentStart);
  }
}

function createBuilding(column, row) {
  const width = 300;
  const height = 245;
  const x = 70 + column * 520;
  const y = [100, 470, 840, 1450][row];
  const types = ["house", "house", "market", "cafe", "clinic", "shop", "house", "workshop"];
  const type = row === 0 && column === 2 ? "market"
    : row === 1 && column === 1 ? "cafe"
    : types[(column * 3 + row * 5) % types.length];
  const building = {
    x, y, width, height, type,
    walls: [],
    floor: type === "market" ? "#b9a17c"
      : type === "cafe" ? "#9a795f"
      : type === "clinic" ? "#d3d4c6"
      : type === "shop" ? "#b5aa84"
      : "#887e67"
  };
  const wall = 12;

  addWall(building, x, y, width, wall);
  addWall(building, x, y, wall, height);
  addWall(building, x + width - wall, y, wall, height);
  addDoorwayWall(building, x, y + height - wall, width, wall, true, width / 2, 64);
  const partitionLength = height - wall * 2;
  addMultiDoorwayWall(
    building,
    x + width / 2,
    y + wall,
    partitionLength,
    wall,
    [70, partitionLength - 28],
    56
  );
  addDoorwayWall(building, x + wall, y + height * 0.55, width - wall * 2, wall, true, width * 0.72, 56);
  buildings.push(building);
}

for (let row = 0; row < 4; row++) {
  for (let column = 0; column < 5; column++) {
    createBuilding(column, row);
  }
}

function isInBuilding(x, y, inset = 18) {
  return buildings.some((building) =>
    x > building.x + inset && x < building.x + building.width - inset &&
    y > building.y + inset && y < building.y + building.height - inset
  );
}

function isOnBridge(x, radius = 0) {
  return ROAD_XS.some((roadX) =>
    Math.abs(x - (roadX + ROAD_WIDTH / 2)) < ROAD_WIDTH / 2 - radius
  );
}

function circleHitsRect(x, y, radius, rect) {
  const nearestX = Math.max(rect.x, Math.min(x, rect.x + rect.width));
  const nearestY = Math.max(rect.y, Math.min(y, rect.y + rect.height));
  return Math.hypot(x - nearestX, y - nearestY) < radius;
}

function hitsWall(x, y, radius) {
  return buildings.some((building) =>
    building.walls.some((wall) => circleHitsRect(x, y, radius, wall))
  );
}

function hitsTree(x, y, radius) {
  return trees.some((tree) => Math.hypot(x - tree.x, y - tree.y) < radius + tree.radius * 0.58);
}

function blockedAt(x, y, radius) {
  if (x < radius || x > WORLD_WIDTH - radius || y < radius || y > WORLD_HEIGHT - radius) return true;
  if (y + radius > RIVER_TOP && y - radius < RIVER_BOTTOM && !isOnBridge(x, radius)) return true;
  return hitsWall(x, y, radius) || hitsTree(x, y, radius);
}

function moveActor(actor, dx, dy) {
  if (!blockedAt(actor.x + dx, actor.y, actor.r)) actor.x += dx;
  if (!blockedAt(actor.x, actor.y + dy, actor.r)) actor.y += dy;
}

function createScenery() {
  for (let i = 0; i < 720; i++) {
    const x = Math.random() * WORLD_WIDTH;
    const y = Math.random() * WORLD_HEIGHT;
    if (y > RIVER_TOP - 35 && y < RIVER_BOTTOM + 35) continue;
    if (buildings.some((building) =>
      x > building.x - 20 && x < building.x + building.width + 20 &&
      y > building.y - 20 && y < building.y + building.height + 20
    )) continue;
    if (ROAD_XS.some((roadX) => Math.abs(x - roadX) < ROAD_WIDTH + 25) ||
        ROAD_YS.some((roadY) => Math.abs(y - roadY) < ROAD_WIDTH + 25)) continue;
    grass.push({ x, y, size: 2 + Math.random() * 4, shade: Math.floor(Math.random() * 3) });
  }

  for (let i = 0; i < 170; i++) {
    const x = 25 + Math.random() * (WORLD_WIDTH - 50);
    const y = 25 + Math.random() * (WORLD_HEIGHT - 50);
    if (y > RIVER_TOP - 45 && y < RIVER_BOTTOM + 45) continue;
    if (isInBuilding(x, y, 35)) continue;
    if (ROAD_XS.some((roadX) => Math.abs(x - roadX) < ROAD_WIDTH + 45) ||
        ROAD_YS.some((roadY) => Math.abs(y - roadY) < ROAD_WIDTH + 45)) continue;
    const radius = 15 + Math.random() * 10;
    if (Math.hypot(x - player.x, y - player.y) < 120) continue;
    trees.push({ x, y, radius, shade: Math.floor(Math.random() * 3) });
  }
}
createScenery();

function cameraPosition() {
  return {
    x: Math.max(0, Math.min(WORLD_WIDTH - canvas.width, player.x - canvas.width / 2)),
    y: Math.max(0, Math.min(WORLD_HEIGHT - canvas.height, player.y - canvas.height / 2))
  };
}

function screenToWorld(x, y) {
  const camera = cameraPosition();
  return { x: x + camera.x, y: y + camera.y };
}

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
    const target = screenToWorld(mouse.x, mouse.y);
    const angle = Math.atan2(target.y - player.y, target.x - player.x);
    moveActor(player, Math.cos(angle) * 90, Math.sin(angle) * 90);
    player.dashCooldown = 1.5;
  }
  if (e.key.toLowerCase() === "r" && !player.reloading && player.ammo < player.maxAmmo) {
    player.reloading = true;
    setTimeout(() => { player.ammo = player.maxAmmo; player.reloading = false; }, 900);
  }
  if (e.key.toLowerCase() === "q" && player.ultCharge >= 100) {
    player.ultCharge = 0;
    for (let i = 0; i < 24; i++) {
      const angle = (Math.PI * 2 * i) / 24;
      bullets.push({ x: player.x, y: player.y, vx: Math.cos(angle) * 520, vy: Math.sin(angle) * 520, life: 1.2 });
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
  if (e.key !== "Enter") return;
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
});

function spawnEnemy() {
  if (enemies.length >= 14) return;
  let x = player.x;
  let y = player.y;
  for (let attempt = 0; attempt < 40; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 440 + Math.random() * 280;
    x = Math.max(30, Math.min(WORLD_WIDTH - 30, player.x + Math.cos(angle) * distance));
    y = Math.max(30, Math.min(WORLD_HEIGHT - 30, player.y + Math.sin(angle) * distance));
    if (!blockedAt(x, y, 16)) break;
  }
  if (blockedAt(x, y, 16)) return;
  enemies.push({
    x, y, r: 14, hp: 30, speed: 85 + Math.random() * 30,
    angle: Math.random() * Math.PI * 2, patrolTimer: 1 + Math.random() * 2,
    alertTimer: 0, targetX: x, targetY: y
  });
}

function spawnCrate() {
  if (crates.length >= 8 || buildings.length === 0) return;
  for (let attempt = 0; attempt < 30; attempt++) {
    const building = buildings[Math.floor(Math.random() * buildings.length)];
    const x = building.x + 30 + Math.random() * (building.width - 60);
    const y = building.y + 30 + Math.random() * (building.height - 60);
    if (hitsWall(x, y, 15)) continue;
    const roll = Math.random();
    const type = roll < 0.45 ? "ammo" : roll < 0.85 ? "cash" : "bomb";
    crates.push({ x, y, r: 13, type, buildingType: building.type });
    return;
  }
}

function angleDifference(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function lineBlocked(x1, y1, x2, y2) {
  const distance = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.ceil(distance / 12);
  for (let step = 1; step < steps; step++) {
    const t = step / steps;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    if (hitsWall(x, y, 1) || hitsTree(x, y, 1)) return true;
  }
  return false;
}

function killEnemy(index) {
  enemies.splice(index, 1);
  kills++;
  const bounty = 12 + Math.floor(Math.random() * 9);
  cash += bounty;
  player.ultCharge = Math.min(100, player.ultCharge + 10);
  showMessage(`Enemy defeated: +$${bounty} bounty | ${kills} total kills`);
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
      if (enemy.hp <= 0) killEnemy(i);
    }
  }
}

function drawTown() {
  ctx.fillStyle = "#527b43";
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  const grassShades = ["#5d884b", "#608b4e", "#4c753e"];
  grass.forEach((patch) => {
    ctx.fillStyle = grassShades[patch.shade];
    ctx.fillRect(patch.x, patch.y, patch.size, patch.size);
  });

  ctx.fillStyle = "#817d6a";
  ROAD_XS.forEach((x) => ctx.fillRect(x, 0, ROAD_WIDTH, WORLD_HEIGHT));
  ROAD_YS.forEach((y) => ctx.fillRect(0, y, WORLD_WIDTH, ROAD_WIDTH));
  ctx.fillStyle = "#a69b78";
  ROAD_XS.forEach((x) => ctx.fillRect(x + 7, 0, ROAD_WIDTH - 14, WORLD_HEIGHT));
  ROAD_YS.forEach((y) => ctx.fillRect(0, y + 7, WORLD_WIDTH, ROAD_WIDTH - 14));

  ctx.fillStyle = "#267f9e";
  ctx.fillRect(0, RIVER_TOP, WORLD_WIDTH, RIVER_BOTTOM - RIVER_TOP);
  ctx.fillStyle = "rgba(151, 226, 221, 0.28)";
  for (let x = 0; x < WORLD_WIDTH; x += 125) {
    const waveY = RIVER_TOP + 24 + Math.sin(x * 0.018) * 9;
    ctx.fillRect(x, waveY, 62, 3);
    ctx.fillRect(x + 48, RIVER_TOP + 78 + Math.cos(x * 0.014) * 8, 36, 2);
  }
  ROAD_XS.forEach((x) => {
    ctx.fillStyle = "#9c927a";
    ctx.fillRect(x - 9, RIVER_TOP, ROAD_WIDTH + 18, RIVER_BOTTOM - RIVER_TOP);
    ctx.fillStyle = "#c1b292";
    ctx.fillRect(x, RIVER_TOP, ROAD_WIDTH, RIVER_BOTTOM - RIVER_TOP);
    ctx.fillStyle = "#837a68";
    ctx.fillRect(x + 9, RIVER_TOP, 5, RIVER_BOTTOM - RIVER_TOP);
    ctx.fillRect(x + ROAD_WIDTH - 14, RIVER_TOP, 5, RIVER_BOTTOM - RIVER_TOP);
  });

  buildings.forEach((building) => {
    ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
    ctx.fillRect(building.x + 8, building.y + 10, building.width, building.height);
    ctx.fillStyle = building.floor;
    ctx.fillRect(building.x + 5, building.y + 5, building.width - 10, building.height - 10);
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    for (let y = building.y + 22; y < building.y + building.height - 15; y += 28) {
      ctx.fillRect(building.x + 14, y, building.width - 28, 1);
    }

    ctx.fillStyle = "#665b4c";
    building.walls.forEach((wall) => ctx.fillRect(wall.x, wall.y, wall.width, wall.height));
    ctx.fillStyle = "#d4b68a";
    ctx.fillRect(building.x + building.width / 2 - 25, building.y + building.height - 12, 50, 5);

    const sign = building.type.toUpperCase();
    ctx.fillStyle = building.type === "market" ? "#e1c345"
      : building.type === "cafe" ? "#d48b64"
      : building.type === "clinic" ? "#e4ece0"
      : building.type === "shop" ? "#d9c985"
      : "#c2b9a0";
    ctx.font = "bold 11px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(sign, building.x + building.width / 2, building.y + 21);
  });

  const treeColors = ["#315c38", "#3b6d3e", "#467747"];
  trees.forEach((tree) => {
    ctx.fillStyle = "#514431";
    ctx.fillRect(tree.x - 4, tree.y + 1, 8, tree.radius * 0.8);
    ctx.fillStyle = treeColors[tree.shade];
    ctx.beginPath();
    ctx.arc(tree.x, tree.y, tree.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(180, 214, 125, 0.25)";
    ctx.beginPath();
    ctx.arc(tree.x - tree.radius * 0.25, tree.y - tree.radius * 0.3, tree.radius * 0.48, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawCrate(crate) {
  const colors = { ammo: "#4cc9f0", cash: "#8ac926", bomb: "#ff7b00" };
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(crate.x - crate.r + 3, crate.y - crate.r + 4, crate.r * 2, crate.r * 2);
  ctx.fillStyle = colors[crate.type];
  ctx.fillRect(crate.x - crate.r, crate.y - crate.r, crate.r * 2, crate.r * 2);
  ctx.strokeStyle = "#27251f";
  ctx.lineWidth = 2;
  ctx.strokeRect(crate.x - crate.r, crate.y - crate.r, crate.r * 2, crate.r * 2);
  ctx.fillStyle = "#171914";
  ctx.font = "bold 15px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(crate.type === "ammo" ? "A" : crate.type === "cash" ? "$" : "!", crate.x, crate.y);
}

function spawnTimerDelay() {
  return 5.5 + Math.random() * 1.5;
}

let spawnTimer = 2;
let crateTimer = 3;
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
    const length = Math.hypot(dx, dy);
    moveActor(player, (dx / length) * player.speed * dt, (dy / length) * player.speed * dt);
  }

  if (player.dashCooldown > 0) player.dashCooldown -= dt;
  if (player.fireTimer > 0) player.fireTimer -= dt;

  const aim = screenToWorld(mouse.x, mouse.y);
  if (mouse.down && player.fireTimer <= 0 && player.ammo > 0 && !player.reloading) {
    const angle = Math.atan2(aim.y - player.y, aim.x - player.x);
    bullets.push({ x: player.x, y: player.y, vx: Math.cos(angle) * 600, vy: Math.sin(angle) * 600, life: 1.5 });
    player.ammo--;
    player.fireTimer = 0.14;
  }

  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnEnemy();
    spawnTimer = spawnTimerDelay();
  }
  crateTimer -= dt;
  if (crateTimer <= 0) {
    spawnCrate();
    crateTimer = 8;
  }

  for (let i = bullets.length - 1; i >= 0; i--) {
    const bullet = bullets[i];
    const nextX = bullet.x + bullet.vx * dt;
    const nextY = bullet.y + bullet.vy * dt;
    bullet.life -= dt;
    if (blockedAt(nextX, nextY, 3) || bullet.life <= 0) {
      bullets.splice(i, 1);
    } else {
      bullet.x = nextX;
      bullet.y = nextY;
    }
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
      showMessage(`Cash crate: +$${found} | Use "upgrade speed" at the terminal`);
    } else {
      detonateCrate(crate);
    }
  }

  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    const distance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
    const toPlayer = Math.atan2(player.y - enemy.y, player.x - enemy.x);
    const canSeePlayer = distance <= visionRange &&
      Math.abs(angleDifference(toPlayer, enemy.angle)) <= visionHalfAngle &&
      !lineBlocked(enemy.x, enemy.y, player.x, player.y);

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
      moveSpeed = enemy.speed * 1.2;
    } else {
      enemy.patrolTimer -= dt;
      if (enemy.patrolTimer <= 0) {
        enemy.angle += (Math.random() - 0.5) * Math.PI;
        enemy.patrolTimer = 1 + Math.random() * 2;
      }
      moveAngle = enemy.angle;
      moveSpeed = enemy.speed * 0.2;
    }
    moveActor(enemy, Math.cos(moveAngle) * moveSpeed * dt, Math.sin(moveAngle) * moveSpeed * dt);

    if (distance < player.r + enemy.r && !godMode) {
      player.hp = Math.max(0, player.hp - 25 * dt);
    }

    for (let j = bullets.length - 1; j >= 0; j--) {
      const bullet = bullets[j];
      if (Math.hypot(bullet.x - enemy.x, bullet.y - enemy.y) < enemy.r + 4) {
        enemy.hp -= player.damage;
        bullets.splice(j, 1);
        if (enemy.hp <= 0) {
          killEnemy(i);
          break;
        }
      }
    }
  }

  for (let i = explosions.length - 1; i >= 0; i--) {
    explosions[i].life -= dt;
    if (explosions[i].life <= 0) explosions.splice(i, 1);
  }

  const camera = cameraPosition();
  ctx.fillStyle = "#527b43";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  drawTown();

  crates.forEach(drawCrate);
  enemies.forEach((enemy) => {
    ctx.beginPath();
    ctx.moveTo(enemy.x, enemy.y);
    ctx.arc(enemy.x, enemy.y, visionRange, enemy.angle - visionHalfAngle, enemy.angle + visionHalfAngle);
    ctx.closePath();
    ctx.fillStyle = enemy.alertTimer > 0 ? "rgba(255, 75, 75, 0.13)" : "rgba(255, 230, 120, 0.1)";
    ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.4)";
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

  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(player.x - player.r + 4, player.y - player.r + 6, player.r * 2, player.r * 2);
  ctx.fillStyle = "#4cc9f0";
  ctx.fillRect(player.x - player.r, player.y - player.r, player.r * 2, player.r * 2);
  ctx.fillStyle = "#ffd166";
  bullets.forEach((bullet) => ctx.fillRect(bullet.x - 3, bullet.y - 3, 6, 6));
  ctx.restore();

  const message = statusTimer > 0
    ? statusMessage
    : "WASD move | Mouse shoot | Space dash | R reload | Q special | ~ upgrades";
  hud.innerHTML = `HP: ${Math.ceil(player.hp)}/${player.maxHp} | AMMO: ${player.reloading ? "RELOADING..." : player.ammo + "/" + player.maxAmmo} | ULT [Q]: ${player.ultCharge}% | CASH: $${cash} | KILLS: ${kills}<br>${message}`;
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
