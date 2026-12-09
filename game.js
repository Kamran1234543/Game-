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

const player = {
  x: canvas.width / 2, y: canvas.height / 2, r: 14, speed: 220,
  hp: 100, maxHp: 100, ammo: 12, maxAmmo: 12, reloading: false,
  dashCooldown: 0, ultCharge: 100, fireTimer: 0
};

const bullets = [];
const enemies = [];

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
    player.x += Math.cos(ang) * 90;
    player.y += Math.sin(ang) * 90;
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

cmdInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    const val = cmdInput.value.trim().toLowerCase();
    if (val === "god") godMode = !godMode;
    if (val === "refill") { player.hp = player.maxHp; player.ammo = player.maxAmmo; player.ultCharge = 100; }
    if (val === "spawn") spawnEnemy();
    if (val === "clear") enemies.length = 0;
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
  enemies.push({ x, y, r: 14, hp: 30, speed: 95 + Math.random() * 40 });
}

let spawnTimer = 0;
let last = performance.now();

function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  // Movement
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

  if (player.dashCooldown > 0) player.dashCooldown -= dt;
  if (player.fireTimer > 0) player.fireTimer -= dt;

  // Shooting
  if (mouse.down && player.fireTimer <= 0 && player.ammo > 0 && !player.reloading) {
    const ang = Math.atan2(mouse.y - player.y, mouse.x - player.x);
    bullets.push({ x: player.x, y: player.y, vx: Math.cos(ang) * 600, vy: Math.sin(ang) * 600, life: 1.5 });
    player.ammo--;
    player.fireTimer = 0.14;
  }

  // Enemy spawning
  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnEnemy();
    spawnTimer = 1.4;
  }

  // Update bullets
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    if (b.life <= 0) bullets.splice(i, 1);
  }

  // Update enemies & collisions
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    const ang = Math.atan2(player.y - e.y, player.x - e.x);
    e.x += Math.cos(ang) * e.speed * dt;
    e.y += Math.sin(ang) * e.speed * dt;

    if (Math.hypot(player.x - e.x, player.y - e.y) < player.r + e.r && !godMode) {
      player.hp = Math.max(0, player.hp - 25 * dt);
    }

    for (let j = bullets.length - 1; j >= 0; j--) {
      const b = bullets[j];
      if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + 4) {
        e.hp -= 15;
        bullets.splice(j, 1);
        if (e.hp <= 0) {
          enemies.splice(i, 1);
          player.ultCharge = Math.min(100, player.ultCharge + 10);
          break;
        }
      }
    }
  }

  // Render (2.5D shadow + top offset)
  ctx.fillStyle = "#181a1f";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Enemies
  enemies.forEach((e) => {
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(e.x - e.r + 4, e.y - e.r + 6, e.r * 2, e.r * 2);
    ctx.fillStyle = "#e04f5f";
    ctx.fillRect(e.x - e.r, e.y - e.r, e.r * 2, e.r * 2);
  });

  // Player
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.fillRect(player.x - player.r + 4, player.y - player.r + 6, player.r * 2, player.r * 2);
  ctx.fillStyle = "#4cc9f0";
  ctx.fillRect(player.x - player.r, player.y - player.r, player.r * 2, player.r * 2);

  // Bullets
  ctx.fillStyle = "#ffd166";
  bullets.forEach((b) => ctx.fillRect(b.x - 3, b.y - 3, 6, 6));

  hud.innerHTML = `HP: ${Math.ceil(player.hp)} | AMMO: ${player.reloading ? "RELOADING..." : player.ammo + "/" + player.maxAmmo} | ULT [Q]: ${player.ultCharge}% | [~] Terminal`;
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
