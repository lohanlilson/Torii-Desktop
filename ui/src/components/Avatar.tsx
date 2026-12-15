// Profile avatars: illustrations shared with the phone, or the Google photo.
import type { Profile, SyncStatus } from "../host";

/** Illustrations of Japanese culture, the same set as the phone. */
export const AVATARS: [string, string][] = [
  ["fox", "Máscara de kitsune"], ["cat", "Maneki-neko"], ["dragon", "Máscara de oni"], ["sakura", "Sakura"],
  ["moon", "Torii sob a lua"], ["star", "Lanterna de papel"], ["fire", "Daruma"], ["wave", "Koi"],
  ["mountain", "Monte Fuji"], ["snow", "Onigiri"], ["bird", "Tsuru de origami"], ["sword", "Katana"],
];

export function Glyph({ id, size }: { id: string; size: number }) {
  const [key, label] = AVATARS.find((a) => a[0] === id) ?? AVATARS[0];
  return <img src={`./avatars/${key}.png`} alt={label} title={label}
    style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", flex: "none" }} />;
}

export function Avatar({ profile, status, size }: { profile: Profile; status: SyncStatus; size: number }) {
  if (profile.avatar === "google" && status.on && status.photo)
    return <img src={status.photo} alt="" referrerPolicy="no-referrer" style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", flex: "none" }} />;
  return <Glyph id={profile.avatar} size={size} />;
}
