export const blightLevelTable = [
  100, 100, 100, 150, 150, 150, 225, 225, 225, 300,
  300, 300, 375, 375, 375, 450, 450, 450, 525, 600
];

// Default eye layout: coordinates within the 300×90 container. Bar occupies y=25..65.
// Each eye has a threshold (blight % at which it appears), a position (l/t in px),
// and independent blink timing (dur/delay in seconds) so they never sync.
// The GM can override this via Configure Eyes in module settings.
export const DEFAULT_EYE_CONFIG = [
  { l: 0,   t: 40, dur: 9.7,  delay: 0.0, threshold: 50 },
  { l: 100, t: 15, dur: 13.4, delay: 2.8, threshold: 70 },
  { l: 260, t: 20, dur: 7.2,  delay: 5.1, threshold: 85 },
  { l: 150, t: 55, dur: 11.8, delay: 1.4, threshold: 90 },
];

export const DEFAULT_BOLUS_CONFIG = [
  { tier: 1,  name: "Bolus (Tier I)",    reduction: 10,  floor: 35, dc: 25, degradeDays: 7,  cooldownHours: 8 },
  { tier: 2,  name: "Bolus (Tier II)",   reduction: 15,  floor: 30, dc: 25, degradeDays: 7,  cooldownHours: 8 },
  { tier: 3,  name: "Bolus (Tier III)",  reduction: 20,  floor: 25, dc: 27, degradeDays: 10, cooldownHours: 8 },
  { tier: 4,  name: "Bolus (Tier IV)",   reduction: 25,  floor: 25, dc: 28, degradeDays: 10, cooldownHours: 8 },
  { tier: 5,  name: "Bolus (Tier V)",    reduction: 35,  floor: 20, dc: 30, degradeDays: 14, cooldownHours: 8 },
  { tier: 6,  name: "Bolus (Tier VI)",   reduction: 45,  floor: 20, dc: 32, degradeDays: 14, cooldownHours: 8 },
  { tier: 7,  name: "Bolus (Tier VII)",  reduction: 55,  floor: 15, dc: 34, degradeDays: 21, cooldownHours: 8 },
  { tier: 8,  name: "Bolus (Tier VIII)", reduction: 65,  floor: 10, dc: 36, degradeDays: 21, cooldownHours: 8 },
  { tier: 9,  name: "Bolus (Tier IX)",   reduction: 80,  floor: 10, dc: 38, degradeDays: 30, cooldownHours: 8 },
  { tier: 10, name: "Bolus (Tier X)",    reduction: 100, floor: 5,  dc: 40, degradeDays: 30, cooldownHours: 8 },
];

export function blightClass(pct) {
  if (pct >= 90) return "critical";
  if (pct >= 75) return "danger";
  if (pct >= 50) return "warning";
  return "low";
}
