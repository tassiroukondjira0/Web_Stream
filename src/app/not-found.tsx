import Link from "next/link";
import { ArrowLeft, Home } from "lucide-react";

export default function NotFound() {
  return (
    <section className="mx-auto flex min-h-[65vh] w-full max-w-3xl flex-col items-center justify-center px-4 py-16 text-center">
      <p className="text-sm font-bold uppercase tracking-[0.3em] text-violet-400">Erreur 404</p>
      <h1 className="mt-4 text-3xl font-extrabold text-white sm:text-5xl">Cette page est introuvable</h1>
      <p className="mt-4 max-w-xl text-sm leading-6 text-zinc-400 sm:text-base">
        Le lien a peut-être changé ou l&apos;adresse est incorrecte. Vous pouvez retourner à l&apos;accueil ou consulter notre aide.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link
          href="/"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-violet-500"
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          Retour à l&apos;accueil
        </Link>
        <Link
          href="/aide"
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-zinc-200 transition-colors hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Consulter l&apos;aide
        </Link>
      </div>
    </section>
  );
}