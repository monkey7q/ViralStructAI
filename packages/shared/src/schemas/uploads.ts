import { z } from "zod";
import { ASSET_TYPES } from "../constants/assets";

export const referenceVideoMetadataSchema = z.object({
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  fileSize: z.number().int().nonnegative(),
});

export const userAssetMetadataSchema = z.object({
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  fileSize: z.number().int().nonnegative(),
  assetType: z.enum(ASSET_TYPES),
});
