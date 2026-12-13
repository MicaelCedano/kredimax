import { Award, Crown, Gem, Medal, Shield, Sparkles, Star, Trophy, type LucideIcon } from "lucide-react";
import type { LevelIcon } from "./terms";

const ICONS: Record<LevelIcon, LucideIcon> = { medal: Medal, award: Award, crown: Crown, gem: Gem, star: Star, shield: Shield, trophy: Trophy, sparkles: Sparkles };
export function LevelIconView({ icon, size = 16 }: { icon: LevelIcon; size?: number }) {
  const Icon = ICONS[icon] ?? Medal;
  return <Icon size={size} strokeWidth={2} aria-hidden/>;
}

/** Texto oscuro sobre colores claros y blanco sobre oscuros. */
function readableOn(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  const luminance = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return luminance > 0.62 ? "#1f2937" : "#ffffff";
}

/** Acabado metálico: brillo arriba, color base al centro y sombra abajo, calculado desde el color del nivel. */
export function metallicStyle(color: string) {
  return {
    background: `linear-gradient(135deg, color-mix(in srgb, ${color} 55%, white) 0%, ${color} 45%, color-mix(in srgb, ${color} 72%, black) 100%)`,
    color: readableOn(color),
    boxShadow: `inset 0 1px 0 rgb(255 255 255 / .55), 0 1px 3px color-mix(in srgb, ${color} 45%, transparent)`,
    borderColor: `color-mix(in srgb, ${color} 70%, black)`,
  } as const;
}

export function LevelBadge({ name, color, icon, size = "md" }: { name: string; color: string; icon: LevelIcon; size?: "sm" | "md" | "lg" }) {
  const sizing = size === "lg" ? "gap-2 px-4 py-2 text-base" : size === "sm" ? "gap-1 px-2 py-0.5 text-[11px]" : "gap-1.5 px-3 py-1 text-xs";
  return <span style={metallicStyle(color)} className={`inline-flex items-center rounded-full border font-bold tracking-wide ${sizing}`}>
    <LevelIconView icon={icon} size={size === "lg" ? 20 : size === "sm" ? 12 : 15}/>{name}
  </span>;
}

export function LevelProgress({ percent, color, label }: { percent: number; color: string; label?: string }) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={label ?? "Progreso al siguiente nivel"} className="h-2.5 w-full overflow-hidden rounded-full bg-subtle">
    <div className="h-full rounded-full transition-[width]" style={{ width: `${value}%`, background: `linear-gradient(90deg, color-mix(in srgb, ${color} 60%, white), ${color})` }}/>
  </div>;
}
