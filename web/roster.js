// Browser-only copy of Backend::buildRoster() (src/backend.cpp). The native
// app always gets its roster through QWebChannel; GitHub Pages has no bridge,
// so the standalone page builds the same fifty cars here. Keep the two lists
// in sync when changing the roster.

const NAMES = [
  'Blaze Runner', 'Velocity GT', 'Red Rocket', 'Night Shift', 'Track Demon',
  'Sunburst', 'Cold Fusion', 'Torque King', 'Sky Hammer', 'Street Shark',
  'Thunderbolt', 'Liquid Lightning', 'Nitro Falcon', 'Gravel Grinder', 'Cobalt Comet',
  'Diesel Dasher', 'Phoenix Riser', 'Turbo Turtle', 'White Lightning', 'Midnight Rider',
  'Carbon Cobra', 'Solar Flare', 'Gold Rush', 'Ice Blade', 'Ridge Runner',
  'Rocket Wagon', 'Rally Raptor', 'Vapor Trail', 'Wild Thing', 'Chrome Cyclone',
  'Dune Devil', 'Power Surge', 'Silver Streak', 'Hot Rod Halo', 'Quantum Leap',
  'Dirt Devil', 'Aero Arrow', 'Granite Gator', 'Neon Ninja', 'Super Sonic',
  'Vintage Viper', "Haulin' Hero", 'Bulletproof', 'Crimson Cheetah', 'Rain Maker',
  'Track Titan', 'Blue Barracuda', 'Hyper Hound', 'Magnum Force', 'Final Lap'
];

const SERIES = ['Speed Kings', 'Stunt Squad', 'Off-Road', 'Street Legends', 'Future Force'];
const BODIES = [
  'supercar', 'muscle', 'rally', 'coupe', 'formula',
  'pickup', 'vintage', 'buggy', 'prototype', 'van'
];
const COLORS = [
  '#ff3b1f', '#ffb400', '#1e9bff', '#37d67a', '#ff5fa2', '#8a4dff',
  '#ff7a00', '#00d4d4', '#f2f2f2', '#212428', '#c0c6cc', '#d4a017'
];
const ACCENTS = ['#FFD60A', '#FFFFFF', '#101418', '#FF3B1F', '#00D4D4', '#F5F5F5'];

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function buildBrowserRoster() {
  return NAMES.map((name, i) => {
    const body = BODIES[i % BODIES.length];
    let speed = 58 + (i % 7) * 3;
    let accel = 50 + ((i * 3) % 9) * 5;
    let grip = 48 + ((i * 7) % 9) * 5;
    let handling = 48 + ((i * 5) % 9) * 5;
    if (body === 'supercar' || body === 'prototype') { speed += 7; accel += 5; }
    if (body === 'formula') { speed += 9; handling += 6; grip -= 4; }
    if (body === 'buggy' || body === 'pickup') { grip += 9; speed -= 5; }
    if (body === 'van') { speed -= 6; handling -= 3; grip += 4; }

    return {
      id: i,
      name,
      series: SERIES[i % SERIES.length],
      body,
      color: COLORS[i % COLORS.length],
      accent: ACCENTS[Math.floor(i / 2) % ACCENTS.length],
      number: i + 1,
      speed: clamp(speed, 45, 100),
      accel: clamp(accel, 40, 100),
      grip: clamp(grip, 40, 100),
      handling: clamp(handling, 40, 100),
      best: readBestLap(i)
    };
  });
}

const BEST_KEY = 'hotstreak:best:';
const SELECTED_KEY = 'hotstreak:selected';

function storage() {
  try { return window.localStorage; } catch { return null; }
}

export function readBestLap(id) {
  const value = Number(storage()?.getItem(BEST_KEY + id));
  return value > 0 ? value : 0;
}

export function saveBestLap(id, seconds) {
  const store = storage();
  if (!store || !(seconds > 0)) return;
  const previous = readBestLap(id);
  if (previous > 0 && seconds >= previous) return;
  try { store.setItem(BEST_KEY + id, String(seconds)); } catch { /* storage disabled */ }
}

export function readSelectedCar() {
  return Number(storage()?.getItem(SELECTED_KEY)) || 0;
}

export function saveSelectedCar(id) {
  try { storage()?.setItem(SELECTED_KEY, String(id)); } catch { /* storage disabled */ }
}
