import { CLASS_META } from "../data/trains.js";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PREMIUM_TYPES = new Set(["Rajdhani", "Shatabdi", "Vande Bharat", "Tejas"]);

export function isValidDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === dateStr;
}

export function getDayName(dateStr) {
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  return DAY_NAMES[parsed.getUTCDay()];
}

export function runsOnDate(train, dateStr) {
  if (!dateStr || !isValidDate(dateStr)) return true;
  if (!train.runDays || train.runDays.length === 7) return true;
  return train.runDays.includes(getDayName(dateStr));
}

export function getFareDetails(train) {
  const isPremium = PREMIUM_TYPES.has(train.type);
  const details = {};

  for (const cls of train.classes) {
    const baseFare = train.classFares?.[cls] ?? train.fare;
    const meta = CLASS_META[cls] || { name: cls, comfort: "" };
    const isAc = cls !== "SL" && cls !== "2S";
    const cateringIncluded = isPremium && meta.cateringIncludedOnPremium;
    const tatkalEstimate = cls === "1A"
      ? null
      : Math.round(baseFare + Math.min(cls === "SL" ? 200 : cls === "2S" ? 15 : 500, Math.round(baseFare * 0.25)));

    details[cls] = {
      classCode: cls,
      className: meta.name,
      comfort: meta.comfort,
      baseFare,
      isAc,
      cateringIncluded,
      tatkalEstimate,
      childFare: Math.round(baseFare * 0.5),
      seniorEstimate: baseFare,
    };
  }

  return details;
}

export function enrichTrain(train, journeyDate) {
  return {
    ...train,
    runsOnSelectedDate: runsOnDate(train, journeyDate),
    fareDetails: getFareDetails(train),
    irctcUrl: "https://www.irctc.co.in/nget/train-search",
  };
}
