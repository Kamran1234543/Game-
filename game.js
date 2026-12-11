const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const hud = document.getElementById("hud");
const term = document.getElementById("terminal");
const cmdInput = document.getElementById("cmd");
const shopPanel = document.getElementById("shop-panel");
const shopItems = document.getElementById("shop-items");
const shopCash = document.getElementById("shop-cash");
const shopInventory = document.getElementById("shop-inventory");
const soundToggle = document.getElementById("sound-toggle");
let activeShopCategory = "guns";
let shopOpen = false;
let gameAudio = null;
let gameAudioMaster = null;
let gameNoiseBuffer = null;
let bossMusicTimer = null;
let bossMusicGain = null;
let bossMusicBeat = 0;
let ambientMusicTimer = null;
let ambientMusicGain = null;
let ambientMusicBeat = 0;
let deathMusicTimer = null;
let deathMusicGain = null;
let deathMusicBeat = 0;
let victoryMusicTimer = null;
let victoryMusicGain = null;
let victoryMusicBeat = 0;
let keysSpotChantCooldown = 0;
let keysKillChantCooldown = 0;
let gameSoundsEnabled = true;
const gameSoundCooldowns = new Map();
let playerStepTimer = 0;
let playerStepIndex = 0;
let nukeFlashTimer = 0;
let nukeBlastTimer = 0;
const NUKE_BLAST_DURATION = 1.5;
const nukeSequence = { active: false, timer: 0, lastSecond: 0 };

function updateSoundToggle() {
  soundToggle.textContent = gameSoundsEnabled ? "Sound: On" : "Sound: Off";
  soundToggle.setAttribute("aria-pressed", String(gameSoundsEnabled));
}

function initializeGameAudio() {
  if (!gameSoundsEnabled) return;
  if (!gameAudio) {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) {
      gameSoundsEnabled = false;
      soundToggle.disabled = true;
      soundToggle.textContent = "Sound unavailable";
      soundToggle.setAttribute("aria-pressed", "false");
      showMessage("Sound is not supported by this browser.");
      return;
    }
    gameAudio = new AudioContextConstructor();
    gameAudioMaster = gameAudio.createGain();
    gameAudioMaster.gain.value = 0.22;
    gameAudioMaster.connect(gameAudio.destination);
  }
  if (gameAudio.state === "suspended") {
    gameAudio.resume().then(() => {
      if (playerDead) startDeathMusic();
      else if (gameWon) startVictoryMusic();
      else if (bossActive) startBossMusic();
      else startAmbientMusic();
    }).catch(() => {
      showMessage("Sound could not start. Try toggling sound again.");
    });
  } else if (playerDead) {
    startDeathMusic();
  } else if (gameWon) {
    startVictoryMusic();
  } else if (bossActive) {
    startBossMusic();
  } else {
    startAmbientMusic();
  }
}

function playMusicNote(gain, frequency, duration, volume, waveform = "triangle") {
  if (!gameAudio || !gain || gameAudio.state !== "running") return;
  const start = gameAudio.currentTime;
  const oscillator = gameAudio.createOscillator();
  const envelope = gameAudio.createGain();
  oscillator.type = waveform;
  oscillator.frequency.setValueAtTime(frequency, start);
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.linearRampToValueAtTime(volume, start + 0.025);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(envelope);
  envelope.connect(gain);
  oscillator.start(start);
  oscillator.stop(start + duration);
}

function stopAmbientMusic() {
  if (ambientMusicTimer !== null) {
    clearInterval(ambientMusicTimer);
    ambientMusicTimer = null;
  }
  if (ambientMusicGain && gameAudio) {
    ambientMusicGain.gain.setTargetAtTime(0, gameAudio.currentTime, 0.12);
    const oldGain = ambientMusicGain;
    setTimeout(() => oldGain.disconnect(), 700);
    ambientMusicGain = null;
  }
}

function startAmbientMusic() {
  if (!gameSoundsEnabled || bossActive || !gameAudio || gameAudio.state !== "running" ||
      ambientMusicTimer !== null) return;
  stopBossMusic();
  ambientMusicGain = gameAudio.createGain();
  ambientMusicGain.gain.value = 0.22;
  ambientMusicGain.connect(gameAudioMaster);
  const melody = [261.63, 329.63, 392, 329.63, 293.66, 349.23, 440, 349.23];
  ambientMusicBeat = 0;
  const playBeat = () => {
    if (!gameSoundsEnabled || bossActive || !gameAudio || gameAudio.state !== "running") {
      stopAmbientMusic();
      return;
    }
    const note = melody[ambientMusicBeat % melody.length];
    playMusicNote(ambientMusicGain, note, 0.44, 0.07);
    if (ambientMusicBeat % 4 === 0) playMusicNote(ambientMusicGain, note / 2, 0.7, 0.045, "sine");
    ambientMusicBeat++;
  };
  playBeat();
  ambientMusicTimer = setInterval(playBeat, 480);
}

function stopBossMusic() {
  if (bossMusicTimer !== null) {
    clearInterval(bossMusicTimer);
    bossMusicTimer = null;
  }
  if (bossMusicGain && gameAudio) {
    bossMusicGain.gain.setTargetAtTime(0, gameAudio.currentTime, 0.08);
    const oldGain = bossMusicGain;
    setTimeout(() => oldGain.disconnect(), 600);
    bossMusicGain = null;
  }
}

function startBossMusic() {
  if (!gameSoundsEnabled || !bossActive || !gameAudio || gameAudio.state !== "running" ||
      bossMusicTimer !== null) return;
  stopAmbientMusic();
  stopDeathMusic();
  stopVictoryMusic();
  bossMusicGain = gameAudio.createGain();
  const profiles = {
    25: { melody: [220, 261.63, 293.66, 349.23, 329.63, 293.66, 261.63, 196], interval: 320, volume: 0.7, waveform: "triangle" },
    50: { melody: [196, 233.08, 277.18, 233.08, 311.13, 277.18, 233.08, 174.61], interval: 285, volume: 0.75, waveform: "square" },
    75: { melody: [164.81, 196, 246.94, 196, 293.66, 246.94, 196, 146.83], interval: 250, volume: 0.82, waveform: "sawtooth" },
    101: { melody: [130.81, 155.56, 196, 233.08, 196, 155.56, 130.81, 116.54], interval: 220, volume: 0.9, waveform: "sawtooth" },
    125: { melody: [184.99, 220, 261.63, 311.13, 261.63, 220, 196, 164.81], interval: 270, volume: 0.78, waveform: "square" },
    150: { melody: [110, 130.81, 164.81, 196, 164.81, 130.81, 110, 98], interval: 200, volume: 0.95, waveform: "sawtooth" }
  };
  const profile = profiles[level] || profiles[25];
  bossMusicGain.gain.value = profile.volume;
  bossMusicGain.connect(gameAudioMaster);
  bossMusicBeat = 0;
  const playBeat = () => {
    if (!gameSoundsEnabled || !bossActive || !gameAudio || gameAudio.state !== "running") {
      stopBossMusic();
      return;
    }
    const note = profile.melody[bossMusicBeat % profile.melody.length];
    playMusicNote(bossMusicGain, note, profile.interval / 1000 * 0.82, 0.23, profile.waveform);
    if (bossMusicBeat % 4 === 0) playMusicNote(bossMusicGain, note / 2, profile.interval / 1000 * 1.3, 0.25, "sawtooth");
    bossMusicBeat++;
  };
  playBeat();
  bossMusicTimer = setInterval(playBeat, profile.interval);
}

function stopDeathMusic() {
  if (deathMusicTimer !== null) {
    clearInterval(deathMusicTimer);
    deathMusicTimer = null;
  }
  if (deathMusicGain && gameAudio) {
    deathMusicGain.gain.setTargetAtTime(0, gameAudio.currentTime, 0.1);
    const oldGain = deathMusicGain;
    setTimeout(() => oldGain.disconnect(), 700);
    deathMusicGain = null;
  }
}

function startDeathMusic() {
  if (!gameSoundsEnabled || !playerDead || !gameAudio || gameAudio.state !== "running" ||
      deathMusicTimer !== null) return;
  stopAmbientMusic();
  stopBossMusic();
  stopVictoryMusic();
  deathMusicGain = gameAudio.createGain();
  deathMusicGain.gain.value = 0.5;
  deathMusicGain.connect(gameAudioMaster);
  const melody = [196, 174.61, 146.83, 130.81, 110, 98];
  deathMusicBeat = 0;
  const playBeat = () => {
    if (!gameSoundsEnabled || !playerDead || !gameAudio || gameAudio.state !== "running") {
      stopDeathMusic();
      return;
    }
    const note = melody[deathMusicBeat % melody.length];
    playMusicNote(deathMusicGain, note, 0.52, 0.15, "triangle");
    if (deathMusicBeat % 2 === 0) playMusicNote(deathMusicGain, note / 2, 0.72, 0.1, "sine");
    deathMusicBeat++;
  };
  playBeat();
  deathMusicTimer = setInterval(playBeat, 620);
}

function stopVictoryMusic() {
  if (victoryMusicTimer !== null) {
    clearInterval(victoryMusicTimer);
    victoryMusicTimer = null;
  }
  if (victoryMusicGain && gameAudio) {
    victoryMusicGain.gain.setTargetAtTime(0, gameAudio.currentTime, 0.12);
    const oldGain = victoryMusicGain;
    setTimeout(() => oldGain.disconnect(), 700);
    victoryMusicGain = null;
  }
}

function startVictoryMusic() {
  if (!gameSoundsEnabled || !gameWon || !gameAudio || gameAudio.state !== "running" ||
      victoryMusicTimer !== null) return;
  stopAmbientMusic();
  stopBossMusic();
  stopDeathMusic();
  victoryMusicGain = gameAudio.createGain();
  victoryMusicGain.gain.value = 0.55;
  victoryMusicGain.connect(gameAudioMaster);
  const melody = [261.63, 329.63, 392, 523.25, 392, 329.63, 440, 523.25];
  victoryMusicBeat = 0;
  const playBeat = () => {
    if (!gameSoundsEnabled || !gameWon || !gameAudio || gameAudio.state !== "running") {
      stopVictoryMusic();
      return;
    }
    const note = melody[victoryMusicBeat % melody.length];
    playMusicNote(victoryMusicGain, note, 0.34, 0.12, "triangle");
    if (victoryMusicBeat % 4 === 0) playMusicNote(victoryMusicGain, note / 2, 0.6, 0.08, "sine");
    victoryMusicBeat++;
  };
  playBeat();
  victoryMusicTimer = setInterval(playBeat, 380);
}

function playGameSound(name, detail = "", volumeScale = 1) {
  if (!gameSoundsEnabled || !gameAudio || !gameAudioMaster || gameAudio.state === "closed") return;
  const now = gameAudio.currentTime;
  const cooldown = name === "enemyShot" ? 0.18
    : name === "allyShot" ? 0.12
      : name === "playerHit" ? 0.28
        : name === "bossHit" ? 0.12
          : name === "enemyAlert" ? 0.65
          : name === "enemyHit" ? 0.04
            : name === "enemyKill" ? 0.05 : 0;
  const lastPlayed = gameSoundCooldowns.get(name) || 0;
  if (lastPlayed && now - lastPlayed < cooldown) return;
  gameSoundCooldowns.set(name, now);

  const tone = (frequency, endFrequency, duration, waveform = "sine", volume = 0.25, delay = 0) => {
    const oscillator = gameAudio.createOscillator();
    const envelope = gameAudio.createGain();
    const start = now + delay;
    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(Math.max(1, frequency), start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), start + duration);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.linearRampToValueAtTime(volume * volumeScale, start + Math.min(0.008, duration / 3));
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(envelope);
    envelope.connect(gameAudioMaster);
    oscillator.start(start);
    oscillator.stop(start + duration);
  };
  const noise = (duration, volume = 0.16, cutoff = 2400, delay = 0) => {
    if (!gameNoiseBuffer) {
      gameNoiseBuffer = gameAudio.createBuffer(1, gameAudio.sampleRate, gameAudio.sampleRate);
      const samples = gameNoiseBuffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const source = gameAudio.createBufferSource();
    const filter = gameAudio.createBiquadFilter();
    const envelope = gameAudio.createGain();
    const start = now + delay;
    source.buffer = gameNoiseBuffer;
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoff, start);
    envelope.gain.setValueAtTime(volume * volumeScale, start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(gameAudioMaster);
    source.start(start);
    source.stop(start + duration);
  };

  if (name === "shot" || name === "allyShot" || name === "enemyShot") {
    const frequencies = detail === "shotgun" ? [125, 45, 0.13]
      : detail === "machinegun" ? [360, 105, 0.065]
        : detail === "rifle" ? [210, 58, 0.11] : [270, 75, 0.085];
    const volume = name === "enemyShot" ? 0.08 : name === "allyShot" ? 0.055 : 0.19;
    tone(frequencies[0], frequencies[1], frequencies[2], "sawtooth", volume);
    noise(frequencies[2] * 0.7, volume * 0.7, detail === "shotgun" ? 1200 : 3200);
  } else if (name === "enemyHit") {
    tone(620, 280, 0.045, "triangle", 0.08);
  } else if (name === "enemyKill") {
    tone(360, 150, 0.1, "triangle", 0.13);
  } else if (name === "bossHit") {
    tone(145, 75, 0.16, "square", 0.17);
    noise(0.11, 0.09, 900);
  } else if (name === "bossDeath") {
    tone(190, 65, 0.5, "sawtooth", 0.2);
    tone(392, 784, 0.55, "triangle", 0.14, 0.12);
  } else if (name === "playerHit") {
    tone(180, 55, 0.2, "sawtooth", 0.2);
    noise(0.14, 0.18, 1100);
  } else if (name === "reload") {
    tone(520, 360, 0.055, "square", 0.1);
    tone(420, 680, 0.07, "square", 0.1, 0.16);
  } else if (name === "dash") {
    tone(500, 140, 0.18, "sine", 0.13);
    noise(0.12, 0.08, 1800);
  } else if (name === "footstep") {
    const running = detail === "run";
    tone(playerStepIndex % 2 ? 92 : 108, running ? 62 : 75, running ? 0.065 : 0.085,
      "triangle", running ? 0.12 : 0.09);
    noise(running ? 0.055 : 0.07, running ? 0.11 : 0.075, 420);
  } else if (name === "grenadeThrow") {
    tone(360, 180, 0.11, "triangle", 0.12);
    noise(0.09, 0.08, 1300);
  } else if (name === "grenadeExplosion") {
    tone(115, 32, 0.38, "sawtooth", 0.24);
    noise(0.36, 0.24, 850);
  } else if (name === "enemyAlert") {
    tone(880, 660, 0.12, "square", 0.2);
    tone(880, 660, 0.12, "square", 0.2, 0.17);
  } else if (name === "enemyBomb") {
    tone(740, 980, 0.08, "square", 0.15);
    tone(740, 980, 0.08, "square", 0.15, 0.14);
  } else if (name === "knifeAttack") {
    tone(700, 180, 0.12, "sawtooth", 0.1);
    noise(0.08, 0.07, 1800);
  } else if (name === "ability") {
    tone(360, 720, 0.16, "triangle", 0.13);
    tone(540, 920, 0.2, "sine", 0.11, 0.1);
  } else if (name === "ammoPickup") {
    tone(440, 660, 0.09, "square", 0.09);
  } else if (name === "cashPickup") {
    tone(740, 1120, 0.12, "sine", 0.12);
    tone(980, 1380, 0.1, "sine", 0.09, 0.08);
  } else if (name === "heal") {
    tone(420, 760, 0.24, "sine", 0.12);
  } else if (name === "explosion") {
    tone(100, 28, 0.42, "sawtooth", 0.22);
    noise(0.48, 0.24, 700);
  } else if (name === "nuke") {
    tone(72, 18, 1.1, "sawtooth", 0.28);
    tone(44, 24, 1.3, "sine", 0.22, 0.08);
    noise(0.95, 0.28, 420, 0.06);
  } else if (name === "nukeAlarm") {
    tone(780, 780, 0.12, "square", 0.22);
    tone(780, 780, 0.12, "square", 0.22, 0.16);
    tone(620, 620, 0.14, "square", 0.19, 0.34);
  } else if (name === "nukeBlast") {
    tone(68, 18, 1.35, "sawtooth", 0.34);
    tone(42, 24, 1.7, "sine", 0.28, 0.08);
    noise(1.25, 0.36, 620);
    noise(0.75, 0.26, 1800, 0.18);
  } else if (name === "purchase" || name === "upgrade") {
    tone(520, 780, 0.1, "triangle", 0.12);
    tone(780, 1040, 0.12, "triangle", 0.12, 0.09);
  } else if (name === "purchaseFail") {
    tone(240, 165, 0.16, "square", 0.15);
    tone(180, 125, 0.18, "square", 0.11, 0.12);
  } else if (name === "keysWar") {
    tone(96, 58, 0.16, "sine", 0.16);
    noise(0.1, 0.11, 360);
    tone(78, 48, 0.17, "sine", 0.14, 0.2);
    noise(0.11, 0.09, 320, 0.2);
  } else if (name === "levelUp") {
    tone(440, 660, 0.18, "triangle", 0.14);
    tone(660, 880, 0.2, "triangle", 0.14, 0.13);
    tone(880, 1180, 0.24, "triangle", 0.14, 0.27);
  } else if (name === "bossAlert") {
    tone(130, 110, 0.55, "sawtooth", 0.16);
    tone(98, 82, 0.7, "sawtooth", 0.13, 0.42);
  } else if (name === "bossAttack") {
    tone(82, 38, 0.28, "sawtooth", 0.17);
    noise(0.22, 0.12, 650);
  } else if (name === "victory") {
    [523, 659, 784, 1047].forEach((frequency, index) =>
      tone(frequency, frequency * 1.04, 0.3, "triangle", 0.14, index * 0.14));
  } else if (name === "ui") {
    tone(620, 820, 0.045, "sine", 0.055);
  } else if (name === "error") {
    tone(220, 150, 0.12, "square", 0.09);
  }
}

function toggleGameSound() {
  gameSoundsEnabled = !gameSoundsEnabled;
  updateSoundToggle();
  if (gameSoundsEnabled) {
    initializeGameAudio();
  } else if (gameAudioMaster && gameAudio) {
    gameAudioMaster.gain.setTargetAtTime(0, gameAudio.currentTime, 0.02);
    stopBossMusic();
    stopAmbientMusic();
    stopDeathMusic();
    stopVictoryMusic();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }
  if (gameSoundsEnabled && gameAudioMaster && gameAudio) {
    gameAudioMaster.gain.setTargetAtTime(0.22, gameAudio.currentTime, 0.02);
    playGameSound("ui");
  }
}

function chantKeys(reason) {
  if (!gameSoundsEnabled) return;
  if (reason === "kill") {
    if (keysKillChantCooldown > 0) return;
    keysKillChantCooldown = 1.8;
  } else {
    if (keysSpotChantCooldown > 0) return;
    keysSpotChantCooldown = 5;
  }
  playGameSound("keysWar");
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    const chant = new SpeechSynthesisUtterance("Keys! Keys! Keys!");
    chant.rate = 1.05;
    chant.pitch = reason === "kill" ? 0.8 : 0.95;
    chant.volume = 0.85;
    window.speechSynthesis.speak(chant);
  }
}

soundToggle.addEventListener("click", toggleGameSound);
updateSoundToggle();
document.addEventListener("pointerdown", (event) => {
  if (!event.target.closest("#sound-toggle")) initializeGameAudio();
});
document.addEventListener("keydown", (event) => {
  if (!event.target.closest("#sound-toggle")) initializeGameAudio();
});
document.addEventListener("click", (event) => {
  if (event.target instanceof Element && event.target.closest("button") &&
      !event.target.closest("#sound-toggle")) playGameSound("ui");
});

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
let grenadeCooldown = 0;
let godMode = false;
let cash = 0;
let kills = 0;
let level = 1;
let levelKills = 0;
let bossActive = false;
let gameWon = false;
let mapId = 0;
let nukeCount = 0;
let currentSkin = "default";
let keyHireCount = 0;
let keyWageTimer = 60;
let statusMessage = "WASD move | Mouse shoot | Space dash | R reload | Q special";
let statusTimer = 0;
let playerDead = false;
let deathTimer = 0;
let checkpoint = null;
let defeatedBossLevels = new Set();
const CHECKPOINT_SAVE_KEY = "privacy-detective-checkpoint-v1";
const announcement = { text: "", subtext: "", timer: 0, duration: 0, color: "#fff" };
let checkpointWarningShown = false;
let selectedCharacter = "ranger";
const abilityState = { cooldown: 0, speedBoost: 1, speedBoostTimer: 0, shieldTimer: 0, rapidFireTimer: 0 };

const weapons = {
  pistol: { name: "Pistol", cost: 0, owned: true, damage: 15, fireRate: 0.14, pellets: 1, spread: 0.04, speed: 600, color: "#ffd166", ammoType: "pistol", magazineSize: 12, magazine: 12, reloading: false },
  shotgun: { name: "Shotgun", cost: 450, owned: false, damage: 12, fireRate: 0.72, pellets: 7, spread: 0.48, speed: 520, color: "#ff9f68", ammoType: "shells", magazineSize: 28, magazine: 0, reloading: false },
  machinegun: { name: "Machine Gun", cost: 900, owned: false, damage: 8, fireRate: 0.075, pellets: 1, spread: 0.1, speed: 650, color: "#f4ea73", ammoType: "smg", magazineSize: 120, magazine: 0, reloading: false },
  rifle: { name: "Rifle", cost: 1400, owned: false, damage: 32, fireRate: 0.48, pellets: 1, spread: 0.015, speed: 900, color: "#d8d2ff", ammoType: "rifle", magazineSize: 48, magazine: 0, reloading: false }
};

const ammoCatalog = {
  pistol: { name: "Pistol Ammo", weapon: "Pistol", packSize: 48, cost: 25 },
  shells: { name: "Shotgun Shells", weapon: "Shotgun", packSize: 28, cost: 35 },
  smg: { name: "SMG Ammo", weapon: "Machine Gun", packSize: 120, cost: 40 },
  rifle: { name: "Rifle Ammo", weapon: "Rifle", packSize: 48, cost: 35 }
};
const ammoInventory = { pistol: 48, shells: 0, smg: 0, rifle: 0 };

const skins = {
  default: { cost: 0, owned: true, color: "#4cc9f0", style: "default", perk: "No bonus" },
  army: { cost: 250, owned: false, color: "#768c46", style: "army", perk: "Take 25% less damage" },
  furry: { cost: 500, owned: false, color: "#d89562", style: "furry", perk: "Move 20% faster" },
  neon: { cost: 750, owned: false, color: "#d17aff", style: "neon", perk: "Shoot 20% faster" },
  fox: { cost: 1000, owned: false, color: "#f08c38", style: "fox", perk: "Earn 25% more bounty cash" }
};

const characters = {
  ranger: {
    name: "Field Ranger", species: "Human", rarity: "Common", cost: 0, owned: true,
    color: "#4cc9f0", style: "human", maxHealth: 100, speed: 1, damageReduction: 0, healing: 1, fireRate: 1,
    passive: "Balanced field training", weakness: "No special bonuses",
    ability: { name: "Adrenal Surge", kind: "speed", duration: 3, multiplier: 1.25, cooldown: 20 }
  },
  canine: {
    name: "Trail Runner", species: "Canine", rarity: "Uncommon", cost: 450, owned: false,
    color: "#e5aa68", style: "canine", maxHealth: 90, speed: 1.15, damageReduction: 0, healing: 1, fireRate: 1,
    passive: "15% faster movement",
    weakness: "10 less max health",
    ability: { name: "Quickstep", kind: "speed", duration: 4, multiplier: 1.35, cooldown: 24 }
  },
  sergal: {
    name: "Sergal Warden", species: "Sergal", rarity: "Rare", cost: 800, owned: false,
    color: "#9bc5a2", style: "sergal", maxHealth: 120, speed: 0.95, damageReduction: 0.12, healing: 1, fireRate: 1,
    passive: "+20 max health, 12% damage resistance",
    weakness: "5% slower movement",
    ability: { name: "Guard", kind: "shield", duration: 4, cooldown: 40 }
  },
  feline: {
    name: "Feline Medic", species: "Feline", rarity: "Uncommon", cost: 650, owned: false,
    color: "#d99ac8", style: "feline", maxHealth: 100, speed: 0.95, damageReduction: 0, healing: 1.25, fireRate: 1,
    passive: "25% stronger healing, normal weapon fire rate",
    weakness: "5% slower movement",
    ability: { name: "Field Treatment", kind: "heal", amount: 30, cooldown: 45 }
  },
  protogen: {
    name: "Protogen Engineer", species: "Protogen", rarity: "Rare", cost: 1000, owned: false,
    color: "#9de77c", style: "protogen", maxHealth: 95, speed: 1, damageReduction: 0, healing: 1, fireRate: 0.9,
    passive: "10% faster weapon fire",
    weakness: "5 less max health",
    ability: { name: "Overclock", kind: "rapidFire", duration: 5, multiplier: 0.65, cooldown: 45 }
  }
};
const abilityCooldowns = Object.fromEntries(Object.keys(characters).map((id) => [id, 0]));

const specialtyNames = {
  assault: "Assault",
  recon: "Recon",
  medic: "Medic",
  heavy: "Heavy",
  engineer: "Engineer",
  survivalist: "Survivalist"
};
const specialtyTrees = {
  assault: [
    ["Combat Training", "+3% weapon damage", { damage: 0.03 }],
    ["Stamina Training", "+5 stamina", { stamina: 5 }],
    ["Weapon Handling", "+5% weapon stability", { stability: 0.05 }],
    ["Quick Reload", "-5% reload time", { reload: 0.05 }],
    ["Combat Reflex", "+5% movement", { movement: 0.05 }],
    ["Armor Training", "+5 armor", { armor: 5 }],
    ["Advanced Handling", "+8% weapon stability", { stability: 0.08 }],
    ["Adrenaline", "+10% stamina recovery", { staminaRecovery: 0.1 }],
    ["Elite Combat", "+5% weapon damage", { damage: 0.05 }],
    ["Master Assault", "Unlock Combat Overdrive", { ability: "overdrive" }]
  ],
  recon: [
    ["Enhanced Vision", "+5% detection range", { detection: 0.05 }],
    ["Footstep Awareness", "+5% detection range", { detection: 0.05 }],
    ["Tracking", "+5% detection range", { detection: 0.05 }],
    ["Lightweight Gear", "+3% movement", { movement: 0.03 }],
    ["Scavenger", "+5% loot rewards", { loot: 0.05 }],
    ["Night Vision", "+5% detection range", { detection: 0.05 }],
    ["Advanced Radar", "+10% detection range", { detection: 0.1 }],
    ["Stealth Training", "Enemies need to be closer to spot you", { stealth: 0.1 }],
    ["Tactical Awareness", "+10% detection range", { detection: 0.1 }],
    ["Master Recon", "Unlock Advanced Recon Scan", { ability: "scan" }]
  ],
  medic: [
    ["Medical Training", "+5% healing", { healing: 0.05 }],
    ["Quick Treatment", "-5% recovery time", { recovery: 0.05 }],
    ["Medical Supplies", "+5% ammo crate supplies", { supplies: 0.05 }],
    ["Field Treatment", "+5% healing", { healing: 0.05 }],
    ["Emergency Response", "+5% recovery", { recovery: 0.05 }],
    ["Medical Knowledge", "+10% healing", { healing: 0.1 }],
    ["Advanced Treatment", "+5% recovery", { recovery: 0.05 }],
    ["Team Medic", "Keys allies deal +5% damage", { allyDamage: 0.05 }],
    ["Emergency Recovery", "+10% healing", { healing: 0.1 }],
    ["Master Medic", "Unlock Medical Support Field", { ability: "medicalField" }]
  ],
  heavy: [
    ["Reinforced Training", "+2 armor", { armor: 2 }],
    ["Stamina Reserve", "+5 stamina", { stamina: 5 }],
    ["Damage Control", "+2 armor", { armor: 2 }],
    ["Steady Aim", "+3% weapon damage", { damage: 0.03 }],
    ["Heavy Plating", "+4 armor", { armor: 4 }],
    ["Fortified", "+3% recovery", { recovery: 0.03 }],
    ["Bulwark", "+4 armor", { armor: 4 }],
    ["Last Stand", "+5% damage below half health", { lastStand: 0.05 }],
    ["Shock Absorbers", "+4 armor", { armor: 4 }],
    ["Master Heavy", "Unlock Bulwark Shield", { ability: "bulwark" }]
  ],
  engineer: [
    ["Field Mechanic", "+5% reload speed", { reload: 0.05 }],
    ["Ammo Scrounger", "+5% ammo crate supplies", { supplies: 0.05 }],
    ["Efficient Tools", "+5% stamina recovery", { staminaRecovery: 0.05 }],
    ["Quick Hands", "+5% reload speed", { reload: 0.05 }],
    ["Reinforced Kit", "+2 armor", { armor: 2 }],
    ["Supply Network", "+10% ammo crate supplies", { supplies: 0.1 }],
    ["Combat Repairs", "+5% recovery", { recovery: 0.05 }],
    ["Advanced Mechanic", "+5% reload speed", { reload: 0.05 }],
    ["Field Logistics", "+10% loot rewards", { loot: 0.1 }],
    ["Master Engineer", "Unlock Emergency Resupply", { ability: "resupply" }]
  ],
  survivalist: [
    ["Scavenger Training", "+5% loot rewards", { loot: 0.05 }],
    ["Endurance", "+5 stamina", { stamina: 5 }],
    ["Trail Sense", "+5% detection range", { detection: 0.05 }],
    ["Forager", "+5% loot rewards", { loot: 0.05 }],
    ["Light Pack", "+3% movement", { movement: 0.03 }],
    ["Resourceful", "+5% ammo crate supplies", { supplies: 0.05 }],
    ["Hardy", "+3% recovery", { recovery: 0.03 }],
    ["Predator's Instinct", "+5% weapon damage", { damage: 0.05 }],
    ["Fortune Finder", "+10% loot rewards", { loot: 0.1 }],
    ["Master Survivalist", "Unlock Supply Cache", { ability: "supplyCache" }]
  ]
};
const upgradeCostTable = [
  { cash: 500, points: 1 }, { cash: 1000, points: 1 }, { cash: 1500, points: 2 },
  { cash: 2000, points: 2 }, { cash: 3000, points: 3 }, { cash: 4000, points: 3 },
  { cash: 5000, points: 4 }, { cash: 6000, points: 4 }, { cash: 8000, points: 5 },
  { cash: 10000, points: 5 }
];
const attributeDefinitions = {
  health: { name: "Health", description: "+5 max health per level", max: 5, cash: 250, points: 1 },
  stamina: { name: "Stamina", description: "+5 max stamina per level", max: 5, cash: 250, points: 1 },
  movement: { name: "Movement", description: "+2% movement per level", max: 5, cash: 350, points: 1 },
  armor: { name: "Armor", description: "+2 armor per level", max: 5, cash: 400, points: 1 },
  recovery: { name: "Recovery", description: "+3% healing and stamina recovery per level", max: 5, cash: 300, points: 1 },
  carry: { name: "Carry Capacity", description: "+5% supply pickup per level", max: 5, cash: 250, points: 1 },
  detection: { name: "Detection", description: "+3% detection range per level", max: 5, cash: 300, points: 1 }
};
const specialtyState = {
  level: 1,
  xp: 0,
  upgradePoints: 0,
  primary: "assault",
  secondary: null,
  specialtyLevels: Object.fromEntries(Object.keys(specialtyTrees).map((id) => [id, 0])),
  attributes: Object.fromEntries(Object.keys(attributeDefinitions).map((id) => [id, 0])),
  mastery: Object.fromEntries(Object.keys(characters).map((id) => [id, { level: 1, xp: 0 }])),
  abilityCooldown: 0,
  activeAbility: "",
  activeAbilityTimer: 0
};
const SPECIALTY_SAVE_KEY = "privacy-detective-specialty-progress-v1";
const SPECIALTY_LEVEL_CAP = 50;
let activeSpecialtyTrack = "primary";
let specialtySaveWarningShown = false;

let equippedWeapon = "pistol";
const keysTeam = [];
const player = {
  x: WORLD_WIDTH / 2, y: 1145, r: 14, speed: 220,
  hp: 100, maxHp: 100, stamina: 100, ammo: 12, maxAmmo: 12,
  reloading: false, dashCooldown: 0, ultCharge: 100, fireTimer: 0
};

const upgradeLevels = { speed: 0, damage: 0, health: 0, ammo: 0 };
const bullets = [];
const enemies = [];
const crates = [];
const grenades = [];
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
  specialtyState.activeAbility = "";
  specialtyState.activeAbilityTimer = 0;
  specialtyState.abilityCooldown = 0;
  if (length > segmentStart) {
    addWall(building, x, y + segmentStart, thickness, length - segmentStart);
  }
}

function createBuilding(column, row) {
  const width = 300;
  const height = 245;
  const x = mapId === 0 ? 70 + column * 520 : 105 + column * 510;
  const y = mapId === 0 ? [100, 470, 840, 1450][row] : [130, 500, 870, 1450][row];
  const types = ["house", "house", "market", "cafe", "clinic", "shop", "house", "workshop"];
  const newMapTypes = ["bunker", "factory", "lab", "ruins", "armory", "outpost", "hangar", "ruins"];
  const type = mapId === 1 ? newMapTypes[(column * 3 + row * 5) % newMapTypes.length]
    : row === 0 && column === 2 ? "market"
    : row === 1 && column === 1 ? "cafe"
    : types[(column * 3 + row * 5) % types.length];
  const building = {
    x, y, width, height, type,
    walls: [],
    floor: type === "factory" ? "#626865"
      : type === "lab" ? "#697d80"
      : type === "bunker" ? "#68665b"
      : type === "ruins" ? "#78675d"
      : type === "armory" ? "#666f5e"
      : type === "outpost" ? "#756b59"
      : type === "hangar" ? "#747779"
      : type === "market" ? "#b9a17c"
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

  for (let i = 0; i < (mapId === 0 ? 170 : 90); i++) {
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

function setupMap() {
  buildings.length = 0;
  trees.length = 0;
  grass.length = 0;
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 5; column++) createBuilding(column, row);
  }
  createScenery();
}
setupMap();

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

function fireWeapon(angle, damage = weapons[equippedWeapon].damage) {
  const weapon = weapons[equippedWeapon];
  playGameSound("shot", equippedWeapon);
  const stability = getSpecialtyPerks().stability || 0;
  for (let pellet = 0; pellet < weapon.pellets; pellet++) {
    const spread = (Math.random() - 0.5) * weapon.spread * (1 - Math.min(0.5, stability));
    const shotAngle = angle + spread;
    bullets.push({
      x: player.x, y: player.y,
      vx: Math.cos(shotAngle) * weapon.speed,
      vy: Math.sin(shotAngle) * weapon.speed,
      life: 1.5, damage, color: weapon.color, owner: "player"
    });
  }
}

function throwGrenade() {
  if (grenadeCooldown > 0) {
    showMessage(`Grenade ready in ${grenadeCooldown.toFixed(1)}s.`);
    return;
  }
  const target = screenToWorld(mouse.x, mouse.y);
  const angle = Math.atan2(target.y - player.y, target.x - player.x);
  grenades.push({
    x: player.x, y: player.y,
    vx: Math.cos(angle) * 420, vy: Math.sin(angle) * 420,
    fuse: 0.75, radius: 155, damage: 100
  });
  grenadeCooldown = 2.2;
  playGameSound("grenadeThrow");
  showMessage("Grenade thrown!");
}

window.addEventListener("keydown", (e) => {
  if (e.key === "~" || e.key === "`") {
    e.preventDefault();
    shopOpen ? closeShop() : openShop();
    return;
  }
  if (e.key === "/") {
    e.preventDefault();
    if (shopOpen) closeShop();
    term.style.display = term.style.display === "block" ? "none" : "block";
    if (term.style.display === "block") cmdInput.focus();
    return;
  }
  if (e.key === "Escape") {
    if (shopOpen) closeShop();
    else if (term.style.display === "block") term.style.display = "none";
    return;
  }
  if (term.style.display === "block" || shopOpen) return;
  if (e.repeat) return;

  keys[e.key.toLowerCase()] = true;
  if (e.code === "Space" && player.dashCooldown <= 0) {
    if (player.stamina < 25) {
      showMessage("Need 25 stamina to dash.");
      return;
    }
    const target = screenToWorld(mouse.x, mouse.y);
    const angle = Math.atan2(target.y - player.y, target.x - player.x);
    moveActor(player, Math.cos(angle) * 90, Math.sin(angle) * 90);
    player.stamina -= 25;
    player.dashCooldown = 1.5;
    playGameSound("dash");
  }
  if (e.key.toLowerCase() === "r") reloadWeapon();
  if (e.key.toLowerCase() === "e") useCharacterAbility();
  if (e.key.toLowerCase() === "t") activateSpecialtyAbility();
  if (e.key.toLowerCase() === "q" && player.ultCharge >= 100) {
    playGameSound("ability");
    player.ultCharge = 0;
    for (let i = 0; i < 24; i++) {
      const angle = (Math.PI * 2 * i) / 24;
      bullets.push({
        x: player.x, y: player.y, vx: Math.cos(angle) * 520, vy: Math.sin(angle) * 520,
        life: 1.2, damage: 35, color: "#b8f2e6", owner: "player"
      });
    }
  }
  if (e.key.toLowerCase() === "g") throwGrenade();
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

function showAnnouncement(text, subtext = "", duration = 3.2, color = "#fff") {
  announcement.text = text;
  announcement.subtext = subtext;
  announcement.timer = duration;
  announcement.duration = duration;
  announcement.color = color;
}

function createCheckpoint() {
  return {
    version: 1,
    mapId,
    level,
    levelKills,
    gameWon,
    defeatedBossLevels: [...defeatedBossLevels]
  };
}

function saveCheckpoint() {
  checkpoint = createCheckpoint();
  try {
    localStorage.setItem(CHECKPOINT_SAVE_KEY, JSON.stringify(checkpoint));
  } catch (error) {
    if (!checkpointWarningShown) {
      checkpointWarningShown = true;
      showMessage("Progress could not be saved in this browser.");
    }
    console.warn("Unable to save level progress.", error);
  }
}

function restoreCheckpoint() {
  const saved = checkpoint || createCheckpoint();
  mapId = saved.mapId === 1 ? 1 : 0;
  level = Number.isInteger(saved.level) && saved.level >= 1 && saved.level <= 150
    ? saved.level : 1;
  levelKills = 0;
  gameWon = Boolean(saved.gameWon);
  defeatedBossLevels = new Set(Array.isArray(saved.defeatedBossLevels)
    ? saved.defeatedBossLevels.filter((value) => typeof value === "number")
    : []);
  player.hp = player.maxHp;
  player.ammo = weapons[equippedWeapon].magazine;
  player.maxAmmo = weaponMagazineCapacity(weapons[equippedWeapon]);
  player.ultCharge = 100;
  player.reloading = false;
  player.dashCooldown = 0;
  player.fireTimer = 0;
  player.x = WORLD_WIDTH / 2;
  player.y = mapId === 0 ? 1145 : 770;
  enemies.length = 0;
  bullets.length = 0;
  crates.length = 0;
  grenades.length = 0;
  explosions.length = 0;
  bossActive = false;
  playerDead = false;
  deathTimer = 0;
  setupMap();
  spawnTimer = 2;
  crateTimer = 3;
  keysTeam.forEach((ally, index) => {
    ally.x = player.x - 30 - index * 24;
    ally.y = player.y + 30;
  });
  stopDeathMusic();

  if (gameWon) {
    statusMessage = "YOU WIN! You completed both maps!";
    statusTimer = 1000000;
    showAnnouncement("YOU WIN", "You completed both maps", 6, "#ffd166");
    startVictoryMusic();
    return;
  }

  const bossLevels = mapId === 0 ? [25, 50, 75, 101] : [125, 150];
  if (bossLevels.includes(level) && !defeatedBossLevels.has(level)) spawnBoss();
  else startAmbientMusic();
}

function loadCheckpoint() {
  try {
    const saved = localStorage.getItem(CHECKPOINT_SAVE_KEY);
    if (!saved) return;
    const parsed = JSON.parse(saved);
    if (!parsed || parsed.version !== 1 || !Number.isInteger(parsed.level)) {
      throw new Error("Unsupported checkpoint data");
    }
    checkpoint = parsed;
    restoreCheckpoint();
    showAnnouncement("PROGRESS RESTORED", `Level ${level}`, 2.8, "#8be9fd");
  } catch (error) {
    localStorage.removeItem(CHECKPOINT_SAVE_KEY);
    checkpoint = null;
    showMessage("Saved level progress could not be loaded.");
    console.warn("Unable to load level progress.", error);
  }
}

function beginDeath() {
  if (playerDead || godMode) return;
  playerDead = true;
  deathTimer = 2.6;
  player.hp = 0;
  mouse.down = false;
  Object.keys(keys).forEach((key) => { keys[key] = false; });
  stopAmbientMusic();
  stopBossMusic();
  stopVictoryMusic();
  showAnnouncement("YOU DIED", "Restarting this level...", 3.2, "#ff5d5d");
  playGameSound("playerHit");
  startDeathMusic();
}

function respawnFromCheckpoint() {
  stopDeathMusic();
  restoreCheckpoint();
  showAnnouncement("LEVEL RESTARTED", `Level ${level}`, 2.2, "#f4ea73");
}

function damageTaken(amount) {
  const perks = getSpecialtyPerks();
  const passiveReduction = characters[selectedCharacter].damageReduction;
  const outfitReduction = currentSkin === "army" ? 0.25 : 0;
  const abilityReduction = abilityState.shieldTimer > 0 ||
    (specialtyState.activeAbility === "bulwark" && specialtyState.activeAbilityTimer > 0) ? 0.35 : 0;
  const armorReduction = ((perks.armor || 0) + getAttributeLevel("armor") * 2) * 0.01;
  const reduction = Math.min(0.6, passiveReduction + outfitReduction +
    abilityReduction + armorReduction);
  return Math.max(1, amount * (1 - reduction));
}

function healPlayer(amount) {
  const healing = Math.round(amount * getHealingMultiplier());
  const restored = Math.min(healing, player.maxHp - player.hp);
  player.hp += restored;
  return restored;
}

function applyCharacterSelection(id) {
  selectedCharacter = id;
  player.maxHp = Math.min(160, characters[id].maxHealth + upgradeLevels.health * 20 +
    getAttributeLevel("health") * 5);
  player.hp = Math.min(player.hp, player.maxHp);
  player.stamina = Math.min(player.stamina, getMaxStamina());
}

function getAttributeLevel(id) {
  return specialtyState.attributes[id] || 0;
}

function getSelectedSpecialties() {
  return [specialtyState.primary, specialtyState.secondary].filter((id) =>
    id && Object.prototype.hasOwnProperty.call(specialtyTrees, id)
  );
}

function getSpecialtyPerks() {
  const perks = {};
  getSelectedSpecialties().forEach((id) => {
    const levelCount = specialtyState.specialtyLevels[id] || 0;
    specialtyTrees[id].slice(0, levelCount).forEach(([, , effects]) => {
      Object.entries(effects).forEach(([key, value]) => {
        if (typeof value === "number") perks[key] = (perks[key] || 0) + value;
      });
    });
  });
  return perks;
}

function getMaxStamina() {
  return 100 + getAttributeLevel("stamina") * 5 + (getSpecialtyPerks().stamina || 0);
}

function getHealingMultiplier() {
  const perks = getSpecialtyPerks();
  return characters[selectedCharacter].healing * (1 + (perks.healing || 0) +
    (perks.recovery || 0) + getAttributeLevel("recovery") * 0.03);
}

function getWeaponDamageMultiplier() {
  const perks = getSpecialtyPerks();
  const lowHealthBonus = player.hp <= player.maxHp * 0.5 ? perks.lastStand || 0 : 0;
  const overdrive = specialtyState.activeAbility === "overdrive" &&
    specialtyState.activeAbilityTimer > 0 ? 0.75 : 0;
  return 1 + (perks.damage || 0) + lowHealthBonus + overdrive;
}

function getLootMultiplier() {
  const perks = getSpecialtyPerks();
  return (currentSkin === "fox" ? 1.25 : 1) * (1 + (perks.loot || 0));
}

function getSupplyMultiplier() {
  const perks = getSpecialtyPerks();
  return 1 + (perks.supplies || 0) + getAttributeLevel("carry") * 0.05;
}

function getDetectionRange() {
  const perks = getSpecialtyPerks();
  return visionRange * (1 + (perks.detection || 0) + getAttributeLevel("detection") * 0.03);
}

function saveSpecialtyProgress() {
  try {
    localStorage.setItem(SPECIALTY_SAVE_KEY, JSON.stringify({
      level: specialtyState.level,
      xp: specialtyState.xp,
      upgradePoints: specialtyState.upgradePoints,
      primary: specialtyState.primary,
      secondary: specialtyState.secondary,
      specialtyLevels: specialtyState.specialtyLevels,
      attributes: specialtyState.attributes,
      mastery: specialtyState.mastery,
      cash,
      selectedCharacter,
      ownedCharacters: Object.fromEntries(Object.entries(characters).map(([id, character]) => [id, character.owned])),
      upgradeLevels,
      weapons: Object.fromEntries(Object.entries(weapons).map(([id, weapon]) => [id, {
        owned: weapon.owned, magazine: weapon.magazine, damage: weapon.damage
      }])),
      ammoInventory,
      skins: Object.fromEntries(Object.entries(skins).map(([id, skin]) => [id, skin.owned])),
      equippedWeapon,
      currentSkin,
      nukeCount
    }));
  } catch (error) {
    console.warn("Could not save local specialty progress.", error);
    if (!specialtySaveWarningShown) {
      specialtySaveWarningShown = true;
      showMessage("Progress could not be saved in this browser.");
    }
  }
}

function loadSpecialtyProgress() {
  let saved;
  try {
    const raw = localStorage.getItem(SPECIALTY_SAVE_KEY);
    if (!raw) return;
    saved = JSON.parse(raw);
  } catch (error) {
    console.warn("Could not read local specialty progress.", error);
    showMessage("Saved progress could not be read; starting with a new development profile.");
    return;
  }
  if (!saved || typeof saved !== "object") {
    showMessage("Saved progress was invalid; starting with a new development profile.");
    return;
  }

  specialtyState.level = Number.isInteger(saved.level)
    ? Math.max(1, Math.min(SPECIALTY_LEVEL_CAP, saved.level)) : 1;
  specialtyState.xp = Number.isFinite(saved.xp) ? Math.max(0, saved.xp) : 0;
  specialtyState.upgradePoints = Number.isInteger(saved.upgradePoints)
    ? Math.max(0, saved.upgradePoints) : 0;
  if (Object.prototype.hasOwnProperty.call(specialtyTrees, saved.primary)) specialtyState.primary = saved.primary;
  if (Object.prototype.hasOwnProperty.call(specialtyTrees, saved.secondary) &&
      saved.secondary !== specialtyState.primary && specialtyState.level >= 25) {
    specialtyState.secondary = saved.secondary;
  }
  Object.keys(specialtyTrees).forEach((id) => {
    const value = saved.specialtyLevels?.[id];
    specialtyState.specialtyLevels[id] = Number.isInteger(value) ? Math.max(0, Math.min(10, value)) : 0;
  });
  Object.keys(attributeDefinitions).forEach((id) => {
    const value = saved.attributes?.[id];
    specialtyState.attributes[id] = Number.isInteger(value)
      ? Math.max(0, Math.min(attributeDefinitions[id].max, value)) : 0;
  });
  Object.keys(characters).forEach((id) => {
    const rank = saved.mastery?.[id];
    if (rank && Number.isInteger(rank.level) && Number.isFinite(rank.xp)) {
      specialtyState.mastery[id] = {
        level: Math.max(1, Math.min(10, rank.level)),
        xp: Math.max(0, rank.xp)
      };
    }
    if (saved.ownedCharacters?.[id] === true) characters[id].owned = true;
  });
  Object.keys(upgradeLevels).forEach((id) => {
    const value = saved.upgradeLevels?.[id];
    if (Number.isInteger(value)) upgradeLevels[id] = Math.max(0, Math.min(20, value));
  });
  Object.keys(weapons).forEach((id) => {
    const savedWeapon = saved.weapons?.[id];
    if (!savedWeapon) return;
    if (savedWeapon.owned === true) weapons[id].owned = true;
    if (Number.isFinite(savedWeapon.damage)) {
      weapons[id].damage = Math.max(weapons[id].damage, savedWeapon.damage);
    }
    if (Number.isInteger(savedWeapon.magazine)) {
      weapons[id].magazine = Math.max(0, Math.min(weaponMagazineCapacity(weapons[id]), savedWeapon.magazine));
    }
  });
  Object.keys(ammoInventory).forEach((id) => {
    const value = saved.ammoInventory?.[id];
    if (Number.isInteger(value)) ammoInventory[id] = Math.max(0, value);
  });
  Object.keys(skins).forEach((id) => {
    if (saved.skins?.[id] === true) skins[id].owned = true;
  });
  if (weapons[saved.equippedWeapon]?.owned) equippedWeapon = saved.equippedWeapon;
  if (skins[saved.currentSkin]?.owned) currentSkin = saved.currentSkin;
  if (Number.isInteger(saved.nukeCount)) nukeCount = Math.max(0, saved.nukeCount);
  player.speed = 220 + upgradeLevels.speed * 25;
  if (Number.isFinite(saved.cash)) cash = Math.max(0, saved.cash);
  if (characters[saved.selectedCharacter]?.owned) applyCharacterSelection(saved.selectedCharacter);
  player.ammo = weapons[equippedWeapon].magazine;
  player.maxAmmo = weaponMagazineCapacity(weapons[equippedWeapon]);
}

function progressXpForNextLevel() {
  return 150 + (specialtyState.level - 1) * 10;
}

function awardDevelopmentXP(amount) {
  if (specialtyState.level >= SPECIALTY_LEVEL_CAP) return 0;
  specialtyState.xp += amount;
  let levelsGained = 0;
  while (specialtyState.level < SPECIALTY_LEVEL_CAP &&
      specialtyState.xp >= progressXpForNextLevel()) {
    specialtyState.xp -= progressXpForNextLevel();
    specialtyState.level++;
    specialtyState.upgradePoints++;
    levelsGained++;
  }
  saveSpecialtyProgress();
  return levelsGained;
}

function awardCharacterMasteryXP(amount) {
  const mastery = specialtyState.mastery[selectedCharacter];
  if (mastery.level >= 10) return 0;
  mastery.xp += amount;
  let ranksGained = 0;
  while (mastery.level < 10 && mastery.xp >= 200 + (mastery.level - 1) * 100) {
    mastery.xp -= 200 + (mastery.level - 1) * 100;
    mastery.level++;
    ranksGained++;
  }
  saveSpecialtyProgress();
  return ranksGained;
}

function buySpecialtyUpgrade(id) {
  const currentLevel = specialtyState.specialtyLevels[id];
  if (currentLevel >= 10) return;
  const cost = upgradeCostTable[currentLevel];
  if (cash < cost.cash || specialtyState.upgradePoints < cost.points) {
    playGameSound("purchaseFail");
    showMessage(`Level ${currentLevel + 1} needs $${cost.cash} and ${cost.points} UP.`);
    return;
  }
  cash -= cost.cash;
  playGameSound("upgrade");
  specialtyState.upgradePoints -= cost.points;
  specialtyState.specialtyLevels[id]++;
  saveSpecialtyProgress();
  showMessage(`${specialtyNames[id]} level ${currentLevel + 1} unlocked.`);
}

function buyAttributeUpgrade(id) {
  const definition = attributeDefinitions[id];
  if (!definition || specialtyState.attributes[id] >= definition.max) return;
  if (cash < definition.cash || specialtyState.upgradePoints < definition.points) {
    playGameSound("purchaseFail");
    showMessage(`${definition.name} needs $${definition.cash} and ${definition.points} UP.`);
    return;
  }
  cash -= definition.cash;
  playGameSound("upgrade");
  specialtyState.upgradePoints -= definition.points;
  specialtyState.attributes[id]++;
  applyCharacterSelection(selectedCharacter);
  if (id === "health") player.hp = Math.min(player.maxHp, player.hp + 5);
  if (id === "stamina") player.stamina = getMaxStamina();
  saveSpecialtyProgress();
  showMessage(`${definition.name} increased to level ${specialtyState.attributes[id]}.`);
}

function resetDevelopmentBuild() {
  const resetCost = 1000 + (specialtyState.level - 1) * 300;
  if (cash < resetCost) {
    playGameSound("purchaseFail");
    showMessage(`Resetting your build costs $${resetCost}.`);
    return;
  }
  if (!window.confirm(`Reset your specialty and attribute upgrades for $${resetCost}? All spent UP will be refunded.`)) {
    return;
  }
  cash -= resetCost;
  Object.entries(specialtyState.specialtyLevels).forEach(([id, rank]) => {
    specialtyState.upgradePoints += upgradeCostTable.slice(0, rank)
      .reduce((total, cost) => total + cost.points, 0);
    specialtyState.specialtyLevels[id] = 0;
  });
  Object.entries(specialtyState.attributes).forEach(([id, rank]) => {
    specialtyState.upgradePoints += rank * attributeDefinitions[id].points;
    specialtyState.attributes[id] = 0;
  });
  applyCharacterSelection(selectedCharacter);
  saveSpecialtyProgress();
  showMessage(`Build reset. Upgrade Points refunded. Cost: $${resetCost}.`);
}

function selectSpecialtyTrack(track, id) {
  if (track === "primary" && Object.prototype.hasOwnProperty.call(specialtyTrees, id)) {
    if (id === specialtyState.secondary) specialtyState.secondary = specialtyState.primary;
    specialtyState.primary = id;
  } else if (track === "secondary" && specialtyState.level >= 25) {
    specialtyState.secondary = id && id !== specialtyState.primary ? id : null;
  }
  saveSpecialtyProgress();
  renderShop("development");
}

function activateSpecialtyAbility() {
  if (specialtyState.activeAbilityTimer > 0) {
    showMessage(`Specialty ability active for ${Math.ceil(specialtyState.activeAbilityTimer)}s.`);
    return;
  }
  if (specialtyState.abilityCooldown > 0) {
    showMessage(`Specialty ability ready in ${Math.ceil(specialtyState.abilityCooldown)}s.`);
    return;
  }
  const selected = getSelectedSpecialties();
  const preferred = specialtyState[activeSpecialtyTrack];
  const specialtyId = [preferred, ...selected.filter((id) => id !== preferred)]
    .find((id) => id && specialtyState.specialtyLevels[id] >= 10);
  if (!specialtyId) {
    showMessage("Reach level 10 in your primary or secondary specialty to unlock its T ability.");
    return;
  }

  const ability = specialtyTrees[specialtyId][9][2].ability;
  playGameSound("ability");
  specialtyState.activeAbility = ability;
  if (ability === "overdrive") specialtyState.activeAbilityTimer = 8;
  else if (ability === "scan") specialtyState.activeAbilityTimer = 8;
  else if (ability === "medicalField") {
    specialtyState.activeAbilityTimer = 8;
    healPlayer(35);
  } else if (ability === "bulwark") specialtyState.activeAbilityTimer = 8;
  else if (ability === "resupply") {
    const weapon = weapons[equippedWeapon];
    const capacity = weaponMagazineCapacity(weapon);
    weapon.magazine = capacity;
    ammoInventory[weapon.ammoType] += capacity * 2;
    player.ammo = capacity;
    showMessage("Emergency Resupply: magazine refilled and reserve ammunition supplied.");
  } else if (ability === "supplyCache") {
    const reward = 500 + Math.floor(Math.random() * 501);
    cash += reward;
    crates.push({ x: player.x + 36, y: player.y, r: 13, type: "ammo" });
    showMessage(`Supply Cache found: +$${reward} and an ammo crate.`);
  }
  specialtyState.abilityCooldown = 60;
  saveSpecialtyProgress();
  if (["overdrive", "scan", "medicalField", "bulwark"].includes(ability)) {
    showMessage(`${specialtyNames[specialtyId]} ability active for 8s.`);
  }
}

loadSpecialtyProgress();

function useCharacterAbility() {
  const character = characters[selectedCharacter];
  if (abilityCooldowns[selectedCharacter] > 0) {
    showMessage(`${character.ability.name} ready in ${Math.ceil(abilityCooldowns[selectedCharacter])}s.`);
    return;
  }

  const ability = character.ability;
  playGameSound("ability");
  const masteryRank = specialtyState.mastery[selectedCharacter].level;
  const masteryBonus = 1 + (masteryRank - 1) * 0.05;
  if (ability.kind === "heal") {
    const restored = healPlayer(ability.amount * masteryBonus);
    if (restored <= 0) {
      showMessage("Health is already full.");
      return;
    }
    showMessage(`${ability.name}: +${restored} health.`);
  } else if (ability.kind === "speed") {
    const duration = ability.duration * (1 + (masteryRank - 1) * 0.03);
    abilityState.speedBoost = ability.multiplier * masteryBonus;
    abilityState.speedBoostTimer = duration;
    showMessage(`${ability.name} active for ${duration.toFixed(1)}s.`);
  } else if (ability.kind === "shield") {
    abilityState.shieldTimer = ability.duration * (1 + (masteryRank - 1) * 0.03);
    showMessage(`${ability.name} active: damage resistance increased.`);
  } else if (ability.kind === "rapidFire") {
    const duration = ability.duration * (1 + (masteryRank - 1) * 0.03);
    abilityState.rapidFireTimer = duration;
    showMessage(`${ability.name} active for ${duration.toFixed(1)}s.`);
  }
  abilityCooldowns[selectedCharacter] = ability.cooldown * (1 - (masteryRank - 1) * 0.015);
}

function buyUpgrade(stat) {
  const costs = { speed: 25, damage: 30, health: 25, ammo: 20 };
  if (!Object.prototype.hasOwnProperty.call(costs, stat)) {
    showMessage("Upgrade options: speed, damage, health, ammo");
    return;
  }

  const cost = upgradeCost(stat);
  if (cash < cost) {
    playGameSound("purchaseFail");
    showMessage(`Not enough cash: ${stat} upgrade costs $${cost}`);
    return;
  }

  cash -= cost;
  playGameSound("upgrade");
  upgradeLevels[stat]++;
  if (stat === "speed") player.speed += 25;
  if (stat === "damage") {
    Object.values(weapons).forEach((weapon) => { weapon.damage += 5; });
  }
  if (stat === "health") {
    player.maxHp = Math.min(160, characters[selectedCharacter].maxHealth +
      upgradeLevels.health * 20 + getAttributeLevel("health") * 5);
    player.hp = Math.min(player.maxHp, player.hp + 20);
  }
  if (stat === "ammo") {
    player.maxAmmo += 4;
    player.ammo += 4;
    weapons[equippedWeapon].magazine = player.ammo;
  }
  saveSpecialtyProgress();
  showMessage(`${stat} upgraded! Next cost: $${cost + 15}`);
}

function upgradeCost(stat) {
  const costs = { speed: 25, damage: 30, health: 25, ammo: 20 };
  return costs[stat] + upgradeLevels[stat] * 15;
}

function weaponMagazineCapacity(weapon) {
  return weapon.magazineSize + upgradeLevels.ammo * 4;
}

function reloadWeapon() {
  const weapon = weapons[equippedWeapon];
  const capacity = weaponMagazineCapacity(weapon);
  if (weapon.reloading || weapon.magazine >= capacity) return;
  if (ammoInventory[weapon.ammoType] <= 0) {
    showMessage(`No ${ammoCatalog[weapon.ammoType].name.toLowerCase()} in reserve. Buy ammo in the shop.`);
    return;
  }

  weapon.reloading = true;
  player.reloading = true;
  playGameSound("reload");
  const weaponId = equippedWeapon;
  setTimeout(() => {
    const reloadingWeapon = weapons[weaponId];
    const missing = weaponMagazineCapacity(reloadingWeapon) - reloadingWeapon.magazine;
    const loaded = Math.min(missing, ammoInventory[reloadingWeapon.ammoType]);
    ammoInventory[reloadingWeapon.ammoType] -= loaded;
    reloadingWeapon.magazine += loaded;
    reloadingWeapon.reloading = false;
    saveSpecialtyProgress();
    if (equippedWeapon === weaponId) {
      player.ammo = reloadingWeapon.magazine;
      player.maxAmmo = weaponMagazineCapacity(reloadingWeapon);
      player.reloading = false;
      showMessage(`${ammoCatalog[reloadingWeapon.ammoType].name} reloaded: +${loaded}`);
    }
  }, 900 * Math.max(0.55, 1 - (getSpecialtyPerks().reload || 0)));
}

function showShop() {
  openShop();
}

function openShop() {
  term.style.display = "none";
  shopOpen = true;
  shopPanel.hidden = false;
  mouse.down = false;
  Object.keys(keys).forEach((key) => { keys[key] = false; });
  renderShop(activeShopCategory);
  document.getElementById("shop-close").focus();
}

function closeShop() {
  shopOpen = false;
  shopPanel.hidden = true;
  mouse.down = false;
  document.getElementById("shop-open").focus();
}

function resetGame() {
  if (!window.confirm("Reset the whole game? This erases saved cash, characters, weapons, upgrades, and map progress.")) {
    return;
  }
  try {
    localStorage.removeItem(SPECIALTY_SAVE_KEY);
    localStorage.removeItem(CHECKPOINT_SAVE_KEY);
    window.location.reload();
  } catch (error) {
    console.error("Could not reset saved game progress.", error);
    showMessage("Could not reset saved progress. Check your browser storage settings and try again.");
  }
}

function addDevelopmentCard(titleText, descriptionText, action, item, control) {
  const card = document.createElement("article");
  card.className = "shop-card";
  const title = document.createElement("h2");
  title.textContent = titleText;
  const description = document.createElement("p");
  description.textContent = descriptionText;
  card.append(title, description);
  if (control) card.append(control);
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "shop-action";
    button.dataset.action = action;
    button.dataset.item = item;
    card.append(button);
  }
  shopItems.append(card);
}

function renderDevelopmentShop() {
  const xpNeeded = progressXpForNextLevel();
  const xpProgress = specialtyState.level >= SPECIALTY_LEVEL_CAP
    ? 100 : Math.min(100, (specialtyState.xp / xpNeeded) * 100);
  const xpDescription = specialtyState.level >= SPECIALTY_LEVEL_CAP
    ? "Maximum development level reached."
    : `XP: ${specialtyState.xp}/${xpNeeded}. Earn XP by defeating enemies and bosses.`;
  addDevelopmentCard(
    `Player Development — Level ${specialtyState.level}/${SPECIALTY_LEVEL_CAP}`,
    `${specialtyState.upgradePoints} Upgrade Points (UP) | ${xpDescription} Each development level grants 1 UP. A second specialty unlocks at level 25.`,
    null,
    null
  );
  const progress = document.createElement("progress");
  progress.className = "development-progress";
  progress.max = 100;
  progress.value = xpProgress;
  shopItems.lastElementChild.append(progress);

  const trackControl = document.createElement("select");
  trackControl.className = "development-select";
  trackControl.setAttribute("aria-label", "Specialty tree to upgrade");
  [["primary", `Primary: ${specialtyNames[specialtyState.primary]}`],
    ["secondary", specialtyState.secondary
      ? `Secondary: ${specialtyNames[specialtyState.secondary]}`
      : specialtyState.level >= 25 ? "Choose a secondary specialty" : "Secondary unlocks at level 25"]]
    .forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      option.disabled = value === "secondary" && specialtyState.level < 25;
      option.selected = activeSpecialtyTrack === value;
      trackControl.append(option);
    });
  trackControl.addEventListener("change", () => {
    activeSpecialtyTrack = trackControl.value;
    renderShop("development");
  });
  const selectedId = activeSpecialtyTrack === "primary"
    ? specialtyState.primary : specialtyState.secondary;
  const specialtyControl = document.createElement("select");
  specialtyControl.className = "development-select";
  specialtyControl.setAttribute("aria-label", `${activeSpecialtyTrack} specialty`);
  const options = activeSpecialtyTrack === "primary"
    ? Object.keys(specialtyTrees)
    : [null, ...Object.keys(specialtyTrees).filter((id) => id !== specialtyState.primary)];
  options.forEach((id) => {
    const option = document.createElement("option");
    option.value = id || "";
    option.textContent = id ? specialtyNames[id] : "No secondary specialty";
    option.selected = id === (activeSpecialtyTrack === "primary" ? specialtyState.primary : specialtyState.secondary);
    specialtyControl.append(option);
  });
  specialtyControl.disabled = activeSpecialtyTrack === "secondary" && specialtyState.level < 25;
  specialtyControl.addEventListener("change", () => {
    selectSpecialtyTrack(activeSpecialtyTrack, specialtyControl.value);
  });
  addDevelopmentCard(
    "Specialty Loadout",
    "Choose the tree whose T ability is active, then choose its primary or secondary specialty. A secondary unlocks at development level 25; upgrades stay separate for all six trees.",
    null,
    null,
    trackControl
  );
  shopItems.lastElementChild.append(specialtyControl);

  if (!selectedId) {
    addDevelopmentCard(
      "Secondary Specialty",
      "Choose a secondary specialty above, or reach development level 25 to unlock this slot."
    );
  } else {
    const specialtyLevel = specialtyState.specialtyLevels[selectedId] || 0;
    specialtyTrees[selectedId].forEach(([name, effect], index) => {
      const unlocked = index < specialtyLevel;
      const next = index === specialtyLevel && specialtyLevel < 10;
      const cost = upgradeCostTable[index];
      const stateText = unlocked ? "Unlocked."
        : next ? `Available now. Cost: $${cost.cash} and ${cost.points} UP.`
          : `Locked. Cost: $${cost.cash} and ${cost.points} UP.`;
      addDevelopmentCard(
        `${specialtyNames[selectedId]} ${index + 1}/10 — ${name}`,
        `${effect}. ${stateText}`,
        next ? "specialty-upgrade" : null,
        next ? selectedId : null
      );
    });
  }

  Object.entries(attributeDefinitions).forEach(([id, definition]) => {
    const rank = specialtyState.attributes[id];
    const capped = rank >= definition.max;
    addDevelopmentCard(
      `${definition.name} — ${rank}/${definition.max}`,
      `${definition.description}${capped ? " Maximum reached." : ` Next level costs $${definition.cash} and ${definition.points} UP.`}`,
      capped ? null : "attribute-upgrade",
      id
    );
  });

  const mastery = specialtyState.mastery[selectedCharacter];
  const masteryXpNeeded = mastery.level >= 10 ? 0 : 200 + (mastery.level - 1) * 100;
  addDevelopmentCard(
    `${characters[selectedCharacter].name} Mastery — ${mastery.level}/10`,
    mastery.level >= 10
      ? "Mastered. Character ability bonuses are at their maximum."
      : `Earn ${masteryXpNeeded - mastery.xp} more mastery XP with this character to improve its ability. Defeats grant 50 XP; bosses grant 250 XP.`
  );
  const resetCost = 1000 + (specialtyState.level - 1) * 300;
  addDevelopmentCard(
    "Reset Build",
    `Refund all specialty and attribute UP. Your development XP and character mastery remain. Cost: $${resetCost}.`,
    "reset-development",
    "build"
  );
}

function renderShop(category) {
  activeShopCategory = category;
  document.querySelectorAll(".shop-tab").forEach((tab) => {
    tab.setAttribute("aria-selected", String(tab.dataset.category === category));
  });
  shopItems.replaceChildren();
  shopItems.scrollTop = 0;
  if (category === "development") {
    renderDevelopmentShop();
    updateShopState();
    return;
  }

  const entries = category === "guns"
    ? Object.entries(weapons).map(([id, weapon]) => ({
      action: "weapon", id, name: weapon.name,
      description: `Damage ${weapon.damage} | Fire interval ${weapon.fireRate.toFixed(2)}s | ${weapon.pellets} projectile${weapon.pellets === 1 ? "" : "s"} | ${ammoCatalog[weapon.ammoType].name}`,
      cost: weapon.cost
    }))
    : category === "species"
      ? Object.entries(characters).map(([id, character]) => ({
        action: "character", id, name: character.name,
        description: `${character.species} | ${character.rarity} | Mastery ${specialtyState.mastery[id].level}/10 | ${character.passive} | Weakness: ${character.weakness} | Active: ${character.ability.name} (${character.ability.cooldown}s cooldown) | ${character.maxHealth} HP, ${Math.round((character.speed - 1) * 100)}% speed`,
        cost: character.cost
      }))
      : category === "skins"
      ? Object.entries(skins).map(([id, skin]) => ({
        action: "skin", id, name: `${id[0].toUpperCase()}${id.slice(1)} Skin`,
        description: skin.perk, cost: skin.cost
      }))
      : category === "ammo"
        ? Object.entries(ammoCatalog).map(([id, ammo]) => ({
          action: "ammo", id, name: ammo.name,
          description: `${ammo.packSize} rounds for ${ammo.weapon} | Reserve: ${ammoInventory[id]}`,
          cost: ammo.cost
        }))
        : [
        { action: "upgrade", id: "speed", name: "Speed Upgrade", description: "Move faster around the map.", cost: upgradeCost("speed") },
        { action: "upgrade", id: "damage", name: "Damage Upgrade", description: "Increase damage for every weapon.", cost: upgradeCost("damage") },
        { action: "upgrade", id: "health", name: "Health Upgrade", description: "Increase maximum health and restore some health.", cost: upgradeCost("health") },
        { action: "upgrade", id: "ammo", name: "Magazine Upgrade", description: "Increase each weapon's magazine capacity.", cost: upgradeCost("ammo") },
        { action: "medkit", id: "medkit", name: "Medkit", description: "Restore up to 40 health immediately.", cost: 5 },
        { action: "nuke", id: "nuke", name: "Nuke", description: "Eliminate regular enemies; bosses take heavy damage.", cost: 100000 },
        { action: "keys", id: "keys", name: "Hire Keys Fighter", description: "A fighter follows and protects you. Wages: $20 per minute.", cost: 300 }
      ];

  entries.forEach((entry) => {
    const card = document.createElement("article");
    card.className = "shop-card";
    const title = document.createElement("h2");
    title.textContent = entry.name;
    const description = document.createElement("p");
    description.textContent = entry.description;
    const action = document.createElement("button");
    action.type = "button";
    action.className = "shop-action";
    action.dataset.action = entry.action;
    action.dataset.item = entry.id;
    card.append(title, description, action);
    shopItems.append(card);
  });
  updateShopState();
}

function shopActionState(action, item) {
  if (action === "specialty-upgrade") {
    const rank = specialtyState.specialtyLevels[item];
    if (rank >= 10) return { label: "Mastered", cost: 0, disabled: true };
    const cost = upgradeCostTable[rank];
    return {
      label: `Unlock level ${rank + 1} — $${cost.cash} + ${cost.points} UP`,
      cost: cost.cash,
      disabled: false
    };
  }
  if (action === "attribute-upgrade") {
    const definition = attributeDefinitions[item];
    const rank = specialtyState.attributes[item];
    return {
      label: `Upgrade — $${definition.cash} + ${definition.points} UP`,
      cost: definition.cash,
      disabled: rank >= definition.max
    };
  }
  if (action === "reset-development") {
    const cost = 1000 + (specialtyState.level - 1) * 300;
    return { label: `Refund build — $${cost}`, cost };
  }
  if (action === "character") {
    const character = characters[item];
    if (character.owned) return {
      label: item === selectedCharacter ? "Selected" : "Select",
      disabled: item === selectedCharacter,
      cost: 0
    };
    return { label: `Unlock - $${character.cost}`, cost: character.cost };
  }
  if (action === "weapon") {
    const weapon = weapons[item];
    if (weapon.owned) return { label: item === equippedWeapon ? "Equipped" : "Equip", disabled: item === equippedWeapon, cost: 0 };
    return { label: `Buy - $${weapon.cost}`, cost: weapon.cost };
  }
  if (action === "skin") {
    const skin = skins[item];
    if (skin.owned) return { label: item === currentSkin ? "Wearing" : "Equip", disabled: item === currentSkin, cost: 0 };
    return { label: `Buy - $${skin.cost}`, cost: skin.cost };
  }
  if (action === "upgrade") return { label: `Upgrade - $${upgradeCost(item)}`, cost: upgradeCost(item) };
  if (action === "ammo") return { label: `Buy ${ammoCatalog[item].packSize} - $${ammoCatalog[item].cost}`, cost: ammoCatalog[item].cost };
  if (action === "medkit") {
    const fullHealth = player.hp >= player.maxHp;
    return { label: fullHealth ? "Health Full" : "Heal +40 - $5", cost: 5 };
  }
  if (action === "nuke") return { label: `Buy - $100,000 (${nukeCount} owned)`, cost: 100000 };
  return {
    label: keysTeam.length >= 3 ? "Team Full (3/3)" : `Hire - $300 (${keysTeam.length}/3)`,
    cost: 300
  };
}

function buyAmmo(ammoType) {
  const ammo = ammoCatalog[ammoType];
  if (!ammo) {
    showMessage("Ammo options: pistol, shells, smg, rifle");
    return;
  }
  if (cash < ammo.cost) {
    playGameSound("purchaseFail");
    showMessage(`${ammo.name} costs $${ammo.cost}`);
    return;
  }
  cash -= ammo.cost;
  playGameSound("purchase");
  ammoInventory[ammoType] += ammo.packSize;
  saveSpecialtyProgress();
  showMessage(`Bought ${ammo.packSize} ${ammo.name.toLowerCase()}. Reserve: ${ammoInventory[ammoType]}`);
}

function buyCharacter(id) {
  const character = characters[id];
  if (!character) return;
  if (!character.owned) {
    if (cash < character.cost) {
      playGameSound("purchaseFail");
      showMessage(`${character.name} costs $${character.cost}.`);
      return;
    }
    cash -= character.cost;
    playGameSound("purchase");
    character.owned = true;
  }
  abilityState.speedBoost = 1;
  abilityState.speedBoostTimer = 0;
  abilityState.shieldTimer = 0;
  abilityState.rapidFireTimer = 0;
  applyCharacterSelection(id);
  saveSpecialtyProgress();
  showMessage(`${character.name} selected. Press E to use ${character.ability.name}.`);
}

function updateShopState() {
  if (!shopOpen) return;
  shopCash.textContent = `Cash: $${cash}`;
  shopInventory.textContent = `Character: ${characters[selectedCharacter].name} | Development level ${specialtyState.level} | UP: ${specialtyState.upgradePoints} | Species unlocked: ${Object.values(characters).filter((character) => character.owned).length}/${Object.keys(characters).length} | Weapons: ${Object.values(weapons).filter((weapon) => weapon.owned).length} | Ammo: Pistol ${ammoInventory.pistol}, Shells ${ammoInventory.shells}, SMG ${ammoInventory.smg}, Rifle ${ammoInventory.rifle} | Nukes: ${nukeCount} | Keys: ${keysTeam.length}/3`;
  shopItems.querySelectorAll(".shop-action").forEach((button) => {
    const state = shopActionState(button.dataset.action, button.dataset.item);
    button.textContent = state.label;
    button.disabled = Boolean(state.disabled);
  });
}

document.querySelectorAll(".shop-tab").forEach((tab) => {
  tab.addEventListener("click", () => renderShop(tab.dataset.category));
});
document.getElementById("shop-close").addEventListener("click", closeShop);
document.getElementById("shop-open").addEventListener("click", showShop);
document.getElementById("reset-game").addEventListener("click", resetGame);
shopPanel.addEventListener("click", (event) => {
  if (event.target === shopPanel) closeShop();
});
shopItems.addEventListener("click", (event) => {
  const button = event.target.closest(".shop-action");
  if (!button || button.disabled) return;
  const { action, item } = button.dataset;
  if (action === "character") buyCharacter(item);
  else if (action === "weapon" || action === "skin") buyItem(item);
  else if (action === "upgrade") buyUpgrade(item);
  else if (action === "ammo") buyAmmo(item);
  else if (action === "medkit") buyMedkit();
  else if (action === "nuke") buyItem("nuke");
  else if (action === "keys") hireKeys();
  else if (action === "specialty-upgrade") buySpecialtyUpgrade(item);
  else if (action === "attribute-upgrade") buyAttributeUpgrade(item);
  else if (action === "reset-development") resetDevelopmentBuild();
  renderShop(activeShopCategory);
});

function hireKeys() {
  if (keysTeam.length >= 3) {
    playGameSound("purchaseFail");
    showMessage("You can hire up to 3 Keys fighters.");
    return;
  }
  if (cash < 300) {
    playGameSound("purchaseFail");
    showMessage("Hiring a Keys fighter costs $300.");
    return;
  }
  const firstHire = keysTeam.length === 0;
  cash -= 300;
  playGameSound("purchase");
  saveSpecialtyProgress();
  if (firstHire) keyWageTimer = 60;
  keyHireCount++;
  keysTeam.push({
    name: `Keys ${keyHireCount}`,
    x: player.x + (Math.random() - 0.5) * 50,
    y: player.y + 35,
    r: 12,
    hp: 100,
    speed: 190,
    damage: 12,
    fireTimer: Math.random() * 0.5,
    angle: 0,
    color: ["#ffd166", "#9bf6ff", "#caffbf"][keysTeam.length]
  });
  showMessage(`Keys fighter hired! $20 wages every 60 seconds. (${keysTeam.length}/3)`);
}

function updateKeys(dt) {
  if (keysTeam.length === 0) return;
  keyWageTimer -= dt;
  if (keyWageTimer <= 0) {
    const wages = keysTeam.length * 20;
    if (cash >= wages) {
      cash -= wages;
      saveSpecialtyProgress();
      keyWageTimer = 60;
      showMessage(`Paid $${wages} wages to your Keys team.`);
    } else {
      const departed = keysTeam.pop();
      keyWageTimer = 60;
      showMessage(`Couldn't pay wages. ${departed.name} left the team.`);
      return;
    }
  }

  keysTeam.forEach((ally, index) => {
    const followAngle = Math.atan2(player.y - ally.y, player.x - ally.x);
    const followDistance = Math.hypot(player.x - ally.x, player.y - ally.y);
    if (followDistance > 48 + index * 12) {
      moveActor(ally, Math.cos(followAngle) * ally.speed * dt, Math.sin(followAngle) * ally.speed * dt);
    }

    ally.fireTimer = Math.max(0, ally.fireTimer - dt);
    let target = null;
    let targetDistance = 460;
    enemies.forEach((enemy) => {
      const distance = Math.hypot(enemy.x - ally.x, enemy.y - ally.y);
      if (distance < targetDistance && !lineBlocked(ally.x, ally.y, enemy.x, enemy.y)) {
        target = enemy;
        targetDistance = distance;
      }
    });
    if (target && ally.spottedEnemy !== target) {
      ally.spottedEnemy = target;
      chantKeys("spot");
    } else if (!target) {
      ally.spottedEnemy = null;
    }
    if (target && ally.fireTimer <= 0) {
      ally.angle = Math.atan2(target.y - ally.y, target.x - ally.x);
      bullets.push({
        x: ally.x, y: ally.y,
        vx: Math.cos(ally.angle) * 650,
        vy: Math.sin(ally.angle) * 650,
        life: 1.4,
        damage: ally.damage * (1 + (getSpecialtyPerks().allyDamage || 0)),
        color: ally.color, owner: "ally"
      });
      ally.fireTimer = 0.55;
      playGameSound("allyShot");
    }
  });
}

function buyItem(item) {
  if (item === "keys" || item === "key") {
    hireKeys();
    return;
  }

  if (item === "nuke") {
    if (cash < 100000) {
      playGameSound("purchaseFail");
      showMessage("The nuke costs $100,000");
      return;
    }
    cash -= 100000;
    nukeCount++;
    playGameSound("purchase");
    saveSpecialtyProgress();
    showMessage(`Nuke purchased! ${nukeCount} ready. Type "nuke" to launch it.`);
    return;
  }

  if (Object.prototype.hasOwnProperty.call(weapons, item)) {
    const weapon = weapons[item];
    if (weapon.owned) {
      equipWeapon(item);
      showMessage(`${weapon.name} equipped`);
      return;
    }
    if (cash < weapon.cost) {
      playGameSound("purchaseFail");
      showMessage(`${weapon.name} costs $${weapon.cost}`);
      return;
    }
    cash -= weapon.cost;
    playGameSound("purchase");
    weapon.owned = true;
    weapon.magazine = weaponMagazineCapacity(weapon);
    equipWeapon(item);
    saveSpecialtyProgress();
    showMessage(`${weapon.name} purchased and equipped`);
    return;
  }

  if (Object.prototype.hasOwnProperty.call(skins, item)) {
    const skin = skins[item];
    if (skin.owned) {
      currentSkin = item;
      saveSpecialtyProgress();
      showMessage(`${item} skin equipped: ${skin.perk}`);
      return;
    }
    if (cash < skin.cost) {
      playGameSound("purchaseFail");
      showMessage(`${item} skin costs $${skin.cost}`);
      return;
    }
    cash -= skin.cost;
    playGameSound("purchase");
    skin.owned = true;
    currentSkin = item;
    saveSpecialtyProgress();
    showMessage(`${item} skin purchased: ${skin.perk}`);
    return;
  }
  showMessage('Unknown item. Type "shop" to see what is available.');
}

function equipWeapon(item) {
  equippedWeapon = item;
  const weapon = weapons[item];
  player.maxAmmo = weaponMagazineCapacity(weapon);
  player.ammo = weapon.magazine;
  player.reloading = weapon.reloading;
  saveSpecialtyProgress();
}

function launchNuke() {
  if (nukeCount <= 0) {
    showMessage('No nuke in inventory. Type "buy nuke" in the shop.');
    return;
  }
  if (nukeSequence.active) {
    showMessage("Nuclear launch sequence already active.");
    return;
  }
  nukeCount--;
  nukeSequence.active = true;
  nukeSequence.timer = 5;
  nukeSequence.lastSecond = 5;
  saveSpecialtyProgress();
  showAnnouncement("NUCLEAR LAUNCH", "Evacuate!", 5, "#ff5d5d");
  playGameSound("nukeAlarm");
  showMessage("NUKE ARMED: Detonation in 5 seconds.");
}

function detonateNuke() {
  nukeSequence.active = false;
  nukeSequence.timer = 0;
  playGameSound("nukeBlast");
  nukeFlashTimer = 1.1;
  nukeBlastTimer = NUKE_BLAST_DURATION;
  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    if (enemy.isBoss) {
      enemy.hp -= Math.ceil(enemy.maxHp * 0.6);
      if (enemy.hp <= 0) defeatBoss(i);
    } else {
      killEnemy(i);
    }
  }
  explosions.push({ x: player.x, y: player.y, radius: 950, life: 1.6, duration: 1.6, nuke: true });
  for (let index = 0; index < 10; index++) {
    const angle = (Math.PI * 2 * index) / 10;
    const distance = 90 + Math.random() * 500;
    explosions.push({
      x: player.x + Math.cos(angle) * distance,
      y: player.y + Math.sin(angle) * distance,
      radius: 90 + Math.random() * 180,
      life: 0.55 + Math.random() * 0.75,
      duration: 1.3,
      nuke: true
    });
  }
  saveSpecialtyProgress();
  showMessage("NUKE! All regular enemies eliminated; bosses take heavy damage.");
}

cmdInput.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const parts = cmdInput.value.trim().toLowerCase().split(/\s+/);
  const command = parts[0];
  if (command === "god") godMode = !godMode;
  else if (command === "refill") {
    player.hp = player.maxHp;
    player.ammo = player.maxAmmo;
    weapons[equippedWeapon].magazine = player.ammo;
    player.ultCharge = 100;
    showMessage("Health, ammo, and special refilled");
  } else if (command === "spawn") spawnEnemy();
  else if (command === "clear") enemies.length = 0;
  else if (command === "upgrade") buyUpgrade(parts[1]);
  else if (command === "shop" || command === "store") showShop();
  else if (command === "buy") {
    if (parts[1] === "ammo") buyAmmo(parts[2]);
    else {
      const item = parts[1] === "skin" || parts[1] === "weapon" ? parts[2] : parts[1];
      buyItem(item);
    }
  }
  else if (command === "hire" && (parts[1] === "keys" || parts[1] === "key")) hireKeys();
  else if (command === "equip" && parts[1] === "skin") buyItem(parts[2]);
  else if (command === "nuke") launchNuke();
  else if (command === "grenade") throwGrenade();
  else if (command === "medkit") buyMedkit();
  else if (command === "level" && godMode) advanceLevel();
  else if (command === "help") showMessage('Commands: store, buy <item>, buy weapon/skin <item>, buy ammo <type>, hire keys, grenade (G), medkit, nuke, upgrade <stat>');
  else if (command) {
    playGameSound("purchaseFail");
    showMessage("Unknown command. Type help for commands.");
  }
  cmdInput.value = "";
  term.style.display = "none";
});

function spawnEnemy() {
  if (gameWon || bossActive || enemies.length >= 14) return;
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
  const enemyTypes = mapId === 0
    ? [
      { name: "Shooter", role: "shooter", weight: 30, hp: 1.05, speed: 0.9, damage: 1, color: "#d56b50" },
      { name: "Runner", role: "runner", weight: 32, hp: 0.82, speed: 1.55, damage: 0.78, color: "#e3a331" },
      { name: "Bomber", role: "bomber", weight: 14, hp: 1.15, speed: 1.12, damage: 1.2, color: "#e95743" },
      { name: "Assault", role: "knife", weight: 24, hp: 0.92, speed: 1.12, damage: 1.05, color: "#a83b48" }
    ]
    : [
      { name: "Wraith", role: "shooter", weight: 22, hp: 0.9, speed: 1.15, damage: 1, color: "#9b77d1" },
      { name: "Scavenger", role: "runner", weight: 25, hp: 0.75, speed: 1.5, damage: 0.8, color: "#e3a331" },
      { name: "Scrapper", role: "bomber", weight: 16, hp: 1.1, speed: 1.25, damage: 1.2, color: "#e95743" },
      { name: "Assault Brute", role: "knife", weight: 18, hp: 1.65, speed: 0.8, damage: 1.6, color: "#a83b48" },
      { name: "Raider", role: "shooter", weight: 19, hp: 1.05, speed: 1, damage: 1.15, color: "#d56b50" }
    ];
  const totalWeight = enemyTypes.reduce((total, type) => total + type.weight, 0);
  let typeRoll = Math.random() * totalWeight;
  const type = enemyTypes.find((candidate) => {
    typeRoll -= candidate.weight;
    return typeRoll < 0;
  }) || enemyTypes[enemyTypes.length - 1];
  const baseHp = Math.ceil((30 + level * 5) * type.hp);
  enemies.push({
    x, y, r: 14, hp: baseHp, maxHp: baseHp,
    speed: (85 + Math.random() * 30 + Math.min(level, 30) * 1.5) * type.speed,
    damage: Math.ceil((25 + Math.min(level, 50)) * type.damage),
    kind: type.name, role: type.role, color: type.color,
    attackTimer: 1.5 + Math.random() * 2,
    angle: Math.random() * Math.PI * 2, patrolTimer: 1 + Math.random() * 2,
    bombFuse: null, knifeSwing: 0,
    alertTimer: 0, targetX: x, targetY: y
  });
}

function spawnBoss() {
  let x = player.x;
  let y = player.y;
  for (let attempt = 0; attempt < 50; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 520 + Math.random() * 180;
    x = Math.max(50, Math.min(WORLD_WIDTH - 50, player.x + Math.cos(angle) * distance));
    y = Math.max(50, Math.min(WORLD_HEIGHT - 50, player.y + Math.sin(angle) * distance));
    if (!blockedAt(x, y, 34)) break;
  }
  if (blockedAt(x, y, 34)) {
    showMessage(`Level ${level} boss is near, but couldn't find a clear spawn spot.`);
    return;
  }
  const finalBoss = mapId === 0 ? level === 101 : level === 150;
  const maxHp = (finalBoss ? 5200 : 1400 + level * 55);
  const bossName = mapId === 0
    ? finalBoss ? "TOWNBREAKER" : `BOSS - LEVEL ${level}`
    : finalBoss ? "THE NULL KING" : "ASHFANG";
  enemies.push({
    x, y, r: finalBoss ? 34 : 27, hp: maxHp, maxHp,
    speed: finalBoss ? 118 : 76 + level * 0.35,
    damage: finalBoss ? 55 : 35 + level,
    kind: bossName,
    isBoss: true, finalBoss, angle: Math.atan2(player.y - y, player.x - x),
    patrolTimer: 1, alertTimer: 0, targetX: player.x, targetY: player.y,
    attackTimer: 2
  });
  bossActive = true;
  playGameSound("bossAlert");
  startBossMusic();
  const bossMessage = finalBoss
    ? mapId === 0 ? "FINAL BOSS: The Townbreaker has arrived!" : "FINAL BOSS: The Null King has arrived!"
    : mapId === 1 ? "ASHFANG, the Wastes boss, is hunting you!"
    : `LEVEL ${level} BOSS! Defeat it to continue.`;
  showMessage(bossMessage);
  showAnnouncement(bossName, finalBoss ? "FINAL BOSS" : `LEVEL ${level} BOSS`, 3.6,
    finalBoss ? "#ffd166" : "#ff5d5d");
}

function advanceLevel() {
  level++;
  levelKills = 0;
  playGameSound("levelUp");
  enemies.forEach((enemy) => {
    if (!enemy.isBoss) {
      enemy.hp = Math.ceil(enemy.hp * 1.15);
      enemy.speed += 3;
      enemy.damage += 2;
    }
  });
  showMessage(`${mapId === 0 ? "Town" : "Ashfall"} level ${level}! Enemies are stronger.`);
  const bossLevels = mapId === 0 ? [25, 50, 75, 101] : [125, 150];
  if (bossLevels.includes(level)) spawnBoss();
  saveCheckpoint();
}

function unlockAshfallMap() {
  mapId = 1;
  level = 102;
  levelKills = 0;
  bossActive = false;
  stopBossMusic();
  gameWon = false;
  enemies.length = 0;
  bullets.length = 0;
  crates.length = 0;
  grenades.length = 0;
  explosions.length = 0;
  setupMap();
  player.x = WORLD_WIDTH / 2;
  player.y = 770;
  player.hp = player.maxHp;
  player.ultCharge = 100;
  spawnTimer = 4;
  crateTimer = 2;
  keysTeam.forEach((ally, index) => {
    ally.x = player.x - 30 - index * 24;
    ally.y = player.y + 30;
  });
  showMessage("ASHFALL WASTES unlocked! New enemies, a new town, and two new bosses await.");
  saveCheckpoint();
}

function defeatBoss(index) {
  const boss = enemies[index];
  if (!boss || !boss.isBoss) return;
  enemies.splice(index, 1);
  playGameSound("bossDeath");
  bossActive = false;
  stopBossMusic();
  if (gameSoundsEnabled) startAmbientMusic();
  const reward = (boss.finalBoss ? 25000 : 1000 + level * 50) * getLootMultiplier();
  const paidReward = Math.floor(reward);
  cash += paidReward;
  kills++;
  const developmentLevels = awardDevelopmentXP(250);
  const masteryLevels = awardCharacterMasteryXP(250);
  specialtyState.upgradePoints++;
  player.ultCharge = 100;
  defeatedBossLevels.add(level);
  showMessage(`${boss.finalBoss ? "Final boss defeated" : "Boss defeated"}! +$${paidReward}, +250 XP, +1 UP${developmentLevels ? `, development level ${specialtyState.level}` : ""}${masteryLevels ? `, ${characters[selectedCharacter].name} mastery ${specialtyState.mastery[selectedCharacter].level}` : ""}`);
  saveSpecialtyProgress();
  if (boss.finalBoss) {
    if (mapId === 0) {
      unlockAshfallMap();
    } else {
      gameWon = true;
      playGameSound("victory");
      statusMessage = `ASHFALL SAVED! The Null King fell at level ${level}. You completed both maps!`;
      statusTimer = 1000000;
      showAnnouncement("YOU WIN", "You completed both maps", 6, "#ffd166");
      startVictoryMusic();
    }
  }
  saveCheckpoint();
}

function buyMedkit() {
  if (cash < 5) {
    playGameSound("purchaseFail");
    showMessage("A medkit costs $5");
    return;
  }
  if (player.hp >= player.maxHp) {
    playGameSound("purchaseFail");
    showMessage("Your health is already full.");
    return;
  }
  cash -= 5;
  const restored = healPlayer(40);
  playGameSound("heal");
  saveSpecialtyProgress();
  showMessage(`Medkit used: +${restored} health for $5`);
}

function spawnCrate() {
  if (crates.length >= 8 || buildings.length === 0) return;
  for (let attempt = 0; attempt < 30; attempt++) {
    const building = buildings[Math.floor(Math.random() * buildings.length)];
    const x = building.x + 30 + Math.random() * (building.width - 60);
    const y = building.y + 30 + Math.random() * (building.height - 60);
    if (hitsWall(x, y, 15)) continue;
    const roll = Math.random();
    const type = roll < 0.35 ? "ammo"
      : roll < 0.65 ? "cash"
      : roll < 0.82 ? "bomb"
      : roll < 0.92 ? "medkit"
      : "cash";
    crates.push({ x, y, r: 13, type, buildingType: building.type });
    return;
  }
}

function angleDifference(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function lineBlocked(x1, y1, x2, y2) {
  const distance = Math.hypot(x2 - x1, y2 - y1);
  const minX = Math.min(x1, x2) - 2;
  const maxX = Math.max(x1, x2) + 2;
  const minY = Math.min(y1, y2) - 2;
  const maxY = Math.max(y1, y2) + 2;
  const nearbyWalls = buildings.flatMap((building) => building.walls)
    .filter((wall) =>
      wall.x <= maxX && wall.x + wall.width >= minX &&
      wall.y <= maxY && wall.y + wall.height >= minY
    );
  const nearbyTrees = trees.filter((tree) =>
    tree.x + tree.radius >= minX && tree.x - tree.radius <= maxX &&
    tree.y + tree.radius >= minY && tree.y - tree.radius <= maxY
  );
  const steps = Math.ceil(distance / 12);
  for (let step = 1; step < steps; step++) {
    const t = step / steps;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    if (nearbyWalls.some((wall) => circleHitsRect(x, y, 1, wall)) ||
        nearbyTrees.some((tree) => Math.hypot(x - tree.x, y - tree.y) < tree.radius * 0.58 + 1)) return true;
  }
  return false;
}

function killEnemy(index, killer = "player") {
  const enemy = enemies[index];
  if (!enemy) return;
  if (enemy.isBoss) {
    if (killer === "ally") chantKeys("kill");
    defeatBoss(index);
    return;
  }
  enemies.splice(index, 1);
  playGameSound("enemyKill");
  if (killer === "ally") chantKeys("kill");
  kills++;
  const baseBounty = 12 + Math.floor(Math.random() * 9) + Math.min(level, 50) * 2;
  const bounty = Math.floor(baseBounty * getLootMultiplier());
  cash += bounty;
  const developmentLevels = awardDevelopmentXP(50);
  const masteryLevels = awardCharacterMasteryXP(50);
  levelKills++;
  player.ultCharge = Math.min(100, player.ultCharge + 10);
  const finalLevel = mapId === 0 ? 101 : 150;
  if (levelKills >= 5 && level < finalLevel) {
    advanceLevel();
  } else {
    const developmentMessage = developmentLevels
      ? ` | Development level ${specialtyState.level} (+${developmentLevels} UP)` : "";
    const masteryMessage = masteryLevels
      ? ` | ${characters[selectedCharacter].name} mastery ${specialtyState.mastery[selectedCharacter].level}` : "";
    showMessage(`Enemy defeated: +$${bounty} | +50 XP${developmentMessage}${masteryMessage}`);
  }
  saveSpecialtyProgress();
}

function detonateCrate(crate) {
  playGameSound("explosion");
  const blastRadius = 115;
  explosions.push({ x: crate.x, y: crate.y, radius: blastRadius, life: 0.35 });
  if (Math.hypot(player.x - crate.x, player.y - crate.y) <= blastRadius && !godMode) {
    const damage = damageTaken(35);
    player.hp = Math.max(0, player.hp - damage);
    playGameSound("playerHit");
    showMessage(`Bomb trap! You took ${damage} damage`);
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

function detonateGrenade(grenade) {
  playGameSound("grenadeExplosion");
  explosions.push({
    x: grenade.x, y: grenade.y, radius: grenade.radius, life: 0.42, duration: 0.42
  });
  const playerDistance = Math.hypot(player.x - grenade.x, player.y - grenade.y);
  if (playerDistance <= grenade.radius && !godMode) {
    const damage = damageTaken(grenade.damage * (1 - playerDistance / grenade.radius));
    player.hp = Math.max(0, player.hp - damage);
    playGameSound("playerHit");
  }
  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    const distance = Math.hypot(enemy.x - grenade.x, enemy.y - grenade.y);
    if (distance > grenade.radius) continue;
    enemy.hp -= grenade.damage * (1 - distance / grenade.radius);
    if (enemy.hp <= 0) killEnemy(i);
  }
}

function drawTown() {
  ctx.fillStyle = mapId === 0 ? "#527b43" : "#65544f";
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  const grassShades = mapId === 0
    ? ["#5d884b", "#608b4e", "#4c753e"]
    : ["#856044", "#76533f", "#594b48"];
  grass.forEach((patch) => {
    ctx.fillStyle = grassShades[patch.shade];
    ctx.fillRect(patch.x, patch.y, patch.size, patch.size);
  });

  ctx.fillStyle = mapId === 0 ? "#817d6a" : "#4d4a4b";
  ROAD_XS.forEach((x) => ctx.fillRect(x, 0, ROAD_WIDTH, WORLD_HEIGHT));
  ROAD_YS.forEach((y) => ctx.fillRect(0, y, WORLD_WIDTH, ROAD_WIDTH));
  ctx.fillStyle = mapId === 0 ? "#a69b78" : "#80736a";
  ROAD_XS.forEach((x) => ctx.fillRect(x + 7, 0, ROAD_WIDTH - 14, WORLD_HEIGHT));
  ROAD_YS.forEach((y) => ctx.fillRect(0, y + 7, WORLD_WIDTH, ROAD_WIDTH - 14));

  ctx.fillStyle = mapId === 0 ? "#267f9e" : "#a64e32";
  ctx.fillRect(0, RIVER_TOP, WORLD_WIDTH, RIVER_BOTTOM - RIVER_TOP);
  ctx.fillStyle = mapId === 0 ? "rgba(151, 226, 221, 0.28)" : "rgba(255, 190, 90, 0.28)";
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
  const colors = { ammo: "#4cc9f0", cash: "#8ac926", bomb: "#ff7b00", medkit: "#f4f1de" };
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(crate.x - crate.r + 3, crate.y - crate.r + 4, crate.r * 2, crate.r * 2);
  ctx.fillStyle = colors[crate.type];
  ctx.fillRect(crate.x - crate.r, crate.y - crate.r, crate.r * 2, crate.r * 2);
  ctx.strokeStyle = "#27251f";
  ctx.lineWidth = 2;
  ctx.strokeRect(crate.x - crate.r, crate.y - crate.r, crate.r * 2, crate.r * 2);
  ctx.fillStyle = crate.type === "medkit" ? "#d83a4e" : "#171914";
  ctx.font = "bold 15px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(crate.type === "ammo" ? "A" : crate.type === "cash" ? "$" : crate.type === "medkit" ? "+" : "!", crate.x, crate.y);
}

function spawnTimerDelay() {
  return Math.max(2.4, 5.5 - (level - 1) * 0.06) + Math.random() * 1.5;
}

let spawnTimer = 2;
let crateTimer = 3;
let last = performance.now();

loadCheckpoint();

function loop(now) {
  const dt = shopOpen ? 0 : Math.min((now - last) / 1000, 0.05);
  last = now;
  statusTimer = Math.max(0, statusTimer - dt);
  keysSpotChantCooldown = Math.max(0, keysSpotChantCooldown - dt);
  keysKillChantCooldown = Math.max(0, keysKillChantCooldown - dt);
  nukeFlashTimer = Math.max(0, nukeFlashTimer - dt);
  nukeBlastTimer = Math.max(0, nukeBlastTimer - dt);
  grenadeCooldown = Math.max(0, grenadeCooldown - dt);
  if (announcement.timer > 0) announcement.timer = Math.max(0, announcement.timer - dt);
  if (nukeSequence.active) {
    nukeSequence.timer = Math.max(0, nukeSequence.timer - dt);
    const second = Math.ceil(nukeSequence.timer);
    if (second !== nukeSequence.lastSecond && second > 0) {
      nukeSequence.lastSecond = second;
      playGameSound("nukeAlarm");
      showMessage(`NUKE DETONATION IN ${second}...`);
    }
    if (nukeSequence.timer <= 0) detonateNuke();
  }
  Object.keys(abilityCooldowns).forEach((id) => {
    abilityCooldowns[id] = Math.max(0, abilityCooldowns[id] - dt);
  });
  abilityState.speedBoostTimer = Math.max(0, abilityState.speedBoostTimer - dt);
  abilityState.shieldTimer = Math.max(0, abilityState.shieldTimer - dt);
  abilityState.rapidFireTimer = Math.max(0, abilityState.rapidFireTimer - dt);
  specialtyState.abilityCooldown = Math.max(0, specialtyState.abilityCooldown - dt);
  specialtyState.activeAbilityTimer = Math.max(0, specialtyState.activeAbilityTimer - dt);
  if (abilityState.speedBoostTimer === 0) abilityState.speedBoost = 1;
  player.stamina = Math.min(getMaxStamina(), player.stamina +
    12 * (1 + (getSpecialtyPerks().staminaRecovery || 0) + getAttributeLevel("recovery") * 0.03) * dt);
  if (specialtyState.activeAbility === "medicalField" &&
      specialtyState.activeAbilityTimer > 0 && player.hp < player.maxHp) {
    player.hp = Math.min(player.maxHp, player.hp + 2.5 * getHealingMultiplier() * dt);
  }

  if (playerDead) {
    deathTimer -= dt;
    if (deathTimer <= 0) respawnFromCheckpoint();
  } else if (!gameWon) {
    let dx = 0, dy = 0;
  if (keys["w"]) dy -= 1;
  if (keys["s"]) dy += 1;
  if (keys["a"]) dx -= 1;
  if (keys["d"]) dx += 1;
  if (dx || dy) {
    const previousX = player.x;
    const previousY = player.y;
    const length = Math.hypot(dx, dy);
    const character = characters[selectedCharacter];
    const outfitSpeed = currentSkin === "furry" ? 1.2 : 1;
    const perks = getSpecialtyPerks();
    const sprinting = keys.shift && player.stamina > 0;
    if (sprinting) player.stamina = Math.max(0, player.stamina - 24 * dt);
    const sprintMultiplier = sprinting ? 1.5 : 1;
    const trainingMultiplier = 1 + (perks.movement || 0) + getAttributeLevel("movement") * 0.02;
    const speed = player.speed * Math.min(1.6,
      character.speed * outfitSpeed * abilityState.speedBoost * trainingMultiplier * sprintMultiplier);
    moveActor(player, (dx / length) * speed * dt, (dy / length) * speed * dt);
    if (player.x !== previousX || player.y !== previousY) {
      playerStepTimer -= dt;
      if (playerStepTimer <= 0) {
        playGameSound("footstep", sprinting ? "run" : "walk");
        playerStepIndex++;
        playerStepTimer = sprinting ? 0.29 : 0.43;
      }
    }
  } else {
    playerStepTimer = 0;
  }

  updateKeys(dt);

  if (player.dashCooldown > 0) player.dashCooldown -= dt;
  if (player.fireTimer > 0) player.fireTimer -= dt;

  const aim = screenToWorld(mouse.x, mouse.y);
  if (!shopOpen && mouse.down && player.fireTimer <= 0 && player.ammo > 0 && !player.reloading) {
    const angle = Math.atan2(aim.y - player.y, aim.x - player.x);
    fireWeapon(angle, weapons[equippedWeapon].damage * getWeaponDamageMultiplier());
    player.ammo--;
    weapons[equippedWeapon].magazine = player.ammo;
    const characterFireRate = characters[selectedCharacter].fireRate;
    const overdriveFireRate = specialtyState.activeAbility === "overdrive" &&
      specialtyState.activeAbilityTimer > 0 ? 0.75 : 1;
    const abilityFireRate = abilityState.rapidFireTimer > 0 ? 0.65 : 1;
    player.fireTimer = weapons[equippedWeapon].fireRate *
      (currentSkin === "neon" ? 0.8 : 1) * characterFireRate * abilityFireRate * overdriveFireRate;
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

  for (let i = grenades.length - 1; i >= 0; i--) {
    const grenade = grenades[i];
    grenade.fuse -= dt;
    if (grenade.fuse > 0.28) {
      const nextX = grenade.x + grenade.vx * dt;
      const nextY = grenade.y + grenade.vy * dt;
      if (blockedAt(nextX, nextY, 5)) {
        grenade.vx = 0;
        grenade.vy = 0;
        grenade.fuse = Math.min(grenade.fuse, 0.28);
      } else {
        grenade.x = nextX;
        grenade.y = nextY;
      }
    }
    if (grenade.fuse <= 0) {
      detonateGrenade(grenade);
      grenades.splice(i, 1);
    }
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
    if (crate.type === "medkit") {
      if (cash < 5) {
        if (!crate.deniedMessage) {
          playGameSound("purchaseFail");
          showMessage("Medkit crate costs $5. Collect cash first.");
        }
        crate.deniedMessage = true;
        continue;
      }
      if (player.hp >= player.maxHp) {
        if (!crate.deniedMessage) {
          playGameSound("purchaseFail");
          showMessage("Medkit crate costs $5; your health is full.");
        }
        crate.deniedMessage = true;
        continue;
      }
      cash -= 5;
      const restored = healPlayer(40);
      saveSpecialtyProgress();
      crates.splice(i, 1);
      playGameSound("heal");
      showMessage(`Medkit crate: +${restored} health for $5`);
      continue;
    }
    crates.splice(i, 1);
    if (crate.type === "ammo") {
      const ammoType = weapons[equippedWeapon].ammoType;
      const gained = Math.floor(12 * getSupplyMultiplier());
      ammoInventory[ammoType] += gained;
      playGameSound("ammoPickup");
      saveSpecialtyProgress();
      showMessage(`Ammo crate: +${gained} ${ammoCatalog[ammoType].name.toLowerCase()} to reserve`);
    } else if (crate.type === "cash") {
      const found = Math.floor((10 + Math.floor(Math.random() * 21)) * getLootMultiplier());
      cash += found;
      playGameSound("cashPickup");
      saveSpecialtyProgress();
      showMessage(`Cash crate: +$${found} | Use "upgrade speed" at the terminal`);
    } else {
      detonateCrate(crate);
    }
  }

  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    if (!enemy) continue;
    const distance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
    const toPlayer = Math.atan2(player.y - enemy.y, player.x - enemy.x);
    const enemyVisionRange = visionRange * (1 - (getSpecialtyPerks().stealth || 0));
    const canSeePlayer = (enemy.isBoss || distance <= enemyVisionRange) &&
      Math.abs(angleDifference(toPlayer, enemy.angle)) <= visionHalfAngle &&
      !lineBlocked(enemy.x, enemy.y, player.x, player.y);

    if (canSeePlayer) {
      if (enemy.alertTimer <= 0) {
        const alertVolume = 0.14 + 0.86 * (1 - Math.min(1, distance / 1000)) ** 2;
        playGameSound("enemyAlert", "", alertVolume);
      }
      enemy.angle = toPlayer;
      enemy.targetX = player.x;
      enemy.targetY = player.y;
      enemy.alertTimer = 2.5;
    } else if (enemy.alertTimer > 0) {
      enemy.alertTimer = Math.max(0, enemy.alertTimer - dt);
    }

    if (enemy.role === "bomber" && enemy.alertTimer > 0 && distance < 100 &&
        enemy.bombFuse === null) {
      enemy.bombFuse = 1.15;
      playGameSound("enemyBomb");
    }

    let moveAngle;
    let moveSpeed;
    if (enemy.role === "bomber" && enemy.bombFuse !== null) {
      moveAngle = enemy.angle;
      moveSpeed = 0;
      enemy.bombFuse -= dt;
      if (enemy.bombFuse <= 0) {
        const blastRadius = 135;
        const blastDistance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
        if (blastDistance < blastRadius && !godMode) {
          const damage = enemy.damage * 0.7 * (1 - blastDistance / blastRadius);
          player.hp = Math.max(0, player.hp - damageTaken(damage));
          playGameSound("playerHit");
        }
        explosions.push({
          x: enemy.x, y: enemy.y, radius: blastRadius, life: 0.42, duration: 0.42
        });
        enemies.splice(i, 1);
        playGameSound("explosion");
        continue;
      }
    } else if (enemy.alertTimer > 0) {
      moveAngle = Math.atan2(enemy.targetY - enemy.y, enemy.targetX - enemy.x);
      enemy.angle = moveAngle;
      moveSpeed = enemy.speed * (enemy.role === "runner" || enemy.role === "bomber" ? 1.5 : 1.2);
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

    if (enemy.isBoss) {
      enemy.attackTimer -= dt;
      if (enemy.attackTimer <= 0 && distance < 680) {
        playGameSound("bossAttack");
        const shotAngle = Math.atan2(player.y - enemy.y, player.x - enemy.x);
        const projectileCount = enemy.finalBoss ? 5 : 3;
        for (let shot = 0; shot < projectileCount; shot++) {
          const spread = (shot - (projectileCount - 1) / 2) * 0.18;
          const angle = shotAngle + spread;
          bullets.push({
            x: enemy.x, y: enemy.y,
            vx: Math.cos(angle) * (enemy.finalBoss ? 320 : 260),
            vy: Math.sin(angle) * (enemy.finalBoss ? 320 : 260),
            life: 2.2, damage: enemy.finalBoss ? 20 : 12, color: "#ff4561", owner: "enemy"
          });
        }
        enemy.attackTimer = enemy.finalBoss ? 1.05 : 1.65;
      }
    }

    if (enemy.role === "shooter" && enemy.alertTimer > 0) {
      enemy.attackTimer -= dt;
      if (enemy.attackTimer <= 0 && distance < 560 && !lineBlocked(enemy.x, enemy.y, player.x, player.y)) {
        playGameSound("enemyShot");
        const shotAngle = Math.atan2(player.y - enemy.y, player.x - enemy.x);
        bullets.push({
          x: enemy.x, y: enemy.y,
          vx: Math.cos(shotAngle) * 270, vy: Math.sin(shotAngle) * 270,
          life: 2.4, damage: Math.ceil(enemy.damage * 0.55),
          color: enemy.kind === "Wraith" ? "#c199ff" : "#ff9f68", owner: "enemy"
        });
        enemy.attackTimer = enemy.kind === "Wraith" ? 1.8 : 1.55;
      }
    }

    if (enemy.role === "knife" && enemy.alertTimer > 0) {
      enemy.attackTimer -= dt;
      if (distance < 42 && enemy.attackTimer <= 0) {
        if (!godMode) player.hp = Math.max(0, player.hp - damageTaken(enemy.damage * 1.15));
        enemy.attackTimer = 0.9;
        enemy.knifeSwing = 0.16;
        playGameSound("knifeAttack");
        playGameSound("playerHit");
      }
    }

    if ((enemy.isBoss || enemy.role === "runner") &&
        distance < player.r + enemy.r && !godMode) {
      player.hp = Math.max(0, player.hp - damageTaken(enemy.damage) * dt);
      playGameSound("playerHit");
    }
    enemy.knifeSwing = Math.max(0, (enemy.knifeSwing || 0) - dt);

    for (let j = bullets.length - 1; j >= 0; j--) {
      const bullet = bullets[j];
      if (bullet.owner !== "player" && bullet.owner !== "ally") continue;
      if (Math.hypot(bullet.x - enemy.x, bullet.y - enemy.y) < enemy.r + 4) {
        const killer = bullet.owner;
        enemy.hp -= bullet.damage;
        bullets.splice(j, 1);
        playGameSound(enemy.isBoss ? "bossHit" : "enemyHit");
        if (enemy.hp <= 0) {
          if (enemy.isBoss) {
            if (killer === "ally") chantKeys("kill");
            defeatBoss(i);
          } else killEnemy(i, killer);
          break;
        }
      }
    }
  }

  for (let i = bullets.length - 1; i >= 0; i--) {
    const bullet = bullets[i];
    if (bullet.owner !== "enemy") continue;
    if (Math.hypot(bullet.x - player.x, bullet.y - player.y) < player.r + 4) {
      if (!godMode) player.hp = Math.max(0, player.hp - damageTaken(bullet.damage));
      if (!godMode) playGameSound("playerHit");
      bullets.splice(i, 1);
    }
  }

  for (let i = explosions.length - 1; i >= 0; i--) {
    explosions[i].life -= dt;
    if (explosions[i].life <= 0) explosions.splice(i, 1);
  }

    if (player.hp <= 0 && !godMode) beginDeath();
  }

  if (bossActive && !playerDead && !gameWon) startBossMusic();
  else if (!playerDead && !gameWon) stopBossMusic();

  const camera = cameraPosition();
  ctx.fillStyle = "#527b43";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  drawTown();

  crates.forEach(drawCrate);
  enemies.forEach((enemy) => {
    if (specialtyState.activeAbility === "scan" &&
        specialtyState.activeAbilityTimer > 0 &&
        Math.hypot(enemy.x - player.x, enemy.y - player.y) <= getDetectionRange() * 1.6) {
      ctx.beginPath();
      ctx.arc(enemy.x, enemy.y, enemy.r + 10, 0, Math.PI * 2);
      ctx.strokeStyle = "#70e7ff";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(enemy.x, enemy.y);
    ctx.arc(enemy.x, enemy.y, visionRange, enemy.angle - visionHalfAngle, enemy.angle + visionHalfAngle);
    ctx.closePath();
    ctx.fillStyle = enemy.alertTimer > 0 ? "rgba(255, 75, 75, 0.13)" : "rgba(255, 230, 120, 0.1)";
    ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.fillRect(enemy.x - enemy.r + 4, enemy.y - enemy.r + 6, enemy.r * 2, enemy.r * 2);
    ctx.fillStyle = enemy.isBoss ? enemy.finalBoss ? "#7a286d" : "#a32d39"
      : enemy.color || (enemy.alertTimer > 0 ? "#ff725e" : "#e04f5f");
    if (enemy.role === "bomber" && enemy.bombFuse !== null && Math.floor(enemy.bombFuse * 8) % 2 === 0) {
      ctx.fillStyle = "#fff1a8";
    }
    ctx.fillRect(enemy.x - enemy.r, enemy.y - enemy.r, enemy.r * 2, enemy.r * 2);
    if (enemy.isBoss) {
      ctx.strokeStyle = enemy.finalBoss ? "#ffd166" : "#ff9f68";
      ctx.lineWidth = 4;
      ctx.strokeRect(enemy.x - enemy.r, enemy.y - enemy.r, enemy.r * 2, enemy.r * 2);
      ctx.fillStyle = "#171717";
      ctx.fillRect(enemy.x - 42, enemy.y - enemy.r - 14, 84, 7);
      ctx.fillStyle = enemy.finalBoss ? "#ffd166" : "#ff5d5d";
      ctx.fillRect(enemy.x - 41, enemy.y - enemy.r - 13, 82 * Math.max(0, enemy.hp / enemy.maxHp), 5);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 11px monospace";
      ctx.textAlign = "center";
      ctx.fillText(enemy.kind, enemy.x, enemy.y - enemy.r - 23);
    } else {
      ctx.fillStyle = "#fff";
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.fillText(enemy.kind, enemy.x, enemy.y - enemy.r - 5);
      if (enemy.role === "bomber" && enemy.bombFuse !== null) {
        ctx.beginPath();
        ctx.arc(enemy.x, enemy.y, 31, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 75, 55, 0.9)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.font = "bold 9px monospace";
        ctx.fillText(enemy.bombFuse.toFixed(1), enemy.x, enemy.y + enemy.r + 12);
      }
      if (enemy.role === "knife" && enemy.knifeSwing > 0) {
        ctx.beginPath();
        ctx.moveTo(enemy.x, enemy.y);
        ctx.lineTo(enemy.x + Math.cos(enemy.angle) * 28, enemy.y + Math.sin(enemy.angle) * 28);
        ctx.strokeStyle = "#e8f4ff";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
  });

  explosions.forEach((explosion) => {
    ctx.beginPath();
    ctx.arc(explosion.x, explosion.y, explosion.radius * (1 - explosion.life / (explosion.duration || 0.35)), 0, Math.PI * 2);
    ctx.fillStyle = explosion.nuke ? "rgba(255, 245, 120, 0.48)" : "rgba(255, 123, 0, 0.35)";
    ctx.fill();
  });

  const skin = skins[currentSkin];
  const character = characters[selectedCharacter];
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(player.x - player.r + 4, player.y - player.r + 6, player.r * 2, player.r * 2);
  if (character.style === "canine" || character.style === "feline") {
    ctx.fillStyle = character.color;
    ctx.beginPath();
    ctx.moveTo(player.x - 11, player.y - 7);
    ctx.lineTo(player.x - 12, player.y - 23);
    ctx.lineTo(player.x - 2, player.y - 13);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(player.x + 11, player.y - 7);
    ctx.lineTo(player.x + 12, player.y - 23);
    ctx.lineTo(player.x + 2, player.y - 13);
    ctx.closePath();
    ctx.fill();
  } else if (character.style === "sergal") {
    ctx.fillStyle = character.color;
    ctx.fillRect(player.x - 14, player.y - 8, 5, 15);
    ctx.fillRect(player.x + 9, player.y - 8, 5, 15);
  } else if ((skin.style === "furry" || skin.style === "fox") && character.style === "human") {
    ctx.fillStyle = skin.color;
    ctx.beginPath();
    ctx.moveTo(player.x - 11, player.y - 7);
    ctx.lineTo(player.x - 12, player.y - 23);
    ctx.lineTo(player.x - 2, player.y - 13);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(player.x + 11, player.y - 7);
    ctx.lineTo(player.x + 12, player.y - 23);
    ctx.lineTo(player.x + 2, player.y - 13);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = skin.color;
  ctx.fillRect(player.x - player.r, player.y - player.r, player.r * 2, player.r * 2);
  if (character.style === "protogen") {
    ctx.fillStyle = character.color;
    ctx.fillRect(player.x - 10, player.y - 6, 20, 7);
    ctx.fillStyle = "#17201b";
    ctx.fillRect(player.x - 6, player.y - 4, 3, 2);
    ctx.fillRect(player.x + 3, player.y - 4, 3, 2);
  }
  if (skin.style === "fox") {
    ctx.fillStyle = "#f4d6a0";
    ctx.fillRect(player.x - 9, player.y + 2, 18, 7);
  }
  if (skin.style === "army") {
    ctx.fillStyle = "#34452b";
    ctx.fillRect(player.x - player.r, player.y - player.r - 3, player.r * 2, 7);
  } else if (skin.style === "neon") {
    ctx.strokeStyle = "#f4a8ff";
    ctx.lineWidth = 2;
    ctx.strokeRect(player.x - player.r, player.y - player.r, player.r * 2, player.r * 2);
  }
  keysTeam.forEach((ally) => {
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.fillRect(ally.x - ally.r + 3, ally.y - ally.r + 4, ally.r * 2, ally.r * 2);
    ctx.fillStyle = ally.color;
    ctx.fillRect(ally.x - ally.r, ally.y - ally.r, ally.r * 2, ally.r * 2);
    ctx.fillStyle = "#191919";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.fillText("K", ally.x, ally.y);
  });
  bullets.forEach((bullet) => {
    ctx.fillStyle = bullet.color || "#ffd166";
    const size = bullet.owner === "enemy" ? 7 : 5;
    ctx.fillRect(bullet.x - size / 2, bullet.y - size / 2, size, size);
  });
  grenades.forEach((grenade) => {
    ctx.fillStyle = "#29251e";
    ctx.beginPath();
    ctx.arc(grenade.x, grenade.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffb347";
    ctx.lineWidth = 2;
    ctx.stroke();
  });
  ctx.restore();

  if (nukeFlashTimer > 0) {
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.94, nukeFlashTimer / 0.42)})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (nukeBlastTimer > 0) {
    const progress = 1 - nukeBlastTimer / NUKE_BLAST_DURATION;
    const radius = Math.max(canvas.width, canvas.height) * (0.12 + progress * 1.08);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 0.72 * (1 - progress));
    ctx.strokeStyle = "#ffb347";
    ctx.lineWidth = Math.max(8, 34 * (1 - progress));
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = Math.max(0, 0.28 * (1 - progress));
    ctx.fillStyle = "#ff6b00";
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, radius * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  if (nukeSequence.active) {
    const seconds = Math.max(1, Math.ceil(nukeSequence.timer));
    ctx.save();
    ctx.fillStyle = "rgba(75, 0, 0, 0.45)";
    ctx.fillRect(0, canvas.height / 2 - 92, canvas.width, 184);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = seconds <= 2 ? "#fff" : "#ff5d5d";
    ctx.font = `bold ${Math.min(96, Math.max(58, canvas.width / 12))}px monospace`;
    ctx.fillText(String(seconds), canvas.width / 2, canvas.height / 2 - 15);
    ctx.fillStyle = "#ffd166";
    ctx.font = `bold ${Math.min(26, Math.max(16, canvas.width / 52))}px monospace`;
    ctx.fillText("NUCLEAR DETONATION", canvas.width / 2, canvas.height / 2 + 48);
    ctx.restore();
  }
  if (announcement.timer > 0) {
    const fadeIn = Math.min(1, (announcement.duration - announcement.timer) / 0.35);
    const fadeOut = Math.min(1, announcement.timer / 0.7);
    const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(0, 0, 0, 0.62)";
    ctx.fillRect(0, canvas.height / 2 - 86, canvas.width, 172);
    ctx.fillStyle = announcement.color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `bold ${Math.min(72, Math.max(38, canvas.width / 18))}px monospace`;
    ctx.fillText(announcement.text, canvas.width / 2, canvas.height / 2 - 18);
    if (announcement.subtext) {
      ctx.fillStyle = "#fff";
      ctx.font = `bold ${Math.min(24, Math.max(14, canvas.width / 55))}px monospace`;
      ctx.fillText(announcement.subtext, canvas.width / 2, canvas.height / 2 + 38);
    }
    ctx.restore();
  }
  const message = gameWon ? statusMessage : statusTimer > 0
    ? statusMessage
    : 'WASD move | Shift sprint | Mouse shoot | G grenade | Space dash | R reload | E character ability | T specialty ability | Q special | ~ store';
  const mapName = mapId === 0 ? "Greenvale" : "Ashfall Wastes";
  const activeWeapon = weapons[equippedWeapon];
  const ammoStatus = player.reloading ? "RELOADING..." : `${player.ammo}/${player.maxAmmo} | reserve ${ammoInventory[activeWeapon.ammoType]}`;
  const activeCharacter = characters[selectedCharacter];
  const abilityStatus = abilityCooldowns[selectedCharacter] > 0
    ? `${activeCharacter.ability.name}: ${Math.ceil(abilityCooldowns[selectedCharacter])}s`
    : `${activeCharacter.ability.name}: READY`;
  const specialtyAbilityStatus = specialtyState.activeAbilityTimer > 0
    ? `ACTIVE ${Math.ceil(specialtyState.activeAbilityTimer)}s`
    : specialtyState.abilityCooldown > 0 ? `${Math.ceil(specialtyState.abilityCooldown)}s` : "READY";
  hud.innerHTML = `${mapName} | LVL: ${level} (${levelKills}/5) | DEV: ${specialtyState.level} (${specialtyState.upgradePoints} UP) | HP: ${Math.ceil(player.hp)}/${player.maxHp} | STA: ${Math.ceil(player.stamina)}/${getMaxStamina()} | ${activeWeapon.name}: ${ammoStatus} | ULT [Q]: ${player.ultCharge}% | CASH: $${cash} | KILLS: ${kills} | KEYS: ${keysTeam.length} | NUKES: ${nukeCount} | ${activeCharacter.name} | OUTFIT: ${currentSkin} | E: ${abilityStatus} | T: ${specialtyAbilityStatus}<br>${message}`;
  updateShopState();
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
