import { ImageResponse } from "next/og";

export const alt = "Mix Pro — Você grava. O Mix Pro transforma o áudio.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export function OgCard({ kicker, title, highlight, footer }: { kicker: string; title: string; highlight: string; footer: string }) {
  const bars = [30, 70, 110, 60, 140, 90, 50, 120, 80, 40, 100, 65];
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 72,
        background: "linear-gradient(135deg, #2a1610 0%, #0f1114 55%, #0a0b0d 100%)",
        color: "white",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {[18, 40, 60, 32, 50, 24].map((h, i) => (
            <div key={i} style={{ width: 8, height: h, borderRadius: 4, background: "linear-gradient(180deg, #ff8a3d, #ff3d5a)" }} />
          ))}
        </div>
        <div style={{ fontSize: 44, fontWeight: 800 }}>Mix Pro</div>
        <div style={{ marginLeft: 24, fontSize: 26, color: "#ffb08f", padding: "8px 20px", borderRadius: 999, border: "2px solid #ff6b2c" }}>
          {kicker}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", fontSize: 74, fontWeight: 800, lineHeight: 1.05, maxWidth: 1000 }}>
        <span>{title}</span>
        <span style={{ color: "#ffe500" }}>{highlight}</span>
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
        <div style={{ fontSize: 30, color: "#a3a09a" }}>{footer}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {bars.map((h, i) => (
            <div key={i} style={{ width: 14, height: h, borderRadius: 7, background: "linear-gradient(180deg, #ffc2a8, #ff9aa9)" }} />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Image() {
  return new ImageResponse(
    (
      <OgCard
        kicker="grátis para começar"
        title="Mixagem e masterização"
        highlight="para a sua gravação."
        footer="Voz · instrumentos · bateria · música completa · vídeo"
      />
    ),
    size,
  );
}
