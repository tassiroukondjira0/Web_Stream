import Link from "next/link";
import type { ReactNode } from "react";

type AuthLayoutProps = {
  mode: "login" | "register";
  title: string;
  description: string;
  children: ReactNode;
  verification?: boolean;
};

export function AuthLayout({ mode, title, description, children, verification = false }: AuthLayoutProps) {
  const isRegister = mode === "register";

  if (verification) {
    return (
      <section className="relative isolate mx-auto flex min-h-[calc(100vh-4rem)] w-full flex-1 items-center justify-center overflow-hidden px-4 py-10 sm:px-6 lg:px-8">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_50%_10%,rgba(124,58,237,0.24),transparent_38%),radial-gradient(ellipse_at_90%_88%,rgba(180,83,9,0.18),transparent_35%),linear-gradient(145deg,#0b0913,#15111c_55%,#0a0c12)]">
          <div className="absolute left-1/2 top-1/2 h-72 w-[min(90vw,34rem)] -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-500/10 blur-3xl" />
          <div className="absolute inset-x-0 top-[48%] h-28 bg-gradient-to-r from-transparent via-amber-900/10 to-transparent blur-2xl" />
        </div>

        <div className="relative w-full max-w-md">
          <div className="verification-brand-enter mb-5 text-center">
            <p className="text-lg font-black tracking-[0.22em] text-white">CINÉMAX</p>
            <p className="mt-1 text-[9px] font-semibold uppercase tracking-[0.28em] text-violet-200/70">Confirmation du compte</p>
          </div>
          <div className="auth-card-enter relative overflow-hidden rounded-[1.75rem] border border-white/15 bg-[#17141a]/75 px-6 py-8 shadow-[0_24px_70px_rgba(0,0,0,0.45),0_0_48px_rgba(124,58,237,0.13)] backdrop-blur-2xl sm:px-9 sm:py-10">
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
            {children}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="relative isolate mx-auto flex min-h-[calc(100vh-4rem)] w-full flex-1 items-center justify-center overflow-hidden px-4 py-10 sm:px-6 lg:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(124,58,237,0.13),transparent_65%)]" />
        <svg
          className="absolute inset-0 h-full w-full text-violet-400/50"
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          fill="none"
        >
          <path d="M48 40v245h190M0 285h178M0 648h220v212M1392 40v245h-190M1440 285h-178M1440 648h-220v212" stroke="currentColor" strokeOpacity=".42" />
          <path d="M112 0v160h138M1328 0v160h-138M112 900V738h138M1328 900V738h-138" stroke="currentColor" strokeOpacity=".2" />
          <circle cx="48" cy="285" r="5" fill="currentColor" fillOpacity=".65" />
          <circle cx="238" cy="285" r="5" fill="currentColor" fillOpacity=".8" />
          <circle cx="178" cy="285" r="3" fill="currentColor" />
          <circle cx="1392" cy="285" r="5" fill="currentColor" fillOpacity=".65" />
          <circle cx="1202" cy="285" r="5" fill="currentColor" fillOpacity=".8" />
          <circle cx="1262" cy="285" r="3" fill="currentColor" />
          <circle cx="220" cy="648" r="5" fill="currentColor" fillOpacity=".8" />
          <circle cx="1220" cy="648" r="5" fill="currentColor" fillOpacity=".8" />
        </svg>
      </div>

      <div className={`auth-card-enter relative isolate w-full max-w-4xl overflow-hidden rounded-[1.65rem] border border-violet-400/20 bg-[#0b0913]/95 shadow-[0_0_75px_rgba(124,58,237,0.16),0_35px_90px_rgba(0,0,0,0.52)] backdrop-blur-xl ${isRegister ? "lg:min-h-[600px]" : "lg:min-h-[420px]"}`}>
        <aside
          className={`relative flex min-h-[190px] flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-violet-950/90 via-[#171327] to-[#0b1120] px-7 py-8 text-center lg:absolute lg:inset-y-0 lg:z-10 lg:min-h-0 lg:px-8 ${isRegister ? "auth-welcome-enter-left lg:left-0 lg:w-[48%] lg:[clip-path:polygon(0_0,80%_0,100%_100%,0_100%)]" : "auth-welcome-enter-right lg:right-0 lg:w-[48%] lg:[clip-path:polygon(23%_0,100%_0,100%_100%,0_100%)]"}`}
        >
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(139,92,246,0.24),transparent_68%)]" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-8 top-1/2 h-px bg-gradient-to-r from-transparent via-violet-300/25 to-transparent" />
          <div className="relative max-w-sm">
            <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-violet-300">CinéMax · Votre cinéma</p>
            <h2 className="mt-4 text-2xl font-extrabold leading-tight tracking-wide text-white sm:text-3xl">
              {isRegister ? "BONJOUR, AMI !" : "BON RETOUR !"}
            </h2>
            <p className="mx-auto mt-3 max-w-xs text-xs leading-5 text-zinc-300 sm:text-sm sm:leading-6">
              {isRegister
                ? "Créez votre espace et retrouvez vos films, séries et favoris."
                : "Connectez-vous pour retrouver vos favoris et reprendre votre lecture."}
            </p>
          </div>
        </aside>

        <div className={`relative z-20 flex min-h-[420px] w-full min-w-0 items-center px-5 py-8 sm:px-8 sm:py-9 lg:min-h-[420px] lg:w-[58%] lg:px-10 lg:py-10 ${isRegister ? "auth-form-enter-right lg:ml-auto lg:min-h-[600px]" : "auth-form-enter-left lg:mr-auto"}`}>
          <div className="mx-auto w-full min-w-0 max-w-sm">
            <header className="text-center">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-300/80">Espace membre</p>
              <h1 className="mt-1.5 text-xl font-bold tracking-tight text-white sm:text-2xl">{title}</h1>
              <p className="mx-auto mt-1.5 max-w-xs text-xs leading-5 text-zinc-400">{description}</p>
            </header>
            {children}
            <p className="mt-5 text-center text-xs text-zinc-400">
              {isRegister ? "Vous avez déjà un compte ?" : "Pas encore de compte ?"}{" "}
              <Link
                href={isRegister ? "/connexion" : "/inscription"}
                className="font-semibold text-violet-300 transition-colors hover:text-violet-200 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
              >
                {isRegister ? "Se connecter" : "Créer un compte"}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}