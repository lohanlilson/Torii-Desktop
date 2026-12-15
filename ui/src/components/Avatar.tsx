// Profile avatars: the same kanji-on-colour set as the phone, or the Google photo.
import type { Profile, SyncStatus } from "../host";

export const AVATARS: [string, string, string][] = [
  ["fox", "狐", "#D9653B"], ["cat", "猫", "#8E6BBF"], ["dragon", "龍", "#2E8B57"], ["sakura", "桜", "#E58FA6"],
  ["moon", "月", "#3D5A80"], ["star", "星", "#C9A227"], ["fire", "炎", "#C0392B"], ["wave", "波", "#1F7A8C"],
  ["mountain", "山", "#5D6D4E"], ["snow", "雪", "#7FA7C9"], ["bird", "鳥", "#B5651D"], ["sword", "剣", "#4A4A58"],
];

export function Glyph({ id, size }: { id: string; size: number }) {
  const [, glyph, color] = AVATARS.find((a) => a[0] === id) ?? AVATARS[0];
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", background: color, color: "#fff", display: "grid", placeItems: "center",
      font: `700 ${Math.round(size * 0.46)}px var(--display)`, flex: "none" }}>{glyph}</div>
  );
}

export function Avatar({ profile, status, size }: { profile: Profile; status: SyncStatus; size: number }) {
  if (profile.avatar === "google" && status.on && status.photo)
    return <img src={status.photo} alt="" referrerPolicy="no-referrer" style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", flex: "none" }} />;
  return <Glyph id={profile.avatar} size={size} />;
}
