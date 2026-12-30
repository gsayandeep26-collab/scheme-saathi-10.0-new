import type { ThemeMode } from "../context/ThemeContext";

const DARK_BG_URL = "/assets/aistudio/Civic_Tech_India_Landscape_e60ad04e.png";
const LIGHT_BG_URL = "/assets/aistudio/Light_India_Government_Dashboard_Background_27efa209.png";

interface GlobalBackgroundProps {
  theme: ThemeMode;
}

export function GlobalBackground({ theme }: GlobalBackgroundProps) {
  const isDark = theme === "dark";

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none no-print"
    >
      {/* Light mode artwork layer */}
      <div
        className={`absolute inset-0 bg-cover bg-center bg-no-repeat transition-opacity duration-300 ease-out ${
          isDark ? "opacity-0" : "opacity-100"
        }`}
        style={{ backgroundImage: `url("${LIGHT_BG_URL}")` }}
      >
        {/* Subtle airy white wash so dark civic text stays sharp across every viewport */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(248, 250, 253, 0.42) 0%, rgba(248, 250, 253, 0.30) 55%, rgba(248, 250, 253, 0.14) 100%)",
          }}
        />
      </div>

      {/* Dark mode artwork layer */}
      <div
        className={`absolute inset-0 bg-cover bg-center bg-no-repeat transition-opacity duration-300 ease-out ${
          isDark ? "opacity-100" : "opacity-0"
        }`}
        style={{ backgroundImage: `url("${DARK_BG_URL}")` }}
      >
        {/* Directional navy scrim: stronger at the bright top-left corner, lighter over the right/bottom artwork */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 0% 0%, rgba(7, 15, 31, 0.78) 0%, rgba(8, 17, 36, 0.56) 44%, rgba(6, 13, 28, 0.36) 100%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(7, 15, 31, 0.28) 0%, rgba(7, 15, 31, 0.22) 60%, rgba(4, 10, 24, 0.40) 100%)",
          }}
        />
      </div>
    </div>
  );
}
