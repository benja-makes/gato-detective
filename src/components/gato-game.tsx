import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Heart, Volume2, VolumeX } from "lucide-react";
import { mountGame, type EndInfo, type GameHandle, type Hold, type Phase } from "@/game/engine";
import { readSave } from "@/game/save";

type Screen = "intro" | Phase;

const SLIDES = [
  {
    src: "sprites/intro-1.jpg",
    text: "El gato descansa en su pequeña casa. La tarde está en calma.",
  },
  {
    src: "sprites/intro-2.jpg",
    text: "Suena la alarma roja. El detective se sobresalta y mira la televisión.",
  },
  {
    src: "sprites/intro-3.jpg",
    text: "Las noticias anuncian el robo de un diamante. La recompensa es de $10.000.",
  },
  {
    src: "sprites/intro-4.jpg",
    text: "Decide recuperarlo. Sale de casa, se sube a la patineta y parte hacia la mansión.",
  },
];

function clock(remaining: number) {
  const s = Math.max(0, Math.ceil(remaining - 1e-4));
  const m = Math.floor(s / 60);
  const ss = (s % 60).toString().padStart(2, "0");
  return `${m}:${ss}`;
}

export function GatoGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const coinsRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const bannerRef = useRef<HTMLParagraphElement>(null);
  const heartRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const gameRef = useRef<GameHandle | null>(null);
  const [screen, setScreen] = useState<Screen>("intro");
  const [slide, setSlide] = useState(0);
  const [end, setEnd] = useState<EndInfo | null>(null);
  const [bestCoins, setBestCoins] = useState(0);
  const [muted, setMuted] = useState(false);
  const alarmed = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const game = mountGame(canvas, {
      time: () => timeRef.current,
      coins: () => coinsRef.current,
      bar: () => barRef.current,
      banner: () => bannerRef.current,
      hearts: () => heartRefs.current,
      onPhase: (phase, info) => {
        setScreen(phase);
        setEnd(info);
        setBestCoins(info.best.bestCoins);
      },
    });
    gameRef.current = game;
    setMuted(game.isMuted());
    setBestCoins(readSave().bestCoins);
    return () => {
      game.dispose();
      gameRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (screen === "intro" && slide === 1 && !alarmed.current) {
      alarmed.current = true;
      gameRef.current?.alarm();
    }
  }, [screen, slide]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Escape" && e.code !== "KeyP") return;
      const game = gameRef.current;
      if (!game) return;
      if (e.code === "Escape") e.preventDefault();
      if (game.mode() === "run" && (e.code === "Escape" || e.code === "KeyP")) game.pause();
      else if (game.mode() === "pause" && (e.code === "Escape" || e.code === "KeyP")) game.resume();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function begin() {
    const game = gameRef.current;
    if (!game) return;
    if (game.mode() === "ready") game.start();
    else game.restart();
  }

  function hold(which: Hold, down: boolean, event: PointerEvent) {
    event.preventDefault();
    gameRef.current?.hold(which, down);
  }

  const showHud = screen === "run" || screen === "pause" || screen === "cine";
  const story = SLIDES[slide] ?? SLIDES[0];

  return (
    <div className="app-shell">
      <div className="stage">
        <div className="frame">
          <canvas ref={canvasRef} width={320} height={180} aria-label="Calle de la ciudad, vista detrás del gato" />
          <div className={showHud ? "hud" : "hud opacity-0"} aria-hidden={showHud ? undefined : true}>
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex gap-1" aria-label="Vidas">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      ref={(el) => {
                        heartRefs.current[i] = el;
                      }}
                      className="text-mario"
                    >
                      <Heart className="size-4" fill="currentColor" aria-hidden="true" />
                    </span>
                  ))}
                </div>
                <span ref={timeRef} className="text-pixel text-cream">
                  2:00
                </span>
                <span className="flex items-center gap-1 text-pixel text-coin">
                  <i className="coin-pip" aria-hidden="true" />
                  <span ref={coinsRef}>0</span>
                </span>
              </div>
              <p ref={bannerRef} className="mt-1 text-center text-pixel text-cream" />
            </div>
            <div>
              <div className="h-2.5 border-2 border-shadow bg-ink/80">
                <span ref={barRef} className="block h-full w-0 bg-coin" />
              </div>
              <div className="mt-1 flex justify-between text-pixel text-cream">
                <span>CASA</span>
                <span>MANSIÓN</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className={screen === "run" ? "touchbar is-live" : "touchbar"}>
        <Touch label="Izquierda" onHold={(down, e) => hold("left", down, e)}>
          <ArrowLeft aria-hidden="true" />
        </Touch>
        <Touch label="Derecha" onHold={(down, e) => hold("right", down, e)}>
          <ArrowRight aria-hidden="true" />
        </Touch>
        <Touch label="Saltar" onHold={(down, e) => hold("jump", down, e)}>
          <ArrowUp aria-hidden="true" />
        </Touch>
        <Touch label="Agacharse" onHold={(down, e) => hold("duck", down, e)}>
          <ArrowDown aria-hidden="true" />
        </Touch>
      </div>

      {screen === "intro" && story ? (
        <div className="overlay">
          <section className="pixel-panel w-full max-w-xl p-4">
            <p className="text-pixel text-coin">Nivel 1 · La ciudad</p>
            <h1 className="mt-2 text-pixel text-cream">El Gato Detective</h1>
            <img className="story-img mt-3" src={story.src} alt="" />
            <p className="mt-3 text-pixel text-cream">{story.text}</p>
            <p className="mt-2 text-pixel text-muted">
              {slide + 1} / {SLIDES.length}
              {bestCoins > 0 ? ` · Récord ${bestCoins}` : ""}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="pixel-btn pixel-btn-primary" onClick={begin}>
                Start
              </button>
              <button
                type="button"
                className="pixel-btn"
                onClick={() => setSlide((n) => (n + 1) % SLIDES.length)}
              >
                Siguiente
              </button>
              <button
                type="button"
                className="pixel-btn"
                onClick={() => setMuted(gameRef.current?.toggleMute() ?? false)}
                aria-label={muted ? "Activar sonido" : "Silenciar"}
              >
                {muted ? <VolumeX className="mx-auto size-4" /> : <Volume2 className="mx-auto size-4" />}
              </button>
            </div>
            <p className="mt-3 text-pixel text-muted">
              A izquierda, D derecha, W o espacio salta, S se agacha. Llega antes de 2:00. Tres vidas.
            </p>
          </section>
        </div>
      ) : null}

      {screen === "pause" ? (
        <div className="overlay">
          <section className="pixel-panel w-full max-w-md p-4 text-center">
            <h2 className="text-pixel text-cream">Pausa</h2>
            <button type="button" className="pixel-btn pixel-btn-primary mt-4" onClick={() => gameRef.current?.resume()}>
              Seguir
            </button>
          </section>
        </div>
      ) : null}

      {screen === "win" && end ? (
        <div className="overlay">
          <section className="pixel-panel w-full max-w-xl p-4">
            <p className="text-pixel text-coin">La mansión</p>
            <h2 className="mt-2 text-pixel text-cream">¡Nivel completado!</h2>
            <p className="mt-3 text-pixel text-cream">El gato entra con la patineta. Las puertas se cierran detrás.</p>
            <ul className="mt-3 space-y-2 text-pixel text-cream">
              <li>Monedas {end.coins}</li>
              <li>Tiempo {clock(end.timeLeft)}</li>
              <li>Puntos {end.points}</li>
            </ul>
            <button type="button" className="pixel-btn pixel-btn-primary mt-4" onClick={begin}>
              Start
            </button>
          </section>
        </div>
      ) : null}

      {screen === "lose" && end ? (
        <div className="overlay">
          <section className="pixel-panel w-full max-w-xl p-4">
            <p className="text-pixel text-mario">{end.reason === "tiempo" ? "Sin tiempo" : "Sin vidas"}</p>
            <h2 className="mt-2 text-pixel text-cream">
              {end.reason === "tiempo" ? "Se acabó el tiempo." : "Se acabaron las vidas."}
            </h2>
            <p className="mt-3 text-pixel text-cream">
              {end.reason === "tiempo"
                ? "La mansión se queda atrás. Cada choque te hace perder el reloj."
                : "El diamante sigue dentro. Otra carrera, otra patineta."}
            </p>
            <ul className="mt-3 space-y-2 text-pixel text-cream">
              <li>Monedas {end.coins}</li>
              <li>Puntos {end.points}</li>
            </ul>
            <button type="button" className="pixel-btn pixel-btn-primary mt-4" onClick={begin}>
              Start
            </button>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function Touch({
  label,
  onHold,
  children,
}: {
  label: string;
  onHold: (down: boolean, event: PointerEvent) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="pixel-btn"
      aria-label={label}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onHold(true, e);
      }}
      onPointerUp={(e) => onHold(false, e)}
      onPointerCancel={(e) => onHold(false, e)}
    >
      {children}
    </button>
  );
}
