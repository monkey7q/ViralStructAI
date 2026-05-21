export const ASSET_TYPES = ["video", "image", "text"] as const;

export type AssetType = (typeof ASSET_TYPES)[number];

export const AssetType = {
  VIDEO: "video" as AssetType,
  IMAGE: "image" as AssetType,
  TEXT: "text" as AssetType,
};
