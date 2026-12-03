import { Lock } from "lucide-react";
import { CopyMail } from "./CopyMail";
import { Globe } from "./Globe";

/** Рұқсаты жоқ оқушыға: не істеу керегі және қай Gmail-ді айту керегі. */
export function LockedHead({ email, contactUrl, lon = 62 }: { email: string; contactUrl: string; lon?: number }) {
  return (
    <section className="hero hero--locked">
      <Globe className="hero__globe" night lon={lon} />
      <div className="hero__body">
        <span className="hero__lock" aria-hidden="true">
          <Lock size={22} strokeWidth={2.2} />
        </span>
        <h1>Курс сізге әлі ашылмаған</h1>
        <p className="hero__text">Мұғалім сабақтарды осы Gmail арқылы ашады:</p>
        <p className="locked-head__mail">{email}</p>
        {contactUrl ? (
          <a className="btn btn--light btn--large" href={contactUrl} target="_blank" rel="noopener noreferrer">
            Мұғалімге жазу
          </a>
        ) : (
          <CopyMail email={email} />
        )}
      </div>
    </section>
  );
}
