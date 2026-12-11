import Color from "@/models/Color";
import type { CreateColorInput, UpdateColorInput } from "@/lib/validations/color.schema";

export async function getActiveColors() {
  return Color.find({ isActive: true }).sort({ "name.en": 1 }).lean();
}

/**
 * The colour named `name` (any letter case), switched back on if it was
 * deactivated, or a new one. Used when AI auto-fill sees a colour the shop
 * doesn't have yet. Returns null for a blank name.
 */
export async function findOrCreateColorByName(rawName: string) {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (!name) return null;
  const exact = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
  const existing = await Color.findOne({ "name.en": exact });
  if (existing) {
    if (!existing.isActive) {
      existing.isActive = true;
      await existing.save();
    }
    return existing;
  }
  try {
    return await Color.create({ name: { en: name } });
  } catch (err) {
    // Another request created it in the meantime (unique index on name.en).
    const raced = await Color.findOne({ "name.en": exact });
    if (raced) return raced;
    throw err;
  }
}

export async function createColor(input: CreateColorInput) {
  return Color.create(input);
}

export async function updateColor(id: string, input: UpdateColorInput) {
  return Color.findByIdAndUpdate(id, input, { new: true });
}

export async function deactivateColor(id: string) {
  return Color.findByIdAndUpdate(id, { isActive: false }, { new: true });
}
