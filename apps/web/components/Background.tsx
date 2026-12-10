/** Slow-moving colour mesh behind the glass. Purely decorative. */
export function Background() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden bg-ink-950">
      <div className="absolute -left-[10%] -top-[20%] h-[60vh] w-[60vw] animate-float-a rounded-full bg-indigo-600/35 blur-[110px]" />
      <div className="absolute -right-[10%] top-[10%] h-[55vh] w-[45vw] animate-float-b rounded-full bg-fuchsia-600/20 blur-[120px]" />
      <div className="absolute -bottom-[25%] left-[25%] h-[60vh] w-[50vw] animate-float-c rounded-full bg-cyan-500/20 blur-[120px]" />
      <div
        className="absolute inset-0 opacity-[0.035]"
        style={{
          backgroundImage:
            "linear-gradient(rgb(255 255 255) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgb(7_8_22/0.7))]" />
    </div>
  );
}
